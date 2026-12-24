import { getStore, effectiveStatus } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth";
import { json, periodSince } from "@/lib/api-helpers";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const type = url.searchParams.get("type") || "polls";
  const period = url.searchParams.get("period") || "all";
  const category = url.searchParams.get("category") || "Semua";
  const since = periodSince(period);
  const s = getStore();
  const me = await getCurrentUser();
  if (s.settings.leaderboardFrozen) return json({ frozen: true, entries: [], type, period });
  const inPeriod = (iso: string) => +new Date(iso) >= since;
  let entries: any[] = [];

  if (type === "polls") {
    entries = s.polls.filter(p => !p.deletedAt && p.status !== "draft" && p.status !== "hidden" && (category === "Semua" || p.category === category))
      .map(p => {
        const vs = s.votes.filter(v => v.pollId === p.id && inPeriod(v.createdAt));
        const voters = new Set(vs.map(v => v.userId || v.guestHash)).size;
        return { id: p.id, slug: p.slug, title: p.title, emoji: p.emoji, category: p.category, score: voters, detail: `${vs.length} suara masuk`, status: effectiveStatus(p) };
      }).filter(e => e.score > 0).sort((a, b) => b.score - a.score);
  } else if (type === "creators") {
    const byUser = new Map<string, any>();
    s.polls.filter(p => p.ownerId && !p.deletedAt && p.status !== "hidden" && (category === "Semua" || p.category === category) && inPeriod(p.createdAt)).forEach(p => {
      const u = s.users.find(x => x.id === p.ownerId); if (!u) return;
      const vs = s.votes.filter(v => v.pollId === p.id && inPeriod(v.createdAt)).length;
      const cur = byUser.get(u.id) || { id: u.id, name: u.name, username: u.username, score: 0, polls: 0, hidden: u.hideOnLeaderboard };
      cur.score += vs; cur.polls += 1; byUser.set(u.id, cur);
    });
    entries = [...byUser.values()].filter(e => e.score > 0).sort((a, b) => b.score - a.score)
      .map(e => ({ ...e, detail: `${e.polls} voting terbit · suara sah diterima` }));
  } else if (type === "voters") {
    const byUser = new Map<string, number>();
    s.points.filter(p => inPeriod(p.createdAt)).forEach(p => byUser.set(p.userId, (byUser.get(p.userId) || 0) + p.points));
    const all: any[] = [...byUser.entries()].map(([uid, pts]) => {
      const u = s.users.find(x => x.id === uid); if (!u) return null;
      return { id: uid, name: u.name, username: u.username, score: pts, hidden: u.hideOnLeaderboard, detail: `${s.points.filter(p => p.userId === uid && inPeriod(p.createdAt)).length} aktivitas tercatat` };
    }).filter(Boolean).sort((a: any, b: any) => b.score - a.score);
    const visible: any[] = all.filter((e: any) => !e.hidden);
    visible.forEach((e: any, i: number) => { e.rank = i + 1; e.isMe = !!me && e.id === me.id; });
    const top = visible.slice(0, 100);
    const myRow = me ? visible.find((e: any) => e.id === me.id) : visible.find((e: any) => e.isMe);
    const myHidden = me ? (all.find((e: any) => e.id === me.id) && me.hideOnLeaderboard) : false;
    return json({ type, period, category, frozen: false, entries: top, myRank: myRow ? { rank: myRow.rank, score: myRow.score, hidden: myHidden } : null, weights: s.settings.pointsWeights });
  } else if (type === "communities") {
    const cats = new Map<string, any>();
    s.polls.filter(p => !p.deletedAt && p.status !== "draft" && p.status !== "hidden").forEach(p => {
      const vs = s.votes.filter(v => v.pollId === p.id && inPeriod(v.createdAt));
      const cur = cats.get(p.category) || { id: p.category, name: p.category, score: 0, polls: 0, voters: new Set<string>() };
      cur.score += vs.length; cur.polls += 1; vs.forEach(v => cur.voters.add(v.userId || v.guestHash));
      cats.set(p.category, cur);
    });
    entries = [...cats.values()].filter(e => e.score > 0).sort((a, b) => b.score - a.score)
      .map(e => ({ id: e.id, name: e.name, score: e.score, detail: `${e.polls} voting · ${e.voters.size} pemilih` }));
  }
  entries.forEach((e, i) => { e.rank = i + 1; e.isMe = !!me && e.id === me.id; if (type === "creators" && e.hidden) e.hiddenEntry = true; });
  if (type === "creators") entries = entries.filter(e => !e.hidden);
  return json({ type, period, category, frozen: false, entries: entries.slice(0, 100) });
}
