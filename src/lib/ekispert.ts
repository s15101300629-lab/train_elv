// 駅すぱあと API（https://docs.ekispert.com/v1/）の経路探索クライアント。
// - フリープラン: search/course/light で「駅すぱあと for Web」の結果ページURLだけが返る
// - 評価版/有料プラン: search/course/extreme で時刻・路線・乗換駅をアプリ内に表示できる

export const EKISPERT_ENDPOINT = "https://api.ekispert.jp/v1/json";

export interface RouteQuery {
  from: string;
  to: string;
  date?: string; // YYYYMMDD
  time?: string; // HHMM
  searchType: "departure" | "arrival" | "firstTrain" | "lastTrain";
}

export interface Leg {
  lineName: string;
  destination?: string;
  type?: string; // train / walk など
  from: string;
  to: string;
  departure?: string; // ISO8601
  arrival?: string;
  departureTrack?: string; // 番線
  arrivalTrack?: string;
  color?: string;
}

export interface Course {
  legs: Leg[];
  departure?: string;
  arrival?: string;
  minutes?: number;
  transferCount: number;
  fare?: number;
}

type Fetcher = typeof fetch;

/** 駅すぱあとのJSONは要素が1件だとオブジェクト、複数だと配列になるので揃える */
export function toArray<T>(v: T | T[] | undefined | null): T[] {
  if (v === undefined || v === null) return [];
  return Array.isArray(v) ? v : [v];
}

function buildUrl(path: string, key: string, params: Record<string, string | undefined>) {
  const u = new URL(`${EKISPERT_ENDPOINT}/${path}`);
  u.searchParams.set("key", key);
  for (const [k, v] of Object.entries(params)) if (v) u.searchParams.set(k, v);
  return u.toString();
}

async function call(f: Fetcher, url: string): Promise<any> {
  const res = await f(url);
  const body = await res.json().catch(() => undefined);
  if (!res.ok) {
    const msg = body?.ResultSet?.Error?.Message ?? body?.ResultSet?.Error?.text;
    throw new Error(msg ? `駅すぱあとAPI: ${msg}` : `駅すぱあとAPIエラー (${res.status})`);
  }
  return body;
}

/** 有料/評価版キー向け: 経路の詳細を取得 */
export async function searchCourses(key: string, q: RouteQuery, f: Fetcher = fetch): Promise<Course[]> {
  const url = buildUrl("search/course/extreme", key, {
    viaList: `${q.from}:${q.to}`,
    date: q.date,
    time: q.searchType === "departure" || q.searchType === "arrival" ? q.time : undefined,
    searchType: q.searchType,
    answerCount: "5",
    sort: "time",
  });
  const body = await call(f, url);
  return toArray(body?.ResultSet?.Course).map(parseCourse);
}

export function parseCourse(c: any): Course {
  const route = c?.Route ?? {};
  const lines = toArray<any>(route.Line);
  const points = toArray<any>(route.Point);
  const legs: Leg[] = lines.map((l, i) => ({
    lineName: String(l?.Name ?? ""),
    destination: l?.Destination ? String(l.Destination) : undefined,
    type: typeof l?.Type === "string" ? l.Type : l?.Type?.text,
    from: String(points[i]?.Station?.Name ?? points[i]?.Name ?? ""),
    to: String(points[i + 1]?.Station?.Name ?? points[i + 1]?.Name ?? ""),
    departure: l?.DepartureState?.Datetime?.text,
    arrival: l?.ArrivalState?.Datetime?.text,
    departureTrack: l?.DepartureState?.no,
    arrivalTrack: l?.ArrivalState?.no,
    color: ekispertColor(l?.Color),
  }));
  const fare = toArray<any>(c?.Price)
    .filter((p) => p?.kind === "FareSummary" || p?.Type === "FareSummary")
    .map((p) => Number(p.Oneway))[0];
  const minutes =
    ["timeOnBoard", "timeWalk", "timeOther"].reduce((s, k) => s + (Number(route[k]) || 0), 0) || undefined;
  return {
    legs,
    departure: legs[0]?.departure,
    arrival: legs[legs.length - 1]?.arrival,
    minutes,
    transferCount: Number(route.transferCount ?? Math.max(0, legs.filter((l) => l.type !== "walk").length - 1)),
    fare: Number.isFinite(fare) ? fare : undefined,
  };
}

/** 駅すぱあとの路線色は "RRRGGGBBB"（10進3桁ずつ）なので CSS の色に変換 */
export function ekispertColor(v: unknown): string | undefined {
  const m = String(v ?? "").match(/^(\d{3})(\d{3})(\d{3})$/);
  return m ? `rgb(${Number(m[1])}, ${Number(m[2])}, ${Number(m[3])})` : undefined;
}

/** フリープラン向け: 結果ページのURLを取得 */
export async function searchCourseUrl(key: string, q: RouteQuery, f: Fetcher = fetch): Promise<string> {
  const url = buildUrl("search/course/light", key, {
    from: q.from,
    to: q.to,
    date: q.date,
    time: q.time,
    searchType: q.searchType,
  });
  const body = await call(f, url);
  const uri = body?.ResultSet?.ResourceURI;
  if (!uri) throw new Error("駅すぱあとAPIから結果URLが返りませんでした");
  return String(uri);
}

/** 駅名の候補（オートコンプリート用） */
export async function suggestStations(key: string, name: string, f: Fetcher = fetch): Promise<string[]> {
  const body = await call(f, buildUrl("station/light", key, { name, type: "train" }));
  return toArray<any>(body?.ResultSet?.Point)
    .map((p) => String(p?.Station?.Name ?? ""))
    .filter(Boolean);
}

/** APIキーがなくても使える外部サイトへのリンク（Yahoo!乗換案内） */
export function externalSearchUrl(q: RouteQuery): string {
  const u = new URL("https://transit.yahoo.co.jp/search/result");
  u.searchParams.set("from", q.from);
  u.searchParams.set("to", q.to);
  if (q.date && q.time && (q.searchType === "departure" || q.searchType === "arrival")) {
    u.searchParams.set("y", q.date.slice(0, 4));
    u.searchParams.set("m", q.date.slice(4, 6));
    u.searchParams.set("d", q.date.slice(6, 8));
    u.searchParams.set("hh", q.time.slice(0, 2));
    u.searchParams.set("m1", q.time.slice(2, 3));
    u.searchParams.set("m2", q.time.slice(3, 4));
    u.searchParams.set("type", q.searchType === "arrival" ? "4" : "1");
  } else if (q.searchType === "firstTrain") u.searchParams.set("type", "3");
  else if (q.searchType === "lastTrain") u.searchParams.set("type", "2");
  return u.toString();
}

export function hhmm(iso?: string): string {
  if (!iso) return "--:--";
  const m = iso.match(/T(\d{2}):(\d{2})/);
  return m ? `${m[1]}:${m[2]}` : iso;
}
