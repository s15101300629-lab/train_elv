// 経路の運賃（IC運賃）の目安を計算する。
// 同じ事業者の区間は乗り継いでも通しの運賃（最初の駅→最後の駅）、
// 東京メトロ⇔都営の乗継は乗継割引（1回70円引き）を適用する。
import type { Course, Leg } from "./route";

export const METRO = "odpt.Operator:TokyoMetro";
export const TOEI = "odpt.Operator:Toei";
export const METRO_TOEI_DISCOUNT = 70;

export interface FareSegment {
  operator: string;
  fromId: string;
  toId: string;
}

/** 同じ事業者が続く区間をまとめる */
export function fareSegments(legs: Leg[]): FareSegment[] {
  const segs: FareSegment[] = [];
  for (const l of legs) {
    if (l.type !== "train" || !l.operator || !l.fromId || !l.toId) continue;
    const last = segs[segs.length - 1];
    if (last && last.operator === l.operator) last.toId = l.toId;
    else segs.push({ operator: l.operator, fromId: l.fromId, toId: l.toId });
  }
  return segs;
}

export type FareLookup = (seg: FareSegment) => Promise<number | undefined>;

export async function courseFare(course: Course, lookup: FareLookup): Promise<number | undefined> {
  const segs = fareSegments(course.legs);
  if (!segs.length) return undefined;
  const fares = await Promise.all(segs.map(lookup));
  if (fares.some((f) => f === undefined)) return undefined;
  let total = (fares as number[]).reduce((a, b) => a + b, 0);
  for (let i = 1; i < segs.length; i++) {
    const pair = new Set([segs[i - 1].operator, segs[i].operator]);
    if (pair.has(METRO) && pair.has(TOEI)) total -= METRO_TOEI_DISCOUNT;
  }
  return total;
}
