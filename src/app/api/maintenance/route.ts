import { NextResponse } from "next/server";
import { secureEqual } from "@/lib/crypto";
import { runMaintenance } from "@/lib/maintenance";
export async function POST(request: Request) {
 const secret = process.env.CRON_SECRET;
 if (!secret || secret.length < 32 || !secureEqual(request.headers.get("authorization") || "", "Bearer " + secret)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
 try { return NextResponse.json(await runMaintenance()); } catch { return NextResponse.json({ error: "Maintenance failed" }, { status: 500 }); }
}