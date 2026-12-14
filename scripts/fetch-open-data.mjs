#!/usr/bin/env node
// 公共交通オープンデータセンターのAPIから、data/sources.json に並べた事業者の
// 駅・路線・時刻表・運賃・駅施設（バリアフリー）を取得して public/data/ に書き出す。
// アプリは実行時に外部APIへアクセスせず、この同梱ファイルだけを読む。
//
// 事業者ごとに取得先（endpoint）を変えられる。keyEnv がある事業者（東京メトロ）は
// その環境変数のアクセストークン（ODPT_CONSUMER_KEY）で api.odpt.org から取得する。
// トークンが無い・取得に失敗したときは、その事業者だけ前回のデータをそのまま引き継ぐ。
// トークンはログ・エラーメッセージ・書き出すファイルのどこにも出さない。
//
//   node scripts/fetch-open-data.mjs            # public/data/ に書き出す
//   node scripts/fetch-open-data.mjs --out DIR  # 書き出し先を変える
import { copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { rmSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const args = process.argv.slice(2);
const finalDir = args.includes("--out") ? args[args.indexOf("--out") + 1] : join(root, "public/data");
// 途中で失敗しても既存のデータを壊さないよう、一時フォルダに書いてから入れ替える
const outDir = `${finalDir}.tmp`;
process.on("exit", () => rmSync(outDir, { recursive: true, force: true }));
const sources = JSON.parse(await readFile(join(root, "data/sources.json"), "utf8"));
const PUBLIC_BASE = process.env.OPEN_DATA_ENDPOINT ?? sources.endpoint;
/** 1回の応答は1000件まで。超える可能性があるときは条件を細かく分けて取り直す */
const LIMIT = 1000;

/** 取得先とトークン。トークンはこのオブジェクトの外に出さない */
function client(op) {
  const base = op?.endpoint ?? PUBLIC_BASE;
  const key = op?.keyEnv ? process.env[op.keyEnv] : undefined;
  return { base, key };
}

/** 取得先ごとの最後のリクエスト時刻（api.odpt.org は短時間に多く送ると HTTP 429 になるため間隔をあける） */
const lastRequest = new Map();
const MIN_INTERVAL_MS = 300;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(c, path, { optional = false } = {}) {
  const shown = `${c.base}/${path}`; // ログ用（トークンを含まない）
  let url = shown;
  if (c.key) url += `${path.includes("?") ? "&" : "?"}acl:consumerKey=${encodeURIComponent(c.key)}`;
  for (let attempt = 1; ; attempt++) {
    const wait = (lastRequest.get(c.base) ?? 0) + MIN_INTERVAL_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastRequest.set(c.base, Date.now());
    let retryAfter = 0;
    try {
      const res = await fetch(url, { headers: { "User-Agent": "train-elv-data-fetch" } });
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status}`);
        if (res.status === 429) {
          // 混雑・回数制限：待ってから取り直す
          retryAfter = Math.max(Number(res.headers.get("retry-after")) * 1000 || 0, 10000 * attempt);
        } else if (res.status >= 400 && res.status < 500) {
          // 認証エラーなどはリトライしても変わらない
          if (optional) return undefined;
          err.permanent = true;
        }
        throw err;
      }
      return await res.json();
    } catch (e) {
      if (e.permanent || attempt >= (retryAfter ? 6 : 4)) {
        if (optional) return undefined;
        const msg = c.key ? String(e.message).split(c.key).join("***") : e.message;
        throw new Error(`${shown} の取得に失敗: ${msg}`);
      }
      await sleep(retryAfter || 2000 * attempt);
    }
  }
}

const dumps = new Map();
/** 全件ダンプから条件に合うものを抜き出す（ダンプは事業者をまたぐのでキャッシュ） */
async function fromDump(c, type, pred) {
  const k = `${c.base} ${type}`;
  if (!dumps.has(k)) dumps.set(k, get(c, `${type}.json`));
  return (await dumps.get(k)).filter(pred);
}

/**
 * 条件付きで取得し、上限に達していたら splits の条件でさらに分けて取り直す。
 * 分けられないときは全件ダンプから抽出する。
 * splits: [{ key: "odpt:railDirection", values: [...] }, ...]（前から順に使う）
 */
async function query(c, type, params, pred, splits = []) {
  const qs = new URLSearchParams(params).toString();
  const list = await get(c, `${type}?${qs}`);
  if (Array.isArray(list) && list.length < LIMIT) return list;
  const [split, ...rest] = splits.filter((s) => s.values.length);
  if (split) {
    console.log(`  ${type} ${qs}: ${LIMIT}件以上のため ${split.key} ごとに取得`);
    const out = [];
    for (const v of split.values) out.push(...(await query(c, type, { ...params, [split.key]: v }, pred, rest)));
    return out;
  }
  console.log(`  ${type} ${qs}: ${LIMIT}件以上のため全件ダンプから抽出`);
  return fromDump(c, type, pred);
}

const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
const safe = (id) => id.replace(/^odpt\.[A-Za-z]+:/, "").replace(/[^A-Za-z0-9_.-]/g, "_");

const STATION_KEYS = ["owl:sameAs", "dc:title", "odpt:stationTitle", "odpt:operator", "odpt:railway", "odpt:stationCode", "odpt:stationFacility", "odpt:connectingRailway", "geo:lat", "geo:long"];
const RAILWAY_KEYS = ["owl:sameAs", "dc:title", "odpt:railwayTitle", "odpt:operator", "odpt:color", "odpt:lineCode", "odpt:stationOrder", "odpt:ascendingRailDirection", "odpt:descendingRailDirection"];
const TT_KEYS = ["owl:sameAs", "odpt:railway", "odpt:railDirection", "odpt:calendar", "odpt:trainNumber", "odpt:trainType", "odpt:destinationStation"];
const TTO_KEYS = ["odpt:departureTime", "odpt:departureStation", "odpt:arrivalTime", "odpt:arrivalStation", "odpt:platformNumber"];

const FAC_KEYS = ["owl:sameAs", "odpt:operator", "odpt:station"];
const BF_KEYS = ["@type", "owl:sameAs", "odpt:categoryName", "odpt:placeName", "odpt:locatedAreaName", "ug:floor", "odpt:remark"];
const PI_KEYS = ["odpt:railway", "odpt:carComposition", "odpt:carNumber", "odpt:railDirection", "odpt:barrierfreeFacility", "odpt:surroundingArea", "odpt:transferInformation"];
/** 駅施設情報はアプリで使う項目だけに絞る（東京メトロは元データが大きいため） */
function slimFacility(f) {
  const out = pick(f, FAC_KEYS);
  if (f["odpt:barrierfreeFacility"]) out["odpt:barrierfreeFacility"] = f["odpt:barrierfreeFacility"].map((b) => pick(b, BF_KEYS));
  if (f["odpt:platformInformation"]) out["odpt:platformInformation"] = f["odpt:platformInformation"].map((p) => pick(p, PI_KEYS));
  return out;
}
const CALENDARS = ["Weekday", "SaturdayHoliday", "Saturday", "Holiday"].map((c) => `odpt.Calendar:${c}`);
/** 事業者IDの名前部分（例: "TokyoMetro"）。ファイル名やIDの先頭に使われる */
const opName = (id) => id.replace(/^odpt\.Operator:/, "");
const ofOp = (op) => (x, idKey = "owl:sameAs") => x["odpt:operator"] === op.id || String(x[idKey] ?? "").split(":")[1]?.startsWith(`${opName(op.id)}.`);

// 前回のデータ（取得できなかった事業者の分を引き継ぐ）
const prevDataset = JSON.parse(await readFile(join(finalDir, "dataset.json"), "utf8").catch(() => "null"));
const prevMeta = JSON.parse(await readFile(join(finalDir, "meta.json"), "utf8").catch(() => "null"));

await rm(outDir, { recursive: true, force: true });
await mkdir(join(outDir, "timetables"), { recursive: true });
await mkdir(join(outDir, "fares"), { recursive: true });

const dataset = { stations: [], railways: [], directions: [], trainTypes: [], facilities: [] };
const timetableIndex = {}; // railway -> calendar[]
const summary = [];
const usedOperators = [];

/** 1事業者分を取得して outDir と dataset に書き込む */
async function fetchOperator(op, c) {
  const byOp = { "odpt:operator": op.id };
  const isOp = (x) => x["odpt:operator"] === op.id;

  const stations = await query(c, "odpt:Station", byOp, isOp);
  const railways = await query(c, "odpt:Railway", byOp, isOp);
  if (!stations.length || !railways.length) throw new Error("駅・路線が0件でした");

  // 駅施設（バリアフリー設備・号車ごとの設備）。提供されていれば使う
  // （2026年12月時点で api.odpt.org の東京メトロは odpt:StationFacility を提供しておらず 404）
  const facilities = (await get(c, `odpt:StationFacility?${new URLSearchParams(byOp)}`, { optional: true })) ?? [];

  // 時刻表：路線×曜日区分ごとのファイルに分ける（全部書けてから dataset に反映する）
  const files = [];
  const index = {};
  let ttCount = 0;
  for (const r of railways) {
    const rw = r["owl:sameAs"];
    const dirs = [r["odpt:ascendingRailDirection"], r["odpt:descendingRailDirection"]].filter(Boolean);
    const tts = await query(c, "odpt:TrainTimetable", { "odpt:railway": rw }, (t) => t["odpt:railway"] === rw, [
      { key: "odpt:railDirection", values: dirs },
      { key: "odpt:calendar", values: CALENDARS },
    ]);
    const byCal = new Map();
    for (const t of tts) {
      const cal = t["odpt:calendar"] ?? "odpt.Calendar:Unknown";
      const slim = pick(t, TT_KEYS);
      slim["odpt:trainTimetableObject"] = (t["odpt:trainTimetableObject"] ?? []).map((o) => pick(o, TTO_KEYS));
      byCal.set(cal, [...(byCal.get(cal) ?? []), slim]);
    }
    for (const [cal, list] of byCal) {
      files.push([join("timetables", `${safe(rw)}__${safe(cal)}.json`), JSON.stringify(list)]);
      ttCount += list.length;
    }
    index[rw] = [...byCal.keys()];
  }
  if (!ttCount) throw new Error("時刻表が0件でした");

  // 運賃：乗車駅ごとに { 降車駅ID: IC運賃 } のファイルにする
  // （トークンで取る事業者は全件ダンプが大きいので、乗車駅ごとに分けて取る）
  const fareSplits = op.keyEnv ? [{ key: "odpt:fromStation", values: stations.map((s) => s["owl:sameAs"]) }] : [];
  const fares = await query(c, "odpt:RailwayFare", byOp, isOp, fareSplits);
  const byFrom = new Map();
  for (const f of fares) {
    const fare = f["odpt:icCardFare"] ?? f["odpt:ticketFare"];
    if (typeof fare !== "number") continue;
    const m = byFrom.get(f["odpt:fromStation"]) ?? {};
    m[f["odpt:toStation"]] = fare;
    byFrom.set(f["odpt:fromStation"], m);
  }
  for (const [from, m] of byFrom) files.push([join("fares", `${safe(from)}.json`), JSON.stringify(m)]);

  for (const [path, body] of files) await writeFile(join(outDir, path), body);
  dataset.stations.push(...stations.map((s) => pick(s, STATION_KEYS)));
  dataset.railways.push(...railways.map((r) => pick(r, RAILWAY_KEYS)));
  dataset.facilities.push(...facilities.map(slimFacility));
  Object.assign(timetableIndex, index);
  const platformInfo = facilities.reduce((n, f) => n + (f["odpt:platformInformation"]?.length ?? 0), 0);
  return {
    operator: op.id,
    status: "fetched",
    stations: stations.length,
    railways: railways.length,
    stationFacilities: facilities.length,
    platformInformation: platformInfo,
    trainTimetables: ttCount,
    fares: fares.length,
  };
}

/** 前回のデータから1事業者分を引き継ぐ。引き継げたら true */
async function carryOver(op) {
  const mine = ofOp(op);
  const stations = (prevDataset?.stations ?? []).filter((x) => mine(x));
  const railways = (prevDataset?.railways ?? []).filter((x) => mine(x));
  if (!stations.length || !railways.length) return false;
  dataset.stations.push(...stations);
  dataset.railways.push(...railways);
  dataset.facilities.push(...(prevDataset?.facilities ?? []).filter((x) => mine(x)));
  for (const r of railways) {
    const rw = r["owl:sameAs"];
    const cals = prevMeta?.timetables?.[rw] ?? [];
    for (const cal of cals) {
      const name = `${safe(rw)}__${safe(cal)}.json`;
      await copyFile(join(finalDir, "timetables", name), join(outDir, "timetables", name));
    }
    timetableIndex[rw] = cals;
  }
  const prefix = `${opName(op.id)}.`;
  for (const name of await readdir(join(finalDir, "fares")).catch(() => [])) {
    if (name.startsWith(prefix)) await copyFile(join(finalDir, "fares", name), join(outDir, "fares", name));
  }
  return true;
}

for (const op of sources.operators) {
  console.log(`■ ${op.name}`);
  const c = client(op);
  let result;
  if (op.keyEnv && !c.key) {
    console.log(`  ${op.keyEnv} が設定されていないため取得をスキップ`);
    result = { operator: op.id, status: "skipped: no key" };
  } else {
    try {
      result = await fetchOperator(op, c);
    } catch (e) {
      // トークンが要らない事業者（都営）の失敗は従来どおり全体を失敗にする
      if (!op.keyEnv) throw e;
      console.log(`::warning::${op.name} の取得に失敗: ${e.message}`);
      result = { operator: op.id, status: `failed: ${e.message}` };
    }
  }
  if (result.status === "fetched") {
    usedOperators.push(op);
  } else if (await carryOver(op)) {
    console.log(`  前回のデータを引き継ぎます`);
    result.status += " (前回のデータを引き継ぎ)";
    usedOperators.push(op);
    const prev = prevMeta?.summary?.find((x) => x.operator === op.id);
    if (prev) result.previous = { ...prev, status: undefined };
  }
  summary.push(result);
}

// 方面・列車種別の名前（取得できなければアプリ側でIDから推定する）
const opIds = new Set(usedOperators.map((o) => o.id));
const usedDirections = new Set();
const usedTypes = new Set();
for (const r of dataset.railways) {
  for (const k of ["odpt:ascendingRailDirection", "odpt:descendingRailDirection"]) if (r[k]) usedDirections.add(r[k]);
}
for (const rw of Object.keys(timetableIndex)) {
  for (const cal of timetableIndex[rw]) {
    const list = JSON.parse(await readFile(join(outDir, "timetables", `${safe(rw)}__${safe(cal)}.json`), "utf8"));
    for (const t of list) {
      if (t["odpt:railDirection"]) usedDirections.add(t["odpt:railDirection"]);
      if (t["odpt:trainType"]) usedTypes.add(t["odpt:trainType"]);
    }
  }
}
// 名前の一覧は取得先ごとに取り、前回のデータも合わせる（取得できたものを優先）
const directions = new Map();
const trainTypes = new Map();
const clients = new Map();
for (const op of usedOperators) {
  const c = client(op);
  if (!c.key && op.keyEnv) continue;
  clients.set(c.base, c);
}
for (const c of clients.values()) {
  for (const d of (await get(c, "odpt:RailDirection", { optional: true })) ?? []) directions.set(d["owl:sameAs"], d);
  for (const t of (await get(c, "odpt:TrainType", { optional: true })) ?? []) trainTypes.set(t["owl:sameAs"], t);
}
for (const d of prevDataset?.directions ?? []) if (!directions.has(d["owl:sameAs"])) directions.set(d["owl:sameAs"], d);
for (const t of prevDataset?.trainTypes ?? []) if (!trainTypes.has(t["owl:sameAs"])) trainTypes.set(t["owl:sameAs"], t);
dataset.directions = [...directions.values()].filter((d) => usedDirections.has(d["owl:sameAs"])).map((d) => pick(d, ["owl:sameAs", "dc:title", "odpt:railDirectionTitle"]));
dataset.trainTypes = [...trainTypes.values()]
  .filter((t) => usedTypes.has(t["owl:sameAs"]) || opIds.has(t["odpt:operator"]))
  .map((t) => pick(t, ["owl:sameAs", "dc:title", "odpt:trainTypeTitle"]));

await writeFile(join(outDir, "dataset.json"), JSON.stringify(dataset));
// アプリに出す出典情報（取得先・トークンの環境変数名は含めない）
const OP_KEYS = ["id", "name", "license", "licenseUrl", "attribution", "catalogUrl"];
const meta = {
  fetchedAt: new Date().toISOString(),
  endpoint: PUBLIC_BASE,
  operators: usedOperators.map((o) => pick(o, OP_KEYS)),
  timetables: timetableIndex,
  summary,
};
await writeFile(join(outDir, "meta.json"), JSON.stringify(meta, null, 2));

if (!dataset.stations.length || !Object.values(timetableIndex).some((c) => c.length)) {
  console.error("駅または時刻表が1件も取得できませんでした。既存のデータはそのまま残します。");
  await rm(outDir, { recursive: true, force: true });
  process.exit(1);
}
await rm(finalDir, { recursive: true, force: true });
await rename(outDir, finalDir);

console.log(JSON.stringify({ summary, directions: dataset.directions.length, trainTypes: dataset.trainTypes.length, calendars: timetableIndex }, null, 2));
