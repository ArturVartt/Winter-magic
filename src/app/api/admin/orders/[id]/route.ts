import { NextResponse } from "next/server";
import { requireOrganizer } from "@/lib/auth";
import { adminAction } from "@/lib/orders";
import { adminActionSchema } from "@/lib/validation";
import { apiError, requireLive, sameOrigin, readJson, rateLimit } from "@/lib/security";
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
 try { requireLive(); sameOrigin(request); const organizer = await requireOrganizer(); await rateLimit(request, "admin-write", 60);
 const input = adminActionSchema.parse(await readJson(request)); const { id } = await context.params;
 const result = await adminAction(id, input, "admin:" + organizer.id);
 return NextResponse.json({ status: result.status, arrived: result.arrived });
 } catch(e) { return apiError(e); }
}