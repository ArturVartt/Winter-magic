"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { event } from "@/config/event";
import { figurineSummary, figurines, type FigurineId } from "@/config/figurines";
import {
 bookingLabels, bookingStats, bookingTransition, calculateInventory, cancelLabels, checkInventoryLimits,
 hasTicket, initialStock, isOpen, maxGuestsPerOrder, paymentLabels, reservationDeadline, type BookingState, type Stock
} from "@/lib/booking-state";
import { money, stamp } from "@/lib/format";
import { adminActionSchema, inventorySchema, type AdminAction } from "@/lib/validation";

type Request = { id: string; kind: string; status: string; resolution: string | null };
type Audit = { id: string; actor: string; action: string; detail: string | null; createdAt: string };
type AdminOrder = Omit<BookingState, "expiresAt"> & {
 id: string; number: string; name: string | null; phone: string | null; telegramUsername: string | null;
 expiresAt: string; createdAt: string; version: number; anonymizedAt: string | null;
 requests: Request[]; audits: Audit[]; telegramDelivery: { sentAt: string | null; attempts: number } | null;
};
type InventorySettings = { capacity: number; figurineStock: Stock };
type Dashboard = { orders: AdminOrder[]; stats: ReturnType<typeof bookingStats> };
type PromptAction = "approve" | "markPaid" | "cancel" | "latePayment" | "refund" | "closeLegacy" | "anonymize" | "resolveRequest";
type Prompt = { action: PromptAction; expectedVersion: number; requestId?: string };
const actions: Record<string, string> = {
 created: "Заявка создана", expire: "Резерв истёк", startReview: "Взяли в работу",
 awaitPayment: "Ожидает оплаты", approve: "Одобрить", markPaid: "Отметить оплату", cancel: "Отменить заказ",
 restore: "Восстановить резерв", latePayment: "Отметить запоздавший перевод", refund: "Подтвердить возврат",
 edit: "Состав изменён", closeLegacy: "Закрыть без оплаты", attendance: "Отметка посещения",
 anonymize: "Обезличить данные", resolveRequest: "Закрыть обращение"
};
const promptText: Record<PromptAction, string> = {
 approve: "Деньги получены. Подтверждаю бронь.",
 markPaid: "Деньги получены. Бронь пока не подтверждаю.",
 cancel: "Подтверждаю отмену заказа.",
 latePayment: "Деньги получены после закрытия заказа. Перевод нужно вернуть.",
 refund: "Я выполнил возврат и проверил, что перевод проведён.",
 closeLegacy: "Сверил старый заказ. Перевод не поступал.",
 anonymize: "Подтверждаю необратимое обезличивание данных.",
 resolveRequest: "Подтверждаю решение по обращению."
};

function demoOrders(): AdminOrder[] {
 const now = new Date();
 const common = {
  name: "Тестовый гость", phone: null, telegramUsername: "demo_winter_guest",
  expiresAt: reservationDeadline(now, null).toISOString(), createdAt: now.toISOString(), version: 0,
  anonymizedAt: null, cancelReason: null, requests: [], audits: [],
  telegramDelivery: { sentAt: now.toISOString(), attempts: 1 }
 };
 return [
  { ...common, id: "demo-1", number: "WM-DEMO01", bookingStatus: "new", paymentStatus: "unpaid",
   quantity: 2, figurines: ["hagrid", "harry"], amountRub: 2 * event.priceRub, arrived: 0 },
  { ...common, id: "demo-2", number: "WM-DEMO02", bookingStatus: "confirmed", paymentStatus: "paid",
   quantity: 3, figurines: ["ron", "ron", "malfoy"], amountRub: 3 * event.priceRub, arrived: 1 },
  { ...common, id: "demo-3", number: "WM-DEMO03", bookingStatus: "waiting_payment", paymentStatus: "unpaid",
   quantity: 1, figurines: ["hermione"], amountRub: event.priceRub, arrived: 0 }
 ];
}

async function adminFetch<T>(path: string, method = "GET", data?: unknown): Promise<T> {
 const response = await fetch(path, {
  cache: "no-store", method,
  ...(data !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) } : {})
 });
 const result = await response.json();
 if (!response.ok) throw new Error(result.error || "Не удалось выполнить действие.");
 return result;
}

function InventoryPanel({ stats, busy, onSave }: {
 stats: Dashboard["stats"]; busy: boolean; onSave: (input: InventorySettings) => Promise<boolean>;
}) {
 const [draft, setDraft] = useState<{ capacity: string; figurineStock: Record<FigurineId, string> } | null>(null);
 function edit() {
  setDraft({ capacity: String(stats.capacity), figurineStock: Object.fromEntries(stats.figurines.map(f => [f.id, String(f.stock)])) as Record<FigurineId, string> });
 }
 async function save(e: FormEvent) {
  e.preventDefault();
  if (!draft) return;
  const parsed = inventorySchema.safeParse({
   capacity: Number(draft.capacity), figurineStock: Object.fromEntries(figurines.map(f => [f.id, Number(draft.figurineStock[f.id])]))
  });
  if (parsed.success && await onSave(parsed.data)) setDraft(null);
 }
 return <section className="panel" aria-labelledby="stock-heading">
  <h2 id="stock-heading">Остатки фигурок</h2>
  <p>{stats.figurines.map(f => `${f.name}: ${f.available} из ${f.stock}`).join(" · ")}</p>
  {!draft ? <button className="text-cta" onClick={edit}>Изменить вместимость и запасы</button> : <form onSubmit={save}>
   <div className="field"><label htmlFor="capacity">Общая вместимость</label>
    <input id="capacity" type="number" min={1} max={10000} required value={draft.capacity} onChange={e => setDraft({...draft, capacity: e.target.value})}/>
   </div>
   {figurines.map(f => <div className="field" key={f.id}>
    <label htmlFor={"stock-" + f.id}>Всего: {f.name}</label>
    <input id={"stock-" + f.id} type="number" min={0} max={10000} required value={draft.figurineStock[f.id]}
     onChange={e => setDraft({...draft, figurineStock: {...draft.figurineStock, [f.id]: e.target.value}})}/>
   </div>)}
   <div className="order-actions">
    <button className="button button-small" disabled={busy}>Сохранить запасы</button>
    <button className="button button-outline button-small" type="button" onClick={() => setDraft(null)}>Назад</button>
   </div>
  </form>}
 </section>;
}

function OrderEditor({ order, busy, onSave }: {
 order: AdminOrder; busy: boolean; onSave: (input: AdminAction) => Promise<boolean>;
}) {
 const [draft, setDraft] = useState<{ version: number; figurines: string[] } | null>(null);
 if (!draft) return <button className="text-cta" disabled={busy} onClick={() => setDraft({
  version: order.version, figurines: Array.from({ length: order.quantity }, (_, i) => order.figurines[i] ?? "")
 })}>Изменить состав</button>;
 return <form className="figurine-selection" onSubmit={async e => {
  e.preventDefault();
  const parsed = adminActionSchema.safeParse({ action: "edit", expectedVersion: draft.version, quantity: draft.figurines.length, figurines: draft.figurines });
  if (parsed.success && await onSave(parsed.data)) setDraft(null);
 }}>
  <div className="field"><label htmlFor="edit-quantity">Количество гостей</label>
   <select id="edit-quantity" value={draft.figurines.length} onChange={e => setDraft({
    ...draft, figurines: Array.from({ length: Number(e.target.value) }, (_, i) => draft.figurines[i] ?? "")
   })}>{Array.from({ length: maxGuestsPerOrder }, (_, i) => <option key={i}>{i + 1}</option>)}</select>
  </div>
  {draft.figurines.map((id, i) => <div className="field" key={i}>
   <label htmlFor={"admin-figurine-" + i}>Фигурка для гостя {i + 1}</label>
   <select id={"admin-figurine-" + i} required value={id} onChange={e => setDraft({
    ...draft, figurines: draft.figurines.map((value, index) => index === i ? e.target.value : value)
   })}>
    <option value="">Выберите фигурку</option>
    {figurines.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
   </select>
  </div>)}
  <div className="order-actions">
   <button className="button button-small" disabled={busy || draft.version !== order.version}>Сохранить выбор</button>
   <button className="button button-outline button-small" type="button" onClick={() => setDraft(null)}>Назад</button>
  </div>
  {draft.version !== order.version && <p>Заказ изменился. Откройте редактирование заново.</p>}
 </form>;
}

export function AdminView({ demo }: { demo: boolean }) {
 const [orders, setOrders] = useState<AdminOrder[]>(() => demo ? demoOrders() : []);
 const [stats, setStats] = useState<Dashboard["stats"] | null>(null);
 const [settings, setSettings] = useState<InventorySettings>({ capacity: event.capacity, figurineStock: initialStock });
 const [loggedIn, setLoggedIn] = useState(demo);
 const [loading, setLoading] = useState(!demo);
 const [busy, setBusy] = useState(false);
 const [error, setError] = useState("");
 const [notice, setNotice] = useState("");
 const [search, setSearch] = useState("");
 const [bookingFilter, setBookingFilter] = useState("");
 const [paymentFilter, setPaymentFilter] = useState("");
 const [tab, setTab] = useState("orders");
 const [selectedId, setSelectedId] = useState<string | null>(null);
 const [prompt, setPrompt] = useState<Prompt | null>(null);
 const [ticketUrl, setTicketUrl] = useState("");
 const [username, setUsername] = useState("");
 const [password, setPassword] = useState("");
 const linkHandled = useRef(false);
 const requestSequence = useRef(0);
 const now = new Date();
 const demoInventory = calculateInventory(orders, settings.capacity, settings.figurineStock, now);
 const derived = demo ? bookingStats(orders, demoInventory, now) : stats;
 const selected = orders.find(order => order.id === selectedId);

 const load = useCallback(async () => {
  if (demo) return;
  const sequence = ++requestSequence.current;
  try {
   const response = await fetch("/api/admin/orders", { cache: "no-store" });
   if (sequence !== requestSequence.current) return;
   if (response.status === 401) {
    setLoggedIn(false); setOrders([]); setStats(null); setSelectedId(null); setTicketUrl("");
    return;
   }
   const result = await response.json() as Dashboard & { error?: string };
   if (sequence !== requestSequence.current) return;
   if (!response.ok) throw new Error(result.error);
   setOrders(result.orders); setStats(result.stats); setLoggedIn(true);
   if (!linkHandled.current) {
    linkHandled.current = true;
    const number = new URLSearchParams(location.search).get("order");
    const found = number && result.orders.find(order => order.number === number);
    if (found) setSelectedId(found.id);
   }
  } catch (e) { setError(e instanceof Error ? e.message : "Не удалось загрузить заказы."); }
  finally { setLoading(false); }
 }, [demo]);

 useEffect(() => {
  if (demo) return;
  void load();
  const interval = setInterval(() => { if (!document.hidden) void load(); }, 15000);
  return () => clearInterval(interval);
 }, [demo, load]);
 useEffect(() => { if (selectedId) document.getElementById("order-details")?.scrollIntoView({ block: "start" }); }, [selectedId]);

 async function run(task: () => Promise<void>, success?: string) {
  setBusy(true); setError(""); setNotice("");
  try { await task(); if (success) setNotice(success); return true; }
  catch (e) { setError(e instanceof Error ? e.message : "Не удалось выполнить действие."); return false; }
  finally { setBusy(false); }
 }

 function perform(action: AdminAction) {
  if (!selected) return Promise.resolve(false);
  return run(async () => {
   if (!demo) {
    try { await adminFetch("/api/admin/orders/" + selected.id, "POST", action); }
    finally { await load(); }
   } else {
    if (selected.version !== action.expectedVersion) throw new Error("Заказ уже изменился.");
    if (action.action === "retryTelegram") {
     setOrders(current => current.map(order => order.id === selected.id
      ? { ...order, telegramDelivery: { sentAt: now.toISOString(), attempts: 1 } } : order));
    } else {
     let next = { ...selected };
     if (action.action === "anonymize") {
      if (selected.bookingStatus !== "cancelled" || selected.paymentStatus === "refund_pending" || selected.cancelReason === "legacy_review") {
       throw new Error("Сначала завершите заказ и расчёты.");
      }
      next = {...next, name: null, phone: null, telegramUsername: null, anonymizedAt: now.toISOString()};
     } else if (action.action === "resolveRequest") {
      next.requests = next.requests.map(request => request.id === action.requestId
       ? {...request, status: "resolved", resolution: action.reason} : request);
     } else {
      const patch = bookingTransition(selected, action, {
       now, startsAt: null,
       inventory: calculateInventory(orders.filter(order => order.id !== selected.id), settings.capacity, settings.figurineStock, now)
      });
      next = {...next, ...patch, expiresAt: patch.expiresAt ? new Date(patch.expiresAt).toISOString() : selected.expiresAt};
     }
     next.version++;
     next.audits = [{ id: crypto.randomUUID(), actor: "demo", action: action.action, detail: null, createdAt: now.toISOString() }, ...next.audits];
     setOrders(current => current.map(order => order.id === next.id ? next : order));
    }
   }
   setPrompt(null); setTicketUrl("");
  }, action.action === "retryTelegram" ? "Карточка поставлена в очередь." : "Заказ обновлён.");
 }

 async function saveSettings(input: InventorySettings) {
  return run(async () => {
   if (demo) {
    checkInventoryLimits(orders, input.capacity, input.figurineStock, now);
    setSettings(input);
   } else {
    await adminFetch("/api/admin/orders", "PATCH", input);
    await load();
   }
  }, "Запасы обновлены.");
 }

 async function copyTicket(order: AdminOrder) {
  await run(async () => {
   const path = demo ? "/order/demo?guests=" + order.quantity + "&figurines=" +
    encodeURIComponent(order.figurines.join(",")) + "&ticket=1"
    : (await adminFetch<{ path: string }>("/api/admin/orders/" + order.id)).path;
   const url = new URL(path, location.origin).href;
   setTicketUrl(url);
   try { await navigator.clipboard.writeText(url); setNotice("Ссылка на билет скопирована."); }
   catch { setNotice("Скопируйте ссылку из поля под заказом."); }
  });
 }

 if (loading) return <main className="wrap empty-page" id="main"><p role="status">Загружаем кабинет…</p></main>;
 if (!loggedIn) return <main id="main" className="wrap">
  <form className="panel login-panel" onSubmit={e => {
   e.preventDefault();
   void run(async () => { await adminFetch("/api/admin/login", "POST", { username, password }); setPassword(""); await load(); });
  }}>
   <h1>Кабинет организатора</h1>
   <div className="field"><label htmlFor="username">Логин</label><input id="username" autoComplete="username" required maxLength={64} value={username} onChange={e => setUsername(e.target.value)}/></div>
   <div className="field"><label htmlFor="password">Пароль</label><input id="password" type="password" autoComplete="current-password" required maxLength={256} value={password} onChange={e => setPassword(e.target.value)}/></div>
   {error && <p className="error" role="alert">{error}</p>}
   <button className="button full" disabled={busy}>Войти в кабинет</button>
  </form>
 </main>;

 const query = search.trim().toLowerCase().replace(/^@/, "");
 const phoneQuery = /^[\d+()\s-]{4,}$/.test(query) ? query.replace(/\D/g, "") : "";
 const visible = orders.filter(order =>
  (!bookingFilter || order.bookingStatus === bookingFilter) && (!paymentFilter || order.paymentStatus === paymentFilter) &&
  (tab !== "checkin" || hasTicket(order)) &&
  (tab !== "review" || order.bookingStatus === "new" || order.cancelReason === "legacy_review" || order.paymentStatus === "refund_pending") &&
  (!query || [order.number, order.name, order.phone, order.telegramUsername].some(value => value?.toLowerCase().includes(query)) ||
   (phoneQuery && order.phone?.replace(/\D/g, "").includes(phoneQuery)))
 );
 const open = selected && isOpen(selected.bookingStatus);
 const unpaid = selected?.paymentStatus === "unpaid";
 const paid = selected?.paymentStatus === "paid";
 const cancelled = selected?.bookingStatus === "cancelled";
 const choose = (action: PromptAction, requestId?: string) => {
  if (selected) setPrompt({ action, expectedVersion: selected.version, requestId });
 };
 function submitPrompt(e: FormEvent<HTMLFormElement>) {
  e.preventDefault();
  if (!prompt) return;
  const data = new FormData(e.currentTarget);
  const payload = {
   action: prompt.action, expectedVersion: prompt.expectedVersion, checked: data.get("checked") === "on",
   ...(prompt.requestId && { requestId: prompt.requestId }),
   ...(["anonymize", "resolveRequest"].includes(prompt.action) && { reason: data.get("reason") })
  };
  const parsed = adminActionSchema.safeParse(payload);
  if (parsed.success) void perform(parsed.data);
  else setError("Проверьте поля и подтвердите действие.");
 }

 return <main id="main" className="admin-page wrap">
  {demo && <div className="notice">Демонстрационный кабинет · Все заказы и контакты вымышлены. Изменения действуют до обновления страницы.</div>}
  <div className="admin-heading"><h1>Кабинет организатора</h1>{!demo && <button className="button button-outline" onClick={() => void run(async () => {
   await adminFetch("/api/admin/login", "DELETE");
   requestSequence.current++;
   setLoggedIn(false); setOrders([]); setStats(null); setTicketUrl(""); setSelectedId(null);
  })}>Выйти</button>}</div>
  {error && <p className="error" role="alert">{error}</p>}
  {notice && <p className="success" role="status">{notice}</p>}
  <div className="admin-tabs" role="tablist" aria-label="Разделы кабинета">
   {[["orders", "Заказы"], ["review", "Требуют внимания"], ["checkin", "Встречаем гостей"]].map(([key, label]) =>
    <button key={key} role="tab" aria-selected={tab === key} onClick={() => { setTab(key); setBookingFilter(""); setPaymentFilter(""); }}>{label}</button>)}
  </div>
  {derived && <>
   <div className="stats">{[
    ["Всего мест", derived.capacity], ["Подтверждено гостей", derived.confirmed], ["Свободно мест", derived.available],
    ["Мест в резерве", derived.reserved], ["Новых заявок", derived.newCount], ["Оплачено заказов", derived.paidCount],
    ["Получено за вычетом возвратов", money(derived.received)], ["К возврату", money(derived.refundsDue)],
    ["Сумма открытых неоплаченных заявок", money(derived.potential)], ["Пришли", derived.arrived]
   ].map(([label, value]) => <div className="stat" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
   <InventoryPanel stats={derived} busy={busy} onSave={saveSettings}/>
  </>}
  <div className="admin-toolbar booking-toolbar">
   <div className="field"><label htmlFor="order-search">Найти заказ</label><input id="order-search" placeholder="Номер, имя, телефон или Telegram" value={search} onChange={e => setSearch(e.target.value)}/></div>
   <div className="field"><label htmlFor="status-filter">Бронирование</label><select id="status-filter" value={bookingFilter} onChange={e => setBookingFilter(e.target.value)}>
    <option value="">Все статусы</option>{Object.entries(bookingLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
   </select></div>
   <div className="field"><label htmlFor="payment-filter">Оплата</label><select id="payment-filter" value={paymentFilter} onChange={e => setPaymentFilter(e.target.value)}>
    <option value="">Все статусы</option>{Object.entries(paymentLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
   </select></div>
  </div>
  {!demo && <button className="text-cta" onClick={() => void load()}>Обновить</button>}
  <table className="admin-table"><thead><tr><th>Заказ</th><th>Гость</th><th>Гости и сумма</th><th>Бронирование</th><th>Оплата</th></tr></thead>
   <tbody>{visible.map(order => <tr key={order.id}>
    <td><button className="order-row-button" onClick={() => { setPrompt(null); setTicketUrl(""); setSelectedId(order.id); }}>{order.number}</button><small>{stamp(order.createdAt)}</small></td>
    <td>{order.name || "Данные удалены"}{order.phone && <small>{order.phone}</small>}</td>
    <td>{order.quantity} чел.<small>{money(order.amountRub)}</small></td>
    <td>{bookingLabels[order.bookingStatus]}{order.cancelReason && <small>{cancelLabels[order.cancelReason]}</small>}</td>
    <td>{paymentLabels[order.paymentStatus]}</td>
   </tr>)}</tbody>
  </table>
  {!visible.length && <p className="no-results">Заказы не найдены.</p>}
  {selected && <section className="panel admin-detail" id="order-details" key={selected.id}>
   <div className="admin-detail-head"><h2>Заказ {selected.number}</h2><button className="text-cta" onClick={() => { setSelectedId(null); setPrompt(null); setTicketUrl(""); }}>Закрыть заказ</button></div>
   <div className="admin-detail-grid">
    <div>
     <dl className="detail-list">
      <div><dt>Гость</dt><dd>{selected.name || "Данные удалены"}</dd></div>
      {selected.phone && <div><dt>Телефон</dt><dd>{selected.phone}</dd></div>}
      <div><dt>Telegram</dt><dd>{selected.telegramUsername ? demo ? "@" + selected.telegramUsername
       : <a className="underlined" href={"https://t.me/" + selected.telegramUsername} target="_blank" rel="noreferrer">{"@" + selected.telegramUsername}</a> : "—"}</dd></div>
      <div><dt>Гостей</dt><dd>{selected.quantity}</dd></div>
      <div><dt>Фигурки</dt><dd>{figurineSummary(selected.figurines)}</dd></div>
      <div><dt>Сумма</dt><dd>{money(selected.amountRub)}</dd></div>
      <div><dt>Бронь</dt><dd>{bookingLabels[selected.bookingStatus]}</dd></div>
      <div><dt>Оплата</dt><dd>{paymentLabels[selected.paymentStatus]}</dd></div>
      {open && unpaid && <div><dt>Резерв до</dt><dd>{stamp(selected.expiresAt)}</dd></div>}
      {open && paid && <div><dt>Резерв</dt><dd>До решения организатора</dd></div>}
      {selected.cancelReason && <div><dt>Причина</dt><dd>{cancelLabels[selected.cancelReason] ?? "—"}</dd></div>}
      <div><dt>Карточка в Telegram</dt><dd>{!selected.telegramDelivery ? "Нет карточки" : selected.telegramDelivery.sentAt ? "Обновлена"
       : selected.telegramDelivery.attempts >= 8 ? "Не доставлена" : selected.telegramDelivery.attempts ? "Ожидает повтора" : "В очереди"}</dd></div>
     </dl>
     {open && unpaid && !prompt && <OrderEditor order={selected} busy={busy} onSave={perform}/>}
     <div className="order-actions">
      {selected.bookingStatus === "new" && unpaid && <button className="button button-outline button-small" disabled={busy} onClick={() => void perform({action:"startReview", expectedVersion:selected.version})}>Взять в работу</button>}
      {(selected.bookingStatus === "new" || selected.bookingStatus === "in_progress") && unpaid && <button className="button button-outline button-small" disabled={busy} onClick={() => void perform({action:"awaitPayment", expectedVersion:selected.version})}>Ожидает оплаты</button>}
      {open && <button className="button button-small" disabled={busy} onClick={() => choose("approve")}>Одобрить</button>}
      {open && unpaid && <button className="button button-outline button-small" disabled={busy} onClick={() => choose("markPaid")}>Отметить оплату</button>}
      {!cancelled && selected.arrived === 0 && <button className="button button-outline button-small" disabled={busy} onClick={() => choose("cancel")}>Отменить заказ</button>}
      {cancelled && unpaid && ["expired", "legacy_review"].includes(selected.cancelReason ?? "") &&
       <button className="button button-outline button-small" disabled={busy} onClick={() => void perform({action:"restore", expectedVersion:selected.version})}>Восстановить резерв</button>}
      {cancelled && unpaid && <button className="button button-outline button-small" disabled={busy} onClick={() => choose("latePayment")}>Отметить запоздавший перевод</button>}
      {selected.cancelReason === "legacy_review" && <button className="button button-outline button-small" disabled={busy} onClick={() => choose("closeLegacy")}>Закрыть без оплаты</button>}
      {selected.paymentStatus === "refund_pending" && <button className="button button-outline button-small" disabled={busy} onClick={() => choose("refund")}>Подтвердить возврат</button>}
      {hasTicket(selected) && !selected.anonymizedAt && <button className="button button-outline button-small" disabled={busy} onClick={() => void copyTicket(selected)}>Скопировать ссылку на билет</button>}
      {selected.telegramDelivery && !selected.anonymizedAt && <button className="button button-outline button-small" disabled={busy} onClick={() => void perform({action:"retryTelegram", expectedVersion:selected.version})}>Повторить отправку в Telegram</button>}
      {((cancelled && selected.paymentStatus !== "refund_pending" && selected.cancelReason !== "legacy_review") ||
       (hasTicket(selected) && !demo)) && !selected.anonymizedAt && <button className="button button-outline button-small" disabled={busy} onClick={() => choose("anonymize")}>Обезличить данные</button>}
     </div>
     {ticketUrl && hasTicket(selected) && !selected.anonymizedAt && <div className="field"><label htmlFor="ticket-copy">Ссылка на билет</label><input id="ticket-copy" readOnly value={ticketUrl} onFocus={e => e.currentTarget.select()}/></div>}
     {prompt && <form className="figurine-selection" onSubmit={submitPrompt} key={prompt.action + prompt.requestId}>
      <h3>{actions[prompt.action]}</h3>
      {prompt.action === "cancel" && paid && <p>Места и фигурки освободятся. Полученный перевод нужно вернуть вручную.</p>}
      {["anonymize", "resolveRequest"].includes(prompt.action) && <div className="field"><label htmlFor="action-reason">Решение и основание</label><textarea id="action-reason" name="reason" minLength={10} maxLength={500} required/></div>}
      <label className="check"><input type="checkbox" name="checked" required/><span>{promptText[prompt.action]}</span></label>
      {prompt.expectedVersion !== selected.version && <p>Заказ изменился. Откройте действие заново.</p>}
      <div className="order-actions">
       <button className="button button-small" disabled={busy || prompt.expectedVersion !== selected.version}>Подтвердить действие</button>
       <button className="button button-outline button-small" type="button" onClick={() => setPrompt(null)}>Назад</button>
      </div>
     </form>}
     {hasTicket(selected) && <section className="attendance-control" aria-label="Посещение">
      <button className="button button-outline button-small" aria-label="Отменить ошибочную отметку" disabled={busy || selected.arrived === 0}
       onClick={() => void perform({ action:"attendance", delta:-1, expectedVersion:selected.version })}>−</button>
      <span>{selected.arrived} из {selected.quantity} пришли</span>
      <button className="button button-small" disabled={busy || selected.arrived >= selected.quantity}
       onClick={() => void perform({ action:"attendance", delta:1, expectedVersion:selected.version })}>Отметить участника</button>
     </section>}
    </div>
    <div>
     <h3>История изменений</h3>
     {selected.audits.length ? <ul className="audit-list">{selected.audits.map(audit =>
      <li key={audit.id}>{stamp(audit.createdAt)} · {actions[audit.action] ?? audit.action} · {audit.actor}{audit.detail && <div>{audit.detail}</div>}</li>
     )}</ul> : <p>Изменений пока нет.</p>}
     {selected.requests.length > 0 && <section>
      <h3>Обращения о данных</h3>
      {selected.requests.map(request => <div key={request.id}>
       <p>{request.kind === "withdrawal" ? "Отзыв согласия" : "Удаление данных"} · {request.status === "open" ? "Открыто" : "Закрыто"}</p>
       {request.resolution && <p>{request.resolution}</p>}
       {request.status === "open" && <button className="text-cta" onClick={() => choose("resolveRequest", request.id)}>Закрыть обращение</button>}
      </div>)}
     </section>}
    </div>
   </div>
  </section>}
 </main>;
}
