"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { BarChart3, Moon, Sun, Ticket, Trophy, User, Vote, LogOut, LayoutDashboard } from "lucide-react";

export default function Header() {
  const [user, setUser] = useState<any>(null);
  const [dark, setDark] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    const saved = localStorage.getItem("voteku_theme");
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const isDark = saved ? saved === "dark" : prefersDark;
    setDark(isDark); document.documentElement.classList.toggle("dark", isDark);
    fetch("/api/auth/me").then(r => r.ok ? r.json() : null).then(d => { if (d?.user) setUser(d.user); }).catch(() => {});
  }, [pathname]);

  const toggleDark = () => {
    const next = !dark; setDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("voteku_theme", next ? "dark" : "light");
  };
  const logout = async () => { await fetch("/api/auth/logout", { method: "POST" }); setUser(null); window.location.href = "/"; };

  const linkCls = (href: string) => `hidden sm:inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-semibold transition ${pathname === href ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"}`;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/85 backdrop-blur dark:border-slate-800 dark:bg-slate-950/85">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5" aria-label="VoteKu — beranda">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-600/30"><Vote size={22} /></span>
          <span className="text-xl font-extrabold tracking-tight">Vote<span className="bg-gradient-to-r from-indigo-600 to-violet-600 bg-clip-text text-transparent">Ku</span></span>
        </Link>
        <nav className="ml-2 flex items-center gap-1" aria-label="Navigasi utama">
          <Link href="/leaderboard" className={linkCls("/leaderboard")}><Trophy size={16} /> Leaderboard</Link>
          <Link href="/voucher" className={linkCls("/voucher")}><Ticket size={16} /> Voucher</Link>
          <Link href="/saya" className={linkCls("/saya")}><LayoutDashboard size={16} /> Voting Saya</Link>
        </nav>
        <div className="ml-auto flex items-center gap-1.5">
          <button onClick={toggleDark} className="btn-ghost !px-2.5" aria-label={dark ? "Mode terang" : "Mode gelap"}>{dark ? <Sun size={19} /> : <Moon size={19} />}</button>
          <Link href="/buat" className="btn-primary !px-4 !py-2 text-sm"><BarChart3 size={16} className="hidden sm:block" /> Buat Voting</Link>
          {user ? (
            <span className="flex items-center gap-1">
              <Link href="/profil" className="btn-ghost max-w-[150px]" aria-label={`Profil ${user.name}`}>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-500 text-[11px] font-bold text-white">{user.name.split(/\s+/).map((w: string) => w[0]).slice(0, 2).join("").toUpperCase()}</span>
                <span className="hidden truncate md:block">{user.name.split(" ")[0]}</span>
              </Link>
              <button onClick={logout} className="btn-ghost !px-2.5" aria-label="Keluar"><LogOut size={18} /></button>
            </span>
          ) : (
            <Link href="/masuk" className="btn-secondary !px-4 !py-2 text-sm"><User size={16} /> Masuk</Link>
          )}
        </div>
      </div>
      <nav className="flex justify-around border-t border-slate-100 pb-1 pt-0.5 dark:border-slate-900 sm:hidden" aria-label="Navigasi seluler">
        <Link href="/leaderboard" className="btn-ghost !px-2 text-xs flex-col !gap-0.5"><Trophy size={18} />Peringkat</Link>
        <Link href="/voucher" className="btn-ghost !px-2 text-xs flex-col !gap-0.5"><Ticket size={18} />Voucher</Link>
        <Link href="/saya" className="btn-ghost !px-2 text-xs flex-col !gap-0.5"><LayoutDashboard size={18} />Voting Saya</Link>
        <Link href={user ? "/profil" : "/masuk"} className="btn-ghost !px-2 text-xs flex-col !gap-0.5"><User size={18} />Profil</Link>
      </nav>
    </header>
  );
}
