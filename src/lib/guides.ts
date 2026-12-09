// ODPTデータと手入力データを、画面表示用の共通形式にまとめる。
import { buildCarGuides, type CarInfo } from "./carPosition";
import type { Course, Leg } from "./route";
import { findExtra, findManual, type ManualEntry, type PlatformExtra } from "./manual";
import { directionName, findStation, matchRailway, railwayName, type OdptDataset } from "./odpt";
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
  /** 進行方向の先頭が 1号車(first) か 最後尾の号車(last) か。不明なら undefined */
  front?: "first" | "last";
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
    front: e.front,
  }));
}

export interface LegGuide {
  leg: Leg;
  /** 降車駅でエレベーターに近い号車（乗っている列車の方面に絞れたものを優先） */
  guides: DisplayGuide[];
  directionMatched: boolean;
  departurePlatform?: string;
  arrivalPlatform?: string;
  /** 降車駅で開くドア */
  doorSide?: "left" | "right";
}

/**
 * 経路の各乗車区間について、降りる駅でエレベーターに近い号車と、番線・開くドアをまとめる。
 * 号車はODPTを優先し、無ければ手入力。番線は時刻表にあればそれを、無ければ手入力などの補足情報を使う。
 */
export function guidesForCourse(
  course: Course,
  ds: OdptDataset | undefined,
  manual: ManualEntry[],
  extras: PlatformExtra[] = [],
): LegGuide[] {
  const allExtras: PlatformExtra[] = [...manual, ...extras];
  return course.legs
    .filter((l) => l.type !== "walk")
    .map((leg) => {
      const dirs = [leg.destination, ds && leg.railDirectionId ? directionName(ds, leg.railDirectionId) : undefined];
      const atFrom = findExtra(allExtras, leg.from, leg.lineName, dirs);
      const atTo = findExtra(allExtras, leg.to, leg.lineName, dirs);
      const base = {
        leg,
        departurePlatform: leg.departurePlatform ?? atFrom.platform,
        arrivalPlatform: leg.arrivalPlatform ?? atTo.platform,
        doorSide: atTo.doorSide,
      };
      const withFront = (gs: DisplayGuide[]) => gs.map((g) => ({ ...g, front: g.front ?? atTo.front }));
      if (ds) {
        const railway = leg.railwayId ?? matchRailway(ds, leg.lineName);
        const st = railway ? findStation(ds, leg.to, railway) : undefined;
        if (st) {
          const all = guidesForStation(ds, st);
          const dir = leg.railDirectionId;
          const picked = dir ? all.filter((g) => g.key.includes(`|${dir}|`)) : [];
          if (picked.length) return { ...base, guides: withFront(picked), directionMatched: true };
          if (all.length) return { ...base, guides: withFront(all), directionMatched: false };
        }
      }
      const m = findManual(manual, leg.to, leg.lineName);
      return { ...base, guides: withFront(guidesFromManual(m)), directionMatched: false };
    });
}
