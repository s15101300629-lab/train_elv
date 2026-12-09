// 経路検索の結果の型と、外部の乗換案内へのリンク。

export interface RouteQuery {
  from: string;
  to: string;
  date: string; // YYYYMMDD
  time: string; // HHMM
}

export interface Leg {
  lineName: string;
  railwayId?: string;
  operator?: string;
  fromId?: string;
  toId?: string;
  railDirectionId?: string;
  destination?: string; // 行き先駅名
  trainType?: string; // 各停・急行など
  type: "train" | "walk";
  from: string;
  to: string;
  /** 発車番線・到着番線（データがある場合） */
  departurePlatform?: string;
  arrivalPlatform?: string;
  /** 途中駅（乗車駅・降車駅を除く） */
  stops?: { name: string; time: number }[];
  departure: number; // 0:00 からの分（翌日は 24*60 以上）
  arrival: number;
  color?: string;
}

export interface Course {
  legs: Leg[];
  departure: number;
  arrival: number;
  minutes: number;
  transferCount: number;
  /** IC運賃（円）。取得できなければ undefined */
  fare?: number;
}

export function hhmm(min?: number): string {
  if (min === undefined || !Number.isFinite(min)) return "--:--";
  const m = Math.round(min) % (24 * 60);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** "05:10" → 310 */
export function toMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

/** JR・私鉄を含む経路用: Yahoo!乗換案内の検索結果URL */
export function externalSearchUrl(q: RouteQuery): string {
  const u = new URL("https://transit.yahoo.co.jp/search/result");
  u.searchParams.set("from", q.from);
  u.searchParams.set("to", q.to);
  if (q.date.length === 8 && q.time.length === 4) {
    u.searchParams.set("y", q.date.slice(0, 4));
    u.searchParams.set("m", q.date.slice(4, 6));
    u.searchParams.set("d", q.date.slice(6, 8));
    u.searchParams.set("hh", q.time.slice(0, 2));
    u.searchParams.set("m1", q.time.slice(2, 3));
    u.searchParams.set("m2", q.time.slice(3, 4));
    u.searchParams.set("type", "1");
  }
  return u.toString();
}
