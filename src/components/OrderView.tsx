"use client";

import type { BookingStatus, PaymentStatus } from "@prisma/client";
import { useCallback, useEffect, useState } from "react";
import { dateLabel, event, eventTitle, timeLabel } from "@/config/event";
import { figurineSummary } from "@/config/figurines";
import { bookingLabels, hasTicket, isOpen, paymentLabels } from "@/lib/booking-state";
import { money, stamp } from "@/lib/format";

type PublicOrder = {
 number: string;
 name: string | null;
 quantity: number;
 figurines: string[];
 amountRub: number;
 bookingStatus: BookingStatus;
 paymentStatus: PaymentStatus;
 expiresAt: string;
 cancelReason: string | null;
 event?: { title: string; city: string; startsAt: string | null; timeZone: string; venueName: string | null; venueAddress: string | null };
};
type RequestKind = "withdrawal" | "deletion";

export function OrderView({ token, demo, demoTicket, quantity, figurines }: {
 token: string; demo: boolean; demoTicket: boolean; quantity: number; figurines: string[];
}) {
 const [order, setOrder] = useState<PublicOrder | null>(demo ? {
  number: "WM-DEMO01", name: "Гость демоверсии", quantity, figurines, amountRub: event.priceRub * quantity,
  bookingStatus: demoTicket ? "confirmed" : "new", paymentStatus: demoTicket ? "paid" : "unpaid",
  expiresAt: "", cancelReason: null
 } : null);
 const [error, setError] = useState("");
 const [notice, setNotice] = useState("");
 const [busy, setBusy] = useState(false);

 const load = useCallback(async (signal?: AbortSignal) => {
  if (demo) return;
  try {
   const response = await fetch("/api/order/" + token, { cache: "no-store", signal });
   const result = await response.json();
   if (!response.ok) throw new Error(result.error);
   if (!signal?.aborted) { setOrder(result); setError(""); }
  } catch (e) {
   if (!signal?.aborted) setError(e instanceof Error ? e.message : "Не удалось открыть заявку.");
  }
 }, [demo, token]);

 useEffect(() => {
  if (demo) return;
  const controller = new AbortController();
  void load(controller.signal);
  const interval = setInterval(() => { if (!document.hidden) void load(controller.signal); }, 20000);
  return () => { controller.abort(); clearInterval(interval); };
 }, [demo, load]);

 async function requestData(kind: RequestKind) {
  setBusy(true); setError(""); setNotice("");
  try {
   const response = await fetch("/api/order/" + token, {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind })
   });
   const result = await response.json();
   if (!response.ok) throw new Error(result.error);
   setNotice("Обращение принято. Его рассмотрит организатор.");
  } catch (e) { setError(e instanceof Error ? e.message : "Не удалось отправить обращение."); }
  finally { setBusy(false); }
 }

 if (!order) return <main className="order-page wrap" id="main">
  <h1>Ваш заказ</h1>
  {error ? <><p className="error" role="alert">{error}</p><button className="button" onClick={() => void load()}>Повторить</button></> : <p role="status">Загружаем заявку…</p>}
 </main>;

 const confirmed = hasTicket(order);
 const cancelled = order.bookingStatus === "cancelled";
 const title = order.event?.title ?? eventTitle;
 const venue = [order.event?.venueName, order.event?.venueAddress || event.venue.address].filter(Boolean).join(" · ");
 const date = order.event?.startsAt
  ? new Intl.DateTimeFormat("ru-RU", { dateStyle: "long", timeStyle: "short", timeZone: order.event.timeZone }).format(new Date(order.event.startsAt))
  : `${dateLabel}, ${timeLabel}`;

 return <main id="main" className="order-page wrap">
  {demo && <div className="notice no-print">Демоверсия. Здесь используются тестовые данные.</div>}
  <div className="order-heading">
   <div><p className="eyebrow">{order.number}</p><h1>{confirmed ? "Ваш билет" : cancelled ? "Заявка отменена" : "Заявка принята"}</h1></div>
   <span className={"status" + (confirmed ? " status-paid" : "")}>{bookingLabels[order.bookingStatus]}</span>
  </div>
  {error && <p className="error" role="alert">{error}</p>}
  {notice && <p className="success" role="status">{notice}</p>}
  {confirmed ? <>
   <article className="ticket" aria-label="Электронный билет">
    <div className="ticket-top"><span className="eyebrow">{demo ? "Демонстрационный билет · не для входа" : "Электронный билет"}</span><strong>{order.number}</strong></div>
    <h2>{title}</h2>
    <dl className="detail-list">
     {order.name && <div><dt>Гость</dt><dd>{order.name}</dd></div>}
     <div><dt>Дата и время</dt><dd>{date}</dd></div>
     <div><dt>Место</dt><dd>{venue}</dd></div>
     <div><dt>Гостей</dt><dd>{order.quantity}</dd></div>
     <div><dt>Фигурки</dt><dd>{figurineSummary(order.figurines)}</dd></div>
     <div><dt>Оплачено</dt><dd>{money(order.amountRub)}</dd></div>
    </dl>
   </article>
   <div className="order-actions no-print"><button className="button" onClick={() => window.print()}>Распечатать билет</button></div>
  </> : <div className="order-grid">
   <section className="panel" aria-label="Состав заявки">
    <h2>{cancelled ? "Заказ " + order.number : "Ваша заявка"}</h2>
    <dl className="detail-list">
     <div><dt>Номер заявки</dt><dd>{order.number}</dd></div>
     <div><dt>Гостей</dt><dd>{order.quantity}</dd></div>
     <div><dt>Фигурки</dt><dd>{figurineSummary(order.figurines)}</dd></div>
     <div><dt>Итого</dt><dd>{money(order.amountRub)}</dd></div>
     <div><dt>Оплата</dt><dd>{paymentLabels[order.paymentStatus]}</dd></div>
     {!demo && isOpen(order.bookingStatus) && order.paymentStatus === "unpaid" && <div><dt>Резерв до</dt><dd>{stamp(order.expiresAt)}</dd></div>}
    </dl>
    {cancelled ? <>
     <p style={{ marginTop: 16 }}>{order.cancelReason === "expired" ? "Срок резерва истёк. Места и фигурки освобождены." : "По этой заявке нельзя пройти на мероприятие."}</p>
     {order.paymentStatus === "refund_pending" && <p>Организатор отметит возврат после перевода денег.</p>}
    </> : <p style={{ marginTop: 16 }}>{order.paymentStatus === "paid"
     ? "Оплата отмечена. Организатор ещё должен подтвердить бронирование."
     : "Организатор свяжется с вами, чтобы договориться об оплате и подтвердить бронирование."}</p>}
   </section>
   {demo && !cancelled && <aside className="panel no-print">
    <h2>Пример подтверждения</h2>
    <button className="button" onClick={() => setOrder({...order, bookingStatus: "confirmed", paymentStatus: "paid"})}>Демо: показать подтверждённый билет</button>
   </aside>}
  </div>}
  {!demo && <details className="data-requests no-print">
   <summary>Управление персональными данными</summary>
   <div className="order-actions">
    <button className="button button-outline button-small" disabled={busy} onClick={() => void requestData("withdrawal")}>Отозвать согласие</button>
    <button className="button button-outline button-small" disabled={busy} onClick={() => void requestData("deletion")}>Запросить удаление данных</button>
   </div>
  </details>}
 </main>;
}
