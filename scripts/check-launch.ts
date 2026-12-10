import "dotenv/config";
import { launchProblems } from "../src/lib/readiness";
import { db } from "../src/lib/db"; import { event, eventTitle } from "../src/config/event";
async function main() {
 const problems = launchProblems();
 if (problems.length) { console.error("Launch blocked:\n" + problems.join("\n")); process.exitCode = 1; return; }
 const saved = await db.event.findUnique({where:{id:event.id}});
 if (!saved || saved.title !== eventTitle || saved.priceRub !== event.priceRub || saved.startsAt?.toISOString() !== new Date(event.startsAt!).toISOString() || saved.venueAddress !== event.venue.address) problems.push("Event in PostgreSQL differs from approved config. Run db:seed before first booking; use a reviewed migration if orders exist.");
 if (await db.order.count({where:{eventId:event.id,cancelReason:"legacy_review"}})) problems.push("Review unresolved transfers from the previous booking flow in the organizer dashboard.");
 if (await db.organizer.count({where:{active:true}})<2) problems.push("Create two individual active organizer accounts.");
 if (problems.length) { console.error("Launch blocked:\n"+problems.join("\n"));process.exitCode=1; } else console.log("Technical launch gates passed. This does not certify legal compliance.");
}
main().catch(()=>{console.error("Launch check failed: database unavailable.");process.exitCode=1;}).finally(()=>db.$disconnect());
