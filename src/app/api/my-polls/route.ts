import { getStore, publicPoll, computeResults, hashCode } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth";
import { json } from "@/lib/api-helpers";
export async function GET(req: Request) {
  const user = await getCurrentUser();
  const url = new URL(req.url);
  let manageCodes: Record<string, string> = {};
  try { manageCodes = JSON.parse(url.searchParams.get("manage") || "{}"); } catch { manageCodes = {}; }
  const s = getStore();
  const mine = s.polls.filter(p => {
    if (p.deletedAt) return false;
    if (user && p.ownerId === user.id) return true;
    const code = manageCodes[p.slug];
    return code ? hashCode(code) === p.adminCodeHash : false;
  });
  const now = Date.now();
  const dayMs = 86400000;
  return json({ polls: mine.map(p => {
    const { rows, totalVoters } = computeResults(p);
    const votes = s.votes.filter(v => v.pollId === p.id);
    const perDay = Array.from({ length: 7 }, (_, i) => {
      const start = now - (6 - i) * dayMs;
      return votes.filter(v => +new Date(v.createdAt) >= start && +new Date(v.createdAt) < start + dayMs).length;
    });
    const todayVotes = votes.filter(v => +new Date(v.createdAt) >= now - dayMs).length;
    return { ...publicPoll(p), topOption: rows[0] ? { label: rows[0].option.label, emoji: rows[0].option.emoji, votes: rows[0].votes } : null, todayVotes, perDay, commentCount: s.comments.filter(c => c.pollId === p.id && !c.deletedAt).length };
  }), user: user ? { id: user.id, name: user.name, role: user.role } : null });
}
