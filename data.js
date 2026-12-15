// طبقة الداتا: Supabase إذا مركّب، وإلا وضع تجريبي محلي على الجهاز.
(function () {
  const C = window.WM_CONFIG || {};
  const online = !!(C.SUPABASE_URL && C.SUPABASE_ANON_KEY);

  function deviceId() {
    let id = null;
    try { id = localStorage.getItem("wm_device"); } catch (e) {}
    if (!id) {
      id = (crypto.randomUUID ? crypto.randomUUID() : "d" + Date.now() + Math.random().toString(16).slice(2));
      try { localStorage.setItem("wm_device", id); } catch (e) {}
    }
    return id;
  }

  async function rest(path, opts = {}) {
    const res = await fetch(C.SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/" + path, {
      ...opts,
      headers: {
        apikey: C.SUPABASE_ANON_KEY,
        // المفاتيح القديمة (JWT) بدها Authorization، الجديدة (sb_publishable_) لا
        ...(C.SUPABASE_ANON_KEY.startsWith("eyJ") ? { Authorization: "Bearer " + C.SUPABASE_ANON_KEY } : {}),
        "Content-Type": "application/json",
        ...(opts.headers || {})
      }
    });
    const text = await res.text();
    const body = text ? JSON.parse(text) : null;
    if (!res.ok) {
      const msg = (body && (body.message || body.hint)) || ("HTTP " + res.status);
      throw new Error(msg);
    }
    return body;
  }
  const rpc = (fn, args) => rest("rpc/" + fn, { method: "POST", body: JSON.stringify(args) });

  // ---------- الوضع المحلي ----------
  const LS = "wm_local_reports";
  function loadLocal() { try { return JSON.parse(localStorage.getItem(LS) || "[]"); } catch (e) { return []; } }
  function saveLocal(list) { try { localStorage.setItem(LS, JSON.stringify(list)); } catch (e) {} }
  function summarize(r) {
    const votes = Object.values(r.votes || {});
    const closed = votes.filter(v => v.value === "closed").length;
    const open = votes.filter(v => v.value === "open").length;
    const last = votes.slice().sort((a, b) => b.t - a.t)[0];
    return {
      id: r.id, lat: r.lat, lng: r.lng, place: r.place, note: r.note, source: r.source, direction: r.direction, cause: r.cause, kind: r.kind || "closure",
      created_at: new Date(r.created).toISOString(),
      closed_count: closed, open_count: open,
      last_value: last ? last.value : "closed",
      last_activity: new Date(Math.max(r.created, last ? last.t : 0)).toISOString()
    };
  }

  const api = {
    online,
    deviceId,

    async news() {
      if (online) return rest("road_news?select=*&order=last_activity.desc&limit=200");
      return loadLocal().map(summarize);
    },
    async list() {
      if (online) return rest("live_reports?select=*&order=last_activity.desc");
      const cutoff = Date.now() - 12 * 3600e3;
      return loadLocal().filter(r => r.created > cutoff).map(summarize);
    },

    async report({ lat, lng, place, note, direction, cause, kind }) {
      if (online) return rpc("create_report", { p_lat: lat, p_lng: lng, p_place: place || "", p_note: note || "", p_device: deviceId(), p_direction: direction || null, p_cause: cause || null, ...(kind === "jam" ? { p_kind: "jam" } : {}) });
      const list = loadLocal();
      const near = list.find(r => Date.now() - r.created < 6 * 3600e3 && Math.abs(r.lat - lat) < 0.003 && Math.abs(r.lng - lng) < 0.0035);
      if (near) { near.votes[deviceId()] = { value: "closed", t: Date.now() }; saveLocal(list); return near.id; }
      const id = "l" + Date.now();
      list.push({ id, lat, lng, place, note, direction, cause, kind, source: "user", created: Date.now(), votes: { [deviceId()]: { value: "closed", t: Date.now() } } });
      saveLocal(list);
      return id;
    },

    async vote(reportId, value) {
      if (online) return rpc("cast_vote", { p_report: reportId, p_value: value, p_device: deviceId() });
      const list = loadLocal();
      const r = list.find(x => x.id === reportId);
      if (r) { r.votes[deviceId()] = { value, t: Date.now() }; saveLocal(list); }
    },

    async event(kind, region) {
      if (!online) return;
      try { await rpc("log_event", { p_kind: kind, p_device: deviceId(), p_region: region || null }); } catch (e) {}
    },

    savePush: (endpoint, p256dh, auth, regions) => rpc("save_push", { p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth, p_regions: regions }),
    deletePush: endpoint => rpc("delete_push", { p_endpoint: endpoint }),
    publicStats: () => rpc("public_stats", {}),

    // ---------- الأدمن ----------
    admin: {
      stats: s => rpc("admin_stats", { p_secret: s }),
      reports: s => rpc("admin_reports", { p_secret: s }),
      setHidden: (s, id, hidden) => rpc("admin_set_hidden", { p_secret: s, p_report: id, p_hidden: hidden }),
      add: (s, lat, lng, place) => rpc("admin_add_report", { p_secret: s, p_lat: lat, p_lng: lng, p_place: place }),
      ban: (s, device, ban = true) => rpc("admin_ban", { p_secret: s, p_device: device, p_ban: ban }),
      banned: s => rpc("admin_banned", { p_secret: s }),
      setSetting: (s, key, value) => rpc("admin_set_setting", { p_secret: s, p_key: key, p_value: value })
    }
  };

  window.WM_API = api;
})();
