import { NextResponse } from "next/server";
import { isLive, launchProblems } from "@/lib/readiness";
import { db } from "@/lib/db";
export const dynamic = "force-dynamic";
export async function GET() {
 if (!isLive()) return NextResponse.json({ status: "ok", mode: "demo" });
 if (launchProblems().length) return NextResponse.json({ status: "not_ready" }, { status: 503 });
 try { await db.$queryRaw`SELECT 1`; return NextResponse.json({ status: "ok" }); } catch { return NextResponse.json({ status: "unavailable" }, { status: 503 }); }
}
