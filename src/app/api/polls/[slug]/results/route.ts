import { getPollBySlug, computeResults, effectiveStatus } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth";
import { canManage, err, identity, json } from "@/lib/api-helpers";

export async function GET(req: Request, { params }: { params: { slug: string } }) {
  const poll = getPollBySlug(params.slug);
  if (!poll) return err("Voting tidak ditemukan.", 404);
  const { user, guestHash } = await identity();
  const manage = await canManage(poll, req);
  const sKey = user ? "u:" + user.id : "g:" + (guestHash ?? "");
  const { getStore } = await import("@/lib/store");
  const hasVoted = getStore().votes.some(v => v.pollId === poll.id && (v.userId ? "u:" + v.userId : "g:" + v.guestHash) === sKey);
  let canSee = false;
  if (manage) canSee = true;
  else if (poll.shareResultsPublic) {
    if (poll.resultVisibility === "live") canSee = true;
    else if (poll.resultVisibility === "after_vote") canSee = hasVoted;
    else if (poll.resultVisibility === "after_end") canSee = effectiveStatus(poll) === "closed";
  }
  if (!canSee) return json({ hidden: true, reason: poll.resultVisibility === "owner_only" ? "Hasil hanya dilihat pembuat voting." : poll.resultVisibility === "after_end" ? "Hasil tampil setelah voting selesai." : poll.resultVisibility === "after_vote" ? "Hasil tampil setelah kamu memilih." : "Hasil disembunyikan pembuat.", updatedAt: new Date().toISOString(), totalVoters: null });
  const { rows, totalVoters, totalVotes } = computeResults(poll);
  return json({
    hidden: false, updatedAt: new Date().toISOString(), totalVoters, totalVotes,
    type: poll.type, status: effectiveStatus(poll),
    rows: rows.map(r => ({ rank: r.rank, gapToAbove: r.gapToAbove, votes: r.votes, percent: r.percent, score: r.score, isWinner: r.isWinner, firstVoteAt: r.firstVoteAt, option: r.option })),
  });
}
