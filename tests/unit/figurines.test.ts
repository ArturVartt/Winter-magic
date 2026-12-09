import { describe, it, expect } from "vitest";
import { figurineAvailability, shortage, figurineSummary } from "@/config/figurines";
import { bookingSchema } from "@/lib/validation";
const input = { name: "Гость", phone: "+79991234567", quantity: 2, figurines: ["hagrid", "harry"], consent: true, terms: true, documentVersion: "test", idempotencyKey: "cf33db37-806d-4445-a983-6e769473e57d" };
describe("figurine selection", () => {
 it("requires exactly one known figurine per guest", () => {
  expect(bookingSchema.safeParse(input).success).toBe(true);
  for (const figurines of [[], ["harry"], ["harry", "unknown"], ["harry", "ron", "ron"]]) expect(bookingSchema.safeParse({...input, figurines}).success).toBe(false);
  expect(bookingSchema.safeParse({...input, figurines: undefined}).success).toBe(false);
 });
 it("only paid orders consume stock; refunds and abandoned orders do not", () => {
  const stock = figurineAvailability(["pending","verification","expired","cancelled","refunded","paid"].map(status => ({status, figurines:["hagrid"]})));
  expect(stock.find(f=>f.id==="hagrid")?.available).toBe(1);
  expect(shortage(["hagrid","hagrid"],stock)?.id).toBe("hagrid");
  expect(shortage(["hagrid","harry"],stock)).toBeUndefined();
 });
 it("counts duplicate choices and tolerates legacy orders", () => {
  expect(figurineSummary(["ron","ron","harry"])).toBe("Рон × 2, Гарри × 1");
  expect(figurineAvailability([{status:"paid"}]).reduce((n,f)=>n+f.available,0)).toBe(31);
 });
});
