import { useRef, useState } from "react";
import { guidesFromManual } from "../lib/guides";
import { isEntry, parseCars, type ManualEntry } from "../lib/manual";
import { BoardingDiagram } from "./Boarding";

const empty = { station: "", line: "", direction: "", carComposition: "10", cars: "", note: "", platform: "", doorSide: "", front: "" };

export function ManualTab({ entries, onChange }: { entries: ManualEntry[]; onChange: (e: ManualEntry[]) => void }) {
  const [form, setForm] = useState(empty);
  const [message, setMessage] = useState<string>();
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm({ ...form, [k]: e.target.value });

  function add(e: React.FormEvent) {
    e.preventDefault();
    const composition = Math.min(20, Math.max(1, Number(form.carComposition) || 0));
    const cars = parseCars(form.cars, composition);
    if (!cars.length) {
      setMessage(`号車は1～${composition}の数字で入力してください（例：3,8）`);
      return;
    }
    const entry: ManualEntry = {
      id: crypto.randomUUID(),
      station: form.station.trim(),
      line: form.line.trim(),
      direction: form.direction.trim(),
      carComposition: composition,
      elevatorCars: cars,
      note: form.note.trim() || undefined,
      platform: form.platform.trim() || undefined,
      doorSide: form.doorSide === "left" || form.doorSide === "right" ? form.doorSide : undefined,
      front: form.front === "first" || form.front === "last" ? form.front : undefined,
    };
    onChange([...entries, entry]);
    setForm({ ...empty, line: form.line, direction: form.direction, carComposition: form.carComposition });
    setMessage(`${entry.station}駅を追加しました`);
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(entries, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "elevator-cars.json";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function importJson(file: File) {
    try {
      const data = JSON.parse(await file.text());
      const valid = (Array.isArray(data) ? data : []).filter(isEntry);
      const ids = new Set(entries.map((e) => e.id));
      onChange([...entries, ...valid.filter((v) => !ids.has(v.id))]);
      setMessage(`${valid.length}件を読み込みました`);
    } catch {
      setMessage("JSONを読み込めませんでした");
    }
  }

  const sorted = [...entries].sort((a, b) => a.station.localeCompare(b.station, "ja"));

  return (
    <section>
      <form className="card form" onSubmit={add}>
        <h2>号車データを追加</h2>
        <p className="hint">
          オープンデータに号車の情報がないため、現地で確認したエレベーターに近い号車をここで登録できます（都営・JR・私鉄など、どの駅でも）。登録した内容はこの端末に保存され、乗換検索の結果にも表示されます。
        </p>
        <label>
          駅名
          <input value={form.station} onChange={set("station")} placeholder="例：新宿" required />
        </label>
        <label>
          路線名（乗換検索の路線名に含まれる語）
          <input value={form.line} onChange={set("line")} placeholder="例：山手線" required />
        </label>
        <label>
          方面（任意）
          <input value={form.direction} onChange={set("direction")} placeholder="例：渋谷・品川方面" />
        </label>
        <div className="row">
          <label>
            両数
            <input type="number" min={1} max={20} value={form.carComposition} onChange={set("carComposition")} />
          </label>
          <label>
            エレベーターに近い号車
            <input value={form.cars} onChange={set("cars")} placeholder="例：3,8" required />
          </label>
        </div>
        <div className="row">
          <label>
            番線（任意）
            <input value={form.platform} onChange={set("platform")} placeholder="例：2" inputMode="numeric" />
          </label>
          <label>
            降りるときのドア
            <select value={form.doorSide} onChange={set("doorSide")}>
              <option value="">不明</option>
              <option value="left">左側</option>
              <option value="right">右側</option>
            </select>
          </label>
        </div>
        <label>
          進行方向の先頭
          <select value={form.front} onChange={set("front")}>
            <option value="">不明</option>
            <option value="first">1号車が先頭</option>
            <option value="last">最後尾の号車（{form.carComposition || "n"}号車）が先頭</option>
          </select>
        </label>
        <label>
          メモ（任意）
          <input value={form.note} onChange={set("note")} placeholder="例：南口改札へ直結" />
        </label>
        <button className="primary">追加</button>
        {message && <p className="hint">{message}</p>}
      </form>

      <div className="card">
        <div className="row between">
          <h2>登録済み（{entries.length}件）</h2>
          <div className="row">
            <button type="button" className="text-button" onClick={exportJson} disabled={!entries.length}>
              書き出し
            </button>
            <button type="button" className="text-button" onClick={() => fileRef.current?.click()}>
              読み込み
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              hidden
              onChange={(e) => e.target.files?.[0] && importJson(e.target.files[0])}
            />
          </div>
        </div>
        {sorted.map((e) => (
          <div key={e.id} className="manual-item">
            <div className="row between">
              <strong>{e.station}駅</strong>
              <button
                type="button"
                className="text-button danger"
                onClick={() => onChange(entries.filter((x) => x.id !== e.id))}
              >
                削除
              </button>
            </div>
            {(e.platform || e.doorSide) && (
              <p className="muted">
                {e.platform ? `${e.platform}番線 ` : ""}
                {e.doorSide ? (e.doorSide === "left" ? "左側ドア" : "右側ドア") : ""}
              </p>
            )}
            {guidesFromManual([e]).map((g) => (
              <BoardingDiagram key={g.key} guide={g} />
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
