import { NextResponse } from "next/server";
import { getOrder, requestDataAction } from "@/lib/orders";
import { apiError, requireLive, sameOrigin, readJson, rateLimit } from "@/lib/security";
import { z } from "zod";
type Context = { params: Promise<{ token: string }> };
function publicOrder(o: Awaited<ReturnType<typeof getOrder>>) {
 return { number: o.number, name: o.name, quantity: o.quantity, figurines: o.figurines, amountRub: o.amountRub,
  bookingStatus: o.bookingStatus, paymentStatus: o.paymentStatus, expiresAt: o.expiresAt, cancelReason: o.cancelReason,
  event: { title: o.event.title, city: o.event.city, startsAt: o.event.startsAt, timeZone: o.event.timeZone, venueName: o.event.venueName, venueAddress: o.event.venueAddress } };
}
export async function GET(request: Request, context: Context) {
 try { requireLive(); await rateLimit(request, "order-read", 120); const { token } = await context.params; return NextResponse.json(publicOrder(await getOrder(token))); } catch (e) { return apiError(e); }
}
export async function PATCH(request: Request, context: Context) {
 try { requireLive(); sameOrigin(request); await rateLimit(request, "data-request", 5, 3600); const { token } = await context.params;
 const { kind } = z.object({ kind: z.enum(["withdrawal", "deletion"]) }).strict().parse(await readJson(request));
 const result = await requestDataAction(token, kind); return NextResponse.json({ status: result.status, createdAt: result.createdAt });
 } catch (e) { return apiError(e); }
}
