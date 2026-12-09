# train_elv — エレベーター号車ナビ

電車の **何号車に乗るとホームのエレベーターに近いか** と、**乗換経路（時刻・路線）** をまとめて確認できるWebアプリです。スマホのブラウザで使う想定です。

## できること

| タブ | 内容 |
| --- | --- |
| 🚃 乗換検索 | 出発駅・到着駅・日時で経路を検索。各乗車区間の **降車駅でエレベーターに近い号車** を、行き先から方面を判定して表示します。 |
| 🛗 駅の号車 | 駅名を入れると、路線・方面ごとにエレベーターに近い号車（と号車ごとの設備）を表示します。 |
| ✏️ 手入力 | ODPTにデータがない駅（JR・私鉄など）の号車を自分で登録。端末に保存され、JSONで書き出し/読み込みできます。 |
| ⚙️ 設定 | APIキーを登録（端末のブラウザにのみ保存）。 |

## データ源と利用条件

| 用途 | データ源 | 費用・条件 |
| --- | --- | --- |
| 号車ごとのエレベーター位置 | [公共交通オープンデータセンター（ODPT）](https://developer.odpt.org/) API v4 の `odpt:StationFacility`（`odpt:platformInformation` の `carNumber` と `barrierfreeFacility`） | 開発者登録は無料。既定では東京メトロ・都営を取得。出典表示が必要。 |
| 乗換検索（アプリ内に表示） | [駅すぱあとAPI](https://api-info.ekispert.com/plan/) `search/course/extreme` | 評価版・有料プランのキーが必要。 |
| 乗換検索（結果ページへ） | 駅すぱあとAPI フリープラン `search/course/light` | 無料。結果は駅すぱあと for Web のページで表示。 |
| キー未設定時 | Yahoo!乗換案内へのリンク | 無料。 |

JR東日本や一部私鉄の時刻表データもODPTにありますが、2026年12月時点では「公共交通オープンデータチャレンジ限定ライセンス」（コンテスト期間限定）のため使っていません。号車データがない駅は「手入力」で補えます。

## 開発

```bash
npm install
npm run dev      # 開発サーバー
npm test         # テスト（vitest）
npm run build    # 型チェック + 本番ビルド（dist/）
```

`main` にマージすると `.github/workflows/pages.yml` で GitHub Pages に公開されます（Settings > Pages の Source を「GitHub Actions」にしてください）。

## 構成

- `src/lib/odpt.ts` … ODPT APIの取得・駅名検索・路線/方面の照合
- `src/lib/carPosition.ts` … 駅施設情報から「方面ごとのエレベーター号車」を組み立てる
- `src/lib/ekispert.ts` … 駅すぱあとAPIの経路探索・Yahoo!乗換案内URL
- `src/lib/guides.ts` … 経路の各区間に号車情報を結びつける
- `src/lib/manual.ts` … 手入力データ
- `src/components/` … 画面

## 注意

データの正確性・最新性は保証されません。駅の改良工事などで変わることがあるため、現地の案内も確認してください。
