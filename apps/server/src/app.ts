import { createHash, randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import express, { type NextFunction, type Request, type Response } from "express";
import jwt from "jsonwebtoken";
import type { Mailer } from "./mailer.js";
import { rateLimit } from "./rateLimit.js";
import { releaseSource, type DesktopRelease } from "./releases.js";
import { APPS, PLATFORMS, type App, type Platform, type Store, type User } from "./types.js";

export interface AppDeps {
  store: Store;
  mailer: Mailer;
  jwtSecret: string;
  publicUrl: string;
  adminEmails: string[];
  allowedOrigins: string[];
  now?: () => Date;
  bcryptRounds?: number;
  /** Latest desktop release (defaults to the public GitHub releases repository). */
  latestDesktop?: () => Promise<DesktopRelease | null>;
  /** Turn off rate limiting (tests). */
  noRateLimit?: boolean;
}

const RESET_MINUTES = 60;
const TOKEN_DAYS = 30;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

interface AuthedRequest extends Request {
  user?: User;
}

export function createApp(deps: AppDeps) {
  const { store, mailer } = deps;
  const now = deps.now ?? (() => new Date());
  const rounds = deps.bcryptRounds ?? 10;
  const limit = (max: number, mins: number) =>
    deps.noRateLimit ? (_q: Request, _s: Response, n: NextFunction) => n() : rateLimit(max, mins * 60000);

  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(express.json({ limit: "5mb" }));

  // CORS for the desktop and mobile apps; the web app is served from the same address.
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && deps.allowedOrigins.includes(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS");
    }
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
  });

  const issueToken = (u: User) => jwt.sign({ sub: String(u.id), role: u.role }, deps.jwtSecret, { expiresIn: `${TOKEN_DAYS}d` });
  const publicUser = (u: User) => ({ id: u.id, name: u.name, email: u.email, office: u.office, state: u.state, role: u.role });
  const appOf = (v: unknown): App => (APPS.includes(v as App) ? (v as App) : "web");

  const auth = async (req: AuthedRequest, res: Response, next: NextFunction) => {
    const h = req.headers.authorization ?? "";
    const token = h.startsWith("Bearer ") ? h.slice(7) : "";
    try {
      const payload = jwt.verify(token, deps.jwtSecret) as { sub: string };
      const user = await store.findUserById(Number(payload.sub));
      if (!user || user.disabled) return res.status(401).json({ error: "Please sign in again." });
      req.user = user;
      next();
    } catch {
      res.status(401).json({ error: "Please sign in again." });
    }
  };
  const adminOnly = (req: AuthedRequest, res: Response, next: NextFunction) =>
    req.user?.role === "admin" ? next() : res.status(403).json({ error: "Admins only." });

  const wrap = (fn: (req: AuthedRequest, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
    fn(req, res).catch(next);

  const api = express.Router();

  api.get("/health", (_req, res) => res.json({ ok: true }));

  api.post("/auth/signup", limit(10, 60), wrap(async (req, res) => {
    const name = clean(req.body?.name, 120);
    const email = clean(req.body?.email, 190).toLowerCase();
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!name) return res.status(400).json({ error: "Please enter your name." });
    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: "Please enter a valid email address." });
    if (password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters." });
    if (await store.findUserByEmail(email)) return res.status(409).json({ error: "An account with this email already exists. Sign in or reset your password." });
    const user = await store.createUser({
      name, email, passwordHash: await bcrypt.hash(password, rounds),
      office: clean(req.body?.office, 200) || null, state: clean(req.body?.state, 60) || null,
      role: deps.adminEmails.includes(email) ? "admin" : "user",
    });
    await store.recordUsage(user.id, appOf(req.body?.app), clean(req.body?.appVersion, 30) || null);
    res.status(201).json({ token: issueToken(user), user: publicUser(user) });
  }));

  api.post("/auth/login", limit(20, 15), wrap(async (req, res) => {
    const email = clean(req.body?.email, 190).toLowerCase();
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const user = await store.findUserByEmail(email);
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) return res.status(401).json({ error: "Email or password is wrong." });
    if (user.disabled) return res.status(403).json({ error: "This account has been disabled. Contact the administrator." });
    await store.recordUsage(user.id, appOf(req.body?.app), clean(req.body?.appVersion, 30) || null);
    res.json({ token: issueToken(user), user: publicUser(user) });
  }));

  api.post("/auth/forgot", limit(5, 15), wrap(async (req, res) => {
    const email = clean(req.body?.email, 190).toLowerCase();
    const user = EMAIL_RE.test(email) ? await store.findUserByEmail(email) : null;
    if (user && !user.disabled) {
      const token = randomBytes(32).toString("hex");
      await store.createReset(user.id, sha256(token), new Date(now().getTime() + RESET_MINUTES * 60000));
      const link = `${deps.publicUrl}/reset.html?token=${token}`;
      await mailer.send({
        to: user.email,
        subject: "Reset your Tax Consultant password",
        text: `Hello ${user.name},\n\nOpen this link to set a new password. It works once and expires in ${RESET_MINUTES} minutes:\n\n${link}\n\nIf you did not ask for this, ignore this email; your password stays the same.\n\nTax Consultant`,
      });
    }
    // Same answer whether or not the email exists, so nobody can test which emails are registered.
    res.json({ ok: true, message: "If this email has an account, a reset link has been sent to it." });
  }));

  api.post("/auth/reset", limit(10, 15), wrap(async (req, res) => {
    const token = clean(req.body?.token, 100);
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters." });
    const userId = token ? await store.consumeReset(sha256(token), now()) : null;
    if (!userId) return res.status(400).json({ error: "This reset link is invalid or has expired. Ask for a new one." });
    await store.setPassword(userId, await bcrypt.hash(password, rounds));
    res.json({ ok: true });
  }));

  api.get("/me", auth, (req: AuthedRequest, res) => res.json({ user: publicUser(req.user!) }));

  // Apps call this on start and once a day, so the admin page knows who uses which app.
  api.post("/ping", auth, wrap(async (req, res) => {
    await store.recordUsage(req.user!.id, appOf(req.body?.app), clean(req.body?.appVersion, 30) || null);
    const pack = await store.latestRulePack();
    // A fresh token on every check keeps an app that is used at least once a month signed in.
    res.json({ ok: true, rulesVersion: pack?.rulesVersion ?? null, token: issueToken(req.user!) });
  }));

  api.get("/rules/latest", wrap(async (_req, res) => {
    const pack = await store.latestRulePack();
    if (!pack) return res.status(404).json({ error: "No rule pack published yet." });
    res.setHeader("ETag", `"${pack.rulesVersion}"`);
    res.type("application/json").send(pack.body);
  }));

  const latestDesktop = deps.latestDesktop ?? releaseSource("saffeeq/tax-consultant-releases");
  api.get("/desktop/latest", wrap(async (_req, res) => {
    try {
      const r = await latestDesktop();
      if (!r) return res.status(404).json({ error: "No desktop release yet." });
      res.json(r);
    } catch {
      res.status(503).json({ error: "Could not check for the latest version. Try again later." });
    }
  }));

  api.get("/app-versions", wrap(async (_req, res) => res.json({ versions: await store.getAppVersions() })));

  // Admin
  api.get("/admin/stats", auth, adminOnly, wrap(async (_req, res) => res.json(await store.stats(now()))));

  api.get("/admin/users", auth, adminOnly, wrap(async (req, res) => {
    const limitN = Math.min(200, Math.max(1, Number(req.query.limit ?? 50)));
    const offset = Math.max(0, Number(req.query.offset ?? 0));
    res.json(await store.listUsers(clean(req.query.search, 100), limitN, offset, req.query.sort === "seen" ? "seen" : "new"));
  }));

  api.post("/admin/users/:id/disabled", auth, adminOnly, wrap(async (req, res) => {
    const id = Number(req.params.id);
    if (id === req.user!.id) return res.status(400).json({ error: "You cannot disable your own account." });
    await store.setDisabled(id, req.body?.disabled === true);
    res.json({ ok: true });
  }));

  api.post("/admin/rules", auth, adminOnly, wrap(async (req, res) => {
    const pack = req.body;
    const valid =
      pack && typeof pack === "object" && typeof pack.schemaVersion === "number" && typeof pack.rulesVersion === "string" &&
      /^[\w.-]{1,40}$/.test(pack.rulesVersion) && pack.years && typeof pack.years === "object" &&
      Object.entries(pack.years).every(([fy, y]: [string, any]) => /^\d{4}-\d{2}$/.test(fy) && Array.isArray(y?.old?.slabs?.general));
    if (!valid) return res.status(400).json({ error: "This is not a valid rule pack." });
    try {
      await store.publishRulePack({ rulesVersion: pack.rulesVersion, schemaVersion: pack.schemaVersion, body: JSON.stringify(pack), publishedBy: req.user!.id });
    } catch (e: any) {
      if (e?.code === "ER_DUP_ENTRY") return res.status(409).json({ error: "A rule pack with this version already exists. Change rulesVersion." });
      throw e;
    }
    res.status(201).json({ ok: true, rulesVersion: pack.rulesVersion });
  }));

  api.delete("/admin/rules/:version", auth, adminOnly, wrap(async (req, res) => {
    const ok = await store.withdrawRulePack(String(req.params.version));
    if (!ok) return res.status(404).json({ error: "No rule pack with this version." });
    const pack = await store.latestRulePack();
    res.json({ ok: true, current: pack?.rulesVersion ?? null });
  }));

  api.get("/admin/rules", auth, adminOnly, wrap(async (_req, res) => res.json({ packs: await store.listRulePacks() })));

  api.put("/admin/app-versions/:platform", auth, adminOnly, wrap(async (req, res) => {
    const platform = req.params.platform as Platform;
    const latestVersion = clean(req.body?.latestVersion, 30);
    if (!PLATFORMS.includes(platform) || !latestVersion) return res.status(400).json({ error: "Give a platform and latestVersion." });
    await store.setAppVersion({ platform, latestVersion, minVersion: clean(req.body?.minVersion, 30) || null, downloadUrl: clean(req.body?.downloadUrl, 300) || null });
    res.json({ ok: true });
  }));

  app.use("/api", api);

  const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
  // The web app is built into public/app (see scripts-package.mjs); the site's front page opens it.
  app.get("/", (_req, res) => res.redirect("/app/"));
  app.use(express.static(publicDir, {
    extensions: ["html"],
    // Module scripts must be sent as JavaScript, whatever the host's own MIME list says.
    setHeaders: (res, file) => { if (file.endsWith(".mjs")) res.setHeader("Content-Type", "text/javascript; charset=utf-8"); },
  }));
  app.get("/app/*", (_req, res, next) => res.sendFile(path.join(publicDir, "app", "index.html"), (err) => err && next()));

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error(err);
    res.status(500).json({ error: "Something went wrong on the server. Please try again." });
  });

  return app;
}
