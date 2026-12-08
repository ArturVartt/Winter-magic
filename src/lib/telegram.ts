import { db } from "./db";
import { adminAction } from "./orders";
import { statusLabels, stamp } from "./format";
import { AppError } from "./errors";
import { event } from "@/config/event";
export function telegramEnabled() { return process.env.APP_MODE === "live" && process.env.TELEGRAM_ENABLED === "true" && process.env.TELEGRAM_LEGAL_REVIEWED === "true"; }
async function telegram(method: string, body: unknown) {
 const response = await fetch("https://api.telegram.org/bot" + process.env.TELEGRAM_BOT_TOKEN + "/" + method, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) });
 const result = await response.json();
 if (!response.ok || !result.ok) throw new Error("Telegram delivery failed");
}
export async function flushNotifications() {
 if (!telegramEnabled()) return { sent: 0 };
 let sent = 0;
 for (let i = 0; i < 10; i++) {
  const item = await db.notification.findFirst({ where: { sentAt: null, attempts: { lt: 8 }, OR: [{ leaseUntil: null }, { leaseUntil: { lt: new Date() } }] }, include: { order: true }, orderBy: { createdAt: "asc" } });
  if (!item) break;
  const claim = await db.notification.updateMany({ where: { id: item.id, sentAt: null, OR: [{ leaseUntil: null }, { leaseUntil: { lt: new Date() } }] }, data: { leaseUntil: new Date(Date.now() + 120000), attempts: { increment: 1 } } });
  if (!claim.count) continue;
  const o = item.order;
  try {
   // Explicit allowlist of fields: never spread an order into Telegram.
   await telegram("sendMessage", { chat_id: process.env.TELEGRAM_CHAT_ID,
    text: [o.number, "Участников: " + o.quantity, "Сумма: " + o.amountRub + " RUB", "Создан: " + stamp(o.createdAt), "Статус: " + statusLabels[o.status], o.latePaymentReported ? "Заявлен запоздавший перевод" : ""].filter(Boolean).join("\n"),
    reply_markup: { inline_keyboard: [
     [{ text: "Открыть заказ", url: process.env.APP_URL + "/admin?order=" + o.number }],
     [{ text: "Подтвердить оплату", callback_data: "confirm:" + o.number }, { text: "Отклонить оплату", callback_data: "reject:" + o.number }]
    ] }
   });
   await db.notification.update({ where: { id: item.id }, data: { sentAt: new Date(), leaseUntil: null } }); sent++;
  } catch { /* Retry on next maintenance tick; no secrets or payloads in logs. */ }
 }
 return { sent };
}
type Update = { update_id: number; callback_query?: { id: string; from: { id: number }; data?: string; message?: { chat: { id: number } } }; message?: { from?: { id: number }; chat: { id: number }; text?: string } };
export async function handleTelegram(update: Update) {
 if (!telegramEnabled()) throw new AppError(503, "Telegram отключён.");
 const from = update.callback_query?.from.id ?? update.message?.from?.id;
 const chat = update.callback_query?.message?.chat.id ?? update.message?.chat.id;
 const allowed = (process.env.TELEGRAM_ALLOWED_IDS || "").split(",").map(s => s.trim()).filter(Boolean);
 if (!from || !allowed.includes(String(from)) || String(chat) !== process.env.TELEGRAM_CHAT_ID) throw new AppError(403, "Доступ запрещён.");
 if (await db.telegramUpdate.findUnique({ where: { id: BigInt(update.update_id) } })) return;
 if (update.callback_query) {
  const [action, number] = (update.callback_query.data || "").split(":");
  if (!["confirm", "reject"].includes(action) || !/^WM-[A-F0-9]{10}$/.test(number || "")) return;
  await telegram("answerCallbackQuery", { callback_query_id: update.callback_query.id, text: "Инструкция отправлена в чат." });
  await telegram("sendMessage", { chat_id: chat, text: action === "confirm"
   ? "Проверьте поступление в банковском приложении. Затем отправьте /confirm " + number + " ID_ПЕРЕВОДА. Используйте уникальный идентификатор операции банка, без имени и телефона."
   : "Только после проверки отсутствия поступления отправьте /reject " + number + " CHECKED. Места будут освобождены. Для фактически полученных денег используйте возврат в кабинете." });
 } else {
  const parts = (update.message?.text || "").trim().split(/\s+/);
  const [command, number, reference] = parts;
  if (!["/confirm", "/reject"].includes(command) || parts.length !== 3 || !/^WM-[A-F0-9]{10}$/.test(number || "")) return;
  const order = await db.order.findUnique({ where: { number } });
  if (!order || order.eventId !== event.id) throw new AppError(404, "Заказ не найден.");
  try {
  if (command === "/confirm") {
   if (!reference || reference.length < 6 || reference.length > 100) throw new AppError(400, "Нужен уникальный ID банковской операции.");
   await adminAction(order.id, { action: "confirm", reference, checked: true }, "telegram:" + from);
  } else {
   if (reference !== "CHECKED") throw new AppError(400, "Подтвердите проверку.");
   await adminAction(order.id, { action: "reject", checked: true }, "telegram:" + from);
  }
  await telegram("sendMessage", { chat_id: chat, text: number + ": действие выполнено. Актуальный статус доступен в кабинете." });
  } catch(e) { if (e instanceof AppError) await telegram("sendMessage", { chat_id: chat, text: number + ": " + e.message }); else throw e; }
 }
 await db.telegramUpdate.upsert({ where: { id: BigInt(update.update_id) }, create: { id: BigInt(update.update_id) }, update: {} });
}
