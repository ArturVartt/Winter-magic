import Link from "next/link";

export function Footer() {
 return <footer className="site-footer wrap">
  <div className="footer-bottom">
   <span>Камерный вечер · Владикавказ</span>
   <div>
    <Link href="/privacy">Конфиденциальность</Link>
    <Link href="/consent">Согласие</Link>
    <Link href="/terms">Условия участия</Link>
    <Link href="/refund">Возврат</Link>
    <Link href="/admin">Организаторам</Link>
   </div>
  </div>
 </footer>;
}
