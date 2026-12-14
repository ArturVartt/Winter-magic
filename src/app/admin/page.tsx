import { Header } from "@/components/Header"; import { AdminView } from "@/components/AdminView"; import { isLive } from "@/lib/readiness";
export const dynamic = "force-dynamic"; export const metadata = { title: "Кабинет организатора", robots: { index: false, follow: false, noarchive: true } };
export default function AdminPage() { return <><Header simple/><AdminView demo={!isLive()}/></>; }