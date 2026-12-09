// 乗車位置の表示：経路詳細に置く小さなカード（BoardingMini）、タップで開く画面（BoardingSheet）、
// 号車ごとの設備を並べた図（BoardingDiagram）。
import { useEffect } from "react";
import type { CarInfo } from "../lib/carPosition";
import type { DisplayGuide } from "../lib/guides";

type Kind = "stairs" | "escalator" | "elevator";

export function FacilityIcon({ kind, size = 28 }: { kind: Kind; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 32 32", "aria-hidden": true } as const;
  return (
    <span className={`fac-icon ${kind}`} style={{ width: size, height: size }}>
      {kind === "stairs" && (
        <svg {...common}>
          <circle cx="12" cy="6" r="2.6" fill="#fff" />
          <path d="M10 10l-2 7 3 1 1 6M10 10l4 4 3-1" stroke="#fff" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          <path d="M5 27h6v-3h5v-3h5v-3h6" stroke="#fff" strokeWidth="2.4" fill="none" />
        </svg>
      )}
      {kind === "escalator" && (
        <svg {...common}>
          <circle cx="16" cy="7" r="2.6" fill="#fff" />
          <path d="M14 11v6" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M4 25h6l12-12h6" stroke="#fff" strokeWidth="3.2" fill="none" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
      )}
      {kind === "elevator" && (
        <svg {...common}>
          <rect x="6" y="9" width="20" height="18" rx="2" stroke="#fff" strokeWidth="2.2" fill="none" />
          <path d="M11 6V2M9 4l2-2 2 2M21 2v4M19 4l2 2 2-2" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          <circle cx="12.5" cy="14" r="1.6" fill="#fff" />
          <circle cx="19.5" cy="14" r="1.6" fill="#fff" />
          <path d="M12.5 17v6M19.5 17v6" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      )}
    </span>
  );
}

/** 進行方向の先頭を左にした号車の並び（先頭が分からなければ 1号車から） */
export function carOrder(guide: Pick<DisplayGuide, "carComposition" | "front">): number[] {
  const cars = Array.from({ length: guide.carComposition }, (_, i) => i + 1);
  return guide.front === "last" ? cars.reverse() : cars;
}

function kindsOf(guide: DisplayGuide, n: number): Kind[] {
  const info: CarInfo | undefined = guide.cars?.[n - 1];
  const kinds: Kind[] = [];
  if (info?.stairs.length) kinds.push("stairs");
  if (info?.escalators.length) kinds.push("escalator");
  if (info?.elevators.length || (!info && guide.elevatorCars.includes(n))) kinds.push("elevator");
  return kinds;
}

export function BoardingDiagram({ guide }: { guide: DisplayGuide }) {
  const order = carOrder(guide);
  const known = guide.front !== undefined;
  const frontCar = order[0];
  return (
    <div className="boarding">
      <div className="boarding-head">
        <span className="line-badge" style={{ background: guide.railwayColor ?? "#64748b" }} />
        <strong>{guide.railwayName}</strong>
        {guide.directionName && <span className="muted">{guide.directionName}</span>}
        {guide.source === "手入力" && <span className="tag">手入力</span>}
      </div>
      <p className="boarding-comp">{guide.carComposition}両編成</p>
      <p className="boarding-answer">
        <FacilityIcon kind="elevator" size={22} />
        {guide.elevatorCars.length ? (
          <>
            <strong>{guide.elevatorCars.join("・")}号車</strong> がエレベーターに近い
          </>
        ) : (
          <span className="muted">エレベーターの位置情報なし</span>
        )}
      </p>
      {known ? <p className="direction">⬅ 進行方向</p> : <p className="hint">進行方向のデータがないため、1号車から順に表示しています。</p>}
      <div className="train" style={{ gridTemplateColumns: `repeat(${order.length}, minmax(26px, 1fr))` }}>
        {order.map((n) => {
          const kinds = kindsOf(guide, n);
          return (
            <div key={n} className="car-col">
              <div className={`car-box ${kinds.length ? "has" : ""} ${kinds.includes("elevator") ? "elev" : ""} ${known && n === frontCar ? "front" : ""}`}>{n}</div>
              {kinds.map((k) => (
                <FacilityIcon key={k} kind={k} />
              ))}
            </div>
          );
        })}
      </div>
      {guide.note && <p className="note">{guide.note}</p>}
    </div>
  );
}

export function Legend() {
  return (
    <div className="legend">
      <span>
        <FacilityIcon kind="stairs" size={22} /> 階段
      </span>
      <span>
        <FacilityIcon kind="escalator" size={22} /> エスカレーター
      </span>
      <span>
        <FacilityIcon kind="elevator" size={22} /> エレベーター
      </span>
    </div>
  );
}

/** 経路詳細に置く小さな乗車位置カード */
export function BoardingMini({ guide, onOpen }: { guide: DisplayGuide; onOpen: () => void }) {
  const order = carOrder(guide);
  const known = guide.front !== undefined;
  return (
    <button type="button" className="boarding-mini" onClick={onOpen}>
      <span className="mini-title">乗車位置</span>
      <span className="mini-train">
        {order.map((n, i) =>
          guide.elevatorCars.includes(n) ? (
            <span key={n} className={`mini-car hit ${known && i === 0 ? "front" : ""}`}>
              {n}
            </span>
          ) : (
            <span key={n} className={`mini-car ${known && i === 0 ? "front" : ""}`} />
          ),
        )}
      </span>
      <span className="mini-chevron">›</span>
    </button>
  );
}

export function BoardingSheet({
  title,
  subtitle,
  guides,
  note,
  onClose,
}: {
  title: string;
  subtitle: string;
  guides: DisplayGuide[];
  note?: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="乗り換え乗車位置" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-bar">
          <button type="button" className="sheet-close" onClick={onClose}>
            閉じる
          </button>
          <span className="sheet-title">乗り換え乗車位置</span>
        </div>
        <div className="sheet-head">
          <p className="strong">{title}</p>
          <p className="sheet-od">{subtitle}</p>
        </div>
        <div className="sheet-section">
          <p className="strong">降車駅の設備情報</p>
          <Legend />
        </div>
        {note && <p className="hint sheet-pad">{note}</p>}
        {guides.map((g) => (
          <div key={g.key} className="sheet-pad">
            <BoardingDiagram guide={g} />
          </div>
        ))}
      </div>
    </div>
  );
}
