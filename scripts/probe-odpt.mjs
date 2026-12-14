#!/usr/bin/env node
// ODPT のどのデータにアクセスできるか・各データのライセンスを確認するための調査用スクリプト（CIで実行）。
// アクセストークン（ODPT_CONSUMER_KEY）は表示しない。件数・HTTPステータス・ライセンス名だけを出す。
const key = process.env.ODPT_CONSUMER_KEY;
const ENDPOINTS = {
  standard: "https://api.odpt.org/api/v4",
  challenge: "https://api-challenge.odpt.org/api/v4",
};
const OPERATORS = ["TokyoMetro", "JR-East", "Tokyu", "Odakyu", "Keio", "Seibu", "Tobu", "Keikyu", "Keisei", "TWR", "Yurikamome", "TokyoMonorail", "Sotetsu", "MIR", "SaitamaRailway", "ToyoRapid", "Hokuso"];
const TYPES = ["odpt:Station", "odpt:Railway", "odpt:StationFacility", "odpt:TrainTimetable", "odpt:StationTimetable", "odpt:RailwayFare", "odpt:PassengerSurvey"];

async function get(base, path) {
  const url = `${base}/${path}${path.includes("?") ? "&" : "?"}acl:consumerKey=${encodeURIComponent(key)}`;
  try {
    const res = await fetch(url);
    if (!res.ok) return { status: res.status };
    const j = await res.json();
    return { status: res.status, body: j };
  } catch (e) {
    return { status: "error " + String(e.message).split(key).join("***") };
  }
}

if (!key) {
  console.log("ODPT_CONSUMER_KEY が設定されていません");
} else {
  for (const [name, base] of Object.entries(ENDPOINTS)) {
    console.log(`\n===== ${name} (${base}) =====`);
    for (const op of OPERATORS) {
      const cells = [];
      for (const type of TYPES) {
        const param = type === "odpt:TrainTimetable" || type === "odpt:StationTimetable" ? "odpt:operator" : "odpt:operator";
        const r = await get(base, `${type}?${param}=odpt.Operator:${op}`);
        let v = r.body ? (Array.isArray(r.body) ? r.body.length : "obj") : `HTTP ${r.status}`;
        if (type === "odpt:StationFacility" && Array.isArray(r.body)) {
          const pi = r.body.reduce((n, f) => n + (f["odpt:platformInformation"]?.length ?? 0), 0);
          const withCar = r.body.reduce((n, f) => n + (f["odpt:platformInformation"] ?? []).filter((p) => typeof p["odpt:carNumber"] === "number").length, 0);
          const elev = r.body.reduce((n, f) => n + (f["odpt:barrierfreeFacility"] ?? []).filter((b) => /Elevator/.test(b["@type"] ?? b["owl:sameAs"] ?? "")).length, 0);
          v += ` (platformInfo ${pi}, withCar ${withCar}, elevators ${elev})`;
        }
        cells.push(`${type.replace("odpt:", "")}=${v}`);
      }
      console.log(`${op}: ${cells.join(" | ")}`);
    }
  }
  // 号車情報のサンプル（JR東日本・東京メトロ）
  for (const [name, base] of Object.entries(ENDPOINTS)) {
    for (const op of ["JR-East", "TokyoMetro"]) {
      const r = await get(base, `odpt:StationFacility?odpt:operator=odpt.Operator:${op}`);
      if (!Array.isArray(r.body)) continue;
      const f = r.body.find((x) => (x["odpt:platformInformation"] ?? []).some((p) => typeof p["odpt:carNumber"] === "number"));
      if (!f) continue;
      const pi = f["odpt:platformInformation"].filter((p) => (p["odpt:barrierfreeFacility"] ?? []).some((id) => /Elevator/.test(id))).slice(0, 3);
      console.log(`\n[sample ${name} ${op}] ${f["owl:sameAs"]}`);
      console.log(JSON.stringify(pi).slice(0, 1500));
      console.log(JSON.stringify((f["odpt:barrierfreeFacility"] ?? []).filter((b) => /Elevator/.test(b["@type"] ?? "")).slice(0, 2)).slice(0, 1500));
    }
  }
}

// データカタログ（CKAN）に載っているライセンス（キー不要）
console.log("\n===== CKAN licenses =====");
for (const org of ["tokyometro", "jr-east", "tokyu", "odakyu", "keio", "seibu", "tobu", "keikyu", "keisei", "twr", "yurikamome", "toei"]) {
  try {
    const res = await fetch(`https://ckan.odpt.org/api/3/action/package_search?fq=organization:${org}&rows=50`);
    if (!res.ok) { console.log(org, "HTTP", res.status); continue; }
    const j = await res.json();
    for (const p of j.result?.results ?? []) console.log(`${org}: ${p.title} | ${p.license_title ?? p.license_id}`);
  } catch (e) {
    console.log(org, "error", e.message);
  }
}
