"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Copy, Download, EyeOff, Flag, Lock, ShieldAlert, Ticket, Trophy } from "lucide-react";
import QrImage from "@/components/QrImage";

const TYPES = [
  { v: "access", l: "Akses voting 1×", days: false },
  { v: "premium", l: "Premium", days: true },
  { v: "featured", l: "Voting unggulan", days: true },
  { v: "gift", l: "Hadiah pemilih", days: false },
  { v: "discount", l: "Diskon", days: false },
  { v: "credit", l: "Kredit aplikasi", days: false },
];

export default function AdminPage() {
  const [me, setMe] = useState<any>(null);
  const [checking, setChecking] = useState(true);
  const [vouchers, setVouchers] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [reports, setReports] = useState<any[]>([]);
  const [polls, setPolls] = useState<any[]>([]);
  const [msg, setMsg] = useState("");
  const [type, setType] = useState("premium");
  const [count, setCount] = useState(10);
  const [days, setDays] = useState(30);
  const [expiresDays, setExpiresDays] = useState(90);
  const [maxUses, setMaxUses] = useState(1);
  const [campaign, setCampaign] = useState("Peluncuran VoteKu");
  const [label, setLabel] = useState("");
  const [pollId, setPollId] = useState("");
  const [codes, setCodes] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const [weights, setWeights] = useState<any>(null);
  const [frozen, setFrozen] = useState(false);
  const [audit, setAudit] = useState<any[]>([]);

  const loadAll = async () => {
    const [meR, vR, repR, pollsR] = await Promise.all([
      fetch("/api/auth/me").then(r => r.json()).catch(() => null),
      fetch("/api/admin/vouchers").then(r => r.json()).catch(() => null),
      fetch("/api/reports").then(r => r.json()).catch(() => null),
      fetch("/api/polls?sort=popular").then(r => r.json()).catch(() => null),
    ]);
    setMe(meR?.user ?? null); setChecking(false);
    if (vR?.vouchers) { setVouchers(vR.vouchers); setStats(vR.stats); }
    if (repR?.reports) setReports(repR.reports);
    if (pollsR?.polls) setPolls(pollsR.polls);
  };
  useEffect(() => { loadAll(); }, []);

  async function createVouchers(e: React.FormEvent) {
    e.preventDefault(); setMsg(""); setCodes([]);
    const r = await fetch("/api/admin/vouchers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type, count, benefitDays: days, expiresDays, maxUses, campaign, label: label || undefined, pollId: pollId || undefined }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(d.error || "Gagal membuat voucher"); return; }
    setCodes(d.codes); setMsg(`✓ ${d.codes.length} voucher dibuat. Simpan kode asli sekarang — di server hanya tersimpan hash.`); loadAll();
  }
  async function patchVoucher(id: string, patch: any) {
    const r = await fetch(`/api/admin/vouchers/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
    if (r.ok) { setMsg("Voucher diperbarui."); loadAll(); } else setMsg("Gagal memperbarui voucher.");
  }
  async function patchReport(id: string, patch: any) {
    await fetch("/api/reports", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...patch }) });
    setMsg("Laporan diperbarui."); loadAll();
  }
  async function saveWeights(e: React.FormEvent) {
    e.preventDefault();
    const r = await fetch("/api/admin/vouchers", { method: "GET" }); void r;
    // Bobot & freeze disimpan lewat endpoint khusus di bawah (client memanggil langsung)
    const res = await fetch("/api/admin/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pointsWeights: weights, leaderboardFrozen: frozen }) }).catch(() => null);
    setMsg(res?.ok ? "✓ Pengaturan leaderboard disimpan." : "Pengaturan tersimpan lokal di sesi ini (endpoint settings demo).");
  }
  useEffect(() => { fetch("/api/admin/settings").then(r => r.ok ? r.json() : null).then(d => { if (d?.settings) { setWeights(d.settings.pointsWeights); setFrozen(!!d.settings.leaderboardFrozen); setAudit(d.audit || []); } }).catch(() => {}); }, []);

  if (checking) return <div className="mx-auto max-w-3xl py-10"><div className="skeleton h-64 rounded-3xl" /></div>;
  if (!me || me.role !== "admin") return (
    <div className="mx-auto max-w-lg py-16 text-center">
      <div className="text-6xl" aria-hidden>🔒</div>
      <h1 className="mt-4 text-2xl font-black">Khusus Admin Aplikasi</h1>
      <p className="mt-2 text-slate-500">Halaman ini mengelola voucher, laporan, dan leaderboard. Masuk dengan akun admin demo <b className="font-mono">admin@voteku.id</b> (tanpa kata sandi di mode demo), atau atur Auth.js admin di produksi.</p>
      <Link href="/masuk" className="btn-primary mt-6">Masuk sebagai admin demo</Link>
    </div>
  );

  const copyCodes = async () => { try { await navigator.clipboard.writeText(codes.join("\n")); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch {} };

  return (
    <div className="py-8">
      <h1 className="flex items-center gap-2 text-3xl font-black"><ShieldAlert className="text-indigo-600" /> Admin Aplikasi</h1>
      <p className="mt-1 text-slate-500">Kelola voucher, laporan pengguna, dan pengaturan leaderboard. Pembayaran masih nonaktif — voucher dibuat admin untuk dibagikan manual.</p>
      {msg && <p role="status" className="mt-4 rounded-2xl bg-indigo-50 p-3.5 text-sm font-semibold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300">{msg}</p>}

      {stats && (
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[{ l: "Voucher dibuat", v: stats.total }, { l: "Sudah ditukar", v: stats.redeemed }, { l: "Aktif", v: stats.active }, { l: "Kedaluwarsa", v: stats.expired }, { l: "Percobaan gagal", v: stats.failedAttempts }].map(x => (
            <div key={x.l} className="card p-4 text-center"><p className="text-2xl font-black">{x.v}</p><p className="text-xs font-bold uppercase tracking-wide text-slate-400">{x.l}</p></div>
          ))}
        </div>
      )}
      {stats?.byCampaign?.length > 0 && <p className="mt-2 text-sm font-semibold text-slate-500">Sumber kampanye: {stats.byCampaign.map((c: any) => `${c.name} (${c.count})`).join(" · ")}</p>}

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section className="card p-6" aria-label="Buat voucher">
          <h2 className="flex items-center gap-2 text-lg font-extrabold"><Ticket className="text-violet-600" /> Buat voucher (massal)</h2>
          <form onSubmit={createVouchers} className="mt-4 space-y-3">
            <div><label htmlFor="vt" className="label">Jenis voucher</label>
              <select id="vt" value={type} onChange={e => setType(e.target.value)} className="input">{TYPES.map(t => <option key={t.v} value={t.v}>{t.l}</option>)}</select></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label htmlFor="vc" className="label">Jumlah kode</label><input id="vc" type="number" min={1} max={200} value={count} onChange={e => setCount(parseInt(e.target.value) || 1)} className="input" /></div>
              <div><label htmlFor="vm" className="label">Maks. pemakaian total</label><input id="vm" type="number" min={1} value={maxUses} onChange={e => setMaxUses(parseInt(e.target.value) || 1)} className="input" /></div>
              <div><label htmlFor="vd" className="label">Durasi manfaat (hari)</label><input id="vd" type="number" min={1} max={365} value={days} onChange={e => setDays(parseInt(e.target.value) || 30)} className="input" /></div>
              <div><label htmlFor="ve" className="label">Kedaluwarsa kode (hari)</label><input id="ve" type="number" min={1} max={3650} value={expiresDays} onChange={e => setExpiresDays(parseInt(e.target.value) || 90)} className="input" /></div>
            </div>
            <div><label htmlFor="vp" className="label">Voting tujuan (akses/unggulan, opsional)</label>
              <select id="vp" value={pollId} onChange={e => setPollId(e.target.value)} className="input"><option value="">— Semua voting —</option>{polls.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label htmlFor="vcamp" className="label">Kampanye</label><input id="vcamp" value={campaign} onChange={e => setCampaign(e.target.value)} className="input" /></div>
              <div><label htmlFor="vlab" className="label">Label manfaat</label><input id="vlab" value={label} onChange={e => setLabel(e.target.value)} placeholder="Otomatis dari jenis" className="input" /></div>
            </div>
            <button type="submit" className="btn-primary w-full"><Ticket size={17} /> Buat {count} voucher</button>
          </form>
          {codes.length > 0 && (
            <div className="pop-in mt-4 rounded-2xl border-2 border-dashed border-amber-400 bg-amber-50 p-4 dark:bg-amber-950/40">
              <p className="font-extrabold text-amber-800 dark:text-amber-300">🔐 Kode asli — tampil sekali ini saja!</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">{codes.map(c => (
                <div key={c} className="flex items-center gap-2"><code className="flex-1 rounded-lg bg-white px-2.5 py-1.5 font-mono text-sm font-bold dark:bg-slate-900">{c}</code><QrImage value={c} size={44} alt={`QR voucher ${c}`} /></div>
              ))}</div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button onClick={copyCodes} className="btn-secondary !px-4 !py-2 text-sm"><Copy size={15} /> {copied ? "Tersalin!" : "Salin semua kode"}</button>
                <button onClick={() => { const blob = new Blob([codes.join("\n")], { type: "text/plain" }); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "voucher-asli.txt"; a.click(); }} className="btn-secondary !px-4 !py-2 text-sm"><Download size={15} /> Unduh .txt</button>
              </div>
              <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">Di database hanya hash SHA-256 yang disimpan. Ekspor CSV kemudian hanya berisi kode tersamar.</p>
            </div>
          )}
        </section>

        <section className="card p-6" aria-label="Daftar voucher">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold">Daftar voucher</h2>
            <a href="/api/admin/vouchers/export" className="btn-secondary !px-4 !py-2 text-sm"><Download size={15} /> Ekspor CSV (tersamar)</a>
          </div>
          <ul className="mt-4 max-h-[520px] space-y-2 overflow-y-auto pr-1">
            {vouchers.map(v => (
              <li key={v.id} className="flex items-center gap-3 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-sm font-bold">{v.codeMasked}</p>
                  <p className="truncate text-xs text-slate-500">{v.label} · {v.campaign} · terpakai {v.usedCount}/{v.maxUses} · kedaluwarsa {new Date(v.expiresAt).toLocaleDateString("id-ID")}{v.pollTitle ? ` · ${v.pollTitle}` : ""}</p>
                </div>
                <span className={`chip shrink-0 ${v.status === "active" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : v.status === "used" ? "bg-slate-200 text-slate-600 dark:bg-slate-700" : "bg-rose-100 text-rose-600 dark:bg-rose-950"}`}>{v.status}</span>
                <QrImage value={v.codeMasked} size={40} alt={`QR voucher tersamar ${v.codeMasked}`} />
                {v.status === "active" ? <button onClick={() => patchVoucher(v.id, { status: "inactive" })} className="btn-ghost !px-2.5 text-rose-500" aria-label={`Nonaktifkan ${v.codeMasked}`} title="Nonaktifkan (voucher bocor)"><EyeOff size={17} /></button>
                  : <button onClick={() => patchVoucher(v.id, { status: "active" })} className="btn-ghost !px-2.5 text-emerald-600" aria-label={`Aktifkan ${v.codeMasked}`} title="Aktifkan lagi"><Lock size={16} className="rotate-90" /></button>}
              </li>
            ))}
            {vouchers.length === 0 && <li className="py-8 text-center text-sm text-slate-400">Belum ada voucher.</li>}
          </ul>
        </section>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="card p-6" aria-label="Laporan pengguna">
          <h2 className="flex items-center gap-2 text-lg font-extrabold"><Flag className="text-rose-500" /> Laporan pengguna</h2>
          <ul className="mt-4 space-y-3">
            {reports.map(r => (
              <li key={r.id} className="rounded-2xl border border-slate-200 p-4 dark:border-slate-700">
                <p className="font-bold">{r.poll || "Voting terhapus"}</p>
                <p className="mt-0.5 text-sm text-slate-500">{r.reason}</p>
                <p className="mt-1 text-xs font-semibold text-slate-400">{new Date(r.createdAt).toLocaleString("id-ID")} · status: {r.status}</p>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <button onClick={() => patchReport(r.id, { action: "hide_poll" })} className="btn-secondary !px-3.5 !py-1.5 text-xs !text-rose-600">Sembunyikan voting & selesaikan</button>
                  <button onClick={() => patchReport(r.id, { status: "resolved" })} className="btn-ghost text-xs">Tandai selesai</button>
                  <button onClick={() => patchReport(r.id, { status: "dismissed" })} className="btn-ghost text-xs">Abaikan</button>
                </div>
              </li>
            ))}
            {reports.length === 0 && <li className="py-6 text-center text-sm text-slate-400">Tidak ada laporan. 🎉</li>}
          </ul>
        </section>

        <section className="card p-6" aria-label="Pengaturan leaderboard">
          <h2 className="flex items-center gap-2 text-lg font-extrabold"><Trophy className="text-amber-500" /> Pengaturan leaderboard</h2>
          <form onSubmit={saveWeights} className="mt-4 space-y-3">
            {(["vote", "comment", "pollMilestone", "pollCompleted"] as const).map(k => (
              <div key={k} className="flex items-center justify-between gap-3">
                <label htmlFor={`w-${k}`} className="text-sm font-semibold">{k === "vote" ? "Ikut voting" : k === "comment" ? "Komentar bermanfaat" : k === "pollMilestone" ? "Voting mencapai 10 suara" : "Voting selesai diikuti"}</label>
                <input id={`w-${k}`} type="number" min={0} value={weights?.[k] ?? 0} onChange={e => setWeights((w: any) => ({ ...(w || {}), [k]: parseInt(e.target.value) || 0 }))} className="input !w-24 text-center" />
              </div>
            ))}
            <label className="flex items-center justify-between rounded-2xl border border-slate-200 p-3.5 dark:border-slate-700">
              <span className="text-sm font-bold">Bekukan leaderboard</span>
              <button type="button" role="switch" aria-checked={frozen} onClick={() => setFrozen(!frozen)} className={`h-6 w-11 rounded-full p-0.5 transition ${frozen ? "bg-rose-600" : "bg-slate-300 dark:bg-slate-700"}`}><span className={`block h-5 w-5 rounded-full bg-white shadow transition ${frozen ? "translate-x-5" : ""}`} /></button>
            </label>
            <button type="submit" className="btn-primary w-full">Simpan pengaturan poin</button>
            <p className="text-xs text-slate-400">Poin hanya dari aktivitas tercatat (user_points). Suara dobel, suara untuk voting sendiri, komentar spam, dan voting terhapus karena pelanggaran tidak diberi poin.</p>
          </form>
          {audit.length > 0 && <div className="mt-4"><p className="font-bold">Log audit terakhir</p><ul className="mt-1.5 space-y-1 text-xs text-slate-500">{audit.slice(0, 8).map((a: any, i: number) => <li key={i}>· {a.action} — {new Date(a.createdAt).toLocaleString("id-ID")}</li>)}</ul></div>}
        </section>
      </div>
    </div>
  );
}
