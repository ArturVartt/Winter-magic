import { figurineIds } from "@/config/figurines";
import { z } from "zod";
import { normalizePhone, phoneError } from "./phone";
export const bookingSchema = z.object({
 name: z.string().trim().min(2, "Укажите имя").max(80),
 phone: z.string().max(32).transform((value, ctx) => {
  const phone = normalizePhone(value);
  if (phone) return phone;
  ctx.addIssue({ code: "custom", message: phoneError });
  return z.NEVER;
 }),
 telegramUsername: z.string().trim().transform(v => v.replace(/^@/, "").toLowerCase())
  .pipe(z.string().regex(/^[a-z][a-z0-9_]{4,31}$/, "Укажите Telegram username, например @guest_name.")),
 quantity: z.number().int().min(1).max(20),
 figurines: z.array(z.enum(figurineIds)).min(1).max(20),
 // Accepted temporarily for already-open older clients; no consent records are created.
 consent: z.boolean().optional(),
 terms: z.boolean().optional(),
 documentVersion: z.string().max(80).optional(),
 idempotencyKey: z.uuid()
}).strict().refine(v => v.figurines.length === v.quantity, { message: "Выберите по одной фигурке для каждого гостя.", path: ["figurines"] });
const expectedVersion = z.number().int().min(0).max(2147483647);
const checked = z.literal(true);
export const stockSchema = z.record(z.enum(figurineIds), z.number().int().min(0).max(10000));
export const inventorySchema = z.object({ capacity: z.number().int().min(1).max(10000), figurineStock: stockSchema }).strict();
export const adminActionSchema = z.discriminatedUnion("action", [
 z.object({ action: z.enum(["startReview", "awaitPayment", "restore", "retryTelegram"]), expectedVersion }).strict(),
 z.object({ action: z.enum(["approve", "markPaid", "cancel", "latePayment", "refund", "closeLegacy"]), checked, expectedVersion }).strict(),
 z.object({ action: z.literal("edit"), quantity: z.number().int().min(1).max(20), figurines: z.array(z.enum(figurineIds)).min(1).max(20), expectedVersion }).strict(),
 z.object({ action: z.literal("attendance"), delta: z.union([z.literal(1), z.literal(-1)]), expectedVersion }).strict(),
 z.object({ action: z.literal("anonymize"), reason: z.string().trim().min(10).max(500), checked, expectedVersion }).strict(),
 z.object({ action: z.literal("resolveRequest"), requestId: z.uuid(), reason: z.string().trim().min(10).max(500), checked, expectedVersion }).strict()
]).refine(action => action.action !== "edit" || action.quantity === action.figurines.length, "Выберите по одной фигурке для каждого гостя.");
export type AdminAction = z.infer<typeof adminActionSchema>;
export type BookingInput = z.infer<typeof bookingSchema>;
