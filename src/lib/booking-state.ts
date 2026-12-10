import type { BookingStatus, PaymentStatus } from "@prisma/client";
import { figurines, shortage, type FigurineId } from "@/config/figurines";
import { AppError } from "./errors";
import type { AdminAction } from "./validation";

export const openBookingStatuses = ["new", "in_progress", "waiting_payment"] as const;
export const bookingLabels: Record<BookingStatus, string> = {
 new: "Новая заявка", in_progress: "В обработке", waiting_payment: "Ожидает оплаты",
 confirmed: "Подтверждён", cancelled: "Отменён"
};
export const paymentLabels: Record<PaymentStatus, string> = {
 unpaid: "Не оплачено", paid: "Оплачено", refund_pending: "Возврат ожидается", refunded: "Возвращено"
};
export const cancelLabels: Record<string, string> = {
 expired: "Срок резерва истёк", organizer: "Отменено организатором",
 legacy_review: "Требуется сверка перевода по старому заказу",
 legacy_closed: "Старый заказ сверён, перевод не поступал"
};
export type Stock = Record<FigurineId, number>;
export const initialStock = Object.fromEntries(figurines.map(f => [f.id, f.stock])) as Stock;
export const reserveHours = 24;
export const maxGuestsPerOrder = 20;

export type BookingState = {
 bookingStatus: BookingStatus;
 paymentStatus: PaymentStatus;
 expiresAt: Date | string;
 cancelReason: string | null;
 quantity: number;
 figurines: string[];
 amountRub: number;
 arrived: number;
};
export type Inventory = ReturnType<typeof calculateInventory>;

export function isOpen(status: BookingStatus) {
 return openBookingStatuses.some(value => value === status);
}
export function hasTicket(order: Pick<BookingState, "bookingStatus" | "paymentStatus">) {
 return order.bookingStatus === "confirmed" && order.paymentStatus === "paid";
}
export function reservationDeadline(now: Date, startsAt: Date | null) {
 return new Date(Math.min(now.getTime() + reserveHours * 3600000, startsAt?.getTime() ?? Infinity));
}
export function holdsInventory(order: BookingState, now: Date) {
 return hasTicket(order) || (isOpen(order.bookingStatus)
  && (order.paymentStatus === "paid" || new Date(order.expiresAt) > now));
}
export function calculateInventory(orders: BookingState[], capacity: number, stock: Stock, now = new Date()) {
 const held = orders.filter(order => holdsInventory(order, now));
 const usedFigurines = held.flatMap(order => order.figurines);
 const reserved = held.filter(order => !hasTicket(order)).reduce((total, order) => total + order.quantity, 0);
 const confirmed = held.filter(hasTicket).reduce((total, order) => total + order.quantity, 0);
 return {
  capacity, confirmed, reserved, available: Math.max(0, capacity - reserved - confirmed),
  figurines: figurines.map(({ id, name }) => ({
   id, name, stock: stock[id],
   available: Math.max(0, stock[id] - usedFigurines.filter(used => used === id).length)
  }))
 };
}
export function checkInventory(inventory: Inventory, quantity: number, ids: string[]) {
 if (quantity > inventory.available) throw new AppError(409, "Недостаточно свободных мест для этого заказа.");
 const missing = shortage(ids, inventory.figurines);
 if (missing) throw new AppError(409, `Недостаточно фигурок «${missing.name}». Осталось: ${missing.available}.`);
}
export function checkInventoryLimits(orders: BookingState[], capacity: number, stock: Stock, now: Date) {
 const held = orders.filter(order => holdsInventory(order, now));
 if (held.reduce((sum, order) => sum + order.quantity, 0) > capacity) {
  throw new AppError(409, "Вместимость меньше числа гостей в бронях и резервах.");
 }
 const missing = shortage(held.flatMap(order => order.figurines), figurines.map(({id, name}) => ({id, name, available: stock[id]})));
 if (missing) throw new AppError(409, `Запас фигурок «${missing.name}» меньше числа действующих броней и резервов.`);
}
const sum = (orders: BookingState[]) => orders.reduce((total, order) => total + order.amountRub, 0);
export function bookingStats(orders: BookingState[], inventory: Inventory, now: Date) {
 return {
  ...inventory,
  newCount: orders.filter(order => order.bookingStatus === "new" && holdsInventory(order, now)).length,
  paidCount: orders.filter(order => order.paymentStatus === "paid" || order.paymentStatus === "refund_pending").length,
  received: sum(orders.filter(order => order.paymentStatus === "paid" || order.paymentStatus === "refund_pending")),
  refundsDue: sum(orders.filter(order => order.paymentStatus === "refund_pending")),
  potential: sum(orders.filter(order => order.paymentStatus === "unpaid" && holdsInventory(order, now))),
  arrived: orders.reduce((total, order) => total + order.arrived, 0)
 };
}

type TransitionAction = Exclude<AdminAction, {action: "retryTelegram" | "anonymize" | "resolveRequest"}>;
export function bookingTransition(order: BookingState, action: TransitionAction, context: {
 now: Date; startsAt: Date | null; inventory: Inventory;
}): Partial<BookingState> {
 const { now, startsAt, inventory } = context;
 const open = isOpen(order.bookingStatus) && holdsInventory(order, now);
 const beforeStart = !startsAt || now < startsAt;
 switch (action.action) {
  case "startReview":
  case "awaitPayment": {
   const next = action.action === "startReview" ? "in_progress" : "waiting_payment";
   if (order.bookingStatus === next && open) return {};
   const canAdvance = action.action === "startReview" ? order.bookingStatus === "new"
    : order.bookingStatus === "new" || order.bookingStatus === "in_progress";
   if (!open || !beforeStart || !canAdvance || order.paymentStatus !== "unpaid") break;
   return { bookingStatus: next, expiresAt: reservationDeadline(now, startsAt) };
  }
  case "approve":
  case "markPaid": {
   if (hasTicket(order) || (action.action === "markPaid" && open && order.paymentStatus === "paid")) return {};
   if (!open) break;
   if (order.figurines.length !== order.quantity) throw new AppError(409, "Укажите по одной фигурке для каждого гостя.");
   checkInventory(inventory, order.quantity, order.figurines);
   return action.action === "approve" ? { bookingStatus: "confirmed", paymentStatus: "paid" } : {paymentStatus: "paid"};
  }
  case "edit": {
   if (!open || !beforeStart || order.paymentStatus !== "unpaid") break;
   checkInventory(inventory, action.quantity, action.figurines);
   if (action.quantity === order.quantity && JSON.stringify(order.figurines) === JSON.stringify(action.figurines)) return {};
   const unitPrice = order.amountRub / order.quantity;
   if (!Number.isInteger(unitPrice)) throw new AppError(409, "Для старого заказа с нестандартной ценой согласуйте новый заказ с гостем.");
   return { quantity: action.quantity, figurines: action.figurines, amountRub: unitPrice * action.quantity };
  }
  case "cancel":
   if (order.bookingStatus === "cancelled") return {};
   if (order.arrived > 0) throw new AppError(409, "Сначала исправьте отметки посещения.");
   return { bookingStatus: "cancelled", cancelReason: "organizer",
    paymentStatus: order.paymentStatus === "paid" ? "refund_pending" : "unpaid" };
  case "restore":
   if (order.bookingStatus !== "cancelled" || order.paymentStatus !== "unpaid" || !beforeStart ||
    !["expired", "legacy_review"].includes(order.cancelReason ?? "")) break;
   if (order.figurines.length !== order.quantity) throw new AppError(409, "Для старого заказа без фигурок оформите новую заявку.");
   checkInventory(inventory, order.quantity, order.figurines);
   return { bookingStatus: "new", cancelReason: null, expiresAt: reservationDeadline(now, startsAt) };
  case "closeLegacy":
   if (order.bookingStatus !== "cancelled" || order.cancelReason !== "legacy_review") break;
   return { cancelReason: "legacy_closed" };
  case "latePayment":
   if (order.bookingStatus !== "cancelled") break;
   if (order.paymentStatus === "refund_pending") return {};
   if (order.paymentStatus !== "unpaid") break;
   return { paymentStatus: "refund_pending", cancelReason: order.cancelReason === "legacy_review" ? "organizer" : order.cancelReason };
  case "refund":
   if (order.paymentStatus === "refunded") return {};
   if (order.bookingStatus !== "cancelled" || order.paymentStatus !== "refund_pending") break;
   return { paymentStatus: "refunded" };
  case "attendance": {
   if (!hasTicket(order)) break;
   const arrived = order.arrived + action.delta;
   if (arrived < 0 || arrived > order.quantity) throw new AppError(409, "Отметка выходит за пределы числа гостей.");
   return { arrived };
  }
 }
 throw new AppError(409, "Действие недоступно для текущего статуса заказа.");
}
