// ODPTの列車時刻表を使った経路検索（Connection Scan Algorithm）。
// 対象は ODPT で時刻表を通常ライセンスで公開している事業者（東京メトロ・都営）。
import {
  directionName,
  normalizeName,
  railwayName,
  stationName,
  trainTypeName,
  type OdptDataset,
} from "./odpt";
import type { OdptStation, OdptTrainTimetable } from "./odptTypes";
import { toMinutes, type Course, type Leg } from "./route";

/** 乗換の徒歩：同名駅や近い駅（直線距離 MAX_WALK_M 以内）を乗換可能とみなす */
const MAX_WALK_M = 400;
const BASE_TRANSFER_MIN = 3;
const WALK_M_PER_MIN = 70;

export interface Footpath {
  to: string;
  minutes: number;
}

function distanceM(a: OdptStation, b: OdptStation): number | undefined {
  const [la1, lo1, la2, lo2] = [a["geo:lat"], a["geo:long"], b["geo:lat"], b["geo:long"]];
  if ([la1, lo1, la2, lo2].some((v) => typeof v !== "number")) return undefined;
  const r = 6371000;
  const rad = Math.PI / 180;
  const dLat = (la2! - la1!) * rad;
  const dLon = (lo2! - lo1!) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1! * rad) * Math.cos(la2! * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(h));
}

/** 駅ID → 乗換できる別の駅ID（路線が違えば駅IDも違うので、乗換は必ずここを通る） */
export function buildFootpaths(stations: OdptStation[]): Map<string, Footpath[]> {
  const fp = new Map<string, Footpath[]>();
  const add = (a: string, b: string, minutes: number) => {
    const list = fp.get(a) ?? [];
    const cur = list.find((x) => x.to === b);
    if (!cur) list.push({ to: b, minutes });
    else cur.minutes = Math.min(cur.minutes, minutes);
    fp.set(a, list);
  };
  for (let i = 0; i < stations.length; i++) {
    for (let j = i + 1; j < stations.length; j++) {
      const a = stations[i];
      const b = stations[j];
      if (a["owl:sameAs"] === b["owl:sameAs"]) continue;
      const sameName = normalizeName(stationName(a)) === normalizeName(stationName(b));
      const d = distanceM(a, b);
      if (!sameName && (d === undefined || d > MAX_WALK_M)) continue;
      const minutes = BASE_TRANSFER_MIN + Math.round((d ?? 0) / WALK_M_PER_MIN);
      add(a["owl:sameAs"], b["owl:sameAs"], minutes);
      add(b["owl:sameAs"], a["owl:sameAs"], minutes);
    }
  }
  return fp;
}

/** 駅名から該当する駅IDをすべて返す（路線ごとに別ID） */
export function resolveStationIds(ds: OdptDataset, name: string): string[] {
  const q = normalizeName(name);
  return ds.stations.filter((s) => normalizeName(stationName(s)) === q).map((s) => s["owl:sameAs"]);
}

/**
 * 出発駅と到着駅の路線から、乗換 maxTransfers 回以内で関係しそうな路線を選ぶ。
 * 時刻表は路線単位で取得するので、取得量を抑えるために使う。
 */
export function relevantRailways(
  ds: OdptDataset,
  fromIds: string[],
  toIds: string[],
  footpaths: Map<string, Footpath[]>,
  maxTransfers = 2,
): string[] {
  const railOf = new Map(ds.stations.map((s) => [s["owl:sameAs"], s["odpt:railway"] ?? ""]));
  const adj = new Map<string, Set<string>>();
  for (const [a, list] of footpaths) {
    const ra = railOf.get(a);
    if (!ra) continue;
    for (const { to } of list) {
      const rb = railOf.get(to);
      if (!rb || rb === ra) continue;
      if (!adj.has(ra)) adj.set(ra, new Set());
      adj.get(ra)!.add(rb);
    }
  }
  const bfs = (starts: string[]) => {
    const dist = new Map<string, number>();
    const queue = [...new Set(starts)].filter(Boolean);
    for (const r of queue) dist.set(r, 0);
    while (queue.length) {
      const r = queue.shift()!;
      for (const n of adj.get(r) ?? []) {
        if (!dist.has(n)) {
          dist.set(n, dist.get(r)! + 1);
          queue.push(n);
        }
      }
    }
    return dist;
  };
  const dFrom = bfs(fromIds.map((id) => railOf.get(id) ?? ""));
  const dTo = bfs(toIds.map((id) => railOf.get(id) ?? ""));
  let best = Infinity;
  for (const [r, d] of dFrom) if (dTo.has(r)) best = Math.min(best, d + dTo.get(r)!);
  if (best === Infinity) return [];
  // 最短の乗換回数＋1回までの経路に出てくる路線（上限 maxTransfers）
  const limit = Math.min(maxTransfers, best + 1);
  return [...dFrom.keys()].filter((r) => dTo.has(r) && dFrom.get(r)! + dTo.get(r)! <= limit);
}

interface Connection {
  from: string;
  to: string;
  dep: number;
  arr: number;
  trip: number;
}

interface Stop {
  station: string;
  arr?: number;
  dep?: number;
  platform?: string;
}

interface Trip {
  tt: OdptTrainTimetable;
  stops: Stop[];
}

/** 列車時刻表を「駅→次の駅」の接続に分解。日付をまたぐ時刻は +24時間 する */
export function buildConnections(timetables: OdptTrainTimetable[]): { conns: Connection[]; trips: Trip[] } {
  const conns: Connection[] = [];
  const trips: Trip[] = [];
  for (const tt of timetables) {
    const stops: Stop[] = [];
    let prev = -1;
    let offset = 0;
    const norm = (t?: string) => {
      if (!t) return undefined;
      let m = toMinutes(t) + offset;
      if (prev >= 0 && m < prev - 6 * 60) {
        offset += 24 * 60;
        m += 24 * 60;
      }
      prev = m;
      return m;
    };
    // 始発前の深夜帯（0～3時台）に出る列車は前日扱いの続きとして +24時間
    const first = tt["odpt:trainTimetableObject"][0];
    const firstTime = first?.["odpt:departureTime"] ?? first?.["odpt:arrivalTime"];
    if (firstTime && toMinutes(firstTime) < 3 * 60) offset = 24 * 60;
    for (const o of tt["odpt:trainTimetableObject"]) {
      const station = o["odpt:departureStation"] ?? o["odpt:arrivalStation"];
      if (!station) continue;
      const arr = norm(o["odpt:arrivalTime"]);
      const dep = norm(o["odpt:departureTime"]);
      stops.push({ station, arr: arr ?? dep, dep: dep ?? arr, platform: o["odpt:platformNumber"] });
    }
    const trip = trips.length;
    trips.push({ tt, stops });
    for (let i = 0; i + 1 < stops.length; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      if (a.dep === undefined || b.arr === undefined || a.station === b.station) continue;
      conns.push({ from: a.station, to: b.station, dep: a.dep, arr: b.arr, trip });
    }
  }
  conns.sort((x, y) => x.dep - y.dep || x.arr - y.arr);
  return { conns, trips };
}


type Journey =
  | { kind: "ride"; enter: Connection; exit: Connection }
  | { kind: "walk"; from: string; minutes: number };

export interface RoundsResult {
  /** rounds[k]: 乗車k回以内での各駅の最早到着時刻 */
  rounds: Map<string, number>[];
  journeys: Map<string, Journey>[];
}

/**
 * 乗車回数ごとの最早到着（RAPTORと同じ考え方を Connection Scan で回す）。
 * exclude に入れた路線の列車は使わない（別ルートを探すため）。
 */
export function roundsSearch(
  conns: Connection[],
  trips: Trip[],
  footpaths: Map<string, Footpath[]>,
  fromIds: string[],
  toIds: string[],
  departAt: number,
  maxRides = 3,
  exclude?: Set<string>,
): RoundsResult {
  const start = new Map(fromIds.map((id) => [id, departAt] as const));
  const rounds: Map<string, number>[] = [start];
  const journeys: Map<string, Journey>[] = [new Map()];
  let first = conns.findIndex((c) => c.dep >= departAt);
  if (first < 0) first = conns.length;

  for (let k = 1; k <= maxRides; k++) {
    const prev = rounds[k - 1];
    const cur = new Map(prev);
    const jk = new Map<string, Journey>();
    const enter = new Map<number, Connection>();
    const get = (m: Map<string, number>, id: string) => m.get(id) ?? Infinity;
    let bestTarget = Math.min(...toIds.map((id) => get(cur, id)));
    for (let i = first; i < conns.length; i++) {
      const c = conns[i];
      if (c.dep >= bestTarget) break;
      if (exclude?.has(trips[c.trip].tt["odpt:railway"])) continue;
      if (!enter.has(c.trip)) {
        if (get(prev, c.from) > c.dep) continue;
        enter.set(c.trip, c);
      }
      if (c.arr >= get(cur, c.to)) continue;
      cur.set(c.to, c.arr);
      jk.set(c.to, { kind: "ride", enter: enter.get(c.trip)!, exit: c });
      for (const f of footpaths.get(c.to) ?? []) {
        const t = c.arr + f.minutes;
        if (t < get(cur, f.to)) {
          cur.set(f.to, t);
          jk.set(f.to, { kind: "walk", from: c.to, minutes: f.minutes });
        }
      }
      bestTarget = Math.min(bestTarget, ...toIds.map((id) => get(cur, id)));
    }
    rounds.push(cur);
    journeys.push(jk);
  }
  return { rounds, journeys };
}

function stationNamer(ds: OdptDataset) {
  const byId = new Map(ds.stations.map((s) => [s["owl:sameAs"], s]));
  return (id: string) => {
    const s = byId.get(id);
    return s ? stationName(s) : (id.split(".").pop() ?? id);
  };
}

/** 乗車 k 回以内の最良経路を組み立てる */
export function reconstruct(
  ds: OdptDataset,
  trips: Trip[],
  res: RoundsResult,
  k: number,
  toIds: string[],
): Course | undefined {
  const nameOf = stationNamer(ds);
  let target = "";
  let best = Infinity;
  for (const id of toIds) {
    const t = res.rounds[k].get(id) ?? Infinity;
    if (t < best) {
      best = t;
      target = id;
    }
  }
  if (!target) return undefined;

  const legs: Leg[] = [];
  let cur = target;
  let r = k;
  for (let guard = 0; guard < 100 && r > 0; guard++) {
    const j = res.journeys[r].get(cur);
    if (!j) {
      r--; // この駅の到着はもっと少ない乗車回数で決まっている
      continue;
    }
    if (j.kind === "ride") {
      const trip = trips[j.exit.trip];
      const tt = trip.tt;
      const rw = tt["odpt:railway"];
      const dest = tt["odpt:destinationStation"]?.[0];
      // 乗車駅と降車駅のあいだの途中駅
      const iFrom = trip.stops.findIndex((x) => x.station === j.enter.from && x.dep === j.enter.dep);
      const iTo = trip.stops.findIndex((x, i) => i > iFrom && x.station === j.exit.to);
      const stops =
        iFrom >= 0 && iTo > iFrom
          ? trip.stops.slice(iFrom + 1, iTo).map((x) => ({ name: nameOf(x.station), time: x.arr ?? x.dep ?? 0 }))
          : [];
      legs.unshift({
        stops,
        departurePlatform: iFrom >= 0 ? trip.stops[iFrom].platform : undefined,
        arrivalPlatform: iTo > iFrom ? trip.stops[iTo].platform : undefined,
        type: "train",
        lineName: railwayName(ds, rw),
        railwayId: rw,
        operator: ds.railways.get(rw)?.["odpt:operator"],
        railDirectionId: tt["odpt:railDirection"],
        destination: dest ? nameOf(dest) : tt["odpt:railDirection"] ? directionName(ds, tt["odpt:railDirection"]) : undefined,
        trainType: trainTypeName(ds, tt["odpt:trainType"]),
        from: nameOf(j.enter.from),
        to: nameOf(j.exit.to),
        fromId: j.enter.from,
        toId: j.exit.to,
        departure: j.enter.dep,
        arrival: j.exit.arr,
        color: ds.railways.get(rw)?.["odpt:color"],
      });
      cur = j.enter.from;
      r--;
    } else {
      legs.unshift({
        type: "walk",
        lineName: `徒歩（乗換 約${j.minutes}分）`,
        from: nameOf(j.from),
        to: nameOf(cur),
        fromId: j.from,
        toId: cur,
        departure: 0,
        arrival: j.minutes, // 下で時刻を確定する
      });
      cur = j.from;
    }
  }
  while (legs.length && legs[0].type === "walk") legs.shift();
  while (legs.length && legs[legs.length - 1].type === "walk") legs.pop();
  if (!legs.length) return undefined;
  for (let i = 1; i < legs.length; i++) {
    if (legs[i].type !== "walk") continue;
    const minutes = legs[i].arrival;
    legs[i].departure = legs[i - 1].arrival;
    legs[i].arrival = legs[i - 1].arrival + minutes;
  }
  return toCourse(legs);
}

export function toCourse(legs: Leg[]): Course {
  const rides = legs.filter((l) => l.type === "train");
  return {
    legs,
    departure: legs[0].departure,
    arrival: legs[legs.length - 1].arrival,
    minutes: legs[legs.length - 1].arrival - legs[0].departure,
    transferCount: Math.max(0, rides.length - 1),
  };
}

/** 経路の「通り方」（路線と乗換駅の並び）。同じ通り方は1つにまとめる */
export function signature(c: Course): string {
  return c.legs
    .filter((l) => l.type === "train")
    .map((l) => `${l.railwayId}:${l.from}>${l.to}`)
    .join("|");
}

export interface SearchContext {
  conns: Connection[];
  trips: Trip[];
}

export function prepare(timetables: OdptTrainTimetable[]): SearchContext {
  return buildConnections(timetables);
}

/**
 * 出発時刻以降で、通り方の違う経路を最大 limit 件返す。
 * 乗車回数の上限ごとの最速経路と、使った路線を1つずつ除いた別ルートを候補にする。
 */
export function findPatterns(
  ds: OdptDataset,
  ctx: SearchContext,
  fromIds: string[],
  toIds: string[],
  departAt: number,
  footpaths: Map<string, Footpath[]>,
  limit = 6,
): Course[] {
  const maxRides = 3;
  const found = new Map<string, Course>();
  const add = (c?: Course) => {
    if (!c) return;
    const sig = signature(c);
    const old = found.get(sig);
    if (!old || c.arrival < old.arrival || (c.arrival === old.arrival && c.departure > old.departure)) found.set(sig, c);
  };
  const runAll = (exclude?: Set<string>) => {
    const res = roundsSearch(ctx.conns, ctx.trips, footpaths, fromIds, toIds, departAt, maxRides, exclude);
    const out: Course[] = [];
    for (let k = 1; k <= maxRides; k++) {
      const c = reconstruct(ds, ctx.trips, res, k, toIds);
      if (c && c.transferCount === k - 1) out.push(c);
    }
    return out;
  };

  const base = runAll();
  base.forEach(add);
  const used = new Set(base.flatMap((c) => c.legs.filter((l) => l.railwayId).map((l) => l.railwayId!)));
  for (const rw of used) runAll(new Set([rw])).forEach(add);

  // 遅すぎる候補（最速より60分以上遅い）は除く
  const all = [...found.values()];
  const fastest = Math.min(...all.map((c) => c.arrival));
  return all
    .filter((c) => c.arrival - fastest < 60)
    .sort((a, b) => a.arrival - b.arrival || b.departure - a.departure)
    .slice(0, limit);
}

/** 最速経路の出発時刻（1本前・1本後の基準） */
export function fastestDeparture(
  ds: OdptDataset,
  ctx: SearchContext,
  fromIds: string[],
  toIds: string[],
  departAt: number,
  footpaths: Map<string, Footpath[]>,
): number | undefined {
  const res = roundsSearch(ctx.conns, ctx.trips, footpaths, fromIds, toIds, departAt, 3);
  let best: Course | undefined;
  for (let k = 1; k <= 3; k++) {
    const c = reconstruct(ds, ctx.trips, res, k, toIds);
    if (c && (!best || c.arrival < best.arrival)) best = c;
  }
  return best?.departure;
}

/** 1本前: 今の最速より早く出る最速経路が見つかる出発時刻を、さかのぼって探す */
export function previousDepartAt(
  ds: OdptDataset,
  ctx: SearchContext,
  fromIds: string[],
  toIds: string[],
  currentFirstDeparture: number,
  footpaths: Map<string, Footpath[]>,
): number | undefined {
  for (let back = 1; back <= 120; back += back < 10 ? 1 : 5) {
    const t = currentFirstDeparture - back;
    const d = fastestDeparture(ds, ctx, fromIds, toIds, t, footpaths);
    if (d !== undefined && d < currentFirstDeparture) return d;
  }
  return undefined;
}
