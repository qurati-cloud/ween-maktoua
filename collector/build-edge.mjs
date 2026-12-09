// بيبني ملف واحد لـ Supabase Edge Function من places.js + sources.json + core.mjs
// تشغيل: node collector/build-edge.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { WM_PLACES } = require("../places.js");
const sources = JSON.parse(readFileSync(new URL("./sources.json", import.meta.url)));
const core = readFileSync(new URL("./core.mjs", import.meta.url), "utf8");
const out = `// ملف مولّد تلقائياً من collector/ — ما تعدّل هون، عدّل بـ collector/ وشغّل build-edge.mjs
// جامع أخبار "وين مقطوعة؟" كـ Supabase Edge Function، بيشغّلو pg_cron كل دقيقة.
${core}

const WM_PLACES = ${JSON.stringify(WM_PLACES)};
const SOURCES = ${JSON.stringify(sources)};
setPlaces(WM_PLACES);

Deno.serve(async () => {
  const lines = [];
  try {
    const r = await collect({
      sources: SOURCES,
      supabaseUrl: Deno.env.get("SUPABASE_URL"),
      serviceKey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
      log: m => { lines.push(m); console.log(m); }
    });
    return new Response(JSON.stringify({ ok: true, ...r, log: lines.slice(-30) }), { headers: { "content-type": "application/json; charset=utf-8" } });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: String(e), log: lines.slice(-30) }), { status: 500, headers: { "content-type": "application/json; charset=utf-8" } });
  }
});
`;
writeFileSync(new URL("../supabase/functions/collect/index.ts", import.meta.url), out);
console.log("built", out.length, "chars");
