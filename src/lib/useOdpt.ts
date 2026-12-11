import { useEffect, useMemo, useState } from "react";
import { demoDataset, demoExtras, demoFare, demoTimetables } from "../demo/demoData";
import type { PlatformExtra } from "./manual";
import type { FareLookup } from "./fare";
import {
  DataMissingError,
  loadDataset,
  loadFareFrom,
  loadMeta,
  loadTrainTimetables,
  type Calendar,
  type DataMeta,
  type OdptDataset,
} from "./odpt";
import type { OdptTrainTimetable } from "./odptTypes";

export interface OdptState {
  ds?: OdptDataset;
  meta?: DataMeta;
  loading: boolean;
  error?: string;
  /** 同梱データがまだ用意されていない（公開前・取得失敗） */
  missing: boolean;
  /** デモ表示中（架空データ） */
  demo: boolean;
  loadTimetables: (railway: string, calendar: Calendar) => Promise<OdptTrainTimetable[]>;
  fareLookup: FareLookup;
  /** 番線・開くドア・先頭号車の補足（デモのみ。実データでは手入力を使う） */
  extras: PlatformExtra[];
}

/** アプリに同梱したオープンデータ（またはデモの架空データ）を読み込む */
export function useOdpt(demo: boolean): OdptState {
  const [state, setState] = useState<{ ds?: OdptDataset; meta?: DataMeta; loading: boolean; error?: string; missing: boolean }>({
    loading: !demo,
    missing: false,
  });

  useEffect(() => {
    if (demo) {
      setState({ ds: demoDataset(), loading: false, missing: false });
      return;
    }
    let alive = true;
    setState({ loading: true, missing: false });
    Promise.all([loadDataset(), loadMeta()])
      .then(([ds, meta]) => alive && setState({ ds, meta, loading: false, missing: false }))
      .catch((e: Error) =>
        alive &&
        setState(
          e instanceof DataMissingError ? { loading: false, missing: true } : { loading: false, missing: false, error: e.message },
        ),
      );
    return () => {
      alive = false;
    };
  }, [demo]);

  const loadTimetables = useMemo(
    () => (demo ? async (railway: string) => demoTimetables(railway) : (railway: string, calendar: Calendar) => loadTrainTimetables(railway, calendar)),
    [demo],
  );

  const fareLookup = useMemo<FareLookup>(
    () =>
      demo
        ? async (seg) => demoFare(seg.fromId, seg.toId)
        : async (seg) => {
            try {
              return await loadFareFrom(seg.fromId, seg.toId);
            } catch {
              return undefined; // 運賃が取れなくても経路は表示する
            }
          },
    [demo],
  );

  const extras = useMemo(() => (demo ? demoExtras() : []), [demo]);

  return { ...state, demo, loadTimetables, fareLookup, extras };
}
