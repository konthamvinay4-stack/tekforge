"use client";

import { FormEvent, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/browser";

export default function LoginPage() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setMessage("");
    try {
      const supabase = createBrowserSupabaseClient();
      const result = mode === "signin"
        ? await supabase.auth.signInWithPassword({ email: email.trim(), password })
        : await supabase.auth.signUp({ email: email.trim(), password });
      if (result.error) throw result.error;
      if (mode === "signup" && !result.data.session) {
        setMessage("Account created. Check your email to confirm the address, then sign in.");
        return;
      }
      const next = params.get("next") || "/";
      router.replace(next.startsWith("/") && !next.startsWith("//") ? next : "/");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Authentication failed.");
    } finally { setBusy(false); }
  }
  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#f7f8fa", padding: 24, fontFamily: "Inter,system-ui,sans-serif" }}>
      <section style={{ width: "100%", maxWidth: 420, background: "white", border: "1px solid #e4e7ec", borderRadius: 16, padding: 28, boxShadow: "0 12px 40px rgba(16,24,40,.08)" }}>
        <div style={{ color: "#2563eb", fontWeight: 850, letterSpacing: ".12em", fontSize: 12 }}>TEKFORGE</div>
        <h1 style={{ margin: "12px 0 6px", fontSize: 26 }}>{mode === "signin" ? "Sign in" : "Create your account"}</h1>
        <p style={{ color: "#667085", fontSize: 13, lineHeight: 1.5 }}>Secure access to your CI/CD control plane.</p>
        <form onSubmit={submit} style={{ display: "grid", gap: 14, marginTop: 22 }}>
          <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 650 }}>Email<input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} style={field} /></label>
          <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 650 }}>Password<input required type="password" minLength={8} autoComplete={mode === "signin" ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} style={field} /></label>
          <button disabled={busy} style={button}>{busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}</button>
        </form>
        {message && <p role="status" style={{ fontSize: 13, color: "#475467", marginTop: 14 }}>{message}</p>}
        <button onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setMessage(""); }} style={{ border: 0, background: "transparent", color: "#2563eb", padding: 0, marginTop: 18, cursor: "pointer", fontSize: 13 }}>
          {mode === "signin" ? "New to TekForge? Create an account" : "Already have an account? Sign in"}
        </button>
      </section>
    </main>
  );
}

const field = { width: "100%", boxSizing: "border-box" as const, border: "1px solid #d0d5dd", borderRadius: 9, padding: "11px 12px", fontSize: 14 };
const button = { border: 0, borderRadius: 9, padding: "12px 14px", background: "#2563eb", color: "white", fontWeight: 750, cursor: "pointer" };
