import type { OrganizationAccess } from "./organizationAccess";
import { dairyOutboxUser } from "./dairyOutboxScope";

const MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const MAX_BYTES = 200_000;
const MAX_ENTRIES = 30;
const prefix = "fazenda-mais:offline-read:v1:";
type Profile = { id: string; language: string; access?: OrganizationAccess; confirmed: number };

function sessionKey(storage: Storage, now: number): string | null {
  try {
    const user = dairyOutboxUser(storage);
    const payload = storage.getItem("refresh_token")?.split(".")[1];
    if (!user || !payload) return null;
    const token = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    if (token.user_id !== user || typeof token.exp !== "number" || token.exp * 1000 <= now) return null;
    return prefix + user + ":" + token.exp + ":";
  } catch { return null; }
}

export function pwaProfile(storage: Storage, now = Date.now()): Profile | null {
  try {
    const key = sessionKey(storage, now);
    const profile = key ? JSON.parse(storage.getItem(key + "profile") ?? "null") as Profile | null : null;
    return profile?.id && profile.language && profile.confirmed <= now && now - profile.confirmed < MAX_AGE ? profile : null;
  } catch { return null; }
}

export function storePwaProfile(storage: Storage, data: { id: string; language: string }, now = Date.now()) {
  const key = sessionKey(storage, now);
  if (!key) return;
  try {
    const previous = pwaProfile(storage, now);
    storage.setItem(key + "profile", JSON.stringify({
      ...data, ...(previous?.id === data.id ? { access: previous.access } : {}), confirmed: now,
    }));
  } catch { /* Browser storage is optional for online use. */ }
}

export function storePwaAccess(storage: Storage, access: OrganizationAccess, now = Date.now()) {
  const key = sessionKey(storage, now);
  const profile = pwaProfile(storage, now);
  if (!profile || !key) return;
  try { storage.setItem(key + "profile", JSON.stringify({ ...profile, access })); } catch { /* Optional. */ }
}

const allowed = [
  /^\/farms\/$/,
  /^\/livestock\/cattle\/(?:dairy-worksheet|milk\/day-summary)\/$/,
  /^\/tasks\/(?:agenda-options|agenda)\/$/,
];

export function pwaReadKey(storage: Storage, url: string, now = Date.now()) {
  const session = sessionKey(storage, now);
  const profile = pwaProfile(storage, now);
  if (!session || !profile) return null;
  const parsed = new URL(url, "https://offline.invalid");
  const path = parsed.pathname.replace(/^\/api\/v1/, "");
  if (!allowed.some(pattern => pattern.test(path))) return null;
  parsed.searchParams.sort();
  return session + "entries:" + profile.id + ":" + parsed.origin + path + parsed.search;
}

export function clearPwaReads(storage: Storage) {
  const user = dairyOutboxUser(storage);
  if (!user) return;
  try {
    Object.keys(storage).filter(key => key.startsWith(prefix + user + ":")).forEach(key => storage.removeItem(key));
  } catch { /* Leave pending mutations untouched. */ }
}

export function storePwaRead(storage: Storage, key: string, value: unknown, now = Date.now()) {
  try {
    const payload = JSON.stringify({ value, saved: now });
    if (new TextEncoder().encode(payload).length > MAX_BYTES) return;
    const entries = Object.keys(storage).filter(name => name.startsWith(prefix) && name.includes(":entries:") && name !== key);
    if (entries.length >= MAX_ENTRIES) {
      const oldest = entries.sort((a, b) => {
        const time = (name: string) => {
          try { return Number(JSON.parse(storage.getItem(name) ?? "{}").saved) || 0; } catch { return 0; }
        };
        return time(a) - time(b);
      }).slice(0, entries.length - MAX_ENTRIES + 1);
      oldest.forEach(name => storage.removeItem(name));
    }
    storage.setItem(key, payload);
  } catch { /* A full cache must not affect requests or pending submissions. */ }
}

export function readPwaRead(storage: Storage, key: string, now = Date.now()) {
  try {
    const entry = JSON.parse(storage.getItem(key) ?? "null");
    return entry && entry.saved <= now && now - entry.saved < MAX_AGE ? entry.value : undefined;
  } catch { return undefined; }
}
