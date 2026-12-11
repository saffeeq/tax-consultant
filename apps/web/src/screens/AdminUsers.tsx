import { useEffect, useState } from "react";
import { admin, session, type AdminUser, type AppName, type UserStats } from "../api";
import { ask } from "../platform";
import { Message } from "../ui";

const PAGE = 50;
const APP_NAMES: Record<AppName, string> = { web: "Web", desktop: "Desktop", android: "Android", ios: "iPhone" };

function when(iso: string | null) {
  if (!iso) return "never";
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  const date = d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  return days < 1 ? `today ${time}` : days < 2 ? `yesterday ${time}` : date;
}

/** Admin only: who has signed up, who uses the apps and when they last did, with a way to block an account. */
export function AdminUsers() {
  const token = session.token()!;
  const me = session.user();
  const [stats, setStats] = useState<UserStats | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"seen" | "new">("seen");
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState("");

  async function load() {
    try {
      setError("");
      const [s, u] = await Promise.all([admin.stats(token), admin.users(token, { search: query, sort, limit: PAGE, offset })]);
      setStats(s);
      setUsers(u.users);
      setTotal(u.total);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  useEffect(() => void load(), [query, sort, offset]);

  async function toggle(u: AdminUser) {
    const verb = u.disabled ? "Allow" : "Block";
    if (!(await ask(`${verb} ${u.name} (${u.email})? ${u.disabled ? "They can sign in again." : "They will not be able to sign in or use the apps until allowed again."}`))) return;
    try {
      await admin.setDisabled(token, u.id, !u.disabled);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="box">
      <div className="row" style={{ marginTop: 0, justifyContent: "space-between" }}>
        <h1 style={{ margin: 0 }}>Users</h1>
        <button className="secondary" onClick={() => void load()}>Refresh</button>
      </div>
      <Message text={error} error />
      {stats && (
        <div className="cards" style={{ marginTop: 10 }}>
          <div className="card">Signed up<b>{stats.totalUsers}</b></div>
          <div className="card">Used in last 30 days<b>{stats.activeLast30Days}</b></div>
          <div className="card">New in last 7 days<b>{stats.newLast7Days}</b></div>
          <div className="card">
            Apps used
            <b style={{ fontSize: 14 }}>
              {(Object.keys(APP_NAMES) as AppName[]).filter((a) => stats.byApp[a]).map((a) => `${APP_NAMES[a]} ${stats.byApp[a]}`).join(" · ") || "none yet"}
            </b>
          </div>
          <div className="card">Blocked<b>{stats.disabledUsers}</b></div>
        </div>
      )}
      {stats && stats.byState.length > 0 && (
        <p className="muted" style={{ marginTop: 8 }}>
          By state: {stats.byState.map((s) => `${s.state || "not given"} ${s.users}`).join(" · ")}
        </p>
      )}

      <form className="row" onSubmit={(e) => { e.preventDefault(); setOffset(0); setQuery(search.trim()); }}>
        <input placeholder="Search name, email or office" value={search} onChange={(e) => setSearch(e.target.value)} style={{ maxWidth: 320 }} />
        <button type="submit">Search</button>
        {query && <button type="button" className="secondary" onClick={() => { setSearch(""); setQuery(""); setOffset(0); }}>Clear</button>}
        <label style={{ marginLeft: "auto" }}>
          Order{" "}
          <select value={sort} onChange={(e) => { setOffset(0); setSort(e.target.value as "seen" | "new"); }} style={{ width: "auto" }}>
            <option value="seen">Last used first</option>
            <option value="new">Newest sign-up first</option>
          </select>
        </label>
      </form>

      <div style={{ overflowX: "auto" }}>
        <table className="users-table">
          <thead>
            <tr><th>#</th><th>Name</th><th>Email</th><th>Office</th><th>State</th><th>Signed up</th><th>Last used</th><th>Apps</th><th></th></tr>
          </thead>
          <tbody>
            {users.map((u, i) => (
              <tr key={u.id} className={u.disabled ? "muted" : ""}>
                <td>{offset + i + 1}</td>
                <td>{u.name}{u.role === "admin" && <span className="tag">admin</span>}{u.disabled && <span className="tag off">blocked</span>}</td>
                <td>{u.email}</td>
                <td>{u.office ?? "-"}</td>
                <td>{u.state ?? "-"}</td>
                <td>{when(u.createdAt)}</td>
                <td>{when(u.lastSeenAt)}</td>
                <td>{[...new Set(u.apps)].map((a) => APP_NAMES[a] ?? a).join(", ") || "-"}</td>
                <td>{u.id !== me?.id && <button className="link" onClick={() => void toggle(u)}>{u.disabled ? "Allow" : "Block"}</button>}</td>
              </tr>
            ))}
            {!users.length && <tr><td colSpan={9} className="muted">{query ? "No one matches." : "No users yet."}</td></tr>}
          </tbody>
        </table>
      </div>
      {total > PAGE && (
        <div className="row">
          <button className="secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>Previous</button>
          <span className="muted">{offset + 1}–{Math.min(total, offset + PAGE)} of {total}</span>
          <button className="secondary" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>Next</button>
        </div>
      )}
      {total <= PAGE && users.length > 0 && <p className="muted">{total} user{total === 1 ? "" : "s"}{query ? " found" : ""}.</p>}
    </div>
  );
}
