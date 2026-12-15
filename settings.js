// إعدادات الموقع يلي بتتعدّل من لوحة الأدمن (روابط التواصل، الإعلان، العبارات).
// بنطبّق النسخة المحفوظة على الجهاز فوراً، وبنجيب الجديد من Supabase، وإذا تغيّر شي بنعمل تحديث للصفحة مرة وحدة.
(function () {
  const C = window.WM_CONFIG || {}, KEY = "wm_settings";
  const ok = u => /^https?:\/\//i.test(String(u || "").trim());
  let s = {};
  try { s = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) {}
  function apply(s) {
    if (s.social) {
      C.SOCIAL = C.SOCIAL || {};
      ["facebook", "instagram", "telegram"].forEach(k => { if (k in s.social) C.SOCIAL[k] = ok(s.social[k]) ? s.social[k].trim() : ""; });
    }
    if (s.ad) {
      C.AD = { active: !!s.ad.active, text: s.ad.text || "", image: ok(s.ad.image) ? s.ad.image.trim() : "", link: ok(s.ad.link) ? s.ad.link.trim() : "" };
    }
    if (s.ads_whatsapp) C.ADS_WHATSAPP = String(s.ads_whatsapp).replace(/\D/g, "");
    window.WM_TEXTS = (s.texts && typeof s.texts === "object") ? s.texts : {};
  }
  apply(s);
  window.WM_SETTINGS = s;

  if (!C.SUPABASE_URL || !C.SUPABASE_ANON_KEY) return;
  fetch(C.SUPABASE_URL + "/rest/v1/site_settings?select=key,value", { headers: { apikey: C.SUPABASE_ANON_KEY, Authorization: "Bearer " + C.SUPABASE_ANON_KEY } })
    .then(r => r.ok ? r.json() : null).then(rows => {
      if (!rows) return;
      const n = {}; rows.forEach(r => { n[r.key] = r.value; });
      const a = JSON.stringify(n), b = JSON.stringify(s);
      if (a === b) return;
      localStorage.setItem(KEY, a);
      if (sessionStorage.getItem("wm_sr") !== a) { sessionStorage.setItem("wm_sr", a); location.reload(); }
    }).catch(() => {});
})();
