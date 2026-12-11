// Builds a folder ready to upload to the hosting: node scripts-package.mjs
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";
const out = "deploy";
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
for (const p of ["dist", "public", "sql", "app.cjs", "DEPLOY.md"]) cpSync(p, `${out}/${p}`, { recursive: true });
// The web app, built by "pnpm --filter @tax-consultant/web build", is served at /app.
if (!existsSync("../web/dist/index.html")) throw new Error("Build the web app first: pnpm --filter @tax-consultant/web build");
cpSync("../web/dist", `${out}/public/app`, { recursive: true });
const pkg = JSON.parse(readFileSync("package.json", "utf8"));
writeFileSync(`${out}/package.json`, JSON.stringify({ name: pkg.name, version: pkg.version, private: true, type: "module", main: "app.cjs", dependencies: pkg.dependencies }, null, 2));
console.log(`Upload the contents of apps/server/${out}/ to the Node.js app folder on the hosting.`);
