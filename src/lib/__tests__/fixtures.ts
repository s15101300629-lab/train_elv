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
  };
}
