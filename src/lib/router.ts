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

interface Trip {
  tt: OdptTrainTimetable;
}

/** 列車時刻表を「駅→次の駅」の接続に分解。日付をまたぐ時刻は +24時間 する */
export function buildConnections(timetables: OdptTrainTimetable[]): { conns: Connection[]; trips: Trip[] } {
  const conns: Connection[] = [];
  const trips: Trip[] = [];
  for (const tt of timetables) {
    const stops: { station: string; arr?: number; dep?: number }[] = [];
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
      stops.push({ station, arr: arr ?? dep, dep: dep ?? arr });
    }
    const trip = trips.length;
    trips.push({ tt });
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
  | { kind: "walk"; from: string; minutes: number; at: number };

/** 1本の最早到着経路を求める（CSA）。見つからなければ undefined */
export function earliestArrival(
  conns: Connection[],
  footpaths: Map<string, Footpath[]>,
  fromIds: string[],
  toIds: string[],
  departAt: number,
): { journey: Map<string, Journey>; target: string; arrival: number } | undefined {
  const best = new Map<string, number>();
  const journey = new Map<string, Journey>();
  const enterOf = new Map<number, Connection>();
  const targets = new Set(toIds);
  for (const id of fromIds) best.set(id, departAt);
  // 出発駅で別路線に乗り換えて出発する場合も、出発駅の別IDは同名なので最初から乗れる扱い
  let bestTarget = Infinity;
  let target = "";
  const earliest = (id: string) => best.get(id) ?? Infinity;

  let i = conns.findIndex((c) => c.dep >= departAt);
  if (i < 0) return undefined;
  for (; i < conns.length; i++) {
    const c = conns[i];
    if (c.dep >= bestTarget) break;
    const onBoard = enterOf.has(c.trip);
    if (!onBoard && earliest(c.from) > c.dep) continue;
    if (!onBoard) enterOf.set(c.trip, c);
    if (c.arr < earliest(c.to)) {
      best.set(c.to, c.arr);
      journey.set(c.to, { kind: "ride", enter: enterOf.get(c.trip)!, exit: c });
      if (targets.has(c.to) && c.arr < bestTarget) {
        bestTarget = c.arr;
        target = c.to;
      }
      for (const f of footpaths.get(c.to) ?? []) {
        const t = c.arr + f.minutes;
        if (t < earliest(f.to)) {
          best.set(f.to, t);
          journey.set(f.to, { kind: "walk", from: c.to, minutes: f.minutes, at: t });
          if (targets.has(f.to) && t < bestTarget) {
            bestTarget = t;
            target = f.to;
          }
        }
      }
    }
  }
  if (!target) return undefined;
  return { journey, target, arrival: bestTarget };
}

function reconstruct(
  ds: OdptDataset,
  trips: Trip[],
  res: NonNullable<ReturnType<typeof earliestArrival>>,
): Course | undefined {
  const stationById = new Map(ds.stations.map((s) => [s["owl:sameAs"], s]));
  const nameOf = (id: string) => {
    const s = stationById.get(id);
    return s ? stationName(s) : id.split(".").pop() ?? id;
  };
  const legs: Leg[] = [];
  let cur = res.target;
  for (let guard = 0; guard < 50; guard++) {
    const j = res.journey.get(cur);
    if (!j) break;
    if (j.kind === "ride") {
      const tt = trips[j.exit.trip].tt;
      const rw = tt["odpt:railway"];
      const dest = tt["odpt:destinationStation"]?.[0];
      legs.unshift({
        type: "train",
        lineName: railwayName(ds, rw),
        railwayId: rw,
        railDirectionId: tt["odpt:railDirection"],
        destination: dest ? nameOf(dest) : tt["odpt:railDirection"] ? directionName(ds, tt["odpt:railDirection"]) : undefined,
        trainType: trainTypeName(ds, tt["odpt:trainType"]),
        from: nameOf(j.enter.from),
        to: nameOf(j.exit.to),
        departure: j.enter.dep,
        arrival: j.exit.arr,
        color: ds.railways.get(rw)?.["odpt:color"],
      });
      cur = j.enter.from;
    } else {
      legs.unshift({
        type: "walk",
        lineName: `徒歩（乗換 約${j.minutes}分）`,
        from: nameOf(j.from),
        to: nameOf(cur),
        departure: j.at - j.minutes,
        arrival: j.at,
      });
      cur = j.from;
    }
  }
  while (legs.length && legs[0].type === "walk") legs.shift();
  while (legs.length && legs[legs.length - 1].type === "walk") legs.pop();
  if (!legs.length) return undefined;
  const rides = legs.filter((l) => l.type === "train");
  return {
    legs,
    departure: legs[0].departure,
    arrival: legs[legs.length - 1].arrival,
    minutes: legs[legs.length - 1].arrival - legs[0].departure,
    transferCount: Math.max(0, rides.length - 1),
  };
}

/** 出発時刻以降の経路を最大 count 本（出発時刻の早い順、同じ到着なら遅く出る方を残す） */
export function findCourses(
  ds: OdptDataset,
  timetables: OdptTrainTimetable[],
  fromIds: string[],
  toIds: string[],
  departAt: number,
  count = 3,
  footpaths = buildFootpaths(ds.stations),
): Course[] {
  const { conns, trips } = buildConnections(timetables);
  const courses: Course[] = [];
  let t = departAt;
  for (let n = 0; n < count * 3 && courses.length < count; n++) {
    const res = earliestArrival(conns, footpaths, fromIds, toIds, t);
    if (!res) break;
    const c = reconstruct(ds, trips, res);
    if (!c) break;
    const last = courses[courses.length - 1];
    if (last && last.arrival === c.arrival) courses[courses.length - 1] = c; // 同じ到着なら遅発を採用
    else courses.push(c);
    t = c.departure + 1;
  }
  return courses;
}
