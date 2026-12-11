import mysql, { type Pool, type RowDataPacket } from "mysql2/promise";
import { APPS, type App, type AppVersion, type NewUser, type Platform, type Stats, type Store, type User, type UserSort } from "./types.js";

type Row = RowDataPacket & Record<string, any>;

const toUser = (r: Row): User => ({
  id: r.id, name: r.name, email: r.email, passwordHash: r.password_hash, office: r.office, state: r.state,
  role: r.role, disabled: !!r.disabled, createdAt: new Date(r.created_at), lastSeenAt: r.last_seen_at ? new Date(r.last_seen_at) : null,
});

export class MysqlStore implements Store {
  constructor(private pool: Pool) {}

  static fromUrl(url: string): MysqlStore {
    return new MysqlStore(mysql.createPool({ uri: url, connectionLimit: 5, timezone: "Z", dateStrings: false }));
  }

  private async rows(sql: string, params: unknown[] = []): Promise<Row[]> {
    const [rows] = await this.pool.query<Row[]>(sql, params);
    return rows;
  }

  async findUserByEmail(email: string) {
    const [r] = await this.rows("SELECT * FROM users WHERE email = ?", [email]);
    return r ? toUser(r) : null;
  }
  async findUserById(id: number) {
    const [r] = await this.rows("SELECT * FROM users WHERE id = ?", [id]);
    return r ? toUser(r) : null;
  }
  async createUser(u: NewUser) {
    const [res] = await this.pool.query<any>(
      "INSERT INTO users (name, email, password_hash, office, state, role) VALUES (?, ?, ?, ?, ?, ?)",
      [u.name, u.email, u.passwordHash, u.office, u.state, u.role],
    );
    return (await this.findUserById(res.insertId))!;
  }
  async setPassword(userId: number, passwordHash: string) {
    await this.pool.query("UPDATE users SET password_hash = ? WHERE id = ?", [passwordHash, userId]);
  }
  async setDisabled(userId: number, disabled: boolean) {
    await this.pool.query("UPDATE users SET disabled = ? WHERE id = ?", [disabled ? 1 : 0, userId]);
  }
  async recordUsage(userId: number, app: App, version: string | null) {
    await this.pool.query("UPDATE users SET last_seen_at = UTC_TIMESTAMP() WHERE id = ?", [userId]);
    await this.pool.query(
      `INSERT INTO app_usage (user_id, app, app_version, first_seen_at, last_seen_at) VALUES (?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())
       ON DUPLICATE KEY UPDATE app_version = VALUES(app_version), last_seen_at = UTC_TIMESTAMP()`,
      [userId, app, version],
    );
  }
  async createReset(userId: number, tokenHash: string, expiresAt: Date) {
    await this.pool.query("INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)", [userId, tokenHash, expiresAt]);
  }
  async consumeReset(tokenHash: string, now: Date) {
    const [r] = await this.rows("SELECT id, user_id FROM password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?", [tokenHash, now]);
    if (!r) return null;
    const [res] = await this.pool.query<any>("UPDATE password_resets SET used_at = ? WHERE id = ? AND used_at IS NULL", [now, r.id]);
    return res.affectedRows === 1 ? (r.user_id as number) : null;
  }
  async stats(now: Date): Promise<Stats> {
    const [t] = await this.rows(
      `SELECT COUNT(*) total, SUM(disabled) disabled,
              SUM(created_at > DATE_SUB(?, INTERVAL 7 DAY)) new7,
              SUM(last_seen_at > DATE_SUB(?, INTERVAL 30 DAY)) active30 FROM users`,
      [now, now],
    );
    const apps = await this.rows("SELECT app, COUNT(*) n FROM app_usage GROUP BY app");
    const states = await this.rows("SELECT COALESCE(state, 'Not given') state, COUNT(*) users FROM users GROUP BY state ORDER BY users DESC");
    const byApp = Object.fromEntries(APPS.map((a) => [a, Number(apps.find((r) => r.app === a)?.n ?? 0)])) as Record<App, number>;
    return {
      totalUsers: Number(t?.total ?? 0),
      disabledUsers: Number(t?.disabled ?? 0),
      newLast7Days: Number(t?.new7 ?? 0),
      activeLast30Days: Number(t?.active30 ?? 0),
      byApp,
      byState: states.map((r) => ({ state: r.state, users: Number(r.users) })),
    };
  }
  async listUsers(search: string, limit: number, offset: number, sort: UserSort = "new") {
    const like = `%${search}%`;
    const where = search ? "WHERE u.name LIKE ? OR u.email LIKE ? OR u.office LIKE ?" : "";
    const params = search ? [like, like, like] : [];
    const [c] = await this.rows(`SELECT COUNT(*) n FROM users u ${where}`, params);
    const rows = await this.rows(
      `SELECT u.*, GROUP_CONCAT(a.app) apps FROM users u LEFT JOIN app_usage a ON a.user_id = u.id ${where}
       GROUP BY u.id ORDER BY ${sort === "seen" ? "u.last_seen_at IS NULL, u.last_seen_at DESC," : ""} u.created_at DESC, u.id DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset],
    );
    return {
      total: Number(c?.n ?? 0),
      users: rows.map((r) => {
        const u = toUser(r);
        return { id: u.id, name: u.name, email: u.email, office: u.office, state: u.state, role: u.role, disabled: u.disabled,
          createdAt: u.createdAt, lastSeenAt: u.lastSeenAt, apps: r.apps ? (String(r.apps).split(",") as App[]) : [] };
      }),
    };
  }
  async publishRulePack(p: { rulesVersion: string; schemaVersion: number; body: string; publishedBy: number }) {
    await this.pool.query("INSERT INTO rule_packs (rules_version, schema_version, body, published_by) VALUES (?, ?, ?, ?)",
      [p.rulesVersion, p.schemaVersion, p.body, p.publishedBy]);
  }
  async latestRulePack() {
    const [r] = await this.rows("SELECT * FROM rule_packs ORDER BY id DESC LIMIT 1");
    return r ? { rulesVersion: r.rules_version, schemaVersion: r.schema_version, body: r.body, publishedAt: new Date(r.published_at) } : null;
  }
  async listRulePacks() {
    const rows = await this.rows("SELECT rules_version, schema_version, published_at FROM rule_packs ORDER BY id DESC LIMIT 50");
    return rows.map((r) => ({ rulesVersion: r.rules_version, schemaVersion: r.schema_version, publishedAt: new Date(r.published_at) }));
  }
  async withdrawRulePack(rulesVersion: string) {
    const [r] = await this.pool.query("DELETE FROM rule_packs WHERE rules_version = ?", [rulesVersion]);
    return (r as { affectedRows: number }).affectedRows > 0;
  }
  async getAppVersions() {
    const rows = await this.rows("SELECT * FROM app_versions");
    return rows.map((r) => ({ platform: r.platform as Platform, latestVersion: r.latest_version, minVersion: r.min_version, downloadUrl: r.download_url }));
  }
  async setAppVersion(v: AppVersion) {
    await this.pool.query(
      `INSERT INTO app_versions (platform, latest_version, min_version, download_url) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE latest_version = VALUES(latest_version), min_version = VALUES(min_version), download_url = VALUES(download_url)`,
      [v.platform, v.latestVersion, v.minVersion, v.downloadUrl],
    );
  }
}
