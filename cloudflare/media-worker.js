/* aspiron-media: public pictures (store item, banner, store poster, shown review photo) from Cloudflare instead of Supabase.
   GET /m/<kind>/<id>/<version>  ->  the picture as "data:image/…" text, the same text public.cbt_media() gives.
   GET /p/<code>  ->  one picture or PDF of a test, review, cover, notice, schedule or demo (supabase_v143). The code is the md5
   of the picture, so it cannot be guessed; the app gets it only in an answer the student may see.
   Supabase is asked once; the answer is then kept in Workers KV (binding name: MEDIA). Free plan: at the daily limit the
   Worker stops answering (no bill) and media.js asks Supabase as before.
   Never add a way to list the codes, and never add question text, answers or student data.
   Set up: cloudflare/README.md. The key below is the public "publishable" key, the same as in config.js. */
const SUPABASE_URL = 'https://klvvhbqkhbdzysgpykpr.supabase.co';
const SUPABASE_KEY = 'sb_publishable_pt-b8kuOOsxyyAz277qsNA_q6e8D2G3';
const SITES = ['https://aspironeducation.com', 'https://www.aspironeducation.com'];
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const ROUTE = new RegExp(`^/m/(?:(store|banner|review)/(${UUID})|(poster)/(1))/([0-9a-f]{12})$`, 'i');
const CODE = /^\/p\/([0-9a-f]{32})$/;
const DAY = 86400;

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin') || '';
    const headers = { 'Vary': 'Origin', 'X-Content-Type-Options': 'nosniff', 'Content-Type': 'text/plain; charset=utf-8' };
    if (SITES.includes(origin)) headers['Access-Control-Allow-Origin'] = origin;
    const no = status => new Response('', { status, headers: { ...headers, 'Cache-Control': 'no-store' } });
    if (request.method !== 'GET') return no(405);
    const path = new URL(request.url).pathname, p = CODE.exec(path), m = p ? null : ROUTE.exec(path);
    if (!p && !m) return no(404);
    const kind = p ? 'p' : (m[1] || m[3]).toLowerCase(), id = p ? p[1] : (m[2] || m[4]).toLowerCase(), v = p ? '' : m[5].toLowerCase();
    // a review carries a student's photo: kept for a shorter time, so a removed one does not stay
    const keep = (kind === 'review' ? 7 : 30) * DAY;
    const ok = data => new Response(data, { headers: { ...headers, 'Cache-Control': `public, max-age=${keep}` } });
    const key = p ? `p/${id}` : `${kind}/${id}/${v}`;

    let data = null;
    try { data = await env.MEDIA.get(key); } catch (e) {}
    if (data) return ok(data);

    let j = null;
    try {
      const ask = (fn, body) => fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
        method: 'POST',
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      // cbt_media_v (v155) sends nothing for a made-up version; 404 = v155 is not installed yet
      let r = p ? await ask('cbt_pic', { p_h: id }) : await ask('cbt_media_v', { p_kind: kind, p_id: id, p_v: v });
      if (!p && r.status === 404) r = await ask('cbt_media', { p_kind: kind, p_id: id });
      if (r.ok) j = await r.json();
    } catch (e) {}
    // only the exact version asked for is given and kept: a made-up version code must not fill the store
    if (!j || !j.ok || (!p && j.v !== v) || typeof j.data !== 'string' || !(p ? /^data:(image\/|application\/pdf)/ : /^data:image\//).test(j.data)) return no(404);
    ctx.waitUntil(env.MEDIA.put(key, j.data, { expirationTtl: keep }).catch(() => {}));
    return ok(j.data);
  }
};
