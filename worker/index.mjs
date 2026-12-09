// جامع أخبار "وين مقطوعة؟" على Cloudflare Workers: بيشتغل لحالو كل دقيقة، ببلاش.
// كل دقيقة بيقرا تلت المصادر، يعني كل مصدر بينفحص كل 3 دقايق (لنضل بحدود النسخة المجانية).
import placesModule from "../places.js";
import sources from "../collector/sources.json";
import { setPlaces, collect } from "../collector/core.mjs";

setPlaces(placesModule.WM_PLACES);
const PARTS = 3;

function run(env, part) {
  return collect({ sources, supabaseUrl: env.SUPABASE_URL, serviceKey: env.SUPABASE_SERVICE_KEY, slice: [part, PARTS], log: m => console.log(m) });
}

export default {
  async scheduled(event, env, ctx) {
    const minute = Math.floor(event.scheduledTime / 60000);
    ctx.waitUntil(run(env, minute % PARTS));
  },
  async fetch() {
    return new Response("وين مقطوعة؟ – جامع الأخبار شغّال كل دقيقة ✅", { headers: { "content-type": "text/plain; charset=utf-8" } });
  }
};
