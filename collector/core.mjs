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
