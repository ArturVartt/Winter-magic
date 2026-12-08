import { NextResponse } from "next/server";
import { z } from "zod";
import { secureEqual } from "@/lib/crypto";
import { handleTelegram } from "@/lib/telegram";
import { apiError, readJson, requireLive } from "@/lib/security";
import { AppError } from "@/lib/errors";
const user = z.object({ id: z.number().int().safe() });
const schema = z.object({ update_id: z.number().int().nonnegative().safe(), callback_query: z.object({ id: z.string().max(200), from: user, data: z.string().max(100).optional(), message: z.object({ chat: user }).optional() }).optional(), message: z.object({ from: user.optional(), chat: user, text: z.string().max(1000).optional() }).optional() });
export async function POST(request: Request) {
 try { requireLive(); const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
 if (!secret || secret.length < 32 || !secureEqual(request.headers.get("x-telegram-bot-api-secret-token") || "", secret)) throw new AppError(403, "Доступ запрещён.");
 await handleTelegram(schema.parse(await readJson(request))); return NextResponse.json({ ok: true });
 } catch(e) { return apiError(e); }
}