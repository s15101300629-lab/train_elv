import { DEFAULT_OPERATORS } from "./odpt";

export interface Settings {
  odptKey: string;
  odptOperators: string[];
}

const KEY = "train-elv:settings";

export const defaultSettings: Settings = {
  odptKey: "",
  odptOperators: DEFAULT_OPERATORS,
};

export function loadSettings(storage: Pick<Storage, "getItem"> = localStorage): Settings {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return { ...defaultSettings };
    const { odptKey, odptOperators } = JSON.parse(raw);
    return {
      odptKey: typeof odptKey === "string" ? odptKey : "",
      odptOperators: Array.isArray(odptOperators) && odptOperators.length ? odptOperators : DEFAULT_OPERATORS,
    };
  } catch {
    return { ...defaultSettings };
  }
}

export function saveSettings(s: Settings, storage: Pick<Storage, "setItem"> = localStorage) {
  storage.setItem(KEY, JSON.stringify(s));
}
