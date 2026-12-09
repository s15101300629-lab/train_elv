import { DEFAULT_OPERATORS } from "./odpt";

export interface Settings {
  odptKey: string;
  odptOperators: string[];
  ekispertKey: string;
  /** true: 評価版/有料キー（アプリ内に経路を表示）、false: フリープラン（結果ページURLのみ） */
  ekispertFullAccess: boolean;
}

const KEY = "train-elv:settings";

export const defaultSettings: Settings = {
  odptKey: "",
  odptOperators: DEFAULT_OPERATORS,
  ekispertKey: "",
  ekispertFullAccess: false,
};

export function loadSettings(storage: Pick<Storage, "getItem"> = localStorage): Settings {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return { ...defaultSettings };
    return { ...defaultSettings, ...JSON.parse(raw) };
  } catch {
    return { ...defaultSettings };
  }
}

export function saveSettings(s: Settings, storage: Pick<Storage, "setItem"> = localStorage) {
  storage.setItem(KEY, JSON.stringify(s));
}
