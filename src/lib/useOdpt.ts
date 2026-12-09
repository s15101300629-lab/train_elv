import { useEffect, useMemo, useState } from "react";
import { demoDataset, demoExtras, demoFare, demoTimetables } from "../demo/demoData";
import type { PlatformExtra } from "./manual";
import type { FareLookup } from "./fare";
import { loadDataset, loadFaresFrom, loadTrainTimetables, type Calendar, type OdptDataset } from "./odpt";
import type { OdptTrainTimetable } from "./odptTypes";
import type { Settings } from "./settings";

export interface OdptState {
  ds?: OdptDataset;
  loading: boolean;
  error?: string;
  /** デモ表示中（架空データ） */
  demo: boolean;
  loadTimetables: (railway: string, calendar: Calendar) => Promise<OdptTrainTimetable[]>;
  fareLookup: FareLookup;
  /** 番線・開くドア・先頭号車の補足（デモのみ。実データでは手入力を使う） */
  extras: PlatformExtra[];
}

export function useOdpt(settings: Settings, demo: boolean): OdptState {
  const [state, setState] = useState<{ ds?: OdptDataset; loading: boolean; error?: string }>({ loading: false });
  const { odptKey, odptOperators } = settings;
  const useDemo = demo && !odptKey;
  const opsKey = odptOperators.join(",");

  useEffect(() => {
    if (useDemo) {
      setState({ ds: demoDataset(), loading: false });
      return;
    }
    if (!odptKey) {
      setState({ loading: false });
      return;
    }
    let alive = true;
    setState({ loading: true });
    loadDataset({ consumerKey: odptKey, operators: odptOperators })
      .then((ds) => alive && setState({ ds, loading: false }))
      .catch((e: Error) => alive && setState({ loading: false, error: e.message }));
    return () => {
      alive = false;
    };
  }, [odptKey, opsKey, useDemo]);

  const loadTimetables = useMemo(
    () =>
      useDemo
        ? async (railway: string) => demoTimetables(railway)
        : (railway: string, calendar: Calendar) =>
            loadTrainTimetables({ consumerKey: odptKey, operators: odptOperators }, railway, calendar),
    [useDemo, odptKey, opsKey],
  );

  const fareLookup = useMemo<FareLookup>(
    () =>
      useDemo
        ? async (seg) => demoFare(seg.fromId, seg.toId)
        : async (seg) => {
            try {
              const fares = await loadFaresFrom({ consumerKey: odptKey, operators: odptOperators }, seg.operator, seg.fromId);
              const hit = fares.find((f) => f["odpt:fromStation"] === seg.fromId && f["odpt:toStation"] === seg.toId);
              return hit?.["odpt:icCardFare"] ?? hit?.["odpt:ticketFare"];
            } catch {
              return undefined; // 運賃が取れなくても経路は表示する
            }
          },
    [useDemo, odptKey, opsKey],
  );

  const extras = useMemo(() => (useDemo ? demoExtras() : []), [useDemo]);

  return { ...state, demo: useDemo, loadTimetables, fareLookup, extras };
}
