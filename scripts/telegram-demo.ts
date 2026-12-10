import "dotenv/config";
import { randomBytes } from "node:crypto";

// An isolated connection check: never reads or writes orders or inventory.
async function main() {
 const token = process.env.TELEGRAM_BOT_TOKEN;
 const chatId = process.env.TELEGRAM_CHAT_ID;
 if (process.env.APP_MODE === "live") throw new Error("Use this preview only in demo mode.");
 if (!token || !chatId || !process.env.TELEGRAM_ALLOWED_IDS?.split(",").includes(chatId)) {
  throw new Error("Configure the bot and authorized private chat first.");
 }
 async function api(method: string, body: object = {}) {
  try {
   const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body), signal: AbortSignal.timeout(25000)
   });
   const json = await response.json();
   if (!response.ok || !json.ok) throw new Error();
   return json.result;
  } catch { throw new Error(`Telegram ${method} failed; secrets omitted.`); }
 }
 if ((await api("getWebhookInfo")).url) throw new Error("A webhook is active; preview will not interrupt it.");
 const nonce = randomBytes(8).toString("hex");
 let status = "Новая заявка";
 let finished = false;
 const card = (active: boolean) => ({
  text: ["ТЕСТОВАЯ ЗАЯВКА · не настоящее бронирование", "Гость: Демо-гость",
   "Гостей: 1", "Фигурка: Гарри", `Статус: ${status}`,
   "Эта карточка проверяет связь с ботом. Заказов в базе нет, места и фигурки не списываются.",
   active ? "Нажмите «Одобрить» или «Отменить» для проверки." : "Проверка завершена. Сайт остаётся в деморежиме."
  ].join("\n"),
  reply_markup: { inline_keyboard: active ? [[
   { text: "Одобрить (тест)", callback_data: `demo:${nonce}:approve` },
   { text: "Отменить (тест)", callback_data: `demo:${nonce}:cancel` }
  ]] : [] }
 });
 const message = await api("sendMessage", { chat_id: chatId, protect_content: true, ...card(true) });
 console.log("Demo card sent. Waiting up to 10 minutes for the organizer.");
 let offset: number | undefined;
 const deadline = Date.now() + 10 * 60 * 1000;
 try {
  while (!finished && Date.now() < deadline) {
   const updates = await api("getUpdates", { offset, timeout: 15, allowed_updates: ["message", "callback_query"] });
   for (const update of updates) {
    offset = update.update_id + 1;
    const click = update.callback_query;
    if (!click || String(click.from.id) !== chatId || click.message?.chat?.type !== "private" ||
     String(click.message.chat.id) !== chatId || click.message.message_id !== message.message_id) continue;
    if (![ `demo:${nonce}:approve`, `demo:${nonce}:cancel` ].includes(click.data)) continue;
    status = click.data.endsWith(":approve") ? "Подтверждён · оплачен (тест)" : "Отменён (тест)";
    await api("answerCallbackQuery", { callback_query_id: click.id, text: "Тестовая заявка обновлена." });
    finished = true;
   }
  }
  if (!finished) status = "Время проверки истекло";
 } finally {
  await api("editMessageText", { chat_id: chatId, message_id: message.message_id, ...card(false) });
 }
 console.log(finished ? "Organizer callback verified; no orders or stock changed." : "Preview closed without an action.");
}
main().catch(error => { console.error(error instanceof Error ? error.message : "Preview failed."); process.exitCode = 1; });
