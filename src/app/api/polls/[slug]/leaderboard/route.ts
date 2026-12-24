import { getPollBySlug, computeResults, effectiveStatus } from "@/lib/store";
import { canManage, err, identity, json } from "@/lib/api-helpers";
export async function GET(req: Request, { params }: { params: { slug: string } }) {
  const poll = getPollBySlug(params.slug);
  if (!poll) return err("Voting tidak ditemukan.", 404);
  const { user } = await identity();
  const manage = await canManage(poll, req);
  const closed = effectiveStatus(poll) === "closed";
  const canSee = manage || poll.resultVisibility === "live" || (poll.resultVisibility === "after_end" && closed);
  if (!canSee) return json({ hidden: true, rows: [] });
  const { rows, totalVoters } = computeResults(poll);
  return json({ hidden: false, totalVoters, status: effectiveStatus(poll), rows: rows.map(r => ({ rank: r.rank, isWinner: r.isWinner, gapToAbove: r.gapToAbove, votes: r.votes, percent: r.percent, score: r.score, option: r.option, meListed: !!user })) });
}
