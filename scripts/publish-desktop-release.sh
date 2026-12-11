#!/usr/bin/env bash
# Publishes the installers built by the "Desktop build" workflow as a release of the public
# saffeeq/tax-consultant-releases repository, where the download page and the apps find them.
# Usage: scripts/publish-desktop-release.sh RUN_ID "Short notes for this version"
# The version comes from apps/desktop/package.json; the run must have been built from that version.
set -euo pipefail
RUN_ID="$1"; NOTES="${2:-}"
SRC=saffeeq/tax-consultant; DEST=saffeeq/tax-consultant-releases
VERSION=$(node -p "require('./apps/desktop/package.json').version")
WORK=$(mktemp -d)
for id in $(gh api "repos/$SRC/actions/runs/$RUN_ID/artifacts" --jq '.artifacts[].id'); do
  gh api "repos/$SRC/actions/artifacts/$id/zip" > "$WORK/a.zip"
  unzip -o -q "$WORK/a.zip" -d "$WORK/files"
done
FILES=$(find "$WORK/files" -type f \( -name "*_${VERSION}_*.exe" -o -name "*_${VERSION}_*.deb" -o -name "*_${VERSION}_*.AppImage" \))
[ "$(echo "$FILES" | grep -c .)" -ge 2 ] || { echo "Installers for $VERSION not found in run $RUN_ID"; exit 1; }
(cd "$WORK/files" && find . -type f \( -name "*.exe" -o -name "*.deb" -o -name "*.AppImage" \) -exec sha256sum {} + | sed 's#\./.*/##; s#  \./#  #' > "$WORK/SHA256SUMS.txt")
BODY=$(printf '%s\n\nDownload page: https://tax.keralaservice.org/download\n\n- Windows 10/11: the .exe installer\n- Ubuntu 22.04+: the .deb package, or the AppImage to run without installing\n' "$NOTES")
REL=$(gh api "repos/$DEST/releases" -f tag_name="v$VERSION" -f target_commitish=main -f name="Tax Consultant $VERSION" -f body="$BODY" --jq .id)
upload() {
  local f="$1" name; name=$(basename "$f" | tr ' ' '.')
  gh api -X POST "https://uploads.github.com/repos/$DEST/releases/$REL/assets?name=$name" \
    -H "Content-Type: application/octet-stream" --input "$f" --jq '.browser_download_url'
}
while IFS= read -r f; do upload "$f"; done <<< "$FILES"
upload "$WORK/SHA256SUMS.txt"
echo "Released v$VERSION: https://github.com/$DEST/releases/tag/v$VERSION"
