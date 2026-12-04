// Local scope for queued writes. The API still authenticates the JWT and checks the farm.
export function dairyOutboxUser(storage: Storage): string | null {
  try {
    if (storage.getItem("support_access_token")) return null;
    const identity = storage.getItem("access_token")?.split(".")[1];
    if (!identity) return null;
    const { user_id } = JSON.parse(atob(identity.replace(/-/g, "+").replace(/_/g, "/")));
    const user = JSON.parse(storage.getItem("user") ?? "null");
    return typeof user_id === "string" && user?.id === user_id ? user_id : null;
  } catch {
    return null;
  }
}

export function dairyOutboxScope(storage: Storage, organizationId: string): string | null {
  const user = dairyOutboxUser(storage);
  return user && organizationId ? JSON.stringify([user, organizationId]) : null;
}

export function matchesDairyOutboxUser(storage: Storage, scope: string) {
  const user = dairyOutboxUser(storage);
  return user !== null && user === JSON.parse(scope)[0];
}
