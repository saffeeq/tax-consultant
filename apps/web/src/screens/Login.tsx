import { useLayoutEffect, useRef, useState } from "react";
import { auth, session, type SessionUser } from "../api";
import { Message, Text } from "../ui";
import { DOWNLOAD_PAGE, isDesktop, openExternal } from "../platform";

export function Login({ onSignedIn, onQuick }: { onSignedIn: (u: SessionUser) => void; onQuick?: () => void }) {
  const [mode, setMode] = useState<"login" | "signup" | "forgot">("login");
  const [f, setF] = useState({ name: "", email: "", password: "", office: "", state: "Kerala" });
  const [msg, setMsg] = useState({ text: "", error: false });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg({ text: "", error: false });
    try {
      if (mode === "forgot") {
        setMsg({ text: (await auth.forgot(f.email)).message, error: false });
      } else {
        const r = mode === "login" ? await auth.login(f.email, f.password) : await auth.signup(f);
        session.save(r);
        onSignedIn(r.user);
      }
    } catch (err) {
      setMsg({ text: (err as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-page">
      <Logo />
      <div className="login-card">
        <h1>{mode === "login" ? "Sign in" : mode === "signup" ? "Create a free account" : "Reset password"}</h1>
        <form onSubmit={submit}>
          {mode === "signup" && <Text label="Name" value={f.name} onChange={set("name")} />}
          <Text label="Email" type="email" value={f.email} onChange={set("email")} />
          {mode !== "forgot" && <Text label="Password (at least 8 characters)" type="password" value={f.password} onChange={set("password")} />}
          {mode === "signup" && (
            <>
              <Text label="Office or school" value={f.office} onChange={set("office")} />
              <Text label="State" value={f.state} onChange={set("state")} />
            </>
          )}
          <button type="submit" className="wide" disabled={busy}>
            {mode === "login" ? "Sign in" : mode === "signup" ? "Create account" : "Send reset link"}
          </button>
        </form>
        <Message {...msg} />
        <div className="login-links">
          {mode !== "login" && <button className="link" onClick={() => setMode("login")}>Sign in</button>}
          {mode !== "signup" && <button className="link" onClick={() => setMode("signup")}>Create account</button>}
          {mode !== "forgot" && <button className="link" onClick={() => setMode("forgot")}>Forgot password?</button>}
        </div>
        {isDesktop && onQuick && (
          <div className="login-extra">
            <div><b>Just one person?</b> Make a statement and Form 10E without signing in. Nothing is saved after you leave.</div>
            <button className="secondary wide" onClick={onQuick}>Quick statement (no login)</button>
          </div>
        )}
        {!isDesktop && (
          <a className="login-extra download" href="/download">
            <span className="dl-icon" aria-hidden="true">&#x2B07;</span>
            <span>
              <b>Download the desktop app</b>
              <br />
              For offices with many staff. Windows 10/11 and Ubuntu. Free.
            </span>
          </a>
        )}
      </div>
      {isDesktop && (
        <button className="link login-note" onClick={() => void openExternal(DOWNLOAD_PAGE)}>Download page and new versions of the desktop app</button>
      )}
      <p className="login-note">The server keeps only your name, email, office and state. Salary and tax data stay {isDesktop ? "on this computer" : "in this browser"}.</p>
    </div>
  );
}

/** The title: TAX on black letter tiles, then CONSULTANT with UNLIMITED in small grey capitals below it, spaced out to the same width. Together they are as tall as the tiles. */
export function Logo({ small }: { small?: boolean }) {
  const top = useRef<HTMLSpanElement>(null);
  const low = useRef<HTMLSpanElement>(null);
  // Space the letters of UNLIMITED out to the width of CONSULTANT (after the fonts have loaded).
  useLayoutEffect(() => {
    const fit = () => {
      if (!top.current || !low.current) return;
      const el = low.current;
      el.style.letterSpacing = "0px";
      const n = (el.textContent ?? "").length;
      // Letter spacing is added after every letter, the last one too: share the gap over n - 1 and pull the last one back.
      const gap = Math.max(0, (top.current.offsetWidth - el.offsetWidth) / Math.max(1, n - 1));
      el.style.letterSpacing = `${gap}px`;
      el.style.marginRight = `${-gap}px`;
    };
    fit();
    void document.fonts?.ready.then(fit);
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  return (
    <div className={small ? "logo small" : "logo"} role="img" aria-label="Tax Consultant Unlimited">
      <span className="tiles">{["T", "A", "X"].map((c) => <span key={c} className="tile">{c}</span>)}</span>
      <span className="words">
        <span className="consultant" ref={top}>CONSULTANT</span>
        <span className="unlimited" ref={low}>UNLIMITED</span>
      </span>
    </div>
  );
}
