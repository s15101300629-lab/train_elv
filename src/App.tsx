import { useMemo, useState } from "react";
import { RouteTab } from "./components/RouteTab";
import { StationTab } from "./components/StationTab";
import { ManualTab } from "./components/ManualTab";
import { DataTab } from "./components/DataTab";
import { bundledEntries } from "./lib/bundled";
import { loadManual, saveManual, type ManualEntry } from "./lib/manual";
import { useOdpt } from "./lib/useOdpt";

type Tab = "route" | "station" | "manual" | "data";

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "route", label: "乗換検索", icon: "🚃" },
  { id: "station", label: "駅の号車", icon: "🛗" },
  { id: "manual", label: "手入力", icon: "✏️" },
  { id: "data", label: "データ", icon: "ℹ️" },
];

export default function App() {
  const [manual, setManual] = useState<ManualEntry[]>(() => loadManual());
  const [tab, setTab] = useState<Tab>("route");
  const [demo, setDemo] = useState(false);
  const odpt = useOdpt(demo);
  // 号車データ = リポジトリ同梱分 + この端末で手入力した分
  const carData = useMemo(() => [...bundledEntries, ...manual], [manual]);

  const updateManual = (m: ManualEntry[]) => {
    setManual(m);
    saveManual(m);
  };

  return (
    <div className="app">

      <main className="main">
        {odpt.loading && <p className="status muted">駅データを読み込み中…</p>}
        {odpt.error && <p className="status error">{odpt.error}</p>}
        {odpt.demo ? (
          <div className="card banner demo">
            <p>
              <strong>デモ表示中</strong>：駅名・時刻・号車はすべて架空のデータです。
            </p>
            <button className="text-button" onClick={() => setDemo(false)}>
              デモを終了
            </button>
          </div>
        ) : (
          (odpt.missing || odpt.error) && (
            <div className="card banner">
              <p>駅・時刻表のデータを読み込めませんでした。架空データのデモで操作を試せます。</p>
              <button className="primary" onClick={() => setDemo(true)}>
                デモで試す
              </button>
            </div>
          )
        )}
        {tab === "route" && <RouteTab odpt={odpt} manual={carData} />}
        {tab === "station" && <StationTab odpt={odpt} manual={carData} />}
        {tab === "manual" && <ManualTab entries={manual} onChange={updateManual} />}
        {tab === "data" && <DataTab odpt={odpt} onDemo={() => setDemo(true)} bundledCount={bundledEntries.length} />}

        <footer className="footer">
          <p>
            駅・時刻表・運賃：東京都交通局・公共交通オープンデータ協議会（
            <a href="https://creativecommons.org/licenses/by/4.0/deed.ja" target="_blank" rel="noreferrer">CC BY 4.0</a>
            ）。アプリ用に形式を変換しています。詳しくは「データ」タブ。
          </p>
          <p>
            データの正確性・最新性は保証されません。駅の改良工事等で変わることがあるため、現地の案内も確認してください。
          </p>
        </footer>
      </main>

      <nav className="tabbar">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? "active" : ""} onClick={() => setTab(t.id)}>
            <span className="tab-icon">{t.icon}</span>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
