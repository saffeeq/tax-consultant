// Shared helpers for the account pages.
export async function api(path, { method = "GET", body, token } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
  return data;
}
export const session = {
  get token() { return localStorage.getItem("tc_token"); },
  get user() { try { return JSON.parse(localStorage.getItem("tc_user")); } catch { return null; } },
  save(d) { localStorage.setItem("tc_token", d.token); localStorage.setItem("tc_user", JSON.stringify(d.user)); },
  clear() { localStorage.removeItem("tc_token"); localStorage.removeItem("tc_user"); },
};
export function show(el, text, isError = false) { el.textContent = text; el.className = `msg${isError ? " err" : ""}`; }
