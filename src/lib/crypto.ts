import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
export const hash = (value: string) => createHash("sha256").update(value).digest("hex");
export const randomToken = () => randomBytes(32).toString("base64url");
export function secureEqual(a: string, b: string) { const aa = Buffer.from(a); const bb = Buffer.from(b); return aa.length === bb.length && timingSafeEqual(aa, bb); }
export function accessToken(key: string) {
 const secret = process.env.TOKEN_SECRET;
 if (!secret || secret.length < 32) throw new Error("TOKEN_SECRET missing");
 return createHmac("sha256", secret).update("order:" + key).digest("hex");
}
export function passwordHash(password: string) {
 const salt = randomBytes(16).toString("hex");
 return salt + ":" + scryptSync(password, salt, 64).toString("hex");
}
export function verifyPassword(password: string, stored: string) {
 const [salt, key] = stored.split(":");
 if (!salt || !key || password.length > 256) return false;
 return secureEqual(scryptSync(password, salt, 64).toString("hex"), key);
}
export function bankReferenceHash(reference: string) {
 const secret = process.env.TOKEN_SECRET;
 if (!secret) throw new Error("TOKEN_SECRET missing");
 return createHmac("sha256", secret).update("bank:" + reference.trim().toUpperCase().replace(/\s+/g, "")).digest("hex");
}