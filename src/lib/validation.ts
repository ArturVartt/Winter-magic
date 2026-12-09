import { figurineIds } from "@/config/figurines";
import { z } from "zod";
export const bookingSchema = z.object({
 name: z.string().trim().min(2, "Укажите имя").max(80),
 phone: z.string().trim().transform(v => v.replace(/[\s()\-]/g, "")).pipe(z.string().regex(/^\+7\d{10}$/, "Номер в формате +7 999 123-45-67")),
 quantity: z.number().int().min(1).max(20),
 figurines: z.array(z.enum(figurineIds)).min(1).max(20),
 consent: z.literal(true, { error: "Нужно согласие на обработку данных" }),
 terms: z.literal(true, { error: "Примите условия участия" }),
 documentVersion: z.string().min(1).max(80),
 idempotencyKey: z.uuid()
}).strict().refine(v => v.figurines.length === v.quantity, { message: "Выберите по одной фигурке для каждого гостя.", path: ["figurines"] });
export const reportSchema = z.object({ senderName: z.string().trim().max(80).optional() }).strict();
export const adminActionSchema = z.discriminatedUnion("action", [
 z.object({ action: z.literal("figurines"), figurines: z.array(z.enum(figurineIds)).min(1).max(20) }),
 z.object({ action: z.literal("confirm"), reference: z.string().trim().min(6).max(100), checked: z.literal(true) }),
 z.object({ action: z.literal("reject"), checked: z.literal(true) }),
 z.object({ action: z.literal("cancel"), checked: z.literal(true) }),
 z.object({ action: z.literal("refund"), reference: z.string().trim().min(6).max(100), checked: z.literal(true) }),
 z.object({ action: z.literal("attendance"), delta: z.union([z.literal(1), z.literal(-1)]), expected: z.number().int().nonnegative() }),
 z.object({ action: z.literal("anonymize"), reason: z.string().trim().min(10).max(500), checked: z.literal(true) }),
 z.object({ action: z.literal("resolveRequest"), requestId: z.uuid(), reason: z.string().trim().min(10).max(500), checked: z.literal(true) })
]);
export type AdminAction = z.infer<typeof adminActionSchema>;
export type BookingInput = z.infer<typeof bookingSchema>;
