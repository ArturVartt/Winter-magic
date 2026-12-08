import { NextResponse } from "next/server";
import { z } from "zod";
import { login, logout } from "@/lib/auth";
import { apiError, requireLive, sameOrigin, readJson, rateLimit } from "@/lib/security";
export async function POST(request: Request) {
 try { requireLive(); sameOrigin(request); await rateLimit(request, "login", 5, 900);
 const input = z.object({ username: z.string().trim().min(1).max(64), password: z.string().min(1).max(256) }).strict().parse(await readJson(request));
 await login(input.username, input.password); return NextResponse.json({ ok: true });
 } catch(e) { return apiError(e); }
}
export async function DELETE(request: Request) {
 try { sameOrigin(request); await logout(); return NextResponse.json({ ok: true }); } catch(e) { return apiError(e); }
}