import { describe, expect, it } from "vitest";
import { buildCarGuides, formatCars } from "../carPosition";
import { externalSearchUrl, hhmm, parseCourse, searchCourses, toArray } from "../ekispert";
import { guidesForCourse } from "../guides";
import { findManual, parseCars, type ManualEntry } from "../manual";
import { loadDataset, matchRailway, normalizeName, searchStations } from "../odpt";
import { dataset, facility } from "./fixtures";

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
  it("loadDataset はトークン付きでAPIを呼ぶ", async () => {
    const urls: string[] = [];
    const f = (async (u: string) => {
      urls.push(u);
      return new Response("[]", { status: 200 });
    }) as unknown as typeof fetch;
    const ds = await loadDataset({ consumerKey: "TEST", operators: ["odpt.Operator:TokyoMetro"] }, f);
    expect(ds.stations).toEqual([]);
    expect(urls).toHaveLength(4);
    expect(urls.every((u) => u.includes("acl%3AconsumerKey=TEST"))).toBe(true);
    expect(urls.some((u) => u.includes("odpt:StationFacility"))).toBe(true);
  });
  it("loadDataset は401でわかりやすいエラーを返す", async () => {
    const f = (async () => new Response("", { status: 401 })) as unknown as typeof fetch;
    await expect(loadDataset({ consumerKey: "BAD", operators: ["x"] }, f)).rejects.toThrow("アクセストークン");
  });
});

const ekispertCourse = {
  Price: [{ kind: "FareSummary", Oneway: "209" }],
  Route: {
    timeOnBoard: "18",
    timeWalk: "0",
    timeOther: "4",
    transferCount: "0",
    // 1区間だとオブジェクトで返る
    Line: {
      Name: "東京メトロ日比谷線・中目黒行",
      Destination: "中目黒",
      Type: "train",
      Color: "181181172",
      DepartureState: { no: "2", Datetime: { text: "2026-12-09T11:03:00+09:00" } },
      ArrivalState: { no: "1", Datetime: { text: "2026-12-09T11:25:00+09:00" } },
    },
    Point: [{ Station: { Name: "仲御徒町" } }, { Station: { Name: "神谷町" } }],
  },
};

describe("ekispert", () => {
  it("toArray", () => {
    expect(toArray(undefined)).toEqual([]);
    expect(toArray(1)).toEqual([1]);
    expect(toArray([1, 2])).toEqual([1, 2]);
  });
  it("経路をパースする", () => {
    const c = parseCourse(ekispertCourse);
    expect(c.legs).toHaveLength(1);
    expect(c.legs[0]).toMatchObject({ from: "仲御徒町", to: "神谷町", destination: "中目黒", departureTrack: "2" });
    expect(hhmm(c.departure)).toBe("11:03");
    expect(hhmm(c.arrival)).toBe("11:25");
    expect(c.minutes).toBe(22);
    expect(c.fare).toBe(209);
    expect(c.transferCount).toBe(0);
    expect(c.legs[0].color).toBe("rgb(181, 181, 172)");
  });
  it("searchCourses がAPIを呼んで結果を返す", async () => {
    let called = "";
    const f = (async (u: string) => {
      called = u;
      return new Response(JSON.stringify({ ResultSet: { Course: ekispertCourse } }), { status: 200 });
    }) as unknown as typeof fetch;
    const r = await searchCourses("K", { from: "仲御徒町", to: "神谷町", date: "20261209", time: "1100", searchType: "departure" }, f);
    expect(r).toHaveLength(1);
    expect(decodeURIComponent(called)).toContain("viaList=仲御徒町:神谷町");
    expect(called).toContain("search/course/extreme");
  });
  it("Yahoo!乗換案内のURLを組み立てる", () => {
    const u = new URL(externalSearchUrl({ from: "仲御徒町", to: "神谷町", date: "20261209", time: "1105", searchType: "departure" }));
    expect(u.searchParams.get("from")).toBe("仲御徒町");
    expect(u.searchParams.get("hh")).toBe("11");
    expect(u.searchParams.get("m1")).toBe("0");
    expect(u.searchParams.get("m2")).toBe("5");
  });
});

describe("guidesForCourse", () => {
  it("降車駅・行き先の方面でエレベーター号車を出す", () => {
    const [lg] = guidesForCourse(parseCourse(ekispertCourse), dataset(), []);
    expect(lg.directionMatched).toBe(true);
    expect(lg.guides).toHaveLength(1);
    expect(lg.guides[0]).toMatchObject({ railwayName: "日比谷線", directionName: "中目黒方面", elevatorCars: [2] });
  });
  it("ODPTにない駅は手入力データを使う", () => {
    const manual: ManualEntry[] = [
      { id: "1", station: "神谷町", line: "日比谷線", direction: "", carComposition: 7, elevatorCars: [4] },
    ];
    const [lg] = guidesForCourse(parseCourse(ekispertCourse), undefined, manual);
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
