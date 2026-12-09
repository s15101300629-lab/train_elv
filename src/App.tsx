import { useState } from "react";
import { RouteTab } from "./components/RouteTab";
import { StationTab } from "./components/StationTab";
import { ManualTab } from "./components/ManualTab";
import { SettingsTab } from "./components/SettingsTab";
import { loadManual, saveManual, type ManualEntry } from "./lib/manual";
import { loadSettings, saveSettings, type Settings } from "./lib/settings";
import { useOdpt } from "./lib/useOdpt";

type Tab = "route" | "station" | "manual" | "settings";

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "route", label: "乗換検索", icon: "🚃" },
  { id: "station", label: "駅の号車", icon: "🛗" },
  { id: "manual", label: "手入力", icon: "✏️" },
  { id: "settings", label: "設定", icon: "⚙️" },
];

export default function App() {
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [manual, setManual] = useState<ManualEntry[]>(() => loadManual());
  const [tab, setTab] = useState<Tab>("route");
  const [demo, setDemo] = useState(false);
  const odpt = useOdpt(settings, demo);

  const updateSettings = (s: Settings) => {
    setSettings(s);
    saveSettings(s);
  };
  const updateManual = (m: ManualEntry[]) => {
    setManual(m);
    saveManual(m);
  };

  return (
    <div className="app">
      <header className="header">
        <h1>
          <img className="logo" src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" width={32} height={32} />
          エレベーター号車ナビ
        </h1>
        <p>乗換検索と、ホームのエレベーターに近い号車をまとめて確認できます。</p>
        {odpt.loading && <p className="status">駅データを読み込み中…</p>}
        {odpt.error && <p className="status error">{odpt.error}</p>}
      </header>

      <main className="main">
        {!settings.odptKey && (
          <div className={`card banner ${odpt.demo ? "demo" : ""}`}>
            {odpt.demo ? (
              <>
                <p>
                  <strong>デモ表示中</strong>：駅名・時刻・号車はすべて架空のデータです。
                </p>
                <button className="text-button" onClick={() => setDemo(false)}>
                  デモを終了
                </button>
              </>
            ) : (
              <>
                <p>
                  ODPTのアクセストークンを「設定」に入れると、東京メトロ・都営の号車データと乗換検索が使えます。届くまでは架空データのデモで操作を試せます。
                </p>
                <button className="primary" onClick={() => setDemo(true)}>
                  デモで試す
                </button>
              </>
            )}
          </div>
        )}
        {tab === "route" && <RouteTab odpt={odpt} manual={manual} />}
        {tab === "station" && <StationTab settings={settings} odpt={odpt} manual={manual} />}
        {tab === "manual" && <ManualTab entries={manual} onChange={updateManual} />}
        {tab === "settings" && <SettingsTab settings={settings} onChange={updateSettings} />}

        <footer className="footer">
          <p>
            号車・駅施設データ：
            <a href="https://www.odpt.org/" target="_blank" rel="noreferrer">公共交通オープンデータセンター</a>
            （東京メトロ・東京都交通局 提供、公共交通オープンデータ基本ライセンス）。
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
