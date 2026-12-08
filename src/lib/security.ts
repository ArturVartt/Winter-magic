import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { db } from "./db";
import { AppError } from "./errors";
import { assertLiveReady } from "./readiness";
export function requireLive() { try { assertLiveReady(); } catch { throw new AppError(503, "Сейчас доступна только демонстрация. Реальные бронирования отключены."); } }
export function sameOrigin(request: Request) {
 const allowed = new URL(process.env.APP_URL || "http://localhost:3000").origin;
 if (request.headers.get("origin") !== allowed) throw new AppError(403, "Недопустимый источник запроса.");
}
export async function readJson(request: Request) {
 if (!(request.headers.get("content-type") || "").startsWith("application/json")) throw new AppError(415, "Ожидается JSON.");
 const reader = request.body?.getReader();
 if (!reader) throw new AppError(400, "Пустой запрос.");
 const chunks: Uint8Array[] = []; let size = 0;
 for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > 16384) { await reader.cancel(); throw new AppError(413, "Слишком большой запрос."); } chunks.push(value); }
 try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw new AppError(400, "Некорректный JSON."); }
}
export async function rateLimit(request: Request, scope: string, limit = 30, seconds = 60) {
 const secret = process.env.RATE_LIMIT_SECRET;
 if (!secret || secret.length < 32) throw new AppError(503, "Сервис временно недоступен.");
 const ip = process.env.TRUST_PROXY === "true" ? (request.headers.get("x-real-ip") || "unknown") : "direct";
 const window = Math.floor(Date.now() / (seconds * 1000));
 const key = createHmac("sha256", secret).update(scope + ":" + ip + ":" + window).digest("hex");
 const bucket = await db.rateBucket.upsert({ where: { key }, create: { key, count: 1, expiresAt: new Date((window + 2) * seconds * 1000) }, update: { count: { increment: 1 } } });
 if (bucket.count > limit) throw new AppError(429, "Слишком много попыток. Попробуйте позже.");
}
export function apiError(error: unknown) {
 if (error instanceof AppError) return NextResponse.json({ error: error.message }, { status: error.status });
 if (error instanceof ZodError) return NextResponse.json({ error: error.issues[0]?.message || "Проверьте поля." }, { status: 400 });
 // Never serialize errors, request bodies, tokens, or database parameters to logs.
 return NextResponse.json({ error: "Не удалось выполнить операцию. Попробуйте ещё раз." }, { status: 500 });
}
