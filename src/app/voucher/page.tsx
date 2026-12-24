"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BadgePercent, Check, Crown, Gift, History, Ticket, Zap } from "lucide-react";

const TYPE_INFO: Record<string, { label: string; emoji: string; desc: string }> = {
  access: { label: "Akses Voting 1×", emoji: "🎟️", desc: "Satu kode = satu kali ikut voting tertutup. Hangus sesudah suara terkirim." },
  premium: { label: "Premium", emoji: "👑", desc: "Fitur premium selama durasi voucher (mulai berjalan saat ditukar)." },
  featured: { label: "Voting Unggulan", emoji: "⭐", desc: "Voting milikmu tampil di bagian unggulan beranda selama durasi." },
  gift: { label: "Hadiah Pemilih", emoji: "🎁", desc: "Kode hadiah/undian sesudah memilih — dapat poin partisipasi." },
  discount: { label: "Diskon", emoji: "🏷️", desc: "Potongan paket premium bila pembayaran diaktifkan pemilik." },
  credit: { label: "Kredit Aplikasi", emoji: "💳", desc: "Saldo kredit untuk fitur berbayar." },
};

export default function VoucherPage() {
  const [code, setCode] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [previewBenefit, setPreviewBenefit] = useState<any>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [entitlements, setEntitlements] = useState<any[]>([]);
  const [loggedIn, setLoggedIn] = useState(false);
  const [pollSlug, setPollSlug] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  const loadMine = () => fetch("/api/vouchers/mine").then(r => r.json()).then(d => { if (r_ok(d)) { setHistory(d.history || []); setEntitlements(d.entitlements || []); setLoggedIn(!!d.loggedIn); } }).catch(() => {});
  function r_ok(d: any) { return d && Array.isArray(d.history); }
  useEffect(() => { loadMine(); }, []);

  async function checkAndConfirm() {
    setMsg(null); setConfirming(false); setPreviewBenefit(null);
    if (!code.trim()) { setMsg({ ok: false, text: "Masukkan kode voucher dulu." }); return; }
    // Pratinjau manfaat: kami validasi lewat redeem hanya sesudah konfirmasi.
    // Untuk pratinjau yang aman, tampilkan langkah konfirmasi dengan ringkasan kode.
    setConfirming(true);
  }

  async function redeem() {
    setBusy(true); setMsg(null);
    try {
      const r = await fetch("/api/vouchers/redeem", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: code.trim(), pollSlug: pollSlug || undefined }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Voucher gagal ditukar");
      setPreviewBenefit(d.benefit);
      setMsg({ ok: true, text: `🎉 ${d.message}${d.benefit.endsAt ? ` — berlaku sampai ${new Date(d.benefit.endsAt).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}` : ""}` });
      setCode(""); setConfirming(false); loadMine();
      if (d.benefit.type === "access" && d.benefit.pollSlug) setTimeout(() => router.push(`/poll/${d.benefit.pollSlug}`), 900);
    } catch (e: any) { setMsg({ ok: false, text: e.message }); setConfirming(false); }
    finally { setBusy(false); }
  }

  return (
    <div className="mx-auto max-w-5xl py-8">
      <div className="text-center">
        <p className="inline-flex items-center gap-2 rounded-full bg-violet-100 px-3 py-1 text-xs font-black text-violet-800 dark:bg-violet-950 dark:text-violet-300"><Ticket size={14} /> SISTEM VOUCHER VOTEKU</p>
        <h1 className="mt-3 text-3xl font-black sm:text-4xl">Tukar Voucher 🎟️</h1>
        <p className="mx-auto mt-2 max-w-xl text-slate-500 dark:text-slate-400">Voucher berbeda dari kode gabung &amp; kode admin: voucher memberi akses khusus, premium, unggulan, hadiah, diskon, atau kredit.</p>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <section className="card p-6 sm:p-7" aria-label="Tukar voucher">
            <h2 className="flex items-center gap-2 text-lg font-extrabold"><Zap className="text-amber-500" /> Masukkan kode voucher</h2>
            <label htmlFor="vcode" className="label mt-4">Kode voucher (format VOTE-XXXX-XXXX)</label>
            <div className="flex gap-2">
              <input id="vcode" value={code} onChange={e => { setCode(e.target.value.toUpperCase()); setConfirming(false); }} placeholder="VOTE-XXXX-XXXX" className="input font-mono text-base tracking-wider" autoComplete="off" maxLength={24} />
              <button onClick={checkAndConfirm} className="btn-primary shrink-0">Periksa</button>
            </div>
            {loggedIn && (
              <div className="mt-3">
                <label htmlFor="vpoll" className="label">Untuk voting mana? (voucher featured/access)</label>
                <input id="vpoll" value={pollSlug} onChange={e => setPollSlug(e.target.value)} placeholder="slug voting — contoh: pemilihan-ketua-osis-2026" className="input font-mono text-sm" />
              </div>
            )}
            {!loggedIn && <p className="mt-2 text-xs font-semibold text-amber-600 dark:text-amber-400">💡 Voucher premium/unggulan/kredit perlu akun. <Link href="/masuk" className="underline">Masuk dulu</Link> — voucher akses &amp; hadiah bisa ditukar tamu.</p>}

            {confirming && (
              <div className="pop-in mt-4 rounded-2xl border-2 border-indigo-200 bg-indigo-50 p-4 dark:border-indigo-800 dark:bg-indigo-950/50">
                <p className="font-extrabold">Periksa sebelum ditukar</p>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Kode <span className="font-mono font-bold">{code.trim() || "—"}</span> akan diperiksa di server (status, masa berlaku, sisa pemakaian). {pollSlug && <>Voting tujuan: <span className="font-mono font-semibold">{pollSlug}</span>.</>} Manfaat pastinya ditampilkan sesudah konfirmasi — penukaran bersifat sekali dan tidak bisa dibatalkan.</p>
                <div className="mt-3 flex gap-2">
                  <button onClick={redeem} disabled={busy} className="btn-primary !px-5">{busy ? "Menukar…" : "Ya, tukar sekarang"}</button>
                  <button onClick={() => setConfirming(false)} className="btn-secondary">Batal</button>
                </div>
              </div>
            )}
            {msg && <div role="status" className={`mt-4 rounded-2xl p-4 font-semibold ${msg.ok ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300"}`}>{msg.ok && <Check className="mr-1 inline" size={17} />}{msg.text}</div>}
            {previewBenefit && <p className="mt-2 text-sm font-bold text-indigo-600 dark:text-indigo-400">Manfaat: {previewBenefit.label} ({TYPE_INFO[previewBenefit.type]?.label || previewBenefit.type})</p>}

            <div className="mt-5 rounded-2xl bg-slate-50 p-4 text-sm dark:bg-slate-900">
              <p className="font-bold">🧪 Coba kode demo (mode demo):</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {[["VOTE-PREM-8K2M", "Premium 30 hari (perlu login)"], ["VOTE-AKSE-7Q2M", "Akses outing 1×"], ["VOTE-FEAT-3H8P", "Unggulan 7 hari (perlu login + slug)"], ["VOTE-HADIAH25", "Hadiah 25 poin"]].map(([c, l]) => (
                  <button key={c} onClick={() => { setCode(c); if (c.includes("AKSE")) setPollSlug("destinasi-outing-kelas-2026"); if (c.includes("FEAT")) setPollSlug("pemilihan-ketua-osis-2026"); }} className="rounded-full border border-dashed border-indigo-400 bg-white px-3 py-1.5 font-mono text-xs font-bold text-indigo-700 transition hover:bg-indigo-50 dark:bg-slate-950" title={l}>{c}</button>
                ))}
              </div>
              <p className="mt-2 text-xs text-slate-400">Klik kode demo untuk mengisinya. Percobaan salah berulang dikunci sementara (rate limit).</p>
            </div>
          </section>

          <section className="card p-6" aria-label="Jenis voucher">
            <h2 className="text-lg font-extrabold">Jenis voucher</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {Object.entries(TYPE_INFO).map(([k, v]) => (
                <div key={k} className="flex gap-3 rounded-2xl border border-slate-200 p-4 dark:border-slate-700">
                  <span className="text-3xl" aria-hidden>{v.emoji}</span>
                  <div><p className="font-extrabold">{v.label}</p><p className="mt-0.5 text-sm text-slate-500">{v.desc}</p></div>
                </div>
              ))}
            </div>
            <p className="mt-4 flex items-start gap-2 text-sm text-slate-500"><Gift size={16} className="mt-0.5 shrink-0" /> Pembayaran belum aktif: voucher hanya dibuat admin aplikasi untuk dibagikan manual. Kode bernilai disimpan ter-hash; kode asli hanya tampil sekali saat dibuat admin.</p>
          </section>
        </div>

        <div className="space-y-6">
          <section className="card p-6" aria-label="Manfaat aktif saya">
            <h2 className="flex items-center gap-2 font-extrabold"><Crown className="text-amber-500" size={19} /> Manfaat aktifku</h2>
            {entitlements.length === 0 ? <p className="mt-3 text-sm text-slate-500">{loggedIn ? "Belum ada premium/unggulan/kredit aktif. Tukar voucher premium untuk mencobanya 👑" : "Masuk untuk melihat manfaat premium & unggulanmu."} {/**/}</p> :
              <ul className="mt-3 space-y-2.5">{entitlements.map((e: any) => {
                const days = Math.max(0, Math.ceil((+new Date(e.endsAt) - Date.now()) / 86400000));
                return <li key={e.id} className="rounded-2xl bg-amber-50 p-3.5 dark:bg-amber-950/40"><p className="font-extrabold capitalize">{e.type === "premium" ? "👑 Premium" : e.type === "featured" ? "⭐ Voting unggulan" : "💳 Kredit"}</p><p className="text-sm text-slate-600 dark:text-slate-300">Berakhir {new Date(e.endsAt).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })} · sisa {days} hari</p></li>;
              })}</ul>}
            {!loggedIn && <Link href="/masuk" className="btn-primary mt-4 w-full">Masuk / Daftar</Link>}
          </section>

          <section className="card p-6" aria-label="Riwayat voucher">
            <h2 className="flex items-center gap-2 font-extrabold"><History size={19} /> Riwayat penukaran</h2>
            {history.length === 0 ? <p className="mt-3 text-sm text-slate-500">Belum ada voucher yang kamu tukar. Kode tersamar (••••XXXX) ditampilkan demi keamanan.</p> :
              <ul className="mt-3 space-y-2.5">{history.map((h: any) => (
                <li key={h.id} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 p-3.5 dark:border-slate-700">
                  <div><p className="font-mono text-sm font-bold">{h.codeMasked}</p><p className="text-xs text-slate-500">{TYPE_INFO[h.type]?.label || h.type} · {h.label}</p></div>
                  <span className="text-right text-xs font-semibold text-slate-400">{new Date(h.redeemedAt).toLocaleDateString("id-ID")}<br />{h.pollSlug && <Link href={`/poll/${h.pollSlug}`} className="text-indigo-600 underline">buka voting</Link>}</span>
                </li>))}</ul>}
          </section>

          <div className="rounded-3xl bg-gradient-to-br from-indigo-600 to-violet-600 p-6 text-white">
            <p className="flex items-center gap-2 font-extrabold"><BadgePercent /> Punya banyak peserta?</p>
            <p className="mt-1.5 text-sm text-indigo-100">Admin aplikasi bisa membuat voucher massal (10/50/100 kode), menonaktifkan yang bocor, mencetak QR, dan mengekspor CSV dari halaman Admin.</p>
            <Link href="/admin" className="mt-4 inline-flex rounded-full bg-white px-5 py-2.5 text-sm font-extrabold text-indigo-700">Buka halaman Admin</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
