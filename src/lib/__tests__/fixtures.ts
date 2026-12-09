// テスト用の架空データ（ODPT API v4 の形式を模したもの。実在駅の号車位置ではない）
import type { OdptDataset } from "../odpt";

export const facility = {
  "owl:sameAs": "odpt.StationFacility:TokyoMetro.Kamiyacho",
  "odpt:barrierfreeFacility": [
    {
      "@type": "ug:Elevator",
      "owl:sameAs": "odpt.StationFacility:TokyoMetro.Hibiya.Kamiyacho.Inside.Elevator.1",
      "odpt:categoryName": "エレベーター",
      "odpt:placeName": "改札階～ホーム",
    },
    {
      "@type": "ug:Escalator",
      "owl:sameAs": "odpt.StationFacility:TokyoMetro.Hibiya.Kamiyacho.Inside.Escalator.1",
      "odpt:categoryName": "エスカレーター",
    },
  ],
  "odpt:platformInformation": [
    {
      "odpt:railway": "odpt.Railway:TokyoMetro.Hibiya",
      "odpt:carComposition": 7,
      "odpt:carNumber": 2,
      "odpt:railDirection": "odpt.RailDirection:TokyoMetro.NakaMeguro",
      "odpt:barrierfreeFacility": ["odpt.StationFacility:TokyoMetro.Hibiya.Kamiyacho.Inside.Elevator.1"],
    },
    {
      "odpt:railway": "odpt.Railway:TokyoMetro.Hibiya",
      "odpt:carComposition": 7,
      "odpt:carNumber": 5,
      "odpt:railDirection": "odpt.RailDirection:TokyoMetro.NakaMeguro",
      "odpt:barrierfreeFacility": ["odpt.StationFacility:TokyoMetro.Hibiya.Kamiyacho.Inside.Escalator.1"],
      "odpt:transferInformation": [{ "odpt:railway": "odpt.Railway:Toei.Mita", "odpt:necessaryTime": 4 }],
    },
    {
      "odpt:railway": "odpt.Railway:TokyoMetro.Hibiya",
      "odpt:carComposition": 7,
      "odpt:carNumber": 6,
      "odpt:railDirection": "odpt.RailDirection:TokyoMetro.KitaSenju",
      // 詳細が駅施設一覧にない ID だけの参照
      "odpt:barrierfreeFacility": ["odpt.StationFacility:TokyoMetro.Hibiya.Kamiyacho.Outside.Elevator.2"],
    },
  ],
};

export function dataset(): OdptDataset {
  return {
    stations: [
      {
        "owl:sameAs": "odpt.Station:TokyoMetro.Hibiya.Kamiyacho",
        "odpt:stationTitle": { ja: "神谷町", en: "Kamiyacho" },
        "odpt:railway": "odpt.Railway:TokyoMetro.Hibiya",
        "odpt:stationCode": "H06",
        "odpt:stationFacility": facility["owl:sameAs"],
      },
      {
        "owl:sameAs": "odpt.Station:TokyoMetro.Hibiya.NakaOkachimachi",
        "odpt:stationTitle": { ja: "仲御徒町", en: "Naka-okachimachi" },
        "odpt:railway": "odpt.Railway:TokyoMetro.Hibiya",
      },
    ],
    railways: new Map([
      [
        "odpt.Railway:TokyoMetro.Hibiya",
        { "owl:sameAs": "odpt.Railway:TokyoMetro.Hibiya", "odpt:railwayTitle": { ja: "日比谷線" }, "odpt:color": "#B5B5AC" },
      ],
    ]),
    directions: new Map([
      ["odpt.RailDirection:TokyoMetro.NakaMeguro", { "owl:sameAs": "odpt.RailDirection:TokyoMetro.NakaMeguro", "odpt:railDirectionTitle": { ja: "中目黒" } }],
      ["odpt.RailDirection:TokyoMetro.KitaSenju", { "owl:sameAs": "odpt.RailDirection:TokyoMetro.KitaSenju", "odpt:railDirectionTitle": { ja: "北千住" } }],
    ]),
    facilities: new Map([[facility["owl:sameAs"], facility]]),
    trainTypes: new Map([["odpt.TrainType:TokyoMetro.Local", { "owl:sameAs": "odpt.TrainType:TokyoMetro.Local", "odpt:trainTypeTitle": { ja: "各停" } }]]),
  };
}

// ---- 経路検索用の架空ネットワーク ----
// 日比谷線: 仲御徒町(H) - 上野(H) - 神谷町(H)   ※実際の駅順・時刻ではない
// 銀座線:   上野(G) - 渋谷(G)
// 大江戸線: 上野御徒町(E) は 仲御徒町(H) の近く（徒歩乗換）
import type { OdptStation, OdptTrainTimetable } from "../odptTypes";

const st = (id: string, ja: string, railway: string, lat: number, long: number, fac?: string): OdptStation => ({
  "owl:sameAs": id,
  "odpt:stationTitle": { ja },
  "odpt:railway": railway,
  "geo:lat": lat,
  "geo:long": long,
  ...(fac ? { "odpt:stationFacility": fac } : {}),
});

export function networkDataset(): OdptDataset {
  const ds = dataset();
  ds.stations = [
    st("H.NakaOkachimachi", "仲御徒町", "odpt.Railway:TokyoMetro.Hibiya", 35.7066, 139.7779),
    st("H.Ueno", "上野", "odpt.Railway:TokyoMetro.Hibiya", 35.7115, 139.7772),
    st("H.Kamiyacho", "神谷町", "odpt.Railway:TokyoMetro.Hibiya", 35.6629, 139.7451, facility["owl:sameAs"]),
    st("G.Ueno", "上野", "odpt.Railway:TokyoMetro.Ginza", 35.7113, 139.7769),
    st("G.Shibuya", "渋谷", "odpt.Railway:TokyoMetro.Ginza", 35.6590, 139.7016),
    st("E.UenoOkachimachi", "上野御徒町", "odpt.Railway:Toei.Oedo", 35.7078, 139.7745),
    st("E.Roppongi", "六本木", "odpt.Railway:Toei.Oedo", 35.6633, 139.7317),
  ];
  ds.railways.set("odpt.Railway:TokyoMetro.Ginza", { "owl:sameAs": "odpt.Railway:TokyoMetro.Ginza", "odpt:railwayTitle": { ja: "銀座線" }, "odpt:color": "#FF9500" });
  ds.railways.set("odpt.Railway:Toei.Oedo", { "owl:sameAs": "odpt.Railway:Toei.Oedo", "odpt:railwayTitle": { ja: "大江戸線" } });
  return ds;
}

const tt = (id: string, railway: string, dir: string, stops: [string, string][], dest: string): OdptTrainTimetable => ({
  "owl:sameAs": id,
  "odpt:railway": railway,
  "odpt:railDirection": dir,
  "odpt:trainType": "odpt.TrainType:TokyoMetro.Local",
  "odpt:destinationStation": [dest],
  "odpt:trainTimetableObject": stops.map(([station, time], i) =>
    i === stops.length - 1
      ? { "odpt:arrivalStation": station, "odpt:arrivalTime": time }
      : { "odpt:departureStation": station, "odpt:departureTime": time },
  ),
});

export const timetables: OdptTrainTimetable[] = [
  // 日比谷線 中目黒方面（10分おき）
  ...[0, 10, 20].map((m) =>
    tt(`H${m}`, "odpt.Railway:TokyoMetro.Hibiya", "odpt.RailDirection:TokyoMetro.NakaMeguro",
      [["H.Ueno", `11:${String(m).padStart(2, "0")}`], ["H.NakaOkachimachi", `11:${String(m + 2).padStart(2, "0")}`], ["H.Kamiyacho", `11:${String(m + 22).padStart(2, "0")}`]],
      "H.Kamiyacho"),
  ),
  // 日比谷線 北千住方面
  tt("HK1", "odpt.Railway:TokyoMetro.Hibiya", "odpt.RailDirection:TokyoMetro.KitaSenju", [["H.NakaOkachimachi", "11:00"], ["H.Ueno", "11:02"]], "H.Ueno"),
  // 銀座線 渋谷方面
  tt("G1", "odpt.Railway:TokyoMetro.Ginza", "odpt.RailDirection:TokyoMetro.Shibuya", [["G.Ueno", "11:08"], ["G.Shibuya", "11:38"]], "G.Shibuya"),
  // 日付をまたぐ列車
  tt("Hlate", "odpt.Railway:TokyoMetro.Hibiya", "odpt.RailDirection:TokyoMetro.NakaMeguro", [["H.Ueno", "23:58"], ["H.Kamiyacho", "00:20"]], "H.Kamiyacho"),
];
