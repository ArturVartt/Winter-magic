import { NextResponse } from "next/server";
import { bookingSchema } from "@/lib/validation";
import { createOrder } from "@/lib/orders";
import { apiError, requireLive, sameOrigin, readJson, rateLimit } from "@/lib/security";
export async function POST(request: Request) {
 try { requireLive(); sameOrigin(request); await rateLimit(request, "booking", 5, 600);
 const input = bookingSchema.parse(await readJson(request));
 const { order, token } = await createOrder(input);
 return NextResponse.json({ number: order.number, url: "/order/" + token }, { status: 201 });
 } catch (e) { return apiError(e); }
}