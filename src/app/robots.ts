import type { MetadataRoute } from "next";
import { isLive, isTestDataMode } from "@/lib/readiness";
export const dynamic = "force-dynamic";
export default function robots(): MetadataRoute.Robots {
 const indexable = isLive() && !isTestDataMode();
 return { rules: { userAgent: "*", allow: indexable ? "/" : undefined, disallow: indexable ? ["/admin", "/order", "/api"] : "/" } };
}
