import { figurineAvailability, shortage } from "@/config/figurines";
import { Prisma, OrderStatus } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { db } from "./db";
import { accessToken, hash, bankReferenceHash } from "./crypto";
import { AppError } from "./errors";
import { event } from "@/config/event";
import { legal } from "@/config/legal";
import { bookingSchema, adminActionSchema, type AdminAction, type BookingInput } from "./validation";
type Tx = Prisma.TransactionClient;
export async function lockEvent(tx: Tx, eventId: string) {
 const rows = await tx.$queryRaw<{ id: string }[]> `SELECT id FROM "Event" WHERE id = ${eventId} FOR UPDATE`;
 if (!rows.length) throw new AppError(404, "Мероприятие не найдено.");
}
export async function expirePending(tx: Tx, eventId: string) {
 await tx.order.updateMany({ where: { eventId, status: "pending", expiresAt: { lte: new Date() } }, data: { status: "expired" } });
}
async function occupied(tx: Tx, eventId: string) {
 const r = await tx.order.aggregate({ where: { eventId, OR: [{ status: { in: ["paid", "verification"] } }, { status: "pending", expiresAt: { gt: new Date() } }] }, _sum: { quantity: true } });
 return r._sum.quantity || 0;
}
async function stock(tx: Tx, eventId: string) {
 return figurineAvailability(await tx.order.findMany({ where: { eventId, status: "paid" }, select: { status: true, figurines: true } }));
}
async function checkFigurines(tx: Tx, eventId: string, ids: string[], quantity: number) {
 if (ids.length !== quantity) throw new AppError(409, "Выберите по одной фигурке для каждого гостя.");
 const missing = shortage(ids, await stock(tx, eventId));
 if (missing) throw new AppError(409, "Недостаточно фигурок «" + missing.name + "». Осталось: " + missing.available + ". Выберите другую фигурку или согласуйте возврат.");
}
async function notify(tx: Tx, orderId: string, kind: string) { await tx.notification.create({ data: { orderId, kind } }); }
export async function createOrder(input: BookingInput, eventId = event.id) {
 input = bookingSchema.parse(input);
 if (input.documentVersion !== legal.version) throw new AppError(409, "Документы обновились. Обновите страницу и ознакомьтесь с новой версией.");
 const token = accessToken(input.idempotencyKey);
 const fingerprint = hash(JSON.stringify({ eventId, name: input.name, phone: input.phone, quantity: input.quantity, figurines: input.figurines, documentVersion: input.documentVersion }));
 return db.$transaction(async tx => {
  await lockEvent(tx, eventId);
  await expirePending(tx, eventId);
  const old = await tx.order.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
  if (old) { if (old.requestHash !== fingerprint) throw new AppError(409, "Повторный запрос отличается от исходного."); return { order: old, token }; }
  const settings = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
  if (settings.startsAt && settings.startsAt <= new Date()) throw new AppError(410, "Бронирование на это мероприятие закрыто.");
  if (process.env.APP_MODE === "live" && (!settings.startsAt || !settings.venueAddress)) throw new AppError(503, "Мероприятие ещё не готово к продаже билетов.");
  if (settings.capacity - await occupied(tx, eventId) < input.quantity) throw new AppError(409, "Недостаточно свободных мест. Уменьшите количество участников.");
  await checkFigurines(tx, eventId, input.figurines, input.quantity);
  const order = await tx.order.create({ data: {
   eventId, number: "WM-" + randomBytes(5).toString("hex").toUpperCase(), tokenHash: hash(token),
   idempotencyKey: input.idempotencyKey, requestHash: fingerprint, name: input.name, phone: input.phone,
   figurines: input.figurines, quantity: input.quantity, amountRub: settings.priceRub * input.quantity,
   expiresAt: new Date(Date.now() + settings.reservationMinutes * 60000),
   consents: { create: ["personal_data", "terms"].map(kind => ({ kind, documentVersion: input.documentVersion })) }
  } });
  await notify(tx, order.id, "created");
  return { order, token };
 }, { maxWait: 15000, timeout: 15000 });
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
  await lockEvent(tx, first.eventId); await expirePending(tx, first.eventId);
  return tx.order.findUniqueOrThrow({ where: { id: first.id }, include: { event: true } });
 });
}
export async function reportPayment(token: string, senderName?: string) {
 const first = await findOrder(token);
 return db.$transaction(async tx => {
  await lockEvent(tx, first.eventId); await expirePending(tx, first.eventId);
  const order = await tx.order.findUniqueOrThrow({ where: { id: first.id } });
  if (order.status === "verification" || order.status === "paid" || order.latePaymentReported) return order;
  if (order.status !== "pending" && order.status !== "expired") throw new AppError(409, "Для этого заказа операция недоступна. Свяжитесь с организатором.");
  const updated = await tx.order.update({ where: { id: order.id }, data: {
   status: order.status === "expired" ? "expired" : "verification",
   latePaymentReported: order.status === "expired", senderName: senderName?.trim() || null
  } });
  await tx.audit.create({ data: { orderId: order.id, actor: "customer", action: order.status === "expired" ? "late_payment_reported" : "payment_reported" } });
  await notify(tx, order.id, order.status === "expired" ? "late_payment" : "verification");
  return updated;
 });
}
export async function availability(eventId = event.id) {
 return db.$transaction(async tx => {
  await lockEvent(tx, eventId); await expirePending(tx, eventId);
  const settings = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
  return { capacity: settings.capacity, available: Math.max(0, settings.capacity - await occupied(tx, eventId)), priceRub: settings.priceRub, figurines: await stock(tx, eventId) };
 });
}
export async function adminAction(orderId: string, action: AdminAction, actor: string) {
 action = adminActionSchema.parse(action);
 const first = await db.order.findUnique({ where: { id: orderId } });
 if (!first) throw new AppError(404, "Заказ не найден.");
 try {
 return await db.$transaction(async tx => {
  await lockEvent(tx, first.eventId); await expirePending(tx, first.eventId);
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
  let data: Prisma.OrderUpdateInput = {}; let detail: string | undefined;
  if (action.action === "confirm") {
   const referenceHash = bankReferenceHash(action.reference);
   if (order.status === "paid") {
    const payment = await tx.payment.findUnique({ where: { orderId } });
    if (payment?.referenceHash !== referenceHash) throw new AppError(409, "Заказ уже подтверждён другим переводом.");
    return order;
   }
   if (!(["verification", "pending", "expired"] as OrderStatus[]).includes(order.status)) throw new AppError(409, "Нельзя подтвердить этот заказ.");
   if (order.status === "expired") {
    const settings = await tx.event.findUniqueOrThrow({ where: { id: order.eventId } });
    if (settings.capacity - await occupied(tx, order.eventId) < order.quantity) throw new AppError(409, "Для запоздавшего перевода нет мест. Согласуйте возврат и подтвердите его отдельно.");
   }
   await checkFigurines(tx, order.eventId, order.figurines, order.quantity);
   await tx.payment.create({ data: { orderId, referenceHash, verifiedBy: actor } });
   data = { status: "paid", paidAt: new Date(), latePaymentReported: false };
  } else if (action.action === "figurines") {
   if (!["pending", "verification", "expired"].includes(order.status)) throw new AppError(409, "Менять фигурки можно только до подтверждения оплаты.");
   await checkFigurines(tx, order.eventId, action.figurines, order.quantity);
   data = { figurines: action.figurines }; detail = action.figurines.join(", ");
  } else if (action.action === "refund") {
   const referenceHash = bankReferenceHash(action.reference);
   if (order.status === "refunded") {
    const refund = await tx.refund.findUnique({ where: { orderId } });
    if (refund?.referenceHash !== referenceHash) throw new AppError(409, "Возврат уже подтверждён с другим идентификатором.");
    return order;
   }
   if (order.status !== "paid" && order.status !== "expired" && !order.latePaymentReported) throw new AppError(409, "Возврат доступен для оплаченного заказа или запоздавшего перевода.");
   if (order.arrived > 0) throw new AppError(409, "Сначала проверьте и исправьте отметки посещения.");
   await tx.refund.create({ data: { orderId, referenceHash, verifiedBy: actor } });
   data = { status: "refunded", latePaymentReported: false };
  } else if (action.action === "reject" || action.action === "cancel") {
   if (order.status === "cancelled") return order;
   if (!(["pending", "verification", "expired"] as OrderStatus[]).includes(order.status)) throw new AppError(409, "Оплаченный заказ отменяется через подтверждённый возврат.");
   if (order.latePaymentReported) throw new AppError(409, "Сначала разберите запоздавший перевод: подтвердите оплату или возврат.");
   data = { status: "cancelled" };
  } else if (action.action === "attendance") {
   if (order.status !== "paid") throw new AppError(409, "Отмечать можно только оплаченные билеты.");
   if (order.arrived !== action.expected) throw new AppError(409, "Отметка уже изменилась. Обновите список.");
   const arrived = order.arrived + action.delta;
   if (arrived < 0 || arrived > order.quantity) throw new AppError(409, "Количество отметок выходит за пределы билета.");
   data = { arrived }; detail = action.delta > 0 ? "arrival +1" : "arrival -1";
  } else if (action.action === "anonymize") {
   const settings = await tx.event.findUniqueOrThrow({ where: { id: order.eventId } });
   const completedPaid = order.status === "paid" && settings.endsAt && settings.endsAt < new Date();
   if ((!completedPaid && !(["expired", "cancelled", "refunded"] as OrderStatus[]).includes(order.status)) || order.latePaymentReported) throw new AppError(409, "Сначала завершите мероприятие, расчёты и обработку заказа.");
   data = { name: null, phone: null, senderName: null, requestHash: hash(randomBytes(32).toString("hex")), anonymizedAt: new Date() }; detail = action.reason;
   await tx.dataRequest.updateMany({ where: { orderId, status: "open" }, data: { status: "resolved", resolution: action.reason, resolvedAt: new Date() } });
  } else {
   const request = await tx.dataRequest.findFirst({ where: { id: action.requestId, orderId } });
   if (!request) throw new AppError(404, "Обращение не найдено.");
   await tx.dataRequest.update({ where: { id: request.id }, data: { status: "resolved", resolution: action.reason, resolvedAt: new Date() } });
   detail = action.reason;
  }
  const updated = await tx.order.update({ where: { id: orderId }, data });
  await tx.audit.create({ data: { orderId, actor, action: action.action, detail } });
  if (["confirm", "refund", "reject", "cancel"].includes(action.action)) await notify(tx, orderId, action.action);
  return updated;
 }, { maxWait: 15000, timeout: 15000 });
 } catch (e) {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new AppError(409, "Этот банковский идентификатор уже использован. Проверьте перевод.");
  throw e;
 }
}
export async function requestDataAction(token: string, kind: "withdrawal" | "deletion") {
 const order = await findOrder(token);
 return db.$transaction(async tx => {
  await lockEvent(tx, order.eventId);
  return tx.dataRequest.upsert({ where: { orderId_kind: { orderId: order.id, kind } }, create: { orderId: order.id, kind }, update: {} });
 });
}
export async function dashboard(eventId = event.id) {
 await availability(eventId);
 const orders = await db.order.findMany({ where: { eventId }, orderBy: { createdAt: "desc" }, include: { requests: true, audits: { orderBy: { createdAt: "desc" }, take: 20 } } });
 const sum = (status: OrderStatus[]) => orders.filter(o => status.includes(o.status)).reduce((n, o) => n + o.quantity, 0);
 const settings = await db.event.findUniqueOrThrow({ where: { id: eventId } });
 return { orders: orders.map(({ tokenHash: _t, idempotencyKey: _i, requestHash: _r, ...o }) => o), stats: {
  capacity: settings.capacity, paid: sum(["paid"]), reserved: sum(["pending", "verification"]),
  available: Math.max(0, settings.capacity - sum(["paid", "pending", "verification"])),
  arrived: orders.reduce((n, o) => n + o.arrived, 0),
  revenue: orders.filter(o => o.status === "paid").reduce((n, o) => n + o.amountRub, 0),
  verification: orders.filter(o => o.status === "verification" || o.latePaymentReported).length
 } };
}
