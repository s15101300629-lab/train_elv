// 日付から ODPT のダイヤ種別（平日 / 土休日）を自動判定する。
// 祝日は「国民の祝日に関する法律」の規則（2020年以降）から計算する。
import type { Calendar } from "./odpt";

const pad = (n: number) => String(n).padStart(2, "0");
const key = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

/** 第n月曜日 */
function nthMonday(y: number, m: number, n: number): number {
  const first = new Date(y, m - 1, 1).getDay();
  const offset = (8 - first) % 7; // 最初の月曜日の日 - 1
  return 1 + offset + (n - 1) * 7;
}

function springEquinox(y: number) {
  return Math.floor(20.8431 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4));
}
function autumnEquinox(y: number) {
  return Math.floor(23.2488 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4));
}

const cache = new Map<number, Set<string>>();

/** その年の祝日・振替休日・国民の休日（"YYYY-MM-DD" の集合） */
export function japaneseHolidays(y: number): Set<string> {
  const hit = cache.get(y);
  if (hit) return hit;
  const base: [number, number][] = [
    [1, 1],
    [1, nthMonday(y, 1, 2)], // 成人の日
    [2, 11],
    [2, 23], // 天皇誕生日
    [3, springEquinox(y)],
    [4, 29],
    [5, 3],
    [5, 4],
    [5, 5],
    [7, nthMonday(y, 7, 3)], // 海の日
    [8, 11], // 山の日
    [9, nthMonday(y, 9, 3)], // 敬老の日
    [9, autumnEquinox(y)],
    [10, nthMonday(y, 10, 2)], // スポーツの日
    [11, 3],
    [11, 23],
  ];
  const set = new Set(base.map(([m, d]) => key(y, m, d)));
  const dates = base.map(([m, d]) => new Date(y, m - 1, d)).sort((a, b) => a.getTime() - b.getTime());

  // 国民の休日: 前後を祝日に挟まれた平日
  for (let i = 0; i + 1 < dates.length; i++) {
    const gap = (dates[i + 1].getTime() - dates[i].getTime()) / 86400000;
    if (Math.round(gap) === 2) {
      const mid = new Date(dates[i].getTime() + 86400000);
      if (mid.getDay() !== 0) set.add(key(y, mid.getMonth() + 1, mid.getDate()));
    }
  }
  // 振替休日: 祝日が日曜なら、その後の最初の祝日でない日
  for (const d of dates) {
    if (d.getDay() !== 0) continue;
    const next = new Date(d);
    do next.setDate(next.getDate() + 1);
    while (set.has(key(next.getFullYear(), next.getMonth() + 1, next.getDate())));
    if (next.getFullYear() === y) set.add(key(y, next.getMonth() + 1, next.getDate()));
  }
  cache.set(y, set);
  return set;
}

export function isHoliday(date: Date): boolean {
  return japaneseHolidays(date.getFullYear()).has(key(date.getFullYear(), date.getMonth() + 1, date.getDate()));
}

/** 年末年始（12/30～1/3）は土休日ダイヤで運転する事業者が多い */
function isYearEnd(date: Date): boolean {
  const m = date.getMonth() + 1;
  const d = date.getDate();
  return (m === 12 && d >= 30) || (m === 1 && d <= 3);
}

/** "YYYY-MM-DD" と "HH:MM" から運行日のダイヤを判定（0～2時台は前日の運行日として扱う） */
export function calendarFor(date: string, time = "12:00"): { calendar: Calendar; label: string } {
  const d = new Date(`${date}T12:00:00`);
  if (Number(time.slice(0, 2)) < 3) d.setDate(d.getDate() - 1);
  const day = d.getDay();
  // 土曜と休日でダイヤが分かれている路線（都電荒川線など）もあるので区別して返す
  if (isHoliday(d)) return { calendar: "odpt.Calendar:Holiday", label: "祝日（土休日ダイヤ）" };
  if (isYearEnd(d)) return { calendar: "odpt.Calendar:Holiday", label: "年末年始（土休日ダイヤ）" };
  if (day === 0) return { calendar: "odpt.Calendar:Holiday", label: "土休日ダイヤ" };
  if (day === 6) return { calendar: "odpt.Calendar:Saturday", label: "土休日ダイヤ" };
  return { calendar: "odpt.Calendar:Weekday", label: "平日ダイヤ" };
}
