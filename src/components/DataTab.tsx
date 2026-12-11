import type { OdptState } from "../lib/useOdpt";

function formatDate(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("ja-JP", { year: "numeric", month: "long", day: "numeric" });
}

/** 使っているデータの出典・ライセンス・対応範囲 */
export function DataTab({ odpt, onDemo, bundledCount }: { odpt: OdptState; onDemo: () => void; bundledCount: number }) {
  const meta = odpt.meta;
  const railways = odpt.ds && !odpt.demo ? [...odpt.ds.railways.values()] : [];
  return (
    <section>
      <div className="card">
        <h2>対応している路線</h2>
        {railways.length ? (
          <p>{railways.map((r) => r["odpt:railwayTitle"]?.ja ?? r["dc:title"]).filter(Boolean).join("・")}</p>
        ) : (
          <p className="hint">都営地下鉄（浅草線・三田線・新宿線・大江戸線）、都電荒川線、日暮里・舎人ライナー</p>
        )}
        <p className="hint">
          乗換検索は、ユーザ登録なしで自由に使えるオープンデータを公開している事業者の路線だけに対応しています。東京メトロ・JR・私鉄を含む経路は、Yahoo!乗換案内を開いて調べられます。
        </p>
        <p className="hint">
          号車ごとのエレベーター位置は、公開されているオープンデータに含まれていません。「手入力」タブで登録した号車と、アプリに同梱した号車（{bundledCount}件）を表示します。
        </p>
      </div>

      <div className="card">
        <h2>出典・ライセンス</h2>
        {(meta?.operators ?? []).map((o) => (
          <p key={o.id}>
            {o.name}：{o.attribution}（
            <a href={o.licenseUrl} target="_blank" rel="noreferrer">
              {o.license}
            </a>
            ）
            {o.catalogUrl && (
              <>
                {" "}
                <a href={o.catalogUrl} target="_blank" rel="noreferrer">
                  データカタログ
                </a>
              </>
            )}
          </p>
        ))}
        {!meta && (
          <p>
            東京都交通局・公共交通オープンデータ協議会（
            <a href="https://creativecommons.org/licenses/by/4.0/deed.ja" target="_blank" rel="noreferrer">
              CC BY 4.0
            </a>
            ）
          </p>
        )}
        <p className="hint">
          公共交通オープンデータセンターの公開API（ユーザ登録不要）から取得し、アプリ用に項目を絞って形式を変換しています。
          {meta && <>データ取得日：{formatDate(meta.fetchedAt)}。</>}
        </p>
      </div>

      {!odpt.demo && (
        <div className="card">
          <h2>デモ</h2>
          <p className="hint">架空の駅と時刻表で、号車表示や乗換検索の操作を試せます。</p>
          <button className="primary" onClick={onDemo}>
            デモで試す
          </button>
        </div>
      )}
    </section>
  );
}
