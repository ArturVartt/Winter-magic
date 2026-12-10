"use client";
import { createContext, useContext, useLayoutEffect, useRef, useState, type ChangeEvent, type ReactNode, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { figurineSummary, shortage } from "@/config/figurines";
import { calculateInventory, initialStock, maxGuestsPerOrder, type Inventory } from "@/lib/booking-state";
import { X, Minus, Plus } from "lucide-react";
import { event } from "@/config/event"; import { money } from "@/lib/format";
import { formatPhoneDigits, normalizePhone, phoneError } from "@/lib/phone";
import styles from "./Booking.module.css";
const BookingContext = createContext<() => void>(() => {});
export function BookButton({ children = "Оставить заявку", className = "button" }: { children?: ReactNode; className?: string }) {
 const open = useContext(BookingContext); return <button type="button" className={className} onClick={open}>{children}</button>;
}
export function BookingProvider({ children, demo }: { children: ReactNode; demo: boolean }) {
 const dialog = useRef<HTMLDialogElement>(null); const [quantity, setQuantity] = useState(1);
 const [choices, setChoices] = useState<string[]>([]);
 const [stock, setStock] = useState<Inventory["figurines"]>(() => calculateInventory([], event.capacity, initialStock).figurines);
 const [priceRub, setPriceRub] = useState(event.priceRub);
 const [stockReady, setStockReady] = useState(demo);
 const [stockLoading, setStockLoading] = useState(false);
 const [stockUnavailable, setStockUnavailable] = useState(false);
 const stockRequest = useRef(false);
 const selected = Array.from({ length: quantity }, (_, i) => choices[i] || "");
 const [name, setName] = useState(""); const [phone, setPhone] = useState("");
 const phoneInput = useRef<HTMLInputElement>(null);
 const phoneCaret = useRef<number | null>(null);
 useLayoutEffect(() => {
  const cursor = phoneCaret.current;
  phoneCaret.current = null;
  const input = phoneInput.current;
  if (cursor !== null && input && document.activeElement === input) input.setSelectionRange(cursor, cursor);
 }, [phone]);
 const [telegramUsername, setTelegramUsername] = useState("");
 const [reviewing, setReviewing] = useState(false);
 const [busy, setBusy] = useState(false); const [error, setError] = useState("");
 const submitting = useRef(false);
 const [available, setAvailable] = useState<number | null>(null); const key = useRef<string | null>(null); const router = useRouter();
 async function refreshStock() {
  if (demo || stockRequest.current) return;
  stockRequest.current = true;
  setStockLoading(true);
  setStockUnavailable(false);
  try {
   const response = await fetch("/api/availability", { cache: "no-store", signal: AbortSignal.timeout(6000) });
   const data = await response.json();
   if (!response.ok || !Array.isArray(data.figurines)) throw new Error(data.error || "Не удалось загрузить остатки фигурок.");
   setAvailable(data.available); setStock(data.figurines); setPriceRub(data.priceRub); setStockReady(true);
  } catch {
   setStockReady(false);
   setAvailable(null);
   setStockUnavailable(true);
  } finally {
   stockRequest.current = false;
   setStockLoading(false);
  }
 }
 function open() { setError(""); setReviewing(false); void refreshStock(); dialog.current?.showModal(); document.body.style.overflow = "hidden"; }
 function close() { dialog.current?.close(); document.body.style.overflow = ""; }
 function changePhone(e: ChangeEvent<HTMLInputElement>) {
  const input = e.currentTarget;
  const raw = input.value;
  const digits = raw.replace(/\D/g, "");
  const normalized = normalizePhone(raw);
  if ((raw.trim().startsWith("+") || digits.length > 10) && !normalized) {
   setError(phoneError);
   return;
  }
  const next = normalized ? normalized.slice(2) : digits;
  const selection = input.selectionStart ?? raw.length;
  let before = Math.max(0, raw.slice(0, selection).replace(/\D/g, "").length - (digits.length - next.length));
  const formatted = formatPhoneDigits(next);
  let cursor = 0;
  while (before > 0 && cursor < formatted.length) if (/\d/.test(formatted[cursor++])) before--;
  if (next !== phone) phoneCaret.current = selection < raw.length ? cursor : null;
  setPhone(next);
  setError("");
  edit();
 }
 async function submit(e: FormEvent) {
  e.preventDefault();
  if (submitting.current) return;
  const contactPhone = normalizePhone(phone);
  if (!demo && !contactPhone) { setError(phoneError); document.getElementById("guest-phone")?.focus(); return; }
  if (quantity > (available ?? event.capacity)) { setError("Недостаточно мест. Уменьшите число гостей."); return; }
  if (selected.some(id => !id)) { setError("Выберите фигурку для каждого гостя."); return; }
  const missing = stockReady && shortage(selected, stock); if (missing) { setError("Недостаточно фигурок «" + missing.name + "»."); return; }
  setError("");
  if (!reviewing) { setReviewing(true); return; }
  submitting.current = true;
  setBusy(true);
  try {
   if (demo) { close(); router.push("/order/demo?guests=" + quantity + "&figurines=" + encodeURIComponent(selected.join(","))); return; }
   key.current ||= crypto.randomUUID();
   const response = await fetch("/api/booking", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, phone: contactPhone, telegramUsername, quantity, figurines: selected, idempotencyKey: key.current }) });
   const result = await response.json();
   if (!response.ok) {
    if (response.status === 409) { setReviewing(false); void refreshStock(); }
    throw new Error(result.error);
   }
   key.current = null; close(); router.push(result.url);
  } catch(e) { setError(e instanceof Error ? e.message : "Не удалось отправить заявку."); }
  finally { submitting.current = false; setBusy(false); }
 }
 function edit() { key.current = null; }
 return <BookingContext.Provider value={open}>{children}
 <dialog ref={dialog} className="booking-dialog" aria-labelledby="booking-title" onClose={() => { document.body.style.overflow = ""; }} onClick={e => { if (e.target === e.currentTarget) close(); }}>
 <div className="dialog-inner"><button className="icon-button dialog-close" aria-label="Закрыть бронирование" onClick={close}><X size={22} /></button>
 <p className="eyebrow">Время для себя</p><h2 id="booking-title">Ваше место<br/><em>за общим столом.</em></h2>
 {demo && <div className="notice">Демонстрация. Личные данные не вводятся, деньги не принимаются.</div>}
 <form onSubmit={submit}>
 {!reviewing ? <>
 <div className="field"><label htmlFor="guest-name">Как к вам обращаться</label><input id="guest-name" name="name" autoComplete="given-name" maxLength={80} required readOnly={demo} value={demo ? "Гость демоверсии" : name} onChange={e => { setName(e.target.value); edit(); }} placeholder="Ваше имя" /></div>
 <div className="field">
  <label htmlFor="guest-phone">Номер телефона</label>
  <div className={demo ? undefined : styles.phoneField}>
   {!demo && <span id="guest-phone-prefix" className={styles.phonePrefix}>+7</span>}
   <input ref={phoneInput} id="guest-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" required readOnly={demo}
    value={demo ? "Тестовый контакт" : formatPhoneDigits(phone)} onChange={changePhone}
    aria-describedby={demo ? undefined : "guest-phone-prefix"} placeholder="999 123-45-67"/>
  </div>
 </div>
 <div className="field"><label htmlFor="guest-telegram">Имя пользователя в Telegram</label><input id="guest-telegram" name="telegramUsername" autoComplete="off" autoCapitalize="none" spellCheck={false} pattern="@?[A-Za-z][A-Za-z0-9_]{4,31}" maxLength={33} required readOnly={demo} value={demo ? "@demo_winter_guest" : telegramUsername} onChange={e => { setTelegramUsername(e.target.value); edit(); }} placeholder="@username" /></div>
 <div className="quantity-row"><div><span>Количество гостей</span><small>{available === null ? "Можно прийти вместе" : "Доступно мест: " + available}</small></div>
 <div className="stepper"><button type="button" aria-label="Уменьшить количество" disabled={quantity <= 1} onClick={() => { setQuantity(q => q - 1); setChoices(selected.slice(0, -1)); edit(); }}><Minus size={16}/></button><output aria-live="polite">{quantity}</output><button type="button" aria-label="Увеличить количество" disabled={quantity >= Math.min(maxGuestsPerOrder, available ?? event.capacity)} onClick={() => { setQuantity(q => q + 1); edit(); }}><Plus size={16}/></button></div></div>
 <fieldset className="figurine-selection"><legend>Выберите фигурки</legend>
 <p className="fine-print">По одной на каждого гостя. После отправки заявки места и фигурки временно резервируются.</p>
 {selected.map((id, i) => <div className="field" key={i}><label htmlFor={"figurine-" + i}>Фигурка для гостя {i + 1}</label>
 <select id={"figurine-" + i} required disabled={busy} value={id} onChange={e => { const next = [...selected]; next[i] = e.target.value; setChoices(next); edit(); }}>
 <option value="">Выберите фигурку</option>{stock.map(f => <option key={f.id} value={f.id} disabled={stockReady && f.available <= selected.filter((v, index) => index !== i && v === f.id).length}>{f.name}{stockReady ? ` — осталось ${f.available}` : ""}</option>)}
 </select></div>)}
 {stockLoading && <p className="fine-print" role="status">Уточняем остатки. Фигурку уже можно выбрать.</p>}
 {stockUnavailable && <p className="fine-print">Проверим наличие при отправке заявки. <button type="button" className="text-cta" onClick={refreshStock}>Обновить остатки</button></p>}
 </fieldset>
 <div className="form-total"><span>Итого</span><strong>{money(priceRub * quantity)}</strong></div>
 </> : <>
 <h3>Проверьте заявку</h3>
 <dl className="detail-list">
  <div><dt>Имя</dt><dd>{demo ? "Гость демоверсии" : name}</dd></div>
  <div><dt>Телефон</dt><dd>{demo ? "Тестовый контакт" : "+7 " + formatPhoneDigits(phone)}</dd></div>
  <div><dt>Telegram</dt><dd>{demo ? "@demo_winter_guest" : telegramUsername}</dd></div>
  <div><dt>Гостей</dt><dd>{quantity}</dd></div>
  <div><dt>Фигурки</dt><dd>{figurineSummary(selected)}</dd></div>
  <div><dt>Итого</dt><dd>{money(priceRub * quantity)}</dd></div>
 </dl>
 <button className="text-cta" type="button" disabled={busy} onClick={() => setReviewing(false)}>Изменить заявку</button>
 </>}
 {error && <p className="error" role="alert">{error}</p>}
 <button type="submit" className="button full" disabled={busy || available === 0}>{busy ? "Отправляем…" : reviewing ? "Оставить заявку" : "Проверить заявку"}</button>
 <p className="form-note">Организатор свяжется с вами для согласования оплаты и подтверждения бронирования.</p></form></div></dialog></BookingContext.Provider>;
}
