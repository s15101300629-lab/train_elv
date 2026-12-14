import { useEffect, useMemo, useRef, useState } from "react";
import { calendarFor } from "../lib/calendar";
import { courseFare, METRO } from "../lib/fare";
import { guidesForCourse } from "../lib/guides";
import type { ManualEntry } from "../lib/manual";
import { stationName } from "../lib/odpt";
import { addRecent, loadRecent, saveRecent, type RecentRoute } from "../lib/recent";
import { externalSearchUrl, hhmm, type Course, type RouteQuery } from "../lib/route";
import {
  buildFootpaths,
  findPatterns,
  prepare,
  previousDepartAt,
  relevantRailways,
  resolveStationIds,
  type SearchContext,
} from "../lib/router";
import { badgesFor, sortCourses, type SortKey } from "../lib/sort";
import type { OdptState } from "../lib/useOdpt";
import { BoardingMini, BoardingSheet } from "./Boarding";

function nowParts() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return { date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, time: `${p(d.getHours())}:${p(d.getMinutes())}` };
}

const WEEK = ["日", "月", "火", "水", "木", "金", "土"];
function dateLabel(date: string) {
  const d = new Date(`${date}T12:00:00`);
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日(${WEEK[d.getDay()]})`;
}

const TABS: { key: SortKey; icon: string; label: string }[] = [
  { key: "time", icon: "早", label: "時間順" },
  { key: "transfer", icon: "楽", label: "回数順" },
  { key: "fare", icon: "安", label: "料金順" },
];

interface Searched {
  query: RouteQuery;
  ctx: SearchContext;
  fromIds: string[];
  toIds: string[];
  departAt: number;
  calendarLabel: string;
}

export function RouteTab({ odpt, manual }: { odpt: OdptState; manual: ManualEntry[] }) {
  const init = nowParts();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [date, setDate] = useState(init.date);
  const [time, setTime] = useState(init.time);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [courses, setCourses] = useState<Course[]>();
  const [sort, setSort] = useState<SortKey>("time");
  const [open, setOpen] = useState<number>();
  const [searched, setSearched] = useState<Searched>();
  const [recent, setRecent] = useState<RecentRoute[]>(() => loadRecent());
  const searchId = useRef(0);
  const resultsRef = useRef<HTMLDivElement>(null);
  const searchedKey = searched ? `${searched.query.from}>${searched.query.to}@${searched.query.date}${searched.query.time}` : "";
  // 新しく検索したら結果の先頭までスクロール（1本前・後では動かさない）
  useEffect(() => {
    if (searchedKey) resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [searchedKey]);

  const ds = odpt.ds;
  const hasMetro = !!odpt.meta?.operators.some((o) => o.id === METRO);
  const footpaths = useMemo(() => (ds ? buildFootpaths(ds.stations) : undefined), [ds]);
  const stationNames = useMemo(() => (ds ? [...new Set(ds.stations.map(stationName))].sort((a, b) => a.localeCompare(b, "ja")) : []), [ds]);
  const cal = calendarFor(date, time);

  const query = (): RouteQuery => ({
    from: from.trim(),
    to: to.trim(),
    date: date.replaceAll("-", ""),
    time: time.replace(":", ""),
  });

  /** 経路を探して運賃をつける */
  async function run(s: Searched, departAt: number) {
    if (!ds || !footpaths) return;
    const id = ++searchId.current;
    const found = findPatterns(ds, s.ctx, s.fromIds, s.toIds, departAt, footpaths);
    setSearched({ ...s, departAt });
    setCourses(found);
    setOpen(undefined);
    if (!found.length) setError("この時刻以降の経路が見つかりませんでした（終電後の可能性があります）。");
    const withFare = await Promise.all(found.map(async (c) => ({ ...c, fare: await courseFare(c, odpt.fareLookup) })));
    if (id === searchId.current) setCourses(withFare);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = query();
    if (!q.from || !q.to) return;
    if (!ds || !footpaths) {
      window.open(externalSearchUrl(q), "_blank", "noopener");
      return;
    }
    setError(undefined);
    setCourses(undefined);
    const fromIds = resolveStationIds(ds, q.from);
    const toIds = resolveStationIds(ds, q.to);
    if (!fromIds.length || !toIds.length) {
      setError(`「${!fromIds.length ? q.from : q.to}」は${odpt.demo ? "デモの" : "都営の"}駅として見つかりませんでした。`);
      return;
    }
    const railways = relevantRailways(ds, fromIds, toIds, footpaths);
    if (!railways.length) {
      setError("乗換2回以内でつながる経路が見つかりませんでした。");
      return;
    }
    setBusy(true);
    try {
      const timetables = (await Promise.all(railways.map((r) => odpt.loadTimetables(r, cal.calendar)))).flat();
      const [h, m] = time.split(":").map(Number);
      const departAt = h < 3 ? (h + 24) * 60 + m : h * 60 + m; // 0～2時台は前日の深夜
      await run({ query: q, ctx: prepare(timetables), fromIds, toIds, departAt, calendarLabel: cal.label }, departAt);
      if (!odpt.demo) {
        const next = addRecent(recent, { from: q.from, to: q.to });
        setRecent(next);
        saveRecent(next);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const firstDeparture = courses?.length ? Math.min(...courses.map((c) => c.departure)) : undefined;

  function later() {
    if (!searched || firstDeparture === undefined) return;
    setError(undefined);
    run(searched, firstDeparture + 1);
  }

  function earlier() {
    if (!searched || firstDeparture === undefined || !ds || !footpaths) return;
    setError(undefined);
    const t = previousDepartAt(ds, searched.ctx, searched.fromIds, searched.toIds, firstDeparture, footpaths);
    if (t === undefined) setError("これより前の経路は見つかりませんでした。");
    else run(searched, t);
  }

  const sorted = courses ? sortCourses(courses, sort) : undefined;
  const badges = courses ? badgesFor(courses) : undefined;

  return (
    <section>
      <form className="card form" onSubmit={onSubmit}>
        <datalist id="stations">
          {stationNames.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <label>
          <span>
            <span className="dot green" /> 出発
          </span>
          <input value={from} onChange={(e) => setFrom(e.target.value)} list="stations" placeholder={odpt.demo ? "出発駅（例：さくら）" : "出発駅（例：新宿西口）"} required />
        </label>
        <button
          type="button"
          className="swap"
          aria-label="出発と到着を入れ替え"
          onClick={() => {
            setFrom(to);
            setTo(from);
          }}
        >
          ⇅
        </button>
        <label>
          <span>
            <span className="dot red" /> 到着
          </span>
          <input value={to} onChange={(e) => setTo(e.target.value)} list="stations" placeholder={odpt.demo ? "到着駅（例：きた）" : "到着駅（例：大門）"} required />
        </label>
        <div className="row">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="日付" />
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="出発時刻" />
        </div>
        <p className="hint">ダイヤ：{cal.label}（日付から自動判定）</p>
        <button className="primary" disabled={busy}>
          {busy ? "検索中…" : "検索"}
        </button>
        {odpt.demo && <p className="hint">デモの駅：にし・さくら・なかまち・ひがし・みなみ・きた・もり・いずみ（すべて架空）</p>}
        {!ds && !odpt.loading && <p className="hint">駅・時刻表のデータを読み込めないため、Yahoo!乗換案内を新しいタブで開きます。</p>}
        {ds && !odpt.demo && <p className="hint">{coverageText(hasMetro)}の駅で検索できます。</p>}
        {!odpt.demo && recent.length > 0 && (
          <div className="chips" aria-label="最近の検索">
            {recent.map((r) => (
              <button
                type="button"
                key={`${r.from}>${r.to}`}
                className="chip"
                onClick={() => {
                  setFrom(r.from);
                  setTo(r.to);
                }}
              >
                {r.from} → {r.to}
              </button>
            ))}
          </div>
        )}
      </form>

      {error && (
        <div className="card error">
          <p>{error}</p>
          {!odpt.demo && from && to && (
            <a href={externalSearchUrl({ ...query() })} target="_blank" rel="noreferrer">
              Yahoo!乗換案内で検索する ↗
            </a>
          )}
        </div>
      )}

      {searched && sorted && (
        <div className="results" ref={resultsRef}>
          <div className="results-head">
            <p className="od">
              <span className="pill">発</span> {searched.query.from} <span className="arrow">→</span> <span className="pill">着</span> {searched.query.to}
            </p>
            <div className="shift">
              <button className="shift-btn" onClick={earlier} disabled={busy}>
                ◀ 1本前
              </button>
              <div className="shift-time">
                <div className="muted">{dateLabel(date)}</div>
                <div className="big">{hhmm(searched.departAt)} 出発</div>
                <div className="muted small">{searched.calendarLabel}</div>
              </div>
              <button className="shift-btn" onClick={later} disabled={busy}>
                1本後 ▶
              </button>
            </div>
          </div>

          <div className="sort-tabs" role="tablist">
            {TABS.map((t) => (
              <button key={t.key} role="tab" aria-selected={sort === t.key} className={sort === t.key ? "active" : ""} onClick={() => setSort(t.key)}>
                <span className={`badge ${t.key}`}>{t.icon}</span>
                {t.label}
              </button>
            ))}
          </div>

          {sorted.map((c, i) => (
            <CourseItem
              key={`${c.departure}-${i}-${c.arrival}`}
              index={i + 1}
              course={c}
              badges={badges?.get(c) ?? []}
              open={open === i}
              onToggle={() => setOpen(open === i ? undefined : i)}
              odpt={odpt}
              manual={manual}
            />
          ))}

          {!odpt.demo && (
            <a className="card external" href={externalSearchUrl(searched.query)} target="_blank" rel="noreferrer">
              {hasMetro ? "JR・私鉄" : "東京メトロ・JR・私鉄"}も含めて検索（Yahoo!乗換案内）↗
            </a>
          )}
        </div>
      )}
    </section>
  );
}

function CourseItem({
  index,
  course,
  badges,
  open,
  onToggle,
  odpt,
  manual,
}: {
  index: number;
  course: Course;
  badges: SortKey[];
  open: boolean;
  onToggle: () => void;
  odpt: OdptState;
  manual: ManualEntry[];
}) {
  const rides = course.legs.filter((l) => l.type === "train");
  return (
    <article className={`card course ${open ? "open" : ""}`}>
      <button className="course-summary" onClick={onToggle} aria-expanded={open}>
        <span className="course-no">{index}</span>
        <span className="course-main">
          <span className="course-time">
            {hhmm(course.departure)} → <strong>{hhmm(course.arrival)}</strong> <span className="muted">（{course.minutes}分）</span>
          </span>
          <span className="course-meta">
            <span>{course.fare !== undefined ? `${course.fare.toLocaleString()}円` : "運賃 ―"}</span>
            <span>乗換{course.transferCount}回</span>
          </span>
          <span className="line-chips">
            {rides.map((l, i) => (
              <span key={i} className="line-chip" style={{ borderColor: l.color ?? "#94a3b8" }}>
                {l.lineName}
              </span>
            ))}
          </span>
        </span>
        <span className="badges">
          {TABS.filter((t) => badges.includes(t.key)).map((t) => (
            <span key={t.key} className={`badge ${t.key}`}>
              {t.icon}
            </span>
          ))}
        </span>
      </button>
      {open && <CourseDetail course={course} odpt={odpt} manual={manual} />}
    </article>
  );
}

/** 乗換案内のような縦の路線図で、全駅の時刻と駅名を並べる */
function CourseDetail({ course, odpt, manual }: { course: Course; odpt: OdptState; manual: ManualEntry[] }) {
  const legGuides = guidesForCourse(course, odpt.ds, manual, odpt.extras);
  const rides = course.legs.filter((l) => l.type === "train");
  const [openStops, setOpenStops] = useState<Set<number>>(new Set());
  const [sheetLeg, setSheetLeg] = useState<number | null>(null);
  const sheet = sheetLeg !== null ? legGuides.find((g) => g.leg === course.legs[sheetLeg]) : undefined;
  const toggle = (i: number) =>
    setOpenStops((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  return (
    <div className="timeline">
      <div className="tl-summary">
        <span className="tag-ic">IC</span>
        <span>{course.fare !== undefined ? `${course.fare.toLocaleString()}円` : "運賃 ―"}</span>
        <span>乗換{course.transferCount}回</span>
        <span>{course.minutes}分</span>
      </div>
      {course.legs.map((leg, i) => {
        if (leg.type === "walk") {
          return (
            <div key={i} className="tl-walk">
              <span className="tl-time" />
              <span className="tl-rail walk" />
              <span className="tl-body muted">🚶 {leg.lineName}</span>
            </div>
          );
        }
        const color = leg.color ?? "#94a3b8";
        const lg = legGuides.find((g) => g.leg === leg);
        const isFirst = rides[0] === leg;
        const isLast = rides[rides.length - 1] === leg;
        const count = (leg.stops?.length ?? 0) + 1;
        const hasStops = (leg.stops?.length ?? 0) > 0;
        const stopsOpen = openStops.has(i);
        return (
          <div key={i} className="tl-leg" style={{ "--line": color } as React.CSSProperties}>
            <div className="tl-station head">
              <span className="tl-time strong">{hhmm(leg.departure)}</span>
              <span className="tl-rail">
                <span className="tl-mark">{isFirst ? "発" : "乗"}</span>
              </span>
              <span className="tl-body tl-name strong">{leg.from}</span>
            </div>
            {lg?.departurePlatform && (
              <div className="tl-plat">
                <span className="tl-time" />
                <span className="tl-rail" />
                <span className="tl-body">
                  発 <b>{lg.departurePlatform}</b> 番線
                </span>
              </div>
            )}
            <div className="tl-line">
              <span className="tl-time">
                {hasStops ? (
                  <button
                    type="button"
                    className={`tl-count ${stopsOpen ? "open" : ""}`}
                    onClick={() => toggle(i)}
                    aria-expanded={stopsOpen}
                    aria-label={`途中駅を${stopsOpen ? "閉じる" : "開く"}`}
                  >
                    <span className="tl-caret">{stopsOpen ? "▲" : "▼"}</span>
                    {count}駅
                  </button>
                ) : (
                  <span className="tl-count">{count}駅</span>
                )}
              </span>
              <span className="tl-rail" />
              <span className="tl-body">
                <span className="tl-linename">
                  <span className="line-badge" style={{ background: color }} /> {leg.lineName}
                </span>
                <span className="muted">
                  {leg.trainType ? `${leg.trainType} ` : ""}
                  {leg.destination ? `${leg.destination}行` : ""}
                </span>
                {lg && lg.guides.length > 0 && (
                  <span className="mini-list">
                    {lg.guides.map((g) => (
                      <BoardingMini key={g.key} guide={g} onOpen={() => setSheetLeg(i)} />
                    ))}
                  </span>
                )}
                {lg && lg.guides.length === 0 && <span className="hint">{leg.to}駅の号車データは未登録（「手入力」タブで追加できます）</span>}
              </span>
            </div>
            {stopsOpen && leg.stops?.map((st, j) => (
              <div key={j} className="tl-station">
                <span className="tl-time">{hhmm(st.time)}</span>
                <span className="tl-rail">
                  <span className="tl-dot" />
                </span>
                <span className="tl-body tl-name">{st.name}</span>
              </div>
            ))}
            <div className="tl-station head">
              <span className="tl-time strong">{hhmm(leg.arrival)}</span>
              <span className="tl-rail end">
                <span className="tl-mark">{isLast ? "着" : "降"}</span>
              </span>
              <span className="tl-body tl-name strong">{leg.to}</span>
            </div>
            {lg && (lg.arrivalPlatform || lg.doorSide) && (
              <div className="tl-plat">
                <span className="tl-time" />
                <span className="tl-rail none" />
                <span className="tl-body">
                  {lg.arrivalPlatform && (
                    <>
                      着 <b>{lg.arrivalPlatform}</b> 番線
                    </>
                  )}
                  {lg.doorSide && <span className="door-tag">{lg.doorSide === "left" ? "左側ドア" : "右側ドア"}</span>}
                </span>
              </div>
            )}
          </div>
        );
      })}
      {sheet && (
        <BoardingSheet
          title={`${sheet.leg.lineName}${sheet.leg.destination ? ` ${sheet.leg.destination}行` : ""}`}
          subtitle={`${sheet.leg.from} → ${sheet.leg.to}`}
          guides={sheet.guides}
          note={sheet.directionMatched ? undefined : "乗る方面のデータがないため、同じ路線の別方面も表示しています（終点駅などでは同じホームです）。"}
          onClose={() => setSheetLeg(null)}
        />
      )}
      {course.fare !== undefined && <p className="fare-note muted">運賃はIC運賃の目安です（メトロ⇔都営の乗継割引を反映）。</p>}
    </div>
  );
}

/** 乗換検索で使える路線の説明 */
function coverageText(hasMetro: boolean): string {
  return `${hasMetro ? "東京メトロ・" : ""}都営地下鉄・都電荒川線・日暮里・舎人ライナー`;
}
