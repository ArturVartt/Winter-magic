"use client";
import { createContext, useContext, useRef, useState, useEffect, type ReactNode, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { X, Minus, Plus } from "lucide-react";
import { event } from "@/config/event"; import { legal } from "@/config/legal"; import { money } from "@/lib/format";
const BookingContext = createContext<() => void>(() => {});
export function BookButton({ children = "Забронировать место", className = "button" }: { children?: ReactNode; className?: string }) {
 const open = useContext(BookingContext); return <button type="button" className={className} onClick={open}>{children}</button>;
}
export function BookingProvider({ children, demo }: { children: ReactNode; demo: boolean }) {
 const dialog = useRef<HTMLDialogElement>(null); const [quantity, setQuantity] = useState(1);
 const [name, setName] = useState(""); const [phone, setPhone] = useState("");
 const [consent, setConsent] = useState(false); const [terms, setTerms] = useState(false);
 const [busy, setBusy] = useState(false); const [error, setError] = useState("");
 const [available, setAvailable] = useState<number | null>(null); const key = useRef<string | null>(null); const router = useRouter();
 useEffect(() => { if (!demo) fetch("/api/availability", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(v => setAvailable(v?.available ?? null)).catch(() => {}); }, [demo]);
 function open() { setError(""); dialog.current?.showModal(); document.body.style.overflow = "hidden"; }
 function close() { dialog.current?.close(); document.body.style.overflow = ""; }
 async function submit(e: FormEvent) {
  e.preventDefault(); if (!consent || !terms) { setError("Отметьте оба согласия."); return; } setError(""); setBusy(true);
  try {
   if (demo) { close(); router.push("/order/demo?guests=" + quantity); return; }
   key.current ||= crypto.randomUUID();
   const response = await fetch("/api/booking", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, phone, quantity, consent, terms, documentVersion: legal.version, idempotencyKey: key.current }) });
   const result = await response.json(); if (!response.ok) throw new Error(result.error);
   key.current = null; close(); router.push(result.url);
  } catch(e) { setError(e instanceof Error ? e.message : "Не удалось создать заказ."); } finally { setBusy(false); }
 }
 function edit() { key.current = null; }
 return <BookingContext.Provider value={open}>{children}
 <dialog ref={dialog} className="booking-dialog" aria-labelledby="booking-title" onClose={() => { document.body.style.overflow = ""; }} onClick={e => { if (e.target === e.currentTarget) close(); }}>
 <div className="dialog-inner"><button className="icon-button dialog-close" aria-label="Закрыть бронирование" onClick={close}><X size={22} /></button>
 <p className="eyebrow">Время для себя</p><h2 id="booking-title">Ваше место<br/><em>за общим столом.</em></h2>
 {demo && <div className="notice">Демонстрация. Личные данные не вводятся, деньги не принимаются.</div>}
 <form onSubmit={submit}>
 <div className="field"><label htmlFor="guest-name">Как к вам обращаться</label><input id="guest-name" name="name" autoComplete="given-name" maxLength={80} required readOnly={demo} value={demo ? "Гость демоверсии" : name} onChange={e => { setName(e.target.value); edit(); }} placeholder="Ваше имя" /></div>
 <div className="field"><label htmlFor="guest-phone">Номер телефона</label><input id="guest-phone" name="phone" type="tel" autoComplete="tel" maxLength={24} required readOnly={demo} value={demo ? "Тестовый контакт" : phone} onChange={e => { setPhone(e.target.value); edit(); }} placeholder="+7 999 123-45-67" /></div>
 <div className="quantity-row"><div><span>Количество гостей</span><small>{available === null ? "Можно прийти вместе" : "Доступно мест: " + available}</small></div>
 <div className="stepper"><button type="button" aria-label="Уменьшить количество" disabled={quantity <= 1} onClick={() => { setQuantity(q => q - 1); edit(); }}><Minus size={16}/></button><output aria-live="polite">{quantity}</output><button type="button" aria-label="Увеличить количество" disabled={quantity >= Math.min(20, available ?? 20)} onClick={() => { setQuantity(q => q + 1); edit(); }}><Plus size={16}/></button></div></div>
 <div className="form-total"><span>Итого</span><strong>{money(event.priceRub * quantity)}</strong></div>
 <label className="check"><input type="checkbox" checked={consent} required onChange={e => setConsent(e.target.checked)}/><span>Даю <a href="/consent" target="_blank" rel="noreferrer">согласие на обработку персональных данных</a></span></label>
 <label className="check"><input type="checkbox" checked={terms} required onChange={e => setTerms(e.target.checked)}/><span>Принимаю <a href="/terms" target="_blank" rel="noreferrer">условия участия и оплаты</a> и <a href="/refund" target="_blank" rel="noreferrer">правила возврата</a></span></label>
 {error && <p className="error" role="alert">{error}</p>}
 <button type="submit" className="button full" disabled={busy || available === 0}>{busy ? "Создаём резерв…" : demo ? "Посмотреть демобронирование" : "Забронировать на 30 минут"}</button>
 <p className="form-note">Перевод по СБП. Оплату лично проверяет организатор.</p></form></div></dialog></BookingContext.Provider>;
}