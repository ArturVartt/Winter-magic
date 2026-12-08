import { NextResponse } from "next/server";
import { availability } from "@/lib/orders";
import { apiError, requireLive, rateLimit } from "@/lib/security";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
 try { requireLive(); await rateLimit(request, "availability", 120); return NextResponse.json(await availability()); } catch (e) { return apiError(e); }
}