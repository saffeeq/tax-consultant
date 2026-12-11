# Tax Consultant

Free income tax software for salaried government staff: annual tax statements (old and new regime),
Form 10E / Form No. 39 relief under section 89(1) back to FY 2000-01, Form 16 / Form No. 130, 12BB,
and TDS return data. One calculation engine is shared by the web, desktop (Windows and Ubuntu) and
Android apps.

## Packages

| Package | What it is |
| --- | --- |
| `packages/engine` | The calculation engine: tax for any year FY 2000-01 to 2026-27, annual statement, 10E relief |
| `apps/server` | Login, email password reset, user count, rule pack publishing (Node.js + MySQL). Stores no tax data. See `apps/server/DEPLOY.md` |
| `apps/web` | The web app (served at `/app/`): office, employees, monthly salary entry with DA fill, quick tax estimate. All tax data stays in the browser (IndexedDB) with backup/restore to a file |

## Tax rules

Rates, slabs, rebates, surcharge, cess and deduction limits live in
`packages/engine/rules/tax-rules.json`, one entry per financial year. The apps ship with this file and
replace it with newer packs published from the server, so a rate change does not need a new app release.
Entries with `checkNote` still need confirming against a primary source.

## Development

```sh
pnpm install
pnpm test        # runs the engine tests, including the Stage 1 test cases
pnpm typecheck
```

Test data never uses real employees.
