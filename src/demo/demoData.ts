// キーなしで動きを試すためのデモ用データ。駅名・路線・時刻・号車はすべて架空。
import type { OdptDataset } from "../lib/odpt";
import type { PlatformExtra } from "../lib/manual";
import type { OdptStation, OdptStationFacility, OdptTrainTimetable } from "../lib/odptTypes";

const A = "demo.Railway:A";
const B = "demo.Railway:B";
const A_EAST = "demo.RailDirection:Higashi";
const A_WEST = "demo.RailDirection:Nishi";
const B_NORTH = "demo.RailDirection:Kita";
const B_SOUTH = "demo.RailDirection:Minami";
const C = "demo.Railway:C";
const C_UP = "demo.RailDirection:CKita";
const C_DOWN = "demo.RailDirection:CSakura";

// A線（東西）: にし - さくら - なかまち - ひがし
// B線（南北）: みなみ - なかまち - きた
// C線（ななめ・本数少なめ）: さくら - もり - いずみ - きた
const stations: [string, string, string, number, number][] = [
  ["A.Nishi", "にし", A, 35.68, 139.7],
  ["A.Sakura", "さくら", A, 35.68, 139.71],
  ["A.Nakamachi", "なかまち", A, 35.68, 139.72],
  ["A.Higashi", "ひがし", A, 35.68, 139.73],
  ["B.Minami", "みなみ", B, 35.67, 139.7201],
  ["B.Nakamachi", "なかまち", B, 35.6801, 139.7201],
  ["B.Kita", "きた", B, 35.69, 139.7201],
  ["C.Sakura", "さくら", C, 35.6801, 139.7101],
  ["C.Mori", "もり", C, 35.6834, 139.7133],
  ["C.Izumi", "いずみ", C, 35.6867, 139.7166],
  ["C.Kita", "きた", C, 35.6901, 139.72],
];

function facility(id: string, items: [string, string, number, number[]][]): OdptStationFacility {
  const el = `${id}.Elevator.1`;
  const es = `${id}.Escalator.1`;
  const st1 = `${id}.Stairs.1`;
  const st2 = `${id}.Stairs.2`;
  return {
    "owl:sameAs": `demo.StationFacility:${id}`,
    "odpt:barrierfreeFacility": [
      { "@type": "ug:Elevator", "owl:sameAs": el, "odpt:categoryName": "エレベーター", "odpt:placeName": "ホーム～改札" },
      { "@type": "ug:Escalator", "owl:sameAs": es, "odpt:categoryName": "エスカレーター", "odpt:placeName": "ホーム～改札（上り）" },
      { "@type": "ug:Stairs", "owl:sameAs": st1, "odpt:categoryName": "階段" },
      { "@type": "ug:Stairs", "owl:sameAs": st2, "odpt:categoryName": "階段" },
    ],
    // 階段は両端、エスカレーターはエレベーターの隣（架空）
    "odpt:platformInformation": items.flatMap(([railway, dir, comp, cars]) =>
      Array.from({ length: comp }, (_, k) => k + 1)
        .map((n) => {
          const list: string[] = [];
          if (n === 1) list.push(st1);
          if (n === comp) list.push(st2);
          if (cars.includes(n)) list.push(el);
          if (cars.some((c) => (c === comp ? n === c - 1 : n === c + 1))) list.push(es);
          return { n, list };
        })
        .filter((x) => x.list.length)
        .map(({ n, list }) => ({
          "odpt:railway": railway,
          "odpt:railDirection": dir,
          "odpt:carComposition": comp,
          "odpt:carNumber": n,
          "odpt:barrierfreeFacility": list,
        })),
    ),
  };
}

const facilities = [
  facility("A.Sakura", [[A, A_EAST, 8, [3]], [A, A_WEST, 8, [6]]]),
  facility("A.Nakamachi", [[A, A_EAST, 8, [5]], [A, A_WEST, 8, [4]]]),
  facility("A.Higashi", [[A, A_WEST, 8, [1]]]),
  facility("A.Nishi", [[A, A_EAST, 8, [8]]]),
  facility("B.Nakamachi", [[B, B_NORTH, 6, [2]], [B, B_SOUTH, 6, [5]]]),
  facility("B.Kita", [[B, B_SOUTH, 6, [6]]]),
  facility("B.Minami", [[B, B_NORTH, 6, [1]]]),
  facility("C.Kita", [[C, C_UP, 4, [4]], [C, C_DOWN, 4, [4]]]),
  facility("C.Mori", [[C, C_UP, 4, [2]], [C, C_DOWN, 4, [3]]]),
  facility("C.Izumi", [[C, C_UP, 4, [1]], [C, C_DOWN, 4, [4]]]),
];

export function demoDataset(): OdptDataset {
  const st: OdptStation[] = stations.map(([id, ja, railway, lat, long]) => ({
    "owl:sameAs": id,
    "odpt:stationTitle": { ja },
    "odpt:railway": railway,
    "geo:lat": lat,
    "geo:long": long,
    "odpt:stationFacility": `demo.StationFacility:${id}`,
  }));
  return {
    stations: st,
    railways: new Map([
      [A, { "owl:sameAs": A, "odpt:railwayTitle": { ja: "デモA線" }, "odpt:color": "#0ea5e9", "odpt:operator": "demo.Operator:A" }],
      [B, { "owl:sameAs": B, "odpt:railwayTitle": { ja: "デモB線" }, "odpt:color": "#e11d48", "odpt:operator": "demo.Operator:B" }],
      [C, { "owl:sameAs": C, "odpt:railwayTitle": { ja: "デモC線" }, "odpt:color": "#16a34a", "odpt:operator": "demo.Operator:C" }],
    ]),
    directions: new Map(
      [
        [A_EAST, "ひがし"],
        [A_WEST, "にし"],
        [B_NORTH, "きた"],
        [B_SOUTH, "みなみ"],
        [C_UP, "きた"],
        [C_DOWN, "さくら"],
      ].map(([id, ja]) => [id, { "owl:sameAs": id, "odpt:railDirectionTitle": { ja } }]),
    ),
    facilities: new Map(facilities.map((f) => [f["owl:sameAs"], f])),
    trainTypes: new Map([["demo.TrainType:Local", { "owl:sameAs": "demo.TrainType:Local", "odpt:trainTypeTitle": { ja: "各停" } }]]),
  };
}

const pad = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** 5時～24時台、A線は6分おき・B線は8分おき（駅間3分）、C線は12分おき（駅間6分） */
export function demoTimetables(railway: string): OdptTrainTimetable[] {
  const def =
    railway === A
      ? { every: 6, routes: [[A_EAST, ["A.Nishi", "A.Sakura", "A.Nakamachi", "A.Higashi"]], [A_WEST, ["A.Higashi", "A.Nakamachi", "A.Sakura", "A.Nishi"]]] as const }
      : railway === B
        ? { every: 8, routes: [[B_NORTH, ["B.Minami", "B.Nakamachi", "B.Kita"]], [B_SOUTH, ["B.Kita", "B.Nakamachi", "B.Minami"]]] as const }
        : railway === C
          ? { every: 12, hop: 6, routes: [[C_UP, ["C.Sakura", "C.Mori", "C.Izumi", "C.Kita"]], [C_DOWN, ["C.Kita", "C.Izumi", "C.Mori", "C.Sakura"]]] as const }
          : undefined;
  if (!def) return [];
  const hop: number = ("hop" in def && def.hop) || 3;
  const out: OdptTrainTimetable[] = [];
  for (const [dir, stops] of def.routes) {
    for (let t = 5 * 60; t < 24 * 60 + 30; t += def.every) {
      out.push({
        "owl:sameAs": `${railway}.${dir}.${t}`,
        "odpt:railway": railway,
        "odpt:railDirection": dir,
        "odpt:trainType": "demo.TrainType:Local",
        "odpt:destinationStation": [stops[stops.length - 1]],
        "odpt:trainTimetableObject": stops.map((s, i) =>
          i === stops.length - 1
            ? { "odpt:arrivalStation": s, "odpt:arrivalTime": pad(t + i * hop) }
            : { "odpt:departureStation": s, "odpt:departureTime": pad(t + i * hop) },
        ),
      });
    }
  }
  return out;
}

/** デモ用の運賃（架空）：駅間の距離に応じて 150円～ */
export function demoFare(fromId: string, toId: string): number | undefined {
  const a = stations.find((s) => s[0] === fromId);
  const b = stations.find((s) => s[0] === toId);
  if (!a || !b) return undefined;
  const km = Math.hypot(a[3] - b[3], a[4] - b[4]) * 100;
  return 150 + Math.round(km) * 20;
}

/** デモ用の番線・開くドア・先頭号車（架空）。行き先ごとに 1番線/2番線、1号車が先頭になるのは片方向だけ */
export function demoExtras(): PlatformExtra[] {
  const defs: [string, string, string, string, "first" | "last"][] = [
    // 路線, 方面, 番線, 駅一覧(カンマ区切り), 先頭号車
    ["デモA線", "ひがし", "1", "にし,さくら,なかまち,ひがし", "first"],
    ["デモA線", "にし", "2", "にし,さくら,なかまち,ひがし", "last"],
    ["デモB線", "きた", "1", "みなみ,なかまち,きた", "first"],
    ["デモB線", "みなみ", "2", "みなみ,なかまち,きた", "last"],
    ["デモC線", "きた", "1", "さくら,もり,いずみ,きた", "first"],
    ["デモC線", "さくら", "2", "さくら,もり,いずみ,きた", "last"],
  ];
  const out: PlatformExtra[] = [];
  for (const [line, direction, platform, list, front] of defs) {
    list.split(",").forEach((station, i) => {
      out.push({ station, line, direction, platform, front, doorSide: i % 2 === 0 ? "left" : "right" });
    });
  }
  return out;
}
