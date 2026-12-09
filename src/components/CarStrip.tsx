import type { DisplayGuide } from "../lib/guides";
import { formatCars } from "../lib/carPosition";

export function CarStrip({ guide, compact = false }: { guide: DisplayGuide; compact?: boolean }) {
  const cars = Array.from({ length: guide.carComposition }, (_, i) => i + 1);
  return (
    <div className="guide">
      <div className="guide-head">
        <span className="line-badge" style={{ background: guide.railwayColor ?? "#64748b" }} />
        <strong>{guide.railwayName}</strong>
        {guide.directionName && <span className="muted">{guide.directionName}</span>}
        <span className="muted">（{guide.carComposition}両）</span>
        {guide.source === "手入力" && <span className="tag">手入力</span>}
      </div>
      <div className="answer">
        🛗 <strong>{formatCars(guide.elevatorCars)}</strong>
        {guide.elevatorCars.length > 0 && " がエレベーターに近い"}
      </div>
      <div className="cars" role="list" aria-label="号車">
        {cars.map((n) => {
          const info = guide.cars?.[n - 1];
          const hit = guide.elevatorCars.includes(n);
          const title = info?.elevators.map((e) => e.label).join("\n");
          return (
            <div key={n} role="listitem" className={`car ${hit ? "hit" : ""}`} title={title}>
              {hit && <span className="car-icon">🛗</span>}
              <span>{n}</span>
            </div>
          );
        })}
      </div>
      {!compact && guide.cars && <CarDetails guide={guide} />}
      {guide.note && <p className="note">{guide.note}</p>}
    </div>
  );
}

function CarDetails({ guide }: { guide: DisplayGuide }) {
  const rows = (guide.cars ?? []).filter((c) => c.elevators.length || c.escalators.length);
  if (!rows.length) return null;
  return (
    <details className="details">
      <summary>号車ごとの設備</summary>
      <ul>
        {rows.map((c) => (
          <li key={c.carNumber}>
            <strong>{c.carNumber}号車</strong>：
            {[...c.elevators, ...c.escalators].map((f) => f.label).join("、")}
          </li>
        ))}
      </ul>
    </details>
  );
}
