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
      odptOperators: draft.odptOperators.length ? draft.odptOperators : DEFAULT_OPERATORS,
    });
    setSaved(true);
  }

  return (
    <form className="card form" onSubmit={save}>
      <h2>設定</h2>
      <p className="hint">キーはこの端末（ブラウザ）にだけ保存されます。</p>

      <fieldset>
        <legend>公共交通オープンデータセンター（ODPT）</legend>
        <p className="hint">
          <a href="https://developer.odpt.org/" target="_blank" rel="noreferrer">開発者サイト</a>
          で無料登録すると、アクセストークンが発行されます（承認まで数日かかることがあります）。号車データと、東京メトロ・都営の乗換検索に使います。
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

      <button className="primary">保存</button>
      {saved && <p className="hint">保存しました。</p>}
    </form>
  );
}
