import Link from "next/link"; import { BookButton } from "./Booking";
export function Header({ simple = false }: { simple?: boolean }) { return <header className="site-header wrap">
 <Link className="wordmark" href="/" aria-label="Камерный вечер — главная"><span>Камерный вечер<span className="wordmark-dot">.</span></span><small>ВЛАДИКАВКАЗ · ВРЕМЯ ВМЕСТЕ</small></Link>
 {simple ? <Link className="text-link" href="/">На главную</Link> : <><nav aria-label="Основная навигация"><a href="#program">Программа</a><a href="#faq">Вопросы</a></nav><BookButton className="button button-outline header-book"/></>}</header>; }
