// جامع الأخبار: بيقرا RSS وقنوات تلغرام العامة، بيلقط أخبار قطع/فتح الطرقات،
// وبيحطها عالخريطة كـ "من الأخبار – غير مؤكد". ما بينسخ نص الخبر، بس المكان والحالة.
// بيشتغل من GitHub Actions كل 10 دقايق. بحاجة لـ SUPABASE_URL و SUPABASE_SERVICE_KEY.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { WM_PLACES } = require("../places.js");
const sources = JSON.parse(readFileSync(new URL("./sources.json", import.meta.url)));

const URL_ = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_KEY;
const DRY = process.argv.includes("--dry");
const MAX_AGE_H = 3;

const CLOSED = ["قطع", "مقطوع", "مقطوعة", "يقطعون", "قطعوا", "إطارات", "اطارات", "الدواليب", "إقفال", "اقفال", "مقفل", "مقفلة", "تحويل السير",
  "cut off", "blocked", "block", "closed", "closure", "burning tires", "burned tires", "protesters",
  "coupée", "coupé", "coupées", "bloquée", "bloqué", "bloquées", "fermée", "fermé", "pneus"];
const OPEN = ["إعادة فتح", "اعادة فتح", "أعيد فتح", "اعيد فتح", "فتح الطريق", "فتحت الطريق", "فُتح", "سالكة", "سالك", "فتح السير", "عادت حركة السير",
  "reopened", "re-opened", "are open", "is open", "now open", "open in both directions", "passable",
  "rouverte", "rouvert", "rouvertes", "réouverture", "dégagée"];
const ROADISH = ["طريق", "أوتوستراد", "اوتوستراد", "السير", "جسر", "مستديرة", "دوار", "تقاطع", "مفرق", "ساحة", "الطرقات", "إطارات", "اطارات", "الدواليب",
  "road", "highway", "junction", "roundabout", "square", "bridge", "traffic", "tires",
  "route", "autoroute", "rond-point", "carrefour", "circulation", "pont"];

const norm = s => s.toLowerCase().replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");
const has = (t, words) => words.some(w => t.includes(norm(w)));
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const B = `[\\s،,.؛:\\-()«»"'/–—⬥•]`;
const PLACE_RES = WM_PLACES.flatMap(p => [p[0], ...p[4]].map(name => {
  const n = norm(name);
  return { p, len: n.length, re: new RegExp(`(^|${B})(و|ب|ل|وب)?(ال|al-|el-)?${escRe(n)}($|${B})`) }; // "وبرج المر"، "بالحمرا"
})).sort((a, b) => b.len - a.len);

// حالة جملة: open / closed / null
export function classify(text) {
  const t = norm(text);
  if (!has(t, ROADISH)) return null;
  if (has(t, OPEN)) return "open";
  if (has(t, CLOSED)) return "closed";
  return null;
}

// كل الأماكن المذكورة بالنص (الأطول أولاً، بلا تكرار)
export function findPlaces(text) {
  let t = norm(text).replace(/(بالصور|بالفيديو|صور|فيديو)\s*[-:–]/g, " "); const found = [];
  for (const { p, re } of PLACE_RES) {
    if (re.test(t) && !found.includes(p)) { found.push(p); t = t.replace(re, " "); }
  }
  return found;
}
export const findPlace = text => findPlaces(text)[0] || null;

const BIG = ["بيروت", "طرابلس", "صيدا", "صور", "زحلة", "بعلبك", "جونيه", "جبيل", "النبطية", "عاليه"];

// الخبر غالباً فيه لائحة مناطق. منقسمه أسطر، وكل سطر بياخد حالته أو حالة العنوان يلي قبله.
export function extract(text) {
  const out = new Map();
  let current = classify(text);
  for (const line of text.split(/\n|⬥|•|;|؛/)) {
    const own = classify(line);
    const lineKind = own || (/(open|سالك|فتح)/i.test(norm(line)) && !/(closed|cut|قطع|مقطوع)/i.test(norm(line)) ? "open" : null);
    if (lineKind) current = lineKind;
    if (!current) continue;
    if (/^[^\n]{0,30}:\s*$/.test(line.trim())) continue; // عنوان منطقة متل "Tripoli:"
    let places = findPlaces(line);
    if (places.length > 1 && places.some(p => !BIG.includes(p[0]))) places = places.filter(p => !BIG.includes(p[0])); // الأدق أحسن من اسم المدينة
    for (const p of places) out.set(p[0], { place: p, kind: current });
  }
  return [...out.values()];
}

const stripTags = s => s.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/<br\s*\/?>|<\/p>|<\/li>/gi, "\n").replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
  .replace(/[ \t]+/g, " ").replace(/\n\s*/g, "\n").trim();

async function get(url) {
  const res = await fetch(url, { headers: { "User-Agent": "WeenMaktoua/1.0 (road-closures map)" }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
}

async function readRss(url) {
  const xml = await get(url);
  const isAtom = !/<item[\s>]/.test(xml) && /<entry[\s>]/.test(xml);
  const items = xml.split(isAtom ? /<entry[\s>]/ : /<item[\s>]/).slice(1);
  return items.map(it => {
    if (isAtom) {
      const pick = tag => { const m = it.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`)); return m ? stripTags(m[1]) : ""; };
      const href = (it.match(/<link[^>]*href="([^"]+)"/) || [])[1];
      return { id: pick("id") || href || pick("title"), text: pick("title") + "\n" + (pick("summary") || pick("content")),
               date: new Date(pick("published") || pick("updated") || Date.now()), from: url };
    }
    const pick = tag => { const m = it.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`)); return m ? stripTags(m[1]) : ""; };
    const date = new Date(pick("pubDate") || pick("dc:date") || Date.now());
    return { id: pick("link") || pick("guid") || pick("title"), text: pick("title") + " " + pick("description"), date, from: url };
  });
}

async function readTelegram(channel) {
  const html = await get(`https://t.me/s/${channel}`);
  const out = [];
  const blocks = html.split('class="tgme_widget_message_wrap').slice(1);
  for (const b of blocks) {
    const post = (b.match(/data-post="([^"]+)"/) || [])[1];
    const text = (b.match(/class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/) || [])[1];
    const time = (b.match(/datetime="([^"]+)"/) || [])[1];
    if (post && text) out.push({ id: "tg:" + post, text: stripTags(text), date: new Date(time || Date.now()), from: "t.me/" + channel });
  }
  return out;
}

async function sb(path, opts = {}) {
  const res = await fetch(URL_.replace(/\/$/, "") + "/rest/v1/" + path, {
    ...opts,
    headers: { apikey: KEY, ...(KEY.startsWith("eyJ") ? { Authorization: "Bearer " + KEY } : {}), "Content-Type": "application/json", ...(opts.headers || {}) }
  });
  const txt = await res.text();
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${txt}`);
  return txt ? JSON.parse(txt) : null;
}

async function main() {
  if (!DRY && (!URL_ || !KEY)) { console.log("ما في SUPABASE_URL/SUPABASE_SERVICE_KEY، ما في شي نعمله."); return; }
  const items = [];
  for (const u of sources.rss || []) { try { items.push(...await readRss(u)); } catch (e) { console.warn("RSS:", e.message); } }
  for (const c of sources.telegram || []) { try { items.push(...await readTelegram(c)); } catch (e) { console.warn("TG:", e.message); } }

  const cutoff = Date.now() - MAX_AGE_H * 3600e3;
  let added = 0, opened = 0;
  for (const it of items) {
    if (!(it.date.getTime() > cutoff)) continue;
    for (const { place, kind } of extract(it.text)) {
    const ref = createHash("sha1").update(it.id + "|" + place[0]).digest("hex").slice(0, 16) + " " + it.from;
    console.log(kind, place[0], "←", it.from);
    if (DRY) continue;

    if (kind === "closed") {
      const rows = await sb("reports?on_conflict=source_ref", {
        method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
        body: JSON.stringify({ lat: place[1], lng: place[2], place: place[0], source: "news", source_ref: ref })
      });
      if (rows && rows.length) added++;
    } else {
      // "انفتح": منلاقي آخر قطع قريب ومنسجل صوت "مفتوح"
      // بس النقطة يلي إلها نفس اسم المكان، لحتى ما نفتح قطع تاني قريب بالغلط
      const near = await sb(`live_reports?select=id&place=eq.${encodeURIComponent(place[0])}&order=last_activity.desc&limit=1`);
      if (near && near.length) {
        await sb("votes?on_conflict=report_id,device_id", {
          method: "POST", headers: { Prefer: "resolution=merge-duplicates" },
          body: JSON.stringify({ report_id: near[0].id, device_id: "news-bot-0001", value: "open", created_at: new Date().toISOString() })
        });
        opened++;
      }
    }
    }
  }
  console.log(`خلصنا: ${items.length} خبر، ${added} قطع جديد، ${opened} انفتح.`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(e => { console.error(e); process.exit(1); });
