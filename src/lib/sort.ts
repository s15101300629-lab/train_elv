// 検索結果の並べ替え（早い・乗換が少ない・安い）とバッジ
import type { Course } from "./route";

export type SortKey = "time" | "transfer" | "fare";

const byTime = (a: Course, b: Course) => a.arrival - b.arrival || b.departure - a.departure;
const fareOf = (c: Course) => c.fare ?? Infinity;

export function sortCourses(courses: Course[], key: SortKey): Course[] {
  const list = [...courses];
  if (key === "time") list.sort((a, b) => byTime(a, b) || a.transferCount - b.transferCount);
  if (key === "transfer") list.sort((a, b) => a.transferCount - b.transferCount || byTime(a, b));
  if (key === "fare") list.sort((a, b) => fareOf(a) - fareOf(b) || byTime(a, b));
  return list;
}

/** 各経路がどの条件で一番か（同率はすべてに付ける） */
export function badgesFor(courses: Course[]): Map<Course, SortKey[]> {
  const m = new Map<Course, SortKey[]>(courses.map((c) => [c, []]));
  if (!courses.length) return m;
  const minArr = Math.min(...courses.map((c) => c.arrival));
  const minTr = Math.min(...courses.map((c) => c.transferCount));
  const minFare = Math.min(...courses.map(fareOf));
  for (const c of courses) {
    if (c.arrival === minArr) m.get(c)!.push("time");
    if (c.transferCount === minTr) m.get(c)!.push("transfer");
    if (Number.isFinite(minFare) && fareOf(c) === minFare) m.get(c)!.push("fare");
  }
  return m;
}
