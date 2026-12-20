// العربي هو الأساس. الإنكليزي اختياري (زر EN بالراس، بيتخزن على الجهاز، أو ?lang=en).
(function () {
  let lang = "ar";
  try {
    const q = new URLSearchParams(location.search).get("lang");
    if (q === "en" || q === "ar") localStorage.setItem("wm_lang", q);
    lang = localStorage.getItem("wm_lang") === "en" ? "en" : "ar";
  } catch (e) {}

  const EN = {
    "وين مقطوعة؟": "Ween Maktoua?",
    "⬇️ ثبّت التطبيق": "⬇️ Install app",
    "الإشعارات": "Notifications",
    "☰ اللائحة": "☰ List",
    "وضع تجريبي: البلاغات محفوظة على جهازك بس": "Demo mode: reports are saved on your device only",
    "🔍 دوّر على منطقة… (خلدة، جل الديب، صيدا)": "🔍 Search an area… (Khaldeh, Jal el Dib, Saida)",
    "خريطة قطع الطرقات": "Road closures map",
    "مقطوعة": "Closed", "مفتوحة": "Open",
    "موقعي": "My location", "📍 موقعي": "📍 My location",
    "＋ في قطع هون": "＋ Report closure", "＋ بلّغ هون": "＋ Report here", "🟡 زحمة سير": "🟡 Traffic jam", "🚗 لسا في زحمة": "🚗 Still jammed", "✅ خفّت": "✅ Cleared", "تأكيدات الزحمة": "Jam confirmations", "وين الزحمة؟": "Where is the traffic jam?", "تأكيد الزحمة": "Confirm jam", "⛔ قطع طريق": "⛔ Road closure", "🚗 زحمة سير": "🚗 Traffic jam", "زحمة": "Traffic",
    "وين القطع؟": "Where is the closure?",
    "حرّك الخريطة لحتى يصير الدبوس 📌 على مكان القطع، أو كبوس \"موقعي\".": "Move the map until the pin 📌 is on the closure, or tap \"My location\".",
    "اسم المكان": "Place name", "مثلاً: أوتوستراد خلدة": "e.g. Khaldeh highway",
    "الاتجاه": "Direction", "مش معروف": "Unknown",
    "بالاتجاهين": "Both directions", "باتجاه واحد": "One direction",
    "ملاحظة (اختياري)": "Note (optional)", "مثلاً: إطارات مشتعلة، السير محوّل": "e.g. burning tires, traffic diverted",
    "إلغاء": "Cancel", "تأكيد القطع": "Confirm closure",
    "الطرقات": "Roads", "سكّر": "Close",
    "📰 آخر أخبار الطرقات": "📰 Latest road news",
    "🔔 نبّهني عن قطع الطرقات": "🔔 Alert me about closures",
    "انتقِ المناطق يلي بدك إشعار عنها، وبيوصلك إشعار أول ما ينقطع طريق فيها، حتى لو التطبيق مسكّر.": "Pick the areas you want alerts for. You'll be notified as soon as a road closes there, even when the app is closed.",
    "📍 طرقي (اختياري): نبّهني عن أماكن محددة": "📍 My routes (optional): alert me about specific places",
    "مثلاً: خلدة، الدورة، جونيه": "e.g. Khaldeh, Dora, Jounieh",
    "زيد": "Add", "وقّف الإشعارات": "Turn off alerts", "فعّل الإشعارات": "Turn on alerts",
    "ثبّت \"وين مقطوعة؟\" عالآيفون": "Install \"Ween Maktoua?\" on iPhone",
    "إعلان": "Ad", "ثبّت \"وين مقطوعة؟\"": "Install \"Ween Maktoua?\"", "بتفتحو أسرع وبتوصلك إشعارات القطع": "Opens faster and sends you closure alerts", "ثبّت": "Install", "📣 إعلانك هون، تواصل معنا": "📣 Advertise here", "📣 إعلانك هون": "📣 Advertise here",
    "فيسبوك": "Facebook", "إنستغرام": "Instagram", "تلغرام": "Telegram", "تابعنا: ": "Follow us: ",
    "كل لبنان": "All Lebanon", "بيروت": "Beirut", "جبل لبنان": "Mount Lebanon", "الشمال": "North",
    "عكار": "Akkar", "البقاع": "Bekaa", "بعلبك الهرمل": "Baalbek-Hermel", "الجنوب": "South", "النبطية": "Nabatieh",
    "🔴 مقطوعة": "🔴 Closed", "🟠 غير مؤكد": "🟠 Unconfirmed", "غير مؤكد": "Unconfirmed", "🟢 مفتوحة": "🟢 Open",
    "📰 بعض وسائل الأخبار": "📰 Some news outlets", "✔️ من فريق التطبيق": "✔️ From the app team", "👥 بعض الناس": "👥 Some people",
    "مكان على الخريطة": "Spot on the map", "طريق": "Road",
    "📤 شارك عالواتساب": "📤 Share on WhatsApp", "🧭 دوّر على طريق بديل": "🧭 Find another route",
    "بلاغات القطع": "Closed reports", "بلاغات الفتح": "Open reports", "آخر تحديث": "updated",
    "لا يوجد قطع طرقات مبلَّغ عنه 👍": "No closures reported 👍",
    "الآن": "now",
    "شكراً! سجّلنا إنو انفتح 🟢": "Thanks! Marked as open 🟢",
    "شكراً! سجّلنا إنو بعدها مقطوعة 🔴": "Thanks! Marked as still closed 🔴",
    "صار في مشكلة، جرّب كمان مرة": "Something went wrong, try again",
    "قرّب الخريطة أكتر لتحدد المكان بالزبط": "Zoom in more to pick the exact spot",
    "قرّب الخريطة عالمكان بالزبط": "Zoom in on the exact spot",
    "وصل البلاغ، شكراً إلك! 🙏": "Report received, thank you! 🙏",
    "بعتت بلاغات كتير هالساعة، استنى شوي": "Too many reports this hour, please wait",
    "ما فيك تبلّغ من هالجهاز": "This device can't send reports",
    "ما وصل البلاغ، جرّب كمان مرة": "Report not sent, try again",
    "ما قدرنا نجيب آخر التحديثات، منرجع نجرب": "Couldn't load updates, retrying",
    "التلفون ما بيدعم تحديد الموقع": "Location isn't supported on this device",
    "ما قدرنا نعرف موقعك. اسمح للتطبيق بالموقع أو حرّك الخريطة بإيدك": "Couldn't get your location. Allow location or move the map yourself",
    "ما لقينا هالمنطقة": "Area not found", "ما لقينا هالمنطقة، جرّب اسم تاني": "Area not found, try another name",
    "فيك تزيد لحد ٥ أماكن": "You can add up to 5 places",
    "انتقِ منطقة واحدة على الأقل": "Pick at least one area",
    "تمام! بيوصلك إشعار أول ما ينقطع طريق 🔔": "Done! You'll be alerted when a road closes 🔔",
    "وقّفنا الإشعارات": "Alerts turned off",
    "لازم تسمح بالإشعارات من إعدادات المتصفح": "Allow notifications in your browser settings",
    "ما زبط تفعيل الإشعارات، جرّب كمان مرة": "Couldn't turn on alerts, try again",
    "هالمتصفح ما بيدعم الإشعارات. جرّب Chrome.": "This browser doesn't support notifications. Try Chrome.",
    "تثبّت التطبيق 🎉": "App installed 🎉",
    "⚠️ في قطع على طريقك: ": "⚠️ Closure on your route: ",
    "الصفحة قريباً 👍": "Page coming soon 👍",
    "شيل": "Remove",
    "السبب (اختياري)": "Cause (optional)", "❄️ ثلوج": "❄️ Snow", "🚧 احتجاج": "🚧 Protest", "💥 حادث": "💥 Accident",
    "🌊 سيول": "🌊 Flooding", "⛰️ انهيار": "⛰️ Landslide", "🛠️ أشغال": "🛠️ Roadworks", "🔥 حريق": "🔥 Fire",
    "بسبب الثلوج": "due to snow", "بسبب احتجاج": "due to a protest", "بسبب حادث": "due to an accident", "بسبب السيول": "due to flooding",
    "بسبب انهيار": "due to a landslide", "بسبب أشغال": "due to roadworks", "بسبب حريق": "due to a fire",
    "هالقطع ما عاد مبلّغ عنه، هي الخريطة الحالية": "That closure is no longer reported, here is the current map",
    "كبوس زر المشاركة ⬆️ (المحاط بالأحمر)": "Tap the Share button ⬆️ (circled in red)",
    "📋 انسخ الرابط": "📋 Copy link", "اننسخ الرابط ✅": "Link copied ✅",
    "بعدين افتح Safari والصق الرابط.": "Then open Safari and paste the link.",
    "افتح الموقع بـ Chrome وكبوس ⋮ بعدين \"تثبيت التطبيق\"": "Open the site in Chrome, tap ⋮ then \"Install app\"",
    "عالآيفون: ثبّت التطبيق عالشاشة الرئيسية أول (زر المشاركة ⬆️ ثم «إضافة إلى الشاشة الرئيسية»)، وافتحه من هونيك، وبعدين فعّل الإشعارات.": "On iPhone: add the app to your Home Screen first (Share ⬆️ then \"Add to Home Screen\"), open it from there, then turn on alerts.",
    "كبوس زر المشاركة": "Tap the Share button", "تحت بـ Safari": "at the bottom of Safari",
    "انزل وانتقِ": "Scroll down and choose", "\"إضافة إلى الشاشة الرئيسية\"": "\"Add to Home Screen\"",
    "كبوس": "Tap", "\"إضافة\"": "\"Add\"", "، وبيطلع التطبيق عالشاشة": ", and the app appears on your screen",
  };

  function placeName(ar) {
    if (lang !== "en" || !ar || typeof WM_PLACES === "undefined") return ar;
    const p = WM_PLACES.find(p => p[0] === ar);
    const en = p && p[4].find(a => /^[A-Za-z]/.test(a));
    return en || ar;
  }
  function dir(d) {
    if (lang !== "en" || !d) return d;
    if (d === "بالاتجاهين" || d === "باتجاه واحد") return EN[d];
    return d.replace(/^باتجاه\s+/, "towards ").replace(/^towards (.+)$/, (m, x) => "towards " + placeName(x));
  }
  function t(s) {
    if (lang === "en") return EN[s] !== undefined ? EN[s] : s;
    const X = window.WM_TEXTS; return X && X[s] ? X[s] : s;
  }

  // ترجمة الصفحة الثابتة: النصوص والـ placeholder / aria-label / title
  function applyAr(root) {
    const X = window.WM_TEXTS; if (!X || !Object.keys(X).length) return;
    const w = document.createTreeWalker(root || document.body, NodeFilter.SHOW_TEXT);
    const nodes = []; while (w.nextNode()) nodes.push(w.currentNode);
    for (const n of nodes) { const k = n.nodeValue.trim(); if (k && X[k]) n.nodeValue = n.nodeValue.replace(k, X[k]); }
    (root || document).querySelectorAll("[placeholder],[aria-label],[title]").forEach(el => {
      for (const a of ["placeholder", "aria-label", "title"]) { const v = el.getAttribute(a); if (v && X[v]) el.setAttribute(a, X[v]); }
    });
  }
  function apply(root) {
    if (lang !== "en") { applyAr(root); return; }
    document.documentElement.lang = "en"; document.documentElement.dir = "ltr";
    document.title = "Ween Maktoua? – Live road closures map in Lebanon";
    const w = document.createTreeWalker(root || document.body, NodeFilter.SHOW_TEXT);
    const nodes = []; while (w.nextNode()) nodes.push(w.currentNode);
    for (const n of nodes) {
      const k = n.nodeValue.trim();
      if (k && EN[k] !== undefined) n.nodeValue = n.nodeValue.replace(k, EN[k]);
    }
    (root || document).querySelectorAll("[placeholder],[aria-label],[title]").forEach(el => {
      for (const a of ["placeholder", "aria-label", "title"]) {
        const v = el.getAttribute(a); if (v && EN[v] !== undefined) el.setAttribute(a, EN[v]);
      }
    });
    document.querySelectorAll("[data-en]").forEach(el => { el.innerHTML = el.dataset.en; });
  }

  function toggle() {
    try { localStorage.setItem("wm_lang", lang === "en" ? "ar" : "en"); } catch (e) {}
    const u = new URL(location.href); u.searchParams.delete("lang"); location.href = u.toString();
  }

  window.WM_I18N = { lang, t, placeName, dir, apply, toggle };
})();
