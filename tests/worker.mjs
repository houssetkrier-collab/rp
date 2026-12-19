import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import worker from '../page/_worker.js';
import { Bucket, Cache, FixedLengthStream, HTMLRewriter, context } from './platform.mjs';
import '../page/core.js';
const C = globalThis.RPCore;
globalThis.FixedLengthStream = FixedLengthStream;
globalThis.HTMLRewriter = HTMLRewriter;
globalThis.caches = { default: new Cache() };
const bucket = new Bucket(), ctx = context();
const adapter = await readFile(new URL('../page/adapter/rp-hub-v2.js', import.meta.url), 'utf8');
const env = { RP_SYNC_PASSWORD: 'test-password', RP_SYNC_R2: bucket, ASSETS: { async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === '/config.json') return Response.json({ adapter: { externalUrl: '' }, image: {} });
    return path === '/adapter/rp-hub-v2.js' ? new Response(adapter) : new Response('', { status: 404 });
} } };
const outbound = [];
const cdnScripts = '<script src="https://unpkg.com/vue@3/dist/vue.global.prod.js"></script><script src="https://cdn.jsdelivr.net/npm/dompurify@3.0.6/dist/purify.min.js"></script><script src="https://cdn.jsdelivr.net/npm/sortablejs@latest/Sortable.min.js"></script><script src="https://cdn.tailwindcss.com"></script>';
const authorHtml = '<html><head>' + cdnScripts + '<script src="vue.js"></script><link href="https://fonts.googleapis.com/css2?family=Inter"></head><body>author</body></html>';
const workshopHtml = '<html><head><script src="https://cdn.tailwindcss.com"></script><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/daisyui@4.7.2/dist/full.min.css"><script src="https://unpkg.com/vue@3/dist/vue.global.prod.js"></script><script src="https://cdn.jsdelivr.net/npm/localforage@1.10.0/dist/localforage.min.js"></script><script src="https://cdn.jsdelivr.net/npm/marked/marked.min.js"></script><script src="https://cdn.jsdelivr.net/npm/dompurify@3.0.6/dist/purify.min.js"></script></head><body>workshop</body></html>';
globalThis.fetch = async (input, init) => {
    outbound.push({ url: String(input), init });
    const path = new URL(String(input)).pathname.replace(/^\/RP-Hub\//, '');
    const html = path === 'character/index.html' || path === 'novel/index.html' ? workshopHtml : authorHtml;
    return new Response(html, { headers: { 'content-type': 'text/html' } });
};
const call = (path, init = {}, auth = true) => worker.fetch(new Request('https://test.local' + path, { ...init, headers: { ...(auth ? { 'x-rp-sync-password': 'test-password' } : {}), ...init.headers } }), env, ctx);
const post = body => call('/api/rp-sync', { method: 'POST', body: JSON.stringify(body) });
const bytes = await C.compress(new TextEncoder().encode('{"type":"localStorage","key":"rp_hub_test","value":"yes"}\n'));
const checksum = await C.hash(bytes);
const pack = { bucket: 'test', checksum, length: bytes.length, entries: 1 };
const root = { format: C.FORMAT, compression: 'gzip', version: 1, updatedAt: Date.now(), packs: [pack], totalBytes: bytes.length, entryCount: 1 };
root.checksum = await C.hash(C.checksumSource(root));
let checks = 0;
const check = (condition, label) => { assert.ok(condition, label); checks++; };
const passwordlessProxy = await worker.fetch(new Request('https://test.local/__h3/api/chat-proxy', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ endpoint: 'https://chat.example/v1/chat/completions', payload: { model: 'test' } })
}), {}, ctx);
check(passwordlessProxy.status === 403 && (await passwordlessProxy.json()).error.code === 'proxy_auth_required' && outbound.length === 0,
    'passwordless H3 chat proxy rejects requests before fetching upstream');
check((await call('/api/rp-sync', { method: 'POST', body: '{"action":"status"}' }, false)).status === 401, 'auth required');
const missing = await post({ action: 'commit', manifest: root });
check(missing.status === 409 && (await missing.json()).missing.includes(checksum), 'missing pack returned');
const path = '/api/rp-sync/pack?' + new URLSearchParams({ checksum, length: String(bytes.length), entries: '1' });
check((await call(path, { method: 'PUT', body: bytes })).status === 204, 'known-length upload');
check((await call(path, { method: 'PUT', body: bytes })).status === 204, 'conditional duplicate upload');
check((await post({ action: 'commit', manifest: root })).status === 200, 'commit');
check((await post({ action: 'commit', manifest: root })).status === 200, 'idempotent commit');
const download = await call('/api/rp-sync/pack?c=' + checksum);
check(download.headers.get('cache-control').startsWith('private'), 'private fresh download');
check(await C.hash(await download.arrayBuffer()) === checksum, 'download checksum');
await ctx.drain();
const cached = await call('/api/rp-sync/pack?c=' + checksum);
check(cached.headers.get('cache-control').startsWith('private'), 'private cache hit');
check((await call('/api/rp-sync/pack?c=' + checksum, {}, false)).status === 401, 'cache remains authenticated');
const wrong = new Uint8Array(bytes); wrong[0] ^= 1;
const wrongChecksum = await C.hash(wrong);
const wrongPath = '/api/rp-sync/pack?' + new URLSearchParams({ checksum: wrongChecksum, length: String(bytes.length + 1), entries: '1' });
check((await call(wrongPath, { method: 'PUT', body: wrong })).status === 409, 'length mismatch');
const storage = async (fresh = false) => (await call('/api/rp-storage' + (fresh ? '?fresh=1' : ''))).json();
const packKey = p => 'rp-sync/v2/packs/' + p.checksum + '.bin';
const historyVersions = result => result.history.map(h => h.version);
const status = async () => (await post({ action: 'status' })).json();
const commit = async (version, packs) => {
    const manifest = { ...root, version, packs, totalBytes: packs.reduce((sum, p) => sum + p.length, 0), entryCount: packs.length };
    manifest.checksum = await C.hash(C.checksumSource(manifest));
    const response = await post({ action: 'commit', manifest });
    assert.equal(response.status, 200);
    return response.json();
};
const added = await Promise.all(Array.from({ length: 9 }, async (_, i) => {
    const data = await C.compress(new TextEncoder().encode(String(i)));
    const p = { bucket: 'test-' + i, checksum: await C.hash(data), length: data.length, entries: 1 };
    await bucket.put(packKey(p), data);
    return p;
}));
const [b, shared, c, d, ...extraPacks] = added;
assert.deepEqual(historyVersions(await status()), []);
assert.deepEqual(historyVersions(await commit(2, [b, shared])), [1]);
assert.deepEqual(historyVersions(await commit(3, [pack])), [2, 1]);
const v4 = await commit(4, [c, shared, ...extraPacks]);
assert.deepEqual(historyVersions(v4), [3, 2], 'newest version of repeated content is kept');
assert.deepEqual(v4.history[0], { version: 3, updatedAt: root.updatedAt, totalBytes: root.totalBytes, entryCount: 1, checksum: root.checksum, packCount: 1 });
const orphan = 'rp-sync/v2/packs/' + 'f'.repeat(64) + '.bin';
await bucket.put(orphan, 'orphan');
for (const key of [orphan, packKey(pack), packKey(b), ...v4.manifest.packs.map(packKey)]) bucket.objects.get(key).uploaded = new Date(Date.now() - 7200000);
const beforeSweep = await storage();
assert.equal((await (await post({ action: 'sweep' })).json()).deleted, 1);
assert.equal((await storage()).totalBytes, beforeSweep.totalBytes - 'orphan'.length);
for (const p of [pack, ...v4.manifest.packs, b]) assert.ok(bucket.objects.has(packKey(p)), 'sweep preserves referenced packs');
const v5 = await commit(5, [d]);
assert.deepEqual(historyVersions(v5), [4, 3], 'history capped at two snapshots');
assert.ok(!bucket.objects.has(packKey(b)) && bucket.objects.has(packKey(shared)), 'commit reclaims only packs absent from all retained snapshots');
assert.equal((await post({ action: 'rollback', version: 2 })).status, 404);
await bucket.delete(packKey(pack));
const incomplete = await post({ action: 'rollback', version: 3 });
assert.equal(incomplete.status, 409);
assert.deepEqual((await incomplete.json()).missing, [checksum]);
assert.deepEqual(await status(), { ok: true, manifest: v5.manifest, history: v5.history });
await bucket.put(packKey(pack), bytes);
await storage(true);
const beforeRollback = bucket.calls.list;
const rolled = await (await post({ action: 'rollback', version: 3 })).json();
assert.ok(rolled.rolledBack);
assert.equal(rolled.manifest.version, 6);
assert.equal((await C.validateManifest(rolled.manifest)).checksum, root.checksum);
assert.equal(await C.hash(bucket.objects.get(packKey(pack)).bytes), checksum);
assert.deepEqual(historyVersions(rolled), [5, 4]);
assert.deepEqual(await status(), { ok: true, manifest: rolled.manifest, history: rolled.history });
await storage();
assert.equal(bucket.calls.list, beforeRollback + 4, 'rollback invalidates overview');
const listed = bucket.calls.list;
const byChecksum = await (await post({ action: 'rollback', checksum: v4.manifest.checksum })).json();
assert.equal(byChecksum.manifest.version, 7);
assert.equal(byChecksum.manifest.checksum, v4.manifest.checksum);
assert.equal(bucket.calls.list, listed + 1, 'rollback verifies larger pack sets via R2 list');
// P2-2: 回滚响应丢失后带 checksum 重试保持幂等，不报 404 且不重复涨版本号。
const retryRollback = await (await post({ action: 'rollback', version: 4, checksum: v4.manifest.checksum })).json();
assert.equal(retryRollback.ok, true);
assert.equal(retryRollback.rolledBack, true);
assert.equal(retryRollback.manifest.version, 7);
assert.equal(retryRollback.manifest.checksum, v4.manifest.checksum);
assert.equal(retryRollback.reclaimed, 0);

// P1-1: 历史写入失败不会留下已提交的根清单；并发提交不会把历史写丢。
{
    const raceBucket = new Bucket(), raceEnv = { RP_SYNC_PASSWORD: 'test-password', RP_SYNC_R2: raceBucket };
    const racePost = body => worker.fetch(new Request('https://test.local/api/rp-sync', { method: 'POST', headers: { 'x-rp-sync-password': 'test-password' }, body: JSON.stringify(body) }), raceEnv, context());
    const makePack = async text => {
        const data = await C.compress(new TextEncoder().encode(text));
        const p = { bucket: 'race-' + text, checksum: await C.hash(data), length: data.length, entries: 1 };
        await raceBucket.put(packKey(p), data);
        return p;
    };
    const [p1, p2, p3, p4] = await Promise.all(['r1', 'r2', 'r3', 'r4'].map(makePack));
    const makeRoot = async (version, packs) => {
        const m = { format: C.FORMAT, compression: 'gzip', version, updatedAt: Date.now() + version, packs, totalBytes: packs.reduce((s, p) => s + p.length, 0), entryCount: packs.length };
        m.checksum = await C.hash(C.checksumSource(m));
        return m;
    };
    assert.equal((await racePost({ action: 'commit', manifest: await makeRoot(1, [p1]) })).status, 200);
    // 注入历史写入失败：ROOT 不能先提交。
    const origPut = raceBucket.put.bind(raceBucket);
    let failHistory = true;
    raceBucket.put = async (key, value, opts) => {
        if (failHistory && key.startsWith('rp-sync/v2/history/')) { failHistory = false; throw new Error('history put failed'); }
        return origPut(key, value, opts);
    };
    const v2Manifest = await makeRoot(2, [p2]);
    assert.equal((await racePost({ action: 'commit', manifest: v2Manifest })).status, 500);
    assert.equal((await (await racePost({ action: 'status' })).json()).manifest.version, 1, 'failed history write leaves ROOT untouched');
    assert.equal((await racePost({ action: 'commit', manifest: v2Manifest })).status, 200);
    assert.deepEqual(historyVersions(await (await racePost({ action: 'status' })).json()), [1]);
    assert.equal((await racePost({ action: 'commit', manifest: await makeRoot(3, [p3]) })).status, 200);

    // P1-2: 淘汰 v1(p1) 的 v4 在删除 p1 前被暂停时，并发 v5 若试图复用 p1 必须被围栏拦截(409)，避免删掉活分片。
    let pauseDelete, deletePaused = new Promise(resolve => { pauseDelete = resolve; });
    let releaseDelete, deleteGate = new Promise(resolve => { releaseDelete = resolve; });
    const origDelete = raceBucket.delete.bind(raceBucket);
    raceBucket.delete = async keys => {
        const listKeys = Array.isArray(keys) ? keys : [keys];
        if (listKeys.includes(packKey(p1))) {
            pauseDelete();
            await deleteGate;
        }
        return origDelete(keys);
    };
    const v4Promise = racePost({ action: 'commit', manifest: await makeRoot(4, [p4]) });
    await deletePaused;
    const v5Reuse = await racePost({ action: 'commit', manifest: await makeRoot(5, [p1]) });
    assert.equal(v5Reuse.status, 409, 'concurrent commit reusing a retiring pack is fenced with 409');
    releaseDelete();
    assert.equal((await v4Promise).status, 200);
    assert.equal(raceBucket.objects.has(packKey(p1)), false, 'evicted pack p1 is deleted after v4 finishes');
    // 围栏解除后重试 v5：现在应报缺包 409 { missing: [p1] }，补传后可安全提交且分片完整。
    const v5Missing = await racePost({ action: 'commit', manifest: await makeRoot(5, [p1]) });
    assert.equal(v5Missing.status, 409);
    assert.deepEqual((await v5Missing.json()).missing, [p1.checksum]);
    raceBucket.delete = origDelete;
    raceBucket.put = origPut;
}

// P2-3: missingPacks 找齐即停，且超过 25 页列表上限时对少量剩余目标退回 head 而非无限翻页。
{
    assert.equal((await post({ action: 'rollback', version: 6 })).status, 200);
    const origList = bucket.list.bind(bucket);
    let pages = 0;
    const targets = v4.manifest.packs;
    bucket.list = async ({ prefix, cursor }) => {
        if (prefix !== 'rp-sync/v2/packs/') return origList({ prefix, cursor });
        pages++;
        if (pages === 1) {
            return { objects: targets.map(p => ({ key: packKey(p), size: p.length })), truncated: true, cursor: 'more-pages' };
        }
        throw new Error('should have stopped after finding all target packs on page 1');
    };
    try {
        const fast = await post({ action: 'rollback', checksum: v4.manifest.checksum });
        assert.equal(fast.status, 200);
        assert.equal(pages, 1, 'missingPacks stops listing once all targets are matched');
        assert.equal((await post({ action: 'rollback', version: 8 })).status, 200);
        // 晚出现的目标在 25 页空列表后由 head 核实，不撞 50 子请求上限。
        pages = 0;
        const headsBefore = bucket.calls.head;
        bucket.list = async ({ prefix, cursor }) => {
            if (prefix !== 'rp-sync/v2/packs/') return origList({ prefix, cursor });
            pages++;
            return { objects: [], truncated: true, cursor: 'page-' + pages };
        };
        const capped = await post({ action: 'rollback', checksum: v4.manifest.checksum });
        assert.equal(capped.status, 200);
        assert.equal(pages, 25, 'missingPacks caps listing at 25 pages');
        assert.equal(bucket.calls.head - headsBefore, targets.length, 'remaining <=12 packs verified via head');
    } finally { bucket.list = origList; }
}

// P2-9: 未绑定 R2 时 /image/api/library 返回 404 而非 500。
check((await worker.fetch(new Request('https://test.local/image/api/library', { headers: { 'x-rp-sync-password': 'test-password' } }), { RP_SYNC_PASSWORD: 'test-password' }, ctx)).status === 404, 'unbound R2 returns 404 for gallery library');

check((await call('/api/rp-storage', {}, false)).status === 401, 'storage overview requires password');
check((await call('/api/rp-storage', { method: 'POST' })).status === 405, 'storage overview is GET only');
await bucket.put('rp-h3/jobs/1/video.mp4', 'video');
await bucket.put('studio/owner/project/opaque-id', 'film');
await bucket.put('rp-h3/jobs/1/meta.json', '{}');
await bucket.put('rp-h3/jobs/0.1/video.mp4', 'extra');
await bucket.put('unrelated', 'outside the scanned prefixes');
const imageKey = 'rp-images/characters/test/' + 'a'.repeat(64);
await bucket.put(imageKey, new Uint8Array([1, 2, 3]), { httpMetadata: { contentType: 'image/png' } });
const image = await call('/image/api/image?key=' + imageKey, {}, false);
check(image.status === 200 && (await image.arrayBuffer()).byteLength === 3, 'gallery image reads without password (direct <img>)');
check((await call('/image/api/image?key=' + imageKey, { headers: { 'if-none-match': image.headers.get('etag') } })).status === 304, 'R2 conditional get');
const thumbPath = '/image/api/thumb?key=' + imageKey;
check((await call(thumbPath, { method: 'PUT', headers: { 'content-type': 'image/webp' }, body: new Uint8Array([4, 5]) }, false)).status === 401, 'thumbnail upload requires password');
const now = Date.now;
let time = now();
Date.now = () => time;
try {
    const overview = await storage();
    const syncBytes = [...bucket.objects.values()].filter(o => o.key.startsWith('rp-sync/v2/')).reduce((sum, o) => sum + o.bytes.length, 0);
    assert.deepEqual(overview, { ok: true, quotaBytes: 10 * 1024 ** 3, totalBytes: syncBytes + 19, totalHuman: ((syncBytes + 19) / 1024).toFixed(1) + ' KB', percent: 0, warning: false, truncated: false, breakdown: {
        sync: { bytes: syncBytes, human: (syncBytes / 1024).toFixed(1) + ' KB', count: added.length },
        images: { bytes: 3, human: '3 B', count: 1 },
        videos: { bytes: 16, human: '16 B', count: 1 }
    } });
    const lists = bucket.calls.list;
    await bucket.put('rp-h3/jobs/1/poster.webp', 'poster');
    time += 59999;
    assert.deepEqual(await storage(), overview);
    assert.equal(bucket.calls.list, lists);
    time++;
    assert.equal((await storage()).totalBytes, overview.totalBytes + 6);
    assert.equal(bucket.calls.list, lists + 4);
    await bucket.put('rp-h3/jobs/1/ctx.json', '{}');
    assert.equal((await storage(true)).totalBytes, overview.totalBytes + 8);
    assert.equal(bucket.calls.list, lists + 8);
} finally { Date.now = now; }
check((await call(thumbPath, { method: 'PUT', headers: { 'content-type': 'image/webp' }, body: new Uint8Array([4, 5]) })).status === 200, 'authenticated thumbnail upload');
assert.deepEqual((await storage()).breakdown.images, { bytes: 5, human: '5 B', count: 1 }, 'thumbnail upload invalidates overview');
check((await call(thumbPath, {}, false)).status === 200, 'thumbnail reads without password');
// 免费版每请求 50 个子请求上限（R2 操作计入）：一批 15 张 × 3 操作 + list 才稳在限内。
check((await call('/image/api/delete', { method: 'POST', body: JSON.stringify({ keys: Array.from({ length: 16 }, () => imageKey) }) })).status === 400, 'delete batch above 15 is rejected to stay under the free-plan subrequest cap');
const deleteKeys = [imageKey, 'rp-images/thumbs/test/' + 'a'.repeat(64) + '.webp'];
bucket.faults.set('delete:' + deleteKeys.join(','), new Error('injected physical delete failure'));
const removed = await (await call('/image/api/delete', { method: 'POST', body: JSON.stringify({ keys: [imageKey] }) })).json();
check(removed.acceptedKeys.includes(imageKey) && removed.pendingCleanup.includes(imageKey), 'tombstone success reported despite physical deletion failure');
assert.equal((await storage()).breakdown.images.bytes, 6, 'tombstone write invalidates overview despite failed physical delete');
const bucketList = bucket.list;
const scans = [];
bucket.list = async ({ prefix, cursor, limit }) => {
    scans.push(prefix);
    assert.equal(limit, 1000);
    return { objects: [{ key: prefix + '1/video.mp4', size: prefix === 'rp-h3/jobs/' ? 1024 ** 3 : 0 }], truncated: true, cursor: String(Number(cursor || 0) + 1) };
};
try {
    const capped = await storage(true);
    assert.equal(capped.truncated, true);
    assert.equal(capped.warning, true);
    assert.equal(capped.percent, 80);
    assert.equal(capped.totalHuman, '8.0 GB');
    assert.deepEqual(scans, ['rp-sync/v2/', 'rp-images/', 'rp-h3/jobs/', 'studio/'].flatMap(prefix => Array(8).fill(prefix)));
} finally { bucket.list = bucketList; }
const afterDelete = await call('/image/api/image?key=' + imageKey, {}, false);
check(afterDelete.headers.get('content-type').includes('svg'), 'deleted original is hidden');
check((await call(thumbPath, {}, false)).status === 404, 'deleted thumbnail is hidden');
check((await (await call('/image/api/library')).json()).characters.length === 0, 'library hides tombstoned objects');
check((await call('/image/api/library', {}, false)).status === 401, 'library listing requires password');
check((await call(thumbPath, { method: 'PUT', headers: { 'content-type': 'image/webp' }, body: new Uint8Array([4, 5]) })).status === 404, 'deleted image rejects thumbnail backfill');
const home = await call('/');
const html = await home.text();
check(html.indexOf('/client.js') < html.indexOf('src="/cdn/unpkg.com/vue@3'), 'tracker before author');
check(html.includes("Object.defineProperty(window, 'Vue'"), 'late Vue installation');
check(html.includes(adapter.replace(/<\/script/gi, '<\\/script')), 'HTML injection preserves adapter source exactly');
check(html.includes('<link rel="icon" href="data:image/svg+xml'), 'favicon inlined on home');
// CDN 白名单代理：jsdelivr 间歇 RST 不再杀死 Vue 挂载（白屏根因）。改写为同源 /cdn/，
// 回源走 Worker 出站（Cloudflare 骨干到 CDN 不经本地网络），边缘缓存吸收重复拉取。
check(html.includes('<script src="/cdn/unpkg.com/vue@3/dist/vue.global.prod.js">'), 'vue src rewritten to same-origin /cdn/');
check(html.includes('<script src="/cdn/cdn.jsdelivr.net/npm/dompurify@3.0.6/dist/purify.min.js">'), 'purify src rewritten to same-origin /cdn/');
check(html.includes('<script src="/cdn/cdn.jsdelivr.net/npm/sortablejs@latest/Sortable.min.js">'), 'sortable src rewritten to same-origin /cdn/');
check(html.includes('<script src="/cdn/cdn.tailwindcss.com/">'), 'tailwind src rewritten to same-origin /cdn/');
check(html.includes('https://fonts.googleapis.com'), 'non-script CDN links untouched');
check(!outbound.some(({ url }) => url.startsWith('https://cdn.jsdelivr.net')), 'html render itself never fetches CDN');
await ctx.drain();
const beforeVanilla = outbound.length;
const vanilla = await call('/?vanilla=1');
const vanillaHtml = await vanilla.text();
check(vanilla.headers.get('cache-control') === 'no-store', 'vanilla HTML is not stored by the browser');
check(!/\/(?:core|client|images|sync|h3-video)\.js|RPHubExternal|rel="icon"/.test(vanillaHtml), 'vanilla skips all extension injection');
check(vanillaHtml.includes('src="/cdn/unpkg.com/vue@3/dist/vue.global.prod.js"'), 'vanilla keeps CDN rewriting');
check(outbound.length === beforeVanilla, 'vanilla reuses the raw author cache entry');
// 工坊页：注入仍只限主页（那边没有聊天数据），但 CDN 改写必须覆盖——jsdelivr RST 在
// /character、/novel 同样白屏。stylesheet link 也要改写（daisyui 同在 jsdelivr）。
const workshop = await (await call('/character')).text();
check(!workshop.includes('/client.js') && !workshop.includes('/core.js'), 'workshop page keeps author app untouched (no injection)');
check(!workshop.includes('https://cdn.jsdelivr.net') && !workshop.includes('https://unpkg.com') && !workshop.includes('https://cdn.tailwindcss.com'), 'workshop page has zero absolute CDN refs');
check(workshop.includes('<script src="/cdn/unpkg.com/vue@3/dist/vue.global.prod.js">'), 'workshop vue rewritten');
check(workshop.includes('<link rel="stylesheet" href="/cdn/cdn.jsdelivr.net/npm/daisyui@4.7.2/dist/full.min.css">'), 'workshop stylesheet rewritten');
check(workshop.includes('<script src="/cdn/cdn.jsdelivr.net/npm/localforage@1.10.0/dist/localforage.min.js">'), 'workshop localforage rewritten');
check(workshop.includes('<script src="/cdn/cdn.jsdelivr.net/npm/marked/marked.min.js">'), 'workshop marked rewritten');
check(!workshop.includes('rel="icon"'), 'favicon only on home');
const cdnRes = await call('/cdn/cdn.jsdelivr.net/npm/dompurify@3.0.6/dist/purify.min.js');
await ctx.drain(); // 等边缘缓存 put 落盘，下一次请求才可能命中。
check(cdnRes.status === 200, 'cdn passthrough fetches whitelisted host');
check(outbound.at(-1).url === 'https://cdn.jsdelivr.net/npm/dompurify@3.0.6/dist/purify.min.js', 'cdn route maps to whitelisted upstream');
check(cdnRes.headers.get('cache-control') === 'public, max-age=86400', 'cdn floating version cached 24h');
const cdnHit = await call('/cdn/cdn.jsdelivr.net/npm/dompurify@3.0.6/dist/purify.min.js');
check(cdnHit.headers.get('cache-control') === 'public, max-age=86400' && outbound.filter(({ url }) => url === 'https://cdn.jsdelivr.net/npm/dompurify@3.0.6/dist/purify.min.js').length === 1, 'cdn edge cache absorbs repeat fetch');
check((await call('/cdn/evil.github.com/x.js')).status === 404, 'cdn route rejects non-whitelisted hosts');
check((await call('/cdn/cdn.jsdelivr.net/npm/dompurify@3.0.6/dist/purify.min.js', { method: 'POST' })).status === 405, 'cdn route is GET/HEAD only');
const tailwindRes = await call('/cdn/cdn.tailwindcss.com');
check(tailwindRes.headers.get('cache-control') === 'public, max-age=300', 'tailwind dynamic JIT cached 5min');
await call('/head-only.js', { method: 'HEAD' });
check(outbound.at(-1).init.method === 'HEAD', 'proxy forwards HEAD without downloading the body');
await ctx.drain();
const started = performance.now();
for (let i = 0; i < 100; i++) await post({ action: 'status' });
console.log(JSON.stringify({ checks, status100WallMs: Math.round((performance.now() - started) * 100) / 100, r2: bucket.calls, outbound: outbound.length, note: 'Local wall time includes simulator work; not Cloudflare CPU.' }));
