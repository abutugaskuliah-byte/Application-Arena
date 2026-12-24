"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogIn, Mail, ShieldCheck, User } from "lucide-react";

export default function MasukPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [sent, setSent] = useState(false);

  async function submit(provider?: string) {
    setBusy(provider || "email"); setMsg(null);
    try {
      const r = await fetch("/api/auth/demo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: name || email.split("@")[0], email, provider }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Gagal masuk");
      setSent(true);
      setMsg({ ok: true, text: `Selamat datang, ${d.user.name}! Kamu sudah masuk.` });
      setTimeout(() => router.push("/saya"), 700);
    } catch (e: any) { setMsg({ ok: false, text: e.message }); }
    finally { setBusy(""); }
  }

  return (
    <div className="mx-auto max-w-md py-10 sm:py-16">
      <div className="card pop-in p-6 sm:p-8">
        <div className="text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-600/30"><LogIn size={26} /></span>
          <h1 className="mt-4 text-2xl font-black">Masuk ke VoteKu</h1>
          <p className="mt-1 text-sm text-slate-500">Satu suara per akun untuk voting khusus login, profil, poin leaderboard &amp; voucher premium.</p>
        </div>

        <button onClick={() => email ? submit("google") : setMsg({ ok: false, text: "Isi email dulu untuk mencoba login Google (demo). Di produksi, Google OAuth memakai AUTH_GOOGLE_ID/SECRET." })} disabled={!!busy} className="btn-secondary mt-6 w-full !py-3">
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.4 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z" /><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.4 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" /><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" /><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.3-2.3 4.3-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" /></svg>
          {busy === "google" ? "Menghubungkan…" : "Lanjutkan dengan Google"}
        </button>
        <div className="my-4 flex items-center gap-3 text-xs font-bold text-slate-400"><span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />atau dengan email<span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" /></div>

        <form onSubmit={e => { e.preventDefault(); submit(); }} className="space-y-3">
          <div>
            <label htmlFor="name" className="label">Nama tampilan</label>
            <div className="relative"><User size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" /><input id="name" value={name} onChange={e => setName(e.target.value)} placeholder="Nama kamu" className="input !pl-10" autoComplete="name" /></div>
          </div>
          <div>
            <label htmlFor="email" className="label">Email</label>
            <div className="relative"><Mail size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" /><input id="email" type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="nama@email.com" className="input !pl-10" autoComplete="email" /></div>
          </div>
          <button type="submit" disabled={!!busy} className="btn-primary w-full !py-3"><Mail size={17} /> {sent ? "Sudah masuk ✓" : busy === "email" ? "Mengirim tautan…" : "Kirim tautan masuk (magic link)"}</button>
        </form>

        {msg && <div role="status" className={`mt-4 rounded-2xl p-3.5 text-sm font-semibold ${msg.ok ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300"}`}>{msg.text}</div>}

        <div className="mt-5 space-y-2 rounded-2xl bg-slate-50 p-4 text-xs leading-relaxed text-slate-500 dark:bg-slate-900">
          <p className="flex gap-1.5"><ShieldCheck size={15} className="mt-0.5 shrink-0 text-emerald-500" /> Demo ini membuat sesi langsung dari cookie aman httpOnly. Di produksi, gunakan Auth.js: Google OAuth + email magic link lewat AUTH_SECRET/AUTH_GOOGLE_ID/AUTH_GOOGLE_SECRET (lihat README) — tanpa kata sandi yang disimpan kami.</p>
          <p>🧪 Akun admin demo: masuk dengan email <b className="font-mono">admin@voteku.id</b> untuk membuka halaman Admin.</p>
        </div>
      </div>
    </div>
  );
}
