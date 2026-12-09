"use client";
import { useState, useEffect, useCallback, type FormEvent } from "react";
import { figurineAvailability, figurineSummary, figurines, shortage } from "@/config/figurines";
import { Search, RefreshCw, LogOut, X, Plus, Minus } from "lucide-react";
import { money, statusLabels, stamp } from "@/lib/format";
type Audit = { id: string; actor: string; action: string; detail?: string | null; createdAt: string };
type DataRequest = { id: string; kind: string; status: string; createdAt: string; resolution?: string | null };
type AdminOrder = { figurines?: string[]; id: string; number: string; name: string | null; phone: string | null; senderName?: string | null; quantity: number; amountRub: number; status: string; createdAt: string; arrived: number; latePaymentReported: boolean; requests: DataRequest[]; audits: Audit[] };
type Stats = { capacity: number; paid: number; reserved: number; available: number; arrived: number; revenue: number; verification: number };
const demoOrders: AdminOrder[] = [
 { id: "demo-1", number: "WM-DEMO01", name: "Тестовый гость А", phone: "Тестовый контакт", quantity: 2, figurines: ["hagrid", "harry"], amountRub: 2998, status: "verification", createdAt: "2026-12-08T15:00:00+03:00", arrived: 0, latePaymentReported: false, requests: [], audits: [] },
 { id: "demo-2", number: "WM-DEMO02", name: "Тестовый гость Б", phone: "Тестовый контакт", quantity: 3, figurines: ["ron", "ron", "malfoy"], amountRub: 4497, status: "paid", createdAt: "2026-12-08T14:00:00+03:00", arrived: 1, latePaymentReported: false, requests: [], audits: [] },
 { id: "demo-3", number: "WM-DEMO03", name: "Тестовый гость В", phone: "Тестовый контакт", quantity: 1, figurines: ["hermione"], amountRub: 1499, status: "pending", createdAt: "2026-12-08T15:10:00+03:00", arrived: 0, latePaymentReported: false, requests: [], audits: [] }
];
const actionLabels: Record<string, string> = { figurines: "Изменение фигурок", confirm: "Подтвердить оплату", reject: "Отклонить оплату", cancel: "Отменить заказ", refund: "Подтвердить возврат", anonymize: "Обезличить данные", resolveRequest: "Закрыть обращение", attendance: "Отметка посещения", payment_reported: "Заявление об оплате", late_payment_reported: "Запоздавший перевод" };
export function AdminView({ demo }: { demo: boolean }) {
 const [orders, setOrders] = useState<AdminOrder[]>(demo ? demoOrders : []);
 const [stats, setStats] = useState<Stats | null>(null); const [loggedIn, setLoggedIn] = useState(demo);
 const [loading, setLoading] = useState(!demo); const [busy, setBusy] = useState(false);
 const [error, setError] = useState(""); const [notice, setNotice] = useState("");
 const [search, setSearch] = useState(""); const [status, setStatus] = useState("all"); const [tab, setTab] = useState("orders");
 const [figurineDraft, setFigurineDraft] = useState<string[] | null>(null);
 const [selectedId, setSelectedId] = useState<string | null>(null); const [action, setAction] = useState("");
 const [reference, setReference] = useState(""); const [checked, setChecked] = useState(false); const [reason, setReason] = useState(""); const [requestId, setRequestId] = useState("");
 const [username, setUsername] = useState(""); const [password, setPassword] = useState("");
 const [usedRefs, setUsedRefs] = useState<Record<string, string>>({});
 const load = useCallback(async () => {
  if (demo) return;
  try { const r = await fetch("/api/admin/orders", { cache: "no-store" }); if (r.status === 401) { setLoggedIn(false); return; } const data = await r.json(); if (!r.ok) throw new Error(data.error);
   setOrders(data.orders); setStats(data.stats); setLoggedIn(true);
   const number = new URLSearchParams(window.location.search).get("order"); if (number) { const found = data.orders.find((o: AdminOrder) => o.number === number); if (found) setSelectedId(found.id); }
  } catch(e) { setError(e instanceof Error ? e.message : "Не удалось загрузить заказы."); } finally { setLoading(false); }
 }, [demo]);
 useEffect(() => { void load(); const interval = setInterval(() => { if (!document.hidden) void load(); }, 20000); return () => clearInterval(interval); }, [load]);
 async function signIn(e: FormEvent) {
  e.preventDefault(); setBusy(true); setError("");
  try { const r = await fetch("/api/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }) }); const result = await r.json(); if (!r.ok) throw new Error(result.error); setPassword(""); await load(); }
  catch(e) { setError(e instanceof Error ? e.message : "Не удалось войти."); } finally { setBusy(false); }
 }
 async function signOut() { try { const r = await fetch("/api/admin/login", { method: "DELETE" }); if (!r.ok) throw new Error(); setLoggedIn(false); setOrders([]); setStats(null); } catch { setError("Не удалось выйти. Попробуйте ещё раз."); } }
 function select(id: string) { setFigurineDraft(null); setSelectedId(id); setAction(""); setChecked(false); setError(""); setNotice(""); setTimeout(() => document.getElementById("order-details")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); }
 function chooseAction(next: string) { setAction(next); setChecked(false); setReference(""); setReason(""); setError(""); }
 const selected = orders.find(o => o.id === selectedId);
 const selectedFigurines = figurineDraft ?? selected?.figurines ?? [];
 async function perform(payload: Record<string, unknown>) {
  if (!selected) return;
  setBusy(true); setError(""); setNotice("");
  try {
   if (demo) {
    const next = { ...selected }; const kind = String(payload.action);
    if (kind === "attendance") {
     const arrived = next.arrived + Number(payload.delta);
     if (next.status !== "paid" || arrived < 0 || arrived > next.quantity || next.arrived !== payload.expected) throw new Error("Недопустимая отметка посещения.");
     next.arrived = arrived;
    } else if (kind === "confirm") {
     const ref = String(payload.reference).toUpperCase();
     if (usedRefs[ref] && usedRefs[ref] !== selected.id) throw new Error("Этот идентификатор перевода уже использован.");
     const missing = shortage(next.figurines || [], figurineAvailability(orders)); if (missing) throw new Error("Недостаточно фигурок: " + missing.name);
     setUsedRefs(v => ({ ...v, [ref]: selected.id })); next.status = "paid";
    } else if (kind === "figurines") { const ids = payload.figurines as string[]; const missing = shortage(ids, figurineAvailability(orders)); if (missing) throw new Error("Недостаточно фигурок: " + missing.name); next.figurines = ids;
    } else if (kind === "refund") { if (next.arrived) throw new Error("Сначала проверьте отметки посещения."); next.status = "refunded"; }
    else if (kind === "cancel" || kind === "reject") next.status = "cancelled";
    else if (kind === "anonymize") { next.name = null; next.phone = null; }
    next.audits = [{ id: crypto.randomUUID(), actor: "demo-organizer", action: kind, createdAt: new Date().toISOString(), detail: kind === "attendance" ? "Изменение: " + payload.delta : null }, ...next.audits];
    setOrders(all => all.map(o => o.id === next.id ? next : o));
   } else {
    const r = await fetch("/api/admin/orders/" + selected.id, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const data = await r.json(); if (!r.ok) throw new Error(data.error); await load();
   }
   setFigurineDraft(null); setNotice("Действие выполнено и записано в журнал."); setAction(""); setChecked(false);
  } catch(e) { setError(e instanceof Error ? e.message : "Не удалось выполнить действие."); } finally { setBusy(false); }
 }
 function submitAction(e: FormEvent) {
  e.preventDefault(); if (!checked) return;
  const payload: Record<string, unknown> = { action, checked: true };
  if (["confirm", "refund"].includes(action)) payload.reference = demo ? "DEMO-BANK-" + selectedId : reference;
  if (["anonymize", "resolveRequest"].includes(action)) payload.reason = demo ? "Демонстрационное решение организатора" : reason;
  if (action === "resolveRequest") payload.requestId = requestId;
  void perform(payload);
 }
 const derived = demo ? {
  capacity: 20, paid: orders.filter(o => o.status === "paid").reduce((n,o) => n + o.quantity,0),
  reserved: orders.filter(o => ["pending","verification"].includes(o.status)).reduce((n,o) => n + o.quantity,0),
  available: 20 - orders.filter(o => ["pending","verification","paid"].includes(o.status)).reduce((n,o) => n + o.quantity,0),
  arrived: orders.reduce((n,o) => n + o.arrived,0), revenue: orders.filter(o => o.status === "paid").reduce((n,o) => n + o.amountRub,0),
  verification: orders.filter(o => o.status === "verification" || o.latePaymentReported).length
 } : stats;
 if (loading) return <main className="wrap empty-page" id="main"><p role="status">Загружаем кабинет…</p></main>;
 if (!loggedIn) return <main id="main" className="wrap"><form onSubmit={signIn} className="panel login-panel"><p className="eyebrow">Только для организаторов</p><h1>За кулисами.</h1><div className="field"><label htmlFor="username">Логин</label><input id="username" autoComplete="username" required maxLength={64} value={username} onChange={e => setUsername(e.target.value)}/></div><div className="field"><label htmlFor="password">Пароль</label><input id="password" type="password" autoComplete="current-password" required maxLength={256} value={password} onChange={e => setPassword(e.target.value)}/></div>{error && <p className="error" role="alert">{error}</p>}<button className="button full" disabled={busy}>{busy ? "Входим…" : "Войти в кабинет"}</button></form></main>;
 const visible = orders.filter(o => (status === "all" || o.status === status) && (tab !== "review" || o.status === "verification" || o.latePaymentReported) && [o.number,o.name,o.phone].some(s => s?.toLowerCase().includes(search.toLowerCase())));
 return <main id="main" className="admin-page wrap">
 {demo && <div className="notice">Демонстрационный кабинет · Все заказы и контакты вымышлены. Изменения действуют только до обновления страницы.</div>}
 <div className="admin-heading"><div><p className="eyebrow">Кабинет организатора</p><h1>Всё готово к вечеру.</h1></div>{!demo && <button className="button button-outline" onClick={signOut}><LogOut size={16} style={{ marginRight: 8 }}/>Выйти</button>}</div>
 <div className="admin-tabs" role="tablist" aria-label="Разделы кабинета">{[["orders","Заказы"],["review","На проверке" + (derived ? " · " + derived.verification : "")],["checkin","Встречаем гостей"]].map(([key,label]) => <button key={key} role="tab" aria-selected={tab === key} onClick={() => { setTab(key); setStatus("all"); }}>{label}</button>)}</div>
 {derived && <div className="stats">{[["Оплачено мест",derived.paid + " / " + derived.capacity],["В резерве",derived.reserved],["Доступно",derived.available],["Пришли",derived.arrived],["Выручка",money(derived.revenue)],["На проверке",derived.verification]].map(([label,value]) => <div className="stat" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>}
 <section className="panel"><h2>Остатки фигурок</h2><p>{figurineAvailability(orders).map(f => f.name + ": " + f.available + " из " + f.stock).join(" · ")}</p></section>
 <div className="admin-toolbar"><div className="field"><label htmlFor="order-search"><Search size={14} style={{ display: "inline", marginRight: 7 }}/>{tab === "checkin" ? "Номер билета, имя или телефон гостя" : "Найти заказ"}</label><input id="order-search" placeholder="Например, WM-DEMO02" value={search} onChange={e => setSearch(e.target.value)}/></div><div className="field"><label htmlFor="status-filter">Статус</label><select id="status-filter" value={status} onChange={e => setStatus(e.target.value)}><option value="all">Все статусы</option>{Object.entries(statusLabels).map(([v,l]) => <option key={v} value={v}>{l}</option>)}</select></div></div>
 {!demo && <button className="text-cta" onClick={load}><RefreshCw size={14} style={{ display: "inline", marginRight: 7 }}/>Обновить</button>}
 <table className="admin-table"><thead><tr><th>Заказ / бронирование</th><th>Гость</th><th>Участники / сумма</th><th>Статус</th><th>Пришли</th></tr></thead><tbody>{visible.map(o => <tr key={o.id}><td><button className="order-row-button" onClick={() => select(o.id)}>{o.number}</button><small>{stamp(o.createdAt)}</small></td><td>{o.name || "Данные удалены"}<small>{o.phone || "—"}</small></td><td>{o.quantity} чел.<small>{money(o.amountRub)}</small></td><td><span className={"status status-" + o.status}>{statusLabels[o.status]}</span>{o.latePaymentReported && <small>Запоздавший перевод</small>}{o.requests.some(r => r.status === "open") && <small>Обращение о данных</small>}</td><td>{o.arrived} / {o.quantity}</td></tr>)}</tbody></table>
 {!visible.length && <p className="no-results">Заказы не найдены. Измените поиск или фильтр.</p>}
 {error && <p className="error" role="alert">{error}</p>}{notice && <p className="success" role="status">{notice}</p>}
 {selected && <section className="panel admin-detail" id="order-details"><div className="admin-detail-head"><h2>Заказ {selected.number}</h2><button className="icon-button" aria-label="Закрыть заказ" onClick={() => setSelectedId(null)}><X size={20}/></button></div><div className="admin-detail-grid"><div><dl className="detail-list"><div><dt>Гость</dt><dd>{selected.name || "Данные удалены"}</dd></div><div><dt>Телефон</dt><dd>{selected.phone || "—"}</dd></div><div><dt>Имя отправителя</dt><dd>{selected.senderName || "Не указано"}</dd></div><div><dt>Фигурки</dt><dd>{figurineSummary(selected.figurines)}</dd></div><div><dt>Участников</dt><dd>{selected.quantity}</dd></div><div><dt>Сумма</dt><dd>{money(selected.amountRub)}</dd></div><div><dt>Статус</dt><dd>{statusLabels[selected.status]}</dd></div></dl>
 {["pending","verification","expired"].includes(selected.status) && <div className="figurine-selection"><h2>Выбор фигурок</h2><p>Изменяйте выбор после согласования с гостем. Сохраните изменения перед подтверждением оплаты.</p>{Array.from({ length: selected.quantity }, (_, i) => <div className="field" key={i}><label htmlFor={"admin-figurine-" + i}>Фигурка для гостя {i + 1}</label><select id={"admin-figurine-" + i} disabled={busy || action === "confirm"} value={selectedFigurines[i] || ""} onChange={e => { const ids = Array.from({ length: selected.quantity }, (_, j) => selectedFigurines[j] || ""); ids[i] = e.target.value; setFigurineDraft(ids); }}><option value="">Выберите фигурку</option>{figurines.map(f => <option value={f.id} key={f.id}>{f.name}</option>)}</select></div>)}<button className="button button-small" disabled={busy || selectedFigurines.length !== selected.quantity || selectedFigurines.some(id => !id)} onClick={() => perform({ action: "figurines", figurines: selectedFigurines })}>Сохранить выбор</button></div>}
 {selected.status === "paid" && <><h2>Встречаем гостей</h2><div className="attendance-control"><button className="icon-button" aria-label="Отменить ошибочную отметку" disabled={busy || selected.arrived === 0} onClick={() => perform({ action: "attendance", delta: -1, expected: selected.arrived })}><Minus size={18}/></button><span>{selected.arrived} из {selected.quantity} пришли</span><button className="button button-small" disabled={busy || selected.arrived >= selected.quantity} onClick={() => perform({ action: "attendance", delta: 1, expected: selected.arrived })}><Plus size={16} style={{ marginRight: 6 }}/>Отметить участника</button></div><p>Отменяйте отметку только для исправления ошибки. Все изменения сохраняются в журнале.</p></>}
 <div className="order-actions">
 {["pending","verification","expired"].includes(selected.status) && <button className="button button-small" disabled={figurineDraft !== null} onClick={() => chooseAction("confirm")}>Подтвердить оплату</button>}
 {["pending","verification","expired"].includes(selected.status) && !selected.latePaymentReported && <button className="button button-outline button-small" onClick={() => chooseAction(selected.status === "verification" ? "reject" : "cancel")}>{selected.status === "verification" ? "Отклонить оплату" : "Отменить заказ"}</button>}
 {(selected.status === "paid" || selected.status === "expired" || selected.latePaymentReported) && <button className="button button-outline button-small" onClick={() => chooseAction("refund")}>Подтвердить возврат</button>}
 {["paid","expired","cancelled","refunded"].includes(selected.status) && !selected.latePaymentReported && selected.name && <button className="button button-outline button-small" onClick={() => chooseAction("anonymize")}>Обезличить данные</button>}
 </div>
 {action && <form onSubmit={submitAction} style={{ marginTop: 25 }}><h2>{actionLabels[action]}</h2>{["confirm","refund"].includes(action) && <div className="field"><label htmlFor="bank-reference">Уникальный идентификатор операции банка</label><input id="bank-reference" readOnly={demo} value={demo ? "DEMO-BANK-" + selectedId : reference} onChange={e => setReference(e.target.value)} minLength={6} maxLength={100} required/><p>Используйте идентификатор фактической операции. Не вводите имя, телефон или реквизиты клиента.</p></div>}
 {["anonymize","resolveRequest"].includes(action) && <div className="field"><label htmlFor="action-reason">Решение и основания хранения / удаления</label><textarea id="action-reason" minLength={10} maxLength={500} required readOnly={demo} value={demo ? "Демонстрационное решение организатора" : reason} onChange={e => setReason(e.target.value)}/><p>Укажите основание, без персональных данных. Обезличивание необратимо; обязательные записи об оплате и согласиях сохраняются.</p></div>}
 <label className="check"><input type="checkbox" required checked={checked} onChange={e => setChecked(e.target.checked)}/><span>{action === "confirm" ? "Я проверил фактическое поступление и точную сумму в банковском приложении." : action === "refund" ? "Я выполнил возврат и проверил его фактическое проведение." : ["cancel","reject"].includes(action) ? "Я проверил отсутствие перевода. Заказ будет отменён, места освобождены." : "Цели обработки и законные основания хранения проверены; решение согласовано."}</span></label>
 <div className="order-actions"><button className="button button-small" disabled={busy || !checked}>{busy ? "Сохраняем…" : actionLabels[action]}</button><button type="button" className="button button-outline button-small" onClick={() => setAction("")}>Назад</button></div></form>}
 </div><div><h2>Журнал действий</h2>{selected.audits.length ? <ul className="audit-list">{selected.audits.map(a => <li key={a.id}>{stamp(a.createdAt)} · {actionLabels[a.action] || a.action}<br/>{a.actor}{a.detail && <div>{a.detail}</div>}</li>)}</ul> : <p>Пока нет административных действий.</p>}
 <h2 style={{ marginTop: 30 }}>Обращения о данных</h2>{selected.requests.length ? selected.requests.map(r => <div key={r.id} style={{ paddingBlock: 12 }}><p>{r.kind === "withdrawal" ? "Отзыв согласия" : "Удаление данных"} · {stamp(r.createdAt)} · {r.status === "open" ? "Открыто" : "Рассмотрено"}</p>{r.resolution && <p>{r.resolution}</p>}{r.status === "open" && <button className="text-cta" onClick={() => { chooseAction("resolveRequest"); setRequestId(r.id); }}>Записать решение</button>}</div>) : <p>Обращений нет.</p>}</div></div></section>}
 </main>;
}