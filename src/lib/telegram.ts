import type { Order } from "@prisma/client";
import { z } from "zod";
import { event } from "@/config/event";
import { figurineSummary } from "@/config/figurines";
import { bookingLabels, cancelLabels, isOpen, paymentLabels } from "./booking-state";
import { db } from "./db";
import { AppError } from "./errors";
import { money, stamp } from "./format";
import { adminAction, bookingCardKind } from "./orders";
import { isPrivateTest } from "./readiness";

type Button = { text: string; url: string } | { text: string; callback_data: string };
const chat = z.object({ id: z.number().int().safe(), type: z.string() });
export const telegramUpdateSchema = z.object({
 update_id: z.number().int().nonnegative().safe(),
 callback_query: z.object({
  id: z.string().max(200), from: z.object({ id: z.number().int().safe() }),
  data: z.string().max(64).optional(),
  message: z.object({ chat, message_id: z.number().int().positive() }).optional()
 }).optional(),
 message: z.object({ chat }).optional()
});

export function telegramEnabled() {
 return process.env.APP_MODE === "live" && process.env.TELEGRAM_ENABLED === "true" && (process.env.TELEGRAM_LEGAL_REVIEWED === "true" || isPrivateTest());
}

class TelegramError extends Error {
 constructor(readonly missingMessage: boolean) { super("Telegram delivery failed"); }
}

async function telegram<T = unknown>(method: string, body: unknown): Promise<T> {
 const token = process.env.TELEGRAM_BOT_TOKEN;
 if (!token) throw new Error("Telegram is not configured");
 const response = await fetch("https://api.telegram.org/bot" + token + "/" + method, {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body), signal: AbortSignal.timeout(8000)
 });
 const result = await response.json();
 if (response.ok && result.ok) return result.result;
 if (method === "editMessageText" && /message is not modified/i.test(result.description ?? "")) return undefined as T;
 throw new TelegramError(method === "editMessageText" && /message to edit not found|message can.t be edited/i.test(result.description ?? ""));
}

const line = (value: string | null) => value?.replace(/\s+/g, " ").trim() || "—";
const callback = (order: Order, action: string, text: string) => ({
 text, callback_data: `b:${action}:${order.number}:${order.version}`
});
function card(order: Order, askCancel = false) {
 const buttons: Button[][] = [];
 const base = process.env.APP_URL;
 if (!base) throw new Error("APP_URL is not configured");
 const adminUrl = new URL("/admin", base);
 adminUrl.searchParams.set("order", order.number);
 if (order.telegramUsername && /^[a-z][a-z0-9_]{4,31}$/i.test(order.telegramUsername)) {
  buttons.push([{ text: "Написать гостю", url: "https://t.me/" + order.telegramUsername }]);
 }
 if (askCancel) {
  buttons.push([callback(order, "cancel", "Подтвердить отмену"), callback(order, "back", "Назад")]);
 } else {
  if (order.bookingStatus === "new") buttons.push([callback(order, "review", "Взять в работу")]);
  if (["new", "in_progress"].includes(order.bookingStatus) && order.paymentStatus === "unpaid") {
   buttons.push([callback(order, "wait", "Ожидает оплаты")]);
  }
  if (isOpen(order.bookingStatus)) buttons.push([callback(order, "approve", "Одобрить")]);
  if (order.bookingStatus !== "cancelled" && order.arrived === 0) {
   buttons.push([callback(order, order.paymentStatus === "paid" ? "ask" : "cancel", "Отменить")]);
  }
 }
 buttons.push([{ text: "Открыть в кабинете", url: adminUrl.href }]);
 return {
  text: [
   isPrivateTest() && "ЗАКРЫТОЕ ТЕСТИРОВАНИЕ · тестовая заявка",
   `Заявка ${order.number} · ${stamp(order.createdAt)}`,
   "Имя: " + line(order.name), "Телефон: " + line(order.phone),
   "Telegram: " + (order.telegramUsername ? "@" + order.telegramUsername : "—"),
   `Гостей: ${order.quantity}`, "Фигурки: " + figurineSummary(order.figurines),
   "Сумма: " + money(order.amountRub), "Бронь: " + bookingLabels[order.bookingStatus],
   "Оплата: " + paymentLabels[order.paymentStatus],
   order.cancelReason && cancelLabels[order.cancelReason],
   isOpen(order.bookingStatus) && order.paymentStatus === "unpaid" && "Резерв до " + stamp(order.expiresAt),
   askCancel && "При отмене места освободятся. Полученный перевод нужно вернуть вручную."
  ].filter(Boolean).join("\n"),
  reply_markup: { inline_keyboard: buttons }
 };
}

async function updateCard(order: Order, chatId: string) {
 if (order.telegramChatId === chatId && order.telegramMessageId) {
  try {
   await telegram("editMessageText", { chat_id: chatId, message_id: order.telegramMessageId, ...card(order) });
   return order.telegramMessageId;
  } catch (error) {
   if (!(error instanceof TelegramError) || !error.missingMessage) throw error;
  }
 }
 // Do not create another copy after anonymization if an original card is gone.
 if (order.anonymizedAt) return null;
 const message = await telegram<{ message_id: number }>("sendMessage", { chat_id: chatId, protect_content: true, ...card(order) });
 if (!Number.isInteger(message?.message_id) || message.message_id <= 0) throw new Error("Telegram did not return a message ID");
 return message.message_id;
}

export async function flushNotifications() {
 if (!telegramEnabled()) return { sent: 0 };
 const chatId = process.env.TELEGRAM_CHAT_ID ?? "";
 if (!/^[1-9]\d*$/.test(chatId) || !allowedUsers().includes(chatId)) return { sent: 0 };
 let sent = 0;
 for (let i = 0; i < 10; i++) {
  const now = new Date();
  const claimable = { kind: bookingCardKind, sentAt: null, attempts: { lt: 8 },
   OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }] };
  const item = await db.notification.findFirst({ where: claimable, orderBy: { createdAt: "asc" } });
  if (!item) break;
  const lease = new Date(now.getTime() + 120000);
  const claim = await db.notification.updateMany({
   where: { ...claimable, id: item.id, revision: item.revision },
   data: { leaseUntil: lease, attempts: { increment: 1 } }
  });
  if (!claim.count) continue;
  try {
   const order = await db.order.findUniqueOrThrow({ where: { id: item.orderId } });
   const messageId = await updateCard(order, chatId);
   await db.$transaction(async tx => {
    if (messageId !== null && (order.telegramChatId !== chatId || order.telegramMessageId !== messageId)) {
     await tx.order.update({ where: { id: order.id }, data: { telegramChatId: chatId, telegramMessageId: messageId } });
    }
    // A concurrent edit leaves the card queued for another refresh.
    await tx.notification.updateMany({
     where: { id: item.id, revision: item.revision, leaseUntil: lease },
     data: { sentAt: new Date() }
    });
    await tx.notification.updateMany({ where: { id: item.id, leaseUntil: lease }, data: { leaseUntil: null } });
   });
   sent++;
  } catch {
   // Leave the lease in place so the worker retries later rather than looping on this card.
  }
 }
 return { sent };
}

function allowedUsers() {
 return (process.env.TELEGRAM_ALLOWED_IDS || "").split(",").map(value => value.trim());
}

export async function handleTelegram(update: z.infer<typeof telegramUpdateSchema>) {
 if (!telegramEnabled()) throw new AppError(503, "Telegram отключён.");
 const click = update.callback_query;
 if (!click) return;
 const target = click.message?.chat;
 const userId = String(click.from.id);
 if (!target || target.type !== "private" || String(target.id) !== userId ||
  userId !== process.env.TELEGRAM_CHAT_ID || !allowedUsers().includes(userId)) {
  throw new AppError(403, "Доступ запрещён.");
 }
 const parsed = /^b:(review|wait|approve|cancel|ask|back):(WM-[A-F0-9]{10}):(\d{1,10})$/.exec(click.data ?? "");
 if (!parsed) {
  await telegram("answerCallbackQuery", { callback_query_id: click.id, text: "Откройте актуальную заявку в кабинете." });
  return;
 }
 const [, command, number, version] = parsed;
 const order = await db.order.findUnique({ where: { number } });
 let result = "Карточка устарела. Проверьте статус в кабинете.";
 if (order?.eventId === event.id && order.telegramChatId === userId && order.telegramMessageId === click.message?.message_id) {
  if (order.version !== Number(version)) {
   result = `Бронь: ${bookingLabels[order.bookingStatus]}. Оплата: ${paymentLabels[order.paymentStatus]}.`;
  } else {
   try {
    if (command === "ask" || command === "back") {
     await telegram("editMessageText", { chat_id: userId, message_id: order.telegramMessageId, ...card(order, command === "ask") });
     result = command === "ask" ? "Проверьте условия отмены." : "Отмена не применена.";
    } else {
     const expectedVersion = Number(version);
     const action = command === "review" ? { action: "startReview" as const, expectedVersion }
      : command === "wait" ? { action: "awaitPayment" as const, expectedVersion }
      : { action: command === "approve" ? "approve" as const : "cancel" as const, checked: true as const, expectedVersion };
     const updated = await adminAction(order.id, action, "telegram:" + userId);
     result = bookingLabels[updated.bookingStatus] + " · " + paymentLabels[updated.paymentStatus];
    }
   } catch (error) {
    if (!(error instanceof AppError)) throw error;
    result = error.message;
   }
  }
 }
 await telegram("answerCallbackQuery", { callback_query_id: click.id, text: result.slice(0, 180) });
}
