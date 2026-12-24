import crypto from "crypto";

/* ============================================================
   VoteKu — Data layer
   Mode demo: data disimpan in-memory (globalThis) agar aplikasi
   langsung bisa dipakai di preview/Vercel tanpa database.
   Untuk produksi, skema Prisma di /prisma/schema.prisma siap
   dipakai bersama Neon Postgres — lihat README bagian Deploy.
   Semua kode rahasia (kode gabung, kode admin, voucher) disimpan
   sebagai hash SHA-256, tidak pernah plaintext di database.
   ============================================================ */

export type PollType = "single" | "multiple" | "ranking";
export type PollStatus = "draft" | "active" | "closed" | "archived" | "hidden";
export type ResultVisibility = "live" | "after_vote" | "after_end" | "owner_only";
export type VoterRule = "all" | "code" | "login" | "email_list";
export type VoucherType = "access" | "premium" | "featured" | "gift" | "discount" | "credit";
export type VoucherStatus = "active" | "inactive" | "used" | "expired";

export interface User {
  id: string; name: string; email: string; image?: string | null;
  username: string; bio: string; role: "user" | "admin";
  hideOnLeaderboard: boolean;
  notifications: { pollEnded: boolean; newComment: boolean; reports: boolean };
  createdAt: string;
}
export interface Poll {
  id: string; slug: string; ownerId: string | null; ownerName: string;
  title: string; description: string; category: string; coverUrl: string; emoji: string;
  type: PollType; maxChoices: number;
  joinCodeHash: string | null; adminCodeHash: string;
  resultVisibility: ResultVisibility; voterRule: VoterRule;
  allowedEmails: string[]; requireVoucher: boolean;
  allowChangeVote: boolean; anonymous: boolean; commentsEnabled: boolean;
  shareResultsPublic: boolean;
  startsAt: string; endsAt: string; status: PollStatus;
  featuredUntil: string | null; deletedAt: string | null;
  views: number; createdAt: string; updatedAt: string;
}
export interface PollOption {
  id: string; pollId: string; label: string; description: string;
  emoji: string; imageUrl: string; sortOrder: number; active: boolean;
}
export interface Vote {
  id: string; pollId: string; optionId: string;
  userId: string | null; guestHash: string | null; rank: number | null;
  createdAt: string; updatedAt: string;
}
export interface PollComment {
  id: string; pollId: string; userId: string | null; authorName: string;
  body: string; guestHash: string | null; createdAt: string; deletedAt: string | null;
}
export interface Report {
  id: string; pollId: string; reporterId: string | null; reason: string;
  status: "open" | "resolved" | "dismissed"; createdAt: string;
}
export interface AuditLog { id: string; pollId: string | null; actorId: string | null; action: string; createdAt: string; }
export interface Voucher {
  id: string; codeHash: string; codeSuffix: string; type: VoucherType;
  benefit: Record<string, unknown>; pollId: string | null;
  maxUses: number; usedCount: number; maxPerUser: number;
  startsAt: string; expiresAt: string; status: VoucherStatus;
  campaign: string; createdBy: string | null; createdAt: string;
}
export interface VoucherRedemption {
  id: string; voucherId: string; userId: string | null; guestHash: string | null;
  pollId: string | null; redeemedAt: string;
}
export interface UserPoint { id: string; userId: string; points: number; reason: string; pollId: string | null; createdAt: string; }
export interface Entitlement { id: string; userId: string; type: "premium" | "featured" | "credit"; startsAt: string; endsAt: string; sourceVoucherId: string | null; pollId: string | null; }

export interface Store {
  users: User[]; polls: Poll[]; options: PollOption[]; votes: Vote[];
  comments: PollComment[]; reports: Report[]; auditLogs: AuditLog[];
  vouchers: Voucher[]; redemptions: VoucherRedemption[];
  points: UserPoint[]; entitlements: Entitlement[];
  rateHits: Record<string, number[]>;
  settings: { pointsWeights: Record<string, number>; leaderboardFrozen: boolean };
}

export const CATEGORIES = ["Semua", "Kelas & Sekolah", "Organisasi", "Komunitas", "Acara", "Makanan & Minuman", "Hiburan", "Olahraga", "Survei Cepat", "Keputusan Kelompok", "Lainnya"];
export const EMOJIS = ["🗳️", "🍔", "🎓", "⚽", "🎬", "🏆", "🎨", "📅", "🚀", "❤️", "🌟", "🎵", "🍕", "🏝️", "📚", "💡", "🎮", "🏀", "✈️", "🎉"];

const uid = (p = "") => p + crypto.randomBytes(6).toString("hex");
export const hashCode = (code: string) =>
  crypto.createHash("sha256").update("voteku:" + code.trim().toUpperCase()).digest("hex");
export const hashValue = (v: string) =>
  crypto.createHash("sha256").update("voteku-guest:" + v).digest("hex");
export const slugify = (t: string) =>
  t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "voting";

const AMBIGUOUS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // tanpa 0,O,1,I
export function randomCode(len = 6) {
  let s = ""; const b = crypto.randomBytes(len);
  for (let i = 0; i < len; i++) s += AMBIGUOUS[b[i] % AMBIGUOUS.length];
  return s;
}
export const newJoinCode = () => randomCode(6);
export const newAdminCode = () => "ADM-" + randomCode(4) + "-" + randomCode(4);
export const newVoucherCode = () => `VOTE-${randomCode(4)}-${randomCode(4)}`;

const day = 86400000, hour = 3600000;
const iso = (ms: number) => new Date(Date.now() + ms).toISOString();
const isoAgo = (ms: number) => new Date(Date.now() - ms).toISOString();

function seed(): Store {
  const users: User[] = [
    { id: "u-admin", name: "Admin VoteKu", email: "admin@voteku.id", username: "admin", bio: "Tim VoteKu — pengelola platform.", role: "admin", hideOnLeaderboard: false, notifications: { pollEnded: true, newComment: true, reports: true }, createdAt: isoAgo(200 * day) },
    { id: "u-nadia", name: "Nadia Prameswari", email: "nadia@contoh.id", username: "nadia_pram", bio: "Ketua kelas XII RPL 2 · suka voting menu makan siang 🍔", role: "user", hideOnLeaderboard: false, notifications: { pollEnded: true, newComment: true, reports: false }, createdAt: isoAgo(180 * day) },
    { id: "u-bagas", name: "Bagas Aditya", email: "bagas@contoh.id", username: "bagas.aditya", bio: "OSIS · panitia pemilihan ketua.", role: "user", hideOnLeaderboard: false, notifications: { pollEnded: true, newComment: false, reports: false }, createdAt: isoAgo(150 * day) },
    { id: "u-sinta", name: "Sinta Maharani", email: "sinta@contoh.id", username: "sinta_m", bio: "Komunitas film & kopi ☕🎬", role: "user", hideOnLeaderboard: false, notifications: { pollEnded: false, newComment: true, reports: false }, createdAt: isoAgo(90 * day) },
    { id: "u-rizky", name: "Rizky Ramadhan", email: "rizky@contoh.id", username: "rizky_r", bio: "Tim futsal kampus ⚽", role: "user", hideOnLeaderboard: false, notifications: { pollEnded: true, newComment: true, reports: false }, createdAt: isoAgo(60 * day) },
    { id: "u-dewi", name: "Dewi Anggraini", email: "dewi@contoh.id", username: "dewi_ang", bio: "Suka survei cepat & keputusan kelompok.", role: "user", hideOnLeaderboard: true, notifications: { pollEnded: true, newComment: false, reports: false }, createdAt: isoAgo(30 * day) },
  ];

  const mkPoll = (p: Partial<Poll> & { id: string; slug: string; title: string; ownerId: string; createdAgo: number }): Poll => ({
    ownerName: users.find(u => u.id === p.ownerId)?.name ?? "Pengguna",
    description: "", category: "Lainnya", coverUrl: "", emoji: "🗳️", type: "single", maxChoices: 1,
    joinCodeHash: null, adminCodeHash: hashCode("ADM-DEMO-0001"),
    resultVisibility: "live", voterRule: "all", allowedEmails: [], requireVoucher: false,
    allowChangeVote: true, anonymous: false, commentsEnabled: true, shareResultsPublic: true,
    startsAt: isoAgo(2 * day), endsAt: iso(3 * day), status: "active", featuredUntil: null,
    deletedAt: null, views: 0, createdAt: isoAgo(p.createdAgo), updatedAt: isoAgo(p.createdAgo),
    ...p,
  } as Poll);

  const polls: Poll[] = [
    mkPoll({ id: "p-menu", slug: "menu-makan-siang-kelas-xii-rpl-2", ownerId: "u-nadia", createdAgo: 1 * day, title: "Menu makan siang apa untuk kelas XII RPL 2 jumat ini?", description: "Vote satu menu favorit buat makan siang bareng setelah ujian. Suara terbanyak yang dimasak ibu kantin. Boleh ganti pilihan sampai Jumat ya!", category: "Makanan & Minuman", emoji: "🍔", endsAt: iso(2.5 * day), views: 342 }),
    mkPoll({ id: "p-osis", slug: "pemilihan-ketua-osis-2026", ownerId: "u-bagas", createdAgo: 3 * day, title: "Pemilihan Ketua OSIS 2026 — pilih pemimpinmu!", description: "Tiga calon ketua OSIS periode 2026. Kenali visi misi tiap calon di deskripsi pilihan. Satu suara untuk masa depan sekolah kita.", category: "Kelas & Sekolah", emoji: "🎓", endsAt: iso(5 * day), featuredUntil: iso(4 * day), views: 1280 }),
    mkPoll({ id: "p-gathering", slug: "tema-gathering-komunitas-film", ownerId: "u-sinta", createdAgo: 12 * hour, title: "Tema gathering komunitas film bulan depan", description: "Pilih sampai 2 tema favorit. Tema teratas dipakai untuk gathering & nobar komunitas.", category: "Komunitas", emoji: "🎬", type: "multiple", maxChoices: 2, endsAt: iso(6 * day), views: 187 }),
    mkPoll({ id: "p-film", slug: "ranking-film-nonton-bareng", ownerId: "u-sinta", createdAgo: 2 * day, title: "Ranking film buat nonton bareng Sabtu malam", description: "Urutkan 4 film dari yang paling ingin kamu tonton (peringkat 1) sampai terakhir. Hasil dihitung dari urutanmu.", category: "Hiburan", emoji: "🍿", type: "ranking", endsAt: iso(1.5 * day), views: 264 }),
    mkPoll({ id: "p-futsal", slug: "jadwal-latihan-futsal-minggu-ini", ownerId: "u-rizky", createdAgo: 6 * hour, title: "Latihan futsal minggu ini hari apa?", description: "Cepat pilih hari latihan sebelum lapangan penuh. Voting ini segera berakhir!", category: "Olahraga", emoji: "⚽", endsAt: iso(5 * hour), views: 96 }),
    mkPoll({ id: "p-logo", slug: "logo-baru-kelas-xii-rpl-2", ownerId: "u-nadia", createdAgo: 9 * day, title: "Logo baru kelas XII RPL 2 — voting selesai", description: "Voting logo resmi kelas sudah selesai. Terima kasih untuk semua suara! Logo pemenang dipakai di jaket kelas.", category: "Kelas & Sekolah", emoji: "🎨", status: "closed", endsAt: isoAgo(1 * day), views: 812 }),
    mkPoll({ id: "p-outing", slug: "destinasi-outing-kelas-2026", ownerId: "u-bagas", createdAgo: 1 * day, title: "Destinasi outing kelas 2026 (khusus peserta)", description: "Voting privat dengan kode gabung KELAS6 atau voucher akses VOTE-AKSE-7Q2M. Hanya untuk peserta outing kelas.", category: "Acara", emoji: "🏝️", voterRule: "code", joinCodeHash: hashCode("KELAS6"), endsAt: iso(7 * day), views: 143 }),
    mkPoll({ id: "p-lomba", slug: "lomba-mewarnai-tk-paud-ceria", ownerId: "u-dewi", createdAgo: 4 * hour, title: "Lomba mewarnai KB/TK Ceria — favorit penonton", description: "Pilih karya mewarnai favorit kategori TK. Satu suara per orang, hasil langsung terlihat.", category: "Acara", emoji: "🖍️", endsAt: iso(2 * day), views: 58 }),
  ];

  const opt = (pollId: string, label: string, emoji: string, desc = "", i = 0): PollOption =>
    ({ id: uid("o-"), pollId, label, description: desc, emoji, imageUrl: "", sortOrder: i, active: true });

  const options: PollOption[] = [
    opt("p-menu", "Nasi ayam geprek", "🍗", "Pedas level 1–5, sambal bawang", 0),
    opt("p-menu", "Mie ayam bakso", "🍜", "Bakso sapi + pangsit goreng", 1),
    opt("p-menu", "Burger kantin", "🍔", "Beef patty, keju, saus spesial", 2),
    opt("p-menu", "Nasi goreng kampung", "🍚", "Telur mata sapi + kerupuk", 3),
    opt("p-menu", "Seblak level 3", "🌶️", "Yang berani pedas, merapat!", 4),
    opt("p-osis", "Alya Putri — Cerdas & Peduli", "🌟", "Visi: OSIS digital, aspirasi lewat aplikasi", 0),
    opt("p-osis", "Bima Prasetyo — Tegas & Rapi", "🏆", "Visi: Disiplin organisasi & acara tertib", 1),
    opt("p-osis", "Citra Lestari — Kreatif & Seru", "🎨", "Visi: Event kreatif tiap bulan", 2),
    opt("p-gathering", "Nobar + diskusi film", "🎬", "Putar film lalu ngobrol santai", 0),
    opt("p-gathering", "Workshop fotografi HP", "📸", "Belajar motret pakai kamera HP", 1),
    opt("p-gathering", "Karaoke & mabar", "🎤", "Nyanyi bareng dan main bareng", 2),
    opt("p-gathering", "Piknik senja di taman", "🧺", "Santapan, musik akustik, golden hour", 3),
    opt("p-film", "Laskar Pelangi", "🌈", "Drama Indonesia klasik", 0),
    opt("p-film", "Spider-Verse", "🕷️", "Animasi warna-warni", 1),
    opt("p-film", "Cek Toko Sebelah", "🏪", "Komedi keluarga Indonesia", 2),
    opt("p-film", "Dune: Part Two", "🏜️", "Sci-fi epik di gurun", 3),
    opt("p-futsal", "Rabu 16.00", "📅", "", 0),
    opt("p-futsal", "Kamis 16.00", "📅", "", 1),
    opt("p-futsal", "Jumat 15.30", "📅", "", 2),
    opt("p-futsal", "Sabtu 09.00", "☀️", "Pagi hari, lapangan sejuk", 3),
    opt("p-logo", "Logo Garuda Tech", "🦅", "Garuda + gear digital", 0),
    opt("p-logo", "Logo Pena Api", "🔥", "Pena menyala semangat belajar", 1),
    opt("p-logo", "Logo Bintang RPL", "⭐", "Bintang + kode biner", 2),
    opt("p-outing", "Pantai Pangandaran", "🏖️", "2 hari 1 malam", 0),
    opt("p-outing", "Camping di Lembang", "🏕️", "Api unggun + outbound", 1),
    opt("p-outing", "City tour Yogyakarta", "🕌", "Malioboro + museum", 2),
    opt("p-lomba", "Karya 01 — Pelangi Ceria", "🌈", "Kategori TK A", 0),
    opt("p-lomba", "Karya 02 — Taman Bunga", "🌸", "Kategori TK A", 1),
    opt("p-lomba", "Karya 03 — Laut Biru", "🌊", "Kategori TK B", 2),
    opt("p-lomba", "Karya 04 — Kucing Oren", "🐱", "Kategori TK B", 3),
  ];

  const votes: Vote[] = [];
  const addVotes = (pollId: string, counts: number[], spreadHours = 20) => {
    const opts = options.filter(o => o.pollId === pollId);
    counts.forEach((c, idx) => {
      for (let i = 0; i < c; i++) {
        votes.push({
          id: uid("v-"), pollId, optionId: opts[idx].id,
          userId: null, guestHash: hashValue(`seed-${pollId}-${idx}-${i}`),
          rank: null, createdAt: isoAgo(Math.random() * spreadHours * hour), updatedAt: isoAgo(Math.random() * spreadHours * hour),
        });
      }
    });
  };
  addVotes("p-menu", [48, 36, 29, 21, 17]);
  addVotes("p-osis", [312, 268, 195]);
  addVotes("p-gathering", [44, 38, 19, 26]);
  addVotes("p-futsal", [9, 14, 22, 7]);
  addVotes("p-logo", [120, 86, 64]);
  addVotes("p-outing", [31, 18, 25]);
  addVotes("p-lomba", [12, 8, 15, 5]);
  // Ranking: generate urutan acak deterministik sederhana
  const filmOpts = options.filter(o => o.pollId === "p-film");
  for (let v = 0; v < 46; v++) {
    const shuffled = [...filmOpts].sort(() => Math.sin(v * 7 + filmOpts.indexOf(filmOpts[0])) - 0.3);
    const order = [filmOpts[v % 4], filmOpts[(v + 1) % 4], filmOpts[(v + 2) % 4], filmOpts[(v + 3) % 4]];
    order.forEach((o, r) => votes.push({
      id: uid("v-"), pollId: "p-film", optionId: o.id, userId: null,
      guestHash: hashValue("seed-film-" + v), rank: r + 1,
      createdAt: isoAgo(Math.random() * 20 * hour), updatedAt: isoAgo(Math.random() * 20 * hour),
    }));
    void shuffled;
  }

  const comments: PollComment[] = [
    { id: uid("c-"), pollId: "p-menu", userId: "u-nadia", authorName: "Nadia Prameswari", body: "Ayam geprek lagi unggul nih, tapi mie ayam menyusul! 🔥", guestHash: null, createdAt: isoAgo(3 * hour), deletedAt: null },
    { id: uid("c-"), pollId: "p-osis", userId: "u-bagas", authorName: "Bagas Aditya", body: "Yuk gunakan hak suara kalian, masa depan OSIS di tangan kalian 🗳️", guestHash: null, createdAt: isoAgo(5 * hour), deletedAt: null },
    { id: uid("c-"), pollId: "p-film", userId: "u-sinta", authorName: "Sinta Maharani", body: "Ranking pertama dapat popcorn gratis ya 🍿", guestHash: null, createdAt: isoAgo(2 * hour), deletedAt: null },
  ];

  const mkVoucher = (code: string, type: VoucherType, benefit: Record<string, unknown>, extra: Partial<Voucher> = {}): Voucher => ({
    id: uid("vc-"), codeHash: hashCode(code), codeSuffix: code.slice(-4), type, benefit,
    pollId: null, maxUses: 1, usedCount: 0, maxPerUser: 1,
    startsAt: isoAgo(1 * day), expiresAt: iso(60 * day), status: "active",
    campaign: "Peluncuran VoteKu", createdBy: "u-admin", createdAt: isoAgo(1 * day), ...extra,
  });

  const vouchers: Voucher[] = [
    mkVoucher("VOTE-PREM-8K2M", "premium", { days: 30, label: "Premium 30 hari" }),
    mkVoucher("VOTE-AKSE-7Q2M", "access", { label: "Akses 1× voting outing" }, { pollId: "p-outing" }),
    mkVoucher("VOTE-FEAT-3H8P", "featured", { days: 7, label: "Voting unggulan 7 hari" }),
    mkVoucher("VOTE-HADIAH25", "gift", { label: "Kode hadiah pemilih", points: 25 }),
  ];

  const points: UserPoint[] = [];
  const awardSeed = (userId: string, pts: number, reason: string, ago: number) =>
    points.push({ id: uid("pt-"), userId, points: pts, reason, pollId: null, createdAt: isoAgo(ago) });
  // Bagas: pembuat teraktif
  for (let i = 0; i < 14; i++) awardSeed("u-bagas", 25, "Voting mencapai 10 suara", (i + 1) * 2 * day);
  for (let i = 0; i < 6; i++) awardSeed("u-bagas", 10, "Ikut voting", i * 3 * day + hour);
  for (let i = 0; i < 11; i++) awardSeed("u-nadia", 25, "Voting mencapai 10 suara", (i + 1) * 3 * day);
  for (let i = 0; i < 4; i++) awardSeed("u-sinta", 25, "Voting mencapai 10 suara", (i + 1) * 4 * day);
  for (let i = 0; i < 18; i++) awardSeed("u-sinta", 10, "Ikut voting", i * day + 2 * hour);
  for (let i = 0; i < 15; i++) awardSeed("u-rizky", 10, "Ikut voting", i * 2 * day);
  for (let i = 0; i < 9; i++) awardSeed("u-dewi", 10, "Ikut voting", i * 3 * day);
  for (let i = 0; i < 8; i++) awardSeed("u-nadia", 10, "Ikut voting", i * day);
  awardSeed("u-sinta", 2, "Komentar bermanfaat", 2 * hour);
  awardSeed("u-nadia", 2, "Komentar bermanfaat", 3 * hour);

  return {
    users, polls, options, votes, comments,
    reports: [{ id: uid("r-"), pollId: "p-lomba", reporterId: "u-sinta", reason: "Contoh laporan untuk demo admin", status: "open", createdAt: isoAgo(1 * hour) }],
    auditLogs: [{ id: uid("a-"), pollId: "p-menu", actorId: "u-nadia", action: "Poll diterbitkan", createdAt: isoAgo(1 * day) }],
    vouchers, redemptions: [], points,
    entitlements: [{ id: uid("e-"), userId: "u-bagas", type: "featured", startsAt: isoAgo(1 * day), endsAt: iso(3 * day), sourceVoucherId: null, pollId: "p-osis" }],
    rateHits: {},
    settings: { pointsWeights: { vote: 10, comment: 2, pollMilestone: 25, pollCompleted: 5 }, leaderboardFrozen: false },
  };
}

declare global { var __votekuStore: Store | undefined; }
export function getStore(): Store {
  if (!globalThis.__votekuStore) globalThis.__votekuStore = seed();
  return globalThis.__votekuStore;
}

export const nowISO = () => new Date().toISOString();
export const getPollBySlug = (slug: string) => getStore().polls.find(p => p.slug === slug && !p.deletedAt);
export const getPollById = (id: string) => getStore().polls.find(p => p.id === id);
export const optionsOf = (pollId: string) =>
  getStore().options.filter(o => o.pollId === pollId).sort((a, b) => a.sortOrder - b.sortOrder);

export function effectiveStatus(p: Poll): PollStatus {
  if (p.deletedAt) return "archived";
  if (p.status === "draft" || p.status === "archived" || p.status === "hidden") return p.status;
  const now = Date.now();
  if (p.status === "closed") return "closed";
  if (now > new Date(p.endsAt).getTime()) return "closed";
  if (now < new Date(p.startsAt).getTime()) return "draft";
  return "active";
}
export const isOpen = (p: Poll) => effectiveStatus(p) === "active";
export const isFeatured = (p: Poll) => !!p.featuredUntil && new Date(p.featuredUntil).getTime() > Date.now();

export interface ResultRow {
  option: PollOption; votes: number; percent: number; rank: number; isWinner: boolean;
  gapToAbove: number; firstVoteAt: string | null; score: number;
}
export function computeResults(poll: Poll): { rows: ResultRow[]; totalVoters: number; totalVotes: number } {
  const s = getStore();
  const opts = optionsOf(poll.id).filter(o => o.active);
  const pollVotes = s.votes.filter(v => v.pollId === poll.id);
  const voterSet = new Set(pollVotes.map(v => v.userId || v.guestHash || v.id));
  let rows: ResultRow[];
  if (poll.type === "ranking") {
    // Skor Borda: peringkat 1 = n poin, terakhir = 1 poin
    const n = opts.length;
    rows = opts.map(o => {
      const ov = pollVotes.filter(v => v.optionId === o.id);
      const score = ov.reduce((sum, v) => sum + (n - (v.rank ?? n) + 1), 0);
      const first = ov.map(v => v.createdAt).sort()[0] ?? null;
      return { option: o, votes: ov.length, percent: 0, rank: 0, isWinner: false, gapToAbove: 0, firstVoteAt: first, score };
    });
    const maxScore = Math.max(1, ...rows.map(r => r.score));
    rows.forEach(r => { r.percent = Math.round((r.score / maxScore) * 1000) / 10; });
    rows.sort((a, b) => b.score - a.score || (a.firstVoteAt ?? "").localeCompare(b.firstVoteAt ?? ""));
  } else {
    rows = opts.map(o => {
      const ov = pollVotes.filter(v => v.optionId === o.id);
      const first = ov.map(v => v.createdAt).sort()[0] ?? null;
      return { option: o, votes: ov.length, percent: 0, rank: 0, isWinner: false, gapToAbove: 0, firstVoteAt: first, score: ov.length };
    });
    const total = rows.reduce((a, r) => a + r.votes, 0);
    rows.forEach(r => { r.percent = total ? Math.round((r.votes / total) * 1000) / 10 : 0; });
    rows.sort((a, b) => b.votes - a.votes || (a.firstVoteAt ?? "9999").localeCompare(b.firstVoteAt ?? "9999") || a.option.sortOrder - b.option.sortOrder);
  }
  // Peringkat dengan seri (ties share rank)
  let prevScore: number | null = null, prevRank = 0;
  rows.forEach((r, i) => {
    if (prevScore === null || r.score !== prevScore) { prevRank = i + 1; prevScore = r.score; }
    r.rank = prevRank;
    r.gapToAbove = i === 0 ? 0 : (rows[i - 1].score - r.score);
  });
  if (rows.length && !isOpen(poll) && effectiveStatus(poll) === "closed") rows[0].isWinner = rows[0].score > 0;
  return { rows, totalVoters: voterSet.size, totalVotes: pollVotes.length };
}

export function awardPoints(userId: string | null, points: number, reason: string, pollId: string | null) {
  if (!userId || points === 0) return;
  getStore().points.push({ id: uid("pt-"), userId, points, reason, pollId, createdAt: nowISO() });
}
export function voterKey(userId: string | null, guestHash: string | null) {
  return userId ? "u:" + userId : "g:" + (guestHash ?? "");
}
export function existingVotes(pollId: string, userId: string | null, guestHash: string | null): Vote[] {
  const key = voterKey(userId, guestHash);
  return getStore().votes.filter(v => v.pollId === pollId && voterKey(v.userId, v.guestHash) === key);
}
export function audit(pollId: string | null, actorId: string | null, action: string) {
  getStore().auditLogs.unshift({ id: uid("a-"), pollId, actorId, action, createdAt: nowISO() });
}
export function publicPoll(p: Poll) {
  const s = getStore();
  const { rows, totalVoters } = computeResults(p);
  return {
    ...p, status: effectiveStatus(p), featured: isFeatured(p),
    optionCount: optionsOf(p.id).filter(o => o.active).length,
    totalVotes: totalVoters, totalBallots: s.votes.filter(v => v.pollId === p.id).length,
    topOption: rows[0] ? { label: rows[0].option.label, emoji: rows[0].option.emoji, votes: rows[0].votes, percent: rows[0].percent } : null,
    options: optionsOf(p.id).filter(o => o.active).map(o => {
      const r = rows.find(x => x.option.id === o.id);
      return { ...o, votes: r?.votes ?? 0, percent: r?.percent ?? 0, score: r?.score ?? 0 };
    }),
  };
}
export type PublicPoll = ReturnType<typeof publicPoll>;

/** Jujur soal anti-curang: publik tanpa login memakai cookie + guest hash + rate limit.
 *  Ini mengurangi dobel, bukan jaminan sempurna — sampaikan apa adanya ke pengguna. */
export function rateLimit(key: string, max: number, windowMs: number): boolean {
  const s = getStore();
  const now = Date.now();
  const arr = (s.rateHits[key] ?? []).filter(t => now - t < windowMs);
  if (arr.length >= max) { s.rateHits[key] = arr; return false; }
  arr.push(now); s.rateHits[key] = arr; return true;
}
