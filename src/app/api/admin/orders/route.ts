import { NextResponse } from "next/server";
import { requireOrganizer } from "@/lib/auth";
import { dashboard } from "@/lib/orders";
import { apiError, requireLive, rateLimit } from "@/lib/security";
export async function GET(request: Request) {
 try { requireLive(); await requireOrganizer(); await rateLimit(request, "admin-read", 120); return NextResponse.json(await dashboard()); } catch(e) { return apiError(e); }
}