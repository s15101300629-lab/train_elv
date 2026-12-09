import { useState } from "react";
import {
  externalSearchUrl,
  hhmm,
  searchCourses,
  searchCourseUrl,
  type Course,
  type RouteQuery,
} from "../lib/ekispert";
import { guidesForCourse } from "../lib/guides";
import type { ManualEntry } from "../lib/manual";
import type { Settings } from "../lib/settings";
import type { OdptState } from "../lib/useOdpt";
import { CarStrip } from "./CarStrip";

function nowParts() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return { date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, time: `${p(d.getHours())}:${p(d.getMinutes())}` };
}

export function RouteTab({ settings, odpt, manual }: { settings: Settings; odpt: OdptState; manual: ManualEntry[] }) {
  const init = nowParts();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [date, setDate] = useState(init.date);
  const [time, setTime] = useState(init.time);
  const [type, setType] = useState<RouteQuery["searchType"]>("departure");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [courses, setCourses] = useState<Course[]>();
  const [resultUrl, setResultUrl] = useState<string>();

  const query = (): RouteQuery => ({
    from: from.trim(),
    to: to.trim(),
    date: date.replaceAll("-", ""),
    time: time.replace(":", ""),
    searchType: type,
  });

  async function onSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = query();
    if (!q.from || !q.to) return;
    setError(undefined);
    setCourses(undefined);
    setResultUrl(undefined);
    if (!settings.ekispertKey) {
      window.open(externalSearchUrl(q), "_blank", "noopener");
      return;
    }
    setBusy(true);
    try {
      if (settings.ekispertFullAccess) setCourses(await searchCourses(settings.ekispertKey, q));
      else setResultUrl(await searchCourseUrl(settings.ekispertKey, q));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <form className="card form" onSubmit={onSearch}>
        <label>
          <span>
            <span className="dot green" /> 出発
          </span>
          <input value={from} onChange={(e) => setFrom(e.target.value)} placeholder="出発駅（例：仲御徒町）" required />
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
          <input value={to} onChange={(e) => setTo(e.target.value)} placeholder="到着駅（例：神谷町）" required />
        </label>
        <div className="row">
          <select value={type} onChange={(e) => setType(e.target.value as RouteQuery["searchType"])}>
            <option value="departure">出発</option>
            <option value="arrival">到着</option>
            <option value="firstTrain">始発</option>
            <option value="lastTrain">終電</option>
          </select>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          {(type === "departure" || type === "arrival") && (
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          )}
        </div>
        <button className="primary" disabled={busy}>
          {busy ? "検索中…" : "検索"}
        </button>
        {!settings.ekispertKey && (
          <p className="hint">駅すぱあとAPIキーが未設定のため、Yahoo!乗換案内を新しいタブで開きます。</p>
        )}
      </form>

      {error && <p className="card error">{error}</p>}

      {resultUrl && (
        <div className="card">
          <p>フリープランでは経路の詳細を駅すぱあとのページで表示します。</p>
          <a className="primary link-button" href={resultUrl} target="_blank" rel="noreferrer">
            検索結果を開く
          </a>
          <p className="hint">エレベーターに近い号車は「駅の号車」タブで降車駅を調べてください。</p>
        </div>
      )}

      {courses?.length === 0 && <p className="card">経路が見つかりませんでした。</p>}
      {courses?.map((c, i) => <CourseCard key={i} index={i + 1} course={c} odpt={odpt} manual={manual} />)}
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
        {course.minutes && <span className="muted">（{course.minutes}分）</span>}
      </header>
      <p className="course-meta">
        {course.fare !== undefined && <span>{course.fare.toLocaleString()}円</span>}
        <span>乗換{course.transferCount}回</span>
      </p>
      <ol className="legs">
        {course.legs.map((leg, i) => {
          const lg = legGuides.find((g) => g.leg === leg);
          return (
            <li key={i} className={leg.type === "walk" ? "walk" : ""}>
              <div className="leg-line">
                <span className="line-badge" style={{ background: leg.color ?? "#94a3b8" }} />
                <span>
                  {hhmm(leg.departure)} {leg.from}
                  {leg.departureTrack && <span className="muted"> {leg.departureTrack}番線</span>}
                </span>
              </div>
              <div className="leg-name">{leg.lineName}</div>
              <div className="leg-line">
                <span className="line-badge" style={{ background: "transparent" }} />
                <span>
                  {hhmm(leg.arrival)} {leg.to}
                  {leg.arrivalTrack && <span className="muted"> {leg.arrivalTrack}番線</span>}
                </span>
              </div>
              {lg && lg.guides.length > 0 && (
                <div className="leg-guides">
                  <p className="muted">{leg.to}駅でエレベーターに近い号車{lg.directionMatched ? "" : "（方面を特定できないため全方面）"}</p>
                  {lg.guides.map((g) => (
                    <CarStrip key={g.key} guide={g} compact />
                  ))}
                </div>
              )}
              {lg && lg.guides.length === 0 && leg.type !== "walk" && (
                <p className="hint">{leg.to}駅の号車データは未登録です（「手入力」タブで追加できます）。</p>
              )}
            </li>
          );
        })}
      </ol>
    </article>
  );
}
