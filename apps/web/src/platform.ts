// Small layer over the few things that differ between the browser and the desktop app (Tauri).
// The web build never loads any Tauri code: those imports only happen when running inside the desktop app.

export const isDesktop = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** Where the login server is. The web app is served by it, so it uses relative paths. */
export const SERVER_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? (isDesktop ? "https://tax.keralaservice.org" : "");

/** Which app this is, for the server's user count. */
export const APP_KIND = isDesktop ? "desktop" : "web";

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const core = await import("@tauri-apps/api/core");
  return core.invoke<T>(cmd, args);
}

/** fetch that works from the desktop app too (it goes through the app, so no browser CORS rules apply). */
export async function platformFetch(url: string, init: RequestInit): Promise<Response> {
  if (!isDesktop) return fetch(url, init);
  const http = await import("@tauri-apps/plugin-http");
  return http.fetch(url, init);
}

/** Save a file the user asked for (Excel report, backup). Returns false if they cancelled. */
export async function saveFile(fileName: string, data: Uint8Array | string, mime: string): Promise<boolean> {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  if (isDesktop) return invoke<boolean>("save_file", { fileName, data: Array.from(bytes) });
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
  const a = Object.assign(document.createElement("a"), { href: url, download: fileName });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

/** Print the current page (the print styles hide the screens and show the form). */
export function printPage() {
  if (isDesktop) void invoke("print_page");
  else window.print();
}

export interface AutoBackup {
  name: string;
  size: number;
  /** ISO date-time the file was last written. */
  modified: string;
}

/** Each login keeps its automatic backups in its own folder, named by its email. */
const account = () => {
  const u = JSON.parse(localStorage.getItem("tc_user") ?? "null") as { email?: string } | null;
  if (!u?.email) throw new Error("Sign in first.");
  return u.email;
};

export const autoBackups = {
  /** Writes today's automatic backup into Documents/Tax Consultant Backups/<email> and returns the folder. Keeps the newest 30. */
  write: (json: string) => invoke<string>("write_backup", { json, account: account() }),
  list: () => invoke<{ folder: string; files: AutoBackup[] }>("list_backups", { account: account() }),
  read: (name: string) => invoke<string>("read_backup", { name, account: account() }),
};

/** Runs fn just before the desktop window closes (no-op in the browser). */
export async function beforeClose(fn: () => Promise<void>) {
  if (!isDesktop) return;
  const { getCurrentWindow } = await import("@tauri-apps/api/window");
  // Tauri closes the window after this handler (window.destroy, allowed in capabilities/default.json).
  // The backup gets at most 5 seconds so that closing never hangs.
  await getCurrentWindow().onCloseRequested(async () => {
    try {
      await Promise.race([fn(), new Promise((resolve) => setTimeout(resolve, 5000))]);
    } catch {
      /* never block closing */
    }
  });
}

/**
 * Ask a yes/no question. Always await it: in the desktop app window.confirm shows a native dialog and
 * returns a Promise, so using it without await would act as if the user had said yes.
 */
export async function ask(question: string): Promise<boolean> {
  try {
    return Boolean(await (window.confirm(question) as boolean | Promise<boolean>));
  } catch {
    return false; // could not show the question: treat as "no"
  }
}

/** "on this computer" or "in this browser", for messages about where data is kept. */
export const HERE = isDesktop ? "on this computer" : "in this browser";
export const FROM_HERE = isDesktop ? "from this computer" : "from this browser";

/** Opens a web page in the computer's browser (desktop) or a new tab. */
export async function openExternal(url: string) {
  if (!isDesktop) return void window.open(url, "_blank", "noopener");
  const { openUrl } = await import("@tauri-apps/plugin-opener");
  await openUrl(url);
}

/** true when version a is newer than b ("0.10.0" > "0.9.3"). */
export function isNewer(a: string, b: string) {
  const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d > 0;
  }
  return false;
}

export const DOWNLOAD_PAGE = "https://tax.keralaservice.org/download";

/** Desktop app: the newer version on the download page, if there is one (null offline or when up to date). */
export async function newerDesktopVersion(current: string): Promise<string | null> {
  if (!isDesktop) return null;
  try {
    const res = await platformFetch(`${SERVER_URL}/api/desktop/latest`, { method: "GET" });
    if (!res.ok) return null;
    const { version } = (await res.json()) as { version?: string };
    return version && isNewer(version, current) ? version : null;
  } catch {
    return null;
  }
}
