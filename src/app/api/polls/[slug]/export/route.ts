import { getPollBySlug, computeResults, getStore } from "@/lib/store";
import { canManage, err } from "@/lib/api-helpers";
import { escapeCsv } from "@/lib/utils";
export async function GET(req: Request, { params }: { params: { slug: string } }) {
  const poll = getPollBySlug(params.slug);
  if (!poll) return err("Voting tidak ditemukan.", 404);
  if (!(await canManage(poll, req))) return err("Ekspor hanya untuk pembuat/pengelola voting (login pemilik atau kode admin).", 403);
  const url = new URL(req.url);
  const { rows, totalVoters } = computeResults(poll);
  if (url.searchParams.get("format") === "text") {
    const lines = [`Hasil Voting: ${poll.title}`, `Total pemilih: ${totalVoters}`, `Status: ${poll.status}`, ``,
      ...rows.map(r => `${r.rank}. ${r.option.label} — ${r.votes} suara (${r.percent}%)${r.isWinner ? " 🏆 PEMENANG" : ""}`)];
    return new Response(lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8", "Content-Disposition": `attachment; filename="hasil-${poll.slug}.txt"` } });
  }
  const header = ["peringkat", "pilihan", "emoji", "suara", "persen", "skor", "pemenang"].join(",");
  const body = rows.map(r => [r.rank, escapeCsv(r.option.label), r.option.emoji, r.votes, r.percent, r.score, r.isWinner ? "YA" : ""].join(",")).join("\n");
  const meta = [`# ${poll.title}`, `# total_pemilih,${totalVoters}`, `# dibuat,${new Date().toISOString()}`, ""].join("\n");
  const csv = "﻿" + meta + header + "\n" + body + "\n";
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="hasil-${poll.slug}.csv"` } });
}
