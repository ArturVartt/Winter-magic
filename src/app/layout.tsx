import type { Metadata } from "next";
import "@fontsource-variable/manrope";
import "@fontsource/cormorant-garamond/cyrillic-400.css";
import "@fontsource/cormorant-garamond/latin-400.css";
import "@fontsource/cormorant-garamond/cyrillic-400-italic.css";
import "@fontsource/cormorant-garamond/latin-400-italic.css";
import "./globals.css";
import { eventTitle } from "@/config/event";
export const metadata: Metadata = {
 metadataBase: new URL(process.env.APP_URL || "http://localhost:3000"),
 title: { default: eventTitle + " во Владикавказе", template: "%s · Творческий вечер" },
 description: "Камерный новогодний вечер во Владикавказе: роспись фигурок, помощь ведущей и время вместе. Все материалы включены. 1 499 ₽ за участника.",
 openGraph: { title: "Вечер вне повседневности", description: "Творчество, атмосфера волшебства и время вместе во Владикавказе.", locale: "ru_RU", type: "website", images: [{ url: "/images/evening.webp", width: 1536, height: 1024, alt: "Временная иллюстрация творческого вечера" }] },
 robots: { index: process.env.APP_MODE === "live", follow: process.env.APP_MODE === "live" }
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="ru" data-scroll-behavior="smooth"><body><a className="skip-link" href="#main">К содержанию</a>{children}</body></html>; }