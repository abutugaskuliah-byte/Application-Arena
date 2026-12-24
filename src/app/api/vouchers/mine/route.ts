import { getStore } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth";
import { identity, json } from "@/lib/api-helpers";
export async function GET() {
  const user = await getCurrentUser();
  const { guestHash } = await identity();
  const s = getStore();
  const mine = s.redemptions.filter(r => user ? r.userId === user.id : r.guestHash === guestHash);
  const history = mine.map(r => {
    const v = s.vouchers.find(x => x.id === r.voucherId);
    return { id: r.id, redeemedAt: r.redeemedAt, type: v?.type, codeMasked: v ? "VOTE-••••-" + v.codeSuffix : "••••", label: (v?.benefit as any)?.label || v?.type, pollSlug: r.pollId ? s.polls.find(p => p.id === r.pollId)?.slug : undefined, expiresAt: v?.expiresAt, voucherStatus: v?.status };
  });
  const entitlements = user ? s.entitlements.filter(e => e.userId === user.id).sort((a, b) => +new Date(b.endsAt) - +new Date(a.endsAt)) : [];
  return json({ history, entitlements, loggedIn: !!user });
}
