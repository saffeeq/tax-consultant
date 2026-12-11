import { useState } from "react";
import { auth, session, type SessionUser } from "../api";
import { Message, Text } from "../ui";
import { isDesktop } from "../platform";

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
    <div className="box narrow">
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
        <div className="row">
          <button type="submit" disabled={busy}>
            {mode === "login" ? "Sign in" : mode === "signup" ? "Create account" : "Send reset link"}
          </button>
        </div>
      </form>
      <Message {...msg} />
      <div className="row">
        {mode !== "login" && <button className="link" onClick={() => setMode("login")}>Sign in</button>}
        {mode !== "signup" && <button className="link" onClick={() => setMode("signup")}>Create account</button>}
        {mode !== "forgot" && <button className="link" onClick={() => setMode("forgot")}>Forgot password?</button>}
      </div>
      {isDesktop && onQuick && (
        <div className="quick-box">
          <b>Just one person?</b> Make a statement and Form 10E without signing in. Nothing is saved after you leave.
          <div className="row">
            <button className="secondary" onClick={onQuick}>Quick statement (no login)</button>
          </div>
        </div>
      )}
      {!isDesktop && (
        <p className="muted">Office with many staff? <a href="/download">Download the desktop app</a> for Windows and Ubuntu.</p>
      )}
      <p className="muted">The server keeps only your name, email, office and state. Salary and tax data stay {isDesktop ? "on this computer" : "in this browser"}.</p>
    </div>
  );
}
