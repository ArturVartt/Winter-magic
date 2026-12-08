export const event = {
 id: "winter-creative-evening", name: null as string | null, city: "Владикавказ",
 startsAt: null as string | null, timeZone: "Europe/Moscow", duration: "1,5–2 часа",
 capacity: 20, priceRub: 1499, reservationMinutes: 30,
 venue: { name: null as string | null, address: null as string | null, mapUrl: null as string | null },
 host: { name: null as string | null, biography: null as string | null, photo: null as string | null },
 contacts: { email: null as string | null, phone: null as string | null, socialUrl: null as string | null },
 payment: { phone: null as string | null, bank: null as string | null, recipient: null as string | null, officialUrl: null as string | null },
 images: { hero: "/images/evening.webp", process: "/images/evening.webp", figurines: "/images/figurines.webp", temporary: true },
 screening: { rightsConfirmed: false, title: null as string | null, minutes: null as number | null },
 program: [
 { title: "Знакомимся", description: "Собираемся в кофейне, знакомимся и оставляем суету за дверью.", minutes: null as number | null },
 { title: "Выбираем свою фигурку", description: "Находим ту самую и придумываем, какой она будет.", minutes: null as number | null },
 { title: "Добавляем цвет", description: "Пробуем оттенки и расписываем фигурку. Ведущая рядом, если нужна помощь.", minutes: null as number | null },
 { title: "Остаёмся в моменте", description: "Общаемся, фотографируемся и рассматриваем работы друг друга.", minutes: null as number | null },
 { title: "Забираем вечер с собой", description: "Уходим с готовой фигуркой — маленьким напоминанием о хорошем вечере.", minutes: null as number | null }
 ] };
export const eventTitle = event.name || "Творческий вечер";
export const dateLabel = event.startsAt ? new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", timeZone: event.timeZone }).format(new Date(event.startsAt)) : "Дата скоро";
export const timeLabel = event.startsAt ? new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit", timeZone: event.timeZone }).format(new Date(event.startsAt)) : "Время уточняется";
