// キーなしで動きを試すためのデモ用データ。駅名・路線・時刻・号車はすべて架空。
import type { OdptDataset } from "../lib/odpt";
import type { OdptStation, OdptStationFacility, OdptTrainTimetable } from "../lib/odptTypes";

const A = "demo.Railway:A";
const B = "demo.Railway:B";
const A_EAST = "demo.RailDirection:Higashi";
const A_WEST = "demo.RailDirection:Nishi";
const B_NORTH = "demo.RailDirection:Kita";
const B_SOUTH = "demo.RailDirection:Minami";

// A線（東西）: にし - さくら - なかまち - ひがし
// B線（南北）: みなみ - なかまち - きた
const stations: [string, string, string, number, number][] = [
  ["A.Nishi", "にし", A, 35.68, 139.7],
  ["A.Sakura", "さくら", A, 35.68, 139.71],
  ["A.Nakamachi", "なかまち", A, 35.68, 139.72],
  ["A.Higashi", "ひがし", A, 35.68, 139.73],
  ["B.Minami", "みなみ", B, 35.67, 139.7201],
  ["B.Nakamachi", "なかまち", B, 35.6801, 139.7201],
  ["B.Kita", "きた", B, 35.69, 139.7201],
];

function facility(id: string, items: [string, string, number, number[]][]): OdptStationFacility {
  return {
    "owl:sameAs": `demo.StationFacility:${id}`,
    "odpt:barrierfreeFacility": [
      { "@type": "ug:Elevator", "owl:sameAs": `${id}.Elevator.1`, "odpt:categoryName": "エレベーター", "odpt:placeName": "ホーム～改札" },
    ],
    "odpt:platformInformation": items.flatMap(([railway, dir, comp, cars]) =>
      cars.map((n) => ({
        "odpt:railway": railway,
        "odpt:railDirection": dir,
        "odpt:carComposition": comp,
        "odpt:carNumber": n,
        "odpt:barrierfreeFacility": [`${id}.Elevator.1`],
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
      [A, { "owl:sameAs": A, "odpt:railwayTitle": { ja: "デモA線" }, "odpt:color": "#0ea5e9" }],
      [B, { "owl:sameAs": B, "odpt:railwayTitle": { ja: "デモB線" }, "odpt:color": "#e11d48" }],
    ]),
    directions: new Map(
      [
        [A_EAST, "ひがし"],
        [A_WEST, "にし"],
        [B_NORTH, "きた"],
        [B_SOUTH, "みなみ"],
      ].map(([id, ja]) => [id, { "owl:sameAs": id, "odpt:railDirectionTitle": { ja } }]),
    ),
    facilities: new Map(facilities.map((f) => [f["owl:sameAs"], f])),
    trainTypes: new Map([["demo.TrainType:Local", { "owl:sameAs": "demo.TrainType:Local", "odpt:trainTypeTitle": { ja: "各停" } }]]),
  };
}

const pad = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** 5時～24時台、A線は6分おき・B線は8分おき。駅間は2～3分 */
export function demoTimetables(railway: string): OdptTrainTimetable[] {
  const def =
    railway === A
      ? { every: 6, routes: [[A_EAST, ["A.Nishi", "A.Sakura", "A.Nakamachi", "A.Higashi"]], [A_WEST, ["A.Higashi", "A.Nakamachi", "A.Sakura", "A.Nishi"]]] as const }
      : railway === B
        ? { every: 8, routes: [[B_NORTH, ["B.Minami", "B.Nakamachi", "B.Kita"]], [B_SOUTH, ["B.Kita", "B.Nakamachi", "B.Minami"]]] as const }
        : undefined;
  if (!def) return [];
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
            ? { "odpt:arrivalStation": s, "odpt:arrivalTime": pad(t + i * 3) }
            : { "odpt:departureStation": s, "odpt:departureTime": pad(t + i * 3) },
        ),
      });
    }
  }
  return out;
}
