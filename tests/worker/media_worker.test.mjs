// cloudflare/media-worker.js with a fake Workers KV and a fake Supabase. Run: node tests/worker/media_worker.test.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const src = readFileSync(new URL('../../cloudflare/media-worker.js', import.meta.url), 'utf8');
const worker = (await import('data:text/javascript,' + encodeURIComponent(src))).default;
const ID = 'cccccccc-0000-0000-0000-000000000001', V = 'abcdef012345', PIC = 'data:image/png;base64,AAAA';
const kv = new Map(); let asked = 0, down = false;
const env = { MEDIA: { get: async k => kv.get(k) ?? null, put: async (k, d) => { kv.set(k, d); } } };
globalThis.fetch = async () => { asked++; if (down) throw new Error('down'); return new Response(JSON.stringify({ ok: true, v: V, data: PIC })); };
const get = async (path, init) => {
  const waits = [];
  const r = await worker.fetch(new Request('https://w.example' + path, init), env, { waitUntil: p => waits.push(p) });
  await Promise.all(waits); return r;
};
const site = { headers: { Origin: 'https://aspironeducation.com' } };

let r = await get(`/m/store/${ID}/${V}`, site);
assert.equal(r.status, 200); assert.equal(await r.text(), PIC); assert.equal(asked, 1);
assert.equal(r.headers.get('access-control-allow-origin'), 'https://aspironeducation.com');
r = await get(`/m/store/${ID}/${V}`, site);
assert.equal(await r.text(), PIC); assert.equal(asked, 1, 'the second time Supabase is not asked');
down = true; assert.equal((await get(`/m/store/${ID}/${V}`)).status, 200, 'kept picture while Supabase is down'); down = false;
r = await get(`/m/store/${ID}/000000000000`);
assert.equal(r.status, 404); assert.equal(kv.size, 1, 'a wrong version is not kept');
assert.equal((await get(`/m/poster/1/${V}`)).status, 200);
for (const bad of [`/m/file/${ID}/${V}`, `/m/store/abc/${V}`, `/m/store/${ID}/xyz`, '/']) assert.equal((await get(bad)).status, 404, bad);
assert.equal((await get(`/m/store/${ID}/${V}`, { method: 'POST' })).status, 405);
r = await get(`/m/store/${ID}/${V}`, { headers: { Origin: 'https://evil.example' } });
assert.equal(r.headers.get('access-control-allow-origin'), null);
const H = 'a'.repeat(32); asked = 0;
globalThis.fetch = async (u, o) => { asked++; assert.match(String(u), /cbt_pic$/); return new Response(JSON.stringify(JSON.parse(o.body).p_h === H ? { ok: true, data: 'data:application/pdf;base64,AAAA' } : { ok: false })); };
assert.equal(await (await get('/p/' + H)).text(), 'data:application/pdf;base64,AAAA');
assert.equal((await get('/p/' + H)).status, 200); assert.equal(asked, 1, 'kept after the first time');
assert.equal((await get('/p/' + 'b'.repeat(32))).status, 404);
for (const bad of ['/p/', '/p/abc', '/p/' + H + 'a', '/p']) assert.equal((await get(bad)).status, 404, bad);
// v155: the version goes to the database; before v155 is installed (404) the old call is used
const calls = []; let has = true;
globalThis.fetch = async (u, o) => { const fn = String(u).split('/').pop(); calls.push([fn, JSON.parse(o.body)]);
  return fn === 'cbt_media_v' && !has ? new Response('{}', { status: 404 }) : new Response(JSON.stringify({ ok: true, v: V, data: PIC })); };
kv.clear(); assert.equal((await get(`/m/store/${ID}/${V}`)).status, 200);
assert.deepEqual(calls, [['cbt_media_v', { p_kind: 'store', p_id: ID, p_v: V }]]);
has = false; calls.length = 0; kv.clear(); assert.equal((await get(`/m/store/${ID}/${V}`)).status, 200);
assert.deepEqual(calls.map(c => c[0]), ['cbt_media_v', 'cbt_media']);
console.log('ALL PASSED');
