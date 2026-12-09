import { figurineIds } from "@/config/figurines";
import { Header } from "@/components/Header";
import { OrderView } from "@/components/OrderView";
import { isLive, launchProblems } from "@/lib/readiness";
import { notFound } from "next/navigation";
export const dynamic = "force-dynamic";
export const metadata = { title: "Ваш заказ", robots: { index: false, follow: false, noarchive: true } };
export default async function OrderPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ guests?: string; figurines?: string }> }) {
 const { token } = await params; const { guests, figurines } = await searchParams;
 const demo = token === "demo"; if (demo && isLive() && launchProblems().length === 0) notFound();
 return <><Header simple/><OrderView token={token} demo={demo} figurines={(figurines || "").split(",").filter(id => figurineIds.some(known => known === id)).slice(0, 20)} quantity={Math.max(1, Math.min(20, Number.parseInt(guests || "1") || 1))}/></>;
}