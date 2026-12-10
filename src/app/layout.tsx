import type { Metadata } from "next";
import "@fontsource-variable/manrope";
import "@fontsource/cormorant-garamond/cyrillic-400.css";
import "@fontsource/cormorant-garamond/latin-400.css";
import "@fontsource/cormorant-garamond/cyrillic-400-italic.css";
import "@fontsource/cormorant-garamond/latin-400-italic.css";
import "./globals.css";
import { event, eventTitle, filmTitle } from "@/config/event";
import { isLive, isTestDataMode } from "@/lib/readiness";
export const dynamic = "force-dynamic";
export function generateMetadata(): Metadata { return {
 metadataBase: new URL(process.env.APP_URL || "http://localhost:3000"),
 title: { default: eventTitle + " во Владикавказе", template: "%s · Камерный вечер" },
 description: "Камерный новогодний вечер во Владикавказе: роспись фигурок, помощь ведущей и время вместе. Все материалы включены. 1 499 ₽ за участника.",
 openGraph: { title: "Камерный вечер во Владикавказе", description: `19 декабря в 19:00 расписываем фигурки и смотрим фильм ${filmTitle} во Владикавказе.`, locale: "ru_RU", type: "website", images: [{ url: event.images.hero, width: 1122, height: 1402, alt: "Интерьер кофейни CoffeeBar" }] },
 robots: { index: isLive() && !isTestDataMode(), follow: isLive() && !isTestDataMode() }
}; }
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="ru" data-scroll-behavior="smooth"><body>{isTestDataMode() && <div className="demo-strip">Тестовый режим · используйте тестовые контакты · деньги переводить не нужно</div>}<a className="skip-link" href="#main">К содержанию</a>{children}</body></html>; }
