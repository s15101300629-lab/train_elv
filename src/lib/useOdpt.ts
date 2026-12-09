import { useEffect, useState } from "react";
import { loadDataset, type OdptDataset } from "./odpt";
import type { Settings } from "./settings";

export interface OdptState {
  ds?: OdptDataset;
  loading: boolean;
  error?: string;
}

export function useOdpt(settings: Settings): OdptState {
  const [state, setState] = useState<OdptState>({ loading: false });
  const { odptKey, odptOperators } = settings;
  useEffect(() => {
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
  }, [odptKey, odptOperators.join(",")]);
  return state;
}
