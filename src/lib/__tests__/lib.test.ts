import { describe, expect, it } from "vitest";
import { buildCarGuides, formatCars } from "../carPosition";
import { externalSearchUrl, hhmm, toMinutes } from "../route";
import {
  buildConnections,
  buildFootpaths,
  findPatterns,
  prepare,
  previousDepartAt,
  relevantRailways,
  resolveStationIds,
  type Footpath,
} from "../router";
import type { OdptDataset } from "../odpt";
import type { OdptTrainTimetable } from "../odptTypes";

/** テスト用: 経路パターンを到着の早い順に */
function findCourses(ds: OdptDataset, tts: OdptTrainTimetable[], from: string[], to: string[], t: number, _n: number, fp: Map<string, Footpath[]>) {
  return findPatterns(ds, prepare(tts), from, to, t, fp);
}
import { guidesForCourse } from "../guides";
import { findExtra, findManual, parseCars, type ManualEntry, type PlatformExtra } from "../manual";
import {
  DATA_BASE,
  DataMissingError,
  directionName,
  fileSafe,
  loadDataset,
  loadMeta,
  loadTrainTimetables,
  matchRailway,
  normalizeName,
  pickCalendar,
  searchStations,
  toDataset,
  trainTypeName,
} from "../odpt";
import { parseBundled } from "../bundled";
import { demoDataset } from "../../demo/demoData";
import { dataset, facility, networkDataset, timetables } from "./fixtures";

describe("buildCarGuides", () => {
  it("路線・方面ごとにエレベーターに近い号車をまとめる", () => {
    const g = buildCarGuides(facility);
    expect(g).toHaveLength(2);
    const naka = g.find((x) => x.railDirection.endsWith("NakaMeguro"))!;
    expect(naka.carComposition).toBe(7);
    expect(naka.cars).toHaveLength(7);
    expect(naka.elevatorCars).toEqual([2]);
    expect(naka.cars[1].elevators[0].label).toBe("エレベーター（改札階～ホーム）");
    expect(naka.cars[4].escalators).toHaveLength(1);
    expect(naka.cars[4].transfers[0]).toEqual({ railway: "odpt.Railway:Toei.Mita", railDirection: undefined, minutes: 4 });
  });

  it("施設の詳細がなくてもIDからエレベーターと判定する", () => {
    const kita = buildCarGuides(facility).find((x) => x.railDirection.endsWith("KitaSenju"))!;
    expect(kita.elevatorCars).toEqual([6]);
  });

  it("路線で絞り込める", () => {
    expect(buildCarGuides(facility, "odpt.Railway:TokyoMetro.Ginza")).toEqual([]);
  });

  it("formatCars", () => {
    expect(formatCars([3, 8])).toBe("3・8号車");
    expect(formatCars([])).toBe("情報なし");
  });
});

describe("odpt helpers", () => {
  it("駅名の表記ゆれを吸収する", () => {
    expect(normalizeName("神谷町駅")).toBe("神谷町");
    expect(normalizeName("霞ケ関（東京都）")).toBe(normalizeName("霞ヶ関"));
  });
  it("駅名検索（完全一致→部分一致、英語名）", () => {
    const ds = dataset();
    expect(searchStations(ds, "神谷").map((s) => s["odpt:stationCode"])).toEqual(["H06"]);
    expect(searchStations(ds, "kamiyacho")).toHaveLength(1);
  });
  it("経路検索の路線名からODPTの路線を推定する", () => {
    expect(matchRailway(dataset(), "東京メトロ日比谷線・中目黒行")).toBe("odpt.Railway:TokyoMetro.Hibiya");
    expect(matchRailway(dataset(), "ＪＲ山手線外回り")).toBeUndefined();
  });
  it("loadDataset は同梱データを読み、外部APIにはアクセスしない", async () => {
    const urls: string[] = [];
    const f = (async (u: string) => {
      urls.push(u);
      return new Response(
        JSON.stringify({ stations: [{ "owl:sameAs": "odpt.Station:Toei.Oedo.Daimon" }], railways: [], directions: [], trainTypes: [], facilities: [] }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;
    const ds = await loadDataset(f);
    expect(ds.stations).toHaveLength(1);
    expect(urls).toEqual([`${DATA_BASE}dataset.json`]);
    expect(urls.every((u) => !u.includes("odpt.org"))).toBe(true);
  });
  it("データがない（404）ときは DataMissingError", async () => {
    const f = (async () => new Response("", { status: 404 })) as unknown as typeof fetch;
    await expect(loadMeta(f)).rejects.toBeInstanceOf(DataMissingError);
  });
});

describe("router", () => {
  const ds = networkDataset();
  const fp = buildFootpaths(ds.stations);

  it("同名駅と近い駅を乗換可能にする", () => {
    expect(fp.get("H.Ueno")?.map((f) => f.to)).toContain("G.Ueno");
    expect(fp.get("H.NakaOkachimachi")?.map((f) => f.to)).toContain("E.UenoOkachimachi");
    expect(fp.get("H.Kamiyacho")).toBeUndefined();
  });

  it("関係する路線だけを選ぶ", () => {
    const r = relevantRailways(ds, resolveStationIds(ds, "渋谷"), resolveStationIds(ds, "神谷町"), fp);
    expect(r.sort()).toEqual(["odpt.Railway:TokyoMetro.Ginza", "odpt.Railway:TokyoMetro.Hibiya"]);
    expect(relevantRailways(ds, resolveStationIds(ds, "六本木"), resolveStationIds(ds, "渋谷"), fp)).toContain("odpt.Railway:Toei.Oedo");
  });

  it("日付をまたぐ時刻を +24時間 にする", () => {
    const { conns } = buildConnections(timetables.filter((t) => t["owl:sameAs"] === "Hlate"));
    expect(conns[0]).toMatchObject({ dep: toMinutes("23:58"), arr: 24 * 60 + 20 });
  });

  it("直通の経路（同じ通り方は1件にまとめる）", () => {
    const cs = findCourses(ds, timetables, resolveStationIds(ds, "仲御徒町"), resolveStationIds(ds, "神谷町"), toMinutes("11:03"), 2, fp);
    expect(cs.map((c) => [hhmm(c.departure), hhmm(c.arrival)])).toEqual([["11:12", "11:32"]]);
    expect(cs[0].legs[0]).toMatchObject({ lineName: "日比谷線", destination: "神谷町", trainType: "各停", from: "仲御徒町", to: "神谷町" });
    expect(cs[0].transferCount).toBe(0);
  });

  it("乗換を含む経路と、降車駅のエレベーター号車", () => {
    const [c] = findCourses(ds, timetables, resolveStationIds(ds, "上野"), resolveStationIds(ds, "神谷町"), toMinutes("11:00"), 1, fp);
    expect(hhmm(c.arrival)).toBe("11:22");
    const [lg] = guidesForCourse(c, ds, []);
    expect(lg.directionMatched).toBe(true);
    expect(lg.guides[0]).toMatchObject({ directionName: "中目黒方面", elevatorCars: [2] });
  });

  it("乗換が必要な経路を組み立てる", () => {
    const [c] = findCourses(ds, timetables, resolveStationIds(ds, "仲御徒町"), resolveStationIds(ds, "渋谷"), toMinutes("10:58"), 1, fp);
    expect(c.legs.map((l) => [l.type, l.from, l.to, hhmm(l.departure), hhmm(l.arrival)])).toEqual([
      ["train", "仲御徒町", "上野", "11:00", "11:02"],
      ["walk", "上野", "上野", "11:02", "11:06"],
      ["train", "上野", "渋谷", "11:08", "11:38"],
    ]);
    expect(c.transferCount).toBe(1);
  });

  it("1本前の出発時刻をさかのぼって探す", () => {
    const ctx = prepare(timetables);
    const from = resolveStationIds(ds, "仲御徒町");
    const to = resolveStationIds(ds, "神谷町");
    expect(previousDepartAt(ds, ctx, from, to, toMinutes("11:22"), fp)).toBe(toMinutes("11:12"));
    expect(previousDepartAt(ds, ctx, from, to, toMinutes("11:02"), fp)).toBeUndefined();
  });

  it("逆方向の列車しかない区間は見つからない", () => {
    expect(findCourses(ds, timetables, resolveStationIds(ds, "神谷町"), resolveStationIds(ds, "渋谷"), toMinutes("11:00"), 1, fp)).toEqual([]);
  });

  it("経路が見つからない時刻では空", () => {
    expect(findCourses(ds, timetables, resolveStationIds(ds, "上野"), resolveStationIds(ds, "渋谷"), toMinutes("12:00"), 3, fp)).toEqual([]);
  });

  it("Yahoo!乗換案内のURLを組み立てる", () => {
    const u = new URL(externalSearchUrl({ from: "仲御徒町", to: "新宿", date: "20261209", time: "1105" }));
    expect(u.searchParams.get("to")).toBe("新宿");
    expect(u.searchParams.get("hh")).toBe("11");
    expect(u.searchParams.get("m1")).toBe("0");
    expect(u.searchParams.get("m2")).toBe("5");
  });
});

describe("guidesForCourse", () => {
  const course = {
    legs: [{ type: "train" as const, lineName: "日比谷線", from: "仲御徒町", to: "神谷町", departure: 0, arrival: 20 }],
    departure: 0,
    arrival: 20,
    minutes: 20,
    transferCount: 0,
  };
  it("方面が分からなければ全方面を出す", () => {
    const [lg] = guidesForCourse(course, dataset(), []);
    expect(lg.directionMatched).toBe(false);
    expect(lg.guides).toHaveLength(2);
  });
  it("ODPTにない駅は手入力データを使う", () => {
    const manual: ManualEntry[] = [
      { id: "1", station: "神谷町", line: "日比谷線", direction: "", carComposition: 7, elevatorCars: [4] },
    ];
    const [lg] = guidesForCourse(course, undefined, manual);
    expect(lg.guides[0]).toMatchObject({ source: "手入力", elevatorCars: [4] });
  });
});

describe("manual", () => {
  it("号車の入力をパースする", () => {
    expect(parseCars("８・3, 3号車 12", 10)).toEqual([3, 8]);
  });
  it("駅名と路線名で探す", () => {
    const m: ManualEntry[] = [{ id: "a", station: "新宿", line: "山手線", direction: "", carComposition: 11, elevatorCars: [5] }];
    expect(findManual(m, "新宿駅", "ＪＲ山手線内回り")).toHaveLength(1);
    expect(findManual(m, "新宿", "中央線快速")).toHaveLength(0);
  });
});

describe("demo", () => {
  it("デモデータで複数パターン（直通と乗換あり）と運賃・バッジ・号車が出る", async () => {
    const { demoDataset, demoTimetables, demoFare } = await import("../../demo/demoData");
    const { courseFare } = await import("../fare");
    const { sortCourses, badgesFor } = await import("../sort");
    const ds = demoDataset();
    const fp = buildFootpaths(ds.stations);
    const from = resolveStationIds(ds, "さくら");
    const to = resolveStationIds(ds, "きた");
    const rails = relevantRailways(ds, from, to, fp);
    expect(rails.sort()).toEqual(["demo.Railway:A", "demo.Railway:B", "demo.Railway:C"]);
    const cs = findCourses(ds, rails.flatMap(demoTimetables), from, to, toMinutes("08:00"), 0, fp);
    expect(cs.length).toBeGreaterThanOrEqual(2);
    const withFare = await Promise.all(cs.map(async (c) => ({ ...c, fare: await courseFare(c, async (seg) => demoFare(seg.fromId, seg.toId)) })));
    // 8:00発: C線直通 8:00→8:18（途中2駅）、A線→B線 8:03→8:18
    const easy = sortCourses(withFare, "transfer")[0];
    expect(easy.legs[0].lineName).toBe("デモC線");
    expect(easy.legs[0].stops?.map((x) => [x.name, hhmm(x.time)])).toEqual([["もり", "08:06"], ["いずみ", "08:12"]]);
    const fast = sortCourses(withFare, "time")[0];
    const transfer = withFare.find((c) => c.transferCount === 1)!;
    expect(transfer.legs.map((l) => l.type)).toEqual(["train", "walk", "train"]);
    expect(withFare.every((c) => typeof c.fare === "number")).toBe(true);
    const b = badgesFor(withFare);
    expect(b.get(fast)).toContain("time");
    expect(b.get(easy)).toContain("transfer");
    const cheapest = sortCourses(withFare, "fare")[0];
    expect(b.get(cheapest)).toContain("fare");
    const guides = guidesForCourse(transfer, ds, []);
    expect(guides.map((g) => g.guides[0]?.elevatorCars)).toEqual([[5], [6]]);
    // 番線・ドア・進行方向（デモの補足情報）
    const { demoExtras } = await import("../../demo/demoData");
    const lg = guidesForCourse(easy, ds, [], demoExtras());
    expect(lg[0].departurePlatform).toBeTruthy();
    expect(lg[0].arrivalPlatform).toBe("1");
    expect(["left", "right"]).toContain(lg[0].doorSide);
    expect(lg[0].guides[0].front).toBe("first");
    // 階段・エスカレーターも号車ごとに出る
    const cars = lg[0].guides[0].cars!;
    expect(cars.some((c) => c.stairs.length)).toBe(true);
    expect(cars.some((c) => c.escalators.length)).toBe(true);
  });

  it("時刻表に番線があればそれを使う", () => {
    const ds = demoDataset();
    const course = {
      departure: 0, arrival: 10, minutes: 10, transferCount: 0,
      legs: [{ type: "train" as const, lineName: "デモA線", from: "にし", to: "ひがし", departure: 0, arrival: 10, departurePlatform: "9", arrivalPlatform: "8" }],
    };
    const lg = guidesForCourse(course as any, ds, [], [{ station: "ひがし", line: "デモA線", direction: "", platform: "1" }]);
    expect(lg[0]).toMatchObject({ departurePlatform: "9", arrivalPlatform: "8" });
  });
});

describe("findExtra", () => {
  const extras: PlatformExtra[] = [
    { station: "上野", line: "日比谷線", direction: "", platform: "1", front: "first" },
    { station: "上野", line: "日比谷線", direction: "中目黒方面", platform: "2", doorSide: "left" },
  ];
  it("方面が合うものを優先し、無い項目は共通の値で補う", () => {
    expect(findExtra(extras, "上野", "東京メトロ日比谷線", ["中目黒"])).toEqual({ platform: "2", doorSide: "left", front: "first" });
    expect(findExtra(extras, "上野", "日比谷線", ["北千住"])).toEqual({ platform: "1", front: "first" });
    expect(findExtra(extras, "神谷町", "日比谷線", [])).toEqual({});
  });
});

describe("recent", () => {
  it("重複を除いて新しい順に最大5件", async () => {
    const { addRecent } = await import("../recent");
    let list = [] as { from: string; to: string }[];
    for (const n of ["a", "b", "c", "d", "e", "f"]) list = addRecent(list, { from: n, to: "z" });
    list = addRecent(list, { from: "d", to: "z" });
    expect(list.map((r) => r.from)).toEqual(["d", "f", "e", "c", "b"]);
  });
});

describe("network errors", () => {
  it("通信できないときに分かりやすいメッセージ", async () => {
    const f = (async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;
    await expect(loadTrainTimetables("odpt.Railway:Toei.Oedo", "odpt.Calendar:Weekday", f)).rejects.toThrow("読み込めませんでした");
  });
});

describe("calendar", async () => {
  const { calendarFor, japaneseHolidays } = await import("../calendar");
  it("祝日・振替休日・国民の休日", () => {
    const h = japaneseHolidays(2026);
    // 2026年: 成人の日 1/12、春分 3/20、5/6 振替休日、敬老の日 9/21、国民の休日 9/22、秋分 9/23
    for (const d of ["2026-01-12", "2026-03-20", "2026-05-06", "2026-09-21", "2026-09-22", "2026-09-23", "2026-11-23"]) expect(h.has(d)).toBe(true);
    expect(h.has("2026-05-07")).toBe(false);
  });
  it("ダイヤを自動判定する", () => {
    expect(calendarFor("2026-12-09").calendar).toBe("odpt.Calendar:Weekday"); // 水曜
    expect(calendarFor("2026-12-12").calendar).toBe("odpt.Calendar:Saturday"); // 土曜
    expect(calendarFor("2026-12-13").calendar).toBe("odpt.Calendar:Holiday"); // 日曜
    expect(calendarFor("2026-11-23").label).toContain("祝日"); // 勤労感謝の日（月）
    expect(calendarFor("2026-12-30").label).toContain("年末年始");
    expect(calendarFor("2026-12-14", "01:30").calendar).toBe("odpt.Calendar:Holiday"); // 月曜1時台は日曜の運行日
  });
});

describe("fare", async () => {
  const { courseFare, fareSegments, METRO, TOEI } = await import("../fare");
  const leg = (operator: string, fromId: string, toId: string) => ({ type: "train" as const, lineName: "", operator, fromId, toId, from: "", to: "", departure: 0, arrival: 0 });
  it("同じ事業者は通し運賃、メトロ⇔都営は乗継割引", async () => {
    const legs = [leg(METRO, "m1", "m2"), { type: "walk" as const, lineName: "", from: "", to: "", departure: 0, arrival: 0 }, leg(METRO, "m2", "m3"), leg(TOEI, "t1", "t2")];
    expect(fareSegments(legs)).toEqual([
      { operator: METRO, fromId: "m1", toId: "m3" },
      { operator: TOEI, fromId: "t1", toId: "t2" },
    ]);
    const table: Record<string, number> = { "m1>m3": 209, "t1>t2": 220 };
    const fare = await courseFare({ legs, departure: 0, arrival: 0, minutes: 0, transferCount: 2 }, async (s) => table[`${s.fromId}>${s.toId}`]);
    expect(fare).toBe(209 + 220 - 70);
  });
  it("1区間でも運賃が分からなければ undefined", async () => {
    const legs = [leg(METRO, "a", "b")];
    expect(await courseFare({ legs, departure: 0, arrival: 0, minutes: 0, transferCount: 0 }, async () => undefined)).toBeUndefined();
  });
});

describe("同梱データ", () => {
  it("ファイル名の規則は取得スクリプトと同じ", () => {
    expect(fileSafe("odpt.Railway:Toei.Oedo")).toBe("Toei.Oedo");
    expect(fileSafe("odpt.Calendar:SaturdayHoliday")).toBe("SaturdayHoliday");
    expect(fileSafe("odpt.Station:Toei.Asakusa.Sengakuji")).toBe("Toei.Asakusa.Sengakuji");
  });
  it("土休日ダイヤの区分名が事業者で違っても選べる", () => {
    // 都営地下鉄は土休日共通、都電荒川線は土曜・休日が別
    const subway = ["odpt.Calendar:SaturdayHoliday", "odpt.Calendar:Weekday"];
    const tram = ["odpt.Calendar:Weekday", "odpt.Calendar:Holiday", "odpt.Calendar:Saturday"];
    expect(pickCalendar(subway, "odpt.Calendar:Saturday")).toBe("odpt.Calendar:SaturdayHoliday");
    expect(pickCalendar(subway, "odpt.Calendar:Holiday")).toBe("odpt.Calendar:SaturdayHoliday");
    expect(pickCalendar(tram, "odpt.Calendar:Saturday")).toBe("odpt.Calendar:Saturday");
    expect(pickCalendar(tram, "odpt.Calendar:Holiday")).toBe("odpt.Calendar:Holiday");
    expect(pickCalendar(["odpt.Calendar:Weekday"], "odpt.Calendar:Holiday")).toBeUndefined();
    expect(pickCalendar(undefined, "odpt.Calendar:Weekday")).toBeUndefined();
  });
  it("方面・種別の名前データがなくても駅名や日本語に読み替える", () => {
    const ds = toDataset({
      stations: [{ "owl:sameAs": "odpt.Station:Toei.Asakusa.NishiMagome", "odpt:stationTitle": { ja: "西馬込" } }],
      railways: [],
      directions: [],
      trainTypes: [],
      facilities: [],
    });
    expect(directionName(ds, "odpt.RailDirection:Toei.NishiMagome")).toBe("西馬込");
    expect(directionName(ds, "odpt.RailDirection:InnerLoop")).toBe("内回り");
    expect(trainTypeName(ds, "odpt.TrainType:Toei.AirportRapidLimitedExpress")).toBe("エアポート快特");
  });
  it("同梱の号車データは手入力と同じ形式で読み込む", () => {
    const list = parseBundled([
      { station: "大門", line: "大江戸線", direction: "", carComposition: 8, elevatorCars: [3], source: "現地確認" },
      { station: "壊れた行" },
    ]);
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe("bundled:0");
    expect(findManual(list, "大門", "都営大江戸線")[0].elevatorCars).toEqual([3]);
  });
});
