// 公共交通オープンデータセンター（ODPT）API v4 のうち、このアプリで使う項目だけの型定義。
// 仕様: https://developer.odpt.org/ 。データは公開API（ユーザ登録不要）から取得して同梱する（scripts/fetch-open-data.mjs）

export type LangMap = { ja?: string; en?: string; [lang: string]: string | undefined };

export interface OdptStation {
  "owl:sameAs": string;
  "dc:title"?: string;
  "odpt:stationTitle"?: LangMap;
  "odpt:operator"?: string;
  "odpt:railway"?: string;
  "odpt:stationCode"?: string;
  "odpt:stationFacility"?: string;
  "odpt:connectingRailway"?: string[];
  "geo:lat"?: number;
  "geo:long"?: number;
}

export interface OdptRailway {
  "owl:sameAs": string;
  "dc:title"?: string;
  "odpt:railwayTitle"?: LangMap;
  "odpt:operator"?: string;
  "odpt:color"?: string;
  "odpt:lineCode"?: string;
  "odpt:stationOrder"?: { "odpt:station": string; "odpt:index": number }[];
}

export interface OdptRailDirection {
  "owl:sameAs": string;
  "dc:title"?: string;
  "odpt:railDirectionTitle"?: LangMap;
}

export interface OdptBarrierfreeFacility {
  "@type"?: string; // 例: "ug:Elevator", "ug:Escalator", "ug:Toilet"
  "owl:sameAs": string;
  "odpt:categoryName"?: string; // 例: "エレベーター"
  "odpt:placeName"?: string;
  "odpt:locatedAreaName"?: string;
  "ug:floor"?: string;
  "odpt:remark"?: string;
}

export interface OdptTransferInformation {
  "odpt:railway"?: string;
  "odpt:railDirection"?: string;
  "odpt:necessaryTime"?: number;
}

export interface OdptPlatformInformation {
  "odpt:railway"?: string;
  "odpt:carComposition"?: number;
  "odpt:carNumber"?: number;
  "odpt:railDirection"?: string;
  "odpt:barrierfreeFacility"?: string[];
  "odpt:surroundingArea"?: string[];
  "odpt:transferInformation"?: OdptTransferInformation[];
}

export interface OdptStationFacility {
  "owl:sameAs": string;
  "odpt:operator"?: string;
  "odpt:barrierfreeFacility"?: OdptBarrierfreeFacility[];
  "odpt:platformInformation"?: OdptPlatformInformation[];
}

export interface OdptTrainTimetableObject {
  "odpt:departureTime"?: string; // "05:10"
  "odpt:departureStation"?: string;
  "odpt:arrivalTime"?: string;
  "odpt:arrivalStation"?: string;
  /** 番線（提供している事業者のみ） */
  "odpt:platformNumber"?: string;
}

export interface OdptTrainTimetable {
  "owl:sameAs": string;
  "odpt:railway": string;
  "odpt:railDirection"?: string;
  "odpt:calendar"?: string;
  "odpt:trainNumber"?: string;
  "odpt:trainType"?: string;
  "odpt:destinationStation"?: string[];
  "odpt:trainTimetableObject": OdptTrainTimetableObject[];
}

export interface OdptTrainType {
  "owl:sameAs": string;
  "dc:title"?: string;
  "odpt:trainTypeTitle"?: LangMap;
}

export interface OdptRailwayFare {
  "owl:sameAs"?: string;
  "odpt:operator"?: string;
  "odpt:fromStation": string;
  "odpt:toStation": string;
  "odpt:ticketFare"?: number;
  "odpt:icCardFare"?: number;
}
