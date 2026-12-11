#!/usr/bin/env node
// ユーザ登録不要の公開API（api-public.odpt.org）から、data/sources.json に並べた事業者の
// 駅・路線・時刻表・運賃を取得して public/data/ に書き出す。
// アプリは実行時に外部APIへアクセスせず、この同梱ファイルだけを読む。
//
//   node scripts/fetch-open-data.mjs            # public/data/ に書き出す
//   node scripts/fetch-open-data.mjs --out DIR  # 書き出し先を変える
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { rmSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const args = process.argv.slice(2);
const finalDir = args.includes("--out") ? args[args.indexOf("--out") + 1] : join(root, "public/data");
// 途中で失敗しても既存のデータを壊さないよう、一時フォルダに書いてから入れ替える
const outDir = `${finalDir}.tmp`;
process.on("exit", () => rmSync(outDir, { recursive: true, force: true }));
const sources = JSON.parse(await readFile(join(root, "data/sources.json"), "utf8"));
const BASE = process.env.OPEN_DATA_ENDPOINT ?? sources.endpoint;
/** api-public は1回の応答が1000件まで。超える可能性があるときは全件ダンプ（.json）を使う */
const LIMIT = 1000;

async function get(path, { optional = false } = {}) {
  const url = `${BASE}/${path}`;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": "train-elv-data-fetch" } });
      if (!res.ok) {
        if (optional && res.status >= 400 && res.status < 500) return undefined;
        throw new Error(`HTTP ${res.status}`);
      }
      return await res.json();
    } catch (e) {
      if (attempt >= 4) {
        if (optional) return undefined;
        throw new Error(`${url} の取得に失敗: ${e.message}`);
      }
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
}

const dumps = new Map();
/** 全件ダンプから条件に合うものを抜き出す（ダンプは事業者をまたぐのでキャッシュ） */
async function fromDump(type, pred) {
  if (!dumps.has(type)) dumps.set(type, get(`${type}.json`));
  return (await dumps.get(type)).filter(pred);
}

/** 条件付きで取得し、上限に達していたら全件ダンプで取り直す */
async function query(type, params, pred) {
  const qs = new URLSearchParams(params).toString();
  const list = await get(`${type}?${qs}`);
  if (Array.isArray(list) && list.length < LIMIT) return list;
  console.log(`  ${type} ${qs}: ${LIMIT}件以上のため全件ダンプから抽出`);
  return fromDump(type, pred);
}

const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
const safe = (id) => id.replace(/^odpt\.[A-Za-z]+:/, "").replace(/[^A-Za-z0-9_.-]/g, "_");

const STATION_KEYS = ["owl:sameAs", "dc:title", "odpt:stationTitle", "odpt:operator", "odpt:railway", "odpt:stationCode", "odpt:stationFacility", "odpt:connectingRailway", "geo:lat", "geo:long"];
const RAILWAY_KEYS = ["owl:sameAs", "dc:title", "odpt:railwayTitle", "odpt:operator", "odpt:color", "odpt:lineCode", "odpt:stationOrder", "odpt:ascendingRailDirection", "odpt:descendingRailDirection"];
const TT_KEYS = ["owl:sameAs", "odpt:railway", "odpt:railDirection", "odpt:calendar", "odpt:trainNumber", "odpt:trainType", "odpt:destinationStation"];
const TTO_KEYS = ["odpt:departureTime", "odpt:departureStation", "odpt:arrivalTime", "odpt:arrivalStation", "odpt:platformNumber"];

await rm(outDir, { recursive: true, force: true });
await mkdir(join(outDir, "timetables"), { recursive: true });
await mkdir(join(outDir, "fares"), { recursive: true });

const dataset = { stations: [], railways: [], directions: [], trainTypes: [], facilities: [] };
const timetableIndex = {}; // railway -> calendar[]
const summary = [];

for (const op of sources.operators) {
  const byOp = { "odpt:operator": op.id };
  const isOp = (x) => x["odpt:operator"] === op.id;
  console.log(`■ ${op.name}`);

  const stations = await query("odpt:Station", byOp, isOp);
  const railways = await query("odpt:Railway", byOp, isOp);
  dataset.stations.push(...stations.map((s) => pick(s, STATION_KEYS)));
  dataset.railways.push(...railways.map((r) => pick(r, RAILWAY_KEYS)));

  // 号車ごとの設備（platformInformation）。公開APIで提供されていれば使う
  const facilities = (await get(`odpt:StationFacility?${new URLSearchParams(byOp)}`, { optional: true })) ?? [];
  dataset.facilities.push(...facilities);

  // 時刻表：路線×曜日区分ごとのファイルに分ける
  let ttCount = 0;
  for (const r of railways) {
    const rw = r["owl:sameAs"];
    const tts = await query("odpt:TrainTimetable", { "odpt:railway": rw }, (t) => t["odpt:railway"] === rw);
    const byCal = new Map();
    for (const t of tts) {
      const cal = t["odpt:calendar"] ?? "odpt.Calendar:Unknown";
      const slim = pick(t, TT_KEYS);
      slim["odpt:trainTimetableObject"] = (t["odpt:trainTimetableObject"] ?? []).map((o) => pick(o, TTO_KEYS));
      byCal.set(cal, [...(byCal.get(cal) ?? []), slim]);
    }
    for (const [cal, list] of byCal) {
      await writeFile(join(outDir, "timetables", `${safe(rw)}__${safe(cal)}.json`), JSON.stringify(list));
      ttCount += list.length;
    }
    timetableIndex[rw] = [...byCal.keys()];
  }

  // 運賃：乗車駅ごとに { 降車駅ID: IC運賃 } のファイルにする
  const fares = await query("odpt:RailwayFare", byOp, isOp);
  const byFrom = new Map();
  for (const f of fares) {
    const fare = f["odpt:icCardFare"] ?? f["odpt:ticketFare"];
    if (typeof fare !== "number") continue;
    const m = byFrom.get(f["odpt:fromStation"]) ?? {};
    m[f["odpt:toStation"]] = fare;
    byFrom.set(f["odpt:fromStation"], m);
  }
  for (const [from, m] of byFrom) await writeFile(join(outDir, "fares", `${safe(from)}.json`), JSON.stringify(m));

  summary.push({
    operator: op.id,
    stations: stations.length,
    railways: railways.length,
    stationFacilities: facilities.length,
    trainTimetables: ttCount,
    fares: fares.length,
  });
}

// 方面・列車種別の名前（取得できなければアプリ側でIDから推定する）
const opIds = new Set(sources.operators.map((o) => o.id));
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
const directions = (await get("odpt:RailDirection", { optional: true })) ?? [];
const trainTypes = (await get("odpt:TrainType", { optional: true })) ?? [];
dataset.directions = directions.filter((d) => usedDirections.has(d["owl:sameAs"])).map((d) => pick(d, ["owl:sameAs", "dc:title", "odpt:railDirectionTitle"]));
dataset.trainTypes = trainTypes
  .filter((t) => usedTypes.has(t["owl:sameAs"]) || opIds.has(t["odpt:operator"]))
  .map((t) => pick(t, ["owl:sameAs", "dc:title", "odpt:trainTypeTitle"]));

await writeFile(join(outDir, "dataset.json"), JSON.stringify(dataset));
const meta = {
  fetchedAt: new Date().toISOString(),
  endpoint: BASE,
  operators: sources.operators,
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
