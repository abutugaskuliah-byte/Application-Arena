export const APP_NAME = "VoteKu";
export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
export const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export function timeLeft(iso: string) {
  const diff = new Date(iso).getTime() - Date.now();
  if (diff <= 0) return "Berakhir";
  const m = Math.floor(diff / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  if (d > 0) return `Berakhir ${d} hari lagi`;
  if (h > 0) return `Berakhir ${h} jam lagi`;
  return `Berakhir ${m} menit lagi`;
}
export function countdownParts(iso: string) {
  const diff = Math.max(0, new Date(iso).getTime() - Date.now());
  return {
    hari: Math.floor(diff / 86400000),
    jam: Math.floor(diff / 3600000) % 24,
    menit: Math.floor(diff / 60000) % 60,
    detik: Math.floor(diff / 1000) % 60,
  };
}
export const initials = (name: string) =>
  name.split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase();
export const avatarColor = (name: string) => {
  const colors = ["bg-indigo-500", "bg-violet-500", "bg-pink-500", "bg-amber-500", "bg-emerald-500", "bg-sky-500", "bg-rose-500", "bg-teal-500"];
  let h = 0; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return colors[h % colors.length];
};
export const statusLabel: Record<string, string> = {
  active: "Buka", draft: "Draft", closed: "Selesai", archived: "Arsip", hidden: "Disembunyikan",
};
export const typeLabel: Record<string, string> = {
  single: "Pilih satu", multiple: "Pilih banyak", ranking: "Peringkat",
};
export const categoryEmoji: Record<string, string> = {
  "Kelas & Sekolah": "🎓", Organisasi: "🏛️", Komunitas: "🤝", Acara: "🎉",
  "Makanan & Minuman": "🍔", Hiburan: "🎬", Olahraga: "⚽", "Survei Cepat": "⚡",
  "Keputusan Kelompok": "💬", Lainnya: "🗳️",
};
export function escapeCsv(v: string) {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
