"use client";
import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { figurineSummary } from "@/config/figurines";
import { Copy, Printer, Check, RefreshCw } from "lucide-react";
import { event, eventTitle, dateLabel, timeLabel } from "@/config/event";
import { money, statusLabels, stamp } from "@/lib/format";
type TicketEvent = { title: string; city: string; startsAt: string | null; timeZone: string; venueName: string | null; venueAddress: string | null };
type PublicOrder = { figurines?: string[]; event?: TicketEvent; number: string; name: string | null; phone: string | null; quantity: number; amountRub: number; status: string; expiresAt: string; arrived: number; latePaymentReported: boolean };
export function OrderView({ token, demo, quantity = 1, figurines = [] }: { token: string; demo: boolean; quantity?: number; figurines?: string[] }) {
 const [order, setOrder] = useState<PublicOrder | null>(demo ? { number: "WM-DEMO01", name: "Гость демоверсии", phone: "Тестовый контакт", quantity, figurines, amountRub: quantity * event.priceRub, status: "pending", expiresAt: new Date(Date.now() + 1800000).toISOString(), arrived: 0, latePaymentReported: false } : null);
 const [error, setError] = useState(""); const [busy, setBusy] = useState(false); const [sender, setSender] = useState(""); const [notice, setNotice] = useState(""); const [now, setNow] = useState(Date.now());
 const load = useCallback(async () => {
  if (demo) return;
  try { const r = await fetch("/api/order/" + token, { cache: "no-store" }); const data = await r.json(); if (!r.ok) throw new Error(data.error); setOrder(data); setError(""); }
  catch(e) { setError(e instanceof Error ? e.message : "Не удалось обновить заказ."); }
 }, [demo, token]);
 useEffect(() => { void load(); const interval = setInterval(() => { setNow(Date.now()); void load(); }, 15000); return () => clearInterval(interval); }, [load]);
 async function copy(value: string) { try { await navigator.clipboard.writeText(value); setNotice("Скопировано."); } catch { setNotice("Не удалось скопировать. Выделите текст вручную."); } }
 async function report() {
  setBusy(true); setError("");
  try {
   if (demo) { setOrder(o => o ? { ...o, status: "verification" } : o); return; }
   const r = await fetch("/api/order/" + token, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ senderName: sender }) });
   const data = await r.json(); if (!r.ok) throw new Error(data.error); setOrder(data);
  } catch(e) { setError(e instanceof Error ? e.message : "Попробуйте ещё раз."); } finally { setBusy(false); }
 }
 async function dataRequest(kind: string) {
  setBusy(true);
  try { const r = await fetch("/api/order/" + token, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind }) }); const result = await r.json(); if (!r.ok) throw new Error(result.error); setNotice("Обращение зарегистрировано. Организатор рассмотрит его и свяжется с вами."); }
  catch(e) { setError(e instanceof Error ? e.message : "Не удалось отправить обращение."); } finally { setBusy(false); }
 }
 if (!order) return <main className="order-page wrap" id="main"><h1>Ваш заказ</h1>{error ? <><p className="error" role="alert">{error}</p><button className="button" onClick={load}>Повторить</button></> : <p role="status">Загружаем защищённую страницу…</p>}</main>;
 const minutes = Math.max(0, Math.ceil((new Date(order.expiresAt).getTime() - now) / 60000));
 const info = order.event;
 const ticketDate = info?.startsAt ? new Intl.DateTimeFormat("ru-RU", { dateStyle: "long", timeStyle: "short", timeZone: info.timeZone }).format(new Date(info.startsAt)) : dateLabel + " · " + timeLabel;
 return <main id="main" className="order-page wrap">
 {demo && <div className="notice no-print">Демозаказ. Это пример работы сервиса: данные вымышлены, переводить деньги не нужно. Демоизменения сбрасываются при обновлении страницы.</div>}
 <div className="order-heading"><div><p className="eyebrow">Ваш камерный вечер</p><h1>{order.status === "paid" ? "До скорой встречи." : "Место для хорошего."}</h1></div><span className={"status status-" + order.status}>{statusLabels[order.status]}</span></div>
 {error && <p className="error" role="alert">{error}</p>}{notice && <p className="success no-print" role="status">{notice}</p>}
 {order.status === "paid" ? <>
 <article className="ticket" aria-label="Электронный билет"><p className="eyebrow">{demo ? "Демонстрационный билет · не для входа" : "Электронный билет"}</p><h2>{info?.title || eventTitle}<br/><em>{info?.city || event.city}.</em></h2>
 <dl className="detail-list"><div><dt>Фигурки</dt><dd>{figurineSummary(order.figurines)}</dd></div><div><dt>Гость</dt><dd>{order.name || "Данные удалены"}</dd></div><div><dt>Дата и время</dt><dd>{ticketDate}</dd></div><div><dt>Место</dt><dd>{info?.venueName || event.venue.name || "Площадка уточняется"}<br/>{info?.venueAddress || event.venue.address || "Адрес уточняется"}</dd></div><div><dt>Количество участников</dt><dd>{order.quantity}</dd></div><div><dt>Сумма оплаты</dt><dd>{money(order.amountRub)}</dd></div></dl><div className="ticket-bottom"><span className="ticket-number">{order.number}</span><span className="status status-paid">Оплачено</span></div>
 </article><div className="order-actions no-print"><button className="button" onClick={() => window.print()}><Printer size={17} style={{ marginRight: 10 }}/>Сохранить PDF / распечатать</button><button className="button button-outline" onClick={() => copy(window.location.href)}>Скопировать ссылку на билет</button></div><p className="fine-print no-print" style={{ marginTop: 18 }}>На входе назовите номер билета. При необходимости организатор уточнит имя или телефон.</p></> : <div className="order-grid">
 <section className="panel"><h2>Заказ {order.number}</h2><dl className="detail-list"><div><dt>Фигурки</dt><dd>{figurineSummary(order.figurines)}</dd></div><div><dt>Участников</dt><dd>{order.quantity}</dd></div><div><dt>К оплате</dt><dd>{money(order.amountRub)}</dd></div><div><dt>Статус</dt><dd>{statusLabels[order.status]}</dd></div></dl>
 {order.status === "pending" && <><div className="reserve-note">Резерв до {stamp(order.expiresAt)}{minutes > 0 && <span> · осталось около {minutes} мин.</span>}</div><h2 style={{ marginTop: 25 }}>Перевод по СБП</h2><dl className="detail-list">{[["Телефон", event.payment.phone], ["Банк", event.payment.bank], ["Получатель", event.payment.recipient]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{demo ? "Недоступно в демо" : value}{!demo && value && <button aria-label={"Скопировать: " + label} onClick={() => copy(value)}><Copy size={15}/></button>}</dd></div>)}</dl>
 {!demo && event.payment.officialUrl && <a className="button button-outline full" style={{ marginTop: 22 }} href={event.payment.officialUrl} target="_blank" rel="noreferrer">Открыть официальную ссылку банка</a>}
 <ol className="steps-copy"><li>Проверьте банк и имя получателя в банковском приложении.</li><li>Переведите точную сумму: {money(order.amountRub)}.</li><li>Вернитесь сюда и сообщите о переводе.</li></ol>
 <div className="field"><label htmlFor="sender">Имя отправителя, если отличается</label><input id="sender" maxLength={80} readOnly={demo} value={demo ? "Тестовый отправитель" : sender} onChange={e => setSender(e.target.value)} placeholder="Необязательно"/></div>
 <button className="button full" onClick={report} disabled={busy}>{busy ? "Отправляем…" : demo ? "Демо: я оплатил" : "Я оплатил"}</button><p className="form-note">Кнопка передаёт заказ на проверку. Она не подтверждает поступление денег.</p></>}
 {order.status === "verification" && <div style={{ marginTop: 25 }}><Check size={26}/><h2 style={{ marginTop: 15 }}>Перевод на проверке</h2><p>Организатор проверит поступление денег в банковском приложении. После подтверждения здесь появится билет. Места сохранены за вашим заказом.</p></div>}
 {order.status === "expired" && <div style={{ marginTop: 25 }}><h2>Время резервирования закончилось</h2><p>Не отправляйте новый перевод. Если вы уже перевели деньги, сообщите об этом: организатор отдельно проверит наличие мест и поступление.</p>{order.latePaymentReported ? <p className="success">Сообщение о запоздавшем переводе отправлено. Ожидайте решения организатора.</p> : <button className="button button-outline full" style={{ marginTop: 20 }} disabled={busy} onClick={report}>Я уже перевёл деньги</button>}</div>}
 {["cancelled", "refunded"].includes(order.status) && <p style={{ marginTop: 24 }}>{order.status === "refunded" ? "Организатор подтвердил фактический возврат денежных средств." : "Заказ отменён. Если перевод всё же состоялся, свяжитесь с организатором."}</p>}
 </section><aside><section className="panel"><h2>Сохраните эту страницу</h2><p>По защищённой ссылке можно проверить статус и получить билет. Не публикуйте её: ссылка открывает доступ к вашему заказу.</p><div className="order-actions"><button className="button button-outline full" onClick={() => copy(window.location.href)}><Copy size={16} style={{ marginRight: 10 }}/>Скопировать ссылку</button>{!demo && <button className="button button-outline full" onClick={load}><RefreshCw size={16} style={{ marginRight: 10 }}/>Обновить статус</button>}</div></section>
 {demo && order.status === "verification" && <section className="panel no-print" style={{ marginTop: 20 }}><h2>Демонстрация проверки</h2><p>В рабочей версии оплату подтверждает только авторизованный организатор после сверки с банком.</p><button className="button full" style={{ marginTop: 20 }} onClick={() => setOrder(o => o ? { ...o, status: "paid" } : o)}>Демо: показать подтверждённый билет</button></section>}
 <div className="fine-print" style={{ marginTop: 25 }}>Есть вопрос по заказу? {event.contacts.email ? <a href={"mailto:" + event.contacts.email}>{event.contacts.email}</a> : <Link className="underlined" href="/contacts">Контакты организатора</Link>}</div></aside></div>}
 {!demo && <details className="data-requests no-print"><summary>Управление персональными данными</summary><p>Обращение будет рассмотрено организатором с учётом обязательств по заказу и оснований хранения.</p><div className="order-actions"><button className="button button-outline button-small" disabled={busy} onClick={() => dataRequest("withdrawal")}>Отозвать согласие</button><button className="button button-outline button-small" disabled={busy} onClick={() => dataRequest("deletion")}>Запросить удаление данных</button></div></details>}
 </main>;
}