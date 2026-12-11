# Putting the server on cPanel hosting

The server needs Node.js 18 or newer and one MySQL (or MariaDB) database. It serves the sign-in pages
and the API at the same address, for example `https://tax.keralaservice.org`.

## 1. Subdomain

cPanel → **Domains** (or **Subdomains**) → create `tax.keralaservice.org`. Turn on SSL for it
(cPanel → **SSL/TLS Status** → Run AutoSSL) so the address works with `https://`.

## 2. Database

1. cPanel → **MySQL Databases**: create a database (for example `cpuser_taxc`) and a user with a strong
   password, then add the user to the database with **All Privileges**.
2. cPanel → **phpMyAdmin**: open the new database → **Import** → choose `sql/schema.sql` → Go.
   You should see five tables: users, password_resets, app_usage, rule_packs, app_versions.

## 3. Email for password resets

cPanel → **Email Accounts**: create `tax@keralaservice.org`. Under **Connect Devices** note the
outgoing (SMTP) server, port (usually 465 with SSL) and use the mailbox password.

## 4. Build the upload folder

On a computer with Node.js and pnpm, in the repository:

```sh
pnpm install
pnpm --filter @tax-consultant/server package
```

This builds the server and the web app into `apps/server/deploy/` (the web app goes in `public/app`). Zip its contents.
A ready-made zip of each release is also kept with the project files, so this step can be skipped.

## 5. Create the Node.js app

1. cPanel → **File Manager**: make a folder outside `public_html`, for example `tax-server`, upload the
   zip there and extract it.
2. cPanel → **Setup Node.js App** → **Create Application**:
   - Node.js version: 18 or newer
   - Application mode: Production
   - Application root: `tax-server`
   - Application URL: `tax.keralaservice.org`
   - Application startup file: `app.cjs`
3. Add the environment variables listed in `settings-example.txt` (same as `.env.example`) with real values. `JWT_SECRET` must be a long random
   string; keep it secret and do not change it later, or everyone is signed out.
   `ADMIN_EMAILS` is the email you will sign up with to get the admin page.
4. Click **Run NPM Install**, then **Restart**.

## 6. Check it

- `https://tax.keralaservice.org/api/health` shows `{"ok":true}`.
- `https://tax.keralaservice.org/` opens the web app at `/app/`. Create your account there with the admin email.
- `https://tax.keralaservice.org/admin.html` shows the user count.
- Use **Forgot password?** and check that the email arrives.
- In the web app, open the **Admin** tab (shown only to admin emails), click **Download it** to get the built-in
  rules, choose that file, check the result and click **Publish**. Then
  `https://tax.keralaservice.org/api/rules/latest` returns it.

## Changing tax rules later (for example after the Budget)

1. Admin tab → **Download it** (the rules now in use).
2. Edit the JSON (or ask for an updated file), and change `rulesVersion`, for example `2027.02.01`.
3. Admin tab → choose the file. The page lists every value that changes and the tax on sample salaries
   before and after. Nothing is published until you click **Publish**.
4. Every web app picks the new rules up when it next starts or within 6 hours, and shows a notice.
   If something is wrong, click **Withdraw** and the apps go back to the previous version.

## Updating later

Run step 4 again, upload and replace `dist/` and `public/` (which includes the web app), then **Restart** the app in Setup Node.js App.
The database keeps all accounts.

## What the server stores

Name, email, password hash, office, state, which apps each user signed in from and when, published rule
packs and app versions. It never receives salary, PAN or tax data.
