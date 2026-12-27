// ملف مولّد تلقائياً من collector/ — ما تعدّل هون، عدّل بـ collector/ وشغّل build-edge.mjs
// جامع أخبار "وين مقطوعة؟" كـ Supabase Edge Function، بيشغّلو pg_cron كل دقيقة.
// قلب جامع الأخبار: بيشتغل على Cloudflare Workers (كل دقيقة) وعلى Node (GitHub Actions كاحتياط).
// ما بينسخ نص الخبر ولا بيحط روابط: بس المكان والحالة. المصدر بينحفظ للأدمن بس.
const MAX_AGE_H = 3;
const wmClean = s => { if (s == null) return s; let x = String(s);
  x = x.replace(/[^·\n،.؛]*(?:مستباح|العدلي)[^·\n،.؛]*/g, "");
  x = x.replace(/(?:ال)?[إأا]سرائيليين|(?:ال)?[إأا]سرائيليون/g, "الصهاينة").replace(/(?:ال)?[إأا]سرائيلية/g, "الصهيونية").replace(/(?:ال)?[إأا]سرائيلي/g, "الصهيوني").replace(/(?:ال)?[إأا]سرائيل/g, "الصهاينة");
  x = x.replace(/(\s*·\s*){2,}/g, " · ").replace(/^[\s·📍]*|\s*·\s*$/g, "").trim(); return x && String(s).trim().startsWith("📍") ? "📍 " + x : x; };


const CLOSED = ["قطع", "مقطوع", "مقطوعة", "يقطعون", "قطعوا", "إطارات", "اطارات", "الدواليب", "إقفال", "اقفال", "مقفل", "مقفلة", "تحويل السير",
  "cut off", "blocked", "block", "closed", "closure", "burning tires", "burned tires", "protesters",
  "coupée", "coupé", "coupées", "bloquée", "bloqué", "bloquées", "fermée", "fermé", "pneus"];
const OPEN = ["إعادة فتح", "اعادة فتح", "يعيد فتح", "أعاد فتح", "اعاد فتح", "يعيدون فتح", "أعادوا فتح", "أعيد فتح", "اعيد فتح", "فتح الطريق", "فتحت الطريق", "فُتح", "سالكة", "سالك", "فتح السير", "عادت حركة السير",
  "reopened", "re-opened", "are open", "is open", "now open", "open in both directions", "passable",
  "rouverte", "rouvert", "rouvertes", "réouverture", "dégagée"];
const ROADISH = ["طريق", "طرق", "أوتوستراد", "اوتوستراد", "السير", "جسر", "مستديرة", "دوار", "تقاطع", "مفرق", "ساحة", "الطرقات", "إطارات", "اطارات", "الدواليب",
  "road", "highway", "junction", "roundabout", "square", "bridge", "traffic", "tires",
  "route", "autoroute", "rond-point", "carrefour", "circulation", "pont"];

const norm = s => s.toLowerCase().replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");
const has = (t, words) => words.some(w => t.includes(norm(w)));
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const B = `[\\s،,.؛:\\-()«»"'/–—⬥•]`;
let PLACE_RES = [];
// زحمة سير: كلمات الزحمة، وبدون كلمات "انفكت/خفّت"
const JAM = ["زحمة", "ازدحام", "اكتظاظ", "سير بطيء", "السير بطيء", "حركة سير كثيفة", "حركة المرور كثيفة", "كثافة سير", "كثافة في السير", "traffic jam", "heavy traffic", "congestion", "embouteillage"];
const JAM_OVER = ["خفت", "خفّت", "انفكت", "زالت", "سالك", "انسيابي", "طبيعي", "فكت", "cleared", "flowing", "fluide"];
export function isJam(text) { const t = norm(text); return has(t, JAM) && !has(t, JAM_OVER); }

export function setPlaces(WM_PLACES) {
  PLACE_RES = WM_PLACES.flatMap(p => [p[0], ...p[4]].map(name => {
  const n = norm(name);
  return { p, len: n.length, re: new RegExp(`(^|${B})(و|ب|ل|وب)?(ال|al-|el-)?${escRe(n)}($|${B})`) }; // "وبرج المر"، "بالحمرا"
})).sort((a, b) => b.len - a.len);
}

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

// الاتجاه: "بالاتجاهين" أو "باتجاه بيروت"
export function findDirection(text) {
  if (/بالاتجاهين|في الاتجاهين|الاتجاهين|both directions|dans les deux sens/i.test(text)) return "بالاتجاهين";
  // كلمات عامة ما بتدل على وجهة (باتجاه السير، باتجاه الطريق…)
  const BAD = /^(السير|الطريق|الشارع|المسار|مسافة|لمسافة|الحركة|الاتجاه|واحد|المقابل|الآخر)$/;
  const m = text.match(/(?:ب|في )?[اإ]تجاه\s+([^\s،,.؛:()]+)(?:\s+([^\s،,.؛:()]+))?/);
  if (m && !BAD.test(m[1])) {
    const second = m[2] && !BAD.test(m[2]) && !/^(ل|في|على|من|بين)/.test(m[2]) ? " " + m[2] : "";
    return ("باتجاه " + m[1] + second).slice(0, 40);
  }
  const e = text.match(/(?:towards?|direction of|heading to)\s+([A-Z][\w-]+)/);
  if (e) return ("باتجاه " + e[1]).slice(0, 40);
  return null;
}

// ---- سبب القطع: ثلج، مظاهرة، حادث… (بس لما الكلمة واضحة، وإلا بنتركه فاضي ولا ننحزّر) ----
const CAUSES = [
  ["snow", /ثلج|ثلوج|ثلجي|جليد|صقيع|snow|neige/i],
  ["protest", /محتج|احتجاج|مظاهر|اعتصام|حراك|إطارات مشتعلة|اطارات مشتعلة|بالإطارات|بالاطارات|protest|burning tires|manifest/i],
  ["accident", /حادث|تصادم|اصطدام|انقلاب|accident|crash|collision/i],
  ["flood", /سيول|فيضان|تجمع (?:ل)?المياه|مياه الأمطار|مياه الامطار|غمر|flood|inond/i],
  ["landslide", /انهيار|انجراف|انزلاق|سقوط (?:صخور|أتربة|اتربة)|landslide|éboulement/i],
  ["works", /أشغال|اشغال|ورشة|صيانة|تزفيت|حفرة|هبوط|works|maintenance|travaux/i],
  ["fire", /حريق|حرائق|اشتعال|fire\b|incendie/i]
];
export function findCause(text) {
  const t = norm(text);
  for (const [k, re] of CAUSES) if (re.test(t)) return k;
  return null;
}

// ---- تفاصيل المكان: "بيروت: رياض الصلح، طلعة المقاصد، ساحة أبي شاكر" → التفاصيل بتنعرض مع النقطة ----
const HEADS = "ساحة|طلعة|مستديرة|دوار|جسر|نفق|تقاطع|مفرق|محلة|شارع|كورنيش|مدخل|مخرج|اوتوستراد|أوتوستراد|سنتر|محطة";
const PREPS = "عند|قرب|بالقرب من|مقابل|أمام|امام|محيط";
const STOP = /^(و|في|من|على|إلى|الى|باتجاه|بالاتجاهين|بسبب|نتيجة|بعد|اثر|إثر|حيث|حتى|لمسافة|الذي|التي|مقطوع\S*|مقطوعة|مغلق\S*|مسدود\S*|سالك\S*|مفتوح\S*|بالاتجاه|ال)$/;
const NOISE = /(سياسي|السياسي|القضاء|قضاء|مجلس|المجلس|اتهام|اتّهام|المدعي|المدّعي|العدلي|أي حل|اي حل|حكومة|الحكومة|وزير|رئيس|نائب|اليوم|امس|أمس|غدا|غداً|خلص|الساعة|ساعة|دقيقة|والد|واقع|خوف|الله|الحمد|مين|شو |ليش|كيف|صباح|مساء|عاجل|مباشر|لم |لن |ما |هل )/;
const JUNK = /^(تم|يتم|بسبب|نتيجة|حاليا|حالياً|اليوم|الآن|الان|عاجل|مباشر|اخبار|أخبار|شاهد|بالصور|بالفيديو)/;
const HEAD_RE = new RegExp(`(?:^|[\\s،,:(\\-–])و?((?:${HEADS})\\s+[^\\s،,.؛:()\\n]+(?:\\s+[^\\s،,.؛:()\\n]+)?)`, "g");
const PREP_RE = new RegExp(`(?:^|[\\s،,:(])(?:${PREPS})\\s+((?:ال)?[^\\s،,.؛:()\\n]+(?:\\s+(?:ال)?[^\\s،,.؛:()\\n]+)?)`, "g");
function trimStops(phrase) {
  const w = phrase.trim().split(/\s+/); const out = [];
  for (let i = 0; i < w.length; i++) { if (i > 0 && STOP.test(w[i])) break; out.push(w[i]); }
  return out.join(" ");
}
export function findDetails(line, skipNames = []) {
  line = line.replace(new RegExp(`\\sو(?=(?:${HEADS})\\s)`, "g"), " ، ");
  const res = [];
  const add = d => {
    d = trimStops(d).replace(/ساحة الشهداء/g, "ساحة البلد").replace(/^و(?=ال|ساحة|طلعة|جسر|شارع)/, "").trim();
    if (d.length < 4 || d.length > 32 || JUNK.test(d) || NOISE.test(d) || skipNames.includes(d)) return;
    if (/^(?:محطة|مخرج|مدخل)\s+(?:ل|أساس|اساس)/.test(d)) return;
    if (classify(d) || /^\d+$/.test(d)) return;
    if (!res.includes(d)) res.push(d);
  };
  // لائحة بعد نقطتين: "في بيروت: أ، ب، ج"
  const colon = line.match(/^([^:：]{0,80})[:：]\s*(.+)$/);
  if (colon && /قطع|مقطوع|اقفال|إقفال|مغلق|طرق|طريق|سالك|تحويل|ازدحام/.test(colon[1])) {
    const segs = colon[2].split(/[،,]|\s[-–]\s/).map(x => x.trim()).filter(Boolean);
    if (segs.length >= 2 && segs.length <= 8 && segs.every(x => x.split(/\s+/).length <= 4)) segs.forEach(add);
  }
  let m; HEAD_RE.lastIndex = 0; while ((m = HEAD_RE.exec(line))) add(m[1]);
  PREP_RE.lastIndex = 0; while ((m = PREP_RE.exec(line))) if (!new RegExp(`^(?:${HEADS})\\s`).test(m[1])) add(m[1]);
  return res.filter(d => !res.some(o => o !== d && o.startsWith(d))).slice(0, 6);
}

// الخبر غالباً فيه لائحة مناطق. منقسمه أسطر، وكل سطر بياخد حالته أو حالة العنوان يلي قبله.
export function extract(text) {
  const out = new Map();
  let current = classify(text);
  let curCause = findCause(text.split("\n")[0]); // العنوان: "الطرقات المقطوعة بسبب الثلوج"
  for (const line of text.split(/\n|⬥|•|;|؛/)) {
    const own = classify(line);
    if (own !== "closed" && !/^[^\n]{0,30}:\s*$/.test(line.trim()) && isJam(line)) {
      let jp = findPlaces(line); if (jp.length > 1 && jp.some(p => !BIG.includes(p[0]))) jp = jp.filter(p => !BIG.includes(p[0]));
      for (const p of jp) out.set("jam|" + p[0], { place: p, kind: "jam", direction: findDirection(line), detail: [], cause: null });
      continue;
    }
    if (own) current = own;
    const ownCause = findCause(line); if (ownCause) curCause = ownCause;
    if (!current) continue;
    if (/^[^\n]{0,30}:\s*$/.test(line.trim())) continue; // عنوان منطقة متل "Tripoli:"
    let places = findPlaces(line);
    if (places.length > 1 && places.some(p => !BIG.includes(p[0]))) places = places.filter(p => !BIG.includes(p[0])); // الأدق أحسن من اسم المدينة
    const dir = findDirection(line);
    const names = places.map(p => p[0]);
    const det = (current === "closed" && own === "closed") ? findDetails(line, names) : [];
    for (const p of places) {
      const prev = out.get(p[0]);
      const detail = [...new Set([...(prev?.detail || []), ...det.filter(d => !names.some(n => d.includes(n)))])].slice(0, 6);
      out.set(p[0], { place: p, kind: current, direction: dir, detail, cause: current === "closed" ? curCause : null });
    }
  }
  return [...out.values()];
}

const stripTags = s => s.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/<br\s*\/?>|<\/p>|<\/li>/gi, "\n").replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
  .replace(/[ \t]+/g, " ").replace(/\n\s*/g, "\n").trim();

async function get(url) {
  const res = await fetch(url, { headers: { "User-Agent": "WeenMaktoua/1.0 (road-closures map)" }, signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
}

export async function readRss(url) {
  // الأخبار الجديدة فوق، فأول 200 ألف حرف بيكفوا (أخف عالمعالج)
  const xml = (await get(url)).slice(0, 200000);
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

export async function readTelegram(channel) {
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


async function sha1(s) {
  const buf = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
}

function makeSb(url, key) {
  return async function sb(path, opts = {}) {
    const res = await fetch(url.replace(/\/$/, "") + "/rest/v1/" + path, {
      ...opts,
      headers: { apikey: key, ...(key.startsWith("eyJ") ? { Authorization: "Bearer " + key } : {}), "Content-Type": "application/json", ...(opts.headers || {}) }
    });
    const txt = await res.text();
    if (!res.ok) throw new Error(`Supabase ${res.status}: ${txt}`);
    return txt ? JSON.parse(txt) : null;
  };
}

async function save(sb, it, place, kind, direction = null, detail = [], cause = null) {
  const noteOf = list => { const l = list.map(wmClean).filter(Boolean); return l.length ? ("📍 " + l.join(" · ")).slice(0, 160) : null; };
  const when = it.date.toISOString();
  // في نقطة لنفس المكان؟ منزيد صوت "الأخبار" عليها بدل نقطة جديدة
  if (kind === "jam") {
    const since = new Date(Date.now() - 2 * 3600e3).toISOString();
    const jamNow = await sb(`live_reports?select=id&kind=eq.jam&place=eq.${encodeURIComponent(place[0])}&last_activity=gt.${since}&limit=1`);
    if (jamNow && jamNow.length) return null; // في زحمة مسجلة لنفس المكان
    const ref = (await sha1(it.id + "|" + place[0] + "|jam")) + " " + it.from;
    const seen = await sb(`reports?select=id&source_ref=eq.${encodeURIComponent(ref)}&limit=1`);
    if (seen && seen.length) return null;
    await sb("reports", {
      method: "POST", headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ lat: place[1], lng: place[2], place: place[0], source: "news", source_ref: ref, created_at: when, direction: wmClean(direction), kind: "jam" })
    });
    return "jam";
  }
  const existing = await sb(`live_reports?select=id,note,cause&kind=eq.closure&place=eq.${encodeURIComponent(place[0])}&order=last_activity.desc&limit=1`);
  if (kind === "closed") {
    if (existing && existing.length) {
      await sb("votes?on_conflict=report_id,device_id", {
        method: "POST", headers: { Prefer: "resolution=ignore-duplicates" },
        body: JSON.stringify({ report_id: existing[0].id, device_id: "news-bot-0001", value: "closed", created_at: when })
      });
      if (cause && !existing[0].cause) await sb(`reports?id=eq.${existing[0].id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ cause }) });
      if (detail.length) {
        const old = existing[0].note;
        if (!old || old.startsWith("📍 ")) {
          const have = old ? old.slice(2).split(" · ") : [];
          const merged = [...new Set([...have, ...detail])].slice(0, 6);
          if (merged.length > have.length) await sb(`reports?id=eq.${existing[0].id}`, { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ note: noteOf(merged) }) });
        }
      }
      return "confirmed";
    }
    const ref = (await sha1(it.id + "|" + place[0])) + " " + it.from;
    const seen = await sb(`reports?select=id&source_ref=eq.${encodeURIComponent(ref)}&limit=1`);
    if (seen && seen.length) return null; // نفس الخبر انحفظ قبل (والنقطة يمكن انشالت أو خلص وقتها)
    await sb("reports", {
      method: "POST", headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ lat: place[1], lng: place[2], place: place[0], source: "news", source_ref: ref, created_at: when, direction: wmClean(direction), note: noteOf(detail), cause })
    });
    return "added";
  }
  if (existing && existing.length) {
    // "انفتح" بس على نقطة إلها نفس اسم المكان. وقت الصوت = وقت الخبر،
    // فإذا الناس قالوا "مقطوع" بعد الخبر، كلمتهم بتغلب.
    await sb("votes?on_conflict=report_id,device_id", {
      method: "POST", headers: { Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify({ report_id: existing[0].id, device_id: "news-bot-0001", value: "open", created_at: when })
    });
    return "opened";
  }
  return null;
}

// تشغيلة وحدة: بتقرا كل المصادر وبتكتب عالخريطة
// slice: [رقم, عدد] لتقسيم المصادر على تشغيلات متتالية (Cloudflare: كل دقيقة جزء)
export async function collect({ sources, supabaseUrl, serviceKey, dry = false, log = console.log, maxAgeHours = MAX_AGE_H, slice = null }) {
  if (slice) {
    const all = [...(sources.rss || []).map(u => ["rss", u]), ...(sources.telegram || []).map(c => ["tg", c])];
    const mine = all.filter((_, i) => i % slice[1] === slice[0] % slice[1]);
    sources = { rss: mine.filter(x => x[0] === "rss").map(x => x[1]), telegram: mine.filter(x => x[0] === "tg").map(x => x[1]) };
  }
  if (!dry && (!supabaseUrl || !serviceKey)) { log("ما في SUPABASE_URL/SUPABASE_SERVICE_KEY"); return { skipped: true }; }
  const sb = dry ? null : makeSb(supabaseUrl, serviceKey);
  const jobs = [
    ...(sources.rss || []).map(u => readRss(u).catch(e => { log("RSS: " + e.message); return []; })),
    ...(sources.telegram || []).map(c => readTelegram(c).catch(e => { log("TG: " + e.message); return []; }))
  ];
  const items = (await Promise.all(jobs)).flat();
  const cutoff = Date.now() - maxAgeHours * 3600e3;
  let added = 0, confirmed = 0, opened = 0, jams = 0;

  for (const it of items) {
    const t = it.date.getTime();
    if (!(t > cutoff) || t > Date.now() + 600e3) continue;
    for (const { place, kind, direction, detail, cause } of extract(it.text)) {
      log(kind + " " + place[0] + (cause ? " {" + cause + "}" : "") + (detail?.length ? " [" + detail.join(" · ") + "]" : "") + " ← " + it.from);
      if (dry) continue;
      try {
        const r = await save(sb, it, place, kind, direction, detail, cause);
        if (r === "added") added++; else if (r === "confirmed") confirmed++; else if (r === "opened") opened++; else if (r === "jam") jams++;
      } catch (e) { log("خطأ بالحفظ (" + place[0] + "): " + e.message); }
    }
  }
  const summary = { items: items.length, added, confirmed, opened, jams };
  log(`خلصنا: ${items.length} خبر، ${added} قطع جديد، ${confirmed} تأكيد، ${opened} انفتح.`);
  return summary;
}


const WM_PLACES = [["بيروت",33.8938,35.5018,"بيروت",["وسط بيروت","الداون تاون","Beirut"]],["الحمرا",33.896,35.483,"بيروت",["Hamra"]],["الرينغ",33.893,35.505,"بيروت",["جسر الرينغ","جسر فؤاد شهاب","Ring","Ring bridge"]],["الصيفي",33.895,35.51,"بيروت",["Sayfi","Saifi"]],["البربير",33.882,35.507,"بيروت",["Barbir"]],["قصقص",33.871,35.502,"بيروت",["Qasqas"]],["طريق الجديدة",33.872,35.497,"بيروت",[]],["الكولا",33.879,35.493,"بيروت",["جسر الكولا","Cola"]],["المدينة الرياضية",33.865,35.496,"بيروت",["Sports City"]],["الكرنتينا",33.9,35.53,"بيروت",["Karantina"]],["المطار",33.8209,35.4884,"جبل لبنان",["طريق المطار","مطار بيروت","أوتوستراد زياد الرحباني","اوتوستراد زياد الرحباني","aéroport","airport road","Beirut airport"]],["الأوزاعي",33.833,35.488,"جبل لبنان",["الاوزاعي","Ouzai"]],["خلدة",33.786,35.487,"جبل لبنان",["أوتوستراد خلدة","اوتوستراد خلدة","Khaldeh","Khalde"]],["الناعمة",33.74,35.47,"جبل لبنان",["Naameh","Naamah"]],["السعديات",33.708,35.437,"جبل لبنان",["Saadiyat"]],["الدامور",33.73,35.456,"جبل لبنان",["Damour"]],["الجية",33.655,35.41,"جبل لبنان",["Jieh","Jiyeh"]],["الشويفات",33.809,35.511,"جبل لبنان",["Choueifat"]],["عرمون",33.79,35.51,"جبل لبنان",["Aramoun"]],["بشامون",33.775,35.53,"جبل لبنان",["Bchamoun"]],["كفرشيما",33.815,35.525,"جبل لبنان",["Kfarshima"]],["الحازمية",33.853,35.542,"جبل لبنان",["Hazmieh"]],["بعبدا",33.833,35.544,"جبل لبنان",["Baabda"]],["الكحالة",33.833,35.59,"جبل لبنان",["Kahaleh"]],["عاليه",33.805,35.6,"جبل لبنان",["Aley"]],["بحمدون",33.804,35.65,"جبل لبنان",["Bhamdoun"]],["صوفر",33.804,35.7,"جبل لبنان",["Sawfar","Sofar"]],["ضهر البيدر",33.812,35.74,"البقاع",["طريق ضهر البيدر","Dahr el-Baidar","Dahr al-Baydar"]],["الدورة",33.893,35.548,"جبل لبنان",["Dora","Dawra"]],["برج حمود",33.888,35.54,"جبل لبنان",["Bourj Hammoud"]],["الزلقا",33.901,35.57,"جبل لبنان",["Zalka"]],["جل الديب",33.91,35.583,"جبل لبنان",["Jal el-Dib","Jal al-Dib"]],["انطلياس",33.922,35.588,"جبل لبنان",["أنطلياس","Antelias"]],["الضبية",33.944,35.59,"جبل لبنان",["ضبية","Dbayeh"]],["نهر الكلب",33.956,35.598,"جبل لبنان",["Nahr el-Kalb","Naher el-Kaleb","Nahr al-Kalb"]],["ذوق مكايل",33.97,35.614,"جبل لبنان",["الذوق","Zouk Mikael","Zouk"]],["جونيه",33.98,35.617,"جبل لبنان",["جونية","Jounieh"]],["طبرجا",34.03,35.63,"جبل لبنان",["Tabarja"]],["نهر ابراهيم",34.07,35.645,"جبل لبنان",["نهر إبراهيم","Nahr Ibrahim"]],["جبيل",34.123,35.651,"جبل لبنان",["Jbeil","Byblos"]],["البترون",34.255,35.658,"الشمال",["Batroun"]],["شكا",34.326,35.728,"الشمال",["Chekka","Chekaa"]],["الكورة",34.383,35.81,"الشمال",["أميون","اميون","Koura"]],["طرابلس",34.4367,35.8497,"الشمال",["Tripoli"]],["البداوي",34.45,35.87,"الشمال",["Beddawi","Badawi","Bedawi"]],["المنية",34.488,35.93,"الشمال",["Minieh","Minyeh"]],["العبدة",34.53,35.99,"عكار",["Abdeh"]],["حلبا",34.543,36.08,"عكار",["Halba"]],["صيدا",33.563,35.37,"الجنوب",["Sidon","Saida"]],["الأولي",33.59,35.39,"الجنوب",["جسر الأولي","الاولي","Awali"]],["الزهراني",33.49,35.35,"الجنوب",["Zahrani"]],["القاسمية",33.334,35.251,"الجنوب",["Qasmiyeh"]],["صور",33.27,35.203,"الجنوب",["Tyre"]],["النبطية",33.378,35.484,"النبطية",["Nabatieh"]],["مرجعيون",33.36,35.592,"النبطية",["Marjayoun"]],["بنت جبيل",33.12,35.433,"النبطية",["Bint Jbeil"]],["حاصبيا",33.398,35.685,"النبطية",["Hasbaya"]],["شتورة",33.819,35.856,"البقاع",["Chtaura","Chtoura"]],["زحلة",33.846,35.902,"البقاع",["Zahle"]],["تعلبايا",33.803,35.879,"البقاع",["Taalabaya","Taalbaya"]],["المصنع",33.672,35.95,"البقاع",["نقطة المصنع","Masnaa"]],["راشيا",33.5,35.844,"البقاع",["Rashaya","Rachaya"]],["ساحة النور",34.436,35.843,"الشمال",["ساحة عبد الحميد كرامي","al-Nour Square","Nour Square"]],["البالما",34.406,35.818,"الشمال",["جسر البالما","Palma"]],["المحمرة",34.51,35.966,"عكار",["Mhammara","Mohamara"]],["ببنين",34.515,35.98,"عكار",["Bebnin"]],["ساحة ساسين",33.887,35.523,"بيروت",["ساسين","Sassine"]],["الشفروليه",33.868,35.524,"جبل لبنان",["Chevrolet","Chverolet"]],["غزير",34.017,35.664,"جبل لبنان",["Ghazir"]],["الصفرا",34.029,35.647,"جبل لبنان",["Safra"]],["العقيبة",34.048,35.642,"جبل لبنان",["Okaibeh"]],["برجا",33.646,35.445,"جبل لبنان",["مفرق برجا","Barja"]],["سعدنايل",33.826,35.879,"البقاع",["Saadnayel","Sadnayel"]],["قب الياس",33.796,35.825,"البقاع",["Qab Elias","Qab el-Elias"]],["جديتا",33.803,35.832,"البقاع",["Jdita"]],["برالياس",33.774,35.904,"البقاع",["بر الياس","Bar Elias"]],["المرج",33.756,35.878,"البقاع",["Marj"]],["جب جنين",33.63,35.784,"البقاع",["Jeb Jenin","Jeb Jennine"]],["كسارة",33.833,35.888,"البقاع",["Ksara"]],["الغازية",33.517,35.37,"الجنوب",["Ghazieh","Ghaziyeh"]],["البوار",34.056,35.638,"جبل لبنان",["Bouar"]],["سليم سلام",33.884,35.495,"بيروت",["جسر سليم سلام","نفق سليم سلام","Salim Salam"]],["بشارة الخوري",33.885,35.51,"بيروت",["طريق بشارة الخوري","نزلة بشارة الخوري","Bechara el-Khoury","Bechara al-Khoury"]],["الطيونة",33.864,35.513,"بيروت",["مستديرة الطيونة","Tayouneh"]],["ساحة البلد",33.896,35.507,"بيروت",["ساحة الشهداء","Martyrs Square","place des Martyrs"]],["رياض الصلح",33.896,35.504,"بيروت",["ساحة رياض الصلح","Riad al-Solh","Riad el-Solh"]],["الروشة",33.89,35.472,"بيروت",["Raouche"]],["مار الياس",33.887,35.49,"بيروت",["مار إلياس","Mar Elias"]],["برج المر",33.895,35.495,"بيروت",["Murr Tower"]],["مصرف لبنان",33.893,35.488,"بيروت",["Banque du Liban"]],["زقاق البلاط",33.891,35.5,"بيروت",["Zuqaq al-Blat"]],["البسطة",33.884,35.503,"بيروت",["Basta"]],["المشرفية",33.856,35.508,"جبل لبنان",["Musharrafieh"]],["الأشرفية",33.888,35.52,"بيروت",["الاشرفية","Ashrafieh","Achrafieh"]],["ميرنا الشالوحي",33.879,35.548,"جبل لبنان",["تقاطع ميرنا الشالوحي","Mirna Chalouhi"]],["بعبدات",33.896,35.673,"جبل لبنان",["Baabdat"]],["تمنين التحتا",33.933,36.017,"بعلبك الهرمل",["تمنين","Temnin"]],["رياق",33.854,36.006,"البقاع",["Rayak","Riyaq"]],["دورس",33.99,36.19,"بعلبك الهرمل",["Douris"]],["غاليري سمعان",33.859,35.518,"جبل لبنان",["محلة غاليري سمعان","Galerie Semaan","Gallery Semaan"]],["سرعين التحتا",33.92,36.07,"بعلبك الهرمل",["سرعين","Saraain"]],["الصالومي",33.88,35.548,"جبل لبنان",["طريق الصالومي","Salloumi"]],["الدكوانة",33.883,35.544,"جبل لبنان",["Dekwaneh"]],["الفنار",33.887,35.565,"جبل لبنان",["كرملية الفنار","Fanar"]],["نهر الموت",33.903,35.56,"جبل لبنان",["Nahr al-Mawt","Nahr el-Mot"]],["السفارة الكويتية",33.864,35.493,"بيروت",["مستديرة السفارة الكويتية","Kuwaiti Embassy"]],["الجناح",33.865,35.486,"بيروت",["جناح","Jnah"]],["العباسية",33.293,35.256,"الجنوب",["مفرق العباسية","Abbasiyeh"]],["معركة",33.283,35.308,"الجنوب",["Maarakeh"]],["بزاليا",34.067,36.23,"بعلبك الهرمل",["Bizaliyeh"]],["مقنة",34.081,36.216,"بعلبك الهرمل",["طريق مقنة","Maqna"]],["صور الحوش",33.265,35.219,"الجنوب",["طريق صور الحوش","الحوش"]],["بعلبك",34.006,36.211,"بعلبك الهرمل",["Baalbek"]],["الهرمل",34.395,36.385,"بعلبك الهرمل",["Hermel"]],["عيون السيمان",33.983,35.817,"جبل لبنان",["Ayoun el Simane","Uyun al-Siman","Ayoun el Simen"]],["كفردبيان",33.9906,35.8369,"جبل لبنان",["Kfardebian"]],["فاريا",33.999,35.8105,"جبل لبنان",["Faraya"]],["اللقلوق",34.117,35.85,"جبل لبنان",["Laklouk","Laqlouq"]],["العاقورة",34.118,35.933,"جبل لبنان",["Aqoura","Akoura"]],["أفقا",34.069,35.9,"جبل لبنان",["Afqa"]],["الباروك",33.697,35.693,"جبل لبنان",["Barouk","Al Barouk"]],["الشوف",33.69,35.58,"جبل لبنان",["Chouf","Shouf"]],["الأرز",34.244,36.045,"الشمال",["أرز الرب","Cedars","The Cedars"]],["الضنية",34.38,36.05,"الشمال",["سير الضنية","Dinniyeh","Danniyeh","Sir el Donieh"]],["القبيات",34.56,36.33,"عكار",["Qobayat","Al Qobayat"]],["جزين",33.544,35.585,"الجنوب",["Jezzine"]],["شتورا",33.817,35.85,"البقاع",["Chtaura","Chtoura"]]];
const SOURCES = {"_note":"rss: روابط RSS أو Atom لمواقع أخبار (عربي، إنكليزي، فرنسي). telegram: أسماء قنوات تلغرام عامة (الاسم بعد t.me/). زيد أو شيل متل ما بدك. (نافذة العرب وThe961 بيرفضوا القراءة الآلية، فشلناهن.)","rss":["https://www.lebanon24.com/Rss/News/23/%D8%A3%D8%AE%D8%A8%D8%A7%D8%B1-%D8%B9%D8%A7%D8%AC%D9%84%D8%A9","https://www.lbcgroup.tv/Rss/latest-news/ar","https://www.aljadeed.tv/Rss/latest-news/ar","https://www.lebanon24.com/Rss/News/1/%D9%84%D8%A8%D9%86%D8%A7%D9%86","https://www.annahar.com/rss","https://www.almodon.com/rss","https://www.lbcgroup.tv/Rss/latest-news/en","http://www.naharnet.com/tags/lebanon/en/feed.atom","https://libnanews.com/feed"],"telegram":["LebUpdate","LebanonOSINT","MTVLebanonNews","LBCI_NEWS","Aljadeed_news","LebanonDebate"]};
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
