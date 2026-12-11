export type App = "web" | "desktop" | "android" | "ios";
export const APPS: App[] = ["web", "desktop", "android", "ios"];
export type Platform = "web" | "desktop-windows" | "desktop-linux" | "android" | "ios";
export const PLATFORMS: Platform[] = ["web", "desktop-windows", "desktop-linux", "android", "ios"];

export interface User {
  id: number;
  name: string;
  email: string;
  passwordHash: string;
  office: string | null;
  state: string | null;
  role: "user" | "admin";
  disabled: boolean;
  createdAt: Date;
  lastSeenAt: Date | null;
}

export interface NewUser {
  name: string;
  email: string;
  passwordHash: string;
  office: string | null;
  state: string | null;
  role: "user" | "admin";
}

export interface Stats {
  totalUsers: number;
  disabledUsers: number;
  newLast7Days: number;
  activeLast30Days: number;
  byApp: Record<App, number>;
  byState: { state: string; users: number }[];
}

/** "seen" = last used first, "new" = newest sign-up first. */
export type UserSort = "seen" | "new";

export interface UserListItem {
  id: number;
  name: string;
  email: string;
  office: string | null;
  state: string | null;
  role: string;
  disabled: boolean;
  createdAt: Date;
  lastSeenAt: Date | null;
  apps: App[];
}

export interface RulePackRow {
  rulesVersion: string;
  schemaVersion: number;
  body: string;
  publishedAt: Date;
}

export interface AppVersion {
  platform: Platform;
  latestVersion: string;
  minVersion: string | null;
  downloadUrl: string | null;
}

/** Storage used by the server. MySQL in production, memory in tests. */
export interface Store {
  findUserByEmail(email: string): Promise<User | null>;
  findUserById(id: number): Promise<User | null>;
  createUser(u: NewUser): Promise<User>;
  setPassword(userId: number, passwordHash: string): Promise<void>;
  setDisabled(userId: number, disabled: boolean): Promise<void>;
  recordUsage(userId: number, app: App, version: string | null): Promise<void>;
  createReset(userId: number, tokenHash: string, expiresAt: Date): Promise<void>;
  /** Returns the user id if the token is valid and unused, and marks it used. */
  consumeReset(tokenHash: string, now: Date): Promise<number | null>;
  stats(now: Date): Promise<Stats>;
  listUsers(search: string, limit: number, offset: number, sort?: UserSort): Promise<{ total: number; users: UserListItem[] }>;
  publishRulePack(p: { rulesVersion: string; schemaVersion: number; body: string; publishedBy: number }): Promise<void>;
  latestRulePack(): Promise<RulePackRow | null>;
  listRulePacks(): Promise<Omit<RulePackRow, "body">[]>;
  /** Removes a published pack so apps go back to the previous one. Returns false if it does not exist. */
  withdrawRulePack(rulesVersion: string): Promise<boolean>;
  getAppVersions(): Promise<AppVersion[]>;
  setAppVersion(v: AppVersion): Promise<void>;
}
