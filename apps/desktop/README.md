# Tax Consultant desktop app (Windows and Ubuntu)

The desktop app is the web app (`apps/web`) inside a Tauri 2 window. Extra desktop features live in
`src-tauri/src/lib.rs` (Save dialog, printing, automatic backups) and `apps/web/src/platform.ts`.

- Data: kept in the app's own folder on the PC (IndexedDB of the app window). A dated automatic backup
  is written to `Documents/Tax Consultant Backups` on the first start each day and on every close; the newest 30 are kept.
- Server: signs in and checks for tax rules at https://tax.keralaservice.org. Set `VITE_API_URL` when building
  to point at another server, for example `VITE_API_URL=http://localhost:3000` for local testing.
- Supported: Windows 10 and 11 (WebView2), Ubuntu 22.04 or newer (WebKitGTK 4.1).

## Build

```sh
# Ubuntu needs: libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libayatana-appindicator3-dev patchelf
pnpm install
cd apps/desktop
pnpm tauri build            # installers in src-tauri/target/release/bundle/
pnpm tauri dev              # live-reload window for development
```

GitHub Actions (`.github/workflows/desktop.yml`) builds the Windows installer and the Ubuntu .deb and AppImage
for each pull request and keeps them as run artifacts.

## Releasing a new version

1. Raise `version` in `apps/desktop/package.json` (the web app, the Windows/Ubuntu installers and the
   update check all read it) and merge the change to `main`.
2. GitHub, Actions tab, **Desktop build**, **Run workflow** on `main`, tick **Publish**, type what changed.
   It builds the installers and creates release `vX.Y.Z` with them and a SHA256SUMS.txt in the public
   `saffeeq/tax-consultant-releases` repository.
3. Within 15 minutes, https://tax.keralaservice.org/download offers it and every desktop app shows
   "A new version is available" (they check on start and every 6 hours). Installing over the old
   version keeps the data.

Publishing needs the repository secret `RELEASES_TOKEN`: a fine-grained GitHub token limited to
`saffeeq/tax-consultant-releases` with "Contents: Read and write".
