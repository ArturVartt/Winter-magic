import type { NextConfig } from "next";
const config: NextConfig = {
 output: "standalone", poweredByHeader: false, devIndicators: false,
 async headers() { return [
 { source: "/:path*", headers: [
 { key: "X-Content-Type-Options", value: "nosniff" },
 { key: "Referrer-Policy", value: "no-referrer" },
 { key: "X-Frame-Options", value: "DENY" },
 { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
 { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self' 'unsafe-inline'" + (process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "") + "; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" }
 ] },
 ...["/api/:path*", "/order/:path*", "/admin/:path*"].map(source => ({source, headers: [{ key: "Cache-Control", value: "private, no-store" },{ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" }] }))
 ]; }
}; export default config;
