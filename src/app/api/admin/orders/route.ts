import { NextResponse } from "next/server";
import { requireOrganizer } from "@/lib/auth";
import { dashboard, updateInventory } from "@/lib/orders";
import { apiError, requireLive, rateLimit, sameOrigin, readJson } from "@/lib/security";
export async function GET(request: Request) {
 try { requireLive(); await requireOrganizer(); await rateLimit(request, "admin-read", 120); return NextResponse.json(await dashboard()); } catch(e) { return apiError(e); }
}
export async function PATCH(request: Request) {
 try {
  requireLive(); sameOrigin(request); await requireOrganizer(); await rateLimit(request, "admin-inventory", 60);
  await updateInventory(await readJson(request));
  return NextResponse.json({ ok: true });
 } catch (e) { return apiError(e); }
}
