import { figurineIds } from "@/config/figurines";
import { Header } from "@/components/Header";
import { OrderView } from "@/components/OrderView";
import { isLive, launchProblems } from "@/lib/readiness";
import { notFound } from "next/navigation";
export const dynamic = "force-dynamic";
export const metadata = { title: "Ваш заказ", robots: { index: false, follow: false, noarchive: true } };
export default async function OrderPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ guests?: string; figurines?: string; ticket?: string }> }) {
 const { token } = await params; const { guests, figurines, ticket } = await searchParams;
 const demo = token === "demo"; if (demo && isLive() && launchProblems().length === 0) notFound();
 const quantity = Math.max(1, Math.min(20, typeof guests === "string" ? Number.parseInt(guests, 10) || 1 : 1));
 const choices = typeof figurines === "string" ? figurines.split(",").filter(id => figurineIds.some(known => known === id)).slice(0, quantity) : [];
 return <><Header simple/><OrderView token={token} demo={demo} demoTicket={demo && ticket === "1"} figurines={choices} quantity={quantity}/></>;
}
