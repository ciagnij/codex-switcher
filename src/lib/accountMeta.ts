export type AccountTag = "personal" | "shared" | "work";

export interface AccountMeta {
  tag?: AccountTag;
  note?: string;
  pinned?: boolean;
}

export type AccountMetaMap = Record<string, AccountMeta>;

const STORAGE_KEY = "codex-switcher-account-meta:v1";

export const ACCOUNT_TAG_ORDER: Array<AccountTag | undefined> = [
  undefined,
  "personal",
  "shared",
  "work",
];

export const ACCOUNT_TAG_LABELS: Record<AccountTag, string> = {
  personal: "Personal",
  shared: "Shared",
  work: "Work",
};

export function readAccountMetaMap(): AccountMetaMap {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    return parsed as AccountMetaMap;
  } catch {
    return {};
  }
}

export function writeAccountMetaMap(map: AccountMetaMap): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

export function cycleAccountTag(current: AccountTag | undefined): AccountTag | undefined {
  const idx = ACCOUNT_TAG_ORDER.indexOf(current);
  return ACCOUNT_TAG_ORDER[(idx + 1) % ACCOUNT_TAG_ORDER.length];
}
