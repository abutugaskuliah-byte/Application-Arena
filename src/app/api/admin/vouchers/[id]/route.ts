import { getStore, nowISO } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth";
import { err, json } from "@/lib/api-helpers";
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const user = await getCurrentUser();
  if (user?.role !== "admin") return err("Khusus admin aplikasi.", 403);
  const v = getStore().vouchers.find(x => x.id === params.id);
  if (!v) return err("Voucher tidak ditemukan.", 404);
  const body = await req.json().catch(() => ({}));
  if (body.status && ["active", "inactive", "used", "expired"].includes(body.status)) v.status = body.status;
  if (body.expiresAt) { const d = new Date(body.expiresAt); if (!isNaN(+d)) v.expiresAt = d.toISOString(); }
  void nowISO;
  return json({ ok: true, voucher: { id: v.id, status: v.status, expiresAt: v.expiresAt } });
}
