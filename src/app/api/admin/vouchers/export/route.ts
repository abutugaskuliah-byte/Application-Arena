import { getStore } from "@/lib/store";
import { getCurrentUser } from "@/lib/auth";
import { err } from "@/lib/api-helpers";
import { escapeCsv } from "@/lib/utils";
export async function GET() {
  const user = await getCurrentUser();
  if (user?.role !== "admin") return err("Khusus admin aplikasi.", 403);
  const s = getStore();
  const rows = [["id", "kode_tersamar", "jenis", "label", "kampanye", "maks_pakai", "terpakai", "status", "kedaluwarsa", "dibuat"].join(",")];
  s.vouchers.forEach(v => rows.push([v.id, "VOTE-••••-" + v.codeSuffix, v.type, escapeCsv(((v.benefit as any).label || v.type) as string), escapeCsv(v.campaign), v.maxUses, v.usedCount, v.status, v.expiresAt, v.createdAt].join(",")));
  return new Response("﻿" + rows.join("\n") + "\n", { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="voucher-voteku.csv"' } });
}
