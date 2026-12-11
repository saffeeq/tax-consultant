export interface Config {
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  /** Public address of the site, used in password reset links, e.g. https://tax.keralaservice.org */
  publicUrl: string;
  /** Emails that become admins when they sign up. */
  adminEmails: string[];
  /** Extra origins allowed to call the API (desktop and mobile apps). */
  allowedOrigins: string[];
  smtp: { host: string; port: number; secure: boolean; user: string; pass: string; from: string } | null;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const need = (k: string) => {
    const v = env[k];
    if (!v) throw new Error(`Missing setting ${k}. See apps/server/DEPLOY.md.`);
    return v;
  };
  const jwtSecret = need("JWT_SECRET");
  if (jwtSecret.length < 32) throw new Error("JWT_SECRET must be at least 32 characters");
  const list = (v?: string) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return {
    port: Number(env.PORT ?? 3000),
    databaseUrl: need("DATABASE_URL"),
    jwtSecret,
    publicUrl: need("PUBLIC_URL").replace(/\/$/, ""),
    adminEmails: list(env.ADMIN_EMAILS).map((e) => e.toLowerCase()),
    allowedOrigins: list(env.ALLOWED_ORIGINS),
    smtp: env.SMTP_HOST
      ? {
          host: env.SMTP_HOST,
          port: Number(env.SMTP_PORT ?? 465),
          secure: (env.SMTP_SECURE ?? "true") === "true",
          user: need("SMTP_USER"),
          pass: need("SMTP_PASS"),
          from: env.SMTP_FROM ?? env.SMTP_USER!,
        }
      : null,
  };
}
