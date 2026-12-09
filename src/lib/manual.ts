// ODPT に号車データがない路線（JR・私鉄など）を、自分で調べて登録するための手入力データ。
// 端末の localStorage に保存し、JSON で書き出し/読み込みできる。
import { normalizeName } from "./odpt";

/** 駅・路線・方面ごとの、番線・開くドア・先頭号車の情報（ODPTにないので手入力やデモで補う） */
export interface PlatformExtra {
  station: string; // 駅名 例: "神谷町"
  line: string; // 路線名 例: "日比谷線"
  direction: string; // 方面 例: "中目黒方面"（空なら両方向共通）
  platform?: string; // 番線 例: "2"
  doorSide?: "left" | "right"; // この駅で開くドア（進行方向に向かって）
  front?: "first" | "last"; // 進行方向の先頭が 1号車 か 最後尾の号車 か
}

export interface ManualEntry extends PlatformExtra {
  id: string;
  carComposition: number;
  elevatorCars: number[];
  note?: string; // 例: "ホーム中央の改札階行き"
}

const KEY = "train-elv:manual";

export function loadManual(storage: Pick<Storage, "getItem"> = localStorage): ManualEntry[] {
  try {
    const v = JSON.parse(storage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter(isEntry) : [];
  } catch {
    return [];
  }
}

export function saveManual(entries: ManualEntry[], storage: Pick<Storage, "setItem"> = localStorage) {
  storage.setItem(KEY, JSON.stringify(entries));
}

export function isEntry(v: any): v is ManualEntry {
  return (
    v &&
    typeof v.id === "string" &&
    typeof v.station === "string" &&
    typeof v.line === "string" &&
    typeof v.carComposition === "number" &&
    Array.isArray(v.elevatorCars)
  );
}

/** "3,8" や "3・8号車" のような入力を号車番号の配列にする */
export function parseCars(text: string, composition: number): number[] {
  const nums = (text.normalize("NFKC").match(/\d+/g) ?? []).map(Number);
  return [...new Set(nums)].filter((n) => n >= 1 && n <= composition).sort((a, b) => a - b);
}

export function findManual(entries: ManualEntry[], station: string, lineName?: string): ManualEntry[] {
  const s = normalizeName(station);
  const line = lineName?.normalize("NFKC");
  return entries.filter(
    (e) => normalizeName(e.station) === s && (!line || line.includes(e.line.normalize("NFKC"))),
  );
}

/** 方面の文字（"中目黒方面" など）が、行き先や方面名のどれかと合うか。空なら両方向共通 */
function directionMatches(direction: string, candidates: (string | undefined)[]): boolean {
  const d = normalizeName(direction.replace(/方面$/, ""));
  if (!d) return true;
  return candidates.some((c) => {
    const n = c ? normalizeName(c.replace(/方面$/, "")) : "";
    return !!n && (n === d || n.includes(d) || d.includes(n));
  });
}

/**
 * 駅・路線・方面に合う番線などの情報をまとめる（方面が一致するものを優先し、足りない項目は共通の登録で補う）。
 */
export function findExtra(
  entries: PlatformExtra[],
  station: string,
  lineName: string,
  directions: (string | undefined)[],
): Omit<PlatformExtra, "station" | "line" | "direction"> {
  const s = normalizeName(station);
  const line = lineName.normalize("NFKC");
  const hits = entries.filter(
    (e) => normalizeName(e.station) === s && line.includes(e.line.normalize("NFKC")) && directionMatches(e.direction, directions),
  );
  hits.sort((a, b) => (b.direction ? 1 : 0) - (a.direction ? 1 : 0));
  const out: Omit<PlatformExtra, "station" | "line" | "direction"> = {};
  for (const h of hits) {
    out.platform ??= h.platform || undefined;
    out.doorSide ??= h.doorSide;
    out.front ??= h.front;
  }
  return out;
}
