// تشغيل جامع الأخبار من Node (GitHub Actions احتياط، أو تجربة: node collector/collect.mjs --dry)
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { setPlaces, collect } from "./core.mjs";
export { classify, findPlaces, findPlace, extract } from "./core.mjs";

const require = createRequire(import.meta.url);
setPlaces(require("../places.js").WM_PLACES);
const sources = JSON.parse(readFileSync(new URL("./sources.json", import.meta.url)));

if (import.meta.url === `file://${process.argv[1]}`) {
  collect({ sources, supabaseUrl: process.env.SUPABASE_URL, serviceKey: process.env.SUPABASE_SERVICE_KEY, dry: process.argv.includes("--dry") })
    .catch(e => { console.error(e); process.exit(1); });
}
