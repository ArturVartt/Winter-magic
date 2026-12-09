import { beforeAll, afterAll, describe, it, expect, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { createOrder, adminAction, availability, reportPayment, getOrder, requestDataAction } from "@/lib/orders";
import { legal } from "@/config/legal";
import type { BookingInput } from "@/lib/validation";
const events: string[] = [];
function input(quantity = 1): BookingInput { return { name: "Тестовый гость", phone: "+79991234567", quantity, figurines: Array.from({length: quantity}, () => "ron"), consent: true, terms: true, documentVersion: legal.version, idempotencyKey: randomUUID() }; }
async function newEvent(capacity = 20) { const id = "integration-" + randomUUID(); events.push(id); await db.event.create({ data: { id, title: "Test", capacity, priceRub: 1499 } }); return id; }
beforeAll(() => {
 if (process.env.RUN_DB_TESTS !== "true" || !process.env.DATABASE_URL?.includes("/winter_test")) throw new Error("Use only the dedicated winter_test database with RUN_DB_TESTS=true.");
 process.env.TOKEN_SECRET = "test-secret-".repeat(8);
});
afterAll(async () => {
 for (const eventId of events) {
  const ids = (await db.order.findMany({ where: { eventId }, select: { id: true } })).map(o => o.id);
  const where = { orderId: { in: ids } };
  await Promise.all([db.notification.deleteMany({where}),db.audit.deleteMany({where}),db.consent.deleteMany({where}),db.payment.deleteMany({where}),db.refund.deleteMany({where}),db.dataRequest.deleteMany({where})]);
  await db.order.deleteMany({ where: { eventId } }); await db.event.delete({ where: { id: eventId } });
 }
 await db.$disconnect();
});
describe("PostgreSQL booking invariants", () => {
 it("never oversells under 30 simultaneous requests for 20 seats", async () => {
  const id = await newEvent(); const results = await Promise.allSettled(Array.from({ length: 30 }, () => createOrder(input(),id)));
  expect(results.filter(r => r.status === "fulfilled")).toHaveLength(20); expect((await availability(id)).available).toBe(0);
 });
 it("replays the same request without reserving twice; rejects changed input", async () => {
  const id = await newEvent(); const data = input(2); const [a,b] = await Promise.all([createOrder(data,id),createOrder(data,id)]);
  expect(a.order.id).toBe(b.order.id); expect(a.token).toBe(b.token); expect(a.order.amountRub).toBe(2998);
  expect((await availability(id)).available).toBe(18); await expect(createOrder({ ...data, quantity:3, figurines: ["ron","ron","ron"] },id)).rejects.toThrow("отличается");
 });
 it("expires pending reservations but preserves verification", async () => {
  const id = await newEvent(2); const a = await createOrder(input(),id); const b = await createOrder(input(),id);
  await reportPayment(b.token); await db.order.updateMany({ where: { eventId: id }, data: { expiresAt: new Date(0) } });
  expect((await availability(id)).available).toBe(1); expect((await getOrder(a.token)).status).toBe("expired"); expect((await getOrder(b.token)).status).toBe("verification");
 });
 it("reporting payment does not issue a ticket and repeat reporting is safe", async () => {
  const id = await newEvent(); const a = await createOrder(input(),id);
  const [x,y] = await Promise.all([reportPayment(a.token),reportPayment(a.token)]);
  expect(x.status).toBe("verification"); expect(y.status).toBe("verification"); expect(await db.payment.count({ where: { orderId:a.order.id } })).toBe(0);
 });
 it("deduplicates bank transfers even across different events", async () => {
  const a = await createOrder(input(),await newEvent()); const b = await createOrder(input(),await newEvent()); const ref = "BANK-" + randomUUID();
  const results = await Promise.allSettled([adminAction(a.order.id,{ action:"confirm",reference:ref,checked:true },"test-a"),adminAction(b.order.id,{ action:"confirm",reference:ref,checked:true },"test-b")]);
  expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
 });
 it("confirms payment idempotently and bounds individual attendance", async () => {
  const id = await newEvent(); const a = await createOrder(input(2),id); const action = { action:"confirm" as const,reference:"BANK-" + randomUUID(),checked:true as const };
  await expect(adminAction(a.order.id,{ action:"attendance",delta:1,expected:0 },"test")).rejects.toThrow("оплаченные");
  await Promise.all([adminAction(a.order.id,action,"test"),adminAction(a.order.id,action,"test")]);
  expect(await db.payment.count({ where: { orderId:a.order.id } })).toBe(1);
  const race = await Promise.allSettled([adminAction(a.order.id,{ action:"attendance",delta:1,expected:0 },"a"),adminAction(a.order.id,{ action:"attendance",delta:1,expected:0 },"b")]);
  expect(race.filter(r=>r.status==="fulfilled")).toHaveLength(1);
  await adminAction(a.order.id,{ action:"attendance",delta:1,expected:1 },"test");
  await expect(adminAction(a.order.id,{ action:"attendance",delta:1,expected:2 },"test")).rejects.toThrow("пределы");
  await adminAction(a.order.id,{ action:"attendance",delta:-1,expected:2 },"test");
  expect(await db.audit.count({ where: { orderId:a.order.id,action:"attendance" } })).toBe(3);
 });
 it("late payments cannot consume seats sold to another guest", async () => {
  const id = await newEvent(1); const a = await createOrder(input(),id); await db.order.update({ where: { id:a.order.id }, data:{ expiresAt:new Date(0) } });
  const b = await createOrder(input(),id); await reportPayment(a.token);
  expect((await getOrder(a.token)).latePaymentReported).toBe(true);
  await expect(adminAction(a.order.id,{ action:"confirm",reference:"LATE-" + randomUUID(),checked:true },"test")).rejects.toThrow("нет мест");
  const refund = await adminAction(a.order.id,{ action:"refund",reference:"REFUND-" + randomUUID(),checked:true },"test");
  expect(refund.status).toBe("refunded"); expect((await getOrder(b.token)).status).toBe("pending");
 });
 it("keeps consent evidence and idempotent data requests, anonymizes closed orders", async () => {
  const id = await newEvent(); const a = await createOrder(input(),id);
  expect(await db.consent.count({ where: { orderId:a.order.id } })).toBe(2);
  const [x,y] = await Promise.all([requestDataAction(a.token,"deletion"),requestDataAction(a.token,"deletion")]); expect(x.id).toBe(y.id);
  await adminAction(a.order.id,{ action:"cancel",checked:true },"test");
  const result = await adminAction(a.order.id,{ action:"anonymize",reason:"Цели обработки завершены, оснований хранения нет.",checked:true },"test");
  expect(result.name).toBeNull(); expect(result.phone).toBeNull(); expect(await db.consent.count({ where: { orderId:a.order.id } })).toBe(2);
 });
 it("does not cancel paid orders; refunds release capacity only after confirmation", async () => {
  const id = await newEvent(1); const a = await createOrder(input(),id);
  await adminAction(a.order.id,{action:"confirm",reference:"PAY-"+randomUUID(),checked:true},"test");
  await expect(adminAction(a.order.id,{action:"cancel",checked:true},"test")).rejects.toThrow("возврат");
  expect((await availability(id)).available).toBe(0);
  const action = {action:"refund" as const,reference:"REF-"+randomUUID(),checked:true as const};
  await Promise.all([adminAction(a.order.id,action,"test"),adminAction(a.order.id,action,"test")]);
  expect((await availability(id)).available).toBe(1); expect(await db.refund.count({where:{orderId:a.order.id}})).toBe(1);
 });
 it("uses the stored event for tickets and closes bookings after the start", async () => {
  const id = await newEvent(); const a = await createOrder(input(),id);
  await db.event.update({where:{id},data:{title:"Сохранённое мероприятие",venueAddress:"Тестовый адрес",startsAt:new Date(0)}});
  expect((await getOrder(a.token)).event.title).toBe("Сохранённое мероприятие");
  await expect(createOrder(input(),id)).rejects.toThrow("закрыто");
 });
 it("outgoing Telegram notifications exclude personal data and public tokens", async () => {
  await db.notification.updateMany({where:{order:{eventId:{in:events}}},data:{sentAt:new Date()}});
  const a = await createOrder(input(),await newEvent());
  const calls: string[] = []; vi.stubGlobal("fetch",async (_url:unknown,init:RequestInit)=>{calls.push(String(init.body));return new Response(JSON.stringify({ok:true}),{status:200});});
  vi.stubEnv("APP_MODE","live");vi.stubEnv("TELEGRAM_ENABLED","true");vi.stubEnv("TELEGRAM_LEGAL_REVIEWED","true");vi.stubEnv("TELEGRAM_BOT_TOKEN","FAKE_TEST_TOKEN");vi.stubEnv("TELEGRAM_CHAT_ID","-100");vi.stubEnv("APP_URL","https://example.test");
  try { const {flushNotifications}=await import("@/lib/telegram"); expect((await flushNotifications()).sent).toBe(1); expect(calls).toHaveLength(1); expect(calls[0]).toContain(a.order.number); for(const secret of [a.token,a.order.name!,a.order.phone!]) expect(calls[0]).not.toContain(secret); }
  finally { vi.unstubAllGlobals();vi.unstubAllEnvs(); }
 });
 it("validates document version and rejects unknown tokens", async () => {
  const id = await newEvent(); await expect(createOrder({ ...input(),documentVersion:"outdated" },id)).rejects.toThrow("обновились");
  await expect(getOrder("0".repeat(64))).rejects.toThrow("не найден");
 });
});

describe("figurine inventory transactions", () => {
 it("does not reserve figurines until confirmation; duplicate confirmation and refund are idempotent", async () => {
  const id = await newEvent(); const a = await createOrder({...input(2),figurines:["hagrid","hagrid"]},id);
  const remaining = async () => (await availability(id)).figurines.find(f=>f.id==="hagrid")!.available;
  expect(await remaining()).toBe(2); await reportPayment(a.token); expect(await remaining()).toBe(2);
  const action = {action:"confirm" as const, reference:"FIG-"+randomUUID(),checked:true as const};
  await Promise.all([adminAction(a.order.id,action,"test"),adminAction(a.order.id,action,"test")]);
  expect(await remaining()).toBe(0);
  await expect(createOrder({...input(),figurines:["hagrid"]},id)).rejects.toThrow("Недостаточно фигурок");
  const refund = {action:"refund" as const,reference:"REF-"+randomUUID(),checked:true as const};
  await Promise.all([adminAction(a.order.id,refund,"test"),adminAction(a.order.id,refund,"test")]);
  expect(await remaining()).toBe(2);
 });
 it("serializes competing confirmations and rolls back an unavailable selection", async () => {
  const id = await newEvent();
  const a = await createOrder({...input(2),figurines:["hagrid","hagrid"]},id);
  const b = await createOrder({...input(),figurines:["hagrid"]},id);
  const results = await Promise.allSettled([a,b].map(o=>adminAction(o.order.id,{action:"confirm",reference:"RACE-"+randomUUID(),checked:true},"test")));
  expect(results.filter(r=>r.status==="fulfilled")).toHaveLength(1);
  const loser = results[0].status==="rejected" ? a : b;
  expect(await db.payment.count({where:{orderId:loser.order.id}})).toBe(0);
  expect((await getOrder(loser.token)).status).toBe("pending");
  await adminAction(loser.order.id,{action:"figurines",figurines:Array.from({length:loser.order.quantity},()=>"harry")},"test");
  await adminAction(loser.order.id,{action:"confirm",reference:"FIX-"+randomUUID(),checked:true},"test");
  expect((await availability(id)).figurines.find(f=>f.id==="harry")!.available).toBe(7-loser.order.quantity);
 });
 it("checks duplicate choices, fingerprint and rollback on duplicate bank reference", async () => {
  const id = await newEvent();
  await expect(createOrder({...input(3),figurines:["hagrid","hagrid","hagrid"]},id)).rejects.toThrow("Недостаточно");
  const data = {...input(),figurines:["harry" as const]}; const a = await createOrder(data,id);
  await expect(createOrder({...data,figurines:["ron"]},id)).rejects.toThrow("отличается");
  const b = await createOrder({...input(),figurines:["ron"]},id);
  const action = {action:"confirm" as const,reference:"DUP-"+randomUUID(),checked:true as const};
  await adminAction(a.order.id,action,"test");
  await expect(adminAction(b.order.id,action,"test")).rejects.toThrow("идентификатор");
  expect((await availability(id)).figurines.find(f=>f.id==="ron")!.available).toBe(8);
 });
});
