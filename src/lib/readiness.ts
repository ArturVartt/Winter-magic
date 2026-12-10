import { event } from "@/config/event";
export const isLive = () => process.env.APP_MODE === "live";
export const isPrivateTest = () => process.env.PRIVATE_TEST_MODE === "true";
export function launchProblems() {
 const problems: string[] = [];
 const testing = isPrivateTest();
 if (testing && (!/^[a-zA-Z0-9_-]{3,64}$/.test(process.env.PRIVATE_TEST_USER ?? "") || (process.env.PRIVATE_TEST_PASSWORD?.length ?? 0) < 20)) problems.push("private test credentials");
 for (const key of ["TOKEN_SECRET", "RATE_LIMIT_SECRET", "CRON_SECRET"]) if ((process.env[key]?.length || 0) < 32) problems.push(key);
 if (!process.env.DATABASE_URL) problems.push("DATABASE_URL");
 if (!process.env.APP_URL?.startsWith("https://")) problems.push("APP_URL must use HTTPS");
 if (!event.startsAt || Number.isNaN(Date.parse(event.startsAt)) || !event.venue.address) problems.push("event details");
 const chatId = process.env.TELEGRAM_CHAT_ID ?? "";
 if (process.env.TELEGRAM_ENABLED !== "true" ||
  !process.env.TELEGRAM_BOT_TOKEN || !/^[1-9]\d*$/.test(chatId) ||
  !process.env.TELEGRAM_ALLOWED_IDS?.split(",").some(id => id.trim() === chatId) ||
  !/^[A-Za-z0-9_-]{32,256}$/.test(process.env.TELEGRAM_WEBHOOK_SECRET ?? "")) problems.push("private organizer Telegram bot");
 return problems;
}
export function assertLiveReady() { if (!isLive() || launchProblems().length) throw new Error("LIVE_DISABLED"); }
