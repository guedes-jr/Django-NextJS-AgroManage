import { isAxiosError } from "axios";
import { dairyWorksheetService, isDairyReceipt, type DairyWorksheetCommand } from "./dairyWorksheetService";
import { matchesDairyOutboxUser } from "./dairyOutboxScope";

export const DAIRY_OUTBOX_EVENT = "fazenda-mais:dairy-outbox";
export const DAIRY_OUTBOX_SYNCED = "fazenda-mais:dairy-outbox-synced";
const prefix = "fazenda-mais:dairy-outbox:v1:";

type Entry = { command: DairyWorksheetCommand; created: number; rejected?: number };
const scopePrefix = (scope: string) => prefix + scope + ":";
const entryKey = (scope: string, key: string) => scopePrefix(scope) + key;

export function dairyEntries(storage: Storage, scope: string): Entry[] {
  const entries: Entry[] = [];
  for (const key of Object.keys(storage)) {
    if (!key.startsWith(scopePrefix(scope))) continue;
    try {
      const entry = JSON.parse(storage.getItem(key) ?? "null") as Entry | null;
      if (entry?.command.request_key && key === entryKey(scope, entry.command.request_key)) entries.push(entry);
    } catch { /* A corrupt entry must not prevent valid entries from syncing. */ }
  }
  return entries.sort((a, b) => a.created - b.created);
}

export function queueDairy(storage: Storage, scope: string, command: DairyWorksheetCommand) {
  const key = entryKey(scope, command.request_key);
  if (storage.getItem(key) !== null) return;
  const sameRecord = dairyEntries(storage, scope).some(({ command: pending }) => pending.farm === command.farm
    && pending.date === command.date && (pending.mode === "total" || command.mode === "total"
      || pending.rows?.some(row => command.rows?.some(other => other.animal === row.animal))));
  if (sameRecord) throw new Error("pending_operation");
  storage.setItem(key, JSON.stringify({ command, created: Date.now() }));
}

export function removeDairy(storage: Storage, scope: string, key: string) {
  storage.removeItem(entryKey(scope, key));
}

export async function sendDairyEntry(storage: Storage, scope: string, command: DairyWorksheetCommand) {
  if (!matchesDairyOutboxUser(storage, scope)) return { status: "pending" } as const;
  try {
    const receipt = await dairyWorksheetService.save(command, scope);
    if (!isDairyReceipt(receipt, command)) return { status: "pending" } as const;
    removeDairy(storage, scope, command.request_key);
    return { status: "sent", receipt } as const;
  } catch (error) {
    const status = isAxiosError(error) ? error.response?.status : undefined;
    if (status && [400, 403, 404, 409, 422].includes(status)) {
      const key = entryKey(scope, command.request_key);
      const existing = storage.getItem(key);
      if (existing) storage.setItem(key, JSON.stringify({ ...JSON.parse(existing), rejected: status }));
      return { status: "rejected", error } as const;
    }
    return { status: "pending" } as const;
  }
}
