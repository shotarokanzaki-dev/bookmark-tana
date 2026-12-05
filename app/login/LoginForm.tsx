"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

const siteUrl = () => process.env.NEXT_PUBLIC_SITE_URL || window.location.origin;

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const google = async () => {
    setBusy(true);
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${siteUrl()}/auth/callback` },
    });
    if (error) { setErr("Googleでのログインを始められませんでした"); setBusy(false); }
  };

  const magic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.includes("@")) return;
    setBusy(true);
    setErr(null);
    const { error } = await createClient().auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${siteUrl()}/auth/callback` },
    });
    setBusy(false);
    if (error) setErr("送信できませんでした。少し時間をおいてお試しください");
    else setSent(true);
  };

  if (sent) {
    return (
      <div className="panel" style={{ textAlign: "center" }}>
        <h2>メールを送りました</h2>
        <p className="muted" style={{ margin: "0 0 12px" }}>
          {email} に届いたリンクを開くとログインできます。届かない場合は迷惑メールもご確認ください。
        </p>
        <button className="btn ghost" onClick={() => setSent(false)}>別のアドレスにする</button>
      </div>
    );
  }

  return (
    <div>
      <button className="btn block" onClick={google} disabled={busy} style={{ background: "#fff" }}>
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
          <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/>
          <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
          <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
          <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/>
        </svg>
        Googleで続ける
      </button>
      <div className="divider">または</div>
      <form onSubmit={magic}>
        <div className="field">
          <label htmlFor="email">メールアドレス</label>
          <input id="email" className="input" type="email" inputMode="email" autoComplete="email"
            placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <span className="hint">パスワードは不要です。ログイン用のリンクを送ります。</span>
        </div>
        <button className="btn primary block" disabled={busy || !email.includes("@")}>ログインリンクを送る</button>
      </form>
      {err && <p className="muted" style={{ color: "var(--danger)" }}>{err}</p>}
    </div>
  );
}
