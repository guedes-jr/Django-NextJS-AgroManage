import { isAxiosError } from "axios";
import api from "./api";
import { matchesDairyOutboxUser } from "./dairyOutboxScope";

const routes = {
  cattle: "/livestock/cattle/animals/",
  group: "/livestock/batches/bulk_create_batches/",
  task: "/tasks/",
  health: "/livestock/health/records/",
  vet: "/veterinary/procedures/",
  feeding: "/livestock/cattle/dairy-feeding/",
  sale: "/livestock/cattle/dairy-sales/",
  finance: "/finance/transactions/",
  stock: "/inventory/movimentacoes/",
  irrigation: "/crops/irrigations/",
} as const;
type Kind = keyof typeof routes | "weight" | "vetQuick" | "vaccination";
type Payload = Record<string, unknown> | Record<string, unknown>[];
type Entry = { key: string; kind: Kind; payload: Payload; created: number; rejected?: number };
export const REGISTRATION_OUTBOX_CHANGED = "fazenda-mais:registration-queue";
export const REGISTRATION_OUTBOX_SYNCED = "fazenda-mais:registration-synced";
const base = (scope: string) => `fazenda-mais:registration:v1:${scope}:`;
const storageKey = (scope: string, entry: Entry) => base(scope) + entry.key;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function target(entry: Entry) {
  if (entry.kind === "vetQuick" || entry.kind === "vaccination") {
    if (Array.isArray(entry.payload)) throw new Error("invalid animal");
    const { animal, ...payload } = entry.payload;
    if (typeof animal !== "string" || !uuid.test(animal)) throw new Error("invalid animal");
    const path = entry.kind === "vetQuick" ? `/veterinary/animals/${animal}/quick/` : `/livestock/cattle/animals/${animal}/register-vaccination/`;
    return { path, payload };
  }
  if (entry.kind !== "weight") return { path: routes[entry.kind], payload: entry.payload };
  if (Array.isArray(entry.payload)) throw new Error("invalid weighing");
  const { resource, id, ...payload } = entry.payload;
  if ((resource !== "animals" && resource !== "batches") || typeof id !== "string" || !uuid.test(id)) {
    throw new Error("invalid weighing target");
  }
  return { path: `/livestock/cattle/${resource}/${id}/register-weight/`, payload };
}
async function confirmCapability(scope: string) {
  const { data } = await api.get<{ version: number }>("/livestock/animals/registration-sync/", { dairyQueueScope: scope });
  if (data.version !== 1) throw new Error("unsupported registration sync");
}

export function registrationEntries(storage: Storage, scope: string): Entry[] {
  return Object.keys(storage).filter(key => key.startsWith(base(scope))).flatMap(key => {
    try {
      const entry = JSON.parse(storage.getItem(key) ?? "null") as Entry | null;
      return entry && (entry.kind === "weight" || entry.kind === "vetQuick" || entry.kind === "vaccination" || Object.hasOwn(routes, entry.kind)) && storageKey(scope, entry) === key ? [entry] : [];
    } catch { return []; }
  }).sort((a, b) => a.created - b.created);
}

export function discardRegistration(storage: Storage, scope: string, entry: Entry) {
  storage.removeItem(storageKey(scope, entry));
}

export async function sendRegistration<T = unknown>(storage: Storage, scope: string, entry: Entry) {
  if (!matchesDairyOutboxUser(storage, scope)) return { status: "queued" } as const;
  try { await confirmCapability(scope); } catch { return { status: "queued" } as const; }
  try {
    const { path, payload } = target(entry);
    const response = await api.post(path, entry.kind === "weight" ? { ...payload, request_key: entry.key } : payload, {
      dairyQueueScope: scope, headers: { "Idempotency-Key": entry.key },
    });
    const command = Array.isArray(payload) ? undefined : payload;
    const confirmed = entry.kind === "weight"
      ? typeof response.data?.id === "string" && uuid.test(response.data.id) && (response.status === 201 || response.data.replayed === true)
      : entry.kind === "feeding"
      ? response.data?.saved === true && response.data?.mode === "feeding"
        && response.data.request_key === command?.request_key && response.data.farm === command?.farm
      : response.status === 201 && response.headers["idempotency-key"] === entry.key;
    if (!confirmed) return { status: "queued" } as const;
    discardRegistration(storage, scope, entry);
    return { status: "sent", data: response.data as T } as const;
  } catch (error) {
    const rejected = isAxiosError(error) ? error.response?.status : undefined;
    if (rejected && [400, 403, 404, 409, 422].includes(rejected)) {
      if (storage.getItem(storageKey(scope, entry))) storage.setItem(storageKey(scope, entry), JSON.stringify({ ...entry, rejected }));
      return { status: "rejected", error } as const;
    }
    return { status: "queued" } as const;
  }
}

export async function submitWorkspaceOperation<T = unknown>(scope: string | null, kind: Kind, payload: Payload) {
  const providedKey = !Array.isArray(payload) && (kind === "feeding" || kind === "sale") ? payload.request_key : undefined;
  const entry: Entry = { kind, payload, key: typeof providedKey === "string" ? providedKey : crypto.randomUUID(), created: Date.now() };
  const endpoint = target(entry);
  if (!scope) {
    if (!navigator.onLine) throw new Error("Este cadastro precisa de uma sessão ativa para ser guardado.");
    const response = await api.post<T>(endpoint.path, endpoint.payload);
    return { status: "sent", data: response.data } as const;
  }
  const storage = window.localStorage;
  if (!matchesDairyOutboxUser(storage, scope)) throw new Error("A sessão mudou. Reabra o cadastro para continuar.");
  const existing = registrationEntries(storage, scope).find(entry => entry.kind === kind && JSON.stringify(entry.payload) === JSON.stringify(payload));
  if (existing) return { status: "queued" } as const;
  storage.setItem(storageKey(scope, entry), JSON.stringify(entry));
  const result = navigator.onLine ? await sendRegistration<T>(storage, scope, entry) : { status: "queued" } as const;
  if (result.status === "rejected") discardRegistration(storage, scope, entry);
  window.dispatchEvent(new Event(REGISTRATION_OUTBOX_CHANGED));
  if (result.status === "rejected") throw result.error;
  return result;
}

export async function registerOrQueue(scope: string | null, kind: Kind, payload: Payload) {
  return (await submitWorkspaceOperation(scope, kind, payload)).status;
}
