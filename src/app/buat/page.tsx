"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Check, Copy, Eye, Link2, Plus, Save, Send, Ticket, Trash2, Vote } from "lucide-react";
import QrImage from "@/components/QrImage";
import { CATEGORIES, EMOJIS } from "@/lib/store";
import { categoryEmoji } from "@/lib/utils";

interface Opt { label: string; description: string; emoji: string; imageUrl: string; }
const blankOpt = (emoji = "•"): Opt => ({ label: "", description: "", emoji, imageUrl: "" });

export default function BuatPage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Kelas & Sekolah");
  const [coverUrl, setCoverUrl] = useState("");
  const [emoji, setEmoji] = useState("🗳️");
  const [options, setOptions] = useState<Opt[]>([blankOpt("🍔"), blankOpt("🍜")]);
  const [type, setType] = useState<"single" | "multiple" | "ranking">("single");
  const [maxChoices, setMaxChoices] = useState(2);
  const toLocal = (d: Date) => { const pad = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const [startsAt, setStartsAt] = useState(() => toLocal(new Date()));
  const [endsAt, setEndsAt] = useState(() => toLocal(new Date(Date.now() + 7 * 86400000)));
  const [resultVisibility, setResultVisibility] = useState("live");
  const [voterRule, setVoterRule] = useState<"all" | "code" | "login" | "email_list">("all");
  const [joinCode, setJoinCode] = useState("");
  const [allowedEmails, setAllowedEmails] = useState("");
  const [allowChangeVote, setAllowChangeVote] = useState(true);
  const [anonymous, setAnonymous] = useState(false);
  const [commentsEnabled, setCommentsEnabled] = useState(true);
  const [shareResultsPublic, setShareResultsPublic] = useState(true);
  const [requireVoucher, setRequireVoucher] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<any>(null);
  const [copied, setCopied] = useState("");

  const appUrl = typeof window !== "undefined" ? window.location.origin : "";
  const validCount = useMemo(() => options.filter(o => o.label.trim()).length, [options]);

  const updOpt = (i: number, patch: Partial<Opt>) => setOptions(os => os.map((o, idx) => idx === i ? { ...o, ...patch } : o));
  const move = (i: number, dir: -1 | 1) => setOptions(os => { const a = [...os]; const j = i + dir; if (j < 0 || j >= a.length) return os; [a[i], a[j]] = [a[j], a[i]]; return a; });
  const removeOpt = (i: number) => setOptions(os => os.length <= 2 ? os : os.filter((_, idx) => idx !== i));

  const payload = (status: string) => ({
    title, description, category, coverUrl, emoji,
    options: options.filter(o => o.label.trim()),
    type, maxChoices, startsAt: new Date(startsAt).toISOString(), endsAt: new Date(endsAt).toISOString(),
    resultVisibility, voterRule, joinCode: voterRule === "code" ? joinCode || undefined : undefined,
    allowedEmails: allowedEmails.split(/[\n,]/).map(e => e.trim()).filter(Boolean),
    allowChangeVote, anonymous, commentsEnabled, shareResultsPublic, requireVoucher, status,
  });

  async function submit(status: "draft" | "active") {
    setError(""); setBusy(status);
    try {
      const r = await fetch("/api/polls", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload(status)) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Gagal menyimpan");
      setResult(d);
      try {
        const saved = JSON.parse(localStorage.getItem("voteku_managed") || "{}");
        saved[d.slug] = d.adminCode;
        localStorage.setItem("voteku_managed", JSON.stringify(saved));
      } catch {}
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e: any) { setError(e.message); }
    finally { setBusy(""); }
  }

  function preview() {
    const w = window.open("", "_blank");
    if (!w) return;
    const opts = options.filter(o => o.label.trim());
    w.document.write(`<html lang="id"><head><title>Pratinjau — ${title || "Voting baru"}</title><style>body{font-family:system-ui;max-width:640px;margin:40px auto;padding:0 16px;color:#0f172a}h1{font-size:26px}.card{border:1px solid #e2e8f0;border-radius:16px;padding:16px;margin:10px 0}small{color:#64748b}</style></head><body><h1>${emoji} ${title || "(Judul voting)"}</h1><p>${description || "<small>Belum ada deskripsi</small>"}</p><p><small>Kategori: ${category} · Tipe: ${type} · Status saat terbit: ${new Date(endsAt).toLocaleString("id-ID")}</small></p>${opts.map(o => `<div class="card">${o.emoji} <b>${o.label}</b><br><small>${o.description}</small></div>`).join("") || "<p>Belum ada pilihan.</p>"}<p><small>Ini pratinjau — belum tersimpan.</small></p></body></html>`);
    w.document.close();
  }

  const copyText = async (label: string, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(label); setTimeout(() => setCopied(""), 2000); } catch { setCopied(""); }
  };

  const Toggle = ({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) => (
    <label className="flex cursor-pointer items-start justify-between gap-3 rounded-2xl border border-slate-200 p-3.5 dark:border-slate-700">
      <span><span className="block text-sm font-bold">{label}</span>{hint && <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{hint}</span>}</span>
      <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className={`mt-0.5 h-6 w-11 shrink-0 rounded-full p-0.5 transition ${checked ? "bg-indigo-600" : "bg-slate-300 dark:bg-slate-700"}`}><span className={`block h-5 w-5 rounded-full bg-white shadow transition ${checked ? "translate-x-5" : ""}`} /></button>
    </label>
  );

  if (result) {
    const link = `${appUrl}/poll/${result.slug}`;
    return (
      <div className="mx-auto max-w-3xl py-10">
        <div className="card pop-in p-6 text-center sm:p-10">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-950"><Check size={32} /></div>
          <h1 className="mt-4 text-2xl font-black sm:text-3xl">{result.poll.status === "draft" ? "Draft tersimpan 🎉" : "Voting berhasil diterbitkan! 🎉"}</h1>
          <p className="mt-2 text-slate-500 dark:text-slate-400">{result.poll.status === "draft" ? "Draft hanya bisa dilihat dengan kode admin. Terbitkan kapan saja dari Voting Saya." : "Bagikan tautan ini — siapa pun bisa langsung ikut voting dari HP tanpa download."}</p>
          <div className="mt-8 grid gap-6 sm:grid-cols-[1fr_auto] sm:items-center sm:text-left">
            <div className="space-y-3">
              <div>
                <p className="label">Tautan voting</p>
                <div className="flex gap-2"><input readOnly value={link} className="input" aria-label="Tautan voting" /><button onClick={() => copyText("link", link)} className="btn-primary shrink-0">{copied === "link" ? <Check size={17} /> : <Copy size={17} />} {copied === "link" ? "Tersalin" : "Salin"}</button></div>
              </div>
              {result.joinCode && (
                <div>
                  <p className="label">Kode gabung (6 karakter) — berikan ke peserta</p>
                  <div className="flex gap-2"><input readOnly value={result.joinCode} className="input font-mono text-lg font-bold tracking-widest" aria-label="Kode gabung" /><button onClick={() => copyText("join", result.joinCode)} className="btn-secondary shrink-0"><Copy size={17} /> Salin</button></div>
                </div>
              )}
              <div className="rounded-2xl border-2 border-dashed border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/40">
                <p className="label !text-amber-800 dark:!text-amber-300">🔐 Kode admin pengelola — simpan baik-baik!</p>
                <div className="flex gap-2"><input readOnly value={result.adminCode} className="input font-mono font-bold" aria-label="Kode admin" /><button onClick={() => copyText("admin", result.adminCode)} className="btn-secondary shrink-0"><Copy size={17} /> Salin</button></div>
                <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">Kode ini satu-satunya kunci mengelola voting (tersimpan ter-hash di server). Kode ini sudah kami simpan aman di browser ini juga, tapi tetap catat di tempat aman.</p>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button onClick={() => router.push(`/poll/${result.slug}`)} className="btn-primary">Buka Halaman Voting <Vote size={17} /></button>
                <button onClick={() => router.push("/saya")} className="btn-secondary">Kelola di Voting Saya</button>
                <button onClick={() => { setResult(null); }} className="btn-ghost">Buat voting lain</button>
              </div>
            </div>
            <div className="justify-self-center text-center">
              <QrImage value={link} size={190} alt={`QR code untuk voting ${result.poll.title}`} />
              <p className="mt-2 text-xs font-semibold text-slate-500">Pindai untuk membuka voting</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl py-8">
      <h1 className="text-3xl font-black">Buat Voting Baru</h1>
      <p className="mt-1 text-slate-500 dark:text-slate-400">Isi judul, pilihan jawaban, lalu terbitkan. Semua bisa diubah nanti dari Voting Saya.</p>
      {error && <div className="mt-5 rounded-2xl bg-rose-50 p-4 font-semibold text-rose-700 dark:bg-rose-950 dark:text-rose-300" role="alert">⚠️ {error}</div>}

      <form onSubmit={e => e.preventDefault()} className="mt-6 space-y-6">
        <section className="card space-y-5 p-5 sm:p-7" aria-label="Informasi dasar">
          <h2 className="font-extrabold">1 · Informasi dasar</h2>
          <div>
            <label htmlFor="title" className="label">Judul voting <span className="text-rose-500">*</span></label>
            <input id="title" value={title} onChange={e => setTitle(e.target.value)} placeholder="Contoh: Menu makan siang kelas jumat ini apa?" className="input" maxLength={160} required />
          </div>
          <div>
            <label htmlFor="desc" className="label">Deskripsi (opsional)</label>
            <textarea id="desc" value={description} onChange={e => setDescription(e.target.value)} rows={3} placeholder="Jelaskan singkat konteksnya, siapa yang voting, dan sampai kapan…" className="input" maxLength={2000} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cat" className="label">Kategori</label>
              <select id="cat" value={category} onChange={e => setCategory(e.target.value)} className="input">
                {CATEGORIES.filter(c => c !== "Semua").map(c => <option key={c} value={c}>{categoryEmoji[c]} {c}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="cover" className="label">Gambar sampul (URL, opsional)</label>
              <input id="cover" value={coverUrl} onChange={e => setCoverUrl(e.target.value)} placeholder="https://… (atau kosongkan, pakai emoji)" className="input" inputMode="url" />
              <p className="mt-1 text-xs text-slate-400">Di produksi URL dari Vercel Blob/Cloudinary. Tanpa gambar pun voting tetap cantik dengan emoji besar.</p>
            </div>
          </div>
          <div>
            <span className="label" id="emoji-label">Emoji sampul</span>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-labelledby="emoji-label">
              {EMOJIS.map(em => (
                <button key={em} type="button" role="radio" aria-checked={emoji === em} aria-label={`Emoji ${em}`} onClick={() => setEmoji(em)} className={`flex h-10 w-10 items-center justify-center rounded-xl text-xl transition active:scale-90 ${emoji === em ? "bg-indigo-600 ring-2 ring-indigo-300" : "bg-slate-100 hover:bg-slate-200 dark:bg-slate-800"}`}>{em}</button>
              ))}
            </div>
          </div>
        </section>

        <section className="card space-y-4 p-5 sm:p-7" aria-label="Pilihan jawaban">
          <div className="flex items-center justify-between">
            <h2 className="font-extrabold">2 · Pilihan jawaban</h2>
            <span className="chip bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">{validCount}/20 pilihan</span>
          </div>
          <div>
            <span className="label" id="type-label">Jenis voting</span>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-labelledby="type-label">
              {([{ v: "single", t: "Pilih satu", d: "1 jawaban" }, { v: "multiple", t: "Pilih banyak", d: "Maks. pilihan" }, { v: "ranking", t: "Peringkat", d: "Urutkan" }] as const).map(x => (
                <button key={x.v} type="button" role="radio" aria-checked={type === x.v} onClick={() => setType(x.v)} className={`rounded-2xl border-2 p-3 text-center transition active:scale-[.97] ${type === x.v ? "border-indigo-600 bg-indigo-50 dark:bg-indigo-950" : "border-slate-200 hover:border-indigo-300 dark:border-slate-700"}`}>
                  <span className="block text-sm font-extrabold">{x.t}</span><span className="text-xs text-slate-500">{x.d}</span>
                </button>
              ))}
            </div>
            {type === "multiple" && (
              <div className="mt-3 flex items-center gap-3">
                <label htmlFor="maxc" className="text-sm font-semibold">Batas maksimal pilihan per orang</label>
                <input id="maxc" type="number" min={1} max={Math.max(1, validCount || 2)} value={maxChoices} onChange={e => setMaxChoices(parseInt(e.target.value) || 1)} className="input !w-24" />
              </div>
            )}
            {type === "ranking" && <p className="mt-2 text-sm text-slate-500">Pemilih mengurutkan semua pilihan dari favorit (peringkat 1) ke terakhir. Kami hitung dengan skor peringkat (Borda).</p>}
          </div>
          <ol className="space-y-3">
            {options.map((o, i) => (
              <li key={i} className="rounded-2xl border border-slate-200 p-3.5 dark:border-slate-700">
                <div className="flex items-start gap-2">
                  <span className="mt-2 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-black dark:bg-slate-800">{i + 1}</span>
                  <div className="flex-1 space-y-2">
                    <div className="flex gap-2">
                      <input value={o.emoji} onChange={e => updOpt(i, { emoji: e.target.value.slice(0, 4) })} className="input !w-16 text-center text-lg" aria-label={`Emoji pilihan ${i + 1}`} />
                      <input value={o.label} onChange={e => updOpt(i, { label: e.target.value })} placeholder={`Pilihan ${i + 1} — contoh: Nasi ayam geprek`} className="input" aria-label={`Teks pilihan ${i + 1}`} maxLength={120} />
                    </div>
                    <div className="flex gap-2">
                      <input value={o.description} onChange={e => updOpt(i, { description: e.target.value })} placeholder="Keterangan singkat (opsional)" className="input !py-2 text-sm" aria-label={`Keterangan pilihan ${i + 1}`} maxLength={300} />
                      <input value={o.imageUrl} onChange={e => updOpt(i, { imageUrl: e.target.value })} placeholder="URL gambar (opsional)" className="input !py-2 text-sm" aria-label={`URL gambar pilihan ${i + 1}`} />
                    </div>
                  </div>
                  <div className="flex flex-col gap-1">
                    <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="btn-ghost !px-2 !py-1 disabled:opacity-30" aria-label={`Naikkan pilihan ${i + 1}`}><ArrowUp size={16} /></button>
                    <button type="button" onClick={() => move(i, 1)} disabled={i === options.length - 1} className="btn-ghost !px-2 !py-1 disabled:opacity-30" aria-label={`Turunkan pilihan ${i + 1}`}><ArrowDown size={16} /></button>
                    <button type="button" onClick={() => removeOpt(i)} disabled={options.length <= 2} className="btn-ghost !px-2 !py-1 text-rose-500 disabled:opacity-30" aria-label={`Hapus pilihan ${i + 1}`}><Trash2 size={16} /></button>
                  </div>
                </div>
              </li>
            ))}
          </ol>
          <button type="button" onClick={() => setOptions(os => os.length >= 20 ? os : [...os, blankOpt(EMOJIS[os.length % EMOJIS.length])])} disabled={options.length >= 20} className="btn-secondary w-full border-dashed disabled:opacity-50"><Plus size={17} /> Tambah pilihan ({options.length}/20)</button>
        </section>

        <section className="card space-y-5 p-5 sm:p-7" aria-label="Aturan voting">
          <h2 className="font-extrabold">3 · Waktu &amp; aturan</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label htmlFor="start" className="label">Mulai</label><input id="start" type="datetime-local" value={startsAt} onChange={e => setStartsAt(e.target.value)} className="input" /></div>
            <div><label htmlFor="end" className="label">Selesai</label><input id="end" type="datetime-local" value={endsAt} onChange={e => setEndsAt(e.target.value)} className="input" /></div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="resvis" className="label">Hasil tampil kapan?</label>
              <select id="resvis" value={resultVisibility} onChange={e => setResultVisibility(e.target.value)} className="input">
                <option value="live">Langsung, selagi voting berjalan</option>
                <option value="after_vote">Sesudah ikut memilih</option>
                <option value="after_end">Sesudah voting selesai</option>
                <option value="owner_only">Hanya saya (pembuat)</option>
              </select>
            </div>
            <div>
              <label htmlFor="vrule" className="label">Siapa yang boleh memilih?</label>
              <select id="vrule" value={voterRule} onChange={e => setVoterRule(e.target.value as any)} className="input">
                <option value="all">Semua orang (punya tautan)</option>
                <option value="code">Hanya yang punya kode gabung</option>
                <option value="login">Hanya pengguna yang masuk (login)</option>
                <option value="email_list">Daftar email tertentu saja</option>
              </select>
            </div>
          </div>
          {voterRule === "code" && (
            <div>
              <label htmlFor="join" className="label">Kode gabung 6 karakter (kosongkan = dibuat otomatis)</label>
              <input id="join" value={joinCode} onChange={e => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12))} placeholder="Otomatis dibuatkan" className="input font-mono tracking-widest" maxLength={12} />
            </div>
          )}
          {voterRule === "email_list" && (
            <div>
              <label htmlFor="emails" className="label">Daftar email pemilih (satu per baris atau pisahkan koma)</label>
              <textarea id="emails" value={allowedEmails} onChange={e => setAllowedEmails(e.target.value)} rows={3} placeholder={"nama@sekolah.sch.id\nlainnya@email.com"} className="input" />
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Toggle checked={allowChangeVote} onChange={setAllowChangeVote} label="Boleh ganti pilihan" hint="Sebelum voting selesai" />
            <Toggle checked={anonymous} onChange={setAnonymous} label="Voting anonim" hint="Nama pemilih tidak tampil ke publik/pengelola" />
            <Toggle checked={commentsEnabled} onChange={setCommentsEnabled} label="Komentar aktif" hint="Peserta bisa berdiskusi di halaman voting" />
            <Toggle checked={shareResultsPublic} onChange={setShareResultsPublic} label="Bagikan hasil ke publik" hint="Matikan agar hasil hanya untuk pemilih/pembuat" />
            <Toggle checked={requireVoucher} onChange={setRequireVoucher} label="Wajib voucher akses 1×" hint="Peserta harus menukar voucher akses voting dulu" />
          </div>
          <p className="flex items-start gap-2 rounded-2xl bg-indigo-50 p-3.5 text-sm text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200"><Ticket size={18} className="mt-0.5 shrink-0" /> Voucher berbeda dari kode gabung &amp; kode admin. Voucher akses cocok untuk peserta acara/kelas tertutup — buat &amp; bagikan dari halaman Admin bila kamu admin aplikasi.</p>
        </section>

        <div className="flex flex-col gap-2 sm:flex-row">
          <button type="button" onClick={preview} className="btn-secondary flex-1"><Eye size={17} /> Pratinjau</button>
          <button type="button" onClick={() => submit("draft")} disabled={!!busy} className="btn-secondary flex-1"><Save size={17} /> {busy === "draft" ? "Menyimpan…" : "Simpan Draft"}</button>
          <button type="button" onClick={() => submit("active")} disabled={!!busy} className="btn-primary flex-[1.4]"><Send size={17} /> {busy === "active" ? "Menerbitkan…" : "Terbitkan Voting"}</button>
        </div>
        <p className="text-center text-xs text-slate-400"><Link2 size={12} className="inline" /> Setelah terbit kamu dapat tautan, kode gabung (bila privat), QR code, dan kode admin pengelola.</p>
      </form>
    </div>
  );
}
