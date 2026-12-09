import styles from "./FestiveDecor.module.css";

export function GoldenSnitch() {
  return (
    <svg className={styles.snitch} viewBox="0 0 100 48" fill="none" aria-hidden="true" focusable="false">
      <g stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M40 27C29 8 15 13 3 4c3 17 17 27 35 28M60 27C71 8 85 13 97 4c-3 17-17 27-35 28" />
        <path d="m8 10 30 18M14 18l24 12M92 10 62 28M86 18 62 30" />
        <circle cx="50" cy="31" r="12" fill="#b68e4c" fillOpacity=".18" />
        <path d="M47 21c-6 7-6 13 0 20m6-20c6 7 6 13 0 20M40 27h20M39 34h22" />
      </g>
    </svg>
  );
}

export function FestiveDecor() {
  return (
    <div className={styles.decor} aria-hidden="true">
      <svg className={styles.greenery} viewBox="0 0 320 180" fill="none" focusable="false">
        <g stroke="#697c60" strokeWidth="1.5" strokeLinecap="round">
          <path d="M322 12C244 14 178 23 102 73M318 18c-22 48-40 89-99 139" stroke="#9c8b59" />
          <path d="m280 17-33-14m15 19-38-16m21 23-45-17m26 25-43-14m24 22-43-12m26 22-43-9m25 20-40-4m22 16-37 1M279 18l-17 28m-2-22-17 31m-2-23-17 31m-1-24-16 32m-3-24-12 30m-7-21-9 28m-9-17-7 25M307 42l-4-31m-6 49-9-33m-1 51-12-34m1 51-17-34m4 49-21-31m5 47-24-28M306 43l25-9m-35 28 31-12m-41 30 34-13m-45 30 37-12m-50 26 37-8m-52 24 34-4m-50 18 31-1" />
        </g>
        <g fill="#8f443d">
          <circle cx="270" cy="35" r="5" /><circle cx="280" cy="39" r="4" /><circle cx="272" cy="45" r="4" />
          <circle cx="208" cy="67" r="4" /><circle cx="216" cy="73" r="4" />
        </g>
        <g stroke="#d0af73" strokeWidth="1">
          <path d="M240 67v28M294 82v35" />
          <circle cx="240" cy="105" r="10" fill="#8f443d" /><circle cx="294" cy="124" r="7" fill="#b68e4c" />
          <path d="M234 103c3-4 6-4 10-1M290 122h8" />
        </g>
      </svg>
      <div className={styles.candles}>
        <span className={styles.candle} /><span className={styles.candle} />
        <span className={styles.candle} /><span className={styles.candle} />
      </div>
      <span className={styles.stars}>✦</span>
      <span className={styles.smallStar}>✧</span>
    </div>
  );
}
