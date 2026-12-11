// Talks to the login server. The web app is served from the same address, so paths are relative.
const BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? "";

export interface SessionUser {
  id: number;
  name: string;
  email: string;
  office: string | null;
  state: string | null;
  role: "user" | "admin";
}

async function call<T>(path: string, body?: unknown, token?: string | null, method?: string): Promise<T> {
  const res = await fetch(`${BASE}/api${path}`, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error ?? "Could not reach the server. Check your internet connection."), { status: res.status });
  return data as T;
}

const KEY_T = "tc_token";
const KEY_U = "tc_user";

export const session = {
  token: () => localStorage.getItem(KEY_T),
  user: (): SessionUser | null => {
    try {
      return JSON.parse(localStorage.getItem(KEY_U) ?? "null");
    } catch {
      return null;
    }
  },
  save(d: { token: string; user: SessionUser }) {
    localStorage.setItem(KEY_T, d.token);
    localStorage.setItem(KEY_U, JSON.stringify(d.user));
  },
  clear() {
    localStorage.removeItem(KEY_T);
    localStorage.removeItem(KEY_U);
  },
};

export const APP_VERSION = "0.1.0";

export const auth = {
  login: (email: string, password: string) =>
    call<{ token: string; user: SessionUser }>("/auth/login", { email, password, app: "web", appVersion: APP_VERSION }),
  signup: (d: { name: string; email: string; password: string; office: string; state: string }) =>
    call<{ token: string; user: SessionUser }>("/auth/signup", { ...d, app: "web", appVersion: APP_VERSION }),
  forgot: (email: string) => call<{ message: string }>("/auth/forgot", { email }),
  /** Records use and returns the latest rule pack version. Fails quietly when offline. */
  ping: (token: string) => call<{ rulesVersion: string | null }>("/ping", { app: "web", appVersion: APP_VERSION }, token),
  latestRules: () => call<unknown>("/rules/latest"),
};

export interface PublishedPack {
  rulesVersion: string;
  schemaVersion: number;
  publishedAt: string;
}

export const admin = {
  listRules: (token: string) => call<{ packs: PublishedPack[] }>("/admin/rules", undefined, token),
  publishRules: (token: string, pack: unknown) => call<{ rulesVersion: string }>("/admin/rules", pack, token),
  withdrawRules: (token: string, version: string) =>
    call<{ current: string | null }>(`/admin/rules/${encodeURIComponent(version)}`, undefined, token, "DELETE"),
};
