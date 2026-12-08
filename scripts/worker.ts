import "dotenv/config";
import { runMaintenance } from "../src/lib/maintenance";
import { db } from "../src/lib/db";
let stop = false;
process.on("SIGTERM", () => { stop = true; });
process.on("SIGINT", () => { stop = true; });
async function main() {
 while (!stop) {
  try { await runMaintenance(); } catch { console.error("Maintenance tick failed; retrying next minute."); }
  for (let i=0; i<60 && !stop; i++) await new Promise(resolve => setTimeout(resolve,1000));
 }
 await db.$disconnect();
}
void main();
