import { describe, it, expect } from "vitest";
import { shortage, figurineSummary } from "@/config/figurines";
import { calculateInventory, initialStock, type BookingState } from "@/lib/booking-state";
import { bookingSchema } from "@/lib/validation";
const input = { name: "Гость", phone: "+79991234567", telegramUsername: "guest_name", quantity: 2, figurines: ["hagrid", "harry"], consent: true, terms: true, documentVersion: "test", idempotencyKey: "cf33db37-806d-4445-a983-6e769473e57d" };
describe("figurine selection", () => {
 it("requires exactly one known figurine per guest", () => {
  expect(bookingSchema.safeParse(input).success).toBe(true);
  for (const figurines of [[], ["harry"], ["harry", "unknown"], ["harry", "ron", "ron"]]) expect(bookingSchema.safeParse({...input, figurines}).success).toBe(false);
  expect(bookingSchema.safeParse({...input, figurines: undefined}).success).toBe(false);
 });
 it("counts open reservations and confirmed bookings, ignoring cancelled or expired reservations", () => {
  const active: BookingState = { bookingStatus: "new", paymentStatus: "unpaid", expiresAt: new Date(5000), cancelReason: null, quantity: 1, figurines: ["hagrid"], amountRub: 1499, arrived: 0 };
  const inventory = calculateInventory([
   active, {...active, expiresAt: new Date(0)}, {...active, bookingStatus:"cancelled"},
   {...active, bookingStatus:"confirmed", paymentStatus:"paid", figurines:["harry"]}
  ], 20, initialStock, new Date(1000));
  expect(inventory).toMatchObject({reserved:1, confirmed:1, available:18});
  expect(shortage(["hagrid","hagrid"],inventory.figurines)?.id).toBe("hagrid");
  expect(shortage(["hagrid","harry"],inventory.figurines)).toBeUndefined();
 });
 it("counts duplicate choices and tolerates legacy orders", () => {
  expect(figurineSummary(["ron","ron","harry"])).toBe("Рон × 2, Гарри × 1");
  expect(calculateInventory([],20,initialStock).figurines.reduce((n,f)=>n+f.available,0)).toBe(31);
 });
});
