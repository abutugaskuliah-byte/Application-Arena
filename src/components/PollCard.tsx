import Link from "next/link";
import { Clock, Crown, Lock, Users } from "lucide-react";
import { statusLabel, timeLeft, typeLabel } from "@/lib/utils";
import type { PublicPoll } from "@/lib/store";

export default function PollCard({ poll }: { poll: PublicPoll }) {
  const open = poll.status === "active";
  const soon = open && new Date(poll.endsAt).getTime() - Date.now() < 24 * 3600000;
  return (
    <Link href={`/poll/${poll.slug}`} className="card group flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500" aria-label={`Ikut voting: ${poll.title}`}>
      <div className="relative h-32 overflow-hidden bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500">
        {poll.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={poll.coverUrl} alt={`Sampul voting ${poll.title}`} className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <div className="flex h-full items-center justify-center text-6xl transition group-hover:scale-110" aria-hidden>{poll.emoji}</div>
        )}
        <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
          <span className={`chip text-white shadow ${open ? (soon ? "bg-amber-500" : "bg-emerald-500") : poll.status === "closed" ? "bg-slate-700" : "bg-slate-500"}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${open ? "animate-pulse bg-white" : "bg-white/70"}`} />
            {statusLabel[poll.status] ?? poll.status}
          </span>
          <span className="chip bg-white/90 text-slate-700 backdrop-blur">{poll.category}</span>
          {poll.featured && <span className="chip bg-amber-400 text-amber-950 shadow"><Crown size={12} /> Unggulan</span>}
          {poll.voterRule !== "all" && <span className="chip bg-slate-900/70 text-white backdrop-blur"><Lock size={11} /> {poll.voterRule === "code" ? "Kode gabung" : poll.voterRule === "login" ? "Khusus login" : "Daftar email"}</span>}
        </div>
      </div>
      <div className="flex flex-1 flex-col p-5">
        <h3 className="line-clamp-2 text-[17px] font-bold leading-snug group-hover:text-indigo-700 dark:group-hover:text-indigo-300">{poll.title}</h3>
        {poll.description && <p className="mt-1.5 line-clamp-2 text-sm text-slate-500 dark:text-slate-400">{poll.description}</p>}
        {poll.topOption && (
          <p className="mt-3 flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-300">
            <span aria-hidden>{poll.topOption.emoji}</span>
            <span className="truncate">Teratas: <b>{poll.topOption.label}</b> · {poll.topOption.percent}%</span>
          </p>
        )}
        <div className="mt-auto flex items-center justify-between pt-4 text-xs font-semibold text-slate-500 dark:text-slate-400">
          <span className="flex items-center gap-3">
            <span className="flex items-center gap-1"><Users size={14} /> {poll.totalVotes.toLocaleString("id-ID")} suara</span>
            <span>{poll.optionCount} pilihan</span>
            <span className="hidden xl:inline">{typeLabel[poll.type]}</span>
          </span>
          <span className={`flex items-center gap-1 ${soon ? "text-amber-600 dark:text-amber-400" : ""}`}><Clock size={14} /> {open ? timeLeft(poll.endsAt) : poll.status === "closed" ? "Selesai" : statusLabel[poll.status]}</span>
        </div>
        <span className={`mt-4 inline-flex justify-center rounded-full py-2.5 text-sm font-bold ${open ? "bg-indigo-50 text-indigo-700 group-hover:bg-indigo-600 group-hover:text-white dark:bg-indigo-950 dark:text-indigo-300" : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"} transition`}>{open ? "Ikut Voting →" : "Lihat Hasil →"}</span>
      </div>
    </Link>
  );
}
