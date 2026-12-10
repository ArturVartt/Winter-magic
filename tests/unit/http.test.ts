import { describe,it,expect,vi,afterEach } from "vitest";
import { sameOrigin,readJson } from "@/lib/security";
import { handleTelegram } from "@/lib/telegram";
import { proxy } from "@/proxy";
import { NextRequest } from "next/server";
afterEach(()=>vi.unstubAllEnvs());
describe("request boundaries",()=>{
 it("protects private testing pages and APIs, failing closed without a password",()=>{
  vi.stubEnv("PRIVATE_TEST_MODE","true");vi.stubEnv("PRIVATE_TEST_USER","tester");vi.stubEnv("PRIVATE_TEST_PASSWORD","a-long-private-test-password");
  for(const path of ["/", "/admin", "/api/booking", "/api/admin/orders", "/api/telegram"]) {
   expect(proxy(new NextRequest("https://event.example"+path)).status).toBe(401);
  }
  const headers={authorization:"Basic "+Buffer.from("tester:a-long-private-test-password").toString("base64")};
  expect(proxy(new NextRequest("https://event.example/admin",{headers})).status).toBe(200);
  expect(proxy(new NextRequest("https://event.example/api/telegram",{method:"POST"})).status).toBe(200);
  vi.stubEnv("PRIVATE_TEST_PASSWORD","");
  expect(proxy(new NextRequest("https://event.example/admin",{headers})).status).toBe(401);
 });
 it("rejects cross-origin and missing-origin mutations",()=>{
  vi.stubEnv("APP_URL","https://event.example");
  expect(()=>sameOrigin(new Request("https://event.example/api/booking",{method:"POST"}))).toThrow();
  expect(()=>sameOrigin(new Request("https://event.example/api/booking",{method:"POST",headers:{origin:"https://attacker.example"}}))).toThrow();
  expect(()=>sameOrigin(new Request("https://event.example/api/booking",{method:"POST",headers:{origin:"https://event.example"}}))).not.toThrow();
 });
 it("rejects wrong content types, malformed and oversized JSON",async()=>{
  await expect(readJson(new Request("https://event.example",{method:"POST",body:"x"}))).rejects.toThrow("JSON");
  await expect(readJson(new Request("https://event.example",{method:"POST",headers:{"Content-Type":"application/json"},body:"{"}))).rejects.toThrow("Некорректный");
  await expect(readJson(new Request("https://event.example",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({value:"x".repeat(17000)})}))).rejects.toThrow("Слишком");
 });
 it("Telegram rejects unknown organizers and wrong chats before processing data",async()=>{
  vi.stubEnv("APP_MODE","live");vi.stubEnv("TELEGRAM_ENABLED","true");vi.stubEnv("TELEGRAM_LEGAL_REVIEWED","true");vi.stubEnv("TELEGRAM_ALLOWED_IDS","123");vi.stubEnv("TELEGRAM_CHAT_ID","123");
  const click = (id: number, chatId: number, type: string) => ({
   update_id: 1, callback_query: { id: "click", from: { id }, data: "b:approve:WM-0000000000:0", message: {chat:{id:chatId,type}, message_id:7} }
  });
  await expect(handleTelegram(click(999,123,"private"))).rejects.toThrow("Доступ");
  await expect(handleTelegram(click(123,-999,"group"))).rejects.toThrow("Доступ");
 });
});
