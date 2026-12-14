import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { event } from "@/config/event";
import { legal } from "@/config/legal";
import { initialStock } from "@/lib/booking-state";
import { db } from "@/lib/db";
import { adminAction, availability, createOrder, dashboard, getOrder, getTicketPath, requestDataAction, updateInventory } from "@/lib/orders";
import { flushNotifications, handleTelegram } from "@/lib/telegram";
import type { AdminAction, BookingInput } from "@/lib/validation";

vi.mock("@/config/event", async importOriginal => {
 const config = await importOriginal<typeof import("@/config/event")>();
 return { ...config, event: { ...config.event, id: "integration-" + randomUUID() } };
});

const events: string[] = [];
let contact = 0;
const input = (figurines: BookingInput["figurines"], telegramUsername = "guest_" + ++contact): BookingInput => ({
 name: "Тестовый гость", telegramUsername,
 quantity: figurines.length, figurines, consent: true, terms: true, documentVersion: legal.version, idempotencyKey: randomUUID()
});
async function newEvent({ capacity = 20, id = "integration-" + randomUUID(), startsAt = null as Date | null } = {}) {
 await db.event.create({ data: { id, title: "Test", capacity, priceRub: 1499, startsAt, venueAddress: "Тестовый адрес" } });
 events.push(id);
 return id;
}
const action = (id: string, value: AdminAction, eventId: string) => adminAction(id, value, "test-organizer", eventId);
const hagrid = async (id: string) => (await availability(id)).figurines.find(figure => figure.id === "hagrid")?.available;

beforeAll(() => {
 const url = new URL(process.env.DATABASE_URL || "postgresql://localhost/wrong");
 if (process.env.RUN_DB_TESTS !== "true" || url.pathname !== "/winter_test") throw new Error("Use only the dedicated winter_test database.");
 process.env.TOKEN_SECRET = "test-secret-".repeat(8);
 process.env.APP_MODE = "demo";
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
afterAll(async () => {
 if (events.length) {
  const where = { order: { eventId: { in: events } } };
  await Promise.all([
   db.notification.deleteMany({ where }), db.audit.deleteMany({ where }), db.consent.deleteMany({ where }),
   db.payment.deleteMany({ where }), db.refund.deleteMany({ where }), db.dataRequest.deleteMany({ where })
  ]);
  await db.order.deleteMany({ where: { eventId: { in: events } } });
  await db.event.deleteMany({ where: { id: { in: events } } });
 }
 await db.$disconnect();
});

it("allocates the last seat and figure once and replays the original request without issuing a second order", async () => {
 const id = await newEvent({capacity: 1});
 await updateInventory({ capacity: 1, figurineStock: {...initialStock, hagrid: 1} }, id);
 const requests = [input(["hagrid"]), input(["hagrid"])];
 const results = await Promise.allSettled(requests.map(request => createOrder(request, id)));
 const index = results.findIndex(result => result.status === "fulfilled");
 expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
 const first = results[index];
 if (first.status !== "fulfilled") throw new Error("Expected one booking");
 const replay = await createOrder(requests[index], id);
 expect(replay.token).toBe(first.value.token);
 expect(replay.order.id).toBe(first.value.order.id);
 await expect(createOrder({...requests[index], idempotencyKey:randomUUID()}, id)).rejects.toThrow("уже существует");
 expect((await availability(id)).available).toBe(0);
 expect(await hagrid(id)).toBe(0);
});

it("extends on advancing, keeps a paid reserve, and releases expired reservations within the event cutoff", async () => {
 const startsAt = new Date(Date.now() + 2 * 3600000);
 const id = await newEvent({ startsAt });
 const { order, token } = await createOrder(input(["hagrid"]), id);
 expect(order.expiresAt).toEqual(startsAt);
 const review = await action(order.id, {action:"startReview", expectedVersion:0}, id);
 const waiting = await action(order.id, {action:"awaitPayment", expectedVersion:review.version}, id);
 expect(waiting.expiresAt).toEqual(startsAt);
 await db.order.update({where:{id:order.id},data:{expiresAt:new Date(0)}});
 const expired = await getOrder(token);
 expect(expired).toMatchObject({bookingStatus:"cancelled", cancelReason:"expired"});
 expect(await hagrid(id)).toBe(initialStock.hagrid);
 const restored = await action(order.id, {action:"restore", expectedVersion:expired.version}, id);
 const paid = await action(order.id, {action:"markPaid", checked:true, expectedVersion:restored.version}, id);
 await db.order.update({where:{id:order.id},data:{expiresAt:new Date(0)}});
 expect(await hagrid(id)).toBe(initialStock.hagrid - 1);
 await expect(action(order.id, {action:"edit", expectedVersion:paid.version, quantity:1, figurines:["ron"]}, id)).rejects.toThrow("недоступно");
 const cancelled = await action(order.id, {action:"cancel", checked:true, expectedVersion:paid.version}, id);
 expect(cancelled.paymentStatus).toBe("refund_pending");
 expect(await hagrid(id)).toBe(initialStock.hagrid);
 const refunded = await action(order.id, {action:"refund", checked:true, expectedVersion:cancelled.version}, id);
 expect(refunded.paymentStatus).toBe("refunded");
 expect((await dashboard(id)).stats.received).toBe(0);
});

it("edits unpaid composition atomically and records a late transfer without selling an unavailable place", async () => {
 const id = await newEvent({capacity:2});
 const first = await createOrder(input(["hagrid"]), id);
 const edited = await action(first.order.id, {action:"edit", expectedVersion:0, quantity:2, figurines:["hagrid","hagrid"]}, id);
 expect(edited.amountRub).toBe(2998);
 expect(edited.expiresAt).toEqual(first.order.expiresAt);
 await expect(updateInventory({capacity:1,figurineStock:initialStock}, id)).rejects.toThrow("Вместимость");
 await db.order.update({where:{id:first.order.id},data:{expiresAt:new Date(0)}});
 const expired = await getOrder(first.token);
 const second = await createOrder(input(["hagrid","hagrid"]), id);
 await expect(action(expired.id, {action:"restore",expectedVersion:expired.version}, id)).rejects.toThrow("Недостаточно");
 const late = await action(expired.id, {action:"latePayment", checked:true, expectedVersion:expired.version}, id);
 expect(late).toMatchObject({bookingStatus:"cancelled",paymentStatus:"refund_pending"});
 expect((await dashboard(id)).stats.refundsDue).toBe(2998);
 expect((await getOrder(second.token)).bookingStatus).toBe("new");
});

it("sends one private Telegram card, approves once, refreshes the same card and invalidates a cancelled ticket", async () => {
 const id = await newEvent({ id: event.id });
 const { order, token } = await createOrder(input(["hagrid"], "@Guest_Name"), id);
 expect(order.phone).toBeNull();
 // Leave the unrelated fixture cards outside this test's queue.
 await db.notification.updateMany({where:{order:{eventId:{in:events.filter(value => value !== id)}}},data:{sentAt:new Date()}});
 for (const [key,value] of Object.entries({
  APP_MODE:"live", TELEGRAM_ENABLED:"true", TELEGRAM_LEGAL_REVIEWED:"true", TELEGRAM_BOT_TOKEN:"FAKE_TEST_TOKEN",
  TELEGRAM_CHAT_ID:"123", TELEGRAM_ALLOWED_IDS:"123", APP_URL:"https://example.test"
 })) vi.stubEnv(key,value);
 const calls: {method:string; body: Record<string, unknown>}[] = [];
 let fail = true;
 vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
  calls.push({method:url.split("/").at(-1)!,body:JSON.parse(String(init.body))});
  if (fail) return Response.json({ok:false, description:"Temporary failure"}, {status:500});
  return Response.json({ok:true,result:{message_id:7}});
 });
 expect((await flushNotifications()).sent).toBe(0);
 expect((await getOrder(token)).bookingStatus).toBe("new");
 fail = false;
 await action(order.id, {action:"retryTelegram", expectedVersion:0}, id);
 // Simulate the in-flight lease's backoff elapsing.
 await db.notification.updateMany({where:{orderId:order.id},data:{leaseUntil:new Date(0)}});
 expect((await flushNotifications()).sent).toBe(1);
 const sent = calls.filter(call => call.method === "sendMessage").at(-1)!;
 expect(sent.body).toMatchObject({ chat_id: "123", protect_content: true });
 expect(JSON.stringify(sent.body)).toContain("https://t.me/guest_name");
 expect(JSON.stringify(sent.body)).not.toContain("Телефон");
 expect(JSON.stringify(sent.body)).not.toContain(token);
 await expect(getTicketPath(order.id)).rejects.toThrow("не найден");
 const click = {
  update_id:1, callback_query:{id:"click", from:{id:123}, data:`b:approve:${order.number}:0`, message:{chat:{id:123,type:"private"},message_id:7}}
 };
 await Promise.all([handleTelegram(click),handleTelegram(click)]);
 expect(await db.payment.count({where:{orderId:order.id}})).toBe(1);
 expect(await getTicketPath(order.id)).toBe("/order/"+token);
 expect((await flushNotifications()).sent).toBe(1);
 expect(calls.at(-1)).toMatchObject({method:"editMessageText",body:{message_id:7}});
 const confirmed = await getOrder(token);
 expect(confirmed).toMatchObject({bookingStatus:"confirmed",paymentStatus:"paid",version:1});
 await action(order.id, {action:"cancel",checked:true,expectedVersion:confirmed.version}, id);
 await expect(getTicketPath(order.id)).rejects.toThrow("не найден");
 await Promise.all([requestDataAction(token,"deletion"),requestDataAction(token,"deletion")]);
 expect(await db.dataRequest.count({where:{orderId:order.id}})).toBe(1);
});
