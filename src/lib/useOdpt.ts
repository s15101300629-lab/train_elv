import { useEffect, useMemo, useState } from "react";
import { demoDataset, demoTimetables } from "../demo/demoData";
import { loadDataset, loadTrainTimetables, type Calendar, type OdptDataset } from "./odpt";
import type { OdptTrainTimetable } from "./odptTypes";
import type { Settings } from "./settings";

export interface OdptState {
  ds?: OdptDataset;
  loading: boolean;
  error?: string;
  /** デモ表示中（架空データ） */
  demo: boolean;
  loadTimetables: (railway: string, calendar: Calendar) => Promise<OdptTrainTimetable[]>;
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

  return { ...state, demo: useDemo, loadTimetables };
}
