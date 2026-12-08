import { db } from "./db";
import { expirePending, lockEvent } from "./orders";
import { flushNotifications } from "./telegram";
import { isLive, assertLiveReady } from "./readiness";
export async function runMaintenance() {
 if (!isLive()) return { mode: "demo" };
 assertLiveReady();
 const events = await db.event.findMany({ select: { id: true } });
 for (const e of events) await db.$transaction(async tx => { await lockEvent(tx, e.id); await expirePending(tx, e.id); });
 await db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
 await db.rateBucket.deleteMany({ where: { expiresAt: { lt: new Date() } } });
 const result = await flushNotifications();
 return { ok: true, ...result };
}