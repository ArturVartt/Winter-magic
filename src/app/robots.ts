import type { MetadataRoute } from "next";
export const dynamic = "force-dynamic";
export default function robots(): MetadataRoute.Robots { return { rules: { userAgent: "*", allow: process.env.APP_MODE === "live" ? "/" : undefined, disallow: process.env.APP_MODE === "live" ? ["/admin", "/order", "/api"] : "/" } }; }