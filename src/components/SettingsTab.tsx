import { useState } from "react";
import { DEFAULT_OPERATORS } from "../lib/odpt";
import type { Settings } from "../lib/settings";

export function SettingsTab({ settings, onChange }: { settings: Settings; onChange: (s: Settings) => void }) {
  const [draft, setDraft] = useState(settings);
  const [saved, setSaved] = useState(false);

  function save(e: React.FormEvent) {
    e.preventDefault();
    onChange({
      ...draft,
      odptKey: draft.odptKey.trim(),
      ekispertKey: draft.ekispertKey.trim(),
      odptOperators: draft.odptOperators.length ? draft.odptOperators : DEFAULT_OPERATORS,
    });
    setSaved(true);
  }

  return (
    <form className="card form" onSubmit={save}>
      <h2>APIキーの設定</h2>
      <p className="hint">キーはこの端末（ブラウザ）にだけ保存されます。</p>

      <fieldset>
        <legend>号車データ：公共交通オープンデータセンター（ODPT）</legend>
        <p className="hint">
          <a href="https://developer.odpt.org/" target="_blank" rel="noreferrer">開発者サイト</a>
          で無料登録すると、アクセストークンが発行されます（承認まで数日かかることがあります）。
        </p>
        <label>
          アクセストークン
          <input
            value={draft.odptKey}
            onChange={(e) => setDraft({ ...draft, odptKey: e.target.value })}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <label>
          対象事業者（カンマ区切り）
          <input
            value={draft.odptOperators.join(",")}
            onChange={(e) =>
              setDraft({
                ...draft,
                odptOperators: e.target.value
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
          />
        </label>
      </fieldset>

      <fieldset>
        <legend>乗換検索：駅すぱあとAPI</legend>
        <p className="hint">
          <a href="https://api-info.ekispert.com/plan/" target="_blank" rel="noreferrer">フリープラン（無料）</a>
          では結果を駅すぱあとのページで表示します。評価版・有料プランのキーなら、時刻・路線・乗換駅の号車をこのアプリ内に表示します。未設定の場合はYahoo!乗換案内を開きます。
        </p>
        <label>
          アクセスキー
          <input
            value={draft.ekispertKey}
            onChange={(e) => setDraft({ ...draft, ekispertKey: e.target.value })}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={draft.ekispertFullAccess}
            onChange={(e) => setDraft({ ...draft, ekispertFullAccess: e.target.checked })}
          />
          評価版・有料プランのキー（経路探索APIが使える）
        </label>
      </fieldset>

      <button className="primary">保存</button>
      {saved && <p className="hint">保存しました。</p>}
    </form>
  );
}
