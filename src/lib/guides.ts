// ODPTデータと手入力データを、画面表示用の共通形式にまとめる。
import { buildCarGuides, type CarInfo } from "./carPosition";
import type { Course, Leg } from "./ekispert";
import { findManual, type ManualEntry } from "./manual";
import {
  directionName,
  findStation,
  matchDirection,
  matchRailway,
  railwayName,
  type OdptDataset,
} from "./odpt";
import type { OdptStation } from "./odptTypes";

export interface DisplayGuide {
  key: string;
  railwayName: string;
  railwayColor?: string;
  directionName: string;
  carComposition: number;
  elevatorCars: number[];
  cars?: CarInfo[];
  source: "ODPT" | "手入力";
  note?: string;
}

export function guidesForStation(ds: OdptDataset, station: OdptStation): DisplayGuide[] {
  const facId = station["odpt:stationFacility"];
  const fac = facId ? ds.facilities.get(facId) : undefined;
  if (!fac) return [];
  return buildCarGuides(fac, station["odpt:railway"]).map((g) => ({
    key: `odpt|${g.railway}|${g.railDirection}|${g.carComposition}`,
    railwayName: railwayName(ds, g.railway),
    railwayColor: ds.railways.get(g.railway)?.["odpt:color"],
    directionName: g.railDirection ? `${directionName(ds, g.railDirection)}方面` : "",
    carComposition: g.carComposition,
    elevatorCars: g.elevatorCars,
    cars: g.cars,
    source: "ODPT",
  }));
}

export function guidesFromManual(entries: ManualEntry[]): DisplayGuide[] {
  return entries.map((e) => ({
    key: `manual|${e.id}`,
    railwayName: e.line,
    directionName: e.direction,
    carComposition: e.carComposition,
    elevatorCars: e.elevatorCars,
    source: "手入力",
    note: e.note,
  }));
}

export interface LegGuide {
  leg: Leg;
  /** 降車駅でエレベーターに近い号車（該当方面に絞れたものを優先） */
  guides: DisplayGuide[];
  directionMatched: boolean;
}

/**
 * 経路の各乗車区間について、降りる駅でエレベーターに近い号車を探す。
 * ODPTに無ければ手入力データを使う。
 */
export function guidesForCourse(
  course: Course,
  ds: OdptDataset | undefined,
  manual: ManualEntry[],
): LegGuide[] {
  return course.legs
    .filter((l) => l.type !== "walk")
    .map((leg) => {
      if (ds) {
        const railway = matchRailway(ds, leg.lineName);
        const st = railway ? findStation(ds, leg.to, railway) : undefined;
        if (st) {
          const fac = st["odpt:stationFacility"] ? ds.facilities.get(st["odpt:stationFacility"]) : undefined;
          const raw = fac ? buildCarGuides(fac, railway) : [];
          const dir = matchDirection(ds, leg.destination, [...new Set(raw.map((g) => g.railDirection))]);
          const all = guidesForStation(ds, st);
          const picked = dir ? all.filter((g) => g.key.includes(`|${dir}|`)) : all;
          if (picked.length) return { leg, guides: picked, directionMatched: !!dir };
        }
      }
      const m = findManual(manual, leg.to, leg.lineName);
      return { leg, guides: guidesFromManual(m), directionMatched: false };
    });
}
