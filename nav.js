// طريق بديل + توجيه خطوة بخطوة جوّا الخريطة.
// التوجيه: Valhalla (مجاني، على بيانات OpenStreetMap). منبعت له الطرقات المقطوعة ليتجنبها.
(function () {
  const A = window.WM_APP;
  if (!A) return;
  const { map, toast } = A;
  const $ = id => document.getElementById(id);
  const ROUTE_URL = "https://valhalla1.openstreetmap.de/route";
  const AR = n => String(n).replace(/\d/g, d => "٠١٢٣٤٥٦٧٨٩"[d]);

  try { map.attributionControl.addAttribution("Valhalla · FOSSGIS"); } catch (e) {}

  // ---------- واجهة ----------
  const css = document.createElement("style");
  css.textContent = `
  .route-btn{inset-inline-end:12px;bottom:calc(var(--ad-h) + var(--safe-b) + 140px)}
  #routeSheet{max-height:75vh}
  #routeSheet .sugg{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}
  #routeSheet .sugg button{border:1px solid #e5e7eb;background:#f9fafb;border-radius:999px;padding:6px 12px;font:inherit;font-size:13px}
  #routeSheet .res{background:#f3f4f6;border-radius:12px;padding:10px;margin:8px 0;font-size:14px;line-height:1.7}
  #routeSheet .warn{color:#b45309}
  #navBar{position:fixed;z-index:1000;inset-inline:8px;top:calc(8px + env(safe-area-inset-top));background:#111827;color:#fff;border-radius:16px;padding:10px 12px;box-shadow:0 4px 16px rgba(0,0,0,.35);display:flex;gap:12px;align-items:center}
  #navBar[hidden]{display:none}
  #navBar .arrow{font-size:30px;font-weight:800;line-height:1;width:46px;height:46px;border-radius:12px;background:#2563eb;display:flex;align-items:center;justify-content:center;flex:none}
  #navBar .txt{flex:1;min-width:0}
  #navBar .ins{font-weight:800;font-size:17px;line-height:1.3}
  #navBar .sub{font-size:12px;opacity:.8;margin-top:2px}
  #navBar button{border:none;border-radius:10px;padding:8px 10px;font:inherit;font-weight:700;background:#374151;color:#fff}
  #navBar .end{background:#dc2626}
  .route-line-casing{pointer-events:none}
  .me-nav{width:40px;height:40px;position:relative}
  .me-nav svg{width:40px;height:40px;transition:transform .4s linear;filter:drop-shadow(0 2px 4px rgba(0,0,0,.4))}
  #navInfo{position:fixed;z-index:1000;inset-inline:8px;bottom:calc(var(--ad-h) + var(--safe-b) + 8px);background:#fff;border-radius:18px;padding:10px 14px;box-shadow:0 4px 18px rgba(0,0,0,.28);display:flex;align-items:center;gap:12px}
  #navInfo[hidden]{display:none}
  #navInfo .big{font-size:22px;font-weight:800;color:#16a34a;line-height:1.1}
  #navInfo .small{font-size:13px;color:#6b7280;margin-top:2px}
  #navInfo .grow{flex:1}
  #navInfo button{border:none;border-radius:12px;padding:10px 12px;font:inherit;font-weight:700;background:#eff6ff;color:#2563eb}
  `;
  document.head.appendChild(css);

  const btn = document.createElement("button");
  btn.id = "routeBtn"; btn.className = "round route-btn"; btn.title = "طريق بديل"; btn.setAttribute("aria-label", "طريق بديل"); btn.textContent = "🧭";
  document.body.appendChild(btn);

  const sheet = document.createElement("div");
  sheet.id = "routeSheet"; sheet.className = "sheet"; sheet.hidden = true;
  sheet.innerHTML = `
    <button id="routeClose" class="x" aria-label="سكّر">✕</button>
    <h2>🧭 طريق بديل</h2>
    <p class="hint" id="routeHint">وين رايح؟ منحسبلك أقرب طريق بيتجنب الطرقات المقطوعة، من موقعك الحالي.</p>
    <label>الوجهة <input id="dstInput" list="placesList" placeholder="مثلاً: صيدا، جونيه، الحمرا" autocomplete="off"></label>
    <div class="sugg"><button id="pickOnMap">📌 اختارها عالخريطة</button></div>
    <button id="routeGo" class="btn red">دوّر عالطريق</button>
    <div id="routeRes" class="res" hidden></div>
    <button id="navStart" class="btn green" hidden>▶️ ابدأ التوجيه</button>`;
  document.body.appendChild(sheet);

  const bar = document.createElement("div");
  bar.id = "navBar"; bar.hidden = true;
  bar.innerHTML = `<div class="arrow" id="navArrow">↑</div><div class="txt"><div class="ins" id="navIns"></div><div class="sub" id="navSub"></div></div><button id="navVoice" aria-label="الصوت">🔊</button><button id="navEnd" class="end">إنهاء</button>`;
  document.body.appendChild(bar);
  const info = document.createElement("div");
  info.id = "navInfo"; info.hidden = true;
  info.innerHTML = `<div class="grow"><div class="big" id="infoTime"></div><div class="small" id="infoDist"></div></div><button id="navRecenter" hidden>📍 مركزها</button>`;
  document.body.appendChild(info);

  // ---------- أدوات جغرافية ----------
  const R = 6371000, rad = x => x * Math.PI / 180;
  function dist(a, b) {
    const dLat = rad(b[0] - a[0]), dLng = rad(b[1] - a[1]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function bearing(a, b) {
    const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0])), x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1]));
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }
  function decode(str) {
    let i = 0, lat = 0, lng = 0; const out = [];
    while (i < str.length) {
      for (const which of [0, 1]) {
        let b, shift = 0, res = 0;
        do { b = str.charCodeAt(i++) - 63; res |= (b & 31) << shift; shift += 5; } while (b >= 32);
        const d = (res & 1) ? ~(res >> 1) : (res >> 1);
        if (which === 0) lat += d; else lng += d;
      }
      out.push([lat / 1e6, lng / 1e6]);
    }
    return out;
  }
  // أقرب نقطة عالمسار: بترجع { idx, along, d }
  function project(route, p) {
    const k = Math.cos(rad(p[0])) * 111320, m = 110540;
    let best = { d: Infinity, idx: 0, along: 0 };
    for (let i = 0; i < route.pts.length - 1; i++) {
      const a = route.pts[i], b = route.pts[i + 1];
      const ax = (a[1] - p[1]) * k, ay = (a[0] - p[0]) * m, bx = (b[1] - p[1]) * k, by = (b[0] - p[0]) * m;
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
      let t = L2 ? -(ax * dx + ay * dy) / L2 : 0; t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(ax + t * dx, ay + t * dy);
      if (d < best.d) best = { d, idx: i, along: route.cum[i] + t * (route.cum[i + 1] - route.cum[i]) };
    }
    return best;
  }

  // ---------- نصوص عربية للتوجيه ----------
  const ORD = ["", "الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع"];
  const VERB = {
    1: "ابدأ السير", 2: "ابدأ السير", 3: "ابدأ السير", 7: "تابع مستقيمًا", 8: "تابع مستقيمًا", 9: "انعطف قليلًا يمينًا", 10: "انعطف يمينًا", 11: "انعطف بحدّةٍ يمينًا",
    12: "استدر إلى الخلف", 13: "استدر إلى الخلف", 14: "انعطف بحدّةٍ يسارًا", 15: "انعطف يسارًا", 16: "انعطف قليلًا يسارًا", 17: "اتبع المنحدر",
    18: "اتبع المنحدر يمينًا", 19: "اتبع المنحدر يسارًا", 20: "اسلك المخرج الأيمن", 21: "اسلك المخرج الأيسر", 22: "تابع مستقيمًا",
    23: "ابقَ على اليمين", 24: "ابقَ على اليسار", 25: "اندمج مع السير", 26: "ادخل الدوّار", 27: "اخرج من الدوّار"
  };
  const ARROW = { 9: "↗", 10: "→", 11: "↘", 12: "↶", 13: "↶", 14: "↙", 15: "←", 16: "↖", 18: "↗", 19: "↖", 20: "↗", 21: "↖", 23: "↗", 24: "↖", 26: "⟳", 27: "⟳", 4: "⚑", 5: "⚑", 6: "⚑" };
  function mText(m) {
    if (m.type === 4 || m.type === 5 || m.type === 6) return m.type === 5 ? "وصلتَ، والوجهة على يمينك" : m.type === 6 ? "وصلتَ، والوجهة على يسارك" : "وصلتَ إلى وجهتك";
    let t = VERB[m.type] || "كمّل";
    if (m.type === 26 && m.roundabout_exit_count) t += " ثم اسلك المخرج " + (ORD[m.roundabout_exit_count] || AR(m.roundabout_exit_count));
    const name = (m.street_names || [])[0];
    if (name && ![4, 5, 6, 26, 27].includes(m.type)) t += " إلى " + name;
    return t;
  }
  function fmtDist(m, digits) {
    const f = digits ? String : AR;
    if (m < 950) {
      const n = Math.max(10, Math.round(m / 10) * 10);
      return f(n) + (n <= 10 ? " أمتار" : n < 100 ? " مترًا" : " متر");
    }
    const k = Math.round(m / 100) / 10;
    if (k === 1) return digits ? "كيلومتر واحد" : "كيلومتر واحد";
    return f(k.toFixed(1)).replace(".", digits ? "." : "٫") + " كم";
  }
  function unit(n, one, two, few, many) {
    return n === 1 ? one : n === 2 ? two : n <= 10 ? AR(n) + " " + few : AR(n) + " " + many;
  }
  function fmtTime(s) {
    const m = Math.max(1, Math.round(s / 60));
    if (m < 60) return unit(m, "دقيقة واحدة", "دقيقتان", "دقائق", "دقيقة");
    const h = Math.floor(m / 60), mm = m % 60;
    return unit(h, "ساعة واحدة", "ساعتان", "ساعات", "ساعة") + (mm ? " و" + unit(mm, "دقيقة واحدة", "دقيقتان", "دقائق", "دقيقة") : "");
  }

  // ---------- حالة ----------
  let dest = null;            // [lat, lng, name]
  let route = null;           // المسار الحالي
  let routeLayers = [];
  let pickMode = false;
  let nav = null;             // حالة التوجيه
  let voiceOn = true;

  const show = (el, on) => { el.hidden = !on; };
  function openSheet(note) {
    show(sheet, true); map.closePopup();
    $("routeHint").textContent = note || "وين رايح؟ منحسبلك أقرب طريق بيتجنب الطرقات المقطوعة، من موقعك الحالي.";
  }
  btn.onclick = () => openSheet();
  $("routeClose").onclick = () => { show(sheet, false); pickMode = false; };
  document.addEventListener("click", e => {
    const a = e.target.closest("[data-alt]"); if (!a) return;
    e.preventDefault(); openSheet("رح نتجنب هالقطع وكل الطرقات المقطوعة. اختار وين رايح.");
  });

  // أسماء الوجهات من لائحة الأماكن
  function resolvePlace(q) {
    q = q.trim(); if (!q) return null;
    let hit = null;
    for (const p of WM_PLACES) {
      const names = [p[0], ...(p[4] || [])];
      if (names.some(n => n === q)) { hit = p; break; }
    }
    if (!hit) hit = WM_PLACES.find(p => [p[0], ...(p[4] || [])].some(n => n.includes(q) || q.includes(n)));
    return hit ? [hit[1], hit[2], hit[0]] : null;
  }

  $("pickOnMap").onclick = () => { pickMode = true; show(sheet, false); toast("كبوس عالخريطة عالمكان يلي رايحلو 📌", 4000); };
  map.on("click", e => {
    if (!pickMode) return;
    pickMode = false; dest = [e.latlng.lat, e.latlng.lng, "المكان المحدد"];
    $("dstInput").value = "📌 المكان المحدد"; openSheet(); findRoute();
  });
  $("routeGo").onclick = () => {
    const q = $("dstInput").value.replace("📌", "").trim();
    if (q && q !== "المكان المحدد") { const p = resolvePlace(q); if (!p) return toast("ما لقينا هالمكان. جرّب اسم منطقة تانية أو كبوس \"اختارها عالخريطة\""); dest = p; }
    if (!dest) return toast("اكتب الوجهة أول");
    findRoute();
  };

  // ---------- الموقع ----------
  function getPos() {
    return new Promise((res, rej) => {
      if (!navigator.geolocation) return rej(new Error("nogeo"));
      navigator.geolocation.getCurrentPosition(p => res([p.coords.latitude, p.coords.longitude]), rej, { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 });
    });
  }

  // ---------- حساب الطريق ----------
  function closedPolys(from, to) {
    const lo = [Math.min(from[0], to[0]) - 0.15, Math.min(from[1], to[1]) - 0.15], hi = [Math.max(from[0], to[0]) + 0.15, Math.max(from[1], to[1]) + 0.15];
    const dLat = 0.0016, dLng = 0.0019;
    const polys = [];
    for (const r of A.closed()) {
      if (r.lat < lo[0] || r.lat > hi[0] || r.lng < lo[1] || r.lng > hi[1]) continue;
      if (dist(from, [r.lat, r.lng]) < 250 || dist(to, [r.lat, r.lng]) < 250) continue; // ما منقفل البداية ولا النهاية
      polys.push([[r.lng - dLng, r.lat - dLat], [r.lng + dLng, r.lat - dLat], [r.lng + dLng, r.lat + dLat], [r.lng - dLng, r.lat + dLat], [r.lng - dLng, r.lat - dLat]]);
    }
    return polys.slice(0, 60);
  }
  async function request(from, to, avoid) {
    const body = { locations: [{ lat: from[0], lon: from[1] }, { lat: to[0], lon: to[1] }], costing: "auto", directions_options: { units: "kilometers" } };
    if (avoid.length) body.exclude_polygons = avoid;
    const ctl = new AbortController(); const to_ = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await fetch(ROUTE_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ctl.signal });
      const j = await r.json();
      if (!r.ok || !j.trip) return { error: j.error || "فشل" };
      const leg = j.trip.legs[0], pts = decode(leg.shape), cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
      return { pts, cum, man: leg.maneuvers, len: j.trip.summary.length * 1000, time: j.trip.summary.time, avoided: avoid.length };
    } catch (e) { return { error: e.name === "AbortError" ? "تأخر الرد" : "ما في اتصال" }; }
    finally { clearTimeout(to_); }
  }
  async function compute(from, to) {
    const avoid = closedPolys(from, to);
    let r = await request(from, to, avoid);
    if (r.error && avoid.length) { // ما في طريق بلا قطع: منعرض أقرب طريق مع تنبيه
      const r2 = await request(from, to, []);
      if (!r2.error) { r2.unavoidable = true; r = r2; }
    }
    return r;
  }
  function clearRoute() {
    routeLayers.forEach(l => map.removeLayer(l)); routeLayers = []; route = null; dest = null;
    show($("routeRes"), false); show($("navStart"), false); $("dstInput").value = "";
  }
  function draw() {
    routeLayers.forEach(l => map.removeLayer(l)); routeLayers = [];
    if (!route) return;
    routeLayers.push(L.polyline(route.pts, { color: "#fff", weight: 10, opacity: .95, className: "route-line-casing" }).addTo(map));
    routeLayers.push(L.polyline(route.pts, { color: "#2563eb", weight: 6, opacity: .95, className: "route-line-casing" }).addTo(map));
    routeLayers.push(L.marker(dest.slice(0, 2)).addTo(map));
  }
  async function findRoute() {
    const go = $("routeGo"); go.disabled = true; go.textContent = "عم نحسب…";
    try {
      let from;
      try { from = await getPos(); } catch (e) { toast("ما قدرنا نعرف موقعك. اسمح للتطبيق بالموقع وجرّب تاني"); return; }
      const r = await compute(from, dest);
      if (r.error) { toast("ما قدرنا نجيب الطريق: " + r.error); return; }
      route = r; route.from = from; draw();
      map.fitBounds(L.polyline(route.pts).getBounds(), { padding: [40, 40] });
      const res = $("routeRes"); show(res, true);
      res.innerHTML = `<b>${esc(dest[2])}</b><br>🛣️ ${fmtDist(route.len)} · ⏱️ ${fmtTime(route.time)}<br>` +
        (route.unavoidable ? `<span class="warn">⚠️ ما لقينا طريق بلا قطع. هيدا أقرب طريق، وممكن يمرّ بنقطة مقطوعة.</span>` :
          route.avoided ? `✅ حسبنا حساب ${route.avoided === 1 ? "نقطة مقطوعة" : route.avoided === 2 ? "نقطتين مقطوعتين" : AR(route.avoided) + (route.avoided <= 10 ? " نقاط مقطوعة" : " نقطة مقطوعة")} بالمنطقة، والطريق بعيد عنها` : "✅ ما في قطع معروف عالطريق");
      show($("navStart"), true);
    } finally { go.disabled = false; go.textContent = "دوّر عالطريق"; }
  }
  const esc = A.esc;

  // ---------- صوت ----------
  function say(text) {
    if (!voiceOn || !window.speechSynthesis) return;
    try {
      const u = new SpeechSynthesisUtterance(text); u.lang = "ar-SA"; u.rate = 1;
      const v = speechSynthesis.getVoices().find(x => /^ar/i.test(x.lang)); if (v) u.voice = v;
      speechSynthesis.speak(u);
    } catch (e) {}
  }
  $("navVoice").onclick = () => { voiceOn = !voiceOn; $("navVoice").textContent = voiceOn ? "🔊" : "🔇"; if (!voiceOn) try { speechSynthesis.cancel(); } catch (e) {} };

  // ---------- التوجيه ----------
  let me = null, wake = null;
  $("navStart").onclick = async () => {
    if (!route) return;
    show(sheet, false); show(bar, true); show(info, true); show(btn, false); $("reportBtn").hidden = true;
    nav = { follow: true, watch: null, off: 0, lastReroute: 0, lastCheck: Date.now(), said: {}, step: -1, rerouting: false };
    say("بدأ التوجيه"); // بيفتح الصوت على الموبايل
    try { wake = await navigator.wakeLock.request("screen"); } catch (e) {}
    nav.watch = navigator.geolocation.watchPosition(onFix, () => toast("فقدنا الموقع"), { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
    update(route.from);
  };
  function stop(msg) {
    if (nav && nav.watch != null) navigator.geolocation.clearWatch(nav.watch);
    nav = null; show(bar, false); show(info, false); show(btn, true); $("reportBtn").hidden = false;
    try { wake && wake.release(); } catch (e) {}
    try { speechSynthesis.cancel(); } catch (e) {}
    if (me) { map.removeLayer(me); me = null; }
    clearRoute();
    if (msg) toast(msg, 4000);
  }
  $("navEnd").onclick = () => stop();

  map.on("dragstart", () => { if (nav && !nav.moving) { nav.follow = false; $("navRecenter").hidden = false; } });
  $("navRecenter").onclick = () => { if (!nav) return; nav.follow = true; $("navRecenter").hidden = true; if (nav.last) { nav.moving = true; map.setView(nav.last, 17, { animate: true }); } };
  map.on("moveend", () => { if (nav) nav.moving = false; });
  function onFix(p) {
    if (!nav) return;
    const pos = [p.coords.latitude, p.coords.longitude];
    let hd = p.coords.heading;
    if ((hd == null || isNaN(hd)) && nav.last && dist(nav.last, pos) > 5) hd = bearing(nav.last, pos);
    if (hd != null && !isNaN(hd)) nav.heading = hd;
    if (!nav.last || dist(nav.last, pos) > 5) nav.last = pos;
    if (!me) me = L.marker(pos, { icon: L.divIcon({ className: "", html: '<div class="me-nav"><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" fill="rgba(37,99,235,.18)"/><path d="M20 5 L31 33 L20 27 L9 33 Z" fill="#2563eb" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/></svg></div>', iconSize: [40, 40], iconAnchor: [20, 20] }), interactive: false, zIndexOffset: 1000 }).addTo(map);
    else me.setLatLng(pos);
    const svg = me.getElement() && me.getElement().querySelector("svg");
    if (svg && nav.heading != null) svg.style.transform = "rotate(" + nav.heading + "deg)";
    if (nav.follow) { nav.moving = true; map.setView(pos, Math.max(map.getZoom(), 17), { animate: true }); }
    update(pos);
  }

  async function reroute(pos, why) {
    if (!nav || nav.rerouting) return;
    nav.rerouting = true; nav.lastReroute = Date.now();
    say(why); $("navIns").textContent = why;
    const r = await compute(pos, dest);
    if (!nav) return;
    nav.rerouting = false;
    if (r.error) { toast("ما قدرنا نعيد حساب الطريق"); return; }
    route = r; route.from = pos; draw(); nav.said = {}; nav.step = -1; nav.off = 0;
    update(pos);
  }

  function update(pos) {
    if (!nav || !route) return;
    const pr = project(route, pos);
    // أبعد من المسار؟
    if (pr.d > 70) { nav.off++; if (nav.off >= 2 && Date.now() - nav.lastReroute > 15000) return reroute(pos, "خرجتَ عن الطريق، نعيد حساب المسار"); }
    else nav.off = 0;
    // فحص دوري: انقطع طريق قدامنا؟
    if (Date.now() - nav.lastCheck > 45000) {
      nav.lastCheck = Date.now();
      const ahead = route.pts.slice(pr.idx);
      const hit = A.closed().some(r => dist(pos, [r.lat, r.lng]) > 250 && ahead.some((q, i) => i % 3 === 0 && dist(q, [r.lat, r.lng]) < 90));
      if (hit && Date.now() - nav.lastReroute > 30000) return reroute(pos, "يوجد طريق مقطوع أمامك، نبحث لك عن طريق آخر");
    }
    const total = route.cum[route.cum.length - 1], left = Math.max(0, total - pr.along);
    // المناورة الجاية
    let i = route.man.findIndex(m => route.cum[m.begin_shape_index] > pr.along + 8);
    if (i < 0) i = route.man.length - 1;
    const m = route.man[i], dNext = Math.max(0, route.cum[m.begin_shape_index] - pr.along);
    if (nav.step !== i) { nav.step = i; nav.said = {}; }
    $("navArrow").textContent = ARROW[m.type] || "↑";
    $("navIns").textContent = (i === route.man.length - 1 && m.type >= 4 && m.type <= 6) ? mText(m) : (dNext < 40 ? mText(m) : "بعد " + fmtDist(dNext) + ": " + mText(m));
    const secs = route.time * (left / (route.len || 1));
    const eta = new Date(Date.now() + secs * 1000);
    $("infoTime").textContent = fmtTime(secs);
    $("infoDist").textContent = `${fmtDist(left)} · الوصول ${AR(String(eta.getHours()).padStart(2, "0") + ":" + String(eta.getMinutes()).padStart(2, "0"))}`;
    $("navSub").textContent = "";
    // الجزء اللي قطعناه بيختفي، والباقي بيضل أزرق
    if (routeLayers[1] && routeLayers[0]) { const rest = [pos].concat(route.pts.slice(pr.idx + 1)); routeLayers[0].setLatLngs(rest); routeLayers[1].setLatLngs(rest); }
    if (dNext < 350 && !nav.said.far && dNext > 120) { nav.said.far = 1; say("بعد " + fmtDist(dNext, true).replace(/\./, " فاصلة ") + "، " + mText(m)); }
    if (dNext < 70 && !nav.said.near) { nav.said.near = 1; say(mText(m)); }
    if (left < 35) { say("وصلتَ إلى وجهتك"); stop("وصلتَ 🎉"); }
  }

  if (/[?&]alt=1/.test(location.search)) setTimeout(() => openSheet("رح نتجنب هالقطع وكل الطرقات المقطوعة. اختار وين رايح."), 2500);

  // إعادة حساب لما نغيّر الوجهة وما نكون بالتوجيه
  window.WM_NAV = { open: openSheet };
})();
