"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Clock3, Flame, KeyRound, Plus, Search, Sparkles, TrendingUp } from "lucide-react";
import PollCard from "@/components/PollCard";
import { CATEGORIES } from "@/lib/store";
import { categoryEmoji } from "@/lib/utils";

type Poll = any;

function SkeletonGrid() {
  return <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{[1, 2, 3, 4, 5, 6].map(i => <div key={i} className="card overflow-hidden"><div className="skeleton h-32" /><div className="space-y-3 p-5"><div className="skeleton h-5 rounded-full" /><div className="skeleton h-4 w-2/3 rounded-full" /><div className="skeleton h-9 rounded-full" /></div></div>)}</div>;
}

export default function Home() {
  const [polls, setPolls] = useState<Poll[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("Semua");
  const [statusF, setStatusF] = useState("all");
  const [sort, setSort] = useState("latest");
  const [joinCode, setJoinCode] = useState("");
  const [joinMsg, setJoinMsg] = useState("");
  const router = useRouter();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams({ q, category, status: statusF, sort });
      const r = await fetch(`/api/polls?${p}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Gagal memuat voting");
      setPolls(d.polls); setError("");
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  }, [q, category, statusF, sort]);

  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const featured = useMemo(() => polls.filter(p => p.featured), [polls]);
  const popular = useMemo(() => [...polls].sort((a, b) => b.totalVotes - a.totalVotes).slice(0, 3), [polls]);
  const endingSoon = useMemo(() => polls.filter(p => p.status === "active").sort((a, b) => +new Date(a.endsAt) - +new Date(b.endsAt)).slice(0, 3), [polls]);
  const latest = useMemo(() => [...polls].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)).slice(0, 6), [polls]);

  const goWithCode = (e: React.FormEvent) => {
    e.preventDefault();
    const slug = joinCode.trim().toLowerCase();
    if (!slug) return;
    setJoinMsg("Mencari voting…");
    fetch(`/api/polls/${encodeURIComponent(slug)}`).then(async r => {
      if (r.ok) { sessionStorage.setItem("voteku_join_" + slug, joinCode.trim().toUpperCase()); router.push(`/poll/${slug}`); }
      else setJoinMsg("Voting tidak ditemukan. Periksa kembali kode/tautannya — atau tanya pengelola votingmu.");
    }).catch(() => setJoinMsg("Koneksi bermasalah, coba lagi."));
  };

  const Section = ({ title, icon, list, hrefQuery }: { title: string; icon: React.ReactNode; list: Poll[]; hrefQuery?: string }) => {
    if (!list.length) return null;
    return (
      <section className="mt-12" aria-label={title}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-xl font-extrabold sm:text-2xl">{icon}{title}</h2>
          {hrefQuery && <button onClick={() => setSort(hrefQuery)} className="btn-ghost text-indigo-600 dark:text-indigo-400">Lihat semua →</button>}
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{list.map(p => <PollCard key={p.id} poll={p} />)}</div>
      </section>
    );
  };

  return (
    <div className="pb-4">
      <section className="relative -mx-4 overflow-hidden bg-gradient-to-br from-indigo-700 via-violet-700 to-fuchsia-600 px-4 pb-14 pt-12 text-white sm:-mx-6 sm:rounded-b-[2.5rem] sm:px-10 sm:pt-16">
        <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-white/10 blur-2xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-72 w-72 rounded-full bg-fuchsia-400/20 blur-3xl" aria-hidden />
        <div className="relative mx-auto max-w-3xl text-center">
          <p className="pop-in mb-4 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold backdrop-blur"><Sparkles size={14} /> Gratis memulai · Tanpa download · Hasil langsung</p>
          <h1 className="pop-in text-4xl font-black leading-tight tracking-tight sm:text-6xl">Keputusan kelompok,<br />beres dalam hitungan menit.</h1>
          <p className="pop-in mx-auto mt-4 max-w-xl text-base text-indigo-100 sm:text-lg">Buat voting untuk kelas, organisasi, atau komunitasmu — bagikan tautan atau QR, dan lihat hasilnya bergerak langsung.</p>
          <div className="pop-in mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link href="/buat" className="inline-flex items-center gap-2 rounded-full bg-white px-7 py-3.5 text-base font-extrabold text-indigo-700 shadow-xl transition hover:scale-[1.03] active:scale-95"><Plus size={19} /> Buat Voting Sekarang</Link>
            <form onSubmit={goWithCode} className="flex w-full max-w-sm items-center gap-2 rounded-full bg-white/15 p-1.5 backdrop-blur" role="search" aria-label="Masuk dengan kode voting">
              <label htmlFor="join" className="sr-only">Slug atau kode voting</label>
              <span className="pl-2 text-indigo-100"><KeyRound size={17} /></span>
              <input id="join" value={joinCode} onChange={e => setJoinCode(e.target.value)} placeholder="Kode / tautan voting…" className="w-full bg-transparent text-sm font-semibold text-white outline-none placeholder:text-indigo-200" />
              <button type="submit" className="shrink-0 rounded-full bg-white px-4 py-2 text-sm font-bold text-indigo-700 transition hover:bg-indigo-50">Ikut</button>
            </form>
          </div>
          {joinMsg && <p className="mt-3 text-sm font-semibold text-amber-200" role="status">{joinMsg}</p>}
          <p className="mt-4 text-xs text-indigo-200">Contoh cepat: coba voting <Link href="/poll/menu-makan-siang-kelas-xii-rpl-2" className="underline underline-offset-2 hover:text-white">menu makan siang kelas</Link> atau <Link href="/poll/pemilihan-ketua-osis-2026" className="underline underline-offset-2 hover:text-white">pemilihan ketua OSIS</Link>.</p>
        </div>
      </section>

      <section className="mt-10" aria-label="Kategori">
        <div className="flex gap-2 overflow-x-auto pb-2 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {CATEGORIES.map(c => (
            <button key={c} onClick={() => setCategory(c)} aria-pressed={category === c}
              className={`flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-bold transition active:scale-95 ${category === c ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-600/25" : "border border-slate-200 bg-white text-slate-600 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"}`}>
              <span aria-hidden>{categoryEmoji[c] ?? "🗳️"}</span>{c}
            </button>
          ))}
        </div>
      </section>

      <section className="card mt-4 flex flex-col gap-3 p-4 sm:flex-row sm:items-center" aria-label="Pencarian dan filter">
        <div className="relative flex-1">
          <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <label htmlFor="search" className="sr-only">Cari voting</label>
          <input id="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Cari judul voting, pilihan, atau kata kunci…" className="input !pl-11 !rounded-full" />
        </div>
        <div className="flex gap-2">
          <select value={statusF} onChange={e => setStatusF(e.target.value)} className="input !w-auto !rounded-full text-sm font-semibold" aria-label="Filter status">
            <option value="all">Semua status</option><option value="open">Sedang buka</option><option value="closed">Selesai</option>
          </select>
          <select value={sort} onChange={e => setSort(e.target.value)} className="input !w-auto !rounded-full text-sm font-semibold" aria-label="Urutkan">
            <option value="latest">Terbaru</option><option value="popular">Terpopuler</option><option value="ending">Segera berakhir</option>
          </select>
        </div>
      </section>

      {error && <div className="mt-6 rounded-2xl bg-rose-50 p-4 font-semibold text-rose-700 dark:bg-rose-950 dark:text-rose-300" role="alert">⚠️ {error} <button onClick={load} className="underline">Coba lagi</button></div>}

      {loading ? <div className="mt-10"><SkeletonGrid /></div> : polls.length === 0 ? (
        <div className="card mt-10 px-6 py-16 text-center">
          <div className="text-6xl" aria-hidden>🗳️</div>
          <h2 className="mt-4 text-xl font-extrabold">Belum ada voting yang cocok</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm text-slate-500">Coba kata kunci lain, atau jadi yang pertama membuat voting dengan topik ini.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <button onClick={() => { setQ(""); setCategory("Semua"); setStatusF("all"); }} className="btn-secondary">Atur ulang filter</button>
            <Link href="/buat" className="btn-primary"><Plus size={17} /> Buat Voting</Link>
          </div>
        </div>
      ) : (
        <>
          {(q || category !== "Semua" || statusF !== "all") ? (
            <section className="mt-10" aria-label="Hasil pencarian">
              <h2 className="mb-4 text-xl font-extrabold sm:text-2xl">Hasil ({polls.length})</h2>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{polls.map(p => <PollCard key={p.id} poll={p} />)}</div>
            </section>
          ) : (
            <>
              <Section title="Voting Unggulan" icon={<Sparkles className="text-amber-500" />} list={featured} />
              <Section title="Voting Terpopuler" icon={<Flame className="text-orange-500" />} list={popular} hrefQuery="popular" />
              <Section title="Segera Berakhir" icon={<Clock3 className="text-rose-500" />} list={endingSoon} hrefQuery="ending" />
              <Section title="Voting Terbaru" icon={<TrendingUp className="text-indigo-500" />} list={latest} hrefQuery="latest" />
            </>
          )}
        </>
      )}

      <section className="mt-16 overflow-hidden rounded-[2rem] bg-gradient-to-r from-indigo-700 to-violet-700 p-8 text-white sm:p-10">
        <div className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-2xl font-black sm:text-3xl">Punya keputusan yang harus diambil bareng?</h2>
            <p className="mt-2 max-w-lg text-indigo-100">Pilih satu, pilih banyak, atau buat peringkat. Atur siapa yang boleh memilih, kapan hasil terlihat, dan bagikan pakai QR.</p>
          </div>
          <Link href="/buat" className="inline-flex shrink-0 items-center gap-2 rounded-full bg-white px-6 py-3.5 font-extrabold text-indigo-700 shadow-xl transition hover:scale-[1.03] active:scale-95">Mulai sekarang <ArrowRight size={18} /></Link>
        </div>
      </section>
    </div>
  );
}
