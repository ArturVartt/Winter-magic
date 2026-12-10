export const filmTitle = "«Гарри Поттер»";

export const event = {
 id: "winter-creative-evening", name: null as string | null, city: "Владикавказ",
 startsAt: "2026-12-19T19:00:00+03:00" as string | null, timeZone: "Europe/Moscow", duration: "1,5–2 часа",
 capacity: 20, priceRub: 1499, reservationMinutes: 30,
 venue: { name: null as string | null, address: "Республика Северная Осетия — Алания, Владикавказ, улица Маркова, 25, 362027", mapUrl: null as string | null },
 host: { name: null as string | null, biography: null as string | null, photo: null as string | null },
 contacts: { email: null as string | null, phone: null as string | null, socialUrl: null as string | null },
 payment: { phone: null as string | null, bank: null as string | null, recipient: null as string | null, officialUrl: null as string | null },
 images: { hero: "/images/coffeeBar.png", process: "/images/evening.webp", figurines: "/images/figurines.webp", temporary: true },
 screening: { rightsConfirmed: false, title: null as string | null, minutes: null as number | null },
 program: [
 { title: "Знакомимся и выбираем фигурку", description: "Собираемся в кофейне, знакомимся друг с другом и выбираем фигурку, которую будем расписывать.", minutes: null as number | null },
 { title: "Начинаем творить", description: "Выбираем цвета, фантазируем и приступаем к росписи. Ведущая рядом, если нужна помощь.", minutes: null as number | null },
 { title: "Погружаемся в мир магии", description: `Смотрим фильм ${filmTitle} и продолжаем расписывать фигурки.`, minutes: null as number | null },
 { title: "Наслаждаемся вечером", description: "Общаемся, фотографируемся и рассматриваем работы друг друга.", minutes: null as number | null },
 { title: "Уносим частичку магии", description: "Забираем свою фигурку домой — напоминание о хорошем вечере.", minutes: null as number | null }
 ] };
export const eventTitle = event.name || "Камерный вечер";
export const dateLabel = event.startsAt ? new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", timeZone: event.timeZone }).format(new Date(event.startsAt)) : "Дата скоро";
export const timeLabel = event.startsAt ? new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit", timeZone: event.timeZone }).format(new Date(event.startsAt)) : "Время уточняется";
