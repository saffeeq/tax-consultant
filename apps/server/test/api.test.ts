import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import type { Mail } from "../src/mailer.js";
import { MemoryStore } from "../src/memoryStore.js";

let store: MemoryStore;
let sent: Mail[];
let clock: Date;
let app: ReturnType<typeof createApp>;

beforeEach(() => {
  store = new MemoryStore();
  sent = [];
  clock = new Date("2026-12-11T04:00:00Z");
  store.now = () => clock;
  app = createApp({
    store,
    mailer: { send: async (m) => void sent.push(m) },
    jwtSecret: "test-secret-that-is-long-enough-1234567890",
    publicUrl: "https://tax.example.org",
    adminEmails: ["admin@example.org"],
    allowedOrigins: ["tauri://localhost"],
    now: () => clock,
    bcryptRounds: 4,
    noRateLimit: true,
    latestDesktop: async () => desktopRelease,
  });
});

let desktopRelease: import("../src/releases.js").DesktopRelease | null = null;

const signup = (email: string, extra: Record<string, unknown> = {}) =>
  request(app).post("/api/auth/signup").send({ name: "Test User", email, password: "secret123", office: "Test School", state: "Kerala", ...extra });

describe("sign-up and sign-in", () => {
  it("creates an account and returns a token", async () => {
    const r = await signup("User@Example.org");
    expect(r.status).toBe(201);
    expect(r.body.user.email).toBe("user@example.org");
    expect(r.body.user.role).toBe("user");
    const me = await request(app).get("/api/me").set("Authorization", `Bearer ${r.body.token}`);
    expect(me.body.user.office).toBe("Test School");
  });

  it("hands out a fresh token on each ping so apps stay signed in", async () => {
    const r = await signup("ping@example.org");
    const p = await request(app).post("/api/ping").set("Authorization", `Bearer ${r.body.token}`).send({ app: "desktop", appVersion: "0.2.0" });
    expect(p.status).toBe(200);
    expect(typeof p.body.token).toBe("string");
    expect((await request(app).get("/api/me").set("Authorization", `Bearer ${p.body.token}`)).status).toBe(200);
  });

  it("stores only a password hash", async () => {
    await signup("a@example.org");
    expect(store.users[0]!.passwordHash).not.toContain("secret123");
  });

  it("rejects duplicates, bad emails and short passwords", async () => {
    await signup("a@example.org");
    expect((await signup("a@example.org")).status).toBe(409);
    expect((await signup("not-an-email")).status).toBe(400);
    expect((await signup("b@example.org", { password: "short" })).status).toBe(400);
  });

  it("signs in with the right password only", async () => {
    await signup("a@example.org");
    expect((await request(app).post("/api/auth/login").send({ email: "a@example.org", password: "wrong-pass" })).status).toBe(401);
    const ok = await request(app).post("/api/auth/login").send({ email: "A@example.org", password: "secret123", app: "desktop" });
    expect(ok.status).toBe(200);
    expect(store.usage.map((u) => u.app).sort()).toEqual(["desktop", "web"]);
  });

  it("blocks disabled accounts", async () => {
    const r = await signup("a@example.org");
    await store.setDisabled(r.body.user.id, true);
    expect((await request(app).post("/api/auth/login").send({ email: "a@example.org", password: "secret123" })).status).toBe(403);
    expect((await request(app).get("/api/me").set("Authorization", `Bearer ${r.body.token}`)).status).toBe(401);
  });
});

describe("password reset by email", () => {
  it("sends a one-time link that sets a new password", async () => {
    await signup("a@example.org");
    const f = await request(app).post("/api/auth/forgot").send({ email: "a@example.org" });
    expect(f.body.ok).toBe(true);
    expect(sent).toHaveLength(1);
    const token = sent[0]!.text.match(/token=([0-9a-f]{64})/)![1];
    expect(sent[0]!.text).toContain("https://tax.example.org/reset.html?token=");

    const r = await request(app).post("/api/auth/reset").send({ token, password: "newpass123" });
    expect(r.status).toBe(200);
    expect((await request(app).post("/api/auth/login").send({ email: "a@example.org", password: "newpass123" })).status).toBe(200);
    expect((await request(app).post("/api/auth/reset").send({ token, password: "another123" })).status).toBe(400);
  });

  it("does not reveal whether an email is registered", async () => {
    const r = await request(app).post("/api/auth/forgot").send({ email: "nobody@example.org" });
    expect(r.status).toBe(200);
    expect(sent).toHaveLength(0);
  });

  it("expires links after an hour", async () => {
    await signup("a@example.org");
    await request(app).post("/api/auth/forgot").send({ email: "a@example.org" });
    const token = sent[0]!.text.match(/token=([0-9a-f]{64})/)![1];
    clock = new Date(clock.getTime() + 61 * 60000);
    expect((await request(app).post("/api/auth/reset").send({ token, password: "newpass123" })).status).toBe(400);
  });
});

describe("admin", () => {
  it("counts users by app and state, for admins only", async () => {
    const admin = await signup("admin@example.org");
    expect(admin.body.user.role).toBe("admin");
    const user = await signup("u@example.org", { state: "Tamil Nadu", app: "android" });
    expect((await request(app).get("/api/admin/stats").set("Authorization", `Bearer ${user.body.token}`)).status).toBe(403);
    const s = await request(app).get("/api/admin/stats").set("Authorization", `Bearer ${admin.body.token}`);
    expect(s.body.totalUsers).toBe(2);
    expect(s.body.byApp).toMatchObject({ web: 1, android: 1, desktop: 0 });
    expect(s.body.byState).toEqual(expect.arrayContaining([{ state: "Kerala", users: 1 }, { state: "Tamil Nadu", users: 1 }]));
    const list = await request(app).get("/api/admin/users?search=u@").set("Authorization", `Bearer ${admin.body.token}`);
    expect(list.body.total).toBe(1);
  });

  it("lists users by last use or by newest sign-up", async () => {
    const admin = await signup("admin@example.org");
    clock = new Date(clock.getTime() + 60000);
    await signup("b@example.org");
    clock = new Date(clock.getTime() + 60000);
    await request(app).post("/api/ping").set("Authorization", `Bearer ${admin.body.token}`).send({ app: "desktop", appVersion: "0.3.0" });
    const auth = `Bearer ${admin.body.token}`;
    const seen = await request(app).get("/api/admin/users?sort=seen").set("Authorization", auth);
    expect(seen.body.users.map((u: { email: string }) => u.email)).toEqual(["admin@example.org", "b@example.org"]);
    expect(seen.body.users[0].apps).toEqual(expect.arrayContaining(["web", "desktop"]));
    const fresh = await request(app).get("/api/admin/users?sort=new").set("Authorization", auth);
    expect(fresh.body.users.map((u: { email: string }) => u.email)).toEqual(["b@example.org", "admin@example.org"]);
  });

  it("publishes a rule pack that apps can download", async () => {
    const admin = await signup("admin@example.org");
    const pack = { schemaVersion: 1, rulesVersion: "2026.12.11", years: { "2026-27": { old: { slabs: { general: [{ upTo: null, rate: 0.3 }] } } } } };
    expect((await request(app).get("/api/rules/latest")).status).toBe(404);
    const p = await request(app).post("/api/admin/rules").set("Authorization", `Bearer ${admin.body.token}`).send(pack);
    expect(p.status).toBe(201);
    const dup = await request(app).post("/api/admin/rules").set("Authorization", `Bearer ${admin.body.token}`).send(pack);
    expect(dup.status).toBe(409);
    const bad = await request(app).post("/api/admin/rules").set("Authorization", `Bearer ${admin.body.token}`).send({ hello: 1 });
    expect(bad.status).toBe(400);
    const latest = await request(app).get("/api/rules/latest");
    expect(latest.body.rulesVersion).toBe("2026.12.11");

    // Publish a newer one, then withdraw it: apps go back to the earlier pack.
    const auth = `Bearer ${admin.body.token}`;
    await request(app).post("/api/admin/rules").set("Authorization", auth).send({ ...pack, rulesVersion: "2026.12.12" });
    expect((await request(app).get("/api/rules/latest")).body.rulesVersion).toBe("2026.12.12");
    const w = await request(app).delete("/api/admin/rules/2026.12.12").set("Authorization", auth);
    expect(w.body).toEqual({ ok: true, current: "2026.12.11" });
    expect((await request(app).get("/api/rules/latest")).body.rulesVersion).toBe("2026.12.11");
    expect((await request(app).delete("/api/admin/rules/nope").set("Authorization", auth)).status).toBe(404);
  });

  it("allows CORS only for listed app origins", async () => {
    const ok = await request(app).get("/api/health").set("Origin", "tauri://localhost");
    expect(ok.headers["access-control-allow-origin"]).toBe("tauri://localhost");
    const no = await request(app).get("/api/health").set("Origin", "https://evil.example");
    expect(no.headers["access-control-allow-origin"]).toBeUndefined();
  });
});

describe("desktop releases", () => {
  it("reads installers from a GitHub release", async () => {
    const { parseRelease } = await import("../src/releases.js");
    const r = parseRelease({
      tag_name: "v0.2.0", published_at: "2026-12-11T10:00:00Z", body: "First release", html_url: "https://github.com/x/y/releases/tag/v0.2.0",
      assets: [
        { name: "Tax.Consultant_0.2.0_x64-setup.exe", browser_download_url: "https://x/a.exe", size: 3000000 },
        { name: "Tax.Consultant_0.2.0_amd64.deb", browser_download_url: "https://x/a.deb", size: 3800000 },
        { name: "Tax.Consultant_0.2.0_amd64.AppImage", browser_download_url: "https://x/a.AppImage", size: 80000000 },
        { name: "checksums.txt", browser_download_url: "https://x/c.txt", size: 100 },
      ],
    })!;
    expect(r.version).toBe("0.2.0");
    expect(r.files.map((f) => f.kind)).toEqual(["windows", "deb", "appimage"]);
  });

  it("caches GitHub's answer and keeps it when GitHub is down", async () => {
    const { releaseSource } = await import("../src/releases.js");
    let calls = 0, up = true, t = 0;
    const fake = (async () => {
      calls++;
      if (!up) throw new Error("offline");
      return new Response(JSON.stringify({ tag_name: "v0.2.0", assets: [] }), { status: 200 });
    }) as unknown as typeof fetch;
    const latest = releaseSource("x/y", fake, () => t);
    expect((await latest())!.version).toBe("0.2.0");
    await latest();
    expect(calls).toBe(1);
    t += 16 * 60 * 1000;
    up = false;
    expect((await latest())!.version).toBe("0.2.0");
  });

  it("serves the latest release, or 404 before the first one", async () => {
    desktopRelease = null;
    expect((await request(app).get("/api/desktop/latest")).status).toBe(404);
    desktopRelease = { version: "0.2.0", publishedAt: "", notes: "", pageUrl: "", files: [] };
    expect((await request(app).get("/api/desktop/latest")).body.version).toBe("0.2.0");
  });
});
