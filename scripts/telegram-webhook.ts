import "dotenv/config";
async function main() {
 if (process.env.TELEGRAM_ENABLED !== "true" || (process.env.TELEGRAM_LEGAL_REVIEWED !== "true" && process.env.PRIVATE_TEST_MODE !== "true")) throw new Error("Telegram is disabled pending review.");
 const token = process.env.TELEGRAM_BOT_TOKEN; const secret = process.env.TELEGRAM_WEBHOOK_SECRET; const url = process.env.APP_URL;
 if (!token || !secret || secret.length < 32 || !url?.startsWith("https://") || !process.env.TELEGRAM_CHAT_ID || !process.env.TELEGRAM_ALLOWED_IDS) throw new Error("Complete Telegram configuration first.");
 const response = await fetch("https://api.telegram.org/bot" + token + "/setWebhook", { method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({url:new URL("/api/telegram",url).href,secret_token:secret,allowed_updates:["callback_query"]}),signal:AbortSignal.timeout(10000) });
 const result = await response.json(); if (!response.ok || !result.ok) throw new Error("Webhook registration failed; check configuration.");
 console.log("Webhook registered. Secret and bot token were not printed.");
}
main().catch(e=>{ console.error(e instanceof Error && !e.message.includes("fetch") ? e.message : "Webhook registration failed.");process.exitCode=1;});
