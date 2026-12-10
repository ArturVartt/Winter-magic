import { describe, it, expect, vi, afterEach } from "vitest";
import { bookingSchema, adminActionSchema } from "@/lib/validation";
import { accessToken, hash, passwordHash, verifyPassword, secureEqual } from "@/lib/crypto";
import { launchProblems } from "@/lib/readiness";
const valid = { name: "Тестовый гость", phone: "+7 (999) 123-45-67", telegramUsername: "@Guest_Name", quantity: 2, figurines: ["harry", "ron"], consent: true, terms: true, documentVersion: "test", idempotencyKey: "cf33db37-806d-4445-a983-6e769473e57d" };
afterEach(() => vi.unstubAllEnvs());
describe("server input security", () => {
 it("requires both independent consents", () => { expect(bookingSchema.safeParse({ ...valid, consent: false }).success).toBe(false); expect(bookingSchema.safeParse({ ...valid, terms: false }).success).toBe(false); });
 it("normalizes contacts and rejects bad quantities or client prices", () => { expect(bookingSchema.parse(valid)).toMatchObject({phone:"+79991234567",telegramUsername:"guest_name"}); for(const quantity of [0,-1,1.5,21]) expect(bookingSchema.safeParse({ ...valid, quantity }).success).toBe(false); expect(bookingSchema.safeParse({ ...valid, amountRub: 1 }).success).toBe(false); });
 it("requires explicit bank verification and a current version without requiring a bank ID", () => { expect(adminActionSchema.safeParse({ action: "approve", expectedVersion: 0, checked: false }).success).toBe(false); expect(adminActionSchema.safeParse({ action: "approve", expectedVersion: 0, checked: true }).success).toBe(true); expect(adminActionSchema.safeParse({ action: "refund", checked: true }).success).toBe(false); });
 it("requires a concurrency version for attendance", () => { expect(adminActionSchema.safeParse({ action: "attendance", delta: 1 }).success).toBe(false); });
 it("separates tokens from stored hashes", () => { vi.stubEnv("TOKEN_SECRET","x".repeat(64)); const token = accessToken(valid.idempotencyKey); expect(token).toHaveLength(64); expect(hash(token)).not.toBe(token); expect(accessToken(valid.idempotencyKey)).toBe(token); });
 it("hashes passwords with unique salts", () => { const a = passwordHash("a sufficiently long password"); const b = passwordHash("a sufficiently long password"); expect(a).not.toBe(b); expect(verifyPassword("a sufficiently long password",a)).toBe(true); expect(verifyPassword("wrong",a)).toBe(false); expect(secureEqual("a","long")).toBe(false); });
 it("fails closed when launch configuration is incomplete", () => { vi.stubEnv("APP_MODE","live"); expect(launchProblems().length).toBeGreaterThan(0); });
});
