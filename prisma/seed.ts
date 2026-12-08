import "dotenv/config";
import { db } from "../src/lib/db"; import { event, eventTitle } from "../src/config/event"; import { lockEvent } from "../src/lib/orders";
async function main() {
 const data = { title:eventTitle,city:event.city,startsAt:event.startsAt ? new Date(event.startsAt) : null,timeZone:event.timeZone,venueName:event.venue.name,venueAddress:event.venue.address,capacity:event.capacity,priceRub:event.priceRub,reservationMinutes:event.reservationMinutes,endsAt:event.startsAt ? new Date(Date.parse(event.startsAt)+2*3600000) : null };
 await db.event.upsert({where:{id:event.id},create:{id:event.id,...data},update:{}});
 await db.$transaction(async tx => {
  await lockEvent(tx,event.id);
  if(await tx.order.count({where:{eventId:event.id}})) { console.log("Event already has orders. Existing ticket details and capacity preserved; use a reviewed migration for changes."); return; }
  await tx.event.update({where:{id:event.id},data});
 });
 console.log("Event ready. No customer data or default admin accounts created.");
}
main().finally(()=>db.$disconnect());