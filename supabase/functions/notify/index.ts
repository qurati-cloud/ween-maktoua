// مرسل إشعارات "وين مقطوعة؟": كل دقيقة بيدوّر على قطع جديد وبيبعت إشعار للمشتركين بمنطقته.
// مفاتيح VAPID بتنعمل لحالها أول مرة وبتنحفظ بـ app_secrets (ما حدا بيلمسها بإيدو).
import webpush from "npm:web-push@3.6.7";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const APP = "https://qurati-cloud.github.io/ween-maktoua/";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type" };

async function sb(path: string, opts: RequestInit = {}) {
  const res = await fetch(URL_ + "/rest/v1/" + path, {
    ...opts,
    headers: { apikey: KEY, ...(KEY.startsWith("eyJ") ? { Authorization: "Bearer " + KEY } : {}), "Content-Type": "application/json", ...(opts.headers || {}) },
  });
  const t = await res.text();
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${t}`);
  return t ? JSON.parse(t) : null;
}

async function vapid() {
  const rows = await sb("app_secrets?select=name,value&name=in.(vapid_public,vapid_private)");
  const m = Object.fromEntries((rows || []).map((r: any) => [r.name, r.value]));
  if (m.vapid_public && m.vapid_private) return { publicKey: m.vapid_public, privateKey: m.vapid_private };
  const k = webpush.generateVAPIDKeys();
  await sb("app_secrets?on_conflict=name", {
    method: "POST", headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify([{ name: "vapid_public", value: k.publicKey }, { name: "vapid_private", value: k.privateKey }]),
  });
  return k;
}

// المحافظة من أقرب منطقة معروفة (نفس لائحة التطبيق، مختصرة لمراكز المحافظات)
const GOV: [string, number, number][] = [
  ["بيروت", 33.8938, 35.5018], ["جبل لبنان", 33.83, 35.58], ["جبل لبنان", 33.98, 35.63], ["جبل لبنان", 33.75, 35.48],
  ["الشمال", 34.43, 35.85], ["الشمال", 34.26, 35.66], ["عكار", 34.54, 36.08], ["البقاع", 33.84, 35.90], ["البقاع", 33.67, 35.85],
  ["بعلبك الهرمل", 34.01, 36.21], ["بعلبك الهرمل", 34.39, 36.38], ["الجنوب", 33.56, 35.37], ["الجنوب", 33.27, 35.20], ["النبطية", 33.38, 35.48], ["النبطية", 33.12, 35.43],
];
function govOf(lat: number, lng: number) {
  let best = GOV[0], bd = Infinity;
  for (const g of GOV) { const d = (g[1] - lat) ** 2 + (g[2] - lng) ** 2; if (d < bd) { bd = d; best = g; } }
  return best[0];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const keys = await vapid();
    const url = new URL(req.url);
    if (req.method === "GET" || url.searchParams.has("key")) {
      return new Response(JSON.stringify({ publicKey: keys.publicKey }), { headers: { ...cors, "content-type": "application/json" } });
    }
    webpush.setVapidDetails("mailto:noreply@wamdah.ca", keys.publicKey, keys.privateKey);

    // قطع جديد بآخر 15 دقيقة، لسّا مقطوع، وما انبعتلو إشعار
    const since = new Date(Date.now() - 15 * 60e3).toISOString();
    const fresh = await sb(`live_reports?select=id,lat,lng,place,last_value,created_at&created_at=gt.${since}&last_value=eq.closed`);
    if (!fresh?.length) return new Response(JSON.stringify({ ok: true, sent: 0 }), { headers: cors });
    const done = await sb(`push_sent?select=report_id&report_id=in.(${fresh.map((r: any) => r.id).join(",")})`);
    const doneSet = new Set((done || []).map((d: any) => d.report_id));
    const todo = fresh.filter((r: any) => !doneSet.has(r.id));
    if (!todo.length) return new Response(JSON.stringify({ ok: true, sent: 0 }), { headers: cors });

    const subs = await sb("push_subs?select=endpoint,p256dh,auth,regions");
    let sent = 0;
    for (const r of todo) {
      await sb("push_sent", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify({ report_id: r.id }) });
      const gov = govOf(r.lat, r.lng);
      const payload = JSON.stringify({
        title: "🔴 " + (r.place || "طريق") + " مقطوعة",
        body: gov + " · افتح الخريطة لتشوف التفاصيل",
        url: APP, tag: "r-" + r.id,
      });
      for (const s of subs || []) {
        if (!s.regions.includes("all") && !s.regions.includes(gov)) continue;
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600 });
          sent++;
        } catch (e: any) {
          if (e?.statusCode === 404 || e?.statusCode === 410) {
            await sb(`push_subs?endpoint=eq.${encodeURIComponent(s.endpoint)}`, { method: "DELETE" });
          }
        }
      }
    }
    return new Response(JSON.stringify({ ok: true, reports: todo.length, sent }), { headers: cors });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: String(e) }), { status: 500, headers: cors });
  }
});
