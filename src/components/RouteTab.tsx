import { useMemo, useState } from "react";
import { guidesForCourse } from "../lib/guides";
import type { ManualEntry } from "../lib/manual";
import { stationName, type Calendar } from "../lib/odpt";
import { addRecent, loadRecent, saveRecent, type RecentRoute } from "../lib/recent";
import { externalSearchUrl, hhmm, type Course, type RouteQuery } from "../lib/route";
import { buildFootpaths, findCourses, relevantRailways, resolveStationIds } from "../lib/router";
import type { OdptState } from "../lib/useOdpt";
import { CarStrip } from "./CarStrip";

function nowParts() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return { date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, time: `${p(d.getHours())}:${p(d.getMinutes())}` };
}

/** 土日は土休日ダイヤ（祝日は手動で切り替え） */
function calendarFor(date: string): Calendar {
  const day = new Date(`${date}T12:00:00`).getDay();
  return day === 0 || day === 6 ? "odpt.Calendar:SaturdayHoliday" : "odpt.Calendar:Weekday";
}

export function RouteTab({ odpt, manual }: { odpt: OdptState; manual: ManualEntry[] }) {
  const init = nowParts();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [date, setDate] = useState(init.date);
  const [time, setTime] = useState(init.time);
  const [calendar, setCalendar] = useState<Calendar>(calendarFor(init.date));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [courses, setCourses] = useState<Course[]>();
  const [lastQuery, setLastQuery] = useState<RouteQuery>();
  const [recent, setRecent] = useState<RecentRoute[]>(() => loadRecent());

  const ds = odpt.ds;
  const footpaths = useMemo(() => (ds ? buildFootpaths(ds.stations) : undefined), [ds]);
  const stationNames = useMemo(() => (ds ? [...new Set(ds.stations.map(stationName))].sort((a, b) => a.localeCompare(b, "ja")) : []), [ds]);

  const query = (): RouteQuery => ({
    from: from.trim(),
    to: to.trim(),
    date: date.replaceAll("-", ""),
    time: time.replace(":", ""),
  });

  async function search(departAt: number, append: boolean) {
    const q = query();
    setLastQuery(q);
    setError(undefined);
    if (!append) setCourses(undefined);
    if (!ds || !footpaths) return;
    const fromIds = resolveStationIds(ds, q.from);
    const toIds = resolveStationIds(ds, q.to);
    if (!fromIds.length || !toIds.length) {
      setError(`「${!fromIds.length ? q.from : q.to}」は東京メトロ・都営の駅として見つかりませんでした。`);
      return;
    }
    const railways = relevantRailways(ds, fromIds, toIds, footpaths);
    if (!railways.length) {
      setError("乗換2回以内でつながる経路が見つかりませんでした。");
      return;
    }
    setBusy(true);
    try {
      const timetables = (await Promise.all(railways.map((r) => odpt.loadTimetables(r, calendar)))).flat();
      const found = findCourses(ds, timetables, fromIds, toIds, departAt, 3, footpaths);
      setCourses((prev) => (append ? [...(prev ?? []), ...found] : found));
      if (!append && !odpt.demo) {
        const next = addRecent(recent, { from: q.from, to: q.to });
        setRecent(next);
        saveRecent(next);
      }
      if (!found.length && !append) setError("この時刻以降の経路が見つかりませんでした（終電後の可能性があります）。");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!from.trim() || !to.trim()) return;
    if (!ds) {
      window.open(externalSearchUrl(query()), "_blank", "noopener");
      return;
    }
    const [h, m] = time.split(":").map(Number);
    // 0～2時台は前日の深夜として扱う
    search(h < 3 ? (h + 24) * 60 + m : h * 60 + m, false);
  }

  const lastCourse = courses?.[courses.length - 1];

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
          <input value={from} onChange={(e) => setFrom(e.target.value)} list="stations" placeholder="出発駅（例：仲御徒町）" required />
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
          <input value={to} onChange={(e) => setTo(e.target.value)} list="stations" placeholder="到着駅（例：神谷町）" required />
        </label>
        <div className="row">
          <input
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setCalendar(calendarFor(e.target.value));
            }}
          />
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          <select value={calendar} onChange={(e) => setCalendar(e.target.value as Calendar)} aria-label="ダイヤ">
            <option value="odpt.Calendar:Weekday">平日ダイヤ</option>
            <option value="odpt.Calendar:SaturdayHoliday">土休日ダイヤ</option>
          </select>
        </div>
        <button className="primary" disabled={busy}>
          {busy ? "検索中…" : "出発時刻で検索"}
        </button>
        <p className="hint">
          {odpt.demo
            ? "デモ表示中です。駅は「にし・さくら・なかまち・ひがし・みなみ・きた」から選べます（すべて架空）。"
            : ds
              ? "東京メトロ・都営の時刻表で検索します。祝日は「土休日ダイヤ」に切り替えてください。"
              : "ODPTのアクセストークンが未設定のため、Yahoo!乗換案内を新しいタブで開きます。"}
        </p>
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

      {error && <p className="card error">{error}</p>}

      {lastQuery && ds && !odpt.demo && (
        <a className="card external" href={externalSearchUrl(lastQuery)} target="_blank" rel="noreferrer">
          JR・私鉄も含めて検索（Yahoo!乗換案内）↗
        </a>
      )}

      {courses?.map((c, i) => <CourseCard key={`${c.departure}-${i}`} index={i + 1} course={c} odpt={odpt} manual={manual} />)}

      {lastCourse && (
        <button className="card more" disabled={busy} onClick={() => search(lastCourse.departure + 1, true)}>
          {busy ? "検索中…" : "さらに後の経路を表示"}
        </button>
      )}
    </section>
  );
}

function CourseCard({ index, course, odpt, manual }: { index: number; course: Course; odpt: OdptState; manual: ManualEntry[] }) {
  const legGuides = guidesForCourse(course, odpt.ds, manual);
  return (
    <article className="card course">
      <header className="course-head">
        <span className="course-no">{index}</span>
        <span className="course-time">
          {hhmm(course.departure)} → <strong>{hhmm(course.arrival)}</strong>
        </span>
        <span className="muted">（{course.minutes}分）</span>
      </header>
      <p className="course-meta">
        <span>乗換{course.transferCount}回</span>
      </p>
      <ol className="legs">
        {course.legs.map((leg, i) => {
          if (leg.type === "walk") {
            return (
              <li key={i} className="walk">
                <div className="leg-name muted">🚶 {leg.lineName}</div>
              </li>
            );
          }
          const lg = legGuides.find((g) => g.leg === leg);
          return (
            <li key={i}>
              <div className="leg-line">
                <span className="line-badge" style={{ background: leg.color ?? "#94a3b8" }} />
                <span>
                  {hhmm(leg.departure)} {leg.from}
                </span>
              </div>
              <div className="leg-name">
                {leg.lineName}
                {leg.trainType && <span className="muted"> {leg.trainType}</span>}
                {leg.destination && <span className="muted"> {leg.destination}行</span>}
              </div>
              <div className="leg-line">
                <span className="line-badge" style={{ background: "transparent" }} />
                <span>
                  {hhmm(leg.arrival)} {leg.to}
                </span>
              </div>
              {lg && lg.guides.length > 0 && (
                <div className="leg-guides">
                  <p className="muted">
                    {leg.to}駅でエレベーターに近い号車{lg.directionMatched ? "" : "（乗る方面のデータがないため、同じ路線の別方面を表示。終点駅などでは同じホームです）"}
                  </p>
                  {lg.guides.map((g) => (
                    <CarStrip key={g.key} guide={g} compact />
                  ))}
                </div>
              )}
              {lg && lg.guides.length === 0 && (
                <p className="hint">{leg.to}駅の号車データは未登録です（「手入力」タブで追加できます）。</p>
              )}
            </li>
          );
        })}
      </ol>
    </article>
  );
}
