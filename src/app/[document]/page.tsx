import { notFound } from "next/navigation"; import { legal } from "@/config/legal"; import { Header } from "@/components/Header"; import { Footer } from "@/components/Footer";
export const dynamic = "force-dynamic";
export function generateStaticParams() { return Object.keys(legal.documents).map(document => ({ document })); }
export async function generateMetadata({ params }: { params: Promise<{ document: string }> }) { const { document } = await params; const entry = legal.documents[document as keyof typeof legal.documents]; return { title: entry?.title || "Документ", robots: { index: legal.approved, follow: legal.approved } }; }
export default async function DocumentPage({ params }: { params: Promise<{ document: string }> }) {
 const { document } = await params; const entry = legal.documents[document as keyof typeof legal.documents]; if (!entry) notFound();
 return <><Header simple/><main id="main" className="document-page wrap"><p className="eyebrow">Документы</p><h1>{entry.title}</h1>{!legal.approved && <div className="notice">Документ пока не утверждён. В демоверсии реальные заказы не принимаются.</div>}{legal.operator && <p>Оператор: {legal.operator}</p>}{legal.requisites && <p>{legal.requisites}</p>}{entry.sections.map(([title, text]) => <section key={title}><h2>{title}</h2><p>{text}</p></section>)}{legal.contact && <p>Обращения: {legal.contact}</p>}</main><Footer/></>;
}
