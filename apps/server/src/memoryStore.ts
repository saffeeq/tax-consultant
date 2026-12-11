import { APPS, type App, type AppVersion, type NewUser, type RulePackRow, type Stats, type Store, type User, type UserListItem, type UserSort } from "./types.js";

const DAY = 86400000;

/** In-memory store for tests and local development. */
export class MemoryStore implements Store {
  users: User[] = [];
  resets: { userId: number; tokenHash: string; expiresAt: Date; usedAt: Date | null }[] = [];
  usage: { userId: number; app: App; version: string | null; lastSeenAt: Date }[] = [];
  packs: (RulePackRow & { publishedBy: number })[] = [];
  versions = new Map<string, AppVersion>();
  now = () => new Date();

  async findUserByEmail(email: string) {
    return this.users.find((u) => u.email === email) ?? null;
  }
  async findUserById(id: number) {
    return this.users.find((u) => u.id === id) ?? null;
  }
  async createUser(u: NewUser) {
    if (this.users.some((x) => x.email === u.email)) throw Object.assign(new Error("duplicate"), { code: "ER_DUP_ENTRY" });
    const user: User = { ...u, id: this.users.length + 1, disabled: false, createdAt: this.now(), lastSeenAt: null };
    this.users.push(user);
    return user;
  }
  async setPassword(userId: number, passwordHash: string) {
    const u = await this.findUserById(userId);
    if (u) u.passwordHash = passwordHash;
  }
  async setDisabled(userId: number, disabled: boolean) {
    const u = await this.findUserById(userId);
    if (u) u.disabled = disabled;
  }
  async recordUsage(userId: number, app: App, version: string | null) {
    const now = this.now();
    const u = await this.findUserById(userId);
    if (u) u.lastSeenAt = now;
    const row = this.usage.find((r) => r.userId === userId && r.app === app);
    if (row) Object.assign(row, { version, lastSeenAt: now });
    else this.usage.push({ userId, app, version, lastSeenAt: now });
  }
  async createReset(userId: number, tokenHash: string, expiresAt: Date) {
    this.resets.push({ userId, tokenHash, expiresAt, usedAt: null });
  }
  async consumeReset(tokenHash: string, now: Date) {
    const r = this.resets.find((x) => x.tokenHash === tokenHash);
    if (!r || r.usedAt || r.expiresAt <= now) return null;
    r.usedAt = now;
    return r.userId;
  }
  async stats(now: Date): Promise<Stats> {
    const byApp = Object.fromEntries(APPS.map((a) => [a, new Set(this.usage.filter((r) => r.app === a).map((r) => r.userId)).size])) as Record<App, number>;
    const states = new Map<string, number>();
    for (const u of this.users) states.set(u.state ?? "Not given", (states.get(u.state ?? "Not given") ?? 0) + 1);
    return {
      totalUsers: this.users.length,
      disabledUsers: this.users.filter((u) => u.disabled).length,
      newLast7Days: this.users.filter((u) => now.getTime() - u.createdAt.getTime() < 7 * DAY).length,
      activeLast30Days: this.users.filter((u) => u.lastSeenAt && now.getTime() - u.lastSeenAt.getTime() < 30 * DAY).length,
      byApp,
      byState: [...states].map(([state, users]) => ({ state, users })).sort((a, b) => b.users - a.users),
    };
  }
  async listUsers(search: string, limit: number, offset: number, sort: UserSort = "new") {
    const q = search.toLowerCase();
    const all = this.users.filter((u) => !q || [u.name, u.email, u.office ?? ""].some((s) => s.toLowerCase().includes(q)));
    const t = (d: Date | null) => d?.getTime() ?? -Infinity;
    all.sort((a, b) => (sort === "seen" ? t(b.lastSeenAt) - t(a.lastSeenAt) : 0) || t(b.createdAt) - t(a.createdAt) || b.id - a.id);
    const users: UserListItem[] = all.slice(offset, offset + limit).map((u) => ({
      id: u.id, name: u.name, email: u.email, office: u.office, state: u.state, role: u.role, disabled: u.disabled,
      createdAt: u.createdAt, lastSeenAt: u.lastSeenAt, apps: this.usage.filter((r) => r.userId === u.id).map((r) => r.app),
    }));
    return { total: all.length, users };
  }
  async publishRulePack(p: { rulesVersion: string; schemaVersion: number; body: string; publishedBy: number }) {
    if (this.packs.some((x) => x.rulesVersion === p.rulesVersion)) throw Object.assign(new Error("duplicate"), { code: "ER_DUP_ENTRY" });
    this.packs.push({ ...p, publishedAt: this.now() });
  }
  async latestRulePack() {
    return this.packs.at(-1) ?? null;
  }
  async listRulePacks() {
    return this.packs.map(({ rulesVersion, schemaVersion, publishedAt }) => ({ rulesVersion, schemaVersion, publishedAt })).reverse();
  }
  async withdrawRulePack(rulesVersion: string) {
    const before = this.packs.length;
    this.packs = this.packs.filter((x) => x.rulesVersion !== rulesVersion);
    return this.packs.length < before;
  }
  async getAppVersions() {
    return [...this.versions.values()];
  }
  async setAppVersion(v: AppVersion) {
    this.versions.set(v.platform, v);
  }
}
