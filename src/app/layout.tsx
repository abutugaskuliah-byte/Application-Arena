import type { Metadata, Viewport } from "next";
import "./globals.css";
import Header from "@/components/Header";
import { APP_NAME } from "@/lib/utils";

export const metadata: Metadata = {
  title: `${APP_NAME} — Buat Voting & Lihat Hasil Langsung`,
  description: "Buat voting kelas, organisasi, dan komunitas dalam hitungan menit. Bagikan lewat tautan & QR. Hasil langsung, tanpa download.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
  openGraph: { title: `${APP_NAME} — Voting mudah untuk semua`, description: "Buat voting, bagikan tautannya, lihat hasil bar grafik langsung.", type: "website" },
};
export const viewport: Viewport = { themeColor: "#4f46e5", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: `(function(){try{var t=localStorage.getItem('voteku_theme');if(t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches)){document.documentElement.classList.add('dark')}}catch(e){}})(); if('serviceWorker' in navigator){window.addEventListener('load',function(){navigator.serviceWorker.register('/sw.js').catch(function(){})})}` }} />
        <Header />
        <main className="mx-auto w-full max-w-7xl px-4 sm:px-6">{children}</main>
        <footer className="mt-16 border-t border-slate-200 py-8 dark:border-slate-800">
          <div className="mx-auto grid max-w-7xl gap-6 px-4 text-sm text-slate-500 dark:text-slate-400 sm:grid-cols-3 sm:px-6">
            <div>
              <p className="mb-1 text-base font-extrabold text-slate-800 dark:text-slate-100">Vote<span className="text-indigo-600">Ku</span></p>
              <p>Voting modern untuk kelas, organisasi, komunitas &amp; acara. Gratis memulai, bisa dipasang di HP (PWA), tanpa perlu download aplikasi.</p>
            </div>
            <div>
              <p className="mb-2 font-bold text-slate-700 dark:text-slate-200">Jelajahi</p>
              <ul className="space-y-1.5">
                <li><a className="hover:text-indigo-600" href="/">Voting terbaru</a></li>
                <li><a className="hover:text-indigo-600" href="/leaderboard">Leaderboard</a></li>
                <li><a className="hover:text-indigo-600" href="/voucher">Tukar voucher</a></li>
                <li><a className="hover:text-indigo-600" href="/saya">Voting saya</a></li>
              </ul>
            </div>
            <div>
              <p className="mb-2 font-bold text-slate-700 dark:text-slate-200">Kepercayaan &amp; privasi</p>
              <p>Email pemilih tidak pernah ditampilkan ke publik. Voting anonim menyembunyikan nama pemilih. Kode gabung, kode admin, dan voucher disimpan ter-hash.</p>
              <p className="mt-2 text-xs">Catatan jujur: voting publik tanpa login memakai cookie + sidik perangkat ringan untuk mengurangi suara dobel — bukan jaminan anti-curang sempurna. Untuk pemilihan tertutup, gunakan aturan “hanya pengguna login” atau kode gabung/voucher.</p>
            </div>
          </div>
          <p className="mt-6 text-center text-xs text-slate-400">© {new Date().getFullYear()} VoteKu · Dibangun dengan Next.js, siap deploy ke Vercel.</p>
        </footer>
      </body>
    </html>
  );
}
