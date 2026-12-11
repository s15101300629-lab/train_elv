import type {
  LangMap,
  OdptRailDirection,
  OdptRailway,
  OdptStation,
  OdptStationFacility,
  OdptTrainTimetable,
  OdptTrainType,
} from "./odptTypes";

/**
 * アプリに同梱したオープンデータ（public/data/）の読み込み。
 * データは scripts/fetch-open-data.mjs が、ユーザ登録不要の公開API（api-public.odpt.org）から
 * 公開時に取得して書き出す。実行時に外部APIへはアクセスしない。
 */

export interface OdptDataset {
  stations: OdptStation[];
  railways: Map<string, OdptRailway>;
  directions: Map<string, OdptRailDirection>;
  facilities: Map<string, OdptStationFacility>;
  trainTypes: Map<string, OdptTrainType>;
}

/** 同梱データの出典（data/sources.json の内容） */
export interface DataSource {
  id: string;
  name: string;
  license: string;
  licenseUrl: string;
  attribution: string;
  catalogUrl?: string;
}

export interface DataMeta {
  fetchedAt: string;
  endpoint: string;
  operators: DataSource[];
  /** 路線ID → 時刻表がある曜日区分 */
  timetables: Record<string, string[]>;
}

interface DatasetFile {
  stations: OdptStation[];
  railways: OdptRailway[];
  directions: OdptRailDirection[];
  trainTypes: OdptTrainType[];
  facilities: OdptStationFacility[];
}

type Fetcher = typeof fetch;

/** 同梱データの置き場所（GitHub Pages のサブパスでも動くよう、ページからの相対パス） */
export const DATA_BASE = `${import.meta.env?.BASE_URL ?? "./"}data/`;

export class DataMissingError extends Error {}

async function getJson<T>(f: Fetcher, path: string): Promise<T> {
  let res: Response;
  try {
    res = await f(`${DATA_BASE}${path}`);
  } catch {
    throw new Error("データを読み込めませんでした。電波状況を確認して、もう一度お試しください。");
  }
  if (res.status === 404) throw new DataMissingError("駅・時刻表のデータがまだ用意されていません。");
  if (!res.ok) throw new Error(`データの読み込みでエラーが起きました（${res.status}）。時間をおいてお試しください。`);
  try {
    return (await res.json()) as T;
  } catch {
    throw new DataMissingError("駅・時刻表のデータがまだ用意されていません。");
  }
}

/** 公開時ファイル名の規則（scripts/fetch-open-data.mjs と合わせる） */
export function fileSafe(id: string): string {
  return id.replace(/^odpt\.[A-Za-z]+:/, "").replace(/[^A-Za-z0-9_.-]/g, "_");
}

let metaCache: Promise<DataMeta> | undefined;
export function loadMeta(f: Fetcher = fetch): Promise<DataMeta> {
  if (!metaCache) {
    metaCache = getJson<DataMeta>(f, "meta.json");
    metaCache.catch(() => (metaCache = undefined));
  }
  return metaCache;
}

let dsCache: Promise<OdptDataset> | undefined;
/** 駅・路線・方面・駅施設をまとめて読み込む（セッション中はメモリにキャッシュ） */
export function loadDataset(f: Fetcher = fetch): Promise<OdptDataset> {
  if (!dsCache) {
    dsCache = getJson<DatasetFile>(f, "dataset.json").then(toDataset);
    dsCache.catch(() => (dsCache = undefined));
  }
  return dsCache;
}

export function toDataset(d: DatasetFile): OdptDataset {
  return {
    stations: d.stations ?? [],
    railways: new Map((d.railways ?? []).map((r) => [r["owl:sameAs"], r])),
    directions: new Map((d.directions ?? []).map((x) => [x["owl:sameAs"], x])),
    facilities: new Map((d.facilities ?? []).map((x) => [x["owl:sameAs"], x])),
    trainTypes: new Map((d.trainTypes ?? []).map((x) => [x["owl:sameAs"], x])),
  };
}

/** 運行日の種類。時刻表の区分（土休日共通か、土曜・休日別か）は路線ごとに違う */
export type Calendar = "odpt.Calendar:Weekday" | "odpt.Calendar:Saturday" | "odpt.Calendar:Holiday";

/** 運行日に合う時刻表の区分を、候補の順に探す */
const CALENDAR_FALLBACKS: Record<Calendar, string[]> = {
  "odpt.Calendar:Weekday": ["odpt.Calendar:Weekday"],
  "odpt.Calendar:Saturday": ["odpt.Calendar:Saturday", "odpt.Calendar:SaturdayHoliday", "odpt.Calendar:Holiday"],
  "odpt.Calendar:Holiday": ["odpt.Calendar:Holiday", "odpt.Calendar:SaturdayHoliday"],
};

export function pickCalendar(available: string[] | undefined, calendar: Calendar): string | undefined {
  if (!available) return undefined;
  return CALENDAR_FALLBACKS[calendar].find((c) => available.includes(c));
}

const ttCache = new Map<string, Promise<OdptTrainTimetable[]>>();

/** 路線ごとの列車時刻表（平日/土休日）。路線単位で読み込んでキャッシュする */
export async function loadTrainTimetables(railway: string, calendar: Calendar, f: Fetcher = fetch): Promise<OdptTrainTimetable[]> {
  const meta = await loadMeta(f);
  const cal = pickCalendar(meta.timetables[railway], calendar);
  if (!cal) return [];
  const key = `${railway}|${cal}`;
  let p = ttCache.get(key);
  if (!p) {
    p = getJson<OdptTrainTimetable[]>(f, `timetables/${fileSafe(railway)}__${fileSafe(cal)}.json`);
    p.catch(() => ttCache.delete(key));
    ttCache.set(key, p);
  }
  return p;
}

const fareCache = new Map<string, Promise<Record<string, number>>>();

/** ある駅から事業者内の各駅までの運賃（IC運賃。なければきっぷ運賃） */
export async function loadFareFrom(fromStation: string, toStation: string, f: Fetcher = fetch): Promise<number | undefined> {
  let p = fareCache.get(fromStation);
  if (!p) {
    p = getJson<Record<string, number>>(f, `fares/${fileSafe(fromStation)}.json`);
    p.catch(() => fareCache.delete(fromStation));
    fareCache.set(fromStation, p);
  }
  return (await p)[toStation];
}

// ---------- 表示名・名前照合ユーティリティ ----------

export function ja(m: LangMap | undefined, fallback?: string): string {
  return m?.ja ?? fallback ?? m?.en ?? "";
}

export function stationName(s: OdptStation): string {
  return ja(s["odpt:stationTitle"], s["dc:title"]);
}

export function railwayName(ds: OdptDataset, id: string): string {
  const r = ds.railways.get(id);
  if (r) return ja(r["odpt:railwayTitle"], r["dc:title"]);
  return lastSegment(id);
}

export function directionName(ds: OdptDataset, id: string): string {
  if (!id) return "";
  const d = ds.directions.get(id);
  if (d) return ja(d["odpt:railDirectionTitle"], d["dc:title"]);
  // 方面の名前データがないときは、IDの末尾（例: "NishiMagome"）を駅名に読み替える
  const seg = lastSegment(id);
  if (DIRECTION_WORDS[seg]) return DIRECTION_WORDS[seg];
  const st = ds.stations.find((s) => lastSegment(s["owl:sameAs"]) === seg);
  return st ? stationName(st) : seg;
}

const DIRECTION_WORDS: Record<string, string> = {
  InnerLoop: "内回り",
  OuterLoop: "外回り",
  Northbound: "北行",
  Southbound: "南行",
  Eastbound: "東行",
  Westbound: "西行",
};

/** 列車種別の名前データがないときの読み替え */
const TRAIN_TYPE_WORDS: Record<string, string> = {
  Local: "各停",
  Rapid: "快速",
  Express: "急行",
  SemiExpress: "準急",
  LimitedExpress: "特急",
  RapidLimitedExpress: "快特",
  AirportRapidLimitedExpress: "エアポート快特",
  AccessExpress: "アクセス特急",
  CommuterLimitedExpress: "通勤特急",
};

export function trainTypeName(ds: OdptDataset, id?: string): string | undefined {
  if (!id) return undefined;
  const t = ds.trainTypes.get(id);
  if (t) return ja(t["odpt:trainTypeTitle"], t["dc:title"]);
  const seg = lastSegment(id);
  return TRAIN_TYPE_WORDS[seg] ?? seg;
}

function lastSegment(id: string) {
  return id.split(/[:.]/).pop() ?? id;
}

/** 駅名の表記ゆれを吸収（全角/半角、括弧書き、「駅」の有無、ヶ/ケ） */
export function normalizeName(name: string): string {
  return name
    .normalize("NFKC")
    .replace(/[（(][^）)]*[）)]/g, "")
    .replace(/[ヶヵケが]/g, "ケ")
    .replace(/\s+/g, "")
    .replace(/駅$/, "")
    .toLowerCase();
}

/** 駅名検索。完全一致を先頭に、部分一致を後ろに並べる */
export function searchStations(ds: OdptDataset, query: string): OdptStation[] {
  const q = normalizeName(query);
  if (!q) return [];
  const exact: OdptStation[] = [];
  const partial: OdptStation[] = [];
  for (const s of ds.stations) {
    const names = [stationName(s), s["odpt:stationTitle"]?.en ?? ""].map(normalizeName);
    if (names.some((n) => n === q)) exact.push(s);
    else if (names.some((n) => n && n.includes(q))) partial.push(s);
  }
  return [...exact, ...partial];
}

/** 同じ名前の駅（路線ごとに別エントリ）をグループ化 */
export function groupByName(stations: OdptStation[]): Map<string, OdptStation[]> {
  const m = new Map<string, OdptStation[]>();
  for (const s of stations) {
    const k = stationName(s);
    m.set(k, [...(m.get(k) ?? []), s]);
  }
  return m;
}

/**
 * 経路検索結果の「路線名」（例: "東京メトロ丸ノ内線・池袋行"）から ODPT の路線IDを推定する。
 */
export function matchRailway(ds: OdptDataset, lineName: string): string | undefined {
  const n = lineName.normalize("NFKC");
  let best: { id: string; len: number } | undefined;
  for (const [id, r] of ds.railways) {
    const title = ja(r["odpt:railwayTitle"], r["dc:title"]).normalize("NFKC");
    if (!title) continue;
    // "丸ノ内線" と "丸ノ内線分岐線" のような包含関係では長い方を優先
    if (n.includes(title) && (!best || title.length > best.len)) best = { id, len: title.length };
  }
  return best?.id;
}

/** 駅名＋路線IDから ODPT の駅を探す */
export function findStation(ds: OdptDataset, name: string, railway?: string): OdptStation | undefined {
  const q = normalizeName(name);
  const candidates = ds.stations.filter((s) => normalizeName(stationName(s)) === q);
  if (railway) return candidates.find((s) => s["odpt:railway"] === railway);
  return candidates[0];
}

/** 行き先（例: "池袋"）から方面IDを推定 */
export function matchDirection(ds: OdptDataset, destination: string | undefined, candidates: string[]): string | undefined {
  if (!destination) return undefined;
  const q = normalizeName(destination);
  return candidates.find((id) => normalizeName(directionName(ds, id)) === q);
}
