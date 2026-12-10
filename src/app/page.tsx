import Image from "next/image";
import { event, dateLabel, filmTitle, timeLabel } from "@/config/event";
import { isLive, launchProblems } from "@/lib/readiness";
import { BookingProvider, BookButton } from "@/components/Booking";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { FestiveDecor, GoldenSnitch } from "@/components/FestiveDecor";
import festive from "@/components/FestiveDecor.module.css";
const faqs = [
 ["Нужно ли уметь рисовать?", "Нет. Здесь важен процесс, а не идеальный результат. Ведущая поможет выбрать цвета, освоиться с материалами и воплотить вашу идею."],
 ["Что входит в стоимость?", "Фигурка, краски и все необходимые материалы, помощь ведущей и участие в вечере."],
 ["Можно ли забрать фигурку домой?", "Да, готовую работу вы заберёте с собой."]
];
export default function Home() {
 const demo = !isLive() || launchProblems().length > 0;
 return <BookingProvider demo={demo}>
 {demo && <div className="demo-strip">Предпросмотр мероприятия <span>·</span> Заявки в деморежиме</div>}<Header/>
 <main id="main"><section className="hero wrap" aria-labelledby="hero-title">
 <div className="hero-copy"><h1 id="hero-title">Камерный вечер<br/><em>во Владикавказе</em></h1><p className={festive.theme}><GoldenSnitch/>В стиле Гарри Поттера</p><div className="hero-action"><BookButton/><span>1 499 ₽ <small>за человека</small></span></div></div>
 <figure className="hero-figure">
  <picture>
   <source srcSet={event.images.heroSrcSet} sizes="(max-width: 760px) calc(100vw - 40px), (max-width: 1440px) 58vw, 830px" type="image/webp"/>
   <Image src={event.images.hero} alt="Интерьер кофейни CoffeeBar" fill unoptimized loading="eager" fetchPriority="high"/>
  </picture>
  <FestiveDecor/>
 </figure>
 <div className="hero-facts"><div><span>Где</span><strong>{event.venue.address}</strong></div><div><span>Когда</span><strong>{dateLabel}</strong></div><div><span>Время начала</span><strong>{timeLabel}</strong></div><div><span>Камерный формат</span><strong>До 20 гостей</strong></div></div></section>
 <section className="program-section" id="program"><div className="section wrap program-grid"><div className="program-heading"><p className="eyebrow">Программа вечера</p><h2>Пара часов.</h2><p className={festive.programIntro}>Новогодний вечер в стиле Гарри Поттера: расписываем фигурки, смотрим фильм {filmTitle}, общаемся и создаём немного волшебства своими руками в уютной тематической кофейне.</p></div><div className="program-list">{event.program.map(step => <article key={step.title}><div><h3>{step.title}</h3>{step.minutes && <span>{step.minutes} мин</span>}</div><p>{step.description}</p></article>)}{event.screening.rightsConfirmed && event.screening.title && <article><h3>{event.screening.title}</h3>{event.screening.minutes && <p>{event.screening.minutes} мин</p>}</article>}</div></div></section>
 <section className={"section wrap " + festive.gallery}><div className="gallery-copy"><p className="eyebrow">Сделано вами</p><h2>Заберите<br/><em>фигурку домой</em></h2><p>На вечере вы распишете фигурку по своему вкусу и заберёте её домой. Все материалы предоставим, а ведущая поможет с росписью.</p><div className="material-note"><span>Фигурка · Краски · Кисти</span><p>Всё необходимое включено в билет.</p></div></div><div className={festive.cards}>{[
 ["festive-26.png", "Гарри"],
 ["festive-25.png", "Рон"],
 ["festive-19.png", "Гермиона"],
 ["festive-20.png", "Хагрид"],
 ["festive-21.png", "Дамблдор"],
 ["festive-22.png", "Малфой"]
].map(([file, name]) => <figure key={file} className={festive.card}><Image src={"/images/figurines/" + file} alt={"Белая фигурка для росписи — " + name} width={1024} height={1536} sizes="(max-width: 760px) 44vw, (max-width: 1100px) 28vw, 19vw"/><figcaption>{name}</figcaption></figure>)}</div></section>
 <section className="section wrap faq-section" id="faq"><div><p className="eyebrow">Пара деталей</p><h2>Возможно,<br/><em>вы хотели спросить.</em></h2></div><div className="faq-list">{faqs.map(([question, answer]) => <details key={question}><summary>{question}<span className="faq-plus" aria-hidden="true"/></summary><p>{answer}</p></details>)}</div></section>
 </main>
 <Footer/><div className="mobile-book"><span>1 499 ₽ <small>/ гость</small></span><BookButton/></div></BookingProvider>;
}
export const dynamic = "force-dynamic";
