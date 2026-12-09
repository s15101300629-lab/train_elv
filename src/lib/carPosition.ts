import type {
  OdptBarrierfreeFacility,
  OdptStationFacility,
} from "./odptTypes";

export interface FacilitySummary {
  id: string;
  kind: "elevator" | "escalator" | "stairs" | "other";
  label: string; // 例: "エレベーター（改札階～ホーム）"
}

export interface TransferSummary {
  railway: string;
  railDirection?: string;
  minutes?: number;
}

export interface CarInfo {
  carNumber: number;
  elevators: FacilitySummary[];
  escalators: FacilitySummary[];
  stairs: FacilitySummary[];
  transfers: TransferSummary[];
  surroundingArea: string[];
}

export interface CarGuide {
  railway: string;
  railDirection: string;
  carComposition: number;
  cars: CarInfo[]; // 1号車～carComposition号車まで全て（情報がない車両も空で入る）
  elevatorCars: number[]; // エレベーターに近い号車
}

export function facilityKind(f: Pick<OdptBarrierfreeFacility, "@type" | "owl:sameAs" | "odpt:categoryName">): FacilitySummary["kind"] {
  const type = f["@type"] ?? "";
  const id = f["owl:sameAs"] ?? "";
  const cat = f["odpt:categoryName"] ?? "";
  if (type === "ug:Elevator" || /\.Elevator\./i.test(id) || cat.includes("エレベーター")) return "elevator";
  if (type === "ug:Escalator" || /\.Escalator\./i.test(id) || cat.includes("エスカレーター")) return "escalator";
  if (/Stair/i.test(type) || /\.Stairs?\./i.test(id) || cat.includes("階段")) return "stairs";
  return "other";
}

/** 施設ID（owl:sameAs）だけからでも種別を推定する（駅施設一覧に詳細がない場合用） */
function summarize(id: string, detail?: OdptBarrierfreeFacility): FacilitySummary {
  const kind = facilityKind(detail ?? { "owl:sameAs": id });
  const base =
    detail?.["odpt:categoryName"] ??
    (kind === "elevator" ? "エレベーター" : kind === "escalator" ? "エスカレーター" : kind === "stairs" ? "階段" : "設備");
  const place = detail?.["odpt:placeName"] ?? detail?.["odpt:locatedAreaName"];
  return { id, kind, label: place ? `${base}（${place}）` : base };
}

/**
 * 駅施設情報から、路線・方面ごとに「何号車がエレベーターに近いか」をまとめる。
 * railway を指定するとその路線だけに絞る。
 */
export function buildCarGuides(facility: OdptStationFacility, railway?: string): CarGuide[] {
  const details = new Map<string, OdptBarrierfreeFacility>();
  for (const f of facility["odpt:barrierfreeFacility"] ?? []) details.set(f["owl:sameAs"], f);

  const groups = new Map<string, CarGuide>();
  for (const p of facility["odpt:platformInformation"] ?? []) {
    const rw = p["odpt:railway"];
    const dir = p["odpt:railDirection"] ?? "";
    const carNumber = p["odpt:carNumber"];
    if (!rw || typeof carNumber !== "number") continue;
    if (railway && rw !== railway) continue;
    const composition = Math.max(p["odpt:carComposition"] ?? carNumber, carNumber);
    const key = `${rw}|${dir}|${composition}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        railway: rw,
        railDirection: dir,
        carComposition: composition,
        cars: Array.from({ length: composition }, (_, i) => ({
          carNumber: i + 1,
          elevators: [],
          escalators: [],
          stairs: [],
          transfers: [],
          surroundingArea: [],
        })),
        elevatorCars: [],
      };
      groups.set(key, g);
    }
    const car = g.cars[carNumber - 1];
    for (const id of p["odpt:barrierfreeFacility"] ?? []) {
      const s = summarize(id, details.get(id));
      if (s.kind === "elevator" && !car.elevators.some((e) => e.id === id)) car.elevators.push(s);
      if (s.kind === "escalator" && !car.escalators.some((e) => e.id === id)) car.escalators.push(s);
      if (s.kind === "stairs" && !car.stairs.some((e) => e.id === id)) car.stairs.push(s);
    }
    for (const t of p["odpt:transferInformation"] ?? []) {
      if (!t["odpt:railway"]) continue;
      car.transfers.push({
        railway: t["odpt:railway"],
        railDirection: t["odpt:railDirection"],
        minutes: t["odpt:necessaryTime"],
      });
    }
    for (const a of p["odpt:surroundingArea"] ?? []) if (!car.surroundingArea.includes(a)) car.surroundingArea.push(a);
  }

  const result = [...groups.values()];
  for (const g of result) g.elevatorCars = g.cars.filter((c) => c.elevators.length > 0).map((c) => c.carNumber);
  result.sort(
    (a, b) =>
      a.railway.localeCompare(b.railway) ||
      a.railDirection.localeCompare(b.railDirection) ||
      b.carComposition - a.carComposition,
  );
  return result;
}

/** 表示用の短い要約: 例 "3・8号車" */
export function formatCars(cars: number[]): string {
  return cars.length ? `${cars.join("・")}号車` : "情報なし";
}
