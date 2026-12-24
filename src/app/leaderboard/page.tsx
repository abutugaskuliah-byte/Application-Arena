"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Crown, EyeOff, Flame, Medal, Sparkles, Trophy, Users } from "lucide-react";
import { CATEGORIES } from "@/lib/store";
import { avatarColor, initials } from "@/lib/utils";

const TABS = [
  { id: "polls", label: "Voting Terpopuler", icon: <Flame size={16} />, desc: "Dihitung dari suara sah, bukan klik." },
  { id: "creators", label: "Pembuat Teraktif", icon: <Sparkles size={16} />, desc: "Dari suara sah yang diterima voting terbitannya." },
  { id: "voters", label: "Pemilih Teraktif", icon: <Users size={16} />, desc: "Poin: ikut voting 10 · selesai diikuti 5 · komentar bermanfaat 2 · voting mencapai 10 suara 25." },
  { id: "communities", label: "Komunitas Teraktif", icon: <Trophy size={16} />, desc: "Kategori dengan suara sah terbanyak." },
];
const PERIODS = [{ id: "today", l: "Hari Ini" }, { id: "week", l: "Minggu Ini" }, { id: "month", l: "Bulan Ini" }, { id: "all", l: "Semua Waktu" }];
const badge = (rank: number) => rank === 1 ? { emoji: "🥇", label: "Juara Voting" } : rank === 2 ? { emoji: "🥈", label: "Bintang Komunitas" } : rank === 3 ? { emoji: "🥉", label: "Pemilih Setia" } : null;

export default function LeaderboardPage() {
  const [type, setType] = useState("polls");
  const [period, setPeriod] = useState("week");
  const [category, setCategory] = useState("Semua");
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [limit, setLimit] = useState(20);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/leaderboard?type=${type}&period=${period}&category=${encodeURIComponent(category)}`)
      .then(r => r.json()).then(setData).catch(() => setData({ entries: [] })).finally(() => setLoading(false));
  }, [type, period, category]);

  const entries = data?.entries ?? [];
  const activeTab = TABS.find(t => t.id === type)!;

  return (
    <div className="py-8">
      <div className="text-center">
        <p className="inline-flex items-center gap-2 rounded-full bg-amber-100 px-3 py-1 text-xs font-black text-amber-800 dark:bg-amber-950 dark:text-amber-300"><Trophy size={14} /> LEADERBOARD VOTEKU</p>
        <h1 className="mt-3 text-3xl font-black sm:text-4xl">Peringkat Teratas 🏆</h1>
        <p className="mx-auto mt-2 max-w-xl text-slate-500 dark:text-slate-400">Siapa voting paling populer, pembuat paling aktif, dan pemilih paling setia minggu ini? Semua poin hanya dari suara sah — suara dobel &amp; spam tidak dihitung.</p>
      </div>

      <div className="mt-8 grid grid-cols-2 gap-2 lg:grid-cols-4" role="tablist" aria-label="Jenis peringkat">
        {TABS.map(t => (
          <button key={t.id} role="tab" aria-selected={type === t.id} onClick={() => { setType(t.id); setLimit(20); }}
            className={`rounded-2xl border-2 p-4 text-left transition active:scale-[.98] ${type === t.id ? "border-indigo-600 bg-indigo-50 dark:bg-indigo-950" : "border-slate-200 bg-white hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-900"}`}>
            <span className="flex items-center gap-1.5 font-extrabold text-indigo-600 dark:text-indigo-400">{t.icon}{t.label}</span>
            <span className="mt-1 block text-xs leading-snug text-slate-500">{t.desc}</span>
          </button>
        ))}
      </div>
      {data?.weights && type === "voters" && <p className="mt-2 text-center text-xs font-semibold text-slate-400">Bobot poin saat ini: ikut voting {data.weights.vote} · komentar {data.weights.comment} · voting 10 suara {data.weights.pollMilestone} (diatur admin)</p>}

      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        <div className="flex rounded-full bg-slate-100 p-1 dark:bg-slate-800" role="group" aria-label="Filter periode">
          {PERIODS.map(p => <button key={p.id} onClick={() => setPeriod(p.id)} aria-pressed={period === p.id} className={`rounded-full px-3.5 py-2 text-sm font-bold transition ${period === p.id ? "bg-white shadow text-indigo-700 dark:bg-slate-900 dark:text-indigo-300" : "text-slate-500"}`}>{p.l}</button>)}
        </div>
        <select value={category} onChange={e => setCategory(e.target.value)} className="input !w-auto !rounded-full text-sm font-semibold" aria-label="Filter kategori">
          {CATEGORIES.map(c => <option key={c}>{c}</option>)}
        </select>
      </div>

      <div className="mx-auto mt-8 max-w-3xl">
        {data?.frozen ? (
          <div className="card p-10 text-center"><div className="text-5xl">🧊</div><h2 className="mt-3 text-xl font-black">Leaderboard dibekukan admin</h2><p className="mt-1 text-slate-500">Peringkat sedang ditinjau. Kembali lagi nanti ya.</p></div>
        ) : loading ? (
          <div className="space-y-3">{[1, 2, 3, 4, 5].map(i => <div key={i} className="skeleton h-16 rounded-2xl" />)}</div>
        ) : entries.length === 0 ? (
          <div className="card p-10 text-center"><div className="text-5xl">🗳️</div><h2 className="mt-3 text-xl font-black">Belum ada data pada periode ini</h2><p className="mt-1 text-slate-500">Coba periode lain, atau mulai voting pertama hari ini.</p><Link href="/buat" className="btn-primary mt-5">Buat Voting</Link></div>
        ) : (
          <>
            {type === "voters" && data?.myRank && (
              <div className="mb-4 flex items-center justify-between rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-3.5 text-white shadow-lg shadow-indigo-600/25">
                <p className="font-bold">Peringkatmu: <span className="text-xl font-black">#{data.myRank.rank}</span> · {data.myRank.score} poin {data.myRank.hidden && <span className="ml-1 inline-flex items-center gap-1 text-xs opacity-80"><EyeOff size={13} /> sembunyi dari publik</span>}</p>
                <Trophy />
              </div>
            )}
            <ol className="space-y-2.5">
              {entries.slice(0, limit).map((e: any, i: number) => {
                const b = badge(e.rank);
                const top3 = e.rank <= 3;
                return (
                  <li key={e.id + "-" + i} className={`pop-in flex items-center gap-3 rounded-3xl border p-4 ${e.isMe ? "border-indigo-500 bg-indigo-50 ring-2 ring-indigo-200 dark:bg-indigo-950/60" : top3 ? "border-amber-200 bg-white dark:border-amber-900 dark:bg-slate-900" : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"}`}>
                    <span className="flex w-11 shrink-0 items-center justify-center text-xl font-black" aria-label={`Peringkat ${e.rank}`}>
                      {e.rank === 1 ? <Crown className="text-amber-500" size={24} /> : top3 ? <span>{b?.emoji}</span> : <span className="text-slate-400">#{e.rank}</span>}
                    </span>
                    {type === "polls" ? (
                      <Link href={`/poll/${e.slug}`} className="flex min-w-0 flex-1 items-center gap-3">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-2xl dark:bg-slate-800">{e.emoji}</span>
                        <span className="min-w-0"><span className="block truncate font-extrabold hover:text-indigo-600">{e.title}</span><span className="text-xs font-semibold text-slate-400">{e.category} · {e.detail}</span></span>
                      </Link>
                    ) : type === "communities" ? (
                      <span className="min-w-0 flex-1"><span className="block font-extrabold">{e.name}</span><span className="text-xs font-semibold text-slate-400">{e.detail}</span></span>
                    ) : (
                      <span className="flex min-w-0 flex-1 items-center gap-3">
                        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-black text-white ${avatarColor(e.name)}`}>{initials(e.name)}</span>
                        <span className="min-w-0"><span className="block truncate font-extrabold">{e.name} {e.isMe && <span className="chip bg-indigo-600 text-white ml-1">Kamu</span>} {b && <span className="chip bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 ml-1">{b.emoji} {b.label}</span>}</span><span className="text-xs font-semibold text-slate-400">@{e.username} · {e.detail}</span></span>
                      </span>
                    )}
                    <span className="shrink-0 text-right">
                      <span className="block text-xl font-black text-indigo-600 dark:text-indigo-400">{e.score?.toLocaleString("id-ID")}</span>
                      <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">{type === "polls" || type === "creators" || type === "communities" ? "suara sah" : "poin"}</span>
                    </span>
                    {top3 && <Medal className={`${e.rank === 1 ? "text-amber-500" : e.rank === 2 ? "text-slate-400" : "text-amber-700"} shrink-0`} size={22} aria-hidden />}
                  </li>
                );
              })}
            </ol>
            {entries.length > limit && <button onClick={() => setLimit(l => l + 20)} className="btn-secondary mx-auto mt-6 flex">Muat lagi ({entries.length - limit} tersisa)</button>}
            <p className="mt-6 flex items-start justify-center gap-1.5 text-center text-xs text-slate-400"><EyeOff size={14} className="mt-0.5 shrink-0" /> Pengguna yang memilih sembunyi tidak tampil di leaderboard publik. Peringkatmu sendiri tetap terlihat olehmu di Profil.</p>
          </>
        )}
      </div>
    </div>
  );
}
