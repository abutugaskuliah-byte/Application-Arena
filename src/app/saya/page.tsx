"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BarChart3, Copy, Download, KeyRound, Lock, Pencil, Plus, RotateCcw, Trash2, Trophy } from "lucide-react";
import QrImage, { downloadQr } from "@/components/QrImage";
import { statusLabel, timeLeft } from "@/lib/utils";

export default function SayaPage() {
  const [polls, setPolls] = useState<any[]>([]);
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [codeInput, setCodeInput] = useState("");
  const [msg, setMsg] = useState("");
  const [tab, setTab] = useState("all");
  const [editing, setEditing] = useState<string | null>(null);

  const managed = useCallback(() => { try { return JSON.parse(localStorage.getItem("voteku_managed") || "{}"); } catch { return {}; } }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const m = encodeURIComponent(JSON.stringify(managed()));
      const r = await fetch(`/api/my-polls?manage=${m}`);
      const d = await r.json();
      setPolls(d.polls || []); setUser(d.user);
    } catch {} finally { setLoading(false); }
  }, [managed]);
  useEffect(() => { load(); }, [load]);

  const addByCode = () => {
    const code = codeInput.trim().toUpperCase();
    if (!code) return;
    // Cari slug dari kode: coba semua slug publik? Lebih praktis: minta slug+code via pemisah "slug:CODE" atau minta user membuka tautan voting lalu menempel kode di panel pengelola.
    const parts = codeInput.includes(":") ? codeInput.split(":") : null;
    try {
      const m = managed();
      if (parts) m[parts[0].trim()] = parts[1].trim().toUpperCase();
      else setMsg("Format: slug-voting:KODE-ADMIN (slug ada di akhir tautan voting). Contoh: menu-makan-siang:ADM-XXXX-XXXX");
      localStorage.setItem("voteku_managed", JSON.stringify(m));
      if (parts) { setMsg("Kode ditambahkan! Memuat votingmu…"); load(); }
    } catch { setMsg("Format kode tidak valid."); }
  };

  const del = async (p: any) => {
    if (!confirm(`Hapus "${p.title}"? Voting masuk tempat sampah 30 hari dan tidak tampil publik.`)) return;
    const codes = managed();
    const r = await fetch(`/api/polls/${p.slug}?adminCode=${encodeURIComponent(polls.find(x => x.slug === p.slug) && codes[p.slug] || "")}`, { method: "DELETE" });
    const d = await r.json().catch(() => ({}));
    setMsg(r.ok ? d.message : (d.error || "Gagal menghapus")); load();
  };
  const patch = async (p: any, patchBody: any) => {
    const codes = managed();
    const r = await fetch(`/api/polls/${p.slug}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ adminCode: codes[p.slug], ...patchBody }) });
    const d = await r.json().catch(() => ({}));
    if (r.ok) { setMsg("✓ Diperbarui: " + p.title); setEditing(null); load(); } else setMsg(d.error || "Gagal memperbarui");
  };
  const duplicate = async (p: any) => {
    const codes = managed();
    const r = await fetch(`/api/polls/${p.slug}${codes[p.slug] ? `?adminCode=${encodeURIComponent(codes[p.slug])}` : ""}`);
    const d = await r.json().catch(() => null);
    if (!r.ok || !d?.poll) { setMsg("Tidak bisa menyalin voting ini."); return; }
    const full = d.poll;
    const body = { title: full.title + " (Salinan)", description: full.description, category: full.category, coverUrl: full.coverUrl, emoji: full.emoji, options: full.options, type: full.type, maxChoices: full.maxChoices, endsAt: new Date(Date.now() + 7 * 86400000).toISOString(), startsAt: new Date().toISOString(), resultVisibility: full.resultVisibility, voterRule: "all", allowChangeVote: full.allowChangeVote, anonymous: full.anonymous, commentsEnabled: full.commentsEnabled, shareResultsPublic: full.shareResultsPublic, status: "draft" };
    const cr = await fetch("/api/polls", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const cd = await cr.json().catch(() => ({}));
    if (!cr.ok) { setMsg(cd.error || "Gagal menyalin"); return; }
    try { const m = managed(); m[cd.slug] = cd.adminCode; localStorage.setItem("voteku_managed", JSON.stringify(m)); } catch {}
    setMsg("Salinan dibuat sebagai draft. Buka untuk menerbitkannya."); load();
    void codes;
  };

  const tabs = [{ id: "all", l: "Semua" }, { id: "draft", l: "Draft" }, { id: "active", l: "Aktif" }, { id: "closed", l: "Selesai" }, { id: "archived", l: "Arsip" }];
  const filtered = tab === "all" ? polls : polls.filter(p => p.status === tab);
  const totalVotes = polls.reduce((a, p) => a + (p.totalVotes || 0), 0);
  const todayVotes = polls.reduce((a, p) => a + (p.todayVotes || 0), 0);

  return (
    <div className="py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-black"><BarChart3 className="text-indigo-600" /> Voting Saya</h1>
          <p className="mt-1 text-slate-500 dark:text-slate-400">{user ? `Masuk sebagai ${user.name}. ` : "Voting yang kamu buat di browser ini (atau pakai kode admin). "}Kelola, ubah, dan unduh hasilnya di sini.</p>
        </div>
        <Link href="/buat" className="btn-primary"><Plus size={17} /> Buat Voting</Link>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[{ l: "Total voting", v: polls.length, e: "🗳️" }, { l: "Total pemilih", v: totalVotes.toLocaleString("id-ID"), e: "👥" }, { l: "Suara hari ini", v: todayVotes, e: "⚡" }, { l: "Sedang buka", v: polls.filter(p => p.status === "active").length, e: "🟢" }].map(x => (
          <div key={x.l} className="card p-4"><p className="text-2xl" aria-hidden>{x.e}</p><p className="mt-1 text-2xl font-black">{x.v}</p><p className="text-xs font-bold uppercase tracking-wide text-slate-400">{x.l}</p></div>
        ))}
      </div>

      <div className="card mt-5 flex flex-col gap-2 p-4 sm:flex-row sm:items-center">
        <p className="flex items-center gap-2 font-bold"><KeyRound size={17} className="text-indigo-600" /> Kelola voting dengan kode admin</p>
        <div className="flex flex-1 gap-2">
          <input value={codeInput} onChange={e => setCodeInput(e.target.value)} placeholder="slug-voting:ADM-XXXX-XXXX" className="input font-mono text-sm" aria-label="Slug dan kode admin" />
          <button onClick={addByCode} className="btn-secondary shrink-0">Tambah</button>
        </div>
      </div>
      <p className="mt-1.5 text-xs text-slate-400">Slug ada di akhir tautan voting (…/poll/<b>slug-ini</b>). Kode admin hanya disimpan (ter-hash) di server; di browser ini tersimpan lokal agar kamu bisa mengelola.</p>
      {msg && <p className="mt-3 rounded-2xl bg-indigo-50 p-3.5 text-sm font-semibold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300" role="status">{msg}</p>}

      <div className="mt-6 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Filter daftar voting">
        {tabs.map(t => <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={`shrink-0 rounded-full px-4 py-2 text-sm font-bold transition ${tab === t.id ? "bg-indigo-600 text-white shadow" : "border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"}`}>{t.l} ({t.id === "all" ? polls.length : polls.filter(p => p.status === t.id).length})</button>)}
      </div>

      {loading ? <div className="mt-6 space-y-3">{[1, 2].map(i => <div key={i} className="skeleton h-36 rounded-3xl" />)}</div>
        : filtered.length === 0 ? (
          <div className="card mt-6 px-6 py-14 text-center">
            <div className="text-5xl" aria-hidden>🗳️</div>
            <h2 className="mt-3 text-xl font-black">{polls.length ? "Tidak ada voting pada tab ini" : "Belum ada voting milikmu"}</h2>
            <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">{polls.length ? "Pilih tab lain di atas." : "Buat voting pertamamu, atau tambahkan voting yang kamu kelola lewat kode admin di atas."}</p>
            {!polls.length && <Link href="/buat" className="btn-primary mt-5"><Plus size={17} /> Buat Voting Pertama</Link>}
          </div>
        ) : (
          <ul className="mt-6 space-y-4">
            {filtered.map(p => {
              const maxDay = Math.max(1, ...p.perDay);
              return (
                <li key={p.id} className="card pop-in p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`chip text-white ${p.status === "active" ? "bg-emerald-500" : p.status === "closed" ? "bg-slate-600" : "bg-slate-400"}`}>{statusLabel[p.status] ?? p.status}</span>
                        <span className="chip bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">{p.category}</span>
                        {p.featured && <span className="chip bg-amber-400 text-amber-950">⭐ Unggulan</span>}
                        <span className="text-xs font-semibold text-slate-400">{p.status === "active" ? timeLeft(p.endsAt) : ""} · {p.totalVotes} pemilih · {p.views} tampilan</span>
                      </div>
                      <Link href={`/poll/${p.slug}`} className="mt-2 block text-lg font-extrabold leading-snug hover:text-indigo-600"><span aria-hidden>{p.emoji} </span>{p.title}</Link>
                      {p.topOption && <p className="mt-1 text-sm text-slate-500">Pilihan teratas: <b>{p.topOption.emoji} {p.topOption.label}</b> ({p.topOption.votes} suara)</p>}
                    </div>
                    <QrImage value={`${typeof window !== "undefined" ? window.location.origin : ""}/poll/${p.slug}`} size={84} alt={`QR voting ${p.title}`} />
                  </div>

                  <div className="mt-4">
                    <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-slate-400">Suara 7 hari terakhir</p>
                    <div className="flex h-16 items-end gap-1.5" role="img" aria-label={`Grafik suara 7 hari: ${p.perDay.join(", ")}`}>
                      {p.perDay.map((v: number, i: number) => <div key={i} className="flex flex-1 flex-col items-center gap-1"><span className="text-[10px] font-bold text-slate-400">{v || ""}</span><div className="w-full rounded-t-lg bg-gradient-to-t from-indigo-500 to-violet-400 transition-all" style={{ height: `${Math.max(4, (v / maxDay) * 44)}px` }} /></div>)}
                    </div>
                  </div>

                  {editing === p.id ? <EditForm poll={p} onSave={(patchBody: any) => patch(p, patchBody)} onCancel={() => setEditing(null)} /> : null}

                  <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <Link href={`/poll/${p.slug}`} className="btn-primary !px-4 !py-2 text-sm">Buka voting</Link>
                    <button onClick={() => setEditing(editing === p.id ? null : p.id)} className="btn-secondary !px-4 !py-2 text-sm"><Pencil size={15} /> Edit</button>
                    <button onClick={() => duplicate(p)} className="btn-secondary !px-4 !py-2 text-sm"><Copy size={15} /> Salin jadi baru</button>
                    <button onClick={() => downloadQr(`${window.location.origin}/poll/${p.slug}`, `qr-${p.slug}.png`)} className="btn-secondary !px-4 !py-2 text-sm"><Download size={15} /> QR PNG</button>
                    <a href={`/api/polls/${p.slug}/export?adminCode=${encodeURIComponent(managed()[p.slug] || "")}`} className="btn-secondary !px-4 !py-2 text-sm"><Download size={15} /> Ekspor CSV</a>
                    <button onClick={async () => { try { const r = await fetch(`/api/polls/${p.slug}/export?format=text&adminCode=${encodeURIComponent(managed()[p.slug] || "")}`); const t = await r.text(); await navigator.clipboard.writeText(t); setMsg("Ringkasan hasil tersalin."); } catch {} }} className="btn-ghost text-sm"><Trophy size={15} /> Salin ringkasan</button>
                    {p.status === "active" && <button onClick={() => patch(p, { status: "closed" })} className="btn-ghost text-sm"><Lock size={15} /> Tutup</button>}
                    {p.status === "closed" && <button onClick={() => patch(p, { status: "active", endsAt: new Date(Date.now() + 86400000 * 2).toISOString() })} className="btn-ghost text-sm"><RotateCcw size={15} /> Buka lagi (+2 hari)</button>}
                    <button onClick={() => del(p)} className="btn-ghost text-sm !text-rose-600"><Trash2 size={15} /> Hapus</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
    </div>
  );
}

function EditForm({ poll, onSave, onCancel }: { poll: any; onSave: (p: any) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(poll.title);
  const [description, setDescription] = useState(poll.description);
  const toLocal = (iso: string) => { const d = new Date(iso); const pad = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const [endsAt, setEndsAt] = useState(toLocal(poll.endsAt));
  const [resultVisibility, setResultVisibility] = useState(poll.resultVisibility);
  const [commentsEnabled, setCommentsEnabled] = useState(poll.commentsEnabled);
  const [allowChangeVote, setAllowChangeVote] = useState(poll.allowChangeVote);
  const [anonymous, setAnonymous] = useState(poll.anonymous);
  const [shareResultsPublic, setShareResultsPublic] = useState(poll.shareResultsPublic);
  const [options, setOptions] = useState<any[]>(poll.options.map((o: any) => ({ id: o.id, label: o.label, emoji: o.emoji, description: o.description, active: o.active, votes: o.votes })));
  return (
    <div className="pop-in mt-4 space-y-3 rounded-2xl border-2 border-indigo-200 bg-indigo-50/50 p-4 dark:border-indigo-900 dark:bg-indigo-950/30">
      <p className="font-extrabold">Edit voting</p>
      <input value={title} onChange={e => setTitle(e.target.value)} className="input" aria-label="Judul" />
      <textarea value={description} onChange={e => setDescription(e.target.value)} rows={2} className="input" aria-label="Deskripsi" />
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor={`end-${poll.id}`}>Waktu selesai</label><input id={`end-${poll.id}`} type="datetime-local" value={endsAt} onChange={e => setEndsAt(e.target.value)} className="input" /></div>
        <div><label className="label" htmlFor={`vis-${poll.id}`}>Hasil tampil</label>
          <select id={`vis-${poll.id}`} value={resultVisibility} onChange={e => setResultVisibility(e.target.value)} className="input">
            <option value="live">Langsung</option><option value="after_vote">Sesudah memilih</option><option value="after_end">Sesudah selesai</option><option value="owner_only">Hanya pembuat</option>
          </select></div>
      </div>
      <div>
        <p className="label">Pilihan (yang sudah bersuara tidak bisa dihapus — hanya dinonaktifkan)</p>
        <div className="space-y-2">{options.map((o: any, i: number) => (
          <div key={o.id || i} className="flex items-center gap-2">
            <input value={o.emoji} onChange={e => setOptions(os => os.map((x, xi) => xi === i ? { ...x, emoji: e.target.value } : x))} className="input !w-14 text-center" aria-label={`Emoji ${o.label}`} />
            <input value={o.label} onChange={e => setOptions(os => os.map((x, xi) => xi === i ? { ...x, label: e.target.value } : x))} className="input" aria-label={`Label pilihan`} />
            <span className="shrink-0 text-xs font-bold text-slate-400">{o.votes} suara</span>
            <button type="button" onClick={() => setOptions(os => os.map((x, xi) => xi === i ? { ...x, active: !x.active } : x))} className={`chip shrink-0 ${o.active ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-600"}`}>{o.active ? "Aktif" : "Nonaktif"}</button>
            <button type="button" onClick={() => setOptions(os => os.filter((_, xi) => xi !== i))} className="btn-ghost !px-2 text-rose-500" aria-label={`Hapus ${o.label}`}><Trash2 size={16} /></button>
          </div>))}
        </div>
        <button type="button" onClick={() => setOptions(os => [...os, { id: undefined, label: "", emoji: "•", description: "", active: true, votes: 0 }])} className="btn-secondary mt-2 !px-4 !py-1.5 text-sm"><Plus size={14} /> Tambah pilihan</button>
      </div>
      <div className="flex flex-wrap gap-4 text-sm font-semibold">
        <label className="flex items-center gap-2"><input type="checkbox" checked={commentsEnabled} onChange={e => setCommentsEnabled(e.target.checked)} className="h-4 w-4 accent-indigo-600" /> Komentar aktif</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={allowChangeVote} onChange={e => setAllowChangeVote(e.target.checked)} className="h-4 w-4 accent-indigo-600" /> Boleh ganti pilihan</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={anonymous} onChange={e => setAnonymous(e.target.checked)} className="h-4 w-4 accent-indigo-600" /> Anonim</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={shareResultsPublic} onChange={e => setShareResultsPublic(e.target.checked)} className="h-4 w-4 accent-indigo-600" /> Hasil publik</label>
      </div>
      <div className="flex gap-2">
        <button onClick={() => onSave({ title, description, endsAt: new Date(endsAt).toISOString(), resultVisibility, commentsEnabled, allowChangeVote, anonymous, shareResultsPublic, options: options.filter((o: any) => o.label.trim()) })} className="btn-primary !px-5">Simpan perubahan</button>
        <button onClick={onCancel} className="btn-secondary">Batal</button>
      </div>
    </div>
  );
}
