"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { BarChart3, Check, ChevronDown, ChevronUp, Crown, Flag, KeyRound, Lock, Medal, MessageCircle, Send, Share2, Ticket, Trash2, Trophy, Users, X } from "lucide-react";
import QrImage, { downloadQr } from "@/components/QrImage";
import { countdownParts, fmtDateTime, initials, avatarColor, statusLabel, typeLabel } from "@/lib/utils";

interface Opt { id: string; label: string; description: string; emoji: string; imageUrl: string; votes: number; percent: number; score: number; active: boolean; }
interface CommentT { id: string; body: string; authorName: string; userId: string | null; createdAt: string; }

const medal = (rank: number) => rank === 1 ? "🥇" : rank === 2 ? "🥈" : rank === 3 ? "🥉" : String(rank);

export default function PollPage() {
  const { slug } = useParams<{ slug: string }>();
  const [poll, setPoll] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [ranked, setRanked] = useState<string[]>([]);
  const [hasVoted, setHasVoted] = useState(false);
  const [joinCode, setJoinCode] = useState(() => { try { return sessionStorage.getItem("voteku_join_" + slug) || ""; } catch { return ""; } });
  const [showCode, setShowCode] = useState(false);
  const [voucherCode, setVoucherCode] = useState("");
  const [voting, setVoting] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [results, setResults] = useState<any>(null);
  const [comments, setComments] = useState<CommentT[]>([]);
  const [commentBody, setCommentBody] = useState("");
  const [commentName, setCommentName] = useState("");
  const [copied, setCopied] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [adminCode, setAdminCode] = useState(() => { try { const m = JSON.parse(localStorage.getItem("voteku_managed") || "{}"); return m[slug] || ""; } catch { return ""; } });
  const [manageMsg, setManageMsg] = useState("");
  const [nowTick, setNowTick] = useState(Date.now());
  const storedAdminCode = () => { try { const m = JSON.parse(localStorage.getItem("voteku_managed") || "{}"); return m[slug] || adminCode || ""; } catch { return adminCode || ""; } };
  const votedRef = useRef(false);

  const load = useCallback(async (silent = false) => {
    try {
      const ac = storedAdminCode();
      const r = await fetch(`/api/polls/${slug}${ac ? `?adminCode=${encodeURIComponent(ac)}` : ""}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Voting tidak ditemukan");
      setPoll(d.poll); setError("");
      const mine: { optionId: string; rank: number | null }[] = d.poll.myVotes || [];
      if (d.poll.type === "ranking" && mine.length) setRanked([...mine].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99)).map(m => m.optionId));
      if (d.poll.type === "multiple") setSelected(mine.map(m => m.optionId));
      if (d.poll.type === "single" && mine.length) setSelected([mine[0].optionId]);
      setHasVoted(mine.length > 0); votedRef.current = mine.length > 0;
      if (!silent) setLoading(false);
    } catch (e: any) { setError(e.message); setLoading(false); }
  }, [slug]);

  const loadResults = useCallback(async () => {
    try {
      const ac = storedAdminCode();
      const r = await fetch(`/api/polls/${slug}/results`, { headers: ac ? { "x-admin-code": ac } : {} });
      const d = await r.json();
      if (r.ok) setResults(d);
    } catch {}
  }, [slug]);

  const loadComments = useCallback(async () => {
    try { const r = await fetch(`/api/polls/${slug}/comments`); const d = await r.json(); if (r.ok) setComments(d.comments); } catch {}
  }, [slug]);

  useEffect(() => { load(); loadComments(); }, [load, loadComments]);
  useEffect(() => { loadResults(); const t = setInterval(loadResults, 5000); return () => clearInterval(t); }, [loadResults]);
  useEffect(() => { const t = setInterval(() => setNowTick(Date.now()), 1000); return () => clearInterval(t); }, []);

  const open = poll?.status === "active";
  const cd = useMemo(() => poll ? countdownParts(poll.endsAt) : null, [poll, nowTick]);
  const pageUrl = typeof window !== "undefined" ? window.location.href.split("#")[0] : "";

  function pick(optId: string) {
    if (!open) return;
    if (poll.type === "single") setSelected([optId]);
    else if (poll.type === "multiple") setSelected(s => s.includes(optId) ? s.filter(x => x !== optId) : (s.length >= poll.maxChoices ? s : [...s, optId]));
    else setRanked(r => r.includes(optId) ? r.filter(x => x !== optId) : [...r, optId]);
  }
  const moveRank = (idx: number, dir: -1 | 1) => setRanked(r => { const a = [...r]; const j = idx + dir; if (j < 0 || j >= a.length) return r; [a[idx], a[j]] = [a[j], a[idx]]; return a; });

  async function submitVote() {
    setVoting(true); setMsg(null);
    const payload: any = { joinCode: joinCode || undefined };
    if (poll.type === "single") payload.optionId = selected[0];
    if (poll.type === "multiple") payload.optionIds = selected;
    if (poll.type === "ranking") {
      if (ranked.length !== poll.options.length) { setMsg({ ok: false, text: `Urutkan semua ${poll.options.length} pilihan dulu (saat ini ${ranked.length}). Ketuk pilihan berurutan untuk menyusun peringkat.` }); setVoting(false); return; }
      payload.rankedOptionIds = ranked;
    }
    if ((poll.type === "single" && !selected.length) || (poll.type === "multiple" && !selected.length)) { setMsg({ ok: false, text: "Pilih jawabanmu dulu ya." }); setVoting(false); return; }
    try {
      const r = await fetch(`/api/polls/${slug}/vote`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Gagal mengirim suara");
      setHasVoted(true); votedRef.current = true;
      setMsg({ ok: true, text: `🎉 ${d.message}` });
      if (joinCode) sessionStorage.setItem("voteku_join_" + slug, joinCode.toUpperCase());
      await load(true); await loadResults();
    } catch (e: any) {
      if (e.message && /kode gabung/i.test(e.message)) setShowCode(true);
      setMsg({ ok: false, text: e.message });
    } finally { setVoting(false); }
  }

  async function cancelVote() {
    if (!confirm("Batalkan suaramu di voting ini?")) return;
    try {
      const r = await fetch(`/api/polls/${slug}/vote`, { method: "DELETE" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Gagal membatalkan");
      setHasVoted(false); votedRef.current = false; setSelected([]); setRanked([]);
      setMsg({ ok: true, text: d.message }); await load(true); await loadResults();
    } catch (e: any) { setMsg({ ok: false, text: e.message }); }
  }

  async function redeemVoucher() {
    setMsg(null);
    try {
      const r = await fetch("/api/vouchers/redeem", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: voucherCode, pollSlug: slug }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Voucher gagal ditukar");
      setMsg({ ok: true, text: `🎟️ ${d.message} — sekarang kirim suaramu.` });
      setVoucherCode(""); await loadResults();
    } catch (e: any) { setMsg({ ok: false, text: e.message }); }
  }

  async function sendComment(e: React.FormEvent) {
    e.preventDefault();
    try {
      const r = await fetch(`/api/polls/${slug}/comments`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ body: commentBody, authorName: commentName }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Gagal berkomentar");
      setCommentBody(""); loadComments();
    } catch (e: any) { setMsg({ ok: false, text: e.message }); }
  }
  async function deleteComment(id: string) {
    const r = await fetch(`/api/polls/${slug}/comments?id=${id}`, { method: "DELETE" });
    if (r.ok) loadComments(); else { const d = await r.json().catch(() => ({})); setMsg({ ok: false, text: d.error || "Gagal menghapus komentar" }); }
  }
  async function sendReport() {
    try {
      const r = await fetch("/api/reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pollSlug: slug, reason: reportReason }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Gagal melapor");
      setMsg({ ok: true, text: d.message }); setReportOpen(false); setReportReason("");
    } catch (e: any) { setMsg({ ok: false, text: e.message }); }
  }
  async function manage(action: string, extra: any = {}) {
    setManageMsg("");
    try {
      const r = await fetch(`/api/polls/${slug}/close`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, adminCode: adminCode || undefined, ...extra }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Gagal");
      setManageMsg("Berhasil: " + action); load();
    } catch (e: any) { setManageMsg(e.message); }
  }
  async function managePatch(patch: any) {
    setManageMsg("");
    try {
      const r = await fetch(`/api/polls/${slug}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ adminCode: adminCode || undefined, ...patch }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Gagal");
      setManageMsg("Pengaturan diperbarui."); load();
    } catch (e: any) { setManageMsg(e.message); }
  }
  const copyLink = async () => { try { await navigator.clipboard.writeText(pageUrl); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch {} };

  if (loading) return <div className="mx-auto max-w-3xl space-y-4 py-10"><div className="skeleton h-40 rounded-3xl" />{[1, 2, 3].map(i => <div key={i} className="skeleton h-20 rounded-3xl" />)}</div>;
  if (error || !poll) return (
    <div className="mx-auto max-w-xl py-16 text-center">
      <div className="text-6xl" aria-hidden>🔍</div>
      <h1 className="mt-4 text-2xl font-black">Voting tidak ditemukan</h1>
      <p className="mt-2 text-slate-500">{error || "Tautan mungkin salah atau voting sudah dihapus."}</p>
      <Link href="/" className="btn-primary mt-6">Kembali ke Beranda</Link>
    </div>
  );

  void nowTick;
  const showResults = results && !results.hidden;
  const rows = showResults ? results.rows : [];
  const mySelectionLabels = (poll.myVotes || []).map((m: any) => poll.options.find((o: Opt) => o.id === m.optionId)?.label).filter(Boolean);

  return (
    <div className="mx-auto max-w-3xl py-6 sm:py-8">
      <nav className="mb-4 text-sm font-semibold text-slate-500" aria-label="Ruang posisi"><Link href="/" className="hover:text-indigo-600">Beranda</Link> <span aria-hidden>/</span> <span className="text-slate-700 dark:text-slate-300">{poll.category}</span></nav>

      <article className="card overflow-hidden">
        <div className="relative bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-500 px-5 py-8 text-white sm:px-8">
          {poll.coverUrl && <><img src={poll.coverUrl} alt={`Sampul voting ${poll.title}`} className="absolute inset-0 h-full w-full object-cover opacity-30" /> <div className="absolute inset-0 bg-gradient-to-t from-indigo-900/60 to-transparent" /></>}
          <div className="relative">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`chip text-white ${open ? "bg-emerald-500" : "bg-slate-700"}`}><span className={`h-1.5 w-1.5 rounded-full ${open ? "animate-pulse bg-white" : "bg-white/70"}`} />{statusLabel[poll.status] ?? poll.status}</span>
              <span className="chip bg-white/20 backdrop-blur">{poll.category}</span>
              <span className="chip bg-white/20 backdrop-blur">{typeLabel[poll.type]}{poll.type === "multiple" ? ` · maks ${poll.maxChoices}` : ""}</span>
              {poll.featured && <span className="chip bg-amber-400 text-amber-950"><Crown size={12} /> Unggulan</span>}
            </div>
            <h1 className="mt-3 text-2xl font-black leading-tight sm:text-4xl"><span aria-hidden>{poll.emoji} </span>{poll.title}</h1>
            {poll.description && <p className="mt-3 max-w-2xl text-indigo-50/95">{poll.description}</p>}
            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-semibold text-indigo-100">
              <span className="flex items-center gap-1.5"><span className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-black text-white ${avatarColor(poll.ownerName)}`}>{initials(poll.ownerName)}</span> {poll.ownerName}</span>
              <span className="flex items-center gap-1"><Users size={15} /> {poll.totalVotes?.toLocaleString("id-ID") ?? 0} pemilih</span>
              <span>Berakhir {fmtDateTime(poll.endsAt)}</span>
            </div>
            {open && cd && (
              <div className="mt-5 flex gap-2" role="timer" aria-label={`Sisa waktu voting ${cd.hari} hari ${cd.jam} jam ${cd.menit} menit`}>
                {[{ v: cd.hari, l: "hari" }, { v: cd.jam, l: "jam" }, { v: cd.menit, l: "menit" }, { v: cd.detik, l: "detik" }].map(x => (
                  <div key={x.l} className="min-w-[62px] rounded-2xl bg-white/15 px-3 py-2 text-center backdrop-blur"><p className="text-xl font-black tabular-nums">{String(x.v).padStart(2, "0")}</p><p className="text-[11px] font-bold uppercase tracking-wide text-indigo-200">{x.l}</p></div>
                ))}
                <p className="self-center text-sm font-semibold text-indigo-100">lagi sampai voting ditutup</p>
              </div>
            )}
            {!open && poll.status === "closed" && <p className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-sm font-bold">🏁 Voting selesai — hasil akhir di bawah</p>}
          </div>
        </div>

        <div className="p-5 sm:p-7">
          {poll.voterRule !== "all" && (
            <p className="mb-4 flex items-start gap-2 rounded-2xl bg-amber-50 p-3.5 text-sm font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300"><Lock size={17} className="mt-0.5 shrink-0" />{poll.voterRule === "code" ? "Voting privat: perlu kode gabung dari pengelola untuk ikut memilih." : poll.voterRule === "login" ? "Voting ini khusus pengguna yang sudah masuk." : "Voting ini hanya untuk daftar email tertentu."}</p>
          )}

          {msg && <div role="status" className={`pop-in mb-4 rounded-2xl p-4 font-semibold ${msg.ok ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300"}`}>{msg.text}</div>}
          {hasVoted && open && <div className="pop-in mb-4 rounded-2xl bg-emerald-50 p-4 font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">✅ Kamu sudah memilih{mySelectionLabels.length ? <>: <b>{mySelectionLabels.join(", ")}</b></> : ""}. {poll.allowChangeVote ? "Kamu masih bisa mengubah pilihan sebelum voting selesai." : "Pembuat menonaktifkan perubahan pilihan."}</div>}
          {hasVoted && !open && <div className="mb-4 rounded-2xl bg-slate-100 p-4 font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">✅ Pilihanmu: <b>{mySelectionLabels.join(", ")}</b></div>}

          <h2 className="text-lg font-extrabold">{poll.type === "ranking" ? "Susun peringkatmu" : poll.type === "multiple" ? `Pilih sampai ${poll.maxChoices} jawaban` : "Pilih satu jawaban"}</h2>
          <p className="mt-1 text-sm text-slate-500">{poll.type === "ranking" ? "Ketuk pilihan berurutan: pertama = peringkat 1. Pakai tombol naik/turun untuk menyesuaikan." : "Ketuk kartu untuk memilih. Di HP semua mudah diketuk."}</p>

          {(showCode || poll.requireVoucher) && open && (
            <div className="mt-4 space-y-3">
              {poll.voterRule === "code" && (
                <div className="rounded-2xl border border-slate-200 p-4 dark:border-slate-700">
                  <label htmlFor="joinCode" className="label flex items-center gap-1.5"><KeyRound size={15} /> Kode gabung</label>
                  <div className="flex gap-2"><input id="joinCode" value={joinCode} onChange={e => setJoinCode(e.target.value.toUpperCase())} placeholder="Contoh: KELAS6" className="input font-mono uppercase" autoComplete="off" /><button type="button" onClick={() => setMsg({ ok: true, text: "Kode gabung tersimpan — kini kirim suaramu. Kode salah akan ditolak server." })} className="btn-secondary shrink-0">Pakai kode</button></div>
                </div>
              )}
              {poll.requireVoucher && (
                <div className="rounded-2xl border border-slate-200 p-4 dark:border-slate-700">
                  <label htmlFor="voucher" className="label flex items-center gap-1.5"><Ticket size={15} /> Voucher akses 1×</label>
                  <div className="flex gap-2"><input id="voucher" value={voucherCode} onChange={e => setVoucherCode(e.target.value.toUpperCase())} placeholder="VOTE-XXXX-XXXX" className="input font-mono uppercase" autoComplete="off" /><button type="button" onClick={redeemVoucher} className="btn-secondary shrink-0">Tukar</button></div>
                  <p className="mt-1.5 text-xs text-slate-400">Voucher hangus setelah dipakai memilih. Kode demo akses outing: <button type="button" className="font-mono font-bold underline" onClick={() => setVoucherCode("VOTE-AKSE-7Q2M")}>VOTE-AKSE-7Q2M</button></p>
                </div>
              )}
            </div>
          )}

          <div className="mt-4 space-y-3" role={poll.type === "ranking" ? undefined : "group"} aria-label="Pilihan voting">
            {poll.options.map((o: Opt, idx: number) => {
              const isSel = poll.type === "ranking" ? ranked.includes(o.id) : selected.includes(o.id);
              const rankPos = ranked.indexOf(o.id);
              return (
                <div key={o.id} className={`flex items-stretch gap-2 rounded-3xl border-2 p-3 transition ${isSel ? "border-indigo-600 bg-indigo-50 shadow-md shadow-indigo-600/10 dark:border-indigo-400 dark:bg-indigo-950/60" : "border-slate-200 bg-white hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-900"}`}>
                  <button type="button" onClick={() => pick(o.id)} disabled={!open} aria-pressed={isSel} aria-label={`${poll.type === "ranking" ? "Pilih peringkat untuk" : "Pilih"} ${o.label}`} className="flex flex-1 items-center gap-3 text-left disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded-2xl">
                    {o.imageUrl ? <img src={o.imageUrl} alt={`Gambar pilihan ${o.label}`} className="h-14 w-14 shrink-0 rounded-2xl object-cover" loading="lazy" /> : <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-100 to-violet-100 text-3xl dark:from-slate-800 dark:to-slate-700" aria-hidden>{o.emoji}</span>}
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 font-bold">
                        {poll.type === "ranking" && isSel && <span className="chip bg-indigo-600 text-white">#{rankPos + 1}</span>}
                        {isSel && poll.type !== "ranking" && <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-white"><Check size={13} /></span>}
                        <span className="truncate">{o.label}</span>
                      </span>
                      {o.description && <span className="mt-0.5 block text-sm text-slate-500 dark:text-slate-400">{o.description}</span>}
                    </span>
                    {poll.type === "ranking" && isSel && (
                      <span className="flex flex-col gap-1" onClick={e => e.stopPropagation()}>
                        <button type="button" disabled={!open || rankPos === 0} onClick={() => moveRank(rankPos, -1)} className="btn-ghost !px-1.5 !py-0.5 disabled:opacity-30" aria-label={`Naikkan ${o.label}`}><ChevronUp size={17} /></button>
                        <button type="button" disabled={!open || rankPos === ranked.length - 1} onClick={() => moveRank(rankPos, 1)} className="btn-ghost !px-1.5 !py-0.5 disabled:opacity-30" aria-label={`Turunkan ${o.label}`}><ChevronDown size={17} /></button>
                      </span>
                    )}
                  </button>
                </div>
              );
            })}
          </div>

          {poll.type === "multiple" && open && <p className="mt-2 text-sm font-semibold text-slate-500">Terpilih {selected.length} dari maksimal {poll.maxChoices}</p>}
          {poll.type === "ranking" && open && <p className="mt-2 text-sm font-semibold text-slate-500">Terurut {ranked.length} dari {poll.options.length} pilihan</p>}

          {open ? (
            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              <button onClick={submitVote} disabled={voting} className="btn-primary flex-1 !py-3.5 !text-base"><Send size={18} /> {voting ? "Mengirim…" : hasVoted ? "Kirim Perubahan Pilihan" : "Kirim Suara"}</button>
              {hasVoted && poll.allowChangeVote && <button onClick={cancelVote} className="btn-secondary !py-3.5">Batalkan Suara</button>}
            </div>
          ) : (
            <p className="mt-5 rounded-2xl bg-slate-100 p-4 text-center font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">🔒 Voting selesai — suara baru ditolak.</p>
          )}

          <div className="mt-6 flex flex-wrap gap-2">
            <button onClick={() => setShowShare(s => !s)} className="btn-secondary !px-4 text-sm" aria-expanded={showShare}><Share2 size={16} /> Bagikan</button>
            <a href={`https://wa.me/?text=${encodeURIComponent(`Ikut voting: ${poll.title} — ${pageUrl}`)}`} target="_blank" rel="noreferrer" className="btn-secondary !px-4 text-sm">WhatsApp</a>
            <a href={`https://t.me/share/url?url=${encodeURIComponent(pageUrl)}&text=${encodeURIComponent(poll.title)}`} target="_blank" rel="noreferrer" className="btn-secondary !px-4 text-sm">Telegram</a>
            <button onClick={copyLink} className="btn-secondary !px-4 text-sm">{copied ? <Check size={16} /> : <Share2 size={16} />} {copied ? "Tersalin!" : "Salin tautan"}</button>
            <button onClick={() => setReportOpen(s => !s)} className="btn-secondary !px-4 text-sm !text-rose-600 dark:!text-rose-400"><Flag size={15} /> Laporkan</button>
          </div>

          {showShare && (
            <div className="pop-in mt-4 flex flex-col items-center gap-3 rounded-3xl border border-slate-200 p-5 text-center dark:border-slate-700 sm:flex-row sm:text-left">
              <QrImage value={pageUrl} size={160} alt="QR code tautan voting ini" />
              <div>
                <p className="font-extrabold">Pindai untuk ikut voting</p>
                <p className="mt-1 break-all text-sm text-slate-500">{pageUrl}</p>
                <button onClick={() => downloadQr(pageUrl, `qr-${slug}.png`)} className="btn-primary mt-3 !px-4 !py-2 text-sm">Unduh QR PNG</button>
              </div>
            </div>
          )}
          {reportOpen && (
            <div className="pop-in mt-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 dark:border-rose-900 dark:bg-rose-950/40">
              <label htmlFor="report" className="label">Alasan laporan</label>
              <div className="flex gap-2"><input id="report" value={reportReason} onChange={e => setReportReason(e.target.value)} placeholder="Contoh: pilihan mengandung unsur tidak pantas" className="input" /><button onClick={sendReport} className="btn-danger shrink-0">Kirim laporan</button></div>
            </div>
          )}

          {/* Hasil & leaderboard */}
          <section className="mt-10" aria-label="Hasil voting">
            <h2 className="flex items-center gap-2 text-xl font-extrabold"><BarChart3 className="text-indigo-600" /> Hasil &amp; Peringkat</h2>
            {results?.hidden ? (
              <div className="mt-4 rounded-3xl border-2 border-dashed border-slate-300 p-8 text-center dark:border-slate-700">
                <div className="text-4xl" aria-hidden>🔒</div>
                <p className="mt-3 font-bold">{results.reason}</p>
                <p className="mt-1 text-sm text-slate-500">{poll.resultVisibility === "after_vote" ? "Kirim suaramu dulu untuk melihat hasil sementara." : poll.resultVisibility === "after_end" ? "Hasil akan dibuka otomatis saat voting selesai." : "Hasil hanya bisa dilihat pembuat voting."}</p>
              </div>
            ) : showResults ? (
              <div className="mt-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-slate-500">
                  <span className="flex items-center gap-1.5"><Users size={15} /> {results.totalVoters} pemilih · {results.totalVotes} suara masuk</span>
                  <span>Diperbarui {fmtDateTime(results.updatedAt)} · otomatis tiap 5 detik</span>
                </div>
                <ol className="mt-4 space-y-3">
                  {rows.map((r: any) => (
                    <li key={r.option.id} className={`rounded-3xl border p-4 ${r.isWinner ? "border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40" : "border-slate-200 dark:border-slate-700"}`}>
                      <div className="flex items-center gap-3">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-lg font-black dark:bg-slate-800" aria-label={`Peringkat ${r.rank}`}>{r.rank <= 3 ? medal(r.rank) : r.rank}</span>
                        <span className="text-2xl" aria-hidden>{r.option.emoji}</span>
                        <div className="min-w-0 flex-1">
                          <p className="flex flex-wrap items-center gap-2 font-extrabold">{r.option.label} {r.isWinner && <span className="chip bg-amber-400 text-amber-950"><Crown size={12} /> PEMENANG</span>} {r.rank === 2 && <span className="chip bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200">Runner-up</span>}</p>
                          <p className="text-xs font-semibold text-slate-500">{r.rank > 1 ? `Selisih ${r.gapToAbove} ${poll.type === "ranking" ? "poin" : "suara"} dari peringkat di atasnya` : "Peringkat teratas"} {poll.type === "ranking" ? `· skor peringkat ${r.score}` : `· ${r.votes} suara`}</p>
                        </div>
                        <div className="text-right"><p className="text-xl font-black text-indigo-600 dark:text-indigo-400">{r.percent}%</p><p className="text-xs font-semibold text-slate-400">{poll.type === "ranking" ? `${r.votes} pemilih` : `${r.votes} suara`}</p></div>
                      </div>
                      <div className="mt-3 h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" role="img" aria-label={`${r.option.label} ${r.percent} persen`}>
                        <div className="bar-anim h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-700" style={{ width: `${Math.max(r.percent > 0 ? 2 : 0, r.percent)}%` }} />
                      </div>
                    </li>
                  ))}
                </ol>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button onClick={async () => { const text = `🏆 Hasil Voting: ${poll.title}\n\n` + rows.map((r: any) => `${r.rank}. ${r.option.label} — ${r.percent}%`).join("\n") + `\n\n${pageUrl}`; try { await navigator.clipboard.writeText(text); setMsg({ ok: true, text: "Kartu hasil teks tersalin — tempel di WhatsApp/status." }); } catch {} }} className="btn-secondary !px-4 text-sm"><Trophy size={16} /> Salin kartu hasil</button>
                  <button onClick={loadResults} className="btn-ghost text-sm">↻ Perbarui sekarang</button>
                </div>
              </div>
            ) : <p className="mt-3 text-sm text-slate-400">Memuat hasil…</p>}
          </section>

          {/* Pengelola */}
          <details className="mt-10 rounded-3xl border border-slate-200 dark:border-slate-700">
            <summary className="cursor-pointer px-5 py-4 font-extrabold focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded-3xl">⚙️ Pengelola voting (kode admin)</summary>
            <div className="space-y-3 px-5 pb-5">
              <p className="text-sm text-slate-500">Masukkan kode admin yang kamu terima saat menerbitkan (atau masuk sebagai pemilik). Kode disimpan ter-hash di server.</p>
              <div className="flex gap-2">
                <input value={adminCode} onChange={e => setAdminCode(e.target.value)} placeholder="ADM-XXXX-XXXX" className="input font-mono" aria-label="Kode admin pengelola" />
                <button onClick={() => { try { const m = JSON.parse(localStorage.getItem("voteku_managed") || "{}"); m[slug] = adminCode; localStorage.setItem("voteku_managed", JSON.stringify(m)); } catch {} setManageMsg("Kode tersimpan di browser ini."); load(); }} className="btn-secondary shrink-0">Pakai kode</button>
              </div>
              {poll.canManage && <p className="chip bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">✓ Kamu pengelola voting ini</p>}
              {manageMsg && <p className="text-sm font-semibold text-slate-600 dark:text-slate-300" role="status">{manageMsg}</p>}
              <div className="flex flex-wrap gap-2">
                <button onClick={() => manage("close")} className="btn-secondary !px-4 text-sm">Tutup voting</button>
                <button onClick={() => manage("reopen")} className="btn-secondary !px-4 text-sm">Buka lagi</button>
                <button onClick={() => manage("lock_results")} className="btn-secondary !px-4 text-sm">Kunci hasil (hanya pembuat)</button>
                <button onClick={() => managePatch({ commentsEnabled: !poll.commentsEnabled })} className="btn-ghost text-sm">{poll.commentsEnabled ? "Matikan komentar" : "Aktifkan komentar"}</button>
                <button onClick={() => managePatch({ status: "hidden" })} className="btn-ghost text-sm !text-rose-600">Sembunyikan voting</button>
                <Link href="/saya" className="btn-ghost text-sm">Buka dasbor statistik →</Link>
              </div>
              <p className="text-xs text-slate-400">Log perubahan penting tersimpan di audit log voting (lihat di Voting Saya).</p>
            </div>
          </details>

          {/* Komentar */}
          {poll.commentsEnabled && (
            <section className="mt-10" aria-label="Komentar">
              <h2 className="flex items-center gap-2 text-xl font-extrabold"><MessageCircle className="text-indigo-600" /> Komentar ({comments.length})</h2>
              <form onSubmit={sendComment} className="mt-4 space-y-2">
                <div className="flex gap-2">
                  <input value={commentName} onChange={e => setCommentName(e.target.value)} placeholder="Nama tampil (opsional)" className="input !w-44 shrink-0" aria-label="Nama untuk komentar" maxLength={60} />
                  <input value={commentBody} onChange={e => setCommentBody(e.target.value)} placeholder="Tulis komentar yang sopan…" className="input" aria-label="Isi komentar" maxLength={600} required />
                  <button type="submit" className="btn-primary shrink-0 !px-4" aria-label="Kirim komentar"><Send size={17} /></button>
                </div>
              </form>
              <ul className="mt-4 space-y-3">
                {comments.map(c => (
                  <li key={c.id} className="flex gap-3 rounded-2xl bg-slate-50 p-3.5 dark:bg-slate-900">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-black text-white ${avatarColor(c.authorName)}`}>{initials(c.authorName)}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-500">{c.authorName} · {fmtDateTime(c.createdAt)} {poll.anonymous && "· anonim"}</p>
                      <p className="mt-0.5 text-[15px]">{c.body}</p>
                    </div>
                    <span className="flex shrink-0 gap-1">
                      <button onClick={() => { setReportOpen(true); setReportReason("Komentar bermasalah: " + c.body.slice(0, 60)); }} className="btn-ghost !px-2 !py-1 text-xs" aria-label="Laporkan komentar"><Flag size={14} /></button>
                      <button onClick={() => deleteComment(c.id)} className="btn-ghost !px-2 !py-1 text-xs !text-rose-500" aria-label="Hapus komentar saya"><Trash2 size={14} /></button>
                    </span>
                  </li>
                ))}
                {comments.length === 0 && <li className="rounded-2xl border-2 border-dashed border-slate-200 p-6 text-center text-sm font-semibold text-slate-400 dark:border-slate-700">Belum ada komentar. Jadilah yang pertama! 💬</li>}
              </ul>
            </section>
          )}
        </div>
        <button onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} className="sr-only">Kembali ke atas</button>
        <X className="hidden" />
      </article>
    </div>
  );
}
