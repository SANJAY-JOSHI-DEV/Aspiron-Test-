/* media.js: pictures without re-downloading them (supabase_v116_light_store_and_timer.sql).
   The store items, banners and the store poster are kept in the database as long "data:image/…" text. The light lists
   (cbt_store_lite, cbt_banners_lite, cbt_store_look_lite) send a short version code (img_v / poster_v) instead; the
   picture itself comes from cbt_media ONCE per version and is kept in the phone (Cache Storage, which has room for
   pictures; localStorage does not). The lists come back exactly as before (item.image / item.img / look.poster hold the
   picture), so every screen that draws them stays the same.
   On Cloudflare the store / banner / poster pictures are plain files of the website (scripts/build_site.js fills STATIC),
   so they do not come from Supabase at all; a picture that is not in the list is asked from cbt_media as before.
   Before v116 is installed the light functions do not exist: then the old full lists are used, as before. */
(function () {
  'use strict';
  const CN = 'cbt-media-v1', mem = new Map(), busy = new Map();
  const STATIC = {};   // filled by scripts/build_site.js: 'kind/id/version' → file
  const base = (k, id) => location.origin + '/__media/' + k + '/' + encodeURIComponent(id) + '/';
  let box = null;
  const open = () => box || (box = (async () => { try { return self.caches ? await caches.open(CN) : null } catch (e) { return null } })());

  // the Cloudflare copy of a public picture (cloudflare/media-worker.js). Off while CBT_CONFIG.MEDIA_URL is empty;
  // '' on any problem, so Supabase is then asked as before.
  const PIC = /^data:(image\/|application\/pdf)/;
  async function fromCdn(path, ms) {
    const u = String((window.CBT_CONFIG || {}).MEDIA_URL || '').replace(/\/+$/, '');
    if (!u) return '';
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
    try {
      const r = await fetch(u + path, { signal: ac.signal });
      const d = r.ok ? await r.text() : '';
      return PIC.test(d) ? d : '';
    } catch (e) { return '' } finally { clearTimeout(t) }
  }

  // the picture as a file of the website ('' = not there, then cbt_media is asked)
  async function file(k, id, v) {
    const u = STATIC[k + '/' + id + '/' + v]; if (!u) return '';
    try {
      const r = await fetch('/' + u); if (!r.ok) return '';
      const b = await r.blob(); if (!/^image\/(jpeg|png|webp)$/.test(b.type) || !b.size) return '';
      return await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.onerror = no; f.readAsDataURL(b) });
    } catch (e) { return '' }
  }

  // one picture: phone first, then the website's own file, then the Cloudflare copy, server only when this version is not kept yet
  async function get(rpc, k, id, v) {
    const key = base(k, id) + v;
    if (mem.has(key)) return mem.get(key);
    if (busy.has(key)) return busy.get(key);
    const job = (async () => {
      const c = await open();
      try { if (c) { const hit = await c.match(key); if (hit) { const d = await hit.text(); if (d) { mem.set(key, d); return d } } } } catch (e) {}
      let d = await file(k, id, v) || await fromCdn('/m/' + k + '/' + encodeURIComponent(id) + '/' + encodeURIComponent(v), 6000);
      if (!d) {
        let r = null; try { r = await rpc('cbt_media', { p_kind: k, p_id: String(id) }, true) } catch (e) {}
        d = r && r.ok && typeof r.data === 'string' && /^data:image\//.test(r.data) ? r.data : '';
      }
      if (!d) return '';
      mem.set(key, d);
      if (c) {
        try {
          const old = (await c.keys()).filter(q => q.url.startsWith(base(k, id)) && q.url !== key);
          await Promise.all(old.map(q => c.delete(q)));
          await c.put(key, new Response(d, { headers: { 'Content-Type': 'text/plain' } }));
        } catch (e) {}
      }
      return d;
    })().finally(() => busy.delete(key));
    busy.set(key, job);
    return job;
  }

  // fill the picture field of every item that has a version code and no picture yet
  async function fill(rpc, k, items, field, vKey) {
    vKey = vKey || 'img_v';
    await Promise.all((Array.isArray(items) ? items : []).map(async x => {
      if (x && x[vKey] && !x[field]) x[field] = await get(rpc, k, x.id, x[vKey]);
    }));
    return items;
  }

  // ---------- v143: heavy answers (a test, a review, a cover, a schedule ...) without the pictures inside ----------
  // cbt_lite runs the same function and gives "pic:<code>" where a picture was. Each code is loaded once: phone, Cloudflare,
  // then cbt_pic. Any problem (v143 not installed, a picture missing) = the old full call, so nothing is ever shown without it.
  const HEAVY = new Set(['cbt_catalog', 'cbt_start', 'cbt_review', 'cbt_mistakes', 'cbt_bookmarks', 'cbt_gen_result', 'cbt_cover', 'cbt_notice_img', 'cbt_store_schedule', 'cbt_store_demo']);
  const CODE = /^pic:([0-9a-f]{32})$/;
  let noLite = false;
  const heavyOn = fn => HEAVY.has(fn) && !noPart.has(fn) && !noLite && !!(window.CBT_CONFIG || {}).MEDIA_URL;
  async function pic(rpc, h) {
    const key = location.origin + '/__media/p/' + h;
    if (mem.has(key)) return mem.get(key);
    if (busy.has(key)) return busy.get(key);
    const job = (async () => {
      const c = await open();
      try { const hit = c && await c.match(key); if (hit) { const d = await hit.text(); if (PIC.test(d)) return d } } catch (e) {}
      let d = await fromCdn('/p/' + h, 20000);
      if (!d) { let r = null; try { r = await rpc('cbt_pic', { p_h: h }, true) } catch (e) {} d = r && r.ok && PIC.test(r.data || '') ? r.data : '' }
      if (d && c) try { await c.put(key, new Response(d, { headers: { 'Content-Type': 'text/plain' } })) } catch (e) {}
      return d;
    })().then(d => { if (d) mem.set(key, d); return d }).finally(() => busy.delete(key));
    busy.set(key, job);
    return job;
  }
  function codes(x, out) {
    if (typeof x === 'string') { const m = CODE.exec(x); if (m) out.add(m[1]) }
    else if (x && typeof x === 'object') for (const k in x) codes(x[k], out);
    return out;
  }
  function putBack(x, got) {
    if (typeof x === 'string') { const m = CODE.exec(x); return m ? got[m[1]] : x }
    if (x && typeof x === 'object') for (const k in x) x[k] = putBack(x[k], got);
    return x;
  }
  // ---------- v155: a part the phone already has is not sent again ----------
  // The list of tests, the questions of a test and the solutions of a result are kept on this phone with a fingerprint. The next
  // call sends the fingerprints (p_have); the server checks the sign-in as always and leaves out every part that did not change.
  const PARTS = { cbt_catalog: ['series', 'folders', 'tests', 'results', 'pending', 'bookmarks'], cbt_start: ['questions'], cbt_review: ['review'] };
  const ANS = 'cbt-media-ans-v1', noPart = new Set();
  const ansKey = (fn, a, k) => location.origin + '/__media/a/' + [fn, a.p_mobile, a.p_test || a.p_result || '-', k].map(x => encodeURIComponent(String(x))).join('/');
  const partOf = (fn, r) => fn === 'cbt_start' ? r.test : r;
  async function parts(rpc, fn, a) {
    let c = null; const have = {}, old = {};
    try { c = await caches.open(ANS) } catch (e) {}
    if (c) await Promise.all(PARTS[fn].map(async k => { try { const h = await c.match(ansKey(fn, a, k)), d = h && await h.json(); if (d && d.h) { have[k] = d.h; old[k] = d.v } } catch (e) {} }));
    const r = await rpc('cbt_lite', { p_fn: fn, p_args: Object.assign({}, a, { p_have: have }) }, true);
    if (!r || !r.ok || !r.hv) return r;   // an error, or v155 is not installed yet: the full answer
    const b = partOf(fn, r);
    for (const k in r.hv) {
      if (k in b) { if (c) try { await c.put(ansKey(fn, a, k), new Response(JSON.stringify({ h: r.hv[k], v: b[k] }))) } catch (e) {} }
      else if (have[k] === r.hv[k]) b[k] = old[k];
      else return rpc('cbt_lite', { p_fn: fn, p_args: a }, true);
    }
    delete r.hv; return r;
  }
  const forget = () => { try { return caches.delete(ANS).catch(() => {}) } catch (e) {} };

  // rpc: the page's plain server call; args: complete (with the sign-in)
  async function heavy(rpc, fn, args) {
    if (!heavyOn(fn)) return rpc(fn, args, true);
    const r = PARTS[fn] ? await parts(rpc, fn, args || {}) : await rpc('cbt_lite', { p_fn: fn, p_args: args || {} }, true);
    if (fn === 'cbt_catalog' && r && r.error === 'fn') { noPart.add(fn); return rpc(fn, args, true) }   // before v155
    if (r && r.ok === false && (r.status === 404 || r.error === 'missing' || r.error === 'fn')) { noLite = true; return rpc(fn, args, true) }
    if (!r || !r.ok) return r;
    const list = [...codes(r, new Set())], got = {};
    let bad = false, i = 0;
    await Promise.all(Array.from({ length: Math.min(6, list.length) }, async () => {
      while (i < list.length && !bad) { const h = list[i++]; if (!(got[h] = await pic(rpc, h))) bad = true }
    }));
    return bad ? rpc(fn, args, true) : putBack(r, got);
  }

  // A light list (no pictures). The last good answer is kept in this phone (localStorage, a few KB) for a while, so opening
  // the page again does not ask the server; after that time it is asked again. If the server cannot be reached (weak
  // network, timeout, busy) the kept copy is shown. The OLD heavy list (all pictures, about 0.6 MB) is asked ONLY when the
  // light function is not installed on the server (404). Before this change any failure fetched the heavy list: that was
  // most of the egress.
  const KEEP = { cbt_store_lite: 600000, cbt_banners_lite: 1800000, cbt_store_look_lite: 1800000, cbt_store_reviews_lite: 1800000 };
  const kk = fn => 'cbt_lite_' + fn;
  function kept(fn, maxAge) {
    try {
      const c = JSON.parse(localStorage.getItem(kk(fn)) || 'null');
      if (c && c.r && c.r.ok && typeof c.t === 'number' && c.t <= Date.now() && (maxAge == null || Date.now() - c.t < maxAge)) return c.r;
    } catch (e) {}
    return null;
  }
  async function light(rpc, fn, old) {
    // ?fresh=1 on the page address (owner after a change) skips the kept copy
    const fresh = /[?&]fresh=1/.test(location.search) ? null : kept(fn, KEEP[fn]); if (fresh) return fresh;
    let r = null; try { r = await rpc(fn, {}, true) } catch (e) {}
    if (r && r.ok) { try { localStorage.setItem(kk(fn), JSON.stringify({ t: Date.now(), r })) } catch (e) {} return r }
    if (r && (r.error === 'missing' || r.status === 404)) return rpc(old, {}, true);   // not installed yet: the old list
    return kept(fn) || r || { ok: false, error: 'network' };   // any other failure: the last kept copy, never the heavy list
  }
  // the admin panel clears these after a store / banner change on this phone (cx/core.js clears keys that start with cbt_lite_)
  const drop = () => { try { Object.keys(localStorage).filter(k => k.startsWith('cbt_lite_')).forEach(k => localStorage.removeItem(k)) } catch (e) {} };

  window.cbtLite = {
    get, fill, drop, forget, heavy, heavyOn,
    // the store list without pictures (r.lite = true), for keeping in localStorage; pictures come with fill()
    storeData: rpc => light(rpc, 'cbt_store_lite', 'cbt_store'),
    async store(rpc) { const r = await light(rpc, 'cbt_store_lite', 'cbt_store'); if (r && r.ok) await fill(rpc, 'store', r.items, 'image'); return r },
    async banners(rpc) { const r = await light(rpc, 'cbt_banners_lite', 'cbt_banners'); if (r && r.ok) await fill(rpc, 'banner', r.items, 'img'); return r },
    // the reviews of every series without the students' profile photos (supabase_v133); each shown photo comes once per version
    async reviews(rpc) {
      const r = await light(rpc, 'cbt_store_reviews_lite', 'cbt_store_reviews');
      if (r && r.ok && r.lite) await Promise.all((r.items || []).map(it => fill(rpc, 'review', it && it.list, 'photo', 'photo_v')));
      return r;
    },
    async look(rpc) {
      const r = await light(rpc, 'cbt_store_look_lite', 'cbt_store_look');
      if (r && r.ok && r.poster_v && !r.poster) r.poster = await get(rpc, 'poster', '1', r.poster_v);
      return r;
    }
  };
})();
