// リポジトリに同梱した号車データ（src/data/car-positions.json）。
// オープンデータに号車情報がない路線を、現地確認や許可を得たデータで補うためのもの。
import raw from "../data/car-positions.json";
import { isEntry, type ManualEntry } from "./manual";

export interface BundledEntry extends ManualEntry {
  /** 出典メモ（例: "2026-12 現地で確認"） */
  source?: string;
}

export function parseBundled(list: unknown): BundledEntry[] {
  if (!Array.isArray(list)) return [];
  return list
    .map((v, i) => (v && typeof v === "object" ? { ...v, id: `bundled:${i}` } : v))
    .filter(isEntry) as BundledEntry[];
}

export const bundledEntries: BundledEntry[] = parseBundled(raw);
