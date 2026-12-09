import { useMemo, useState } from "react";
import { guidesForStation, guidesFromManual } from "../lib/guides";
import { findExtra, findManual, type ManualEntry } from "../lib/manual";
import { groupByName, normalizeName, searchStations } from "../lib/odpt";
import type { OdptStation } from "../lib/odptTypes";
import type { Settings } from "../lib/settings";
import type { OdptState } from "../lib/useOdpt";
import { BoardingDiagram, Legend } from "./Boarding";

export function StationTab({ settings, odpt, manual }: { settings: Settings; odpt: OdptState; manual: ManualEntry[] }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string>();

  const groups = useMemo(() => {
    if (!odpt.ds || !query.trim()) return new Map<string, OdptStation[]>();
    return groupByName(searchStations(odpt.ds, query).slice(0, 60));
  }, [odpt.ds, query]);

  const manualNames = useMemo(() => {
    const q = normalizeName(query);
    if (!q) return [];
    return [...new Set(manual.filter((m) => normalizeName(m.station).includes(q)).map((m) => m.station))];
  }, [manual, query]);

  const names = [...new Set([...groups.keys(), ...manualNames])];
  const current = selected && names.includes(selected) ? selected : names.length === 1 ? names[0] : undefined;

  return (
    <section>
      <div className="card form">
        <label>
          駅名
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected(undefined);
            }}
            placeholder="例：神谷町"
          />
        </label>
        {!settings.odptKey && !odpt.demo && (
          <p className="hint">ODPTのアクセストークンが未設定です。「設定」で登録すると東京メトロ・都営の号車データが使えます。</p>
        )}
      </div>

      {names.length > 1 && !current && (
        <div className="card chips">
          {names.map((n) => (
            <button key={n} className="chip" onClick={() => setSelected(n)}>
              {n}
            </button>
          ))}
        </div>
      )}

      {current && (
        <div className="card">
          <h2>{current}駅</h2>
          {names.length > 1 && (
            <button className="text-button" onClick={() => setSelected(undefined)}>
              ← 候補に戻る
            </button>
          )}
          {(() => {
            const odptGuides = odpt.ds ? (groups.get(current) ?? []).flatMap((s) => guidesForStation(odpt.ds!, s)) : [];
            const manualGuides = guidesFromManual(findManual(manual, current));
            const all = [...odptGuides, ...manualGuides];
            if (!all.length)
              return <p className="hint">この駅の号車データは未登録です（「手入力」タブで追加できます）。</p>;
            const extras = [...manual, ...odpt.extras];
            return (
              <>
                <Legend />
                {all.map((g) => {
                  const front = g.front ?? findExtra(extras, current, g.railwayName, [g.directionName]).front;
                  return <BoardingDiagram key={g.key} guide={{ ...g, front }} />;
                })}
              </>
            );
          })()}
          {groups.get(current)?.length ? (
            <p className="hint">
              駅ナンバー：{(groups.get(current) ?? []).map((s) => s["odpt:stationCode"]).filter(Boolean).join(" / ")}
            </p>
          ) : null}
        </div>
      )}

      {query && names.length === 0 && odpt.ds && <p className="card">「{query}」に一致する駅はありません。</p>}
      {current === undefined && names.length === 0 && !query && odpt.ds && (
        <p className="hint center">駅名を入れると、路線・方面ごとにエレベーターに近い号車を表示します。</p>
      )}
    </section>
  );
}
