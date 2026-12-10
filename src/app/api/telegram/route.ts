import { NextResponse } from "next/server";
import { secureEqual } from "@/lib/crypto";
import { handleTelegram, telegramUpdateSchema } from "@/lib/telegram";
import { apiError, readJson, requireLive } from "@/lib/security";
import { AppError } from "@/lib/errors";
export async function POST(request: Request) {
 try { requireLive(); const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
 if (!secret || secret.length < 32 || !secureEqual(request.headers.get("x-telegram-bot-api-secret-token") || "", secret)) throw new AppError(403, "Доступ запрещён.");
 await handleTelegram(telegramUpdateSchema.parse(await readJson(request))); return NextResponse.json({ ok: true });
 } catch(e) { return apiError(e); }
}
