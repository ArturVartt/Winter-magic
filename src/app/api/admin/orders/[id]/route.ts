import { NextResponse } from "next/server";
import { requireOrganizer } from "@/lib/auth";
import { adminAction, getTicketPath } from "@/lib/orders";
import { adminActionSchema } from "@/lib/validation";
import { apiError, requireLive, sameOrigin, readJson, rateLimit } from "@/lib/security";
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
 try { requireLive(); sameOrigin(request); const organizer = await requireOrganizer(); await rateLimit(request, "admin-write", 60);
 const input = adminActionSchema.parse(await readJson(request)); const { id } = await context.params;
 const result = await adminAction(id, input, "admin:" + organizer.id);
 return NextResponse.json({ bookingStatus: result.bookingStatus, paymentStatus: result.paymentStatus, arrived: result.arrived });
 } catch(e) { return apiError(e); }
}
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
 try {
  requireLive(); await requireOrganizer(); await rateLimit(request, "admin-ticket", 60);
  const { id } = await context.params;
  return NextResponse.json({ path: await getTicketPath(id) }, { headers: { "Cache-Control": "no-store" } });
 } catch (e) { return apiError(e); }
}
