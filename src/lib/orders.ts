import { Prisma } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { event } from "@/config/event";
import { legal } from "@/config/legal";
import { accessToken, hash, secureEqual } from "./crypto";
import { db } from "./db";
import { AppError } from "./errors";
import {
 adminActionSchema, bookingSchema, inventorySchema, stockSchema,
 type AdminAction, type BookingInput
} from "./validation";
import {
 bookingStats, bookingTransition, calculateInventory, checkInventory, checkInventoryLimits,
 hasTicket, openBookingStatuses, reservationDeadline
} from "./booking-state";

type Tx = Prisma.TransactionClient;
const transactionOptions = { maxWait: 15000, timeout: 15000 };
export const bookingCardKind = "booking_card";
export const bookingCardId = (id: string) => "booking-card:" + id;
const inventorySelect = {
 bookingStatus: true, paymentStatus: true, expiresAt: true, cancelReason: true,
 quantity: true, figurines: true, amountRub: true, arrived: true
} satisfies Prisma.OrderSelect;
const orderNumber = () => "WM-" + randomBytes(5).toString("hex").toUpperCase();

export async function lockEvent(tx: Tx, eventId: string) {
 const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Event" WHERE id = ${eventId} FOR UPDATE`;
 if (!rows.length) throw new AppError(404, "Мероприятие не найдено.");
}

async function enqueueCard(tx: Tx, orderId: string) {
 await tx.notification.upsert({
  where: { id: bookingCardId(orderId) },
  create: { id: bookingCardId(orderId), orderId, kind: bookingCardKind },
  update: { revision: { increment: 1 }, attempts: 0, sentAt: null }
 });
}

export async function expirePending(tx: Tx, eventId: string, now = new Date()) {
 const expired = await tx.order.findMany({
  where: { eventId, bookingStatus: { in: [...openBookingStatuses] }, paymentStatus: "unpaid", expiresAt: { lte: now } },
  select: { id: true, telegramUsername: true, telegramMessageId: true }
 });
 if (!expired.length) return;
 const ids = expired.map(order => order.id);
 await tx.order.updateMany({
  where: { id: { in: ids } },
  data: { bookingStatus: "cancelled", cancelReason: "expired", version: { increment: 1 } }
 });
 await tx.audit.createMany({
  data: ids.map(orderId => ({ orderId, actor: "system", action: "expire", detail: "Истёк срок неоплаченного резерва" }))
 });
 for (const order of expired) {
  if (order.telegramUsername || order.telegramMessageId) await enqueueCard(tx, order.id);
 }
}

function inventoryOrders(tx: Tx, eventId: string, exclude?: string) {
 return tx.order.findMany({
  where: { eventId, bookingStatus: { not: "cancelled" }, ...(exclude && { id: { not: exclude } }) },
  select: inventorySelect
 });
}

export async function createOrder(raw: BookingInput, eventId = event.id) {
 const input = bookingSchema.parse(raw);
 if (input.documentVersion !== legal.version) throw new AppError(409, "Документы обновились. Обновите страницу и прочитайте новую версию.");
 const token = accessToken(input.idempotencyKey);
 const fingerprint = hash(JSON.stringify({
  eventId, name: input.name, phone: input.phone, telegramUsername: input.telegramUsername,
  quantity: input.quantity, figurines: input.figurines, documentVersion: input.documentVersion
 }));
 return db.$transaction(async tx => {
  await lockEvent(tx, eventId);
  const now = new Date();
  await expirePending(tx, eventId, now);
  const old = await tx.order.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
  if (old) {
   if (old.requestHash !== fingerprint) throw new AppError(409, "Повторный запрос отличается от исходного.");
   return { order: old, token };
  }
  const settings = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
  if (settings.startsAt && settings.startsAt <= now) throw new AppError(410, "Приём заявок на мероприятие закрыт.");
  if (process.env.APP_MODE === "live" && (!settings.startsAt || !settings.venueAddress ||
   await tx.order.findFirst({ where: { eventId, cancelReason: "legacy_review" }, select: { id: true } }))) {
   throw new AppError(503, "Мероприятие пока не принимает заявки.");
  }
  const candidates = await tx.order.findMany({
   where: { eventId, phone: input.phone, quantity: input.quantity, bookingStatus: { not: "cancelled" } },
   select: { figurines: true }
  });
  const sorted = [...input.figurines].sort().join(",");
  if (candidates.some(order => [...order.figurines].sort().join(",") === sorted)) {
   throw new AppError(409, "Такая заявка уже существует. Если нужна помощь, свяжитесь с организатором.");
  }
  const inventory = calculateInventory(await inventoryOrders(tx, eventId), settings.capacity, stockSchema.parse(settings.figurineStock), now);
  checkInventory(inventory, input.quantity, input.figurines);
  const order = await tx.order.create({ data: {
   eventId, number: orderNumber(), tokenHash: hash(token),
   idempotencyKey: input.idempotencyKey, requestHash: fingerprint, name: input.name, phone: input.phone,
   telegramUsername: input.telegramUsername, figurines: input.figurines, quantity: input.quantity,
   amountRub: settings.priceRub * input.quantity, expiresAt: reservationDeadline(now, settings.startsAt),
   consents: { create: ["personal_data", "terms"].map(kind => ({ kind, documentVersion: input.documentVersion })) },
   audits: { create: { actor: "guest", action: "created" } }
  } });
  await enqueueCard(tx, order.id);
  return { order, token };
 }, transactionOptions);
}

export async function findOrder(token: string) {
 if (!/^[a-f0-9]{64}$/.test(token)) throw new AppError(404, "Заказ не найден.");
 const order = await db.order.findUnique({ where: { tokenHash: hash(token) } });
 if (!order) throw new AppError(404, "Заказ не найден.");
 return order;
}

export async function getOrder(token: string) {
 const first = await findOrder(token);
 return db.$transaction(async tx => {
  await lockEvent(tx, first.eventId);
  await expirePending(tx, first.eventId);
  return tx.order.findUniqueOrThrow({ where: { id: first.id }, include: { event: true } });
 }, transactionOptions);
}

export async function getTicketPath(orderId: string) {
 const order = await db.order.findFirst({ where: { id: orderId, eventId: event.id } });
 if (!order || order.anonymizedAt || !hasTicket(order)) throw new AppError(404, "Действующий билет не найден.");
 const token = accessToken(order.idempotencyKey);
 if (!secureEqual(hash(token), order.tokenHash)) throw new AppError(409, "Ссылка на этот билет больше недоступна.");
 return "/order/" + token;
}

export async function availability(eventId = event.id) {
 return db.$transaction(async tx => {
  await lockEvent(tx, eventId);
  const now = new Date();
  await expirePending(tx, eventId, now);
  const settings = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
  const inventory = calculateInventory(await inventoryOrders(tx, eventId), settings.capacity, stockSchema.parse(settings.figurineStock), now);
  const needsReview = process.env.APP_MODE === "live" &&
   await tx.order.findFirst({ where: { eventId, cancelReason: "legacy_review" }, select: { id: true } });
  return { ...inventory, available: needsReview || (settings.startsAt && settings.startsAt <= now) ? 0 : inventory.available, priceRub: settings.priceRub };
 }, transactionOptions);
}

export async function adminAction(orderId: string, raw: AdminAction, actor: string, eventId = event.id) {
 const action = adminActionSchema.parse(raw);
 return db.$transaction(async tx => {
  await lockEvent(tx, eventId);
  const now = new Date();
  await expirePending(tx, eventId, now);
  const order = await tx.order.findFirst({ where: { id: orderId, eventId } });
  if (!order) throw new AppError(404, "Заказ не найден.");
  if (order.version !== action.expectedVersion) throw new AppError(409, "Заказ уже изменился. Обновите карточку.");
  const settings = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
  let data: Prisma.OrderUpdateInput;
  let detail: string | undefined;
  if (action.action === "retryTelegram") {
   if (order.anonymizedAt || (!order.telegramUsername && !order.telegramMessageId)) throw new AppError(409, "Для этой заявки нет карточки Telegram.");
   await enqueueCard(tx, order.id);
   return order;
  } else if (action.action === "anonymize") {
   const completed = hasTicket(order) && settings.endsAt && settings.endsAt < now;
   const closed = order.bookingStatus === "cancelled" && order.paymentStatus !== "refund_pending" && order.cancelReason !== "legacy_review";
   if (!completed && !closed) throw new AppError(409, "Сначала завершите заказ и расчёты.");
   if (order.anonymizedAt) return order;
   data = {
    name: null, phone: null, senderName: null, telegramUsername: null, anonymizedAt: now,
    requestHash: hash(randomBytes(32).toString("hex"))
   };
   detail = action.reason;
   await tx.dataRequest.updateMany({
    where: { orderId, status: "open" },
    data: { status: "resolved", resolution: detail, resolvedAt: now }
   });
  } else if (action.action === "resolveRequest") {
   const request = await tx.dataRequest.findFirst({ where: { id: action.requestId, orderId } });
   if (!request) throw new AppError(404, "Обращение не найдено.");
   if (request.status === "resolved") return order;
   await tx.dataRequest.update({ where: { id: request.id }, data: { status: "resolved", resolution: action.reason, resolvedAt: now } });
   data = {};
   detail = action.reason;
  } else {
   const inventory = calculateInventory(await inventoryOrders(tx, eventId, orderId), settings.capacity, stockSchema.parse(settings.figurineStock), now);
   const patch = bookingTransition(order, action, { now, startsAt: settings.startsAt, inventory });
   if (!Object.keys(patch).length) return order;
   data = { ...patch };
   if (order.paymentStatus === "unpaid" && (patch.paymentStatus === "paid" || patch.paymentStatus === "refund_pending")) {
    await tx.payment.create({ data: { orderId, verifiedBy: actor } });
    data.paidAt = now;
   }
   if (patch.paymentStatus === "refunded") await tx.refund.create({ data: { orderId, verifiedBy: actor } });
   if (action.action === "edit") detail = `Гостей: ${order.quantity} → ${action.quantity}; фигурки: ${order.figurines.join(", ")} → ${action.figurines.join(", ")}`;
   else if (action.action === "attendance") detail = `Пришли: ${order.arrived} → ${patch.arrived}`;
   else detail = `${order.bookingStatus} → ${patch.bookingStatus ?? order.bookingStatus}; ${order.paymentStatus} → ${patch.paymentStatus ?? order.paymentStatus}`;
  }
  const updated = await tx.order.update({ where: { id: orderId }, data: { ...data, version: { increment: 1 } } });
  await tx.audit.create({ data: { orderId, actor, action: action.action, detail } });
  if ((order.telegramUsername || order.telegramMessageId) && action.action !== "resolveRequest") await enqueueCard(tx, orderId);
  return updated;
 }, transactionOptions);
}

export async function updateInventory(raw: unknown, eventId = event.id) {
 const input = inventorySchema.parse(raw);
 return db.$transaction(async tx => {
  await lockEvent(tx, eventId);
  const now = new Date();
  await expirePending(tx, eventId, now);
  checkInventoryLimits(await inventoryOrders(tx, eventId), input.capacity, input.figurineStock, now);
  await tx.event.update({ where: { id: eventId }, data: input });
 }, transactionOptions);
}

export async function requestDataAction(token: string, kind: "withdrawal" | "deletion") {
 const order = await findOrder(token);
 return db.$transaction(async tx => {
  await lockEvent(tx, order.eventId);
  return tx.dataRequest.upsert({
   where: { orderId_kind: { orderId: order.id, kind } }, create: { orderId: order.id, kind }, update: {}
  });
 }, transactionOptions);
}

export async function dashboard(eventId = event.id) {
 return db.$transaction(async tx => {
  await lockEvent(tx, eventId);
  const now = new Date();
  await expirePending(tx, eventId, now);
  const settings = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
  const orders = await tx.order.findMany({
   where: { eventId }, orderBy: { createdAt: "desc" },
   select: {
    ...inventorySelect, id: true, number: true, name: true, phone: true, telegramUsername: true,
    createdAt: true, version: true, anonymizedAt: true, requests: true,
    audits: { orderBy: { createdAt: "desc" }, take: 30 },
    notifications: { where: { kind: bookingCardKind }, select: { sentAt: true, attempts: true }, take: 1 }
   }
  });
  const inventory = calculateInventory(orders, settings.capacity, stockSchema.parse(settings.figurineStock), now);
  return {
   orders: orders.map(({ notifications, ...order }) => ({ ...order, telegramDelivery: notifications[0] ?? null })),
   stats: bookingStats(orders, inventory, now)
  };
 }, transactionOptions);
}
