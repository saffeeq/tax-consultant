// Latest desktop app release, read from the public GitHub repository that holds the installers.
// Cached on the server so many offices behind one internet connection do not hit GitHub's limits.

export interface DesktopFile {
  name: string;
  url: string;
  size: number;
  /** windows = .exe installer, deb = Ubuntu package, appimage = runs without installing */
  kind: "windows" | "deb" | "appimage";
}

export interface DesktopRelease {
  version: string;
  publishedAt: string;
  notes: string;
  pageUrl: string;
  files: DesktopFile[];
}

const KINDS: [RegExp, DesktopFile["kind"]][] = [
  [/\.exe$/i, "windows"],
  [/\.deb$/i, "deb"],
  [/\.AppImage$/i, "appimage"],
];

export function parseRelease(gh: any): DesktopRelease | null {
  if (!gh || typeof gh.tag_name !== "string") return null;
  const files: DesktopFile[] = [];
  for (const a of Array.isArray(gh.assets) ? gh.assets : []) {
    const kind = KINDS.find(([re]) => re.test(a?.name ?? ""))?.[1];
    if (kind && typeof a.browser_download_url === "string") files.push({ name: a.name, url: a.browser_download_url, size: Number(a.size) || 0, kind });
  }
  return {
    version: gh.tag_name.replace(/^v/, ""),
    publishedAt: gh.published_at ?? "",
    notes: typeof gh.body === "string" ? gh.body.slice(0, 4000) : "",
    pageUrl: gh.html_url ?? "",
    files,
  };
}

export function releaseSource(repo: string, fetchImpl: typeof fetch = fetch, now: () => number = Date.now) {
  let cached: { at: number; value: DesktopRelease | null } | null = null;
  const TTL = 15 * 60 * 1000;
  return async function latest(): Promise<DesktopRelease | null> {
    if (cached && now() - cached.at < TTL) return cached.value;
    try {
      const res = await fetchImpl(`https://api.github.com/repos/${repo}/releases/latest`, {
        headers: { Accept: "application/vnd.github+json", "User-Agent": "tax-consultant-server" },
      });
      if (res.status === 404) cached = { at: now(), value: null };
      else if (res.ok) cached = { at: now(), value: parseRelease(await res.json()) };
      else if (!cached) throw new Error(`GitHub answered ${res.status}`);
    } catch (e) {
      if (!cached) throw e;
      // Keep serving the last answer when GitHub cannot be reached.
    }
    return cached!.value;
  };
}
