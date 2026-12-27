// مرسل إشعارات "وين مقطوعة؟": كل دقيقة بيدوّر على قطع جديد وبيبعت إشعار للمشتركين بمنطقته.
// مفاتيح VAPID بتنعمل لحالها أول مرة وبتنحفظ بـ app_secrets (ما حدا بيلمسها بإيدو).
import webpush from "npm:web-push@3.6.7";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const APP = "https://ween.wamdah.ca/";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type" };

const wmClean = (s: any) => { if (s == null) return s; let x = String(s);
  x = x.replace(/[^·\n،.؛]*(?:مستباح|العدلي)[^·\n،.؛]*/g, "");
  x = x.replace(/(?:ال)?[إأا]سرائيليين|(?:ال)?[إأا]سرائيليون/g, "الصهاينة").replace(/(?:ال)?[إأا]سرائيلية/g, "الصهيونية").replace(/(?:ال)?[إأا]سرائيلي/g, "الصهيوني").replace(/(?:ال)?[إأا]سرائيل/g, "الصهاينة");
  x = x.replace(/(\s*·\s*){2,}/g, " · ").replace(/^[\s·📍]*|\s*·\s*$/g, "").trim(); return x && String(s).trim().startsWith("📍") ? "📍 " + x : x; };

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

// ---------- النشر عالتلغرام والفيسبوك ----------
const TG_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") || "";
const TG_CHAT = Deno.env.get("TELEGRAM_CHANNEL") || "@ween_wamdah_ca";
const FB_TOKEN = Deno.env.get("FB_PAGE_TOKEN") || "";
const FB_PAGE = Deno.env.get("FB_PAGE_ID") || "";

const CAUSE_ICON: Record<string, string> = { snow: "❄️", protest: "🚧", accident: "💥", flood: "🌊", landslide: "⛰️", works: "🛠️", fire: "🔥" };
function postText(kind: "closed" | "open", place: string, gov: string, dir?: string | null, cause?: string | null, id?: string) {
  const head = (kind === "closed" ? `🔴 مقطوعة: ${place}` : `🟢 انفتحت: ${place}`) + (dir ? ` (${dir})` : "") + (cause && CAUSE_ICON[cause] ? " " + CAUSE_ICON[cause] : "");
  return `${head}\n📍 ${gov}\n\n🗺️ الخريطة المباشرة: ${APP}${id ? "?r=" + id : ""}`;
}
async function postSocial(text: string) {
  const out: string[] = [];
  if (TG_TOKEN) {
    const r = await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: TG_CHAT, text, disable_web_page_preview: false }),
    });
    out.push("tg:" + r.status);
  }
  if (FB_TOKEN && FB_PAGE) {
    const r = await fetch(`https://graph.facebook.com/v21.0/${FB_PAGE}/feed`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text, link: APP, access_token: FB_TOKEN }),
    });
    out.push("fb:" + r.status);
  }
  return out;
}
async function socialRound() {
  if (!TG_TOKEN && !(FB_TOKEN && FB_PAGE)) return { social: "off" };
  const since = new Date(Date.now() - 15 * 60e3).toISOString();
  const closed = await sb(`live_reports?select=id,lat,lng,place,direction,cause,source,closed_count,last_value,created_at&kind=eq.closure&created_at=gt.${since}&last_value=eq.closed`) || [];
  const opened = await sb(`live_reports?select=id,lat,lng,place,direction,cause,last_value,last_activity&kind=eq.closure&last_activity=gt.${since}&last_value=eq.open`) || [];
  const confirmed = (r: any) => r.source !== "user" || r.closed_count >= 2; // بلاغ واحد من الناس = غير مؤكد، ما منعلن عنه
  const items = [...closed.filter(confirmed).map((r: any) => ({ key: "c-" + r.id, kind: "closed" as const, r })), ...opened.map((r: any) => ({ key: "o-" + r.id, kind: "open" as const, r }))];
  if (!items.length) return { social: 0 };
  const done = await sb(`social_sent?select=key&key=in.(${items.map(i => `"${i.key}"`).join(",")})`) || [];
  const doneSet = new Set(done.map((d: any) => d.key));
  let posted = 0; const res: string[] = [];
  for (const it of items) {
    if (doneSet.has(it.key)) continue;
    await sb("social_sent", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify({ key: it.key }) });
    res.push(...await postSocial(postText(it.kind, it.r.place || "طريق", govOf(it.r.lat, it.r.lng), it.r.direction, it.r.cause, it.r.id)));
    posted++;
  }
  return { social: posted, res };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const keys = await vapid();
    const url = new URL(req.url);
    if (req.method === "GET" || url.searchParams.has("key")) {
      return new Response(JSON.stringify({ publicKey: keys.publicKey }), { headers: { ...cors, "content-type": "application/json" } });
    }
    // منشور ترحيب لمرة وحدة (للتجربة): POST {"welcome":true}
    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    if (body.welcome) {
      const seen = await sb(`social_sent?select=key&key=eq.welcome`);
      if (seen?.length) return new Response(JSON.stringify({ ok: true, welcome: "already" }), { headers: cors });
      await sb("social_sent", { method: "POST", body: JSON.stringify({ key: "welcome" }) });
      const res = await postSocial(`👋 أهلاً بكم بقناة «وين مقطوعة؟»\nهون بتنزل أخبار قطع وفتح الطرقات بلبنان أول بأول، اوتوماتيكياً.\n\n🗺️ الخريطة المباشرة: ${APP}\n🔔 فعّل إشعارات منطقتك من التطبيق`);
      return new Response(JSON.stringify({ ok: true, welcome: res }), { headers: cors });
    }
    webpush.setVapidDetails("mailto:noreply@wamdah.ca", keys.publicKey, keys.privateKey);
    let social: any = {};
    try { social = await socialRound(); } catch (e) { social = { error: String(e) }; }

    // قطع جديد بآخر 15 دقيقة، لسّا مقطوع، وما انبعتلو إشعار
    const since = new Date(Date.now() - 15 * 60e3).toISOString();
    const fresh = await sb(`live_reports?select=id,lat,lng,place,note,direction,cause,source,closed_count,last_value,created_at&kind=eq.closure&created_at=gt.${since}&last_value=eq.closed`);
    if (!fresh?.length) return new Response(JSON.stringify({ ok: true, sent: 0, ...social }), { headers: cors });
    const done = await sb(`push_sent?select=report_id&report_id=in.(${fresh.map((r: any) => r.id).join(",")})`);
    const doneSet = new Set((done || []).map((d: any) => d.report_id));
    const todo = fresh.filter((r: any) => !doneSet.has(r.id) && (r.source !== "user" || r.closed_count >= 2));
    if (!todo.length) return new Response(JSON.stringify({ ok: true, sent: 0, ...social }), { headers: cors });

    const subs = await sb("push_subs?select=endpoint,p256dh,auth,regions");
    let sent = 0;
    for (const r of todo) {
      await sb("push_sent", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify({ report_id: r.id }) });
      const gov = govOf(r.lat, r.lng);
      const causeTxt: Record<string, string> = { snow: "بسبب الثلوج", protest: "بسبب احتجاج", accident: "بسبب حادث", flood: "بسبب السيول", landslide: "بسبب انهيار", works: "بسبب أشغال", fire: "بسبب حريق" };
      // العنوان قصير، والتفاصيل بالنص: بتظهر لما المستخدم يفتح الإشعار (كبسة طويلة أو سهم التوسيع)
      const lines = [
        gov + (r.direction ? " · " + wmClean(r.direction) : ""),
        r.cause && causeTxt[r.cause] ? (CAUSE_ICON[r.cause] || "") + " " + causeTxt[r.cause] : "",
        r.note && String(r.note).startsWith("📍") ? wmClean(r.note) : "",
        r.source === "user" ? "👥 مؤكد من بعض الناس: " + (r.closed_count === 1 ? "بلاغ واحد" : r.closed_count === 2 ? "بلاغان" : String(r.closed_count).replace(/\d/g, (d: string) => "٠١٢٣٤٥٦٧٨٩"[+d]) + (r.closed_count <= 10 ? " بلاغات" : " بلاغًا")) : "📰 من بعض وسائل الأخبار",
        "🧭 اكبس لتشوف الخريطة أو تطلع طريق بديل",
      ].filter(Boolean);
      const payload = JSON.stringify({
        title: "🔴 مقطوعة: " + (r.place || "طريق") + (r.cause && CAUSE_ICON[r.cause] ? " " + CAUSE_ICON[r.cause] : ""),
        body: lines.join("\n"),
        url: APP + "?r=" + r.id, tag: "r-" + r.id, ts: new Date(r.created_at).getTime(),
        actions: [{ action: "open", title: "🗺️ الخريطة" }, { action: "alt", title: "🧭 طريق بديل" }],
      });
      for (const s of subs || []) {
        const near = s.regions.some((x: string) => {
          if (!x.startsWith("pt:")) return false;
          const [la, ln] = x.slice(3).split(":")[0].split(",").map(Number);
          return Math.hypot((la - r.lat) * 111, (ln - r.lng) * 92) < 3;
        });
        if (!near && !s.regions.includes("all") && !s.regions.includes(gov)) continue;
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
    return new Response(JSON.stringify({ ok: true, reports: todo.length, sent, ...social }), { headers: cors });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: String(e) }), { status: 500, headers: cors });
  }
});
