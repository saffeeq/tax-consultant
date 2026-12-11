// Talks to the login server. The web app is served from the same address, so paths are relative;
// the desktop app calls tax.keralaservice.org (see platform.ts).
import { APP_KIND, platformFetch, SERVER_URL } from "./platform";

const BASE = SERVER_URL;

export interface SessionUser {
  id: number;
  name: string;
  email: string;
  office: string | null;
  state: string | null;
  role: "user" | "admin";
}

async function call<T>(path: string, body?: unknown, token?: string | null, method?: string): Promise<T> {
  let res: Response;
  try {
    res = await platformFetch(`${BASE}/api${path}`, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  } catch {
    throw Object.assign(new Error("Could not reach the server. Check your internet connection."), { status: 0 });
  }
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
  /** The server hands out a fresh token on each check, so an office that opens the app at least monthly stays signed in. */
  renew(token: string) {
    localStorage.setItem(KEY_T, token);
  },
  clear() {
    localStorage.removeItem(KEY_T);
    localStorage.removeItem(KEY_U);
  },
};

export const APP_VERSION = __APP_VERSION__;

export const auth = {
  login: (email: string, password: string) =>
    call<{ token: string; user: SessionUser }>("/auth/login", { email, password, app: APP_KIND, appVersion: APP_VERSION }),
  signup: (d: { name: string; email: string; password: string; office: string; state: string }) =>
    call<{ token: string; user: SessionUser }>("/auth/signup", { ...d, app: APP_KIND, appVersion: APP_VERSION }),
  forgot: (email: string) => call<{ message: string }>("/auth/forgot", { email }),
  /** Records use and returns the latest rule pack version. Fails quietly when offline. */
  ping: (token: string) => call<{ rulesVersion: string | null; token?: string }>("/ping", { app: APP_KIND, appVersion: APP_VERSION }, token),
  latestRules: () => call<unknown>("/rules/latest"),
};

export interface PublishedPack {
  rulesVersion: string;
  schemaVersion: number;
  publishedAt: string;
}

export type AppName = "web" | "desktop" | "android" | "ios";

export interface UserStats {
  totalUsers: number;
  disabledUsers: number;
  newLast7Days: number;
  activeLast30Days: number;
  byApp: Partial<Record<AppName, number>>;
  byState: { state: string; users: number }[];
}

export interface AdminUser {
  id: number;
  name: string;
  email: string;
  office: string | null;
  state: string | null;
  role: string;
  disabled: boolean;
  createdAt: string;
  lastSeenAt: string | null;
  apps: AppName[];
}

export const admin = {
  stats: (token: string) => call<UserStats>("/admin/stats", undefined, token),
  users: (token: string, q: { search: string; sort: "seen" | "new"; limit: number; offset: number }) =>
    call<{ total: number; users: AdminUser[] }>(
      `/admin/users?${new URLSearchParams({ search: q.search, sort: q.sort, limit: String(q.limit), offset: String(q.offset) })}`,
      undefined,
      token,
    ),
  setDisabled: (token: string, id: number, disabled: boolean) => call<unknown>(`/admin/users/${id}/disabled`, { disabled }, token),
  listRules: (token: string) => call<{ packs: PublishedPack[] }>("/admin/rules", undefined, token),
  publishRules: (token: string, pack: unknown) => call<{ rulesVersion: string }>("/admin/rules", pack, token),
  withdrawRules: (token: string, version: string) =>
    call<{ current: string | null }>(`/admin/rules/${encodeURIComponent(version)}`, undefined, token, "DELETE"),
};
