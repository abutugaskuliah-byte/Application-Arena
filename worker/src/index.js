/**
 * Rimbun edge proxy — meneruskan /api ke back-end Axum,
 * termasuk upgrade WebSocket (/api/realtime?token=...).
 * Sisanya diteruskan ke Pages (aset PWA).
 */

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/api/")) {
      const target = new URL(url.pathname + url.search, env.API_ORIGIN);

      // Teruskan header penting + IP asli untuk rate limit.
      const headers = new Headers(request.headers);
      headers.set("x-forwarded-for", request.headers.get("cf-connecting-ip") || "");
      headers.set("host", target.host);

      const upstream = new Request(target, {
        method: request.method,
        headers,
        body: request.body,
        redirect: "manual",
      });

      // WebSocket upgrade?
      if (request.headers.get("upgrade")?.toLowerCase() === "websocket") {
        return fetch(upstream);
      }

      const resp = await fetch(upstream);
      const out = new Response(resp.body, resp);
      out.headers.set("access-control-allow-origin", "*");
      return out;
    }

    // Aset statis dari Pages (dynamic assets binding) bila tersedia.
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response("Rimbun edge — aset tidak terpasang", { status: 404 });
  },
};
