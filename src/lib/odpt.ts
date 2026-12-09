import type {
  LangMap,
  OdptRailDirection,
  OdptRailwayFare,
  OdptRailway,
  OdptStation,
  OdptStationFacility,
  OdptTrainTimetable,
  OdptTrainType,
} from "./odptTypes";

export const ODPT_ENDPOINT = "https://api.odpt.org/api/v4";

/** 号車ごとの設備情報（platformInformation）を提供している主な事業者。設定で変更可能。 */
export const DEFAULT_OPERATORS = ["odpt.Operator:TokyoMetro", "odpt.Operator:Toei"];

export interface OdptConfig {
  consumerKey: string;
  operators: string[];
  endpoint?: string;
}

export interface OdptDataset {
  stations: OdptStation[];
  railways: Map<string, OdptRailway>;
  directions: Map<string, OdptRailDirection>;
  facilities: Map<string, OdptStationFacility>;
  trainTypes: Map<string, OdptTrainType>;
}

type Fetcher = typeof fetch;

async function getJson<T>(f: Fetcher, url: string): Promise<T> {
  let res: Response;
  try {
    res = await f(url);
  } catch {
    throw new Error("ODPTのサーバーに接続できませんでした。電波状況を確認して、もう一度お試しください。");
  }
  if (res.status === 401 || res.status === 403) throw new Error("ODPTのアクセストークンが無効です。「設定」で確認してください。");
  if (res.status === 429) throw new Error("ODPTへのアクセスが集中しています。少し待ってからお試しください。");
  if (!res.ok) throw new Error(`ODPTのサーバーでエラーが起きました（${res.status}）。時間をおいてお試しください。`);
  try {
    return (await res.json()) as T;
  } catch {
    throw new Error("ODPTから受け取ったデータを読み込めませんでした。");
  }
}

function url(cfg: OdptConfig, type: string, params: Record<string, string>) {
  const u = new URL(`${cfg.endpoint ?? ODPT_ENDPOINT}/${type}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  u.searchParams.set("acl:consumerKey", cfg.consumerKey);
  return u.toString();
}

const cache = new Map<string, Promise<OdptDataset>>();

/** 指定事業者の駅・路線・方面・駅施設をまとめて取得（セッション中はメモリにキャッシュ） */
export function loadDataset(cfg: OdptConfig, f: Fetcher = fetch): Promise<OdptDataset> {
  const key = `${cfg.endpoint ?? ""}|${cfg.consumerKey}|${[...cfg.operators].sort().join(",")}`;
  let p = cache.get(key);
  if (!p) {
    p = fetchDataset(cfg, f);
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

async function fetchDataset(cfg: OdptConfig, f: Fetcher): Promise<OdptDataset> {
  const perOperator = await Promise.all(
    cfg.operators.map(async (op) => {
      const q = { "odpt:operator": op };
      const [stations, railways, facilities] = await Promise.all([
        getJson<OdptStation[]>(f, url(cfg, "odpt:Station", q)),
        getJson<OdptRailway[]>(f, url(cfg, "odpt:Railway", q)),
        getJson<OdptStationFacility[]>(f, url(cfg, "odpt:StationFacility", q)),
      ]);
      return { stations, railways, facilities };
    }),
  );
  const [directionsList, trainTypes] = await Promise.all([
    getJson<OdptRailDirection[]>(f, url(cfg, "odpt:RailDirection", {})),
    getJson<OdptTrainType[]>(f, url(cfg, "odpt:TrainType", {})),
  ]);

  const ds: OdptDataset = {
    stations: [],
    railways: new Map(),
    directions: new Map(directionsList.map((d) => [d["owl:sameAs"], d])),
    facilities: new Map(),
    trainTypes: new Map(trainTypes.map((t) => [t["owl:sameAs"], t])),
  };
  for (const o of perOperator) {
    ds.stations.push(...o.stations);
    for (const r of o.railways) ds.railways.set(r["owl:sameAs"], r);
    for (const fac of o.facilities) ds.facilities.set(fac["owl:sameAs"], fac);
  }
  return ds;
}

export type Calendar = "odpt.Calendar:Weekday" | "odpt.Calendar:SaturdayHoliday";

const ttCache = new Map<string, Promise<OdptTrainTimetable[]>>();

/** 路線ごとの列車時刻表（平日/土休日）。路線単位で取得してキャッシュする */
export function loadTrainTimetables(
  cfg: OdptConfig,
  railway: string,
  calendar: Calendar,
  f: Fetcher = fetch,
): Promise<OdptTrainTimetable[]> {
  const key = `${cfg.consumerKey}|${railway}|${calendar}`;
  let p = ttCache.get(key);
  if (!p) {
    p = getJson<OdptTrainTimetable[]>(
      f,
      url(cfg, "odpt:TrainTimetable", { "odpt:railway": railway, "odpt:calendar": calendar }),
    );
    p.catch(() => ttCache.delete(key));
    ttCache.set(key, p);
  }
  return p;
}

const fareCache = new Map<string, Promise<OdptRailwayFare[]>>();

/** ある駅から各駅までの運賃（事業者内） */
export function loadFaresFrom(cfg: OdptConfig, operator: string, fromStation: string, f: Fetcher = fetch): Promise<OdptRailwayFare[]> {
  const key = `${cfg.consumerKey}|${fromStation}`;
  let p = fareCache.get(key);
  if (!p) {
    p = getJson<OdptRailwayFare[]>(
      f,
      url(cfg, "odpt:RailwayFare", { "odpt:operator": operator, "odpt:fromStation": fromStation }),
    );
    p.catch(() => fareCache.delete(key));
    fareCache.set(key, p);
  }
  return p;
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
  return lastSegment(id);
}

export function trainTypeName(ds: OdptDataset, id?: string): string | undefined {
  if (!id) return undefined;
  const t = ds.trainTypes.get(id);
  return t ? ja(t["odpt:trainTypeTitle"], t["dc:title"]) : lastSegment(id);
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
