(function () {
  const C = window.WM_CONFIG;
  const api = window.WM_API;
  const $ = id => document.getElementById(id);
  const I = window.WM_I18N || { lang: "ar", t: s => s, placeName: s => s, dir: s => s, apply() {}, toggle() {} };
  const T = I.t, EN = I.lang === "en";
  const HOUR = 3600e3;

  // ---------- الخريطة ----------
  const map = L.map("map", { zoomControl: false, attributionControl: true }).setView([33.89, 35.6], 9);
  // خريطة OpenFreeMap (مجانية) بلا أي رموز: بس طرقات وأسماء مناطق.
  // إذا ما اشتغلت لأي سبب، منرجع لخريطة OpenStreetMap العادية.
  const ATTR = "OpenFreeMap · OpenMapTiles · OpenStreetMap"; // الرخصة بتفرض ذكر المصدر
  const osmFallback = () => L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "OpenStreetMap" }).addTo(map);
  if (window.maplibregl && L.maplibreGL) {
    // ليطلع العربي متصل ومن اليمين لليسار
    try { maplibregl.setRTLTextPlugin("https://cdn.jsdelivr.net/npm/@mapbox/mapbox-gl-rtl-text@0.3.0/dist/mapbox-gl-rtl-text.js", false); } catch (e) {}
    // منجيب الستايل ومنشيل منه كل طبقات الرموز قبل ما نرسمه
    fetch("https://tiles.openfreemap.org/styles/liberty")
      .then(r => r.json())
      .then(style => {
        style.layers = style.layers.filter(l => l["source-layer"] !== "poi" && !/poi|religion|worship|shop|amenity/i.test(l.id));
        // أسماء المناطق بالعربي (إذا موجودة)، وإلا الاسم المحلي
        for (const l of style.layers) {
          if (l.layout && l.layout["text-field"] && !/shield|ref/i.test(l.id)) {
            l.layout["text-field"] = ["coalesce", ["get", EN ? "name:en" : "name:ar"], ["get", "name"]];
          }
        }
        L.maplibreGL({ style, attribution: ATTR }).addTo(map);
      })
      .catch(osmFallback);
  } else {
    osmFallback();
  }
  map.attributionControl.setPrefix(false); // شيل علم/رابط Leaflet
  map.setMaxBounds([[32.6, 34.6], [35.0, 37.0]]);
  const layer = L.layerGroup().addTo(map);

  if (!api.online) { $("demoBanner").hidden = false; document.body.classList.add("has-banner"); }

  // ---------- أدوات ----------
  function toast(msg, ms = 2600) {
    const t = $("toast"); t.textContent = T(msg); t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), ms);
  }
  // أرقام عربية، مع قواعد العدد والمعدود
  const arNum = n => EN ? String(n) : String(n).replace(/\d/g, d => "٠١٢٣٤٥٦٧٨٩"[d]);
  function counted(n, one, two, few, many) {
    if (n === 1) return one;
    if (n === 2) return two;
    if (n >= 3 && n <= 10) return `${arNum(n)} ${few}`;
    return `${arNum(n)} ${many}`;
  }
  function ago(iso) {
    const m = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000));
    if (EN) {
      if (m < 1) return "now";
      if (m < 60) return m + " min ago";
      const hh = Math.round(m / 60); return hh + (hh === 1 ? " hour ago" : " hours ago");
    }
    if (m < 1) return "الآن";
    if (m < 60) return "منذ " + counted(m, "دقيقة", "دقيقتين", "دقائق", "دقيقة");
    const h = Math.round(m / 60);
    return "منذ " + counted(h, "ساعة", "ساعتين", "ساعات", "ساعة");
  }
  const cleanDir = d => (d && !/السير|لمسافة|الطريق$/.test(d)) ? d : "";
  const wmClean = s => { if (s == null) return s; let x = String(s);
    x = x.replace(/[^·\n،.؛]*(?:مستباح|العدلي)[^·\n،.؛]*/g, "");
    x = x.replace(/(?:ال)?[إأا]سرائيليين|(?:ال)?[إأا]سرائيليون/g, "الصهاينة").replace(/(?:ال)?[إأا]سرائيلية/g, "الصهيونية").replace(/(?:ال)?[إأا]سرائيلي/g, "الصهيوني").replace(/(?:ال)?[إأا]سرائيل/g, "الصهاينة");
    x = x.replace(/(\s*·\s*){2,}/g, " · ").replace(/^[\s·📍]*|\s*·\s*$/g, "").trim(); return x && String(s).trim().startsWith("📍") ? "📍 " + x : x; };
  const esc = s => wmClean(String(s || "")).replace(/ساحة الشهداء/g, "ساحة البلد").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  function nearestPlace(lat, lng, maxKm = 6) {
    let best = null, bd = Infinity;
    for (const p of WM_PLACES) {
      const d = Math.hypot((p[1] - lat) * 111, (p[2] - lng) * 92);
      if (d < bd) { bd = d; best = p; }
    }
    return bd <= maxKm ? best : null;
  }

  // حالة النقطة: closed / open أو null (مخفية)
  function statusOf(r) {
    const age = (Date.now() - new Date(r.last_activity)) / HOUR;
    if (r.kind === "jam") { // زحمة: بتختفي بعد ساعتين أو لما الناس يقولو "خفّت"
      if (age > (C.JAM_HOURS || 2) || r.last_value === "open") return null;
      return { s: "jam", faded: age > 1 };
    }
    if (r.last_value === "open") return age > C.OPEN_VISIBLE_HOURS ? null : { s: "open", faded: false };
    if (age > C.HIDE_AFTER_HOURS) return null;
    // بلاغ واحد من الناس = غير مؤكد (برتقالي)، ٢ وأكتر أو من الأخبار/الفريق = مقطوعة (أحمر)
    if (r.source === "user" && r.closed_count < 2) return { s: "unconfirmed", faded: age > C.FADE_AFTER_HOURS, fresh: false };
    return { s: "closed", faded: age > C.FADE_AFTER_HOURS, fresh: age < 0.5 };
  }
  const LABEL = { closed: T("🔴 مقطوعة"), open: T("🟢 مفتوحة"), unconfirmed: T("🟠 غير مؤكد"), jam: T("🟡 زحمة سير") };
  const ICON = { closed: "⛔", open: "✅", unconfirmed: "❓", jam: "🚗" };
  const isJam = r => r.kind === "jam";
  let showJams = true; try { showJams = localStorage.getItem("wm_jams") !== "0"; } catch (e) {}
  // سبب القطع: أيقونة صغيرة جنب النقطة (بس لما يكون معروف)
  const CAUSE = {
    snow: ["❄️", "بسبب الثلوج"], protest: ["🚧", "بسبب احتجاج"], accident: ["💥", "بسبب حادث"], flood: ["🌊", "بسبب السيول"],
    landslide: ["⛰️", "بسبب انهيار"], works: ["🛠️", "بسبب أشغال"], fire: ["🔥", "بسبب حريق"]
  };
  const causeIcon = r => (r.cause && CAUSE[r.cause]) ? CAUSE[r.cause][0] : "";
  const causeText = r => (r.cause && CAUSE[r.cause]) ? CAUSE[r.cause][0] + " " + T(CAUSE[r.cause][1]) : "";

  function myVotes() { try { return JSON.parse(localStorage.getItem("wm_votes") || "{}"); } catch (e) { return {}; } }
  function rememberVote(id, v) { const m = myVotes(); m[id] = v; try { localStorage.setItem("wm_votes", JSON.stringify(m)); } catch (e) {} }

  function popupHtml(r, st) {
    const mine = myVotes()[r.id];
    const src = T(r.source === "news" ? "📰 بعض وسائل الأخبار" : r.source === "admin" ? "✔️ من فريق التطبيق" : "👥 بعض الناس");
    const place = I.placeName(r.place || (nearestPlace(r.lat, r.lng) || [])[0]) || T("مكان على الخريطة");
    return `<div class="pop">
      <h3>${esc(place)}</h3>
      <div class="status ${st.s}">${LABEL[st.s]}</div>
      ${causeText(r) ? `<div class="cause-line">${causeText(r)}</div>` : ""}
      ${r.direction ? `<div class="dir">↔️ ${esc(I.dir(r.direction))}</div>` : ""}
      ${r.note ? `<div>${esc(r.note)}</div>` : ""}
      <div class="meta">${isJam(r) ? T("تأكيدات الزحمة") + ": " + arNum(r.closed_count) : T("بلاغات القطع") + ": " + arNum(r.closed_count) + " · " + T("بلاغات الفتح") + ": " + arNum(r.open_count)} · ${T("آخر تحديث")} ${ago(r.last_activity)}<br>${src}</div>
      <div class="row">
        <button class="btn red" data-vote="closed" data-id="${r.id}" ${mine === "closed" ? "disabled" : ""}>${isJam(r) ? T("🚗 لسا في زحمة") : LABEL.closed}</button>
        <button class="btn green" data-vote="open" data-id="${r.id}" ${mine === "open" ? "disabled" : ""}>${isJam(r) ? T("✅ خفّت") : LABEL.open}</button>
      </div>
      <button class="btn share" data-share="${r.id}">${T("📤 شارك عالواتساب")}</button>
      ${isJam(r) ? "" : `<a class="alt" href="#" data-alt="${r.id}">${T("🧭 دوّر على طريق بديل")}</a>`}
    </div>`;
  }

  // ---------- تحميل وعرض ----------
  let reports = [];
  let openPopupId = null;
  async function refresh() {
    try { reports = (await api.list()).map(r => ({ ...r, direction: cleanDir(r.direction) })); }
    catch (e) { console.warn(e); toast("ما قدرنا نجيب آخر التحديثات، منرجع نجرب"); return; }
    render();
    if (typeof checkMyRoute === "function") checkMyRoute();
  }
  let rendering = false;
  function render() {
    rendering = true;
    layer.clearLayers();
    const visible = [];
    for (const r of reports) {
      const st = statusOf(r);
      if (!st) continue;
      if (st.s === "jam" && !showJams) continue;
      visible.push({ r, st });
      const icon = L.divIcon({
        className: "", iconSize: [34, 34], iconAnchor: [17, 17], popupAnchor: [0, -16],
        html: `<div class="wm-marker ${st.s}${st.faded ? " faded" : ""}${st.fresh ? " fresh" : ""}">${ICON[st.s]}${causeIcon(r) ? `<span class="cause">${causeIcon(r)}</span>` : ""}</div>`
      });
      const m = L.marker([r.lat, r.lng], { icon }).addTo(layer);
      // مسافة فوق لحتى ما تتخبى النافذة ورا البحث والراس
      m.bindPopup(() => popupHtml(r, st), { autoPanPaddingTopLeft: [20, 150], autoPanPaddingBottomRight: [20, 90], maxWidth: 300 });
      m.on("popupopen", () => (openPopupId = r.id));
      m.on("popupclose", () => { if (!rendering && openPopupId === r.id) openPopupId = null; });
      if (openPopupId === r.id) setTimeout(() => m.openPopup(), 0);
    }
    rendering = false;
    renderList(visible);
  }
  function renderList(visible) {
    // الأحدث أولاً
    visible.sort((a, b) => new Date(b.r.last_activity) - new Date(a.r.last_activity));
    const ul = $("reportList");
    if (!visible.length) { ul.innerHTML = `<li class="empty">${T("لا يوجد قطع طرقات مبلَّغ عنه 👍")}</li>`; return; }
    ul.innerHTML = visible.map(({ r, st }) => {
      const place = I.placeName(r.place || (nearestPlace(r.lat, r.lng) || [])[0]) || T("مكان على الخريطة");
      return `<li data-id="${r.id}"><div class="wm-marker ${st.s}" style="flex:none;width:30px;height:30px">${ICON[st.s]}</div>
        <div><b>${esc(place)}</b>${r.note && r.note.startsWith("📍") ? `<div class="meta">${esc(r.note)}</div>` : ""}<div class="meta">${LABEL[st.s]}${causeIcon(r) ? " " + causeIcon(r) : ""}${r.direction ? " · " + esc(I.dir(r.direction)) : ""} · ${ago(r.last_activity)}</div></div></li>`;
    }).join("");
  }
  $("reportList").addEventListener("click", e => {
    const li = e.target.closest("li[data-id]"); if (!li) return;
    const r = reports.find(x => String(x.id) === li.dataset.id); if (!r) return;
    $("listPanel").hidden = true;
    map.flyTo([r.lat, r.lng], 15);
    openPopupId = r.id; setTimeout(render, 600);
  });

  // التصويت من داخل النافذة
  document.addEventListener("click", async e => {
    const b = e.target.closest("button[data-vote]"); if (!b) return;
    const id = b.dataset.id, v = b.dataset.vote;
    b.disabled = true;
    try {
      await api.vote(id, v);
      rememberVote(id, v);
      { const jr = reports.find(x => String(x.id) === String(id)); toast(jr && isJam(jr) ? (v === "open" ? "شكراً! سجّلنا إنو خفّت الزحمة ✅" : "شكراً! سجّلنا إنو لسا في زحمة 🚗") : v === "open" ? "شكراً! سجّلنا إنو انفتح 🟢" : "شكراً! سجّلنا إنو بعدها مقطوعة 🔴"); }
      openPopupId = id; await refresh();
    } catch (err) { b.disabled = false; toast("صار في مشكلة، جرّب كمان مرة"); }
  });

  // ---------- المشاركة ----------
  const APP_URL = "https://ween.wamdah.ca/";
  function shareText(r) {
    if (isJam(r)) { const pl = r.place || (nearestPlace(r.lat, r.lng) || [])[0] || "طريق"; return EN ? `🚗 Traffic jam: ${I.placeName(pl)} (${ago(r.last_activity)})\n${APP_URL}?r=${r.id}&lang=en` : `🚗 زحمة سير عند ${pl}${r.direction ? " " + r.direction : ""} (${ago(r.last_activity)})\nشوف الخريطة المباشرة على «وين مقطوعة؟»:\n${APP_URL}?r=${r.id}`; }
    const st = statusOf(r) || { s: r.last_value === "open" ? "open" : "closed" };
    const place = r.place || (nearestPlace(r.lat, r.lng) || [])[0] || "طريق";
    const what = (st.s === "unconfirmed" ? "🟠 " + place + " (غير مؤكد)" : st.s === "open" ? "🟢 " + place + " مفتوحة" : "🔴 " + place + " مقطوعة") + (r.direction ? " " + r.direction : "");
    if (EN) return `${st.s === "open" ? "🟢 " + I.placeName(place) + " is open" : st.s === "unconfirmed" ? "🟠 " + I.placeName(place) + " (unconfirmed closure)" : "🔴 " + I.placeName(place) + " is closed"}${r.direction ? " (" + I.dir(r.direction) + ")" : ""} (${ago(r.last_activity)})\nSee details and all road closures in Lebanon live on "Ween Maktoua?":\n${APP_URL}?r=${r.id}${EN ? "&lang=en" : ""}`;
    return `${what}${causeIcon(r) ? " " + causeIcon(r) : ""} (${ago(r.last_activity)})\nشوف التفاصيل وكل الطرقات المقطوعة بلبنان مباشرة على «وين مقطوعة؟»:\n${APP_URL}?r=${r.id}`;
  }
  document.addEventListener("click", async e => {
    const b = e.target.closest("button[data-share]"); if (!b) return;
    const r = reports.find(x => String(x.id) === b.dataset.share); if (!r) return;
    const text = shareText(r);
    window.open("https://wa.me/?text=" + encodeURIComponent(text), "_blank", "noopener");
  });

  // ---------- البحث ----------
  $("placesList").innerHTML = WM_PLACES.map(p => `<option value="${p[0]}">`).join("");
  $("searchInput").addEventListener("change", e => {
    const q = e.target.value.trim(); if (!q) return;
    const p = WM_PLACES.find(p => p[0] === q || p[4].includes(q)) || WM_PLACES.find(p => p[0].includes(q));
    if (p) { map.flyTo([p[1], p[2]], 14); e.target.blur(); } else toast("ما لقينا هالمنطقة، جرّب اسم تاني");
  });

  // ---------- موقعي ----------
  let meMarker = null;
  function locate(cb) {
    if (!navigator.geolocation) return toast("التلفون ما بيدعم تحديد الموقع");
    navigator.geolocation.getCurrentPosition(pos => {
      const ll = [pos.coords.latitude, pos.coords.longitude];
      if (meMarker) meMarker.setLatLng(ll);
      else meMarker = L.circleMarker(ll, { radius: 8, color: "#fff", weight: 3, fillColor: "#2563EB", fillOpacity: 1 }).addTo(map);
      map.flyTo(ll, 15);
      cb && cb(ll);
    }, () => toast("ما قدرنا نعرف موقعك. اسمح للتطبيق بالموقع أو حرّك الخريطة بإيدك"), { enableHighAccuracy: true, timeout: 10000 });
  }
  $("locateBtn").onclick = () => locate();

  // ---------- بلاغ جديد ----------
  function setReporting(on) {
    $("reportPanel").hidden = !on; $("crosshair").hidden = !on;
    $("reportBtn").hidden = on; $("listPanel").hidden = true;
    if (on) { map.closePopup(); suggestPlace(); if (map.getZoom() < 13) toast("قرّب الخريطة عالمكان بالزبط"); }
  }
  function suggestPlace() {
    const c = map.getCenter(); const p = nearestPlace(c.lat, c.lng, 3);
    const inp = $("placeInput");
    if (!inp.dataset.touched) inp.value = p ? p[0] : "";
  }
  $("placeInput").addEventListener("input", e => (e.target.dataset.touched = "1"));
  map.on("moveend", () => { if (!$("reportPanel").hidden) suggestPlace(); });
  let repKind = "closure";
  function setKind(k) {
    repKind = k;
    document.querySelectorAll("#kindSeg button").forEach(b => b.classList.toggle("on", b.dataset.kind === k));
    const jam = k === "jam";
    $("reportTitle").textContent = T(jam ? "وين الزحمة؟" : "وين القطع؟");
    $("reportHint").textContent = T(jam ? "حرّك الخريطة لحتى يصير الدبوس 📌 على مكان الزحمة، أو كبوس \"موقعي\"." : "حرّك الخريطة لحتى يصير الدبوس 📌 على مكان القطع، أو كبوس \"موقعي\".");
    $("causeLabel").hidden = jam;
    $("submitReport").textContent = T(jam ? "تأكيد الزحمة" : "تأكيد القطع");
  }
  $("kindSeg").addEventListener("click", e => { const b = e.target.closest("button[data-kind]"); if (b) setKind(b.dataset.kind); });
  $("reportBtn").onclick = () => { setKind("closure"); setReporting(true); };
  const legJam = $("legJam");
  const syncLeg = () => legJam.classList.toggle("off", !showJams);
  legJam.onclick = () => { showJams = !showJams; try { localStorage.setItem("wm_jams", showJams ? "1" : "0"); } catch (e) {} syncLeg(); render(); toast(showJams ? "عم نعرض الزحمة 🚗" : "خبّينا الزحمة"); };
  syncLeg();
  $("cancelReport").onclick = () => setReporting(false);
  $("useMyLoc").onclick = () => locate();
  $("submitReport").onclick = async () => {
    if (map.getZoom() < 12) return toast("قرّب الخريطة أكتر لتحدد المكان بالزبط");
    const c = map.getCenter();
    const btn = $("submitReport"); btn.disabled = true;
    try {
      const id = await api.report({ lat: c.lat, lng: c.lng, place: $("placeInput").value.trim(), note: $("noteInput").value.trim(), direction: $("dirInput").value, cause: repKind === "jam" ? "" : $("causeInput").value, kind: repKind });
      rememberVote(id, "closed");
      $("noteInput").value = ""; $("dirInput").value = ""; $("causeInput").value = ""; delete $("placeInput").dataset.touched;
      setReporting(false); toast("وصل البلاغ، شكراً إلك! 🙏"); if (repKind === "jam" && !showJams) { showJams = true; try { localStorage.setItem("wm_jams", "1"); } catch (e) {} syncLeg(); }
      openPopupId = id; await refresh();
    } catch (e) {
      const m = String(e.message);
      toast(m.includes("rate_limited") ? "بعتت بلاغات كتير هالساعة، استنى شوي" : m.includes("banned") ? "ما فيك تبلّغ من هالجهاز" : "ما وصل البلاغ، جرّب كمان مرة");
    } finally { btn.disabled = false; }
  };

  // ---------- اللائحة ----------
  $("listBtn").onclick = () => { $("listPanel").hidden = !$("listPanel").hidden; };
  $("closeList").onclick = () => ($("listPanel").hidden = true);

  // ---------- التثبيت ----------
  const isStandalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  let deferredPrompt = null;
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferredPrompt = e; if (!isStandalone) $("installBtn").hidden = false; });
  if (isIOS && !isStandalone) $("installBtn").hidden = false;
  $("installBtn").onclick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      deferredPrompt = null;
      if (outcome === "accepted") $("installBtn").hidden = true;
    } else if (isIOS) {
      const ua = navigator.userAgent; const notSafari = !/safari\//i.test(ua) || /crios|fxios|edgios|opios|instagram|fban|fbav|line\//i.test(ua);
      $("iosOther").hidden = !notSafari;
      document.querySelectorAll("#iosSheet .ios-bar, #iosSheet .ios-steps").forEach(el => el.hidden = notSafari);
      $("iosSheet").hidden = false;
    } else {
      toast("افتح الموقع بـ Chrome وكبوس ⋮ بعدين \"تثبيت التطبيق\"", 4000);
    }
  };
  $("copyLink").onclick = async () => {
    try { await navigator.clipboard.writeText("https://ween.wamdah.ca"); toast("اننسخ الرابط ✅"); }
    catch (e) { toast("ween.wamdah.ca"); }
  };
  $("closeIos").onclick = () => ($("iosSheet").hidden = true);
  // طلب التثبيت: بيطلع مرة وحدة أول ما يفتح الشخص الرابط، وما بيرجع إذا ثبّت (أو بعد ما يأجّل بيرجع بعد ٧ أيام)
  (function () {
    const LS = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
    const SET = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
    if (isStandalone) { SET("wm_installed", "1"); return; }
    if (LS("wm_installed") === "1") return;
    const later = +LS("wm_install_later") || 0;
    if (Date.now() - later < 7 * 864e5) return;
    const box = $("installPrompt"); if (!box) return;
    let shown = false;
    const show = () => { if (shown || LS("wm_installed") === "1") return; shown = true; box.hidden = false; };
    const hide = () => { box.hidden = true; };
    // إذا كان مثبّت من قبل بالجهاز (أندرويد)، ما منطلع
    const check = navigator.getInstalledRelatedApps ? navigator.getInstalledRelatedApps().catch(() => []) : Promise.resolve([]);
    check.then(apps => {
      if (apps && apps.length) { SET("wm_installed", "1"); return; }
      window.addEventListener("beforeinstallprompt", () => setTimeout(show, 1500));
      if (deferredPrompt) setTimeout(show, 1500);
      if (isIOS) setTimeout(show, 3500);
    });
    $("ipYes").onclick = () => { hide(); $("installBtn").click(); };
    $("ipLater").onclick = () => { hide(); SET("wm_install_later", String(Date.now())); };
    window.addEventListener("appinstalled", () => { SET("wm_installed", "1"); hide(); });
  })();
  window.addEventListener("appinstalled", () => { $("installBtn").hidden = true; api.event("install"); toast("تثبّت التطبيق 🎉"); });
  if (isStandalone) { try { if (!localStorage.getItem("wm_installed")) { localStorage.setItem("wm_installed", "1"); api.event("install"); } } catch (e) {} }

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

  // ---------- الإشعارات ----------
  const NOTIFY_URL = (C.SUPABASE_URL || "").replace(/\/$/, "") + "/functions/v1/notify";
  const REGIONS = ["all", "بيروت", "جبل لبنان", "الشمال", "عكار", "البقاع", "بعلبك الهرمل", "الجنوب", "النبطية"];
  const regionLabel = r => T(r === "all" ? "كل لبنان" : r);
  let savedRegions = [];
  try { savedRegions = JSON.parse(localStorage.getItem("wm_push_regions") || "[]"); } catch (e) {}
  function renderRegions() {
    const sel = savedRegions.length ? savedRegions : ["all"];
    $("regionList").innerHTML = REGIONS.map(r => `<label class="${sel.includes(r) ? "on" : ""}"><input type="checkbox" value="${r}" ${sel.includes(r) ? "checked" : ""}>${regionLabel(r)}</label>`).join("");
  }
  $("regionList").addEventListener("change", e => {
    const cb = e.target; if (!cb.matches("input")) return;
    const boxes = [...$("regionList").querySelectorAll("input")];
    if (cb.value === "all" && cb.checked) boxes.forEach(b => { if (b.value !== "all") b.checked = false; });
    if (cb.value !== "all" && cb.checked) boxes.find(b => b.value === "all").checked = false;
    boxes.forEach(b => b.parentElement.classList.toggle("on", b.checked));
  });
  const pushSupported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  function b64ToBytes(b64) {
    const pad = "=".repeat((4 - b64.length % 4) % 4);
    const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(raw, c => c.charCodeAt(0));
  }
  // طرقي: أماكن محددة (بتتخزن على الجهاز وبتنبعت مع الاشتراك)
  let myPlaces = [];
  try { myPlaces = JSON.parse(localStorage.getItem("wm_my_places") || "[]"); } catch (e) {}
  function renderMyPlaces() {
    $("myPlaces").innerHTML = myPlaces.map((p, i) => `<label class="on">${esc(I.placeName(p[0]))}<button class="chip-x" data-rm="${i}" aria-label="${T("شيل")}">✕</button></label>`).join("");
  }
  $("addMyPlace").onclick = () => {
    const q = $("myPlaceInput").value.trim(); if (!q) return;
    const p = WM_PLACES.find(p => p[0] === q || p[4].includes(q)) || WM_PLACES.find(p => p[0].includes(q));
    if (!p) return toast("ما لقينا هالمنطقة");
    if (myPlaces.length >= 5) return toast("فيك تزيد لحد ٥ أماكن");
    if (!myPlaces.some(x => x[0] === p[0])) myPlaces.push([p[0], p[1], p[2]]);
    $("myPlaceInput").value = ""; renderMyPlaces();
  };
  $("myPlaces").addEventListener("click", e => {
    const b = e.target.closest("button[data-rm]"); if (!b) return;
    e.preventDefault(); myPlaces.splice(+b.dataset.rm, 1); renderMyPlaces();
  });
  function saveMyPlaces() { try { localStorage.setItem("wm_my_places", JSON.stringify(myPlaces)); } catch (e) {} }
  // تنبيه صغير إذا في قطع على طرقي (مرة وحدة لكل نقطة)
  function checkMyRoute() {
    if (!myPlaces.length) return;
    let seen = []; try { seen = JSON.parse(sessionStorage.getItem("wm_route_seen") || "[]"); } catch (e) {}
    for (const r of reports) {
      const st = statusOf(r); if (!st || st.s !== "closed" || seen.includes(r.id)) continue;
      const hit = myPlaces.find(p => Math.hypot((p[1] - r.lat) * 111, (p[2] - r.lng) * 92) < 3);
      if (hit) { seen.push(r.id); toast(T("⚠️ في قطع على طريقك: ") + I.placeName(r.place || hit[0]), 5000); break; }
    }
    try { sessionStorage.setItem("wm_route_seen", JSON.stringify(seen)); } catch (e) {}
  }

  $("notifyBtn").onclick = async () => {
    renderRegions(); renderMyPlaces();
    $("notifyNote").textContent = "";
    if (!pushSupported) {
      $("notifyNote").textContent = isIOS && !isStandalone
        ? "عالآيفون: ثبّت التطبيق عالشاشة الرئيسية أول (زر المشاركة ⬆️ ثم «إضافة إلى الشاشة الرئيسية»)، وافتحه من هونيك، وبعدين فعّل الإشعارات."
        : "هالمتصفح ما بيدعم الإشعارات. جرّب Chrome.";
    }
    const reg = pushSupported && await navigator.serviceWorker.ready.catch(() => null);
    const sub = reg && await reg.pushManager.getSubscription();
    $("notifyOff").hidden = !sub;
    $("notifySave").textContent = sub ? "احفظ المناطق" : "فعّل الإشعارات";
    $("notifySheet").hidden = false;
  };
  $("closeNotify").onclick = () => ($("notifySheet").hidden = true);
  $("notifySave").onclick = async () => {
    if (!pushSupported) return;
    const regions = [...$("regionList").querySelectorAll("input:checked")].map(b => b.value)
      .concat(myPlaces.map(p => `pt:${p[1]},${p[2]}:${p[0]}`));
    if (!regions.length) return toast("انتقِ منطقة واحدة على الأقل");
    saveMyPlaces();
    const btn = $("notifySave"); btn.disabled = true;
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") throw new Error("perm");
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const { publicKey } = await fetch(NOTIFY_URL + "?key=1").then(r => r.json());
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) });
      }
      const j = sub.toJSON();
      await api.savePush(j.endpoint, j.keys.p256dh, j.keys.auth, regions);
      savedRegions = regions;
      try { localStorage.setItem("wm_push_regions", JSON.stringify(regions)); } catch (e) {}
      $("notifySheet").hidden = true;
      toast("تمام! بيوصلك إشعار أول ما ينقطع طريق 🔔");
    } catch (e) {
      toast(String(e.message) === "perm" ? "لازم تسمح بالإشعارات من إعدادات المتصفح" : "ما زبط تفعيل الإشعارات، جرّب كمان مرة");
    } finally { btn.disabled = false; }
  };
  $("notifyOff").onclick = async () => {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) { await api.deletePush(sub.endpoint).catch(() => {}); await sub.unsubscribe(); }
    try { localStorage.removeItem("wm_push_regions"); } catch (e) {}
    savedRegions = [];
    $("notifySheet").hidden = true;
    toast("وقّفنا الإشعارات");
  };

  // ---------- الإعلان ----------
  function renderAd() {
    const bar = $("adBar"); const ad = C.AD || {};
    if (ad.active && (ad.text || ad.image)) {
      const inner = `${ad.image ? `<img src="${esc(ad.image)}" alt="${esc(ad.text)}">` : ""}${ad.text && !ad.image ? esc(ad.text) : ""}<span class="ad-tag">${T("إعلان")}</span>`;
      bar.innerHTML = ad.link ? `<a href="${esc(ad.link)}" target="_blank" rel="noopener sponsored" id="adLink">${inner}</a>` : `<span>${inner}</span>`;
      api.event("ad_view");
      const a = $("adLink"); if (a) a.addEventListener("click", () => api.event("ad_click"));
    } else {
      bar.innerHTML = `<a href="advertise.html${EN ? "?lang=en" : ""}">${T("📣 إعلانك هون، تواصل معنا")}</a>`;
    }
  }
  renderAd();

  // صفحات التواصل: أيقونات تحت + روابط باللائحة
  (function () {
    const S = C.SOCIAL || {};
    [["fbLink", "facebook"], ["igLink", "instagram"], ["tgLink", "telegram"]].forEach(([id, k]) => {
      const a = $(id);
      if (S[k]) a.href = S[k];
      else { a.classList.add("soon"); a.addEventListener("click", e => { e.preventDefault(); toast("الصفحة قريباً 👍"); }); }
    });
    const items = [["facebook", "فيسبوك"], ["instagram", "إنستغرام"], ["telegram", "تلغرام"]].filter(([k]) => S[k]);
    $("socialLinks").innerHTML = (items.length ? T("تابعنا: ") + items.map(([k, l]) => `<a href="${esc(S[k])}" target="_blank" rel="noopener">${T(l)}</a>`).join("") : "")
      + `<div class="news-link"><a href="news.html">${T("📰 آخر أخبار الطرقات")}</a><a href="advertise.html">${EN ? "Advertise" : T("أعلن معنا")}</a></div>`;
  })();

  // ---------- الإحصاءات (زيارة) ----------
  (async () => {
    let region = null;
    try {
      const perm = navigator.permissions && await navigator.permissions.query({ name: "geolocation" });
      if (perm && perm.state === "granted") {
        const pos = await new Promise((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, { timeout: 5000 }));
        const p = nearestPlace(pos.coords.latitude, pos.coords.longitude, 40); region = p ? p[3] : null;
      }
    } catch (e) {}
    api.event("visit", region);
  })();

  I.apply();
  $("langBtn").textContent = EN ? "ع" : "EN";
  $("langBtn").onclick = () => I.toggle();
  // رابط قطع محدد (?r=ID): بيفتح الخريطة عالنقطة مع النافذة
  async function openFromLink() {
    let id = null; try { id = new URLSearchParams(location.search).get("r"); } catch (e) {}
    if (!id) return;
    const r = reports.find(x => x.id === id);
    if (r && statusOf(r)) { map.setView([r.lat, r.lng], 15); openPopupId = id; render(); }
    else toast("هالقطع ما عاد مبلّغ عنه، هي الخريطة الحالية");
  }
  // للوحدة nav.js (طريق بديل)
  window.WM_APP = { map, toast, esc, closed: () => reports.filter(r => { const s = statusOf(r); return s && s.s === "closed"; }) };
  refresh().then(openFromLink);
  setInterval(refresh, (C.REFRESH_SECONDS || 30) * 1000);
  setInterval(render, 60 * 1000); // لتحديث "من قديش" والبهتان
})();
