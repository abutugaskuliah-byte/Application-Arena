"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, EyeOff, Save, Trophy, Trash2, User } from "lucide-react";
import { avatarColor, initials } from "@/lib/utils";

export default function ProfilPage() {
  const router = useRouter();
  const [me, setMe] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState(""); const [username, setUsername] = useState(""); const [bio, setBio] = useState("");
  const [hide, setHide] = useState(false);
  const [notif, setNotif] = useState({ pollEnded: true, newComment: true, reports: false });
  const [msg, setMsg] = useState("");

  useEffect(() => {
    fetch("/api/auth/me").then(r => r.json()).then(d => {
      if (!d.user) { router.push("/masuk"); return; }
      setMe(d); setName(d.user.name); setUsername(d.user.username); setBio(d.user.bio || ""); setHide(!!d.user.hideOnLeaderboard); setNotif(d.user.notifications);
    }).catch(() => {}).finally(() => setLoading(false));
  }, [router]);

  async function save(e: React.FormEvent) {
    e.preventDefault(); setMsg("");
    const r = await fetch("/api/auth/me", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, username, bio, hideOnLeaderboard: hide, notifications: notif }) });
    const d = await r.json().catch(() => ({}));
    setMsg(r.ok ? "✓ Profil tersimpan." : (d.error || "Gagal menyimpan"));
    if (r.ok) setMe((m: any) => ({ ...m, user: d.user }));
  }
  async function hapusAkun() {
    if (!confirm("Hapus akun dan data pribadi secara permanen? Suaramu dan poin leaderboard akan dihapus; voting milikmu menjadi milik 'Pengguna terhapus'.")) return;
    if (!confirm("Yakin sekali lagi? Tindakan ini tidak bisa dibatalkan.")) return;
    const r = await fetch("/api/auth/me", { method: "DELETE" });
    if (r.ok) router.push("/");
  }

  if (loading) return <div className="mx-auto max-w-2xl py-10"><div className="skeleton h-64 rounded-3xl" /></div>;
  if (!me) return null;
  const u = me.user;

  return (
    <div className="mx-auto max-w-3xl py-8">
      <h1 className="flex items-center gap-2 text-3xl font-black"><User className="text-indigo-600" /> Profil Saya</h1>
      <div className="card mt-6 flex flex-col items-center gap-4 p-6 text-center sm:flex-row sm:text-left">
        <span className={`flex h-20 w-20 shrink-0 items-center justify-center rounded-full text-2xl font-black text-white ${avatarColor(u.name)}`}>{initials(u.name)}</span>
        <div className="flex-1">
          <p className="text-xl font-black">{u.name} {u.role === "admin" && <span className="chip bg-indigo-600 text-white align-middle">ADMIN</span>}</p>
          <p className="text-sm text-slate-500">@{u.username} · {u.email}</p>
          {u.bio && <p className="mt-1 text-sm">{u.bio}</p>}
          <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-sm font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300"><Trophy size={15} /> {me.stats.points} poin · {me.stats.myVotes} suara · {me.stats.myPolls} voting dibuat</p>
        </div>
        <Link href="/leaderboard?type=voters" className="btn-secondary shrink-0">Lihat leaderboard</Link>
      </div>

      {me.entitlements?.length > 0 && (
        <div className="card mt-4 p-5">
          <h2 className="font-extrabold">Manfaat aktif</h2>
          <ul className="mt-2 space-y-2">{me.entitlements.map((e: any) => <li key={e.id} className="rounded-xl bg-amber-50 p-3 text-sm font-semibold dark:bg-amber-950/40">{e.type === "premium" ? "👑 Premium" : e.type === "featured" ? "⭐ Voting unggulan" : "💳 Kredit"} — berakhir {new Date(e.endsAt).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })} (sisa {Math.max(0, Math.ceil((+new Date(e.endsAt) - Date.now()) / 86400000))} hari)</li>)}</ul>
        </div>
      )}

      <form onSubmit={save} className="card mt-4 space-y-4 p-6">
        <h2 className="font-extrabold">Pengaturan profil</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label htmlFor="nm" className="label">Nama tampilan</label><input id="nm" value={name} onChange={e => setName(e.target.value)} className="input" maxLength={80} /></div>
          <div><label htmlFor="un" className="label">Username unik</label><input id="un" value={username} onChange={e => setUsername(e.target.value.toLowerCase())} className="input font-mono" maxLength={20} /><p className="mt-1 text-xs text-slate-400">Huruf kecil, angka, titik, garis bawah (3–20 karakter).</p></div>
        </div>
        <div><label htmlFor="bio" className="label">Bio singkat</label><textarea id="bio" value={bio} onChange={e => setBio(e.target.value)} rows={2} className="input" maxLength={200} placeholder="Ceritakan sedikit tentangmu…" /></div>

        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-slate-200 p-3.5 dark:border-slate-700">
          <span className="flex items-start gap-2"><EyeOff size={18} className="mt-0.5 text-slate-400" /><span><span className="block text-sm font-bold">Sembunyikan dari leaderboard publik</span><span className="text-xs text-slate-500">Namamu tidak tampil di peringkat publik; peringkatmu tetap terlihat olehmu sendiri.</span></span></span>
          <button type="button" role="switch" aria-checked={hide} aria-label="Sembunyikan dari leaderboard" onClick={() => setHide(!hide)} className={`h-6 w-11 shrink-0 rounded-full p-0.5 transition ${hide ? "bg-indigo-600" : "bg-slate-300 dark:bg-slate-700"}`}><span className={`block h-5 w-5 rounded-full bg-white shadow transition ${hide ? "translate-x-5" : ""}`} /></button>
        </label>

        <div className="rounded-2xl border border-slate-200 p-4 dark:border-slate-700">
          <p className="flex items-center gap-2 font-bold"><Bell size={17} className="text-indigo-600" /> Notifikasi</p>
          <div className="mt-3 space-y-2.5 text-sm font-semibold">
            <label className="flex items-center gap-2.5"><input type="checkbox" checked={notif.pollEnded} onChange={e => setNotif(n => ({ ...n, pollEnded: e.target.checked }))} className="h-4.5 w-4.5 accent-indigo-600 h-[18px] w-[18px]" /> Beri tahu saat voting selesai</label>
            <label className="flex items-center gap-2.5"><input type="checkbox" checked={notif.newComment} onChange={e => setNotif(n => ({ ...n, newComment: e.target.checked }))} className="h-[18px] w-[18px] accent-indigo-600" /> Komentar baru di voting saya</label>
            <label className="flex items-center gap-2.5"><input type="checkbox" checked={notif.reports} onChange={e => setNotif(n => ({ ...n, reports: e.target.checked }))} className="h-[18px] w-[18px] accent-indigo-600" /> Laporan (khusus admin)</label>
          </div>
        </div>

        {msg && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">{msg}</p>}
        <button type="submit" className="btn-primary"><Save size={17} /> Simpan profil</button>
      </form>

      <div className="mt-4 rounded-3xl border border-rose-200 bg-rose-50 p-6 dark:border-rose-900 dark:bg-rose-950/30">
        <h2 className="font-extrabold text-rose-700 dark:text-rose-300">Hapus akun &amp; data pribadi</h2>
        <p className="mt-1 text-sm text-rose-600/80 dark:text-rose-300/80">Menghapus akun menghapus profil, suaramu, poin, dan riwayat voucher sesuai kebijakan privasi. Voting yang pernah kamu buat akan menjadi “Pengguna terhapus”.</p>
        <button onClick={hapusAkun} className="btn-danger mt-4"><Trash2 size={16} /> Hapus akun saya</button>
      </div>
    </div>
  );
}
