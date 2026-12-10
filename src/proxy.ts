import { NextResponse, type NextRequest } from "next/server";
import { secureEqual } from "@/lib/crypto";

export function proxy(request: NextRequest) {
 if (process.env.PRIVATE_TEST_MODE !== "true") return NextResponse.next();
 const path = request.nextUrl.pathname;
 // Telegram authenticates using its webhook secret; health reveals no customer data.
 if ((path === "/api/telegram" && request.method === "POST") || (path === "/api/health" && request.method === "GET")) return NextResponse.next();
 const username = process.env.PRIVATE_TEST_USER ?? "";
 const password = process.env.PRIVATE_TEST_PASSWORD ?? "";
 const expected = "Basic " + Buffer.from(username + ":" + password).toString("base64");
 if (!username || password.length < 20 || !secureEqual(request.headers.get("authorization") ?? "", expected)) {
  return new NextResponse("Closed testing. Organizer access only.", { status: 401, headers: {
   "WWW-Authenticate": 'Basic realm="Winter Magic private test", charset="UTF-8"',
   "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow"
  } });
 }
 const response = NextResponse.next();
 response.headers.set("X-Robots-Tag", "noindex, nofollow");
 response.headers.set("Cache-Control", "private, no-store");
 return response;
}
