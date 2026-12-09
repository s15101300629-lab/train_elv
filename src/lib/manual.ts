// ODPT に号車データがない路線（JR・私鉄など）を、自分で調べて登録するための手入力データ。
// 端末の localStorage に保存し、JSON で書き出し/読み込みできる。
import { normalizeName } from "./odpt";

export interface ManualEntry {
  id: string;
  station: string; // 駅名 例: "神谷町"
  line: string; // 路線名 例: "日比谷線"
  direction: string; // 方面 例: "中目黒方面"（空なら両方向共通）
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
