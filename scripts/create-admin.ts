import "dotenv/config";
import { db } from "../src/lib/db";
import { passwordHash } from "../src/lib/crypto";
import { createInterface } from "node:readline/promises";
async function main() {
 if (!process.stdin.isTTY) throw new Error("Use an interactive terminal; do not put passwords in arguments.");
 const rl = createInterface({ input: process.stdin, output: process.stdout });
 const username = (await rl.question("Organizer username (individual account): ")).trim();
 rl.close();
 if (!/^[a-zA-Z0-9_.-]{3,64}$/.test(username)) throw new Error("Username: 3-64 Latin letters, digits, dot, underscore or hyphen.");
 process.stdout.write("Password (hidden, at least 14 characters): ");
 process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.setEncoding("utf8");
 const password = await new Promise<string>((resolve, reject) => {
  let value = "";
  const handler = (chunk: string) => {
   for (const c of chunk) {
    if (c === "\u0003") { process.stdin.off("data", handler); reject(new Error("Cancelled")); return; }
    if (c === "\r" || c === "\n") { process.stdin.off("data", handler); resolve(value); return; }
    if (c === "\u007f" || c === "\b") value = value.slice(0, -1); else if (value.length < 256) value += c;
   }
  }; process.stdin.on("data", handler);
 }).finally(() => { process.stdin.setRawMode(false); process.stdin.pause(); process.stdout.write("\n"); });
 if (password.length < 14) throw new Error("Password too short.");
 await db.organizer.create({ data: { username, passwordHash: passwordHash(password) } });
 console.log("Individual organizer account created.");
}
main().catch(() => { console.error("Account was not created. Check username, password requirements and database connection."); process.exitCode = 1; }).finally(() => db.$disconnect());