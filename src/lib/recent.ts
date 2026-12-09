// 最近の乗換検索（出発・到着の組み合わせ）を端末に保存する
export interface RecentRoute {
  from: string;
  to: string;
}

const KEY = "train-elv:recent";
const MAX = 5;

export function loadRecent(storage: Pick<Storage, "getItem"> = localStorage): RecentRoute[] {
  try {
    const v = JSON.parse(storage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((r) => typeof r?.from === "string" && typeof r?.to === "string").slice(0, MAX) : [];
  } catch {
    return [];
  }
}

export function addRecent(list: RecentRoute[], r: RecentRoute): RecentRoute[] {
  return [r, ...list.filter((x) => x.from !== r.from || x.to !== r.to)].slice(0, MAX);
}

export function saveRecent(list: RecentRoute[], storage: Pick<Storage, "setItem"> = localStorage) {
  storage.setItem(KEY, JSON.stringify(list));
}
