import { describe,it,expect,vi,afterEach } from "vitest";
import { sameOrigin,readJson } from "@/lib/security";
import { handleTelegram } from "@/lib/telegram";
afterEach(()=>vi.unstubAllEnvs());
describe("request boundaries",()=>{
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
