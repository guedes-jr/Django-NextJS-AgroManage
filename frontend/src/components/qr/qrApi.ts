import { apiClient } from "@/services/api";

export type QrKind = "tank" | "asset" | "batch";
export type QrLabel = { id: string; kind: QrKind; object_id: string; label: string; status: "active" | "revoked"; farm: { id: string; name: string }; url: string; created_at: string; revoked_at: string | null; revoke_reason: string };
export type QrTarget = QrLabel & { name: string; actions: ("tank_temperature" | "inspection")[]; production: string | null };
export type InspectionResult = "ok" | "attention" | "failure";
export type Inspection = { id: string; date: string; result: InspectionResult; result_display: string; notes: string; created_by: string | null };

/** Backend apps/farms/qr.py (plan section 13); the same contract feeds the mobile scanner. */
export const qrApi = {
  labels: (params: { kind?: QrKind; status?: string }) => apiClient.get<{ results: QrLabel[] }>("/farms/qr-labels/", { params }).then(({ data }) => data.results),
  issue: (kind: QrKind, objectId: string) => apiClient.post<QrLabel>("/farms/qr-labels/", { kind, object_id: objectId }).then(({ data }) => data),
  revoke: (id: string, reason: string) => apiClient.post<QrLabel>(`/farms/qr-labels/${id}/revoke/`, { reason }).then(({ data }) => data),
  replace: (id: string) => apiClient.post<QrLabel>(`/farms/qr-labels/${id}/replace/`).then(({ data }) => data),
  svg: (id: string) => apiClient.get<string>(`/farms/qr-labels/${id}/qr.svg`, { responseType: "text" }).then(({ data }) => data),
  resolve: (token: string) => apiClient.get<QrTarget>(`/farms/qr/${encodeURIComponent(token)}/`).then(({ data }) => data),
  inspect: (payload: { kind: "asset" | "batch"; object_id: string; result: InspectionResult; notes: string; date: string; qr_label?: string; request_key: string }) =>
    apiClient.post<Inspection>("/farms/inspections/", payload).then(({ data }) => data),
  inspections: (kind: "asset" | "batch", objectId: string) => apiClient.get<{ results: Inspection[] }>("/farms/inspections/", { params: { kind, object_id: objectId } }).then(({ data }) => data.results),
};

export function errorStatus(error: unknown): number | null {
  return (error as { response?: { status?: number } })?.response?.status ?? null;
}

export function errorDetail(error: unknown): string | null {
  const data = (error as { response?: { data?: Record<string, unknown> } })?.response?.data;
  if (!data) return null;
  const value = data.detail ?? Object.values(data)[0];
  return Array.isArray(value) ? String(value[0]) : value ? String(value) : null;
}
