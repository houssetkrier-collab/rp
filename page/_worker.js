// Pages 单文件入口：正文直通，计算留给浏览器；无 KV。
const AUTHOR = 'https://sta1n156.github.io/RP-Hub/';
// 头部超时掐死连不上的源站；正文空闲超时只盯"停止吐字节"，慢线路长正文不断流。
const AUTHOR_HEADER_TIMEOUT = 8000, AUTHOR_BODY_IDLE_TIMEOUT = 30000;
const ROOT = 'rp-sync/v2/manifest.json';
const PACKS = 'rp-sync/v2/packs/';
const HISTORY = 'rp-sync/v2/history.json';
const HISTORY_DIR = 'rp-sync/v2/history/';
const MAX_HISTORY = 2;
const RETIRE_GRACE_MS = 5 * 60 * 1000;
const FORMAT = 'rp-sync-manifest-v2';
const IMAGE = 'rp-images/characters/';
const TOMBS = 'rp-images/_deleted/';
const THUMBS = 'rp-images/thumbs/';
// 作者页硬编码境外 CDN；jsdelivr 被间歇 RST 时 DOMPurify 缺失直接杀死 Vue 挂载（白屏）。
// 白名单主机代取 + 边缘长缓存（浮动版本 24h、tailwind JIT 5min）；按主机路由而非透传任意
// 主机，避免成为开放代理。
const CDN_HOSTS = { 'cdn.jsdelivr.net': 86400, 'unpkg.com': 86400, 'cdn.tailwindcss.com': 300 };
const PARAMS = ['tag', 'model', 'artist', 'size', 'steps', 'scale', 'cfg', 'sampler', 'negative', 'nocache', 'noise_schedule'];
const encoder = new TextEncoder();
const stateByEnv = new WeakMap();
const failure = (message, status = 400, extra = {}) => Object.assign(new Error(message), { status, ...extra });
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
function formatBytes(bytes) {
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let value = Math.max(0, Number(bytes) || 0), index = 0;
    while (value >= 1024 && index < units.length - 1) { value /= 1024; index++; }
    return value.toFixed(index === 0 ? 0 : 1) + ' ' + units[index];
}
const hash = async text => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', typeof text === 'string' ? encoder.encode(text) : text)), b => b.toString(16).padStart(2, '0')).join('');
function equalSecret(a, b) {
    const ab = encoder.encode(a), bb = encoder.encode(b);
    let diff = ab.length ^ bb.length;
    const len = Math.max(ab.length, bb.length);
    for (let i = 0; i < len; i++) diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
    return diff === 0;
}
const authorized = (request, env) => {
    const pass = String(env.RP_SYNC_PASSWORD || '').trim();
    if (!pass) return true;
    const provided = String(request.headers.get('x-rp-sync-password') || '').trim();
    return Boolean(provided) && equalSecret(provided, pass);
};
const background = (ctx, promise) => ctx.waitUntil(Promise.resolve(promise).catch(() => {}));
function state(env) {
    if (!stateByEnv.has(env)) stateByEnv.set(env, { config: null, adapter: null, models: new Map(), h3Presets: new Map(), h3Persisting: new Set(), h3ArchiveErrors: new Map(), configSaved: null, adapterSaved: null, storage: null });
    return stateByEnv.get(env);
}
async function read(message, limit, text = false) {
    const reader = message.body?.getReader();
    if (!reader) return text ? '' : new Uint8Array();
    const chunks = [];
    let size = 0;
    try {
        if (Number(message.headers?.get('content-length') ?? message.size) > limit) throw failure('正文超过大小上限。', 413);
        for (;;) {
            const item = await reader.read();
            if (item.done) break;
            size += item.value.byteLength;
            if (size > limit) throw failure('正文超过大小上限。', 413);
            chunks.push(item.value);
        }
        const bytes = new Uint8Array(size);
        let offset = 0;
        for (const part of chunks) { bytes.set(part, offset); offset += part.byteLength; }
        return text ? new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '') : bytes;
    } catch (e) { void reader.cancel().catch(() => {}); throw e; }
    finally { reader.releaseLock(); }
}
async function readJson(message, limit = 1024 ** 2) {
    const text = await read(message, limit, true);
    try { return JSON.parse(text); } catch { throw failure('JSON 正文无效。'); }
}
async function pool(items, limit, fn) {
    let next = 0, error;
    const results = [];
    await Promise.all(Array.from({ length: Math.min(items.length, limit) }, async () => {
        while (next < items.length && !error) {
            const i = next++;
            try { results[i] = await fn(items[i]); } catch (e) { error ||= e; }
        }
    }));
    if (error) throw error;
    return results;
}
async function asset(env, path) {
    return env.ASSETS.fetch(new Request('https://assets.local' + path));
}
async function config(env, ctx) {
    const s = state(env);
    if (s.config?.until > Date.now()) return s.config.value;
    const loading = (async () => {
        let value;
        try {
            const response = await asset(env, '/config.json');
            if (!response.ok) throw failure('配置缺失。');
            value = await readJson(response, 65536);
        } catch {
            const saved = await env.RP_SYNC_R2?.get('rp-adapter/last-good-config-v2.json');
            value = saved ? await readJson(saved, 65536) : { adapter: { externalUrl: '' }, image: { ynai: null } };
        }
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw failure('配置格式无效。', 503);
        const serialized = JSON.stringify(value);
        if (env.RP_SYNC_R2 && s.configSaved !== serialized) background(ctx, env.RP_SYNC_R2.put('rp-adapter/last-good-config-v2.json', serialized).then(() => { s.configSaved = serialized; }));
        return value;
    })();
    s.config = { value: loading, until: Date.now() + 30000 };
    try { return await loading; } catch (e) { s.config = null; throw e; }
}
async function adapter(env, ctx) {
    const cfg = await config(env, ctx);
    const url = String(env.RPHUB_ADAPTER_URL || cfg.adapter?.externalUrl || '').trim();
    const s = state(env);
    if (s.adapter?.url === url && s.adapter.until > Date.now()) return s.adapter.value;
    const loading = (async () => {
        const sources = [
            ...(url ? [['external', () => fetch(url, { signal: AbortSignal.timeout(10000) })]] : []),
            ['bundled', () => asset(env, '/adapter/rp-hub-v2.js')],
            ['last-good', () => env.RP_SYNC_R2?.get('rp-adapter/last-good-script-v2.js')]
        ];
        for (const [origin, get] of sources) {
            try {
                const response = await get();
                if (!response || response.ok === false) continue;
                const source = await read(response, 512 * 1024, true);
                if (!source.trim() || !source.includes('RPHubExternal')) continue;
                const value = { origin, source, sha256: await hash(source), bytes: encoder.encode(source).length };
                if (origin !== 'last-good' && env.RP_SYNC_R2 && s.adapterSaved !== source) background(ctx, env.RP_SYNC_R2.put('rp-adapter/last-good-script-v2.js', source).then(() => { s.adapterSaved = source; }));
                return value;
            } catch { /* 下一来源 */ }
        }
        return null;
    })();
    s.adapter = { url, value: loading, until: Date.now() + 30000 };
    const value = await loading;
    if (!value) s.adapter.until = Date.now() + 5000;
    return value;
}
function manifestSource(m) { return JSON.stringify([FORMAT, m.compression, m.totalBytes, m.entryCount, m.packs.map(p => [p.bucket, p.checksum, p.length, p.entries])]); }
function normalizeManifest(m) {
    if (!m || m.format !== FORMAT || m.compression !== 'gzip' || !Number.isSafeInteger(m.version) || m.version < 1 || !Number.isFinite(m.updatedAt) || m.updatedAt <= 0 || !Array.isArray(m.packs) || m.packs.length > 4096) throw failure('同步清单格式无效。', 409);
    let total = 0, entries = 0;
    const seen = new Set();
    const packs = m.packs.map(p => {
        if (typeof p.bucket !== 'string' || !p.bucket || p.bucket.length > 4000 || !/^[a-f0-9]{64}$/.test(p.checksum) || seen.has(p.checksum) || !Number.isSafeInteger(p.length) || p.length < 1 || p.length > 6 * 1024 ** 2 || !Number.isSafeInteger(p.entries) || p.entries < 0 || p.entries > 512) throw failure('同步分片清单无效。', 409);
        seen.add(p.checksum); total += p.length; entries += p.entries;
        return { bucket: p.bucket, checksum: p.checksum, length: p.length, entries: p.entries };
    });
    if (total !== m.totalBytes || entries !== m.entryCount || total > 2 * 1024 ** 3 || entries > 10000000 || !/^[a-f0-9]{64}$/.test(m.checksum)) throw failure('同步清单合计无效。', 409);
    return { format: FORMAT, compression: 'gzip', version: m.version, updatedAt: m.updatedAt, totalBytes: total, entryCount: entries, packs, checksum: m.checksum };
}
async function current(bucket) {
    const object = await bucket.get(ROOT);
    if (!object) return { root: null, etag: null, historyKey: null, hasHistoryMeta: false };
    const hasHistoryMeta = typeof object.customMetadata?.history === 'string';
    const ref = hasHistoryMeta ? object.customMetadata.history : '';
    const historyKey = /^[a-f0-9]{64}$/.test(ref) ? HISTORY_DIR + ref + '.json' : null;
    return { root: normalizeManifest(await readJson(object)), etag: object.etag, historyKey, hasHistoryMeta };
}
async function readHistoryState(bucket, currentInfo = null) {
    const info = currentInfo || await current(bucket);
    if (!info.root) return { snapshots: [], retiring: [] };
    let key;
    if (info.hasHistoryMeta) {
        if (!info.historyKey) return { snapshots: [], retiring: [] };
        key = info.historyKey;
    } else {
        key = HISTORY;
    }
    const object = await bucket.get(key);
    if (!object) return { snapshots: [], retiring: [] };
    const value = await readJson(object, MAX_HISTORY * 1024 ** 2 + 262144);
    if (!Array.isArray(value?.snapshots)) throw failure('同步历史清单格式无效。', 409);
    const retiring = Array.isArray(value.retiring)
        ? value.retiring.filter(item => item && typeof item.key === 'string' && item.key.startsWith(PACKS) && Number.isFinite(item.since)).map(item => ({ key: item.key, since: item.since }))
        : [];
    return { snapshots: value.snapshots.map(normalizeManifest), retiring };
}
function summarizeHistory(list) {
    return list.map(({ version, updatedAt, totalBytes, entryCount, checksum, packs }) => ({ version, updatedAt, totalBytes, entryCount, checksum, packCount: packs.length }));
}
function activePackKeys(root, historyList) {
    const keys = new Set();
    for (const manifest of root ? [root, ...historyList] : historyList) {
        for (const p of manifest.packs) keys.add(PACKS + p.checksum + '.bin');
    }
    return keys;
}
function assertNotRetiring(manifest, retiring) {
    if (!retiring.length) return;
    const fenced = new Set(retiring.map(item => item.key));
    if (manifest.packs.some(p => fenced.has(PACKS + p.checksum + '.bin'))) {
        throw failure('云端正在清理旧分片，请稍后重试。', 409);
    }
}
async function list(bucket, prefix, cursor, limit = 1000) {
    const page = await bucket.list({ prefix, cursor: cursor || undefined, limit });
    if (page.truncated && (!page.cursor || page.cursor === cursor)) throw failure('存储列表无法继续，请重试。', 503);
    return page;
}
async function remove(bucket, keys) {
    for (let i = 0; i < keys.length; i += 1000) await bucket.delete(keys.slice(i, i + 1000));
}
async function missingPacks(bucket, packs) {
    if (!packs.length) return [];
    const expected = new Map(packs.map(p => [p.checksum, p.length]));
    const matched = new Set();
    if (packs.length <= 6) {
        await pool(packs, 6, async p => {
            const head = await bucket.head(PACKS + p.checksum + '.bin');
            if (head?.size === p.length) matched.add(p.checksum);
        });
        return packs.filter(p => !matched.has(p.checksum)).map(p => p.checksum);
    }
    let cursor;
    for (let pageIndex = 0; pageIndex < 25; pageIndex++) {
        const page = await list(bucket, PACKS, cursor);
        for (const object of page.objects) {
            const checksum = object.key.slice(PACKS.length, -4);
            if (expected.get(checksum) === object.size) matched.add(checksum);
        }
        if (matched.size === expected.size) return [];
        cursor = page.truncated ? page.cursor : null;
        if (!cursor) break;
    }
    const remaining = packs.filter(p => !matched.has(p.checksum));
    if (!cursor) return remaining.map(p => p.checksum);
    // 免费版每请求 50 子请求上限：列表封顶 25 页，剩余少量未命中分片直接 head 核实。
    if (remaining.length <= 12) {
        await pool(remaining, 6, async p => {
            const head = await bucket.head(PACKS + p.checksum + '.bin');
            if (head?.size === p.length) matched.add(p.checksum);
        });
        return remaining.filter(p => !matched.has(p.checksum)).map(p => p.checksum);
    }
    throw failure('云端分片过多，请先清理孤儿分片后重试。', 503);
}
async function writeImmutableHistory(bucket, snapshots, retiring) {
    if (!snapshots.length && !retiring.length) return '';
    const serialized = JSON.stringify(retiring.length ? { snapshots, retiring } : { snapshots });
    const ref = await hash(serialized);
    await bucket.put(HISTORY_DIR + ref + '.json', serialized, {
        onlyIf: { etagDoesNotMatch: '*' },
        httpMetadata: { contentType: 'application/json' }
    });
    return ref;
}
async function replaceRoot(bucket, previous, root, prevState, nextSnapshots, env) {
    const now = Date.now();
    const active = activePackKeys(root, nextSnapshots);
    const prevRetiring = prevState.retiring || [];
    const newlyEvicted = [...activePackKeys(previous.root, prevState.snapshots)].filter(key => !active.has(key));
    const expiredRetiring = prevRetiring.filter(item => !active.has(item.key) && now - item.since >= RETIRE_GRACE_MS).map(item => item.key);
    const toDelete = [...new Set([...newlyEvicted, ...expiredRetiring])];
    const toDeleteSet = new Set(toDelete);
    const stillPending = prevRetiring.filter(item => !active.has(item.key) && !toDeleteSet.has(item.key));
    const fencedRetiring = [...stillPending, ...toDelete.map(key => ({ key, since: now }))];

    // 先写不可变历史与回收围栏，再通过单次 CAS 把 ROOT 与其历史指针原子发布。
    const fencedRef = await writeImmutableHistory(bucket, nextSnapshots, fencedRetiring);
    const written = await bucket.put(ROOT, JSON.stringify(root), {
        onlyIf: previous.etag ? { etagMatches: previous.etag } : { etagDoesNotMatch: '*' },
        customMetadata: { history: fencedRef },
        httpMetadata: { contentType: 'application/json' }
    });
    if (!written) throw failure('云端版本已变化，请重新上传。', 409);
    state(env).storage = null;
    if (!toDelete.length) return 0;

    let reclaimed = 0;
    try {
        await remove(bucket, toDelete);
    } catch {
        return toDelete.length;
    }

    // 物理删除完成后尝试 CAS 解除围栏；若并发提交已推进 ROOT（其受围栏约束必不引用待删分片），交由后续清理解除。
    try {
        const clearRef = await writeImmutableHistory(bucket, nextSnapshots, stillPending);
        await bucket.put(ROOT, JSON.stringify(root), {
            onlyIf: { etagMatches: written.etag },
            customMetadata: { history: clearRef },
            httpMetadata: { contentType: 'application/json' }
        });
    } catch { /* 分片已删且围栏仍在，交由下一次提交或 sweep 收尾 */ }
    state(env).storage = null;
    return reclaimed;
}
async function commit(bucket, incoming, env) {
    const root = normalizeManifest(incoming);
    if (await hash(manifestSource(root)) !== root.checksum) throw failure('同步清单校验失败。', 409);
    const previous = await current(bucket);
    if (previous.root?.checksum === root.checksum) return json({ ok: true, committed: true, manifest: previous.root, reclaimed: 0, history: summarizeHistory((await readHistoryState(bucket, previous)).snapshots) });
    if (previous.root && root.version !== previous.root.version + 1 || !previous.root && root.version !== 1) throw failure('云端版本已变化，请重新上传。', 409, { currentVersion: previous.root?.version || 0 });
    const prevState = previous.root ? await readHistoryState(bucket, previous) : { snapshots: [], retiring: [] };
    assertNotRetiring(root, prevState.retiring);
    // 已提交且元数据相同的不可变包不必重新 list；只核实本次新增包。
    const known = new Map((previous.root?.packs || []).map(p => [p.checksum, p]));
    const changed = root.packs.filter(p => { const old = known.get(p.checksum); return !old || old.length !== p.length || old.entries !== p.entries; });
    const missing = await missingPacks(bucket, changed);
    if (missing.length) throw failure('云端缺少分片，请补传。', 409, { missing });
    const nextHistory = previous.root ? [previous.root, ...prevState.snapshots.filter(h => h.checksum !== previous.root.checksum)].slice(0, MAX_HISTORY) : [];
    const reclaimed = await replaceRoot(bucket, previous, root, prevState, nextHistory, env);
    return json({ ok: true, committed: true, manifest: root, reclaimed, history: summarizeHistory(nextHistory) });
}
async function rollback(bucket, { version, checksum }, env) {
    const hasVersion = version !== undefined;
    const hasChecksum = checksum !== undefined;
    if ((!hasVersion && !hasChecksum) ||
        (hasVersion && (!Number.isSafeInteger(version) || version < 1)) ||
        (hasChecksum && (typeof checksum !== 'string' || !/^[a-f0-9]{64}$/i.test(checksum)))) {
        throw failure('历史版本或校验码无效。');
    }
    const expectedChecksum = hasChecksum ? checksum.toLowerCase() : null;
    const previous = await current(bucket);
    const prevState = await readHistoryState(bucket, previous);
    const prevHistory = prevState.snapshots;
    const target = prevHistory.find(h => hasVersion
        ? h.version === version && (!expectedChecksum || h.checksum === expectedChecksum)
        : h.checksum === expectedChecksum);
    if (!target) {
        if (expectedChecksum && previous.root?.checksum === expectedChecksum) {
            return json({ ok: true, rolledBack: true, manifest: previous.root, history: summarizeHistory(prevHistory), reclaimed: 0 });
        }
        throw failure('未找到对应的历史版本。', 404);
    }
    assertNotRetiring(target, prevState.retiring);
    const missing = await missingPacks(bucket, target.packs);
    if (missing.length) throw failure('该历史版本缺少分片，无法回滚。', 409, { missing });
    const restoredRoot = { ...target, version: (previous.root?.version || 0) + 1, updatedAt: Date.now() };
    const nextHistory = prevHistory.filter(h => h.checksum !== target.checksum && h.checksum !== previous.root?.checksum);
    if (previous.root && previous.root.checksum !== target.checksum) nextHistory.unshift(previous.root);
    nextHistory.splice(MAX_HISTORY);
    const reclaimed = await replaceRoot(bucket, previous, restoredRoot, prevState, nextHistory, env);
    return json({ ok: true, rolledBack: true, manifest: restoredRoot, history: summarizeHistory(nextHistory), reclaimed });
}
async function sync(request, env, ctx, url) {
    if (url.pathname === '/api/rp-sync') {
        if (request.method !== 'POST') throw failure('Method not allowed.', 405);
        const body = await readJson(request);
        if (body?.action === 'auth-status') return json({ ok: true, authRequired: Boolean(env.RP_SYNC_PASSWORD), authenticated: authorized(request, env) });
        if (!authorized(request, env)) throw failure('Sync password required.', 401);
        const bucket = env.RP_SYNC_R2;
        if (body?.action === 'status') {
            const previous = await current(bucket);
            const { snapshots } = await readHistoryState(bucket, previous);
            return json({ ok: true, manifest: previous.root, history: summarizeHistory(snapshots) });
        }
        if (body?.action === 'commit') return commit(bucket, body.manifest, env);
        if (body?.action === 'rollback') return rollback(bucket, body, env);
        if (body?.action === 'sweep') {
            const previous = await current(bucket);
            const prevState = await readHistoryState(bucket, previous);
            const referenced = activePackKeys(previous.root, prevState.snapshots);
            const now = Date.now();
            const expiredRetiring = prevState.retiring.filter(item => !referenced.has(item.key) && now - item.since >= RETIRE_GRACE_MS);
            if (expiredRetiring.length) {
                await remove(bucket, expiredRetiring.map(item => item.key));
                const expiredKeys = new Set(expiredRetiring.map(item => item.key));
                const keepRetiring = prevState.retiring.filter(item => !expiredKeys.has(item.key));
                const clearRef = await writeImmutableHistory(bucket, prevState.snapshots, keepRetiring);
                await bucket.put(ROOT, JSON.stringify(previous.root), {
                    onlyIf: { etagMatches: previous.etag },
                    customMetadata: { history: clearRef },
                    httpMetadata: { contentType: 'application/json' }
                });
                state(env).storage = null;
            }
            const page = await list(bucket, PACKS, body.cursor);
            const keys = page.objects.filter(p => !referenced.has(p.key) && new Date(p.uploaded).getTime() < now - 3600000).map(p => p.key);
            await remove(bucket, keys);
            if (!body.cursor) {
                const histPage = await list(bucket, HISTORY_DIR, undefined, 100);
                const staleHistory = histPage.objects
                    .filter(o => o.key !== previous.historyKey && new Date(o.uploaded).getTime() < now - 3600000)
                    .map(o => o.key);
                if (staleHistory.length) await remove(bucket, staleHistory);
            }
            if (keys.length) state(env).storage = null;
            return json({ ok: true, deleted: keys.length, cursor: page.truncated ? page.cursor : null });
        }
        throw failure('Unsupported action.', 404);
    }
    if (url.pathname !== '/api/rp-sync/pack') throw failure('Not found.', 404);
    if (!authorized(request, env)) throw failure('Sync password required.', 401);
    const bucket = env.RP_SYNC_R2;
    const checksum = url.searchParams.get(request.method === 'GET' ? 'c' : 'checksum');
    if (!/^[a-f0-9]{64}$/.test(checksum)) throw failure('分片校验码无效。');
    const key = PACKS + checksum + '.bin';
    if (request.method === 'PUT') {
        const length = Number(url.searchParams.get('length')), entries = Number(url.searchParams.get('entries'));
        if (!Number.isSafeInteger(length) || length < 1 || length > 6 * 1024 ** 2 || !Number.isSafeInteger(entries) || entries < 0 || entries > 512) throw failure('分片元数据无效。', 413);
        if (!request.body) throw failure('分片正文为空。');
        if (request.headers.has('content-length') && Number(request.headers.get('content-length')) !== length) throw failure('分片长度不一致。', 409);
        const digest = Uint8Array.from(checksum.match(/../g), hex => parseInt(hex, 16));
        const fixed = new FixedLengthStream(length);
        const piping = request.body.pipeTo(fixed.writable);
        piping.catch(() => {});
        const result = await bucket.put(key, fixed.readable, { sha256: digest.buffer, onlyIf: { etagDoesNotMatch: '*' }, customMetadata: { entries: String(entries) }, httpMetadata: { contentType: 'application/gzip' } });
        if (!result) {
            void fixed.readable.cancel().catch(() => {});
            const old = await bucket.head(key);
            if (!old || old.size !== length || Number(old.customMetadata?.entries) !== entries) throw failure('分片元数据冲突。', 409);
        } else { state(env).storage = null; await piping; }
        return new Response(null, { status: 204 });
    }
    if (request.method !== 'GET') throw failure('Method not allowed.', 405);
    const cacheKey = new Request(url.origin + '/__cache/pack/' + checksum);
    const cache = globalThis.caches?.default;
    const cached = await cache?.match(cacheKey);
    if (cached) { const headers = new Headers(cached.headers); headers.set('cache-control', 'private, max-age=31536000, immutable'); return new Response(cached.body, { headers }); }
    const object = await bucket.get(key);
    if (!object) throw failure('分片不存在。', 404);
    const response = new Response(object.body, { headers: { 'content-type': 'application/gzip', 'content-length': String(object.size), 'cache-control': 'private, max-age=31536000, immutable' } });
    if (cache) { const copy = response.clone(); const headers = new Headers(copy.headers); headers.set('cache-control', 'public, max-age=31536000, immutable'); background(ctx, cache.put(cacheKey, new Response(copy.body, { headers }))); }
    return response;
}
async function scanStorage(bucket) {
    const breakdown = {};
    let totalBytes = 0, truncated = false;
    for (const [name, prefix, counted] of [
        ['sync', 'rp-sync/v2/', key => key.startsWith(PACKS)],
        ['images', 'rp-images/', key => key.startsWith(IMAGE)],
        ['videos', H3_JOBS, key => /^rp-h3\/jobs\/[A-Za-z0-9_-]{1,64}\/video\.mp4$/.test(key)],
        // Studio uses opaque keys for inputs, takes and exports. Count only library videos, include all bytes.
        ['videos', 'studio/', () => false]
    ]) {
        let bytes = 0, count = 0, cursor;
        for (let i = 0; i < 8; i++) {
            const page = await list(bucket, prefix, cursor, 1000);
            for (const object of page.objects) {
                bytes += object.size;
                if (counted(object.key)) count++;
            }
            cursor = page.truncated ? page.cursor : null;
            if (!cursor) break;
        }
        if (cursor) truncated = true;
        totalBytes += bytes;
        bytes += breakdown[name]?.bytes || 0;
        count += breakdown[name]?.count || 0;
        breakdown[name] = { bytes, human: formatBytes(bytes), count };
    }
    const quotaBytes = 10 * 1024 ** 3, percent = Math.round((totalBytes / quotaBytes) * 1000) / 10;
    return { ok: true, quotaBytes, totalBytes, totalHuman: formatBytes(totalBytes), percent, warning: totalBytes >= 8 * 1024 ** 3, truncated, breakdown };
}
async function storage(request, env, url) {
    if (request.method !== 'GET') throw failure('Method not allowed.', 405);
    if (!authorized(request, env)) throw failure('Sync password required.', 401);
    const s = state(env);
    if (url.searchParams.get('fresh') !== '1' && s.storage?.until > Date.now()) return json(s.storage.value);
    const pending = s.storage = { until: 0 };
    const value = await scanStorage(env.RP_SYNC_R2);
    if (s.storage === pending) s.storage = { value, until: Date.now() + 60000 };
    return json(value);
}
const safeName = name => String(name || '').normalize('NFKC').trim().replace(/[\\/:*?"<>|#%&{}$!`'@+=\s]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 96) || '未命名角色';
function imageParts(key) {
    if (typeof key !== 'string' || !key.startsWith(IMAGE)) throw failure('图片路径无效。');
    const parts = key.slice(IMAGE.length).split('/');
    if (parts.length !== 2 || safeName(parts[0]) !== parts[0] || !/^[a-f0-9]{64}$/.test(parts[1])) throw failure('图片路径无效。');
    return { name: parts[0], checksum: parts[1], tomb: TOMBS + parts.join('/') + '.json', thumb: THUMBS + parts.join('/') + '.webp' };
}
function placeholder() { return new Response('<svg xmlns="http://www.w3.org/2000/svg" width="832" height="1216"><rect width="100%" height="100%" fill="#f1f5f9"/><text x="50%" y="50%" text-anchor="middle" fill="#64748b" font-size="36">图片已清理</text></svg>', { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'no-store', 'x-rp-image-deleted': '1' } }); }
async function imageRead(request, bucket, key, thumb = false) {
    const parts = imageParts(key);
    if (await bucket.head(parts.tomb)) return thumb ? new Response(null, { status: 404 }) : placeholder();
    const objectKey = thumb ? parts.thumb : key;
    const object = request.method === 'HEAD' ? await bucket.head(objectKey) : await bucket.get(objectKey, { onlyIf: request.headers });
    if (!object) return new Response(null, { status: 404 });
    const headers = { etag: object.httpEtag || '"' + object.etag + '"', 'content-type': object.httpMetadata?.contentType || (thumb ? 'image/webp' : 'image/png'), 'cache-control': 'private, max-age=3600', 'content-length': String(object.size) };
    if (request.method !== 'HEAD' && !('body' in object)) { delete headers['content-length']; return new Response(null, { status: 304, headers }); }
    return new Response(request.method === 'HEAD' ? null : object.body, { headers });
}
async function thumb(request, env, key) {
    const bucket = env.RP_SYNC_R2;
    const parts = imageParts(key);
    if (request.method === 'GET' || request.method === 'HEAD') return imageRead(request, bucket, key, true);
    if (request.method !== 'PUT') throw failure('Method not allowed.', 405);
    if (await bucket.head(parts.tomb) || !await bucket.head(key)) throw failure('原图不存在。', 404);
    if (!request.headers.get('content-type')?.startsWith('image/webp')) throw failure('缩略图必须为 WebP。');
    const bytes = await read(request, 2 * 1024 ** 2);
    if (!bytes.length) throw failure('缩略图为空。');
    await bucket.put(parts.thumb, bytes, { httpMetadata: { contentType: 'image/webp' } });
    state(env).storage = null;
    return json({ ok: true });
}
// Independent of the author's imageGenKey, which the author also uses for quota checks.
const customImagePath = '/api/rp-image/custom';
const customImageOptions = { gpt: ['auto', 'low', 'medium', 'high'], seedream: ['2K', '1.5K', '1K'] };
function imageEndpoint(raw, origin) {
    const target = RPFilmStudio.provider({ kind: 'gpt', url: raw }, origin, true);
    return target.url + '/images/generations';
}
function imageProfile(value, provider, origin, previous) {
    const endpoint = imageEndpoint(value?.endpoint, origin);
    const key = String(value.key || '').trim() || (previous?.endpoint === endpoint ? previous.key : '');
    const model = String(value.model || '').trim(), option = value.option || customImageOptions[provider][0];
    if (!/^[!-~]{1,1536}$/.test(key)) throw failure('请输入有效的 API Key。更换地址后需要重新填写。');
    if (!model || model.length > 160 || /[\u0000-\u001f\u007f]/.test(model)) throw failure('请填写正确的模型名。');
    if (!customImageOptions[provider].includes(option)) throw failure('画质或分辨率无效。');
    return { endpoint, model, option, key };
}
function imageBody(profile, provider, input) {
    let prompt = String(input.prompt || '').trim();
    if (!prompt || prompt.length > 32000) throw failure('请输入 1 至 32000 字的画面描述。');
    const direction = input.size === '横图' ? 0 : input.size === '方图' ? 1 : 2;
    if (provider === 'seedream') {
        prompt += '\n画面比例：' + ['横向 3:2', '正方形 1:1', '竖向 2:3'][direction] + '。';
        return { model: profile.model, prompt, size: profile.option, response_format: 'b64_json' };
    }
    const size = ['1536x1024', '1024x1024', '1024x1536'][direction];
    return { model: profile.model, prompt, size, n: 1, ...(profile.option === 'auto' ? {} : { quality: profile.option }) };
}
function imageMime(bytes) {
    if (bytes.length >= 24 && [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v)) return 'image/png';
    if (bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
    if (bytes.length >= 16 && String.fromCharCode(...bytes.subarray(0, 4), ...bytes.subarray(8, 12)) === 'RIFFWEBP') return 'image/webp';
    throw failure('接口没有返回有效的 PNG、JPEG 或 WebP 图片。', 502);
}
function decodePicture(base64, limit) {
    if (base64.length > Math.ceil(limit / 3) * 4) throw failure('图片超过大小上限。', 413);
    let bytes;
    try {
        if (typeof Uint8Array.fromBase64 === 'function') bytes = Uint8Array.fromBase64(base64);
        else {
            const binary = atob(base64);
            bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        }
    } catch { throw failure('图片编码无效。'); }
    if (bytes.length > limit) throw failure('图片超过大小上限。', 413);
    return bytes;
}
function imageReference(value) {
    if (value == null) return null;
    const match = typeof value === 'string' && /^data:(image\/(?:png|jpeg|webp));base64,/.exec(value);
    if (!match) throw failure('参考图仅支持 PNG、JPEG、WebP。');
    const bytes = decodePicture(value.slice(match[0].length), 6 * 1024 ** 2);
    if (imageMime(bytes) !== match[1]) throw failure('参考图格式与文件内容不一致。');
    return { bytes, type: match[1], value };
}
async function customImageBytes(profile, provider, payload, reference, origin) {
    const limit = 16 * 1024 ** 2;
    let target = profile.endpoint, body;
    const headers = { authorization: 'Bearer ' + profile.key };
    if (reference && provider === 'gpt') {
        target = target.replace(/\/generations$/i, '/edits');
        body = new FormData();
        for (const [key, value] of Object.entries(payload)) body.append(key, String(value));
        body.append('image', new Blob([reference.bytes], { type: reference.type }), 'reference.' + reference.type.split('/')[1]);
    } else {
        headers['content-type'] = 'application/json';
        body = JSON.stringify(reference ? { ...payload, image: reference.value } : payload);
    }
    const response = await fetch(target, {
        method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(285000),
        headers, body
    }).catch(() => { throw failure('无法连接生图服务或请求超时，请先确认上游任务状态。', 502); });
    if (!response.ok) {
        await response.body?.cancel();
        const reason = ({ 400: '请检查模型和参数', 401: '请检查 API Key', 403: '请检查模型权限', 404: '请检查接口地址和模型名', 429: '请检查额度或稍后重试' })[response.status];
        throw failure('生图接口 HTTP ' + response.status + '，' + (reason || '请检查服务状态和接口地址') + '。', 502);
    }
    if (/^image\//i.test(response.headers.get('content-type') || '')) return read(response, limit);
    const result = await readJson(response, 23 * 1024 ** 2);
    const entry = result?.data?.[0];
    const encoded = entry?.b64_json || (entry?.url?.startsWith?.('data:image/') && entry.url);
    if (typeof encoded === 'string' && encoded) {
        const base64 = encoded.replace(/^data:image\/(?:png|jpe?g|webp);base64,/i, '');
        return decodePicture(base64, limit);
    }
    if (typeof entry?.url === 'string' && entry.url) {
        // Reuse the checked, credential-free downloader and validate each redirect.
        const { file } = await fetchH3ReferenceImage(entry.url, origin);
        if (file.size > limit) throw failure('图片超过 16 MiB。', 413);
        return new Uint8Array(await file.arrayBuffer());
    }
    throw failure('接口未返回图片。请使用同步 Images API，检查模型及返回格式。', 502);
}
async function customImages(request, env, url) {
    if (request.method !== 'POST') throw failure('Method not allowed.', 405);
    if (!env.RP_SYNC_PASSWORD?.trim()) throw failure('生图接口需先配置站点同步口令。', 403);
    if (!authorized(request, env)) throw failure('请先解锁站点。', 401);
    if (request.headers.get('origin') !== url.origin || !/^application\/json(?:;|$)/i.test(request.headers.get('content-type') || '')) throw failure('请从当前站点操作。', 403);
    const input = await readJson(request, 8 * 1024 ** 2 + 200000);
    const provider = input?.provider;
    if (!['gpt', 'seedream'].includes(provider)) throw failure('未知生图服务。');
    const name = 'rp_img_' + provider;
    let profile;
    try { profile = imageProfile(JSON.parse(readH3Cookie(request, name)), provider, url.origin); }
    catch { /* Missing or expired credentials are treated as unconfigured. */ }
    const status = () => json(profile ? { configured: true, endpoint: profile.endpoint, model: profile.model, option: profile.option } : { configured: false });
    if (input.action === 'status') return status();
    if (input.action === 'models') {
        const endpoint = imageEndpoint(input.endpoint, url.origin);
        const key = String(input.key || '').trim() || (profile?.endpoint === endpoint ? profile.key : '');
        if (!key) throw failure('更换接口地址后请重新填写 API Key。');
        const service = RPFilmStudio.provider({ kind: provider, url: endpoint, key }, url.origin, true);
        return json(await RPFilmStudio.models(service));
    }
    if (input.action === 'save' || input.action === 'clear') {
        profile = input.action === 'save' ? imageProfile(input, provider, url.origin, profile) : null;
        const value = profile ? encodeURIComponent(JSON.stringify(profile)) : '';
        if (value.length > 3700) throw failure('配置过长，请缩短接口地址或密钥。');
        const response = status();
        response.headers.append('set-cookie', name + '=' + value + '; Path=' + customImagePath + '; HttpOnly; SameSite=Strict; Max-Age=' + (profile ? 2592000 : 0) + (url.protocol === 'https:' ? '; Secure' : ''));
        return response;
    }
    if (input.action !== 'generate') throw failure('未知生图操作。');
    if (!profile) throw failure('请在「生图设置」重新保存该接口和密钥。', 400);
    const payload = imageBody(profile, provider, input);
    const bucket = env.RP_SYNC_R2, reference = imageReference(input.reference);
    if (!bucket) throw failure('请先绑定 RP_SYNC_R2 图库。', 503);
    const headers = { 'cache-control': 'no-store', 'x-rp-model': encodeURIComponent(profile.model), 'x-rp-option': profile.option };
    const checksum = await hash(JSON.stringify([provider, profile.endpoint, payload, reference ? await hash(reference.bytes) : '', input.nonce || '']));
    const key = IMAGE + safeName(input.characterName) + '/' + checksum;
    headers['x-rp-image-key'] = encodeURIComponent(key);
    const existing = await imageRead(request, bucket, key);
    if (existing.status !== 404) {
        for (const [k, v] of Object.entries(headers)) existing.headers.set(k, v);
        return existing;
    }
    const bytes = await customImageBytes(profile, provider, payload, reference, url.origin);
    headers['content-type'] = imageMime(bytes);
    await bucket.put(key, bytes, { httpMetadata: { contentType: headers['content-type'] } });
    state(env).storage = null;
    return new Response(bytes, { headers });
}
async function images(request, env, ctx, url) {
    const bucket = env.RP_SYNC_R2;
    if (url.pathname === '/image/api/auth-status') return json({ ok: true, authRequired: Boolean(env.RP_SYNC_PASSWORD), authenticated: authorized(request, env) });
    // 图片读取（GET/HEAD）公开直连：拿到链接即拿到图，<img> 原生并发与缓存
    // 生效（v2 同语义）；只有管理端点（library/delete/thumb 上传）要求密码。
    if (url.pathname === '/image/api/image') {
        if (!['GET', 'HEAD'].includes(request.method)) throw failure('Method not allowed.', 405);
        if (!bucket) return new Response(null, { status: 404 });
        return imageRead(request, bucket, url.searchParams.get('key'));
    }
    if (url.pathname === '/image/api/thumb') {
        if (request.method === 'GET' || request.method === 'HEAD') {
            if (!bucket) return new Response(null, { status: 404 });
            return imageRead(request, bucket, url.searchParams.get('key'), true);
        }
        if (!authorized(request, env)) throw failure('Sync password required.', 401);
        if (!bucket) throw failure('当前站点未启用 R2 图库。', 404);
        return thumb(request, env, url.searchParams.get('key'));
    }
    if (url.pathname.startsWith('/image/api/')) {
        if (!authorized(request, env)) throw failure('Sync password required.', 401);
        if (!bucket) throw failure('当前站点未启用 R2 图库。', 404);
        if (url.pathname === '/image/api/library') {
            // 全量分组清单（v2 形状）：一次渲染整页，无分页错峰。
            // 墓碑只 list 一次建集合，内存过滤替代逐对象 head。
            const deleted = new Set();
            let tombCursor;
            do {
                const page = await list(bucket, TOMBS, tombCursor, 1000);
                for (const object of page.objects) deleted.add(object.key.slice(TOMBS.length, -'.json'.length));
                tombCursor = page.truncated ? page.cursor : null;
            } while (tombCursor);
            const groups = new Map();
            let cursor, totalBytes = 0, totalCount = 0;
            do {
                const page = await list(bucket, IMAGE, cursor, 1000);
                for (const object of page.objects) {
                    const parts = imageParts(object.key);
                    if (deleted.has(parts.name + '/' + parts.checksum)) continue;
                    if (!groups.has(parts.name)) groups.set(parts.name, []);
                    groups.get(parts.name).push({ key: object.key, size: object.size, sizeHuman: formatBytes(object.size) });
                    totalBytes += object.size; totalCount++;
                }
                cursor = page.truncated ? page.cursor : null;
            } while (cursor);
            const characters = [...groups.entries()].map(([name, images]) => ({ name, count: images.length, sizeHuman: formatBytes(images.reduce((sum, image) => sum + image.size, 0)), images }));
            return json({ ok: true, totalCount, totalHuman: formatBytes(totalBytes), characters });
        }
        if (url.pathname === '/image/api/delete') {
            if (request.method !== 'POST') throw failure('Method not allowed.', 405);
            const body = await readJson(request, 16384);
            let objects;
            let continuation = null;
            if (body.characterNames?.length) {
                if (body.characterNames.length !== 1) throw failure('每次清空一个角色。');
                // 免费版每请求 50 个子请求上限（R2 操作计入）：每对象 head+墓碑+删除 3 个，
                // 一批最多 15 张才稳在限内。
                const page = await list(bucket, IMAGE + safeName(body.characterNames[0]) + '/', body.cursor, 15);
                objects = page.objects;
                if (page.truncated) continuation = { characterNames: body.characterNames, cursor: page.cursor };
            } else {
                if (!Array.isArray(body.keys) || body.keys.length > 15) throw failure('每批最多删除 15 张图片。');
                objects = (await pool([...new Set(body.keys)], 6, async key => { imageParts(key); return bucket.head(key); })).filter(Boolean);
            }
            const acceptedKeys = [], remainingKeys = [], pendingCleanup = [];
            await pool(objects, 6, async object => {
                const parts = imageParts(object.key);
                try {
                    await bucket.put(parts.tomb, '1');
                    acceptedKeys.push(object.key);
                } catch { remainingKeys.push(object.key); return; }
                try { await bucket.delete([object.key, parts.thumb]); }
                catch { pendingCleanup.push(object.key); }
            });
            if (acceptedKeys.length) state(env).storage = null;
            return json({ ok: true, acceptedKeys, remainingKeys, pendingCleanup, failedCount: remainingKeys.length, deletedCount: acceptedKeys.length, continuation });
        }
        throw failure('Not found.', 404);
    }
    if (url.searchParams.has('key')) {
        if (!['GET', 'HEAD'].includes(request.method)) throw failure('Method not allowed.', 405);
        return imageRead(request, bucket, url.searchParams.get('key'));
    }
    if (!['GET', 'HEAD', 'POST'].includes(request.method)) throw failure('Method not allowed.', 405);
    const token = String(url.searchParams.get('token') || '').trim();
    const ynai = token.toUpperCase().startsWith('YNAI-');
    const cfg = ynai ? (await config(env, ctx)).image?.ynai : null;
    const params = Object.fromEntries(PARAMS.map(key => [key, String(url.searchParams.get(key) || '').trim()]));
    Object.assign(params, { model: params.model || (ynai && cfg?.defaultModel) || 'nai-diffusion-4-5-full', size: params.size || '竖图', steps: params.steps || (ynai ? '28' : '40'), scale: params.scale || '6', cfg: params.cfg || '0', sampler: params.sampler || 'k_dpmpp_2m_sde', nocache: params.nocache || '0', noise_schedule: params.noise_schedule || 'karras' });
    const signature = { provider: 'sta1n', ...params };
    const nonce = url.searchParams.get('reroll_nonce');
    if (nonce) signature.reroll_nonce = nonce;
    const checksum = await hash(JSON.stringify(signature));
    const name = safeName(url.searchParams.get('character_name'));
    const key = IMAGE + name + '/' + checksum;
    const existing = await imageRead(request, bucket, key);
    const identity = encodeURIComponent(key);
    if (existing.status !== 404 || request.method !== 'POST') { existing.headers.set('x-rp-image-key', identity); return existing; }
    if (!token || !params.tag) throw failure('缺少生图密钥或提示词。', 401);
    let upstream, bytes, type;
    const signal = AbortSignal.timeout(300000);
    if (ynai) {
        if (!cfg?.base?.startsWith('https://') || !cfg.generatePath?.startsWith('/')) throw failure('YNAI 配置缺失。', 503);
        const size = { '竖图': '832x1216', '横图': '1216x832', '方图': '1024x1024' }[params.size] || params.size;
        upstream = await fetch(cfg.base.replace(/\/+$/, '') + cfg.generatePath, { method: 'POST', signal, headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify({ model: params.model, prompt: [params.tag, params.artist].filter(Boolean).join(', '), size, n: 1, response_format: 'b64_json', parameters: { negative_prompt: params.negative, steps: Number(params.steps), scale: Number(params.scale), cfg_scale: Number(params.cfg), sampler: params.sampler, noise_schedule: params.noise_schedule } }) });
        if (!upstream.ok) throw failure('生图服务 HTTP ' + upstream.status, upstream.status);
        const payload = await readJson(upstream, 23 * 1024 ** 2);
        const base64 = payload?.data?.[0]?.b64_json;
        if (typeof base64 !== 'string' || base64.length > Math.ceil(16 * 1024 ** 2 / 3) * 4) throw failure('生图响应过大或无效。', 413);
        bytes = typeof Uint8Array.fromBase64 === 'function' ? Uint8Array.fromBase64(base64) : Uint8Array.from(atob(base64), c => c.charCodeAt(0));
        type = 'image/png';
    } else {
        const source = new URL('https://nai.sta1n.cn/generate');
        for (const [k, v] of Object.entries(params)) source.searchParams.set(k, v);
        source.searchParams.set('token', token);
        upstream = await fetch(source, { signal });
        if (!upstream.ok) throw failure('生图服务 HTTP ' + upstream.status, upstream.status);
        type = upstream.headers.get('content-type') || 'image/png';
        if (!type.startsWith('image/')) throw failure('生图服务未返回图片。', 502);
        bytes = await read(upstream, 24 * 1024 ** 2);
    }
    if (!bytes.length) throw failure('生图服务返回空图片。', 502);
    await bucket.put(key, bytes, { httpMetadata: { contentType: type } });
    state(env).storage = null;
    return new Response(bytes, { headers: { 'content-type': type, 'content-length': String(bytes.length), 'x-rp-image-key': identity, 'cache-control': 'private, max-age=3600' } });
}
async function models(request, env, ctx) {
    const token = request.headers.get('x-rp-image-token') || '';
    if (!token.toUpperCase().startsWith('YNAI-')) throw failure('第三方生图密钥无效。', 401);
    const s = state(env), cached = s.models.get(token);
    if (cached?.until > Date.now()) return json({ ok: true, data: cached.data });
    const cfg = (await config(env, ctx)).image?.ynai;
    if (!cfg?.base?.startsWith('https://') || !cfg.modelsPath?.startsWith('/')) throw failure('YNAI 配置缺失。', 503);
    const response = await fetch(cfg.base.replace(/\/+$/, '') + cfg.modelsPath, { signal: AbortSignal.timeout(15000), headers: { authorization: 'Bearer ' + token } });
    if (!response.ok) throw failure('模型列表 HTTP ' + response.status, response.status);
    const data = (await readJson(response, 256 * 1024)).data;
    if (!Array.isArray(data)) throw failure('模型列表格式无效。', 502);
    for (const [key, value] of s.models) if (value.until <= Date.now()) s.models.delete(key);
    if (s.models.size >= 8) s.models.delete(s.models.keys().next().value);
    s.models.set(token, { until: Date.now() + 30000, data });
    return json({ ok: true, data });
}
function bodyIdleGuard(body, timeoutMs) {
    const reader = body.getReader();
    let timer;
    const clear = () => { if (timer !== undefined) { clearTimeout(timer); timer = undefined; } };
    return new ReadableStream({
        async pull(controller) {
            clear();
            timer = setTimeout(() => { timer = undefined; void reader.cancel().catch(() => {}); controller.error(new Error('上游正文空闲超时。')); }, timeoutMs);
            try {
                const { done, value } = await reader.read();
                clear();
                if (done) controller.close(); else controller.enqueue(value);
            } catch (e) { clear(); controller.error(e); }
        },
        cancel(reason) { clear(); return reader.cancel(reason); }
    });
}
async function cdn(request, env, ctx, url) {
    if (!['GET', 'HEAD'].includes(request.method)) throw failure('Method not allowed.', 405);
    const path = url.pathname.slice(5), host = path.split('/')[0], ttl = CDN_HOSTS[host];
    if (!ttl) throw failure('Not found.', 404);
    const cache = globalThis.caches?.default;
    if (cache && request.method === 'GET') {
        const cached = await cache.match(new Request(url));
        if (cached) return cached;
    }
    const headers = new Headers(request.headers);
    for (const key of ['host', 'cookie', 'authorization', 'referer']) headers.delete(key);
    let upstream = await fetch('https://' + path + url.search, { method: request.method, headers, signal: AbortSignal.timeout(AUTHOR_HEADER_TIMEOUT), redirect: 'follow' });
    if (!upstream.ok || request.method === 'HEAD') return new Response(request.method === 'HEAD' ? null : upstream.body, { status: upstream.status, headers: upstream.headers });
    // 与 proxy 同款正文空闲守卫：上游吐完头就挂流时不能让资源无限 pending。
    if (upstream.body) upstream = new Response(bodyIdleGuard(upstream.body, AUTHOR_BODY_IDLE_TIMEOUT), { status: upstream.status, headers: upstream.headers });
    const bytes = await read(upstream, 8 * 1024 ** 2);
    const h = new Headers(upstream.headers);
    // 出站 fetch 已自动解压，压缩与长度头不再匹配解压后的正文，透传会让浏览器二次解压失败。
    for (const key of ['set-cookie', 'content-encoding', 'content-length']) h.delete(key);
    h.set('cache-control', 'public, max-age=' + ttl);
    if (cache) background(ctx, cache.put(new Request(url), new Response(bytes, { headers: h })));
    return new Response(bytes, { status: upstream.status, headers: h });
}
async function proxy(request, env, ctx, url) {
    if (!['GET', 'HEAD'].includes(request.method)) throw failure('Method not allowed.', 405);
    const path = url.pathname === '/' ? 'index.html' : ['character', 'novel'].includes(url.pathname.slice(1)) ? url.pathname.slice(1) + '/index.html' : url.pathname.slice(1);
    const target = new URL(path, AUTHOR);
    target.search = url.search;
    const home = path === 'index.html';
    const inject = home && url.searchParams.get('vanilla') !== '1';
    if (home && target.searchParams.has('vanilla')) target.searchParams.delete('vanilla');
    // 作者的 ?v=Date.now() 不参与边缘缓存键，避免每次刷新穿透。
    const cacheUrl = new URL(url.origin + '/__cache/author/' + path);
    const query = new URLSearchParams(target.search);
    query.delete('v'); cacheUrl.search = query.toString();
    const cache = globalThis.caches?.default;
    const cacheKey = new Request(cacheUrl);
    const adapterPromise = inject && request.method === 'GET' ? adapter(env, ctx).catch(() => null) : Promise.resolve(null);
    const headers = new Headers(request.headers);
    for (const key of ['host', 'cookie', 'authorization', 'x-rp-sync-password']) headers.delete(key);
    let response = request.method === 'GET' ? await cache?.match(cacheKey) : null;
    if (!response) {
        response = await fetch(target, { method: request.method, headers, signal: AbortSignal.timeout(AUTHOR_HEADER_TIMEOUT), redirect: 'follow' });
        if (response.body) response = new Response(bodyIdleGuard(response.body, AUTHOR_BODY_IDLE_TIMEOUT), { status: response.status, statusText: response.statusText, headers: response.headers });
        if (request.method === 'GET' && response.status === 200 && cache) {
            const copy = response.clone();
            const h = new Headers(copy.headers); h.set('cache-control', 'public, max-age=45');
            background(ctx, cache.put(cacheKey, new Response(copy.body, { headers: h })));
        }
    }
    const h = new Headers(response.headers);
    h.set('cache-control', 'no-cache');
    if (request.method === 'HEAD' || [204, 205, 304].includes(response.status)) return new Response(null, { status: response.status, headers: h });
    if (!response.ok || !h.get('content-type')?.includes('text/html')) return new Response(response.body, { status: response.status, headers: h });
    // 注入只限主页；CDN 改写覆盖全部三个 HTML 入口——工坊页同样硬依赖境外 CDN，
    // 不改写时 jsdelivr RST 在 /character、/novel 照样白屏。
    const rewrite = home || path === 'character/index.html' || path === 'novel/index.html';
    if (!inject && !rewrite) return new Response(response.body, { status: response.status, headers: h });
    const selected = inject ? await adapterPromise : null;
    // favicon 内联：作者站没有 favicon，浏览器自动请求 /favicon.ico 只落 404 噪音。
    const favicon = '<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22%3E%3Ctext y=%22.9em%22 font-size=%2290%22%3E%F0%9F%8E%AD%3C/text%3E%3C/svg%3E">';
    const injection = favicon + (inject ? '<script src="/core.js"></script><script src="/client.js"></script>' + (selected ? '<script>' + selected.source.replace(/<\/script/gi, '<\\/script') + '</script><script defer src="/images.js"></script><script defer src="/sync.js"></script>' : '') : '');
    const h3Script = inject ? '<script defer src="/h3-video.js"></script>' : '';
    for (const key of ['content-length', 'content-encoding', 'etag', 'last-modified']) h.delete(key);
    h.set('cache-control', 'no-store');
    // 白名单 CDN 资源改写为同源 /cdn/ 路径：本地网络到 jsdelivr 的间歇 RST 不再白屏。
    return new HTMLRewriter()
        .on('head', inject ? { element(el) { el.prepend(injection, { html: true }); el.append(h3Script, { html: true }); } } : { element() {} })
        .on('script[src]', { element(el) {
            const src = el.getAttribute('src');
            if (src) try { const u = new URL(src, AUTHOR); if (CDN_HOSTS[u.host]) el.setAttribute('src', '/cdn/' + u.host + u.pathname + u.search); } catch {}
        } })
        .on('link[rel="stylesheet"]', { element(el) {
            const href = el.getAttribute('href');
            if (href) try { const u = new URL(href, AUTHOR); if (CDN_HOSTS[u.host]) el.setAttribute('href', '/cdn/' + u.host + u.pathname + u.search); } catch {}
        } })
        .transform(new Response(response.body, { status: response.status, headers: h }));
}
// H3 视频认证。媒体标签和下载链接依靠同源 HttpOnly Cookie。
const H3_ADDON_VERSION = '3.1.0';
const H3_AUTH_COOKIE = '__h3_auth';
const H3_COOKIE_AGE = 30 * 24 * 60 * 60;
const H3_PRESET_CACHE_MS = 60_000;
async function constantTimeEqual(a, b) {
    const [hashA, hashB] = await Promise.all([a, b].map(value => crypto.subtle.digest('SHA-256', encoder.encode(value))));
    return crypto.subtle.timingSafeEqual(hashA, hashB);
}
function toBase64Url(bytes) {
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
function importHmacKey(secret, usage) {
    return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [usage]);
}
async function signAuthSessionToken(secret, origin) {
    const payload = 'v1.' + (Math.floor(Date.now() / 1000) + H3_COOKIE_AGE);
    const key = await importHmacKey(secret, 'sign');
    const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(origin + '\n' + payload)));
    return payload + '.' + toBase64Url(sig);
}
async function verifyAuthSessionToken(token, secret, origin) {
    const match = /^(v1\.(\d{1,12}))\.([A-Za-z0-9_-]{43})$/.exec(token);
    if (!match) return false;
    const [, payload, expiration, encoded] = match;
    const now = Math.floor(Date.now() / 1000);
    if (Number(expiration) <= now || Number(expiration) > now + H3_COOKIE_AGE) return false;
    const signature = Uint8Array.from(atob(encoded.replace(/-/g, '+').replace(/_/g, '/') + '='), c => c.charCodeAt(0));
    if (toBase64Url(signature) !== encoded) return false;
    const key = await importHmacKey(secret, 'verify');
    return crypto.subtle.verify('HMAC', key, signature, encoder.encode(origin + '\n' + payload));
}
const H3_CARD_COOKIE = '__h3_card';
const H3_BASE_COOKIE = '__h3_base';
function h3Cookie(name, value, secure) {
    return name + '=' + value + '; Path=/__h3; HttpOnly; SameSite=Lax; Max-Age=' +
        (value ? H3_COOKIE_AGE : 0) + (secure ? '; Secure' : '');
}
function h3AuthCookie(token, secure) {
    return h3Cookie(H3_AUTH_COOKIE, token || '', secure);
}
function h3CardCookie(card, secure) {
    return h3Cookie(H3_CARD_COOKIE, card ? encodeURIComponent(card) : '', secure);
}
function h3BaseCookie(base, secure) {
    return h3Cookie(H3_BASE_COOKIE, base ? encodeURIComponent(base) : '', secure);
}
function readH3Cookie(request, name) {
    const cookie = request.headers.get('cookie')?.split(';').map(part => part.trim()).find(part => part.startsWith(name + '='));
    if (!cookie) return '';
    try { return decodeURIComponent(cookie.slice(name.length + 1)).trim(); } catch { return ''; }
}
async function h3Authorized(request, accessToken, origin) {
    if (!accessToken) return true;
    const header = request.headers.get('x-rp-sync-password');
    if (header && await constantTimeEqual(header, accessToken)) return true;
    const cookie = request.headers.get('cookie')?.split(';').map(part => part.trim()).find(part => part.startsWith(H3_AUTH_COOKIE + '='));
    return cookie ? verifyAuthSessionToken(cookie.slice(H3_AUTH_COOKIE.length + 1), accessToken, origin) : false;
}

async function* readChunks(stream) {
    const reader = stream.getReader();
    try {
        while(true){
            const result = await reader.read();
            if (result.done) return;
            yield result.value;
        }
    } finally{
        await reader.cancel().catch(()=>undefined);
        reader.releaseLock();
    }
}
async function collectBlob(chunks, limit, tooLarge, type) {
    const parts = [];
    let length = 0;
    for await (const chunk of chunks){
        length += chunk.byteLength;
        if (length > limit) throw tooLarge();
        parts.push(chunk);
    }
    return new Blob(parts, {
        type
    });
}

// H3 上游协议与素材上传（不内置第三方默认地址，由用户自填或环境变量配置）。
function isMediaType(kind, raw) {
    const type = raw?.split(";")[0].trim().toLowerCase() ?? "";
    return !type || type === "application/octet-stream" || (kind === "poster" ? /^image\/(?:avif|gif|jpeg|png|webp)$/.test(type) : /^video\/(?:mp4|webm|quicktime|ogg)$/.test(type));
}
function mediaContentType(kind, raw) {
    const type = raw?.split(";")[0].trim().toLowerCase() ?? "";
    if (kind === "poster") return /^image\/(?:avif|gif|jpeg|png|webp)$/.test(type) ? type : "image/webp";
    return /^video\/(?:mp4|webm|quicktime|ogg)$/.test(type) ? type : "video/mp4";
}
const H3_UPLOAD_MAX_BYTES = {
    image: 20 * 1024 * 1024,
    video: 64 * 1024 * 1024,
    audio: 40 * 1024 * 1024
};
const H3_DEFAULT_PRESETS = [
    {
        name: "standard_portrait",
        label: "15 秒竖屏（768×1344）",
        family: "recipe",
        inputKind: "text",
        maxImages: 7,
        maxRefVideos: 3,
        maxRefAudios: 3,
        defaultSeconds: 15,
        durations: [
            15
        ],
        width: 768,
        height: 1344,
        available: true,
        description: "满血 768P 竖屏 15 秒，适合手机全屏观看，支持最多 7 张参考图。"
    },
    {
        name: "standard",
        label: "15 秒横屏（1344×768）",
        family: "recipe",
        inputKind: "text",
        maxImages: 7,
        maxRefVideos: 3,
        maxRefAudios: 3,
        defaultSeconds: 15,
        durations: [
            15
        ],
        width: 1344,
        height: 768,
        available: true,
        description: "满血 768P 横屏 15 秒电影感画幅，支持最多 7 张参考图。"
    },
    {
        name: "plus_30_portrait",
        label: "30 秒竖屏（672×1184）",
        family: "recipe",
        inputKind: "text",
        maxImages: 9,
        maxRefVideos: 3,
        maxRefAudios: 3,
        defaultSeconds: 30,
        durations: [
            30
        ],
        width: 672,
        height: 1184,
        available: true,
        description: "30 秒竖屏多镜头完整短片，支持最多 9 张参考图。"
    },
    {
        name: "plus_30",
        label: "30 秒横屏（1184×672）",
        family: "recipe",
        inputKind: "text",
        maxImages: 9,
        maxRefVideos: 3,
        maxRefAudios: 3,
        defaultSeconds: 30,
        durations: [
            30
        ],
        width: 1184,
        height: 672,
        available: true,
        description: "30 秒横屏多镜头完整短片，支持最多 9 张参考图。"
    }
];
const PREFERRED_PRESET_META = {
    standard_portrait: {
        order: 0,
        label: "15 秒竖屏（768×1344）",
        description: "满血 768P 竖屏 15 秒，适合手机全屏观看。"
    },
    easy_15_portrait: {
        order: 0,
        label: "15 秒竖屏（768×1344）",
        description: "满血 768P 竖屏 15 秒，适合手机全屏观看。"
    },
    standard: {
        order: 1,
        label: "15 秒横屏（1344×768）",
        description: "满血 768P 横屏 15 秒电影画幅。"
    },
    easy_15: {
        order: 1,
        label: "15 秒横屏（1344×768）",
        description: "满血 768P 横屏 15 秒电影画幅。"
    },
    plus_30_portrait: {
        order: 2,
        label: "30 秒竖屏（672×1184）",
        description: "30 秒竖屏多镜头短片。"
    },
    dmad_30_portrait: {
        order: 2,
        label: "30 秒竖屏（672×1184）",
        description: "30 秒竖屏多镜头短片。"
    },
    plus_30: {
        order: 3,
        label: "30 秒横屏（1184×672）",
        description: "30 秒横屏多镜头短片。"
    },
    dmad_30: {
        order: 3,
        label: "30 秒横屏（1184×672）",
        description: "30 秒横屏多镜头短片。"
    }
};
class H3ApiError extends Error {
    status;
    code;
    extra;
    constructor(status, code, message, extra){
        super(message);
        this.name = "H3ApiError";
        this.status = status;
        this.code = code;
        this.extra = extra;
    }
}
function normalizeH3BaseUrl(raw) {
    const text = raw?.trim() || "";
    if (!text) throw new H3ApiError(503, "invalid_h3_config", "请先配置 H3 接口地址");
    let url;
    try {
        url = new URL(text);
    } catch {
        throw new H3ApiError(503, "invalid_h3_config", "H3 服务地址配置无效");
    }
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
        throw new H3ApiError(503, "invalid_h3_config", "H3 服务地址配置无效");
    }
    return url.origin + url.pathname.replace(/\/+$/, "").replace(/\/(?:api\/v1|v1)$/i, "");
}
function apiUrl(baseUrl, path) {
    return `${normalizeH3BaseUrl(baseUrl)}/api/v1${path.startsWith("/") ? path : `/${path}`}`;
}
function authHeaders(cardCode, extra) {
    return {
        Authorization: `Bearer ${cardCode}`,
        ...extra
    };
}
async function upstreamError(response) {
    await response.body?.cancel().catch(()=>undefined);
    if (response.status === 401 || response.status === 403) {
        return new H3ApiError(502, "h3_auth_failed", "H3 服务鉴权失败，请联系管理员");
    }
    const status = response.status >= 400 ? response.status : 502;
    return new H3ApiError(status, "h3_upstream_error", "H3 接口请求失败（HTTP " + response.status + "）");
}
async function readJsonOrThrow(response) {
    if (!response.ok) throw await upstreamError(response);
    if (!response.body) throw new H3ApiError(502, "h3_invalid_response", "H3 返回了空响应");
    const data = await collectBlob(readChunks(response.body), 1024 * 1024, ()=>new H3ApiError(502, "h3_invalid_response", "H3 响应超出大小限制"));
    return JSON.parse(await data.text());
}
function normalizeFamily(value) {
    if (value === "direct" || value === "recipe" || value === "upscale" || value === "motion" || value === "template") {
        return value;
    }
    return null;
}
function normalizeH3Presets(rawList) {
    const items = [];
    for (const raw of rawList){
        if (!raw || typeof raw !== "object") continue;
        const name = typeof raw.name === "string" ? raw.name.trim() : "";
        const family = normalizeFamily(raw.family);
        if (!name || !family) continue;
        const preferred = Object.hasOwn(PREFERRED_PRESET_META, name) ? PREFERRED_PRESET_META[name] : undefined;
        const fallback = H3_DEFAULT_PRESETS.find((item)=>item.name === name);
        const durations = Array.isArray(raw.durations) ? raw.durations.filter((d)=>typeof d === "number" && Number.isFinite(d)) : fallback?.durations ?? [];
        items.push({
            name,
            label: preferred?.label || (typeof raw.label === "string" && raw.label.trim() ? raw.label.trim() : name),
            family,
            inputKind: raw.input_kind === "video" || family === "upscale" ? "video" : "text",
            maxImages: typeof raw.max_images === "number" ? raw.max_images : fallback?.maxImages ?? 0,
            maxRefVideos: typeof raw.max_ref_videos === "number" ? raw.max_ref_videos : fallback?.maxRefVideos ?? 0,
            maxRefAudios: typeof raw.max_ref_audios === "number" ? raw.max_ref_audios : fallback?.maxRefAudios ?? 0,
            defaultSeconds: typeof raw.default_seconds === "number" ? raw.default_seconds : fallback?.defaultSeconds ?? durations[0] ?? 15,
            durations,
            width: typeof raw.width === "number" ? raw.width : typeof raw.canvas_width === "number" ? raw.canvas_width : fallback?.width,
            height: typeof raw.height === "number" ? raw.height : typeof raw.canvas_height === "number" ? raw.canvas_height : fallback?.height,
            available: typeof raw.available === "boolean" ? raw.available : true,
            // 没有现成说明的档位，用视频服务自带的说明（note），都没有才显示内部名字。
            description: preferred?.description ?? fallback?.description ?? ((typeof raw.note === "string" && raw.note.trim()) || `${name}（${family}）`)
        });
    }
    if (items.length === 0) return H3_DEFAULT_PRESETS;
    const seenSlots = new Set();
    const preferredList = [];
    const otherList = [];
    const extraList = [];
    for (const item of items){
        if (item.family === "motion" || item.family === "upscale") {
            if (item.available) extraList.push(item);
            continue;
        }
        const meta = Object.hasOwn(PREFERRED_PRESET_META, item.name) ? PREFERRED_PRESET_META[item.name] : undefined;
        if (meta) {
            const current = preferredList.find((entry)=>entry.order === meta.order);
            if (current && item.available && (!current.item.available || item.name === H3_DEFAULT_PRESETS[meta.order].name)) {
                current.item = item;
            } else if (!seenSlots.has(meta.order)) {
                seenSlots.add(meta.order);
                preferredList.push({
                    order: meta.order,
                    item
                });
            }
        } else if (item.available) {
            otherList.push(item);
        }
    }
    preferredList.sort((a, b)=>a.order - b.order);
    return [
        ...preferredList.map((entry)=>entry.item),
        ...otherList.filter(item => item.inputKind !== "video"),
        ...otherList.filter(item => item.inputKind === "video"),
        ...extraList
    ];
}
async function fetchH3Presets(baseUrl, cardCode, env, bypassCache = false, strict = false) {
    if (baseUrl === RPFilmStudio.rh.base) return RPFilmStudio.rh.presets(cardCode, strict || bypassCache);
    const normalizedBase = normalizeH3BaseUrl(baseUrl);
    const cacheMap = env ? state(env).h3Presets : null;
    const cacheKey = cacheMap ? normalizedBase + ':' + await hash(cardCode) : '';
    if (cacheMap && !bypassCache) {
        const hit = cacheMap.get(cacheKey);
        if (hit && hit.until > Date.now()) return hit.value;
    }
    const response = await fetch(apiUrl(normalizedBase, "/presets"), {
        headers: authHeaders(cardCode),
        redirect: "manual",
        signal: AbortSignal.timeout(20_000)
    });
    const data = await readJsonOrThrow(response);
    if (strict && (!data || typeof data !== "object" || !Array.isArray(data.presets))) {
        throw new H3ApiError(400, "invalid_base_url", "该地址未返回有效的 H3 预设列表，请核对接口地址");
    }
    const rawList = Array.isArray(data.presets) ? data.presets : [];
    const result = rawList.length === 0
        ? { presets: H3_DEFAULT_PRESETS, source: "fallback" }
        : { presets: normalizeH3Presets(rawList), source: "live" };
    if (cacheMap) {
        for (const [k, entry] of cacheMap) if (entry.until <= Date.now()) cacheMap.delete(k);
        if (cacheMap.size >= 8) cacheMap.delete(cacheMap.keys().next().value);
        cacheMap.set(cacheKey, { until: Date.now() + H3_PRESET_CACHE_MS, value: result });
    }
    return result;
}
async function uploadH3Asset(baseUrl, cardCode, input) {
    const maxBytes = H3_UPLOAD_MAX_BYTES[input.kind];
    if (input.file.size === 0) {
        throw new H3ApiError(400, "empty_upload", "上传文件为空");
    }
    if (input.file.size > maxBytes) {
        throw new H3ApiError(413, "file_too_large", `文件体积超出限制（最大 ${Math.round(maxBytes / 1024 / 1024)}MB）`);
    }
    if (baseUrl === RPFilmStudio.rh.base) return RPFilmStudio.rh.upload(cardCode, input.filename, () => input.file.size, input.file);
    const mime = input.file.type || "application/octet-stream";
    try {
        const presignRes = await fetch(apiUrl(baseUrl, "/uploads/presign"), {
            method: "POST",
            headers: authHeaders(cardCode, {
                "Content-Type": "application/json"
            }),
            redirect: "manual",
            body: JSON.stringify({
                name: input.filename,
                size: input.file.size,
                mime,
                kind: input.kind
            }),
            signal: AbortSignal.timeout(20_000)
        });
        if (presignRes.ok) {
            const presign = await readJsonOrThrow(presignRes);
            const putUrls = (Array.isArray(presign.urls) && presign.urls.length > 0 ? presign.urls : [
                presign.url
            ]).slice(0, 5).filter((u)=>typeof u === "string" && u.length > 0);
            if (presign.key && putUrls.length > 0) {
                let putOk = false;
                const putContentType = presign.contentType || mime;
                for (const targetUrl of putUrls){
                    try {
                        const target = assertSafeExternalImageUrl(targetUrl);
                        const putRes = await fetch(target, {
                            method: "PUT",
                            redirect: "manual",
                            headers: {
                                "Content-Type": putContentType
                            },
                            body: input.file,
                            signal: AbortSignal.timeout(90_000)
                        });
                        await putRes.body?.cancel();
                        if (putRes.ok) {
                            putOk = true;
                            break;
                        }
                    } catch  {}
                }
                if (putOk) {
                    const commitRes = await fetch(apiUrl(baseUrl, "/uploads/commit"), {
                        method: "POST",
                        headers: authHeaders(cardCode, {
                            "Content-Type": "application/json"
                        }),
                        redirect: "manual",
                        body: JSON.stringify({
                            key: presign.key,
                            name: input.filename,
                            kind: input.kind
                        }),
                        signal: AbortSignal.timeout(20_000)
                    });
                    const committed = await readJsonOrThrow(commitRes);
                    return uploadResult(committed.item, input.filename, ()=>input.file.size);
                }
            }
        } else {
            if ([
                400,
                401,
                403,
                413,
                415,
                422,
                429
            ].includes(presignRes.status)) {
                throw await upstreamError(presignRes);
            }
            await presignRes.body?.cancel();
        }
    } catch (error) {
        if (error instanceof H3ApiError && (error.code === "h3_auth_failed" || error.status < 500)) {
            throw error;
        }
    }
    const formData = new FormData();
    const blob = input.file;
    if (input.kind === "image") {
        formData.append("files", blob, input.filename);
    } else {
        formData.append("file", blob, input.filename);
    }
    return uploadH3Multipart(baseUrl, cardCode, input.kind, input.filename, ()=>blob.size, formData);
}
async function uploadH3Multipart(baseUrl, cardCode, kind, filename, size, body, boundary) {
    if (baseUrl === RPFilmStudio.rh.base) return RPFilmStudio.rh.upload(cardCode, filename, size, body, boundary);
    const endpointPath = kind === "image" ? "/uploads" : "/uploads/" + kind;
    const response = await fetch(apiUrl(baseUrl, endpointPath), {
        method: "POST",
        headers: authHeaders(cardCode, boundary ? {
            "Content-Type": "multipart/form-data; boundary=" + boundary
        } : undefined),
        redirect: "manual",
        body,
        ...(boundary ? { duplex: "half" } : {}),
        signal: AbortSignal.timeout(90_000)
    });
    const data = await readJsonOrThrow(response);
    return uploadResult(kind === "image" ? data.items?.[0] : data.item, filename, size);
}
function uploadResult(item, filename, size) {
    if (typeof item?.ref !== "string" || !item.ref) {
        throw new H3ApiError(502, "upload_invalid", "上传成功但未返回素材 ref");
    }
    return {
        ref: item.ref,
        name: typeof item.name === "string" && item.name ? item.name : filename,
        size: typeof item.size === "number" && item.size >= 0 ? item.size : size(),
        seconds: typeof item.seconds === "number" && item.seconds >= 0 ? item.seconds : null
    };
}
function assertSafeExternalImageUrl(rawUrl) {
    let parsed;
    try {
        parsed = new URL(rawUrl);
    } catch  {
        throw new H3ApiError(400, "invalid_url", "图片链接格式无效");
    }
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port) {
        throw new H3ApiError(400, "unsafe_url", "仅支持抓取 HTTPS 图片链接");
    }
    const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
    // Pages uses the public fetch binding. Validate the destination again after each redirect.
    const local = /\.(?:localhost|local|internal|lan|home\.arpa|onion)$/i.test(host);
    const hostname = host.includes(".") && host.split(".").every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
    if (!hostname || local || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
        throw new H3ApiError(400, "unsafe_host", "不允许抓取本地或 IP 直连地址");
    }
    return parsed;
}
async function createH3Job(baseUrl, cardCode, payload, idempotencyKey) {
    const response = await fetch(apiUrl(baseUrl, "/jobs"), {
        method: "POST",
        headers: authHeaders(cardCode, {
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyKey
        }),
        redirect: "manual",
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(30_000)
    });
    const data = await readJsonOrThrow(response);
    return {
        job: normalizeJob(data.job),
        replayed: data.replayed === true
    };
}
// 任务号早先是整数，现在是一串字母数字：统一当字符串。它会拼进请求地址和 R2 的键，只认这些字符。
function normalizeJobId(value) {
    if (Number.isSafeInteger(value) && value > 0) return String(value);
    return typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : "";
}
function normalizeJob(job, expectedId) {
    const id = normalizeJobId(job?.id);
    const expected = expectedId === undefined ? undefined : normalizeJobId(expectedId);
    if (!id || expected !== undefined && id !== expected || ![
        "pending",
        "running",
        "done",
        "failed",
        "cancelled"
    ].includes(job.status)) {
        throw new H3ApiError(502, "h3_invalid_job", "H3 返回的任务数据无效");
    }
    const string = (value)=>typeof value === "string" ? value : "";
    const number = (value)=>typeof value === "number" && Number.isFinite(value) ? value : null;
    return {
        id,
        status: job.status,
        preset: string(job.preset),
        workflow_id: string(job.workflow_id),
        prompt: string(job.prompt),
        width: number(job.width),
        height: number(job.height),
        seconds: number(job.seconds),
        sampler_steps: number(job.sampler_steps),
        interpolate: typeof job.interpolate === "boolean" ? job.interpolate : null,
        progress: string(job.progress),
        error: string(job.error),
        has_video: job.has_video === true,
        has_poster: job.has_poster === true,
        created_at: string(job.created_at),
        started_at: string(job.started_at),
        finished_at: string(job.finished_at),
        client_request_id: string(job.client_request_id)
    };
}
async function getH3Job(baseUrl, cardCode, h3JobId) {
    if (baseUrl === RPFilmStudio.rh.base) return RPFilmStudio.rh.getJob(cardCode, h3JobId);
    const response = await fetch(apiUrl(baseUrl, `/jobs/${h3JobId}`), {
        headers: authHeaders(cardCode),
        redirect: "manual",
        signal: AbortSignal.timeout(20_000)
    });
    const data = await readJsonOrThrow(response);
    return normalizeJob(data.job, h3JobId);
}
async function findH3JobByRequestId(baseUrl, cardCode, clientRequestId) {
    const response = await fetch(apiUrl(baseUrl, "/jobs"), {
        headers: authHeaders(cardCode),
        redirect: "manual",
        signal: AbortSignal.timeout(15_000)
    });
    if ([404, 405, 501].includes(response.status)) {
        await response.body?.cancel().catch(() => undefined);
        return { supported: false, job: null };
    }
    const data = await readJsonOrThrow(response);
    const rawList = Array.isArray(data) ? data : Array.isArray(data?.jobs) ? data.jobs : Array.isArray(data?.items) ? data.items : null;
    if (!rawList) return { supported: false, job: null };
    for (const raw of rawList) {
        try {
            const normalized = normalizeJob(raw);
            if (normalized.client_request_id === clientRequestId) {
                return { supported: true, job: normalized };
            }
        } catch {}
    }
    return { supported: true, job: null };
}
async function cancelH3Job(baseUrl, cardCode, h3JobId) {
    if (baseUrl === RPFilmStudio.rh.base) return RPFilmStudio.rh.unsupportedCancel();
    const response = await fetch(apiUrl(baseUrl, `/jobs/${h3JobId}/cancel`), {
        method: "POST",
        headers: authHeaders(cardCode),
        redirect: "manual",
        signal: AbortSignal.timeout(20_000)
    });
    const data = await readJsonOrThrow(response);
    return normalizeJob(data.job, h3JobId);
}
async function deleteH3Job(baseUrl, cardCode, h3JobId) {
    if (baseUrl === RPFilmStudio.rh.base) return;
    const response = await fetch(apiUrl(baseUrl, `/jobs/${h3JobId}`), {
        method: "DELETE",
        headers: authHeaders(cardCode),
        redirect: "manual",
        signal: AbortSignal.timeout(20_000)
    });
    if (response.status === 404) {
        await response.body?.cancel();
        return;
    }
    if (!response.ok) {
        throw await upstreamError(response);
    }
    await response.body?.cancel();
}
async function fetchH3Media(baseUrl, cardCode, h3JobId, kind, download = false, rangeHeader, method = "GET", ifRange) {
    if (baseUrl === RPFilmStudio.rh.base) return RPFilmStudio.rh.media(cardCode, h3JobId, kind, rangeHeader, method, ifRange);
    const suffix = kind === "video" ? `/jobs/${h3JobId}/video${download ? "?download=1" : ""}` : `/jobs/${h3JobId}/poster`;
    const rangeHeaders = {};
    if (rangeHeader) rangeHeaders.Range = rangeHeader;
    if (rangeHeader && ifRange) rangeHeaders["If-Range"] = ifRange;
    const h3Url = apiUrl(baseUrl, suffix);
    const requestH3 = (verb)=>fetch(h3Url, {
            method: verb,
            headers: authHeaders(cardCode, rangeHeaders),
            redirect: "manual",
            signal: AbortSignal.timeout(30_000)
        });
    let response = await requestH3(method);
    if (method === "HEAD" && [
        404,
        405,
        501
    ].includes(response.status)) {
        await response.body?.cancel();
        response = await requestH3("GET");
    }
    let currentUrl = h3Url;
    const signal = AbortSignal.timeout(120_000);
    for(let hop = 0; [
        301,
        302,
        303,
        307,
        308
    ].includes(response.status); hop++){
        const location = response.headers.get("Location");
        await response.body?.cancel();
        if (!location || hop === 4) throw new H3ApiError(502, "invalid_redirect", "H3 返回的成片地址无效");
        try {
            currentUrl = assertSafeExternalImageUrl(new URL(location, currentUrl).href).href;
        } catch  {
            throw new H3ApiError(502, "invalid_redirect", "H3 返回的成片地址无效");
        }
        const options = {
            headers: rangeHeaders,
            redirect: "manual",
            signal
        };
        response = await fetch(currentUrl, {
            ...options,
            method
        });
        if (method === "HEAD" && [
            403,
            404,
            405,
            501
        ].includes(response.status)) {
            await response.body?.cancel();
            response = await fetch(currentUrl, {
                ...options,
                method: "GET"
            });
        }
    }
    if (!response.ok && response.status !== 416) {
        throw await upstreamError(response);
    }
    return response;
}

const decoder = new TextDecoder();
const invalidForm = ()=>new H3ApiError(400, "invalid_form", "上传表单格式无效，请提供 kind 和 file");
class MultipartReader {
    buffer = new Uint8Array(0);
    input;
    constructor(input){
        this.input = input;
    }
    async fill() {
        const next = await this.input.next();
        if (next.done) throw invalidForm();
        if (!this.buffer.length) {
            this.buffer = next.value;
            return;
        }
        const joined = new Uint8Array(this.buffer.length + next.value.length);
        joined.set(this.buffer);
        joined.set(next.value, this.buffer.length);
        this.buffer = joined;
    }
    async take(count) {
        while(this.buffer.length < count)await this.fill();
        const result = this.buffer.subarray(0, count);
        this.buffer = this.buffer.subarray(count);
        return result;
    }
    async *until(marker, partBoundary = false) {
        const width = marker.length + (partBoundary ? 2 : 0);
        while(true){
            const last = this.buffer.length - width;
            for(let offset = this.buffer.indexOf(marker[0]); offset >= 0 && offset <= last; offset = this.buffer.indexOf(marker[0], offset + 1)){
                if (!marker.every((byte, index)=>byte === this.buffer[offset + index])) continue;
                const end = offset + marker.length;
                if (partBoundary && !(this.buffer[end] === 45 && this.buffer[end + 1] === 45 || this.buffer[end] === 13 && this.buffer[end + 1] === 10)) continue;
                const content = this.buffer.subarray(0, offset);
                this.buffer = this.buffer.subarray(end);
                if (content.length) yield content;
                return;
            }
            if (last >= 0) yield await this.take(last + 1);
            await this.fill();
        }
    }
    async close() {
        await this.input.return(undefined);
    }
}
function parseKind(value) {
    if (value === "image" || value === "video" || value === "audio") return value;
    throw invalidForm();
}
function mediaKind(type, filename) {
    if (type.startsWith("image/")) return "image";
    if (type.startsWith("video/")) return "video";
    if (type.startsWith("audio/")) return "audio";
    if (/\.(?:mp4|mov|m4v|webm|mkv|avi)$/i.test(filename)) return "video";
    if (/\.(?:mp3|m4a|wav|aac|ogg|opus|flac)$/i.test(filename)) return "audio";
    return "image";
}
async function partHeaders(reader) {
    const header = await collectBlob(reader.until(encoder.encode("\r\n\r\n")), 8192, invalidForm);
    const lines = (await header.text()).split("\r\n");
    const disposition = lines.find((line)=>/^content-disposition:\s*form-data;/i.test(line)) ?? "";
    const name = /;\s*name="([^"]+)"/i.exec(disposition)?.[1];
    const filename = /;\s*filename="([^"]*)"/i.exec(disposition)?.[1];
    const type = lines.find((line)=>/^content-type:/i.test(line))?.slice(13).trim().toLowerCase();
    return {
        name,
        filename,
        type
    };
}
async function uploadMultipartToH3(request, baseUrl, cardCode) {
    const contentType = request.headers.get("Content-Type") ?? "";
    const boundary = /;\s*boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
    const token = boundary?.[1] ?? boundary?.[2] ?? "";
    if (!request.body || !/^[0-9A-Za-z'()+_,./:=? -]{1,70}$/.test(token) || token.endsWith(" ")) {
        throw invalidForm();
    }
    const reader = new MultipartReader(readChunks(request.body));
    const marker = encoder.encode("\r\n--" + token);
    const readKind = async ()=>parseKind((await (await collectBlob(reader.until(marker, true), 16, invalidForm)).text()).trim());
    let declaredKind;
    try {
        const first = "--" + token + "\r\n";
        if (decoder.decode(await reader.take(first.length)) !== first) throw invalidForm();
        let part = await partHeaders(reader);
        if (part.name === "kind" && part.filename === undefined) {
            declaredKind = await readKind();
            if (decoder.decode(await reader.take(2)) !== "\r\n") throw invalidForm();
            part = await partHeaders(reader);
        }
        if (part.name !== "file" || !part.filename) throw invalidForm();
        const kind = declaredKind ?? mediaKind(part.type ?? "", part.filename);
        const finish = async ()=>{
            let suffix = decoder.decode(await reader.take(2));
            if (!declaredKind) {
                if (suffix !== "\r\n") throw invalidForm();
                const field = await partHeaders(reader);
                if (field.name !== "kind" || field.filename !== undefined || await readKind() !== kind) throw invalidForm();
                suffix = decoder.decode(await reader.take(2));
            }
            if (suffix !== "--") throw invalidForm();
        };
        const limit = H3_UPLOAD_MAX_BYTES[kind];
        const tooLarge = ()=>new H3ApiError(413, "file_too_large", "文件体积超出限制（最大 " + limit / 1048576 + " MB）");
        const file = reader.until(marker, true);
        if (kind === "image") {
            const blob = await collectBlob(file, limit, tooLarge, part.type);
            await finish();
            return await uploadH3Asset(baseUrl, cardCode, {
                file: blob,
                filename: part.filename,
                kind
            });
        }
        const upstreamBoundary = "rph-h3-" + crypto.randomUUID();
        const filename = part.filename.replace(/["\\\r\n]/g, "_");
        const mime = part.type && /^[\w.+-]+\/[\w.+-]+$/.test(part.type) ? part.type : "application/octet-stream";
        let length = 0, complete = false;
        async function* encodeFile() {
            yield encoder.encode('--' + upstreamBoundary + '\r\nContent-Disposition: form-data; name="file"; filename="' + filename + '"\r\nContent-Type: ' + mime + '\r\n\r\n');
            for await (const chunk of file){
                length += chunk.length;
                if (length > limit) throw tooLarge();
                yield chunk;
            }
            if (!length) throw new H3ApiError(400, "empty_upload", "上传文件为空");
            await finish();
            complete = true;
            yield encoder.encode("\r\n--" + upstreamBoundary + "--\r\n");
        }
        const encoded = encodeFile();
        let inputError;
        const stream = new ReadableStream({
            async pull (controller) {
                try {
                    const next = await encoded.next();
                    if (next.done) controller.close();
                    else controller.enqueue(next.value);
                } catch (error) {
                    inputError = error;
                    controller.error(error);
                }
            },
            async cancel () {
                await encoded.return(undefined);
            }
        });
        try {
            const result = await uploadH3Multipart(baseUrl, cardCode, kind, filename, () => length, stream, upstreamBoundary);
            if (!complete) throw invalidForm();
            return result;
        } catch (error) {
            throw inputError ?? error;
        }
    } finally{
        await reader.close();
    }
}

// H3 视频只写入此命名空间。meta 在媒体写完后发布，墓碑在删除前写入。
const H3_JOBS = 'rp-h3/jobs/';
const H3_VIDEO_LIMIT = 256 * 1024 ** 2;
const H3_POSTER_LIMIT = 16 * 1024 ** 2;
const H3_R2_PART_SIZE = 12 * 1024 ** 2;
const h3Keys = id => {
    const prefix = H3_JOBS + id + '/';
    return { video: prefix + 'video.mp4', poster: prefix + 'poster.webp', meta: prefix + 'meta.json', ctx: prefix + 'ctx.json', deleted: prefix + 'deleted' };
};
const isH3Deleted = async (bucket, id) => Boolean(await bucket.head(h3Keys(id).deleted));
const h3Deleted = () => new H3ApiError(404, 'job_deleted', '任务已删除');
const cleanH3Character = value => typeof value === 'string' ? value.trim().slice(0, 96) : '';

async function putH3Multipart(bucket, key, stream, contentType, limit) {
    const buffer = new Uint8Array(H3_R2_PART_SIZE);
    let used = 0, size = 0, upload;
    const parts = [];
    const flush = async () => {
        upload ??= await bucket.createMultipartUpload(key, { httpMetadata: { contentType } });
        parts.push(await upload.uploadPart(parts.length + 1, buffer.subarray(0, used)));
        used = 0;
    };
    try {
        for await (const chunk of readChunks(stream)) {
            size += chunk.byteLength;
            if (size > limit) throw new H3ApiError(413, 'media_too_large', '媒体体积超出持久化上限');
            for (let offset = 0; offset < chunk.byteLength;) {
                const length = Math.min(chunk.byteLength - offset, buffer.byteLength - used);
                buffer.set(chunk.subarray(offset, offset + length), used);
                used += length;
                offset += length;
                if (used === buffer.byteLength) await flush();
            }
        }
        if (!size) throw new H3ApiError(502, 'empty_media', 'H3 返回的媒体为空');
        if (!upload) {
            await bucket.put(key, buffer.subarray(0, used), { httpMetadata: { contentType } });
        } else {
            if (used) await flush();
            await upload.complete(parts);
        }
    } catch (error) {
        await upload?.abort().catch(() => {});
        throw error;
    }
}

async function putH3Media(bucket, key, response, kind, limit) {
    const rawType = response.headers.get('content-type');
    const contentType = mediaContentType(kind, rawType);
    if (response.status !== 200 || !response.body || !isMediaType(kind, rawType)) {
        await response.body?.cancel();
        throw new H3ApiError(502, 'invalid_media', 'H3 返回的媒体格式无效');
    }
    const length = Number(response.headers.get('content-length'));
    if (!response.headers.has('content-encoding') && Number.isSafeInteger(length) && length > 0) {
        if (length > limit) {
            await response.body.cancel();
            throw new H3ApiError(413, 'media_too_large', '媒体体积超出持久化上限');
        }
        const fixed = new FixedLengthStream(length);
        const piping = response.body.pipeTo(fixed.writable);
        piping.catch(() => {});
        try {
            await bucket.put(key, fixed.readable, { httpMetadata: { contentType } });
            await piping;
        } catch (error) {
            void fixed.readable.cancel().catch(() => {});
            throw error;
        }
    } else {
        // R2 put 需要定长流。无长度的回源正文用固定大小的分片逐个写入。
        await putH3Multipart(bucket, key, response.body, contentType, limit);
    }
}

async function readH3Meta(bucket, id) {
    const obj = await bucket.get(h3Keys(id).meta);
    if (!obj) return null;
    try {
        const meta = await readJson(obj, 65536);
        // 老归档里的 h3JobId 是数字，读出来一律换成字符串。
        return normalizeJobId(meta?.h3JobId) === id ? { ...meta, h3JobId: id } : null;
    } catch {
        return null;
    }
}

async function h3AccountScope(baseUrl, cardCode) {
    if (!baseUrl || !cardCode) return '';
    let normalized;
    try { normalized = normalizeH3BaseUrl(baseUrl); } catch { return ''; }
    return (await hash(normalized + '\0' + cardCode)).slice(0, 24);
}

function cleanH3AccountScope(value) {
    return typeof value === 'string' && /^[0-9a-f]{24}$/.test(value) ? value : '';
}

function assertH3JobAccount(storedScope, expectedScope, currentScope) {
    const jobScope = cleanH3AccountScope(storedScope) || cleanH3AccountScope(expectedScope);
    if (jobScope && currentScope && jobScope !== currentScope) {
        throw new H3ApiError(409, 'h3_account_mismatch', '该任务属于其他 H3 接口或卡密，请切回原配置后再操作');
    }
}

async function recordH3ArchiveError(env, id, error) {
    const entry = {
        message: error instanceof H3ApiError ? error.message : 'R2 归档失败，请稍后重试',
        code: error instanceof H3ApiError ? error.code : 'archive_failed',
        status: error instanceof H3ApiError ? error.status : 502,
        at: Date.now()
    };
    const errors = state(env).h3ArchiveErrors;
    if (errors.size >= 64 && !errors.has(id)) errors.delete(errors.keys().next().value);
    errors.set(id, entry);
    const bucket = env.RP_SYNC_R2;
    if (bucket && !(await isH3Deleted(bucket, id).catch(() => true))) {
        try {
            const existing = await readH3Context(bucket, id) || {};
            await bucket.put(h3Keys(id).ctx, JSON.stringify({ ...existing, archiveError: entry }), {
                httpMetadata: { contentType: 'application/json; charset=utf-8' }
            });
            state(env).storage = null;
        } catch {}
    }
}

function readH3ArchiveError(env, id, storedCtx = null) {
    const errors = state(env).h3ArchiveErrors;
    const mem = errors.get(id);
    if (mem) {
        if (Date.now() - mem.at <= 10 * 60 * 1000) return mem;
        errors.delete(id);
    }
    const persisted = storedCtx?.archiveError;
    if (persisted && typeof persisted.message === 'string' && Number.isFinite(persisted.at) &&
        Date.now() - persisted.at <= 10 * 60 * 1000) {
        return persisted;
    }
    return null;
}

async function readH3Context(bucket, id) {
    const obj = await bucket.get(h3Keys(id).ctx);
    if (!obj) return null;
    try { return await readJson(obj, 128 * 1024); } catch { return null; }
}

function sanitizeH3RefUrl(raw) {
    if (typeof raw !== 'string') return '';
    const text = raw.trim();
    if (!text || text.length > 1024) return '';
    if (text.startsWith('/image/api/')) return text;
    try {
        const parsed = new URL(text);
        return parsed.protocol === 'https:' ? parsed.href : '';
    } catch {
        return '';
    }
}

function sanitizeH3JobInput(raw, fallbackPayload = null) {
    const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const base = fallbackPayload && typeof fallbackPayload === 'object' && !Array.isArray(fallbackPayload) ? fallbackPayload : {};
    const pickStr = (value, max) => typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : '';
    const pickInt = value => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;
    const pickPos = value => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
    const pickStrList = (value, maxItems, maxLen) => Array.isArray(value)
        ? value.slice(0, maxItems).filter(item => typeof item === 'string' && item.trim()).map(item => item.trim().slice(0, maxLen))
        : [];
    const pickLabelList = (value, limit, maxLen) => Array.isArray(value)
        ? value.slice(0, limit).map(item => typeof item === 'string' ? item.trim().slice(0, maxLen) : '')
        : [];

    const input = {};
    const preset = pickStr(base.preset ?? source.preset, 256);
    const workflowId = pickStr(base.workflow_id ?? source.workflow_id, 256);
    const video = pickStr(base.video ?? source.video, 512);
    if (preset) input.preset = preset;
    if (workflowId) input.workflow_id = workflowId;
    if (video) input.video = video;

    const width = pickInt(base.width ?? source.width);
    const height = pickInt(base.height ?? source.height);
    const seconds = pickPos(base.seconds ?? source.seconds);
    const samplerSteps = pickInt(base.sampler_steps ?? source.sampler_steps);
    const interpolate = typeof base.interpolate === 'boolean' ? base.interpolate
        : (typeof source.interpolate === 'boolean' ? source.interpolate : null);
    if (width !== null) input.width = width;
    if (height !== null) input.height = height;
    if (seconds !== null) input.seconds = seconds;
    if (samplerSteps !== null) input.sampler_steps = samplerSteps;
    if (interpolate !== null) input.interpolate = interpolate;

    const images = pickStrList(base.images ?? source.images, 20, 512);
    if (images.length) {
        input.images = images;
        const imageRoles = pickLabelList(source.imageRoles, images.length, 128);
        if (imageRoles.some(Boolean)) input.imageRoles = imageRoles;
        if (Array.isArray(source.imageMeta)) {
            const imageMeta = source.imageMeta.slice(0, images.length).map(entry => {
                if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return {};
                const item = {};
                const role = pickStr(entry.role, 128);
                const label = pickStr(entry.label, 128);
                const character = pickStr(entry.character, 96);
                const key = pickStr(entry.key, 256);
                const url = sanitizeH3RefUrl(entry.url);
                if (role) item.role = role;
                if (label) item.label = label;
                if (character) item.character = character;
                if (key && key.startsWith('rp-images/characters/')) item.key = key;
                if (url) item.url = url;
                if (entry.fromFrame === true) item.fromFrame = true;
                return item;
            });
            if (imageMeta.some(item => Object.keys(item).length > 0)) input.imageMeta = imageMeta;
        }
    }

    const refVideos = pickStrList(base.ref_videos ?? source.ref_videos, 20, 512);
    if (refVideos.length) {
        input.ref_videos = refVideos;
        const names = pickLabelList(source.refVideoNames, refVideos.length, 128);
        if (names.some(Boolean)) input.refVideoNames = names;
    }

    const refAudios = pickStrList(base.ref_audios ?? source.ref_audios, 20, 512);
    if (refAudios.length) {
        input.ref_audios = refAudios;
        const names = pickLabelList(source.refAudioNames, refAudios.length, 128);
        if (names.some(Boolean)) input.refAudioNames = names;
    }

    if (!Object.keys(input).length) return null;
    if (encoder.encode(JSON.stringify(input)).byteLength > 12288 && input.imageMeta) {
        input.imageMeta = input.imageMeta.map(({ url: _u, ...rest }) => rest);
    }
    if (encoder.encode(JSON.stringify(input)).byteLength > 12288) {
        delete input.imageMeta;
    }
    return encoder.encode(JSON.stringify(input)).byteLength <= 12288 ? input : null;
}

function serializeH3Meta(meta, maxBytes = 65536) {
    const full = meta.prompt;
    const prefix = end => {
        const last = full.charCodeAt(end - 1);
        return full.slice(0, last >= 0xD800 && last <= 0xDBFF ? end - 1 : end);
    };
    meta.prompt = prefix(full.length);
    const json = JSON.stringify(meta);
    if (encoder.encode(json).byteLength <= maxBytes) return json;
    let low = 0, high = full.length;
    while (low + 1 < high) {
        const mid = Math.floor((low + high) / 2);
        meta.prompt = prefix(mid);
        if (encoder.encode(JSON.stringify(meta)).byteLength <= maxBytes) low = mid;
        else high = mid;
    }
    meta.prompt = prefix(low);
    return JSON.stringify(meta);
}

async function persistH3Job(env, baseUrl, cardCode, job, extraCharacter = '', extraInput = null, accountScope = '') {
    const bucket = env.RP_SYNC_R2;
    const { id } = job;
    const keys = h3Keys(id);
    if (await isH3Deleted(bucket, id)) throw h3Deleted();
    const persisting = state(env).h3Persisting;
    persisting.add(id);
    try {
        const saved = await readH3Meta(bucket, id);
        if (saved) {
            state(env).h3ArchiveErrors.delete(id);
            return saved;
        }
        if (!(await bucket.head(keys.video))?.size) {
            const video = await fetchH3Media(baseUrl, cardCode, id, 'video', true);
            await putH3Media(bucket, keys.video, video, 'video', H3_VIDEO_LIMIT);
            state(env).storage = null;
        }

        let hasPoster = false;
        if (job.has_poster) {
            hasPoster = Boolean((await bucket.head(keys.poster))?.size);
            if (!hasPoster) {
                try {
                    const poster = await fetchH3Media(baseUrl, cardCode, id, 'poster');
                    await putH3Media(bucket, keys.poster, poster, 'poster', H3_POSTER_LIMIT);
                    state(env).storage = null;
                    hasPoster = true;
                } catch (error) {
                    // H3 有时在任务仍可下载时清掉预览图。
                    if (!(error instanceof H3ApiError && error.status === 404)) throw error;
                }
            }
        }

        const storedCtx = await readH3Context(bucket, id);
        const characterName = cleanH3Character(extraCharacter || storedCtx?.characterName || '');
        const input = sanitizeH3JobInput(storedCtx?.input) || sanitizeH3JobInput(extraInput) || null;
        const storedScope = cleanH3AccountScope(storedCtx?.accountScope) || cleanH3AccountScope(accountScope) || await h3AccountScope(baseUrl, cardCode);
        const workflowId = String(job.workflow_id || input?.workflow_id || '').slice(0, 256);
        const samplerSteps = job.sampler_steps ?? input?.sampler_steps ?? null;
        const interpolate = typeof job.interpolate === 'boolean' ? job.interpolate
            : (typeof input?.interpolate === 'boolean' ? input.interpolate : null);
        const meta = {
            h3JobId: id,
            preset: (job.preset || job.workflow_id || input?.preset || input?.workflow_id || 'standard').slice(0, 256),
            ...(workflowId ? { workflowId } : {}),
            prompt: String(job.prompt || storedCtx?.prompt || '').slice(0, 16000),
            characterName,
            width: job.width ?? input?.width ?? null,
            height: job.height ?? input?.height ?? null,
            seconds: job.seconds ?? input?.seconds ?? null,
            ...(samplerSteps !== null ? { samplerSteps } : {}),
            ...(interpolate !== null ? { interpolate } : {}),
            ...(input ? { input } : {}),
            ...(storedScope ? { accountScope: storedScope } : {}),
            hasPoster,
            videoKey: keys.video,
            videoBytes: (await bucket.head(keys.video))?.size ?? null,
            posterKey: hasPoster ? keys.poster : null,
            createdAt: job.created_at.slice(0, 128) || new Date().toISOString(),
            persistedAt: new Date().toISOString()
        };
        const written = await bucket.put(keys.meta, serializeH3Meta(meta), {
            httpMetadata: { contentType: 'application/json; charset=utf-8' },
            onlyIf: { etagDoesNotMatch: '*' }
        });
        if (written) state(env).storage = null;
        state(env).h3ArchiveErrors.delete(id);
        return written ? meta : (await readH3Meta(bucket, id)) ?? meta;
    } catch (error) {
        if (!(error instanceof H3ApiError && error.code === 'job_deleted')) {
            await recordH3ArchiveError(env, id, error);
        }
        throw error;
    } finally {
        persisting.delete(id);
        // 其他 isolate 也可能在删除之后才写完。保留墓碑并回收迟到的写入。
        if (await isH3Deleted(bucket, id)) {
            await bucket.delete([keys.video, keys.poster, keys.meta, keys.ctx]);
            state(env).storage = null;
            state(env).h3ArchiveErrors.delete(id);
            throw h3Deleted();
        }
    }
}

async function deleteH3JobFromR2(env, id) {
    const bucket = env.RP_SYNC_R2;
    const keys = h3Keys(id);
    await bucket.put(keys.deleted, '1');
    try { await bucket.delete([keys.video, keys.poster, keys.meta, keys.ctx]); }
    finally {
        state(env).storage = null;
        state(env).h3ArchiveErrors.delete(id);
    }
}

async function deleteH3JobEverywhere(env, base, card, id, { currentScope = '', expectedScope = '' } = {}) {
    const bucket = env.RP_SYNC_R2;
    const keys = h3Keys(id);
    let hasR2Archive = false;
    let alreadyDeleted = false;
    let storedScope = '';
    if (bucket) {
        const [meta, ctxObj, videoHead, posterHead, deletedHead] = await Promise.all([
            readH3Meta(bucket, id),
            readH3Context(bucket, id),
            bucket.head(keys.video),
            bucket.head(keys.poster),
            bucket.head(keys.deleted)
        ]);
        hasR2Archive = Boolean(meta || videoHead || posterHead);
        alreadyDeleted = Boolean(deletedHead);
        storedScope = cleanH3AccountScope(meta?.accountScope) || cleanH3AccountScope(ctxObj?.accountScope);
    }
    const inFlightPersist = state(env).h3Persisting.has(id);
    const hasR2State = hasR2Archive || inFlightPersist;
    const jobScope = storedScope || cleanH3AccountScope(expectedScope);
    const accountMismatch = Boolean(jobScope && currentScope && jobScope !== currentScope);
    const shouldCallUpstream = Boolean(((base && card) || !bucket) && !accountMismatch);

    if (accountMismatch) {
        if (bucket && hasR2State) {
            await deleteH3JobFromR2(env, id);
            return {
                deleted: true,
                r2Deleted: true,
                upstreamDeleted: false,
                upstreamSkipped: 'account_mismatch',
                warning: '已删除 R2 归档；该任务属于其他 H3 接口或卡密，未操作上游任务'
            };
        }
        throw new H3ApiError(409, 'h3_account_mismatch', '该任务属于其他 H3 接口或卡密，请切回原配置后再删除上游任务', {
            r2Deleted: false,
            upstreamDeleted: false
        });
    }

    if (base === RPFilmStudio.rh.base) {
        if (bucket) await deleteH3JobFromR2(env, id);
        return { deleted: true, r2Deleted: Boolean(bucket), upstreamDeleted: false, warning: "已移除本站记录，RunningHub 官网任务不受影响。" };
    }
    if (bucket && (hasR2State || alreadyDeleted)) {
        if (hasR2State) await deleteH3JobFromR2(env, id);
        if (shouldCallUpstream) {
            try {
                await deleteH3Job(base, requireH3Card(card), id);
                return { deleted: true, r2Deleted: true, upstreamDeleted: true };
            } catch (error) {
                if (hasR2Archive && error instanceof H3ApiError && error.code === 'h3_auth_failed') {
                    return {
                        deleted: true,
                        r2Deleted: true,
                        upstreamDeleted: false,
                        warning: '已删除 R2 归档，但当前 H3 卡密鉴权失败，未同步删除上游任务'
                    };
                }
                const status = error instanceof H3ApiError ? error.status : 502;
                const code = error instanceof H3ApiError ? error.code : 'upstream_delete_failed';
                const message = error instanceof H3ApiError ? error.message : '上游任务删除失败，请稍后重试';
                throw new H3ApiError(status, code, message, { r2Deleted: true, upstreamDeleted: false, partial: true });
            }
        }
        return {
            deleted: true,
            r2Deleted: true,
            upstreamDeleted: false,
            ...(hasR2Archive ? { warning: '已删除 R2 归档；当前未配置 H3 接口或卡密，未操作上游任务' } : {})
        };
    }

    // 尚未归档至 R2 的纯上游任务：必须先成功删除上游，严禁在未配置凭据或上游失败时写入 R2 墓碑。
    if (!shouldCallUpstream) {
        if (jobScope) {
            throw new H3ApiError(409, 'h3_account_mismatch', '当前未配置原任务的 H3 接口或卡密，无法删除上游任务', {
                r2Deleted: false,
                upstreamDeleted: false
            });
        }
        throw new H3ApiError(503, 'card_not_configured', 'H3 服务尚未配置，无法删除上游任务', {
            r2Deleted: false,
            upstreamDeleted: false
        });
    }
    try {
        await deleteH3Job(base, requireH3Card(card), id);
    } catch (error) {
        if (error instanceof H3ApiError) {
            throw new H3ApiError(error.status, error.code, error.message, { r2Deleted: false, upstreamDeleted: false });
        }
        throw new H3ApiError(502, 'upstream_delete_failed', '上游任务删除失败，请稍后重试', { r2Deleted: false, upstreamDeleted: false });
    }
    if (bucket) await deleteH3JobFromR2(env, id);
    return { deleted: true, r2Deleted: Boolean(bucket), upstreamDeleted: true };
}

async function listH3Library(bucket, options = {}) {
    const limit = Math.min(30, Math.max(1, Number.isSafeInteger(options.limit) ? options.limit : 20));
    // 任务号比不出先后：按 meta.json 存进 R2 的时间从新到旧排。游标是上一页最后一条的「时间.任务号」，那条被删了也能接着往后翻。
    const cursor = /^(\d{1,15})\.([A-Za-z0-9_-]{1,64})$/.exec(options.cursor || '');
    const newestFirst = (aTime, aId, bTime, bId) => bTime - aTime || (aId < bId ? 1 : aId > bId ? -1 : 0);
    const characterFilter = cleanH3Character(options.character || '');
    const q = String(options.q || '').trim().toLowerCase();
    const mask = typeof options.redact === 'function' ? options.redact : value => value;
    const metaTimes = new Map();
    const deletedIds = new Set();
    const videoSizes = new Map();
    let listCursor, totalsTruncated = false;
    for (let page = 0; page < 10; page++) {
        const listed = await list(bucket, H3_JOBS, listCursor, 1000);
        for (const object of listed.objects) {
            const match = /^rp-h3\/jobs\/([A-Za-z0-9_-]{1,64})\/(meta\.json|deleted|video\.mp4)$/.exec(object.key);
            if (!match) continue;
            const id = match[1];
            if (match[2] === 'deleted') deletedIds.add(id);
            else if (match[2] === 'video.mp4') videoSizes.set(id, object.size);
            else if (object.size) metaTimes.set(id, object.uploaded?.getTime() || 0);
        }
        if (!listed.truncated || !listed.cursor) { listCursor = null; break; }
        listCursor = listed.cursor;
        if (page === 9) totalsTruncated = true;
    }
    const allIds = [...metaTimes.keys()].filter(id => !deletedIds.has(id))
        .sort((a, b) => newestFirst(metaTimes.get(a), a, metaTimes.get(b), b));
    const totalVideoBytes = allIds.reduce((sum, id) => sum + (videoSizes.get(id) || 0), 0);
    const eligible = cursor ? allIds.filter(id => newestFirst(Number(cursor[1]), cursor[2], metaTimes.get(id), id) < 0) : allIds;
    let items, lastScannedId;
    if (!characterFilter && !q) {
        const pageIds = eligible.slice(0, limit);
        items = (await pool(pageIds, 6, id => readH3Meta(bucket, id))).filter(Boolean);
        lastScannedId = pageIds.at(-1);
    } else {
        // 筛选时单次最多读取 35 条元数据，并按扫描位返回游标。
        const maxReads = 35;
        items = [];
        for (let offset = 0; offset < eligible.length && items.length < limit && offset < maxReads;) {
            const batchSize = Math.min(6, limit - items.length + 2, maxReads - offset);
            const batch = eligible.slice(offset, offset + batchSize);
            offset += batch.length;
            const metas = await pool(batch, 6, id => readH3Meta(bucket, id));
            for (let i = 0; i < batch.length; i++) {
                lastScannedId = batch[i];
                const meta = metas[i];
                if (!meta || characterFilter && cleanH3Character(meta.characterName) !== characterFilter) continue;
                if (q && ![meta.prompt, meta.characterName].some(value => mask(String(value || '')).toLowerCase().includes(q))) continue;
                items.push(meta);
                if (items.length >= limit) break;
            }
        }
    }
    const hasMore = Boolean(lastScannedId && eligible.at(-1) !== lastScannedId);
    return {
        items: items.map(meta => ({ ...meta, videoBytes: videoSizes.get(meta.h3JobId) ?? meta.videoBytes ?? null, archivedAt: metaTimes.get(meta.h3JobId) })),
        totalCount: allIds.length,
        totalVideoBytes,
        totalsTruncated,
        characters: [...new Set(items.map(meta => cleanH3Character(meta.characterName)).filter(Boolean))].sort(),
        hasMore,
        nextCursor: hasMore ? metaTimes.get(lastScannedId) + '.' + lastScannedId : null
    };
}

function h3ByteRanges(header, size) {
    if (!header || !/^bytes=/i.test(header)) return [];
    const specs = header.slice(6).split(',');
    if (specs.length > 4) return []; // RFC 7233 允许忽略过多分段。
    const ranges = [];
    for (const spec of specs) {
        const match = /^(\d*)-(\d*)$/.exec(spec.trim());
        if (!match || !match[1] && !match[2]) return null;
        const [, first, last] = match;
        const start = first ? Number(first) : Math.max(0, size - Number(last));
        const end = !first || !last ? size - 1 : Math.min(Number(last), size - 1);
        if (first && last && Number(last) < start) return null;
        if (start < size && end >= start) ranges.push({ start, end, length: end - start + 1 });
    }
    return ranges.length ? ranges : null;
}

function h3MediaHeaders(kind, id, rawType, download) {
    const type = mediaContentType(kind, rawType);
    const headers = new Headers({
        'content-type': type,
        'cache-control': 'private, no-store',
        'content-security-policy': "default-src 'none'; sandbox",
        'x-content-type-options': 'nosniff'
    });
    if (download) {
        const extension = kind === 'video' ? type.slice(6).replace('quicktime', 'mov') : type.slice(6).replace('jpeg', 'jpg');
        headers.set('content-disposition', 'attachment; filename="rph-h3-' + id + '.' + extension + '"');
    }
    return headers;
}

async function* h3MultipartRanges(boundary, type, size, ranges, objects) {
    try {
        for (let i = 0; i < ranges.length; i++) {
            const { start, end } = ranges[i];
            yield encoder.encode('--' + boundary + '\r\nContent-Type: ' + type +
                '\r\nContent-Range: bytes ' + start + '-' + end + '/' + size + '\r\n\r\n');
            yield* readChunks(objects[i].body);
            yield encoder.encode('\r\n');
        }
        yield encoder.encode('--' + boundary + '--\r\n');
    } finally {
        await Promise.all(objects.map(object => object.body.cancel().catch(() => {})));
    }
}

function streamH3Chunks(chunks, cancel = () => chunks.return()) {
    return new ReadableStream({
        async pull(controller) {
            const { value, done } = await chunks.next();
            if (done) controller.close();
            else controller.enqueue(value);
        },
        cancel
    });
}

async function serveH3R2Media(request, bucket, id, kind, download) {
    if (await isH3Deleted(bucket, id)) throw h3Deleted();
    const key = h3Keys(id)[kind];
    const range = request.method === 'GET' ? request.headers.get('range') : null;
    const ifRange = request.headers.get('if-range');
    for (let attempt = 0; attempt < 2; attempt++) {
        const head = await bucket.head(key);
        if (!head) return null;
        const modified = head.uploaded.toUTCString();
        const headers = h3MediaHeaders(kind, id, head.httpMetadata?.contentType, download);
        headers.set('accept-ranges', 'bytes');
        headers.set('etag', head.httpEtag);
        headers.set('last-modified', modified);
        const ranges = h3ByteRanges(ifRange === null || ifRange === head.httpEtag || ifRange === modified ? range : null, head.size);
        if (!ranges) {
            headers.set('content-range', 'bytes */' + head.size);
            return new Response(null, { status: 416, headers });
        }
        if (!ranges.length) headers.set('content-length', String(head.size));
        if (request.method === 'HEAD') return new Response(null, { headers });

        const objects = await Promise.all((ranges.length ? ranges : [null]).map(part =>
            bucket.get(key, {
                onlyIf: { etagMatches: head.etag },
                range: part ? { offset: part.start, length: part.length } : undefined
            })));
        if (objects.some(object => !object?.body)) {
            await Promise.all(objects.map(object => object?.body?.cancel()));
            // HEAD 与 GET 之间对象可能被替换或删除，先核对墓碑再重试。
            if (await isH3Deleted(bucket, id)) throw h3Deleted();
            continue;
        }
        if (!ranges.length) return new Response(objects[0].body, { headers });
        if (ranges.length === 1) {
            const { start, end, length } = ranges[0];
            headers.set('content-length', String(length));
            headers.set('content-range', 'bytes ' + start + '-' + end + '/' + head.size);
            return new Response(objects[0].body, { status: 206, headers });
        }
        const boundary = 'h3-' + crypto.randomUUID();
        const type = headers.get('content-type');
        headers.set('content-type', 'multipart/byteranges; boundary=' + boundary);
        const chunks = h3MultipartRanges(boundary, type, head.size, ranges, objects);
        const stream = streamH3Chunks(chunks, async () => {
            await chunks.return();
            await Promise.all(objects.map(object => object.body.cancel().catch(() => {})));
        });
        return new Response(stream, { status: 206, headers });
    }
    throw new H3ApiError(503, 'media_changed', '媒体正在更新，请稍后重试');
}

// H3 同源 API。
function h3Redactor(env, extra) {
    const variants = new Set();
    for (const value of [env.H3_CARD_CODE, env.RP_SYNC_PASSWORD, env.H3_ACCESS_TOKEN, extra]) {
        if (!value) continue;
        for (const secret of [String(value), String(value).trim()]) {
            if (!secret) continue;
            variants.add(secret.replace(/[.*+?^\x24{}()|[\]\\]/g, '\\$&'));
            for (const encoded of [encodeURIComponent(secret), new URLSearchParams({ s: secret }).toString().slice(2)]) {
                variants.add(encoded.replace(/[.*+?^\x24{}()|[\]\\]/g, '\\$&')
                    .replace(/%[0-9A-F]{2}/g, hex => hex.replace(/[A-F]/g, c => '[' + c + c.toLowerCase() + ']')));
            }
        }
    }
    if (!variants.size) return value => value;
    const pattern = new RegExp([...variants].sort((a, b) => b.length - a.length).join('|'), 'g');
    return value => value.replace(pattern, '[已隐藏]');
}

async function readH3Json(request, limit = 256 * 1024) {
    let data;
    try {
        data = await readJson(request, limit);
    } catch (error) {
        if (error.status === 413) throw new H3ApiError(413, 'request_too_large', 'JSON 请求超出大小限制');
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
        throw new H3ApiError(400, 'invalid_json', '请求需要有效的 JSON 对象');
    }
    return data;
}

function buildH3JobPayload(body) {
    const payload = {};
    const invalid = field => new H3ApiError(400, 'invalid_job', '任务参数 ' + field + ' 无效');
    for (const field of ['preset', 'workflow_id', 'prompt', 'video']) {
        const value = body[field];
        if (value === undefined) continue;
        if (typeof value !== 'string') throw invalid(field);
        payload[field] = value.trim();
    }
    if (!payload.preset && !payload.workflow_id) throw invalid('preset / workflow_id');

    for (const field of ['width', 'height', 'seconds', 'sampler_steps']) {
        const value = body[field];
        if (value === undefined) continue;
        if (!Number.isFinite(value) || value <= 0 || field !== 'seconds' && !Number.isSafeInteger(value)) throw invalid(field);
        payload[field] = value;
    }
    for (const field of ['images', 'ref_videos', 'ref_audios']) {
        const value = body[field];
        if (value === undefined) continue;
        if (!Array.isArray(value) || !value.every(item => typeof item === 'string' && item.trim())) throw invalid(field);
        payload[field] = value.map(item => item.trim());
    }
    if (body.interpolate !== undefined) {
        if (typeof body.interpolate !== 'boolean') throw invalid('interpolate');
        payload.interpolate = body.interpolate;
    }
    return payload;
}

const h3Redirect = status => [301, 302, 303, 307, 308].includes(status);

async function fetchH3ReferenceImage(rawUrl, siteOrigin) {
    const maxBytes = H3_UPLOAD_MAX_BYTES.image;
    const tooLarge = () => new H3ApiError(413, 'file_too_large', '参考图片最大为 20 MB');
    const unavailable = () => new H3ApiError(502, 'image_fetch_failed', '无法读取外部图片');
    const signal = AbortSignal.timeout(20_000);
    let url = assertSafeExternalImageUrl(rawUrl);
    for (let hop = 0; hop <= 4; hop++) {
        if (siteOrigin && (url.origin === siteOrigin || url.hostname.toLowerCase().replace(/\.$/, '') === new URL(siteOrigin).hostname.toLowerCase().replace(/\.$/, ''))) throw new H3ApiError(400, 'unsafe_host', '站内参考图请直接上传');
        const response = await fetch(url, { redirect: 'manual', signal }).catch(() => { throw unavailable(); });
        if (h3Redirect(response.status)) {
            await response.body?.cancel();
            const location = response.headers.get('location');
            if (!location || hop === 4) throw unavailable();
            let nextUrl;
            try { nextUrl = new URL(location, url); } catch { throw unavailable(); }
            url = assertSafeExternalImageUrl(nextUrl.href);
            continue;
        }

        const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() || '';
        if (!response.ok || !response.body || !type.startsWith('image/')) {
            await response.body?.cancel();
            if (response.ok && !type.startsWith('image/')) throw new H3ApiError(415, 'invalid_image', '链接需要直接指向图片');
            throw unavailable();
        }
        if (Number(response.headers.get('content-length')) > maxBytes) {
            await response.body.cancel();
            throw tooLarge();
        }
        let file;
        try {
            file = await collectBlob(readChunks(response.body), maxBytes, tooLarge, type);
        } catch (error) {
            if (error instanceof H3ApiError) throw error;
            throw unavailable();
        }
        const extension = type === 'image/jpeg' ? 'jpg' : type.slice(6).split('+')[0].replace(/[^a-z0-9]/g, '');
        return { file, filename: 'reference.' + (extension || 'img') };
    }
    throw unavailable();
}

async function uploadH3Reference(request, base, card, origin) {
    const type = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (type === 'multipart/form-data') return uploadMultipartToH3(request, base, card);
    if (type === 'application/json') {
        const { kind, imageUrl } = await readH3Json(request);
        if (kind !== 'image' || typeof imageUrl !== 'string') {
            throw new H3ApiError(400, 'invalid_upload', '请提供 HTTPS 图片链接和 image 类型');
        }
        return uploadH3Asset(base, card, { ...await fetchH3ReferenceImage(imageUrl, origin), kind });
    }
    throw new H3ApiError(415, 'unsupported_content_type', '请使用 multipart/form-data 或 application/json');
}

function h3JobDetails(job, meta, extra = null) {
    if (meta) {
        job = {
            ...job,
            id: meta.h3JobId,
            status: 'done',
            preset: meta.preset,
            workflow_id: meta.workflowId || job.workflow_id || '',
            prompt: meta.prompt,
            character_name: meta.characterName || '',
            width: meta.width,
            height: meta.height,
            seconds: meta.seconds,
            sampler_steps: meta.samplerSteps ?? job.sampler_steps ?? null,
            interpolate: typeof meta.interpolate === 'boolean' ? meta.interpolate
                : (typeof job.interpolate === 'boolean' ? job.interpolate : null),
            has_video: true,
            has_poster: meta.hasPoster,
            created_at: meta.createdAt
        };
    }
    const mediaUrl = '/__h3/media/' + job.id;
    const accountScope = cleanH3AccountScope(meta?.accountScope) || cleanH3AccountScope(extra?.accountScope);
    return {
        job, storage: meta ? 'r2' : 'upstream', persisted: Boolean(meta),
        characterName: meta?.characterName || job.character_name || '',
        ...(meta?.input ? { input: meta.input } : {}),
        ...(accountScope ? { accountScope } : {}),
        ...(extra?.archiveError ? { archiveError: extra.archiveError, ...(extra.archiveErrorCode ? { archiveErrorCode: extra.archiveErrorCode } : {}) } : {}),
        videoUrl: job.has_video ? mediaUrl + '?kind=video' : null,
        downloadUrl: job.has_video ? mediaUrl + '?kind=video&download=1' : null,
        posterUrl: job.has_poster ? mediaUrl + '?kind=poster' : null
    };
}

async function h3ReadJob(env, ctx, base, card, id, { currentScope = '', expectedScope = '' } = {}) {
    const bucket = env.RP_SYNC_R2;
    if (bucket && await isH3Deleted(bucket, id)) throw h3Deleted();
    const meta = bucket ? await readH3Meta(bucket, id) : null;
    // 已在 R2 完整归档的成片直接读 R2，切换 H3 接口/卡密、原卡密失效或上游清理均不影响查看播放。
    if (meta) return h3JobDetails(normalizeJob({ id, status: 'done' }), meta);
    const storedCtx = bucket ? await readH3Context(bucket, id) : null;
    assertH3JobAccount(storedCtx?.accountScope, expectedScope, currentScope);
    const job = await getH3Job(base, requireH3Card(card), id);
    if (bucket && job.status === 'done' && job.has_video && !state(env).h3Persisting.has(id)) {
        background(ctx, persistH3Job(env, base, card, job, '', null, currentScope));
    }
    const err = bucket && job.status === 'done' && job.has_video ? readH3ArchiveError(env, id, storedCtx) : null;
    return h3JobDetails(job, null, {
        accountScope: currentScope,
        ...(err ? { archiveError: err.message, archiveErrorCode: err.code } : {})
    });
}

async function h3ReadMedia(request, bucket, base, card, id, kind, download, redact, { currentScope = '', expectedScope = '' } = {}) {
    if (bucket) {
        const stored = await serveH3R2Media(request, bucket, id, kind, download);
        if (stored) return stored;
        const storedCtx = await readH3Context(bucket, id);
        assertH3JobAccount(storedCtx?.accountScope, expectedScope, currentScope);
    } else if (expectedScope) {
        assertH3JobAccount('', expectedScope, currentScope);
    }
    const response = await fetchH3Media(base, requireH3Card(card), id, kind, download,
        request.method === 'GET' ? request.headers.get('range') : null, request.method, request.headers.get('if-range'));
    const rawType = response.headers.get('content-type');
    if (response.status !== 416 && (![200, 206].includes(response.status) || !isMediaType(kind, rawType))) {
        await response.body?.cancel();
        throw new H3ApiError(502, 'invalid_media', 'H3 返回的媒体格式无效');
    }
    const headers = h3MediaHeaders(kind, id, rawType, download);
    const allowed = {
        'content-range': /^bytes (?:\d+-\d+|\*)\/(?:\d+|\*)$/i,
        'accept-ranges': /^(?:bytes|none)$/i,
        'etag': /^(?:W\/)?"[!#-~]*"$/,
        'last-modified': /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{2} [A-Za-z]{3} \d{4} \d{2}:\d{2}:\d{2} GMT$/
    };
    for (const [name, format] of Object.entries(allowed)) {
        const value = response.headers.get(name);
        if (value && format.test(value) && redact(value) === value && !/(?:\/\/|%2f%2f|[?&].*=)/i.test(value)) {
            headers.set(name, value);
        }
    }
    if (response.status !== 416 && !response.headers.has('content-encoding')) {
        const length = response.headers.get('content-length');
        if (length && /^\d+$/.test(length)) headers.set('content-length', length);
    }
    const omitBody = request.method === 'HEAD' || response.status === 416;
    if (omitBody) await response.body?.cancel();
    return new Response(omitBody ? null : response.body, { status: response.status, headers });
}

function requireH3Card(card) {
    if (!card) throw new H3ApiError(503, 'card_not_configured', 'H3 服务尚未配置');
    return card;
}

function validateUserH3BaseUrl(raw, siteOrigin = '') {
    const text = String(raw || '').trim();
    if (!text) return '';
    let parsed;
    try {
        parsed = assertSafeExternalImageUrl(text);
        if (parsed.search || parsed.hash) throw new Error();
    } catch {
        throw new H3ApiError(400, 'invalid_base_url', 'H3 接口地址需为有效的公网 HTTPS 域名');
    }
    if (RPFilmStudio.rh.isOfficial(parsed.hostname)) throw new H3ApiError(400, "invalid_base_url", "请切换到 RunningHub 模式，只需填写 API Key。");
    if (siteOrigin && parsed.origin === siteOrigin) {
        throw new H3ApiError(400, 'invalid_base_url', '不能将当前站点地址作为 H3 接口地址');
    }
    try {
        return normalizeH3BaseUrl(parsed.href);
    } catch {
        throw new H3ApiError(400, 'invalid_base_url', 'H3 接口地址需为有效的公网 HTTPS 域名');
    }
}

async function h3(request, env, ctx, url) {
    const { pathname: path, origin } = url;
    const { method } = request;
    const bucket = env.RP_SYNC_R2;
    const h3Pass = String(env.H3_ACCESS_TOKEN || env.RP_SYNC_PASSWORD || '').trim();
    const studioEnv = {
        ACCESS_TOKEN: h3Pass, H3_MEDIA: bucket, STUDIO_DB: env.STUDIO_DB,
        STUDIO_SECRET: env.STUDIO_SECRET, RUNNER_TOKEN: env.RUNNER_TOKEN
    };
    const envCard = String(env.H3_CARD_CODE || '').trim();
    const rh = RPFilmStudio.rh;
    const rhKey = readH3Cookie(request, rh.keyCookie);
    const usingRH = readH3Cookie(request, rh.modeCookie) === "runninghub";
    const cookieCard = readH3Cookie(request, H3_CARD_COOKIE);
    const rawCookieBase = readH3Cookie(request, H3_BASE_COOKIE);
    let cookieBase = '';
    if (rawCookieBase) {
        try { cookieBase = validateUserH3BaseUrl(rawCookieBase, origin); } catch { cookieBase = ''; }
    }
    let redact = h3Redactor(env, cookieCard || envCard);
    const reply = (value, status = 200, cookies) => {
        const headers = new Headers({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
        for (const item of Array.isArray(cookies) ? cookies : cookies ? [cookies] : []) {
            if (item) headers.append('set-cookie', item);
        }
        const body = method === 'HEAD' ? null : JSON.stringify(value, (_, item) => typeof item === 'string' ? redact(item) : item);
        return new Response(body, { status, headers });
    };
    const errorReply = (status, code, message, extra) => reply({
        error: { code, message, ...(extra && typeof extra === 'object' ? extra : {}) }
    }, status);
    try {
        const from = request.headers.get('origin');
        const fetchSite = request.headers.get('sec-fetch-site')?.toLowerCase() || '';
        if (method !== 'GET' && method !== 'HEAD' &&
            (fetchSite === 'cross-site' || (from !== null && from !== origin && fetchSite !== 'same-origin'))) {
            return errorReply(403, 'invalid_origin', '请从当前站点操作');
        }
        const secure = url.protocol === 'https:';
        const resolveDefaultBase = async () => {
            const raw = String(env.H3_BASE_URL || '').trim() ||
                String((await config(env, ctx).catch(() => null))?.video?.h3?.base || '').trim();
            return raw ? normalizeH3BaseUrl(raw) : '';
        };
        if (method === 'GET' && path === '/__h3/studio') return RPFilmStudio.standalone();
        // The runner validates its own credential. All browser operations use RP/H3 login below.
        if (path.startsWith('/__h3/api/studio/runner/')) {
            const res = await RPFilmStudio.studio(request, studioEnv);
            if (method === 'POST' && res.ok) {
                if (path.endsWith('/frame') || path.endsWith('/finish')) state(env).storage = null;
                else if (path.endsWith('/tick')) {
                    const text = await res.clone().text().catch(() => '');
                    if (text && !text.includes('"idle":true') && !text.includes('"phase":"waiting"')) state(env).storage = null;
                }
            }
            return res;
        }
        if (method === 'GET' && path === '/__h3/api/status') {
            const authed = await h3Authorized(request, h3Pass, origin);
            const serverBase = await resolveDefaultBase().catch(() => '');
            const activeBase = usingRH ? rh.base : cookieBase || serverBase;
            const hasCustomBase = Boolean(cookieBase && cookieBase !== serverBase);
            const statusCard = usingRH ? rhKey : hasCustomBase ? cookieCard : (cookieCard || envCard);
            const statusSource = cookieCard ? 'local' : (!hasCustomBase && serverBase && envCard) ? 'server' : 'none';
            const accountScope = authed ? await h3AccountScope(activeBase, statusCard) : '';
            return reply({
                authRequired: Boolean(h3Pass),
                authenticated: authed,
                cardConfigured: Boolean(activeBase && statusCard),
                cardSource: usingRH ? (rhKey ? "local" : "none") : statusSource,
              ...(authed && (rhKey || usingRH) ? {
                provider: usingRH ? "runninghub" : "h3", runninghubConfigured: Boolean(rhKey),
                h3BaseUrl: cookieBase || serverBase, h3Local: Boolean(cookieCard),
              } : {}),
                baseUrl: authed ? activeBase : '',
                defaultBaseUrl: authed ? serverBase : '',
                serverCardConfigured: Boolean(serverBase && envCard),
                accountScope,
                r2Enabled: Boolean(bucket),
                ...(authed && RPFilmStudio.studioReady(studioEnv) ? { studioReady: true } : {}),
                addonVersion: H3_ADDON_VERSION
            });
        }
        if (method === 'POST' && path === '/__h3/api/auth') {
            if (!h3Pass) return reply({ authenticated: true });
            const { passphrase } = await readH3Json(request);
            if (typeof passphrase !== 'string' || !await constantTimeEqual(passphrase.trim(), h3Pass)) {
                return errorReply(401, 'invalid_passphrase', '口令不正确');
            }
            const token = await signAuthSessionToken(h3Pass, origin);
            return reply({ authenticated: true }, 200, h3AuthCookie(token, secure));
        }
        if (method === 'POST' && path === '/__h3/api/logout') {
            return reply({ authenticated: !h3Pass }, 200, h3AuthCookie('', secure));
        }
        if (!await h3Authorized(request, h3Pass, origin)) return errorReply(401, 'unauthorized', '请先输入访问口令');

        if (method === 'POST' && path === '/__h3/api/chat-proxy') {
            if (!h3Pass) return errorReply(403, 'proxy_auth_required', '使用服务端分镜转发需先配置站点访问口令');
            const { endpoint, apiKey = '', payload } = await readH3Json(request, 4 * 1024 * 1024);
            if (typeof endpoint !== 'string' || !endpoint.trim()) return errorReply(400, 'invalid_endpoint', '请填写分镜接口地址');
            let parsed;
            try {
                parsed = assertSafeExternalImageUrl(endpoint);
                if (parsed.hash || parsed.href.includes('#')) throw new Error();
            } catch {
                return errorReply(400, 'invalid_endpoint', '分镜接口地址需为有效的公网 HTTPS 地址');
            }
            if (parsed.origin === origin || parsed.hostname.toLowerCase().replace(/\.$/, '') === new URL(origin).hostname.toLowerCase().replace(/\.$/, '')) return errorReply(400, 'invalid_endpoint', '分镜接口不能包含片段或指向本站');
            if (typeof apiKey !== 'string' || apiKey.length > 512 || /[\r\n\0]/.test(apiKey)) {
                return errorReply(400, 'invalid_api_key', '分镜 API 密钥格式无效');
            }
            if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return errorReply(400, 'invalid_payload', '分镜请求需要 JSON 对象');
            const key = apiKey.trim();
            const res = await fetch(parsed.href, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: 'Bearer ' + key } : {}) },
                body: JSON.stringify(payload),
                redirect: 'manual',
                signal: AbortSignal.timeout(150_000)
            }).catch(() => {
                throw new H3ApiError(502, 'proxy_fetch_failed', '无法连接到目标分镜接口');
            });
            if (h3Redirect(res.status)) {
                await res.body?.cancel();
                return errorReply(502, 'proxy_redirect_blocked', '分镜转发不支持跨站重定向，请填写最终接口地址');
            }
            const type = res.headers.get('content-type') || 'application/json; charset=utf-8';
            const isJson = /^[^;]+[+/]json\b/i.test(type);
            let body = res.body;
            if (!res.ok && body && (isJson || /^text\/(?!event-stream\b)/i.test(type))) {
                const proxyRedact = h3Redactor(env, key || cookieCard || envCard);
                const errBlob = await collectBlob(readChunks(body), 256 * 1024, () =>
                    new H3ApiError(502, 'proxy_error_too_large', '上游错误响应过大')).catch(() => null);
                const detail = errBlob ? await errBlob.text() : '';
                if (isJson && detail) {
                    try { body = JSON.stringify(JSON.parse(detail), (_, value) => typeof value === 'string' ? proxyRedact(value) : value); }
                    catch { body = proxyRedact(detail); }
                } else body = proxyRedact(detail);
            }
            return new Response(body, { status: res.status, headers: { 'content-type': type, 'cache-control': 'no-store' } });
        }

        if (path.startsWith('/__h3/api/studio/')) {
            const server = await resolveDefaultBase().catch(() => '');
            const card = usingRH ? rhKey : cookieBase && cookieBase !== server ? cookieCard : (cookieCard || envCard);
            const res = await RPFilmStudio.studio(request, studioEnv, usingRH ? rh.base : cookieBase || server, card);
            if (method === 'POST' && res.ok && !path.endsWith('/models') && !path.endsWith('/image')) state(env).storage = null;
            return res;
        }
        const defaultBaseUrl = await resolveDefaultBase();
        if ((path === '/__h3/api/config' || path === '/__h3/api/card') && (method === 'POST' || method === 'DELETE')) {
            const body = method === 'DELETE' ? { clear: true } : await readH3Json(request);
            if (body.provider === "runninghub") {
                const apiKey = rh.readKey(body, rhKey);
                redact = h3Redactor(env, apiKey);
                const verified = await rh.presets(apiKey, true);
                return reply({
                    ok: true, provider: "runninghub", cardConfigured: true, cardSource: "local",
                    baseUrl: rh.base, defaultBaseUrl, serverCardConfigured: Boolean(defaultBaseUrl && envCard),
                    runninghubConfigured: true, h3BaseUrl: cookieBase || defaultBaseUrl, h3Local: Boolean(cookieCard),
                    accountScope: await h3AccountScope(rh.base, apiKey),
                    ...verified,
                }, 200, [
                    h3Cookie(rh.keyCookie, encodeURIComponent(apiKey), secure),
                    h3Cookie(rh.modeCookie, "runninghub", secure),
                ]);
            }
            if ((body.provider !== undefined && body.provider !== "h3") || body.apiKey !== undefined) {
                return errorReply(400, "invalid_provider", "请选择正确的视频服务商。");
            }
            const clearAll = method === 'DELETE' || body.clear === true ||
                (body.cardCode === '' && (body.baseUrl === undefined || body.baseUrl === ''));
            if (clearAll) {
                const accountScope = await h3AccountScope(defaultBaseUrl, envCard);
                return reply({
                    ok: true,
                    cardConfigured: Boolean(defaultBaseUrl && envCard),
                    cardSource: (defaultBaseUrl && envCard) ? 'server' : 'none',
                    baseUrl: defaultBaseUrl,
                    defaultBaseUrl,
                    serverCardConfigured: Boolean(defaultBaseUrl && envCard),
                    accountScope
                }, 200, [h3CardCookie('', secure), h3BaseCookie('', secure),
                    h3Cookie(rh.keyCookie, '', secure), h3Cookie(rh.modeCookie, '', secure)]);
            }
            if (body.cardCode !== undefined && typeof body.cardCode !== 'string') {
                return errorReply(400, 'invalid_card', '卡密格式无效');
            }
            if (body.baseUrl !== undefined && typeof body.baseUrl !== 'string') {
                return errorReply(400, 'invalid_base_url', '接口地址格式无效');
            }
            const nextCard = body.cardCode !== undefined ? body.cardCode.trim() : '';
            if (nextCard && (nextCard.length > 512 || /[\r\n\0]/.test(nextCard))) {
                return errorReply(400, 'invalid_card', '卡密格式无效');
            }
            const validatedBase = body.baseUrl !== undefined ? validateUserH3BaseUrl(body.baseUrl, origin) : cookieBase;
            const effectiveBase = validatedBase || defaultBaseUrl;
            if (!effectiveBase) {
                return errorReply(400, 'invalid_base_url', '请填写 H3 接口地址');
            }
            if (effectiveBase === rh.base) return errorReply(400, "invalid_base_url", "请切换到 RunningHub 模式。");
            if (usingRH && !nextCard && cookieCard && effectiveBase !== (cookieBase || defaultBaseUrl)) {
              return errorReply(400, "invalid_card", "接口地址已更改，请重新填写对应的 H3 卡密。");
            }
            const isCustomBase = effectiveBase !== defaultBaseUrl;
            // 严禁把服务端环境变量 H3_CARD_CODE 发往用户自定义域名。
            const effectiveCard = isCustomBase ? (nextCard || cookieCard) : (nextCard || cookieCard || envCard);
            if (!effectiveCard) {
                return errorReply(400, 'invalid_card', isCustomBase ? '使用自定义 H3 接口地址时请填写对应的 H3 卡密' : '请填写 H3 卡密');
            }
            redact = h3Redactor(env, effectiveCard);
            let verified;
            try {
                verified = await fetchH3Presets(effectiveBase, effectiveCard, env, true, true);
            } catch (error) {
                if (error instanceof H3ApiError && error.code === 'h3_auth_failed') {
                    return errorReply(400, 'invalid_card', 'H3 卡密无效或已过期，请核对后重试');
                }
                throw error;
            }
            const cookies = [];
            if (usingRH) cookies.push(h3Cookie(rh.modeCookie, "", secure));
            if (nextCard) cookies.push(h3CardCookie(nextCard, secure));
            cookies.push(h3BaseCookie(validatedBase && validatedBase !== defaultBaseUrl ? validatedBase : '', secure));
            const accountScope = await h3AccountScope(effectiveBase, effectiveCard);
            return reply({
                ok: true,
                cardConfigured: true,
                cardSource: (nextCard || cookieCard) ? 'local' : 'server',
                baseUrl: effectiveBase,
                ...(rhKey ? { provider: "h3", runninghubConfigured: true, h3BaseUrl: effectiveBase, h3Local: Boolean(nextCard || cookieCard) } : {}),
                defaultBaseUrl,
                serverCardConfigured: Boolean(envCard),
                accountScope,
                presets: verified.presets,
                source: verified.source
            }, 200, cookies);
        }
        if (method === 'GET' && path === '/__h3/api/library') {
            if (!bucket) return reply({ r2Enabled: false, items: [], nextCursor: null, hasMore: false, totalCount: 0, totalVideoBytes: 0, totalsTruncated: false, characters: [] });
            const rawLimit = Number(url.searchParams.get('limit') || 20);
            const character = url.searchParams.get('character') || '';
            const page = await listH3Library(bucket, {
                limit: Number.isSafeInteger(rawLimit) && rawLimit > 0 ? rawLimit : 20,
                cursor: url.searchParams.get('cursor') || '',
                character,
                q: url.searchParams.get('q') || '',
                redact
            });
            return reply({ r2Enabled: true, ...page });
        }

        const base = usingRH ? rh.base : cookieBase || defaultBaseUrl;
        const hasCustomBase = base !== defaultBaseUrl;
        const runtimeCard = usingRH ? rhKey : hasCustomBase ? cookieCard : (cookieCard || envCard);
        const currentScope = await h3AccountScope(base, runtimeCard);
        redact = h3Redactor(env, runtimeCard);
        if (method === 'GET' && path === '/__h3/api/presets') {
            const fresh = url.searchParams.get('fresh') === '1';
            return reply(await fetchH3Presets(base, requireH3Card(runtimeCard), env, fresh));
        }
        if (method === 'POST' && path === '/__h3/api/uploads') {
            return reply(await uploadH3Reference(request, base, requireH3Card(runtimeCard), origin));
        }
        if (method === 'GET' && path === '/__h3/api/jobs') {
            const clientRequestId = (url.searchParams.get('clientRequestId') || '').trim();
            if (!clientRequestId || !/^[\x21-\x7E]{1,255}$/.test(clientRequestId)) {
                return errorReply(400, 'invalid_client_request_id', '查询任务防重复标识无效');
            }
            const found = base === rh.base
                ? await rh.lookup(requireH3Card(runtimeCard), clientRequestId, bucket)
                : await findH3JobByRequestId(base, requireH3Card(runtimeCard), clientRequestId);
            if (!found.job) return reply({ supported: found.supported, found: false, job: null });
            if (bucket && await isH3Deleted(bucket, found.job.id)) {
                return reply({ supported: true, found: false, deleted: true, job: null });
            }
            const meta = bucket ? await readH3Meta(bucket, found.job.id) : null;
            if (bucket && !meta && found.job.status === 'done' && found.job.has_video && !state(env).h3Persisting.has(found.job.id)) {
                background(ctx, persistH3Job(env, base, runtimeCard, found.job, '', null, currentScope));
            }
            return reply({ supported: true, found: true, ...h3JobDetails(found.job, meta, { accountScope: currentScope }) });
        }
        if (method === 'POST' && path === '/__h3/api/jobs') {
            const body = await readH3Json(request);
            const key = body.idempotencyKey;
            if (key !== undefined && (typeof key !== 'string' || key && !/^[\x21-\x7E]{1,255}$/.test(key))) {
                return errorReply(400, 'invalid_idempotency_key', '任务防重复标识无效');
            }
            const characterName = cleanH3Character(body.characterName || '');
            const payload = buildH3JobPayload(body);
            const created = base === rh.base
                ? await rh.create(requireH3Card(runtimeCard), payload, key || crypto.randomUUID(), bucket)
                : await createH3Job(base, requireH3Card(runtimeCard), payload, key || crypto.randomUUID());
            // RunningHub reference URLs are temporary and signed. Keep them out of the shared archive.
            const storedInput = base === rh.base
                ? { preset: payload.preset, seconds: payload.seconds ?? 15 }
                : sanitizeH3JobInput(body, payload);
            const normalizedBase = normalizeH3BaseUrl(base);
            if (bucket && (characterName || storedInput || currentScope)) {
                await bucket.put(h3Keys(created.job.id).ctx, JSON.stringify({
                    characterName,
                    ...(base === rh.base ? { prompt: payload.prompt.slice(0, 16000) } : {}),
                    ...(storedInput ? { input: storedInput } : {}),
                    ...(currentScope ? { accountScope: currentScope, baseUrl: normalizedBase } : {})
                }), {
                    httpMetadata: { contentType: 'application/json; charset=utf-8' }
                }).then(() => { state(env).storage = null; }).catch(() => {});
            }
            return reply({
                ...created,
                characterName,
                ...(storedInput ? { input: storedInput } : {}),
                ...(currentScope ? { accountScope: currentScope, baseUrl: normalizedBase } : {})
            });
        }

        if (method === 'POST' && path === '/__h3/api/jobs/batch-delete') {
            const body = await readH3Json(request);
            if (!Array.isArray(body.ids) || !body.ids.length || !body.ids.every(id => normalizeJobId(id))) {
                return errorReply(400, 'invalid_ids', '请选择有效的任务');
            }
            if (body.ids.length > 12) return errorReply(400, 'invalid_ids', '每次最多删除 12 条任务');
            const scopeMap = body.accountScopes && typeof body.accountScopes === 'object' && !Array.isArray(body.accountScopes) ? body.accountScopes : {};
            const ids = [...new Set(body.ids.map(id => normalizeJobId(id)))];
            const results = await pool(ids, 4, async id => {
                try {
                    const outcome = await deleteH3JobEverywhere(env, base, runtimeCard, id, {
                        currentScope,
                        expectedScope: cleanH3AccountScope(scopeMap[id])
                    });
                    return { id, warning: outcome.warning || '' };
                } catch (error) {
                    const extra = error instanceof H3ApiError && error.extra && typeof error.extra === 'object' ? error.extra : {};
                    return {
                        id,
                        error: error instanceof H3ApiError ? error.message : '删除失败，请稍后重试',
                        ...(typeof extra.r2Deleted === 'boolean' ? { r2Deleted: extra.r2Deleted } : {}),
                        ...(typeof extra.upstreamDeleted === 'boolean' ? { upstreamDeleted: extra.upstreamDeleted } : {}),
                        ...(extra.partial === true ? { partial: true } : {})
                    };
                }
            });
            state(env).storage = null;
            const warnings = results.filter(item => !item.error && item.warning).map(({ id, warning }) => ({ id, warning }));
            return reply({
                ok: true,
                deleted: results.filter(item => !item.error).map(item => item.id),
                failed: results.filter(item => item.error),
                ...(warnings.length ? { warnings } : {})
            });
        }

        const jobPath = /^\/__h3\/api\/jobs\/([A-Za-z0-9_-]{1,64})(?:\/(cancel|persist))?$/.exec(path);
        if (jobPath) {
            const id = jobPath[1];
            const action = jobPath[2];
            const queryScope = cleanH3AccountScope(url.searchParams.get('accountScope') || request.headers.get('x-h3-account-scope') || '');
            if (method === 'GET' && !action) {
                return reply(await h3ReadJob(env, ctx, base, runtimeCard, id, { currentScope, expectedScope: queryScope }));
            }
            if (method === 'POST' && action === 'cancel') {
                if (bucket && await isH3Deleted(bucket, id)) throw h3Deleted();
                const body = await readH3Json(request).catch(() => ({}));
                const storedCtx = bucket ? await readH3Context(bucket, id) : null;
                assertH3JobAccount(storedCtx?.accountScope, body?.accountScope || queryScope, currentScope);
                return reply({ job: await cancelH3Job(base, requireH3Card(runtimeCard), id), ...(currentScope ? { accountScope: currentScope } : {}) });
            }
            if (method === 'POST' && action === 'persist') {
                if (!bucket) return errorReply(400, 'r2_disabled', '未绑定 R2 存储桶');
                if (await isH3Deleted(bucket, id)) throw h3Deleted();
                const saved = await readH3Meta(bucket, id);
                if (saved) return reply(h3JobDetails(normalizeJob({ id, status: 'done' }), saved));
                const body = await readH3Json(request).catch(() => ({}));
                const storedCtx = await readH3Context(bucket, id);
                assertH3JobAccount(storedCtx?.accountScope, body?.accountScope || queryScope, currentScope);
                const job = await getH3Job(base, requireH3Card(runtimeCard), id);
                if (job.status !== 'done' || !job.has_video) return errorReply(400, 'job_not_ready', '任务尚未生成可保存的成片');
                return reply(h3JobDetails(job, await persistH3Job(env, base, runtimeCard, job, cleanH3Character(body?.characterName || ''), body?.input || null, currentScope)));
            }
            if (method === 'DELETE' && !action) {
                const outcome = await deleteH3JobEverywhere(env, base, runtimeCard, id, { currentScope, expectedScope: queryScope });
                return reply(outcome.warning
                    ? { deleted: true, r2Deleted: outcome.r2Deleted, upstreamDeleted: outcome.upstreamDeleted, warning: outcome.warning }
                    : { deleted: true });
            }
        }

        const mediaPath = /^\/__h3\/media\/([A-Za-z0-9_-]{1,64})$/.exec(path);
        if (mediaPath && (method === 'GET' || method === 'HEAD')) {
            const kind = url.searchParams.get('kind') ?? 'video';
            if (kind !== 'video' && kind !== 'poster') return errorReply(400, 'invalid_media_kind', '媒体类型无效');
            const queryScope = cleanH3AccountScope(url.searchParams.get('accountScope') || request.headers.get('x-h3-account-scope') || '');
            return await h3ReadMedia(request, bucket, base, runtimeCard, mediaPath[1], kind, url.searchParams.get('download') === '1', redact, { currentScope, expectedScope: queryScope });
        }
        return errorReply(404, 'not_found', '接口不存在');
    } catch (error) {
        if ((error instanceof H3ApiError || error instanceof RPFilmStudio.H3ApiError) && error.status >= 400 && error.status <= 599) {
            return errorReply(error.status, error.code, error.message, error.extra);
        }
        return errorReply(502, 'request_failed', '请求失败，请稍后重试');
    }
}

export default {
    async fetch(request, env, ctx) {
        const url = new URL(request.url);
        try {
            if (url.pathname === '/__h3' || url.pathname.startsWith('/__h3/')) return await h3(request, env, ctx, url);
            if (url.pathname === '/__rphub/adapter.json') { const a = await adapter(env, ctx); return json(a ? { ok: true, origin: a.origin, sha256: a.sha256, bytes: a.bytes } : { ok: false }, a ? 200 : 503); }
            if (url.pathname.startsWith('/api/rp-sync')) return await sync(request, env, ctx, url);
            if (url.pathname === '/api/rp-storage') return await storage(request, env, url);
            if (url.pathname === customImagePath) return await customImages(request, env, url);
            if (url.pathname === '/api/rp-image-models') return await models(request, env, ctx);
            if (url.pathname === '/api/rp-image' || url.pathname.startsWith('/image/api/')) return await images(request, env, ctx, url);
            if (url.pathname === '/sync-restore') return new Response('<!doctype html><html lang="zh-CN" data-rp-sync-restore><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>恢复数据</title><script src="/core.js"></script><script src="/client.js"></script><script defer src="/sync.js"></script></head><body></body></html>', { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
            if (url.pathname === '/image' || url.pathname === '/image/') return await asset(env, '/gallery.html');
            if (['/core.js', '/client.js', '/sync.js', '/images.js', '/gallery.js', '/h3-video.js', '/gallery.html', '/config.json', '/adapter/rp-hub-v2.js'].includes(url.pathname)) return await asset(env, url.pathname);
            if (url.pathname.startsWith('/cdn/')) return await cdn(request, env, ctx, url);
            return await proxy(request, env, ctx, url);
        } catch (e) {
            const status = e.status || (/checksum|SHA-?256|length.*(?:match|expected)/i.test(e.message) ? 409 : 500);
            return json({ ok: false, error: e.message || '服务暂不可用。', ...(status === 401 ? { authRequired: true } : {}), ...(e.missing ? { missing: e.missing } : {}), ...(e.currentVersion !== undefined ? { currentVersion: e.currentVersion } : {}) }, status);
        }
    }
};

// BEGIN RP FILM STUDIO
// Generated via scripts/import-studio.mjs from houssetkrier-collab/rph-h3-worker@f21551d3b19bd1ae85d56ea0e7d4de75b756b6e6
var RPFilmStudio = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // <stdin>
  var stdin_exports = {};
  __export(stdin_exports, {
    H3ApiError: () => H3ApiError,
    models: () => models2,
    provider: () => provider,
    rh: () => runninghub_exports,
    standalone: () => standalone,
    studio: () => studio,
    studioReady: () => studioReady
  });

  // src/auth.ts
  var textEncoder = new TextEncoder();
  async function sha256Bytes(value) {
    const digest3 = await crypto.subtle.digest("SHA-256", textEncoder.encode(value));
    return new Uint8Array(digest3);
  }
  async function constantTimeEqual(a, b) {
    const [hashA, hashB] = await Promise.all([sha256Bytes(a), sha256Bytes(b)]);
    return crypto.subtle.timingSafeEqual(hashA, hashB);
  }
  function readCookieValue(cookieHeader, name) {
    if (!cookieHeader) return null;
    const segments = cookieHeader.split(";");
    for (const segment of segments) {
      const eqIndex = segment.indexOf("=");
      if (eqIndex <= 0) continue;
      const key = segment.slice(0, eqIndex).trim();
      if (key === name) {
        return segment.slice(eqIndex + 1).trim();
      }
    }
    return null;
  }

  // src/body.ts
  async function* readChunks(stream) {
    const reader = stream.getReader();
    try {
      while (true) {
        const result = await reader.read();
        if (result.done) return;
        yield result.value;
      }
    } finally {
      await reader.cancel().catch(() => void 0);
      reader.releaseLock();
    }
  }
  async function collectBlob(chunks, limit, tooLarge, type) {
    const parts = [];
    let length = 0;
    for await (const chunk of chunks) {
      length += chunk.byteLength;
      if (length > limit) throw tooLarge();
      parts.push(chunk);
    }
    return new Blob(parts, { type });
  }

  // src/h3-client.ts
  function isH3JobId(value) {
    return typeof value === "number" ? Number.isSafeInteger(value) && value > 0 : typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value);
  }
  function isMediaType(kind, raw) {
    const type = raw?.split(";")[0].trim().toLowerCase() ?? "";
    return !type || type === "application/octet-stream" || (kind === "poster" ? /^image\/(?:avif|gif|jpeg|png|webp)$/.test(type) : /^video\/(?:mp4|webm|quicktime|ogg)$/.test(type));
  }
  function mediaContentType(kind, raw) {
    const type = raw?.split(";")[0].trim().toLowerCase() ?? "";
    if (kind === "poster") return /^image\/(?:avif|gif|jpeg|png|webp)$/.test(type) ? type : "image/webp";
    return /^video\/(?:mp4|webm|quicktime|ogg)$/.test(type) ? type : "video/mp4";
  }
  var H3_UPLOAD_MAX_BYTES = {
    image: 20 * 1024 * 1024,
    video: 64 * 1024 * 1024,
    audio: 40 * 1024 * 1024
  };
  var H3_DEFAULT_PRESETS = [
    {
      name: "standard_portrait",
      label: "15 秒竖屏（768×1344）",
      family: "recipe",
      inputKind: "text",
      maxImages: 7,
      maxRefVideos: 3,
      maxRefAudios: 3,
      defaultSeconds: 15,
      durations: [15],
      width: 768,
      height: 1344,
      available: true,
      description: "满血 768P 竖屏 15 秒，适合手机全屏观看，支持最多 7 张参考图。"
    },
    {
      name: "standard",
      label: "15 秒横屏（1344×768）",
      family: "recipe",
      inputKind: "text",
      maxImages: 7,
      maxRefVideos: 3,
      maxRefAudios: 3,
      defaultSeconds: 15,
      durations: [15],
      width: 1344,
      height: 768,
      available: true,
      description: "满血 768P 横屏 15 秒电影感画幅，支持最多 7 张参考图。"
    },
    {
      name: "plus_30_portrait",
      label: "30 秒竖屏（672×1184）",
      family: "recipe",
      inputKind: "text",
      maxImages: 9,
      maxRefVideos: 3,
      maxRefAudios: 3,
      defaultSeconds: 30,
      durations: [30],
      width: 672,
      height: 1184,
      available: true,
      description: "30 秒竖屏多镜头完整短片，支持最多 9 张参考图。"
    },
    {
      name: "plus_30",
      label: "30 秒横屏（1184×672）",
      family: "recipe",
      inputKind: "text",
      maxImages: 9,
      maxRefVideos: 3,
      maxRefAudios: 3,
      defaultSeconds: 30,
      durations: [30],
      width: 1184,
      height: 672,
      available: true,
      description: "30 秒横屏多镜头完整短片，支持最多 9 张参考图。"
    }
  ];
  var PREFERRED_PRESET_META = {
    standard_portrait: {
      order: 0,
      label: "15 秒竖屏（768×1344）",
      description: "满血 768P 竖屏 15 秒，适合手机全屏观看。"
    },
    easy_15_portrait: {
      order: 0,
      label: "15 秒竖屏（768×1344）",
      description: "满血 768P 竖屏 15 秒，适合手机全屏观看。"
    },
    standard: {
      order: 1,
      label: "15 秒横屏（1344×768）",
      description: "满血 768P 横屏 15 秒电影画幅。"
    },
    easy_15: {
      order: 1,
      label: "15 秒横屏（1344×768）",
      description: "满血 768P 横屏 15 秒电影画幅。"
    },
    plus_30_portrait: {
      order: 2,
      label: "30 秒竖屏（672×1184）",
      description: "30 秒竖屏多镜头短片。"
    },
    dmad_30_portrait: {
      order: 2,
      label: "30 秒竖屏（672×1184）",
      description: "30 秒竖屏多镜头短片。"
    },
    plus_30: {
      order: 3,
      label: "30 秒横屏（1184×672）",
      description: "30 秒横屏多镜头短片。"
    },
    dmad_30: {
      order: 3,
      label: "30 秒横屏（1184×672）",
      description: "30 秒横屏多镜头短片。"
    }
  };
  var H3ApiError = class extends Error {
    status;
    code;
    constructor(status, code, message) {
      super(message);
      this.name = "H3ApiError";
      this.status = status;
      this.code = code;
    }
  };
  function normalizeH3BaseUrl(raw) {
    const text = (raw ?? "").trim();
    if (!text) throw new H3ApiError(503, "invalid_h3_config", "请先配置 H3 接口地址");
    let url;
    try {
      url = new URL(text);
    } catch {
      throw new H3ApiError(503, "invalid_h3_config", "H3 服务地址配置无效");
    }
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
      throw new H3ApiError(503, "invalid_h3_config", "H3 服务地址配置无效");
    }
    return url.origin + url.pathname.replace(/\/+$/, "").replace(/\/(?:api\/v1|v1)$/i, "");
  }
  function apiUrl(baseUrl, path) {
    return `${normalizeH3BaseUrl(baseUrl)}/api/v1${path.startsWith("/") ? path : `/${path}`}`;
  }
  function authHeaders(cardCode, extra) {
    return {
      Authorization: `Bearer ${cardCode}`,
      ...extra
    };
  }
  async function upstreamError(response) {
    await response.body?.cancel().catch(() => void 0);
    if (response.status === 401 || response.status === 403) {
      return new H3ApiError(502, "h3_auth_failed", "H3 服务鉴权失败，请联系管理员");
    }
    const status = response.status >= 400 ? response.status : 502;
    return new H3ApiError(status, "h3_upstream_error", "H3 接口请求失败（HTTP " + response.status + "）");
  }
  async function readJsonOrThrow(response) {
    if (!response.ok) throw await upstreamError(response);
    if (!response.body) throw new H3ApiError(502, "h3_invalid_response", "H3 返回了空响应");
    const data = await collectBlob(readChunks(response.body), 1024 * 1024, () => new H3ApiError(502, "h3_invalid_response", "H3 响应超出大小限制"));
    return JSON.parse(await data.text());
  }
  function normalizeFamily(value) {
    if (value === "direct" || value === "recipe" || value === "upscale" || value === "motion" || value === "template") {
      return value;
    }
    return null;
  }
  function normalizeH3Presets(rawList) {
    const items = [];
    for (const raw of rawList) {
      if (!raw || typeof raw !== "object") continue;
      const name = typeof raw.name === "string" ? raw.name.trim() : "";
      const family = normalizeFamily(raw.family);
      if (!name || !family) continue;
      const preferred = Object.hasOwn(PREFERRED_PRESET_META, name) ? PREFERRED_PRESET_META[name] : void 0;
      const fallback = H3_DEFAULT_PRESETS.find((item) => item.name === name);
      const durations = Array.isArray(raw.durations) ? raw.durations.filter((d) => typeof d === "number" && Number.isFinite(d)) : fallback?.durations ?? [];
      items.push({
        name,
        label: preferred?.label || (typeof raw.label === "string" && raw.label.trim() ? raw.label.trim() : name),
        family,
        inputKind: raw.input_kind === "video" || family === "upscale" ? "video" : "text",
        maxImages: typeof raw.max_images === "number" ? raw.max_images : fallback?.maxImages ?? 0,
        maxRefVideos: typeof raw.max_ref_videos === "number" ? raw.max_ref_videos : fallback?.maxRefVideos ?? 0,
        maxRefAudios: typeof raw.max_ref_audios === "number" ? raw.max_ref_audios : fallback?.maxRefAudios ?? 0,
        defaultSeconds: typeof raw.default_seconds === "number" ? raw.default_seconds : fallback?.defaultSeconds ?? durations[0] ?? 15,
        durations,
        width: typeof raw.width === "number" ? raw.width : typeof raw.canvas_width === "number" ? raw.canvas_width : fallback?.width,
        height: typeof raw.height === "number" ? raw.height : typeof raw.canvas_height === "number" ? raw.canvas_height : fallback?.height,
        available: typeof raw.available === "boolean" ? raw.available : true,
        description: preferred?.description ?? fallback?.description ?? `${name}（${family}）`
      });
    }
    const seenSlots = /* @__PURE__ */ new Set();
    const preferredList = [];
    const otherList = [];
    const extraList = [];
    for (const item of items) {
      if (item.family === "motion" || item.family === "upscale") {
        if (item.available) extraList.push(item);
        continue;
      }
      const meta = Object.hasOwn(PREFERRED_PRESET_META, item.name) ? PREFERRED_PRESET_META[item.name] : void 0;
      if (meta) {
        const current = preferredList.find((entry) => entry.order === meta.order);
        if (current && item.available && (!current.item.available || item.name === H3_DEFAULT_PRESETS[meta.order].name)) {
          current.item = item;
        } else if (!seenSlots.has(meta.order)) {
          seenSlots.add(meta.order);
          preferredList.push({ order: meta.order, item });
        }
      } else if (item.available) {
        otherList.push(item);
      }
    }
    preferredList.sort((a, b) => a.order - b.order);
    return [
      ...preferredList.map((entry) => entry.item),
      ...otherList.filter((item) => item.inputKind !== "video"),
      ...otherList.filter((item) => item.inputKind === "video"),
      ...extraList
    ];
  }
  var PRESET_CACHE_MS = 6e4;
  var presetCache = /* @__PURE__ */ new Map();
  async function presetCacheKey(baseUrl, cardCode) {
    const digest3 = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(cardCode));
    const hex = Array.from(new Uint8Array(digest3), (b) => b.toString(16).padStart(2, "0")).join("");
    return `${baseUrl}:${hex}`;
  }
  async function fetchH3Presets(baseUrl, cardCode, bypassCache = false, strict = false) {
    const normalizedBase = normalizeH3BaseUrl(baseUrl);
    const key = await presetCacheKey(normalizedBase, cardCode);
    if (!bypassCache && !strict) {
      const hit = presetCache.get(key);
      if (hit && hit.until > Date.now()) return hit.value;
    }
    const response = await fetch(apiUrl(normalizedBase, "/presets"), {
      headers: authHeaders(cardCode),
      redirect: "manual",
      signal: AbortSignal.timeout(2e4)
    });
    const data = await readJsonOrThrow(response);
    if (strict && (!data || typeof data !== "object" || !Array.isArray(data.presets))) {
      throw new H3ApiError(400, "invalid_base_url", "该地址未返回有效的 H3 预设列表，请核对接口地址");
    }
    const rawList = Array.isArray(data?.presets) ? data.presets : [];
    const presets2 = normalizeH3Presets(rawList);
    if (strict && !presets2.some((item) => item.available && item.inputKind === "text")) {
      throw new H3ApiError(400, "no_available_presets", "接口未返回可用的视频生成预设，请检查 H3 地址、卡密权限或服务状态。");
    }
    const result = rawList.length === 0 ? { presets: H3_DEFAULT_PRESETS, source: "fallback" } : { presets: presets2, source: "live" };
    for (const [k, entry] of presetCache) {
      if (entry.until <= Date.now()) presetCache.delete(k);
    }
    if (presetCache.size >= 8) {
      const oldest = presetCache.keys().next().value;
      if (oldest) presetCache.delete(oldest);
    }
    presetCache.set(key, { until: Date.now() + PRESET_CACHE_MS, value: result });
    return result;
  }
  async function uploadH3Asset(baseUrl, cardCode, input) {
    const maxBytes = H3_UPLOAD_MAX_BYTES[input.kind];
    if (input.file.size === 0) {
      throw new H3ApiError(400, "empty_upload", "上传文件为空");
    }
    if (input.file.size > maxBytes) {
      throw new H3ApiError(413, "file_too_large", `文件体积超出限制（最大 ${Math.round(maxBytes / 1024 / 1024)}MB）`);
    }
    const mime = input.file.type || "application/octet-stream";
    try {
      const presignRes = await fetch(apiUrl(baseUrl, "/uploads/presign"), {
        method: "POST",
        headers: authHeaders(cardCode, { "Content-Type": "application/json" }),
        redirect: "manual",
        body: JSON.stringify({
          name: input.filename,
          size: input.file.size,
          mime,
          kind: input.kind
        }),
        signal: AbortSignal.timeout(2e4)
      });
      if (presignRes.ok) {
        const presign = await readJsonOrThrow(presignRes);
        const putUrls = (Array.isArray(presign.urls) && presign.urls.length > 0 ? presign.urls : [presign.url]).slice(0, 5).filter(
          (u) => typeof u === "string" && u.length > 0
        );
        if (presign.key && putUrls.length > 0) {
          let putOk = false;
          const putContentType = presign.contentType || mime;
          for (const targetUrl of putUrls) {
            try {
              const target = assertSafeExternalImageUrl(targetUrl);
              const putRes = await fetch(target, {
                method: "PUT",
                redirect: "manual",
                headers: { "Content-Type": putContentType },
                body: input.file,
                signal: AbortSignal.timeout(9e4)
              });
              await putRes.body?.cancel();
              if (putRes.ok) {
                putOk = true;
                break;
              }
            } catch {
            }
          }
          if (putOk) {
            const commitRes = await fetch(apiUrl(baseUrl, "/uploads/commit"), {
              method: "POST",
              headers: authHeaders(cardCode, { "Content-Type": "application/json" }),
              redirect: "manual",
              body: JSON.stringify({
                key: presign.key,
                name: input.filename,
                kind: input.kind
              }),
              signal: AbortSignal.timeout(2e4)
            });
            const committed = await readJsonOrThrow(commitRes);
            return uploadResult(committed.item, input.filename, () => input.file.size);
          }
        }
      } else {
        if ([400, 401, 403, 413, 415, 422, 429].includes(presignRes.status)) {
          throw await upstreamError(presignRes);
        }
        await presignRes.body?.cancel();
      }
    } catch (error) {
      if (error instanceof H3ApiError && (error.code === "h3_auth_failed" || error.status < 500)) {
        throw error;
      }
    }
    const formData = new FormData();
    const blob = input.file;
    if (input.kind === "image") {
      formData.append("files", blob, input.filename);
    } else {
      formData.append("file", blob, input.filename);
    }
    return uploadH3Multipart(baseUrl, cardCode, input.kind, input.filename, () => blob.size, formData);
  }
  async function uploadH3Multipart(baseUrl, cardCode, kind, filename, size, body, boundary) {
    const endpointPath = kind === "image" ? "/uploads" : "/uploads/" + kind;
    const response = await fetch(apiUrl(baseUrl, endpointPath), {
      method: "POST",
      headers: authHeaders(cardCode, boundary ? { "Content-Type": "multipart/form-data; boundary=" + boundary } : void 0),
      redirect: "manual",
      body,
      signal: AbortSignal.timeout(9e4)
    });
    const data = await readJsonOrThrow(response);
    return uploadResult(kind === "image" ? data.items?.[0] : data.item, filename, size);
  }
  function uploadResult(item, filename, size) {
    if (typeof item?.ref !== "string" || !item.ref) {
      throw new H3ApiError(502, "upload_invalid", "上传成功但未返回素材 ref");
    }
    return {
      ref: item.ref,
      name: typeof item.name === "string" && item.name ? item.name : filename,
      size: typeof item.size === "number" && item.size >= 0 ? item.size : size(),
      seconds: typeof item.seconds === "number" && item.seconds >= 0 ? item.seconds : null
    };
  }
  function assertSafeExternalImageUrl(rawUrl) {
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new H3ApiError(400, "invalid_url", "图片链接格式无效");
    }
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port) {
      throw new H3ApiError(400, "unsafe_url", "仅支持抓取 HTTPS 图片链接");
    }
    const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
    if (!host.includes(".") || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".lan") || host.endsWith(".home.arpa") || host.endsWith(".onion") || !host.split(".").every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) || /^(\d{1,3}\.){3}\d{1,3}$/.test(host) || host.includes(":")) {
      throw new H3ApiError(400, "unsafe_host", "不允许抓取本地或 IP 直连地址");
    }
    return parsed;
  }
  async function createH3Job(baseUrl, cardCode, payload, idempotencyKey) {
    const response = await fetch(apiUrl(baseUrl, "/jobs"), {
      method: "POST",
      headers: authHeaders(cardCode, {
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey
      }),
      redirect: "manual",
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(3e4)
    });
    const data = await readJsonOrThrow(response);
    return { job: normalizeJob(data.job), replayed: data.replayed === true };
  }
  function normalizeJob(job, expectedId) {
    if (!job || !isH3JobId(job.id) || expectedId !== void 0 && String(job.id) !== String(expectedId) || !["pending", "running", "done", "failed", "cancelled"].includes(job.status)) {
      throw new H3ApiError(502, "h3_invalid_job", "H3 返回的任务数据无效");
    }
    const string = (value) => typeof value === "string" ? value : "";
    const number = (value) => typeof value === "number" && Number.isFinite(value) ? value : null;
    return {
      id: job.id,
      status: job.status,
      preset: string(job.preset),
      workflow_id: string(job.workflow_id),
      prompt: string(job.prompt),
      width: number(job.width),
      height: number(job.height),
      seconds: number(job.seconds),
      sampler_steps: number(job.sampler_steps),
      interpolate: typeof job.interpolate === "boolean" ? job.interpolate : null,
      progress: string(job.progress),
      error: string(job.error),
      has_video: job.has_video === true,
      has_poster: job.has_poster === true,
      created_at: string(job.created_at),
      started_at: string(job.started_at),
      finished_at: string(job.finished_at),
      client_request_id: string(job.client_request_id)
    };
  }
  async function getH3Job(baseUrl, cardCode, h3JobId) {
    const response = await fetch(apiUrl(baseUrl, `/jobs/${h3JobId}`), {
      headers: authHeaders(cardCode),
      redirect: "manual",
      signal: AbortSignal.timeout(2e4)
    });
    const data = await readJsonOrThrow(response);
    return normalizeJob(data.job, h3JobId);
  }
  async function cancelH3Job(baseUrl, cardCode, h3JobId) {
    const response = await fetch(apiUrl(baseUrl, `/jobs/${h3JobId}/cancel`), {
      method: "POST",
      headers: authHeaders(cardCode),
      redirect: "manual",
      signal: AbortSignal.timeout(2e4)
    });
    const data = await readJsonOrThrow(response);
    return normalizeJob(data.job, h3JobId);
  }
  async function fetchH3Media(baseUrl, cardCode, h3JobId, kind, download = false, rangeHeader, method = "GET", ifRange) {
    const suffix = kind === "video" ? `/jobs/${h3JobId}/video${download ? "?download=1" : ""}` : `/jobs/${h3JobId}/poster`;
    const rangeHeaders = {};
    if (rangeHeader) rangeHeaders.Range = rangeHeader;
    if (rangeHeader && ifRange) rangeHeaders["If-Range"] = ifRange;
    const h3Url = apiUrl(baseUrl, suffix);
    const requestH3 = (verb) => fetch(h3Url, {
      method: verb,
      headers: authHeaders(cardCode, rangeHeaders),
      redirect: "manual",
      signal: AbortSignal.timeout(3e4)
    });
    let response = await requestH3(method);
    if (method === "HEAD" && [404, 405, 501].includes(response.status)) {
      await response.body?.cancel();
      response = await requestH3("GET");
    }
    let currentUrl = h3Url;
    const signal = AbortSignal.timeout(12e4);
    for (let hop = 0; [301, 302, 303, 307, 308].includes(response.status); hop++) {
      const location = response.headers.get("Location");
      await response.body?.cancel();
      if (!location || hop === 4) throw new H3ApiError(502, "invalid_redirect", "H3 返回的成片地址无效");
      try {
        currentUrl = assertSafeExternalImageUrl(new URL(location, currentUrl).href).href;
      } catch {
        throw new H3ApiError(502, "invalid_redirect", "H3 返回的成片地址无效");
      }
      const options = { headers: rangeHeaders, redirect: "manual", signal };
      response = await fetch(currentUrl, { ...options, method });
      if (method === "HEAD" && [403, 404, 405, 501].includes(response.status)) {
        await response.body?.cancel();
        response = await fetch(currentUrl, { ...options, method: "GET" });
      }
    }
    if (!response.ok && response.status !== 416) {
      throw await upstreamError(response);
    }
    return response;
  }

  // rp:runninghub
  var runninghub_exports = {};
  __export(runninghub_exports, {
    base: () => base,
    create: () => create,
    getJob: () => getJob,
    isOfficial: () => isOfficial,
    keyCookie: () => keyCookie,
    lookup: () => lookup,
    media: () => media,
    modeCookie: () => modeCookie,
    presets: () => presets,
    readKey: () => readKey,
    unsupportedCancel: () => unsupportedCancel,
    upload: () => upload
  });
  var origin = "https://www.runninghub.cn";
  var base = origin + "/openapi/v2";
  var keyCookie = "__h3_rh_key";
  var modeCookie = "__h3_provider";
  var isOfficial = (host) => /(?:^|\.)runninghub\.(?:cn|ai)\.?$/i.test(host);
  var models = [
    { id: "minimax_h3", label: "MiniMax H3", path: "minimax/hailuo-h3", resolution: "2K", end: 15 },
    { id: "seedance_25", label: "Seedance 2.5", path: "bytedance/seedance-2.5-token", resolution: "720p", end: 30 }
  ];
  var catalog = models.flatMap((model) => [false, true].map((vertical) => {
    const preset = {
      name: "rh_" + model.id + (vertical ? "_portrait" : "_landscape"),
      label: model.label + " · " + model.resolution + (vertical ? " 竖屏 9:16" : " 横屏 16:9"),
      family: "direct",
      inputKind: "text",
      available: true,
      maxImages: 9,
      maxRefVideos: 3,
      maxRefAudios: 3,
      defaultSeconds: 15,
      durations: model.end === 30 ? [5, 10, 15, 20, 25, 30] : [5, 10, 15],
      description: "RunningHub 按实际用量计费。支持文字和多模态参考，上传链接约 1 天有效。"
    };
    return { model, preset, ratio: vertical ? "9:16" : "16:9" };
  }));
  function invalid(message) {
    throw new H3ApiError(400, "invalid_job", message);
  }
  function invalidKey() {
    throw new H3ApiError(400, "invalid_card", "RunningHub API Key 无效或无访问权限，请检查密钥和账户。");
  }
  function badResponse() {
    throw new H3ApiError(502, "rh_response", "RunningHub 响应异常。若已提交，请先在官网核对任务，避免重复扣费。");
  }
  function shortCode(value) {
    const code = String(value ?? "");
    return /^[A-Za-z0-9_-]{1,24}$/.test(code) ? "（" + code + "）" : "";
  }
  async function send(key, path, json2, upload2, boundary) {
    if (!/^[\x21-\x7e]{1,512}$/.test(key)) invalidKey();
    const headers = { Authorization: "Bearer " + key };
    if (!upload2) headers["Content-Type"] = "application/json";
    else if (boundary) headers["Content-Type"] = "multipart/form-data; boundary=" + boundary;
    const response = await fetch(origin + path, {
      method: "POST",
      headers,
      redirect: "manual",
      body: upload2 || JSON.stringify(json2),
      signal: AbortSignal.timeout(upload2 ? 9e4 : 3e4)
    });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      if ([401, 403].includes(response.status)) invalidKey();
      if (response.status === 429) throw new H3ApiError(429, "rh_busy", "RunningHub 并发或频率已达上限，请稍后再试。");
      throw new H3ApiError(502, "rh_http", "RunningHub 请求失败（HTTP " + response.status + "），请核对官网记录。");
    }
    const blob = await collectBlob(
      readChunks(response.body),
      1024 * 1024,
      () => new H3ApiError(502, "rh_response", "RunningHub 响应过大")
    );
    let result;
    try {
      result = JSON.parse(await blob.text());
    } catch {
      return badResponse();
    }
    if (!result || typeof result !== "object" || Array.isArray(result)) badResponse();
    const code = result.errorCode || result.code;
    if (code && String(code) !== "0" && !result.taskId) {
      const reason = [code, result.errorMessage, result.msg].join(" ");
      if (/api.?key|unauthoriz|鉴权|密钥/i.test(reason)) invalidKey();
      const message = /balance|insufficient|余额|积分|coins/i.test(reason) ? "RunningHub 余额或积分不足" : "RunningHub 拒绝了请求，请检查账户权限、模型和素材";
      throw new H3ApiError(400, "provider_rejected", message + shortCode(code));
    }
    return result;
  }
  function readKey(body, saved) {
    if (body.baseUrl || body.cardCode) invalid("RunningHub 使用固定官方地址，请仅填写 API Key。");
    const key = body.apiKey === void 0 ? saved : typeof body.apiKey === "string" ? body.apiKey.trim() : "";
    if (!key) invalidKey();
    return key;
  }
  async function presets(key, verify) {
    if (verify) {
      const info = await send(key, "/uc/openapi/accountStatus", { apikey: key });
      if (String(info.code) !== "0" || !info.data || typeof info.data !== "object" || Array.isArray(info.data)) badResponse();
    }
    return { presets: catalog.map((x) => x.preset), source: "runninghub" };
  }
  async function upload(key, name, size, file2, boundary) {
    let body;
    if (file2 instanceof Blob) {
      const form = new FormData();
      form.append("file", file2, name);
      body = form;
    } else body = file2;
    const data = await send(key, "/openapi/v2/media/upload/binary", void 0, body, boundary);
    const ref = data.data?.download_url;
    if (!ref || typeof ref !== "string" || String(data.code) !== "0") badResponse();
    assertSafeExternalImageUrl(ref);
    return { ref, name, size: size(), seconds: null };
  }
  function submission(p) {
    const entry = catalog.find((x) => x.preset.name === p.preset);
    if (!entry || !p.prompt?.trim() || p.workflow_id || p.video) invalid("请选择 RunningHub 视频规格并填写提示词。");
    const { preset, model, ratio } = entry;
    const seconds = p.seconds ?? preset.defaultSeconds;
    if (!preset.durations.includes(seconds)) invalid("当前 RunningHub 规格不支持所选时长。");
    const refs = (urls = [], max) => {
      if (urls.length > max) invalid("参考素材数量超过当前模型限制。");
      for (const url of urls) {
        try {
          assertSafeExternalImageUrl(url);
        } catch {
          invalid("请在 RunningHub 模式重新上传参考素材。");
        }
      }
      return urls.length ? urls : void 0;
    };
    const imageUrls = refs(p.images, preset.maxImages);
    const videoUrls = refs(p.ref_videos, preset.maxRefVideos);
    const audioUrls = refs(p.ref_audios, preset.maxRefAudios);
    const minimax = model.id === "minimax_h3";
    const mode = imageUrls || videoUrls || audioUrls ? minimax ? "multimodal-to-video" : "multimodal-video" : "text-to-video";
    return {
      path: "/openapi/v2/" + model.path + "/" + mode,
      body: { prompt: p.prompt, duration: String(seconds), ratio, resolution: model.resolution, imageUrls, videoUrls, audioUrls }
    };
  }
  function taskId(data) {
    if (typeof data.taskId !== "string" || !/^[A-Za-z0-9_-]{1,61}$/.test(data.taskId)) badResponse();
    return "rh_" + data.taskId;
  }
  function videoUrl(data) {
    if (!Array.isArray(data.results)) return "";
    return data.results.find((item) => typeof item?.url === "string" && (/^(?:video(?:\/mp4)?|mp4|mov|webm)$/i.test(item.outputType || "") || /\.(?:mp4|mov|webm)(?:[?#]|$)/i.test(item.url)))?.url || "";
  }
  function jobOf(data, input) {
    const statuses = /* @__PURE__ */ new Map([
      ["QUEUED", "pending"],
      ["PENDING", "pending"],
      ["RUNNING", "running"],
      ["SUCCESS", "done"],
      ["FAILED", "failed"],
      ["CANCELED", "cancelled"],
      ["CANCELLED", "cancelled"]
    ]);
    const status = statuses.get(data.status || "");
    if (!status || status === "done" && !videoUrl(data)) badResponse();
    return {
      id: taskId(data),
      status,
      preset: input?.preset || "",
      prompt: input?.prompt || "",
      workflow_id: "",
      width: null,
      height: null,
      seconds: input ? input.seconds ?? 15 : null,
      sampler_steps: null,
      interpolate: null,
      progress: "",
      error: status === "failed" ? "RunningHub 生成失败，请到官网核对任务" + shortCode(data.errorCode) : "",
      has_video: status === "done",
      has_poster: false,
      created_at: input ? (/* @__PURE__ */ new Date()).toISOString() : "",
      started_at: "",
      finished_at: "",
      client_request_id: ""
    };
  }
  async function query(key, id) {
    if (typeof id !== "string" || !/^rh_[A-Za-z0-9_-]{1,61}$/.test(id))
      throw new H3ApiError(409, "h3_account_mismatch", "请切换回创建此任务时使用的接口。");
    const data = await send(key, "/openapi/v2/query", { taskId: id.slice(3) });
    if (taskId(data) !== id) badResponse();
    return data;
  }
  async function getJob(key, id) {
    return jobOf(await query(key, id));
  }
  function unsupportedCancel() {
    throw new H3ApiError(409, "rh_no_cancel", "当前 RunningHub 标准模型未接入取消接口，请到官网核对任务。");
  }
  async function media(key, id, kind, range, method = "GET", ifRange) {
    if (kind === "poster") throw new H3ApiError(404, "no_poster", "该成片没有封面");
    const data = await query(key, id);
    if (!jobOf(data).has_video) throw new H3ApiError(409, "video_not_ready", "成片尚未就绪");
    let target = assertSafeExternalImageUrl(videoUrl(data));
    const headers = new Headers();
    if (range) headers.set("Range", range);
    if (range && ifRange) headers.set("If-Range", ifRange);
    const options = { headers, redirect: "manual", signal: AbortSignal.timeout(12e4) };
    for (let hop = 0; hop < 5; hop++) {
      let res = await fetch(target.href, { ...options, method });
      if (method === "HEAD" && [403, 404, 405, 501].includes(res.status)) {
        await res.body?.cancel();
        res = await fetch(target.href, options);
      }
      if (res.status === 416 || res.ok && isMediaType("video", res.headers.get("Content-Type"))) return res;
      await res.body?.cancel();
      const location = res.headers.get("Location");
      if (!location || ![301, 302, 303, 307, 308].includes(res.status)) break;
      target = assertSafeExternalImageUrl(new URL(location, target).href);
    }
    throw new H3ApiError(502, "rh_media", "无法读取 RunningHub 成片，请核对官网记录或链接有效期。");
  }
  var recent = /* @__PURE__ */ new Map();
  async function digest(...parts) {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(parts)));
    return Array.from(new Uint8Array(bytes), (x) => x.toString(16).padStart(2, "0")).join("");
  }
  async function receiptKey(key, requestId) {
    return "runninghub/requests/" + await digest(key, requestId);
  }
  async function readReceipt(name, bucket) {
    if (!bucket) return recent.get(name);
    const saved = await bucket.get(name);
    return saved ? await new Response(saved.body).json() : void 0;
  }
  async function lookup(key, requestId, bucket) {
    const receipt = await readReceipt(await receiptKey(key, requestId), bucket);
    return { supported: Boolean(bucket || receipt), job: receipt?.id ? await getJob(key, receipt.id) : null };
  }
  async function create(key, input, requestId, bucket) {
    const { path, body } = submission(input);
    const name = await receiptKey(key, requestId);
    const receipt = { fingerprint: await digest(path, JSON.stringify(body)) };
    const reserved = bucket ? await bucket.put(name, JSON.stringify(receipt), { onlyIf: { etagDoesNotMatch: "*" } }) : !recent.has(name);
    if (!reserved) {
      const old = await readReceipt(name, bucket);
      if (old && old.fingerprint !== receipt.fingerprint) invalid("请为新的生成任务使用新的请求标识。");
      if (!old?.id) throw new H3ApiError(409, "rh_uncertain", "这次提交可能已受理，请先核对 RunningHub 任务记录，避免重复付费。");
      const job2 = await getJob(key, old.id);
      return { job: { ...job2, prompt: input.prompt || "", preset: input.preset || "", seconds: input.seconds ?? 15 }, replayed: true };
    }
    if (!bucket) {
      if (recent.size >= 256) recent.delete(recent.keys().next().value);
      recent.set(name, receipt);
    }
    let job;
    try {
      job = jobOf(await send(key, path, body), input);
    } catch (e) {
      if (e instanceof H3ApiError && ["provider_rejected", "invalid_card", "rh_busy"].includes(e.code)) {
        if (bucket) await bucket.delete(name);
        else recent.delete(name);
        throw e;
      }
      throw new H3ApiError(502, "rh_uncertain", "暂时无法确认 RunningHub 是否已接单，请先到官网核对任务，避免重复付费。");
    }
    receipt.id = String(job.id);
    if (bucket) await bucket.put(name, JSON.stringify(receipt)).catch(() => void 0);
    return { job, replayed: false };
  }

  // rp:video-client
  function fetchH3Presets2(...args) {
    return args[0] === base ? presets(args[1], Boolean(args[2] || args[3])) : fetchH3Presets(...args);
  }
  function uploadH3Asset2(...args) {
    const [base2, key, asset] = args;
    return base2 === base ? upload(key, asset.filename, () => asset.file.size, asset.file) : uploadH3Asset(...args);
  }
  function createH3Job2(...args) {
    return args[0] === base ? create(args[1], args[2], args[3]) : createH3Job(...args);
  }
  function getH3Job2(...args) {
    return args[0] === base ? getJob(args[1], args[2]) : getH3Job(...args);
  }
  async function cancelH3Job2(...args) {
    return args[0] === base ? unsupportedCancel() : cancelH3Job(...args);
  }
  function fetchH3Media2(...args) {
    const [base2, key, id, kind, , range, method, ifRange] = args;
    return base2 === base ? media(key, id, kind, range, method, ifRange) : fetchH3Media(...args);
  }

  // src/providers.ts
  var MiB = 1024 * 1024;
  function fail(message, status = 400, code = "studio_invalid") {
    throw new H3ApiError(status, code, message);
  }
  function obj(value) {
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  }
  function field(raw, max, label, optional = false) {
    const text = typeof raw === "string" ? raw.trim() : "";
    if (!text && !optional || text.length > max || text.includes("\0")) fail(label + "缺失或过长");
    return text;
  }
  function sameSiteHost(target, origin2) {
    if (target.origin === origin2) return true;
    const host = target.hostname.toLowerCase().replace(/\.$/, "");
    const siteHost = new URL(origin2).hostname.toLowerCase().replace(/\.$/, "");
    return Boolean(host && host === siteHost);
  }
  function provider(value, origin2, listing = false) {
    const v = obj(value);
    const kind = v.kind;
    if (kind !== "chat" && kind !== "gpt" && kind !== "seedream") fail("请选择接口协议");
    const raw = field(v.url, 768, "接口地址");
    if (/[?#\\]/.test(raw)) fail("地址不能包含查询参数或片段");
    const u = assertSafeExternalImageUrl(raw);
    if (sameSiteHost(u, origin2)) fail("第三方接口不能指向本站");
    let root = u.pathname.replace(/\/+$/, "").replace(/\/(?:chat\/completions|models|images\/(?:generations|edits))$/i, "");
    if (!root && /^ark\.[a-z0-9-]+\.volces\.com$/i.test(u.hostname)) root = "/api/v3";
    else if (!/\/(?:v\d+(?:beta)?(?:\/openai)?|openai)$/i.test(root) && !/\/(?:chat\/completions|models|images\/(?:generations|edits))\/?$/i.test(u.pathname))
      root += "/v1";
    const key = field(v.key, 1536, "API Key", true);
    if (/[^\x21-\x7e]/.test(key)) fail("API Key 格式无效");
    return { kind, url: u.origin + root, key, model: listing ? "" : field(v.model, 200, "模型 ID") };
  }
  function encode64(bytes) {
    const native = bytes.toBase64;
    if (typeof native === "function") return native.call(bytes);
    let s = "";
    for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(s);
  }
  function decode64(value, max) {
    if (value.length > Math.ceil(max / 3) * 4) fail("文件超过限制", 413);
    try {
      const native = Uint8Array.fromBase64;
      const out = typeof native === "function" ? native(value) : (() => {
        const str = atob(value);
        const buf = new Uint8Array(str.length);
        for (let i = 0; i < str.length; i++) buf[i] = str.charCodeAt(i);
        return buf;
      })();
      if (out.length > max) fail("文件超过限制", 413);
      return out;
    } catch (e) {
      if (e instanceof H3ApiError) throw e;
      return fail("无效的图片或编码");
    }
  }
  function picture(bytes, max = 12 * MiB) {
    if (!bytes.length || bytes.length > max) fail("图片为空或超出大小限制", 413);
    const sig = String.fromCharCode(...bytes.subarray(0, 12));
    const type = sig.startsWith("PNG\r\n\n") ? "image/png" : sig.startsWith("ÿØÿ") ? "image/jpeg" : sig.startsWith("RIFF") && sig.endsWith("WEBP") ? "image/webp" : "";
    if (!type || bytes.length < 24) fail("仅接受 PNG、JPEG 或 WebP 图片");
    return new Blob([bytes], { type });
  }
  async function bounded(res, limit) {
    if (!res.body || Number(res.headers.get("Content-Length")) > limit) {
      await res.body?.cancel();
      fail("接口未返回内容或响应过大", 502);
    }
    return collectBlob(readChunks(res.body), limit, () => new H3ApiError(502, "provider_limit", "上游响应过大"));
  }
  async function call(p, path, payload) {
    const headers = new Headers();
    if (p.key) headers.set("Authorization", "Bearer " + p.key);
    if (payload && !(payload instanceof FormData)) headers.set("Content-Type", "application/json");
    const response = await fetch(p.url + path, {
      method: payload ? "POST" : "GET",
      headers,
      redirect: "manual",
      body: payload instanceof FormData ? payload : payload ? JSON.stringify(payload) : void 0,
      signal: AbortSignal.timeout(payload ? 26e4 : 2e4)
    }).catch(() => fail(payload ? "上游响应中断，请核对是否已扣费" : "无法连接模型目录", 502, "provider_transport"));
    if (!response.ok) {
      await response.body?.cancel();
      const status = response.status;
      const hint = status === 401 || status === 403 ? "请核对密钥和权限" : status === 404 || status === 405 ? "请核对接口路径，也可以手填模型 ID" : status === 429 ? "额度不足或请求受限" : "请检查协议和参数";
      fail(
        "上游 HTTP " + status + "，" + hint,
        502,
        status >= 400 && status < 500 && status !== 408 ? "provider_rejected" : "provider_unknown"
      );
    }
    return response;
  }
  async function jsonFrom(response, limit) {
    const text = await (await bounded(response, limit)).text();
    try {
      return JSON.parse(text);
    } catch {
      return fail("上游未返回 JSON，请确认 API 根地址", 502);
    }
  }
  async function models2(p) {
    const data = await jsonFrom(await call(p, "/models"), 2 * MiB);
    const list = Array.isArray(data) ? data : obj(data).data ?? obj(data).models;
    if (!Array.isArray(list)) fail("目录格式不兼容，可手填模型 ID", 502);
    const unique = /* @__PURE__ */ new Set();
    const items = [];
    for (const item of list) {
      const v = obj(item);
      const raw = typeof item === "string" ? item : v.id ?? v.name;
      if (typeof raw !== "string") continue;
      const id = raw.trim();
      if (!id || id.length > 200 || /[\x00-\x1f]/.test(id) || unique.has(id) || p.key && id.includes(p.key))
        continue;
      unique.add(id);
      const domain = typeof v.domain === "string" ? v.domain.slice(0, 64) : "";
      items.push({ id, domain: p.key && domain.includes(p.key) ? "" : domain });
      if (items.length === 2e3) break;
    }
    if (!items.length) fail("目录没有可用模型，可手填模型 ID", 502);
    return { items, truncated: items.length === 2e3 };
  }
  async function chat(p, system, input, limit, photos = []) {
    const content = [{ type: "text", text: input }];
    for (const image of photos)
      content.push({
        type: "image_url",
        image_url: { url: "data:" + image.type + ";base64," + encode64(new Uint8Array(await image.arrayBuffer())) }
      });
    const response = await call(p, "/chat/completions", {
      model: p.model,
      stream: false,
      messages: [
        { role: "system", content: system },
        { role: "user", content: photos.length ? content : input }
      ]
    });
    const v = obj(await jsonFrom(response, MiB));
    const choice = obj(Array.isArray(v.choices) ? v.choices[0] : null);
    const reply = obj(choice.message).content;
    if (choice.finish_reason && String(choice.finish_reason).toLowerCase() !== "stop")
      fail("模型输出未完整结束，请核对后重试", 502);
    if (typeof reply !== "string" || !reply.trim() || reply.length > limit || p.key && reply.includes(p.key))
      fail("分镜内容缺失或超长", 502);
    return reply.trim();
  }
  async function generate(p, prompt, refs, vertical, origin2) {
    if (p.kind === "chat") fail("请选择图片协议");
    if (refs.length > 4 || refs.reduce((sum, img) => sum + img.size, 0) > 12 * MiB)
      fail("编辑最多 4 张输入图，合计不超过 12 MiB");
    let response;
    if (p.kind === "seedream") {
      const images = [];
      for (const ref of refs)
        images.push("data:" + ref.type + ";base64," + encode64(new Uint8Array(await ref.arrayBuffer())));
      response = await call(p, "/images/generations", {
        model: p.model,
        prompt: prompt + (vertical ? "\n竖幅 9:16。" : "\n横幅 16:9。"),
        size: "2K",
        response_format: "url",
        ...images.length ? { image: images.length === 1 ? images[0] : images } : {}
      });
    } else {
      const params = { model: p.model, prompt, size: vertical ? "1024x1536" : "1536x1024" };
      if (refs.length) {
        const form = new FormData();
        for (const [k, v] of Object.entries(params)) form.set(k, v);
        refs.forEach(
          (b, i) => form.append(refs.length === 1 ? "image" : "image[]", b, "ref" + i + "." + b.type.split("/")[1])
        );
        response = await call(p, "/images/edits", form);
      } else response = await call(p, "/images/generations", { ...params, n: 1 });
    }
    const readImage = async (r) => picture(new Uint8Array(await (await bounded(r, 12 * MiB)).arrayBuffer()));
    if (response.headers.get("content-type")?.startsWith("image/")) return readImage(response);
    const entries = obj(await jsonFrom(response, 17 * MiB)).data;
    const entry = obj(Array.isArray(entries) ? entries[0] : null);
    if (typeof entry.b64_json === "string") return picture(decode64(entry.b64_json, 12 * MiB));
    if (typeof entry.url === "string") {
      if (/^data:image\/(?:png|webp|jpe?g);base64,/i.test(entry.url))
        return picture(decode64(entry.url.slice(entry.url.indexOf(",") + 1), 12 * MiB));
      let raw = entry.url;
      for (let i = 0; i < 4; i++) {
        const target = assertSafeExternalImageUrl(raw);
        if (sameSiteHost(target, origin2)) fail("拒绝回源到本站");
        const res = await fetch(target.href, { redirect: "manual", signal: AbortSignal.timeout(35e3) });
        if (res.ok) return readImage(res);
        await res.body?.cancel();
        const loc = res.headers.get("Location");
        if (res.status < 300 || res.status >= 400 || !loc) break;
        raw = new URL(loc, target).href;
      }
    }
    return fail("未取回有效图片，请核对计费和接口返回格式", 502);
  }

  // src/r2-store.ts
  var MULTIPART_CHUNK_BYTES = 6 * 1024 * 1024;
  function parseSingleByteRange(rangeHeader, totalSize) {
    if (rangeHeader === null) return null;
    if (!Number.isSafeInteger(totalSize) || totalSize <= 0) return "invalid";
    const trimmed = rangeHeader.trim();
    if (!trimmed.toLowerCase().startsWith("bytes=")) return "invalid";
    const spec = trimmed.slice(6).trim();
    const match = /^(\d*)-(\d*)$/.exec(spec);
    if (!match) return "invalid";
    const [, startRaw, endRaw] = match;
    if (!startRaw && !endRaw) return "invalid";
    let start;
    let end;
    if (!startRaw && endRaw) {
      const suffixLength = Number(endRaw);
      if (suffixLength <= 0) return "invalid";
      start = Math.max(0, totalSize - suffixLength);
      end = totalSize - 1;
    } else {
      start = Number(startRaw);
      end = endRaw ? Number(endRaw) : totalSize - 1;
      if (start >= totalSize) {
        return "invalid";
      }
      if (end >= totalSize) end = totalSize - 1;
      if (end < start) return "invalid";
    }
    return { start, end, length: end - start + 1 };
  }
  async function putStreamToR2Multipart(bucket, key, stream, contentType, maxBytes) {
    const reader = stream.getReader();
    let upload2;
    const uploadedParts = [];
    const part = new Uint8Array(MULTIPART_CHUNK_BYTES);
    let pendingSize = 0;
    let totalBytes = 0;
    let partNumber = 1;
    const flushPart = async () => {
      if (pendingSize === 0) return;
      upload2 ??= await bucket.createMultipartUpload(key, { httpMetadata: { contentType } });
      const uploaded = await upload2.uploadPart(partNumber++, part.subarray(0, pendingSize));
      pendingSize = 0;
      uploadedParts.push(uploaded);
    };
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          throw new H3ApiError(413, "media_too_large", "媒体体积超出持久化上限");
        }
        for (let offset = 0; offset < value.byteLength; ) {
          const size = Math.min(value.byteLength - offset, part.byteLength - pendingSize);
          part.set(value.subarray(offset, offset + size), pendingSize);
          pendingSize += size;
          offset += size;
          if (pendingSize === part.byteLength) await flushPart();
        }
      }
      if (!totalBytes) throw new H3ApiError(502, "empty_media", "H3 返回的媒体为空");
      if (!upload2) {
        await bucket.put(key, part.subarray(0, pendingSize), { httpMetadata: { contentType } });
        return;
      }
      await flushPart();
      await upload2.complete(uploadedParts);
    } catch (error) {
      await upload2?.abort().catch(() => void 0);
      throw error;
    } finally {
      await reader.cancel().catch(() => void 0);
      reader.releaseLock();
    }
  }
  async function putMediaResponseToR2(bucket, key, response, kind, maxBytes) {
    const rawType = response.headers.get("content-type");
    const contentType = mediaContentType(kind, rawType);
    const declaredRaw = response.headers.get("content-length");
    const declared = declaredRaw ? Number(declaredRaw) : NaN;
    if (response.status !== 200 || !response.body || !isMediaType(kind, rawType)) {
      await response.body?.cancel();
      throw new H3ApiError(502, "invalid_media", "H3 返回的媒体格式无效");
    }
    const encoded = response.headers.get("Content-Encoding");
    if (!encoded && Number.isSafeInteger(declared) && declared > 0) {
      if (declared > maxBytes) {
        await response.body.cancel();
        throw new H3ApiError(413, "media_too_large", "媒体体积超出持久化上限");
      }
      await bucket.put(key, response.body, {
        httpMetadata: { contentType }
      });
      return;
    }
    await putStreamToR2Multipart(bucket, key, response.body, contentType, maxBytes);
  }
  async function servePrivateMedia(request, bucket, key, kind, download, h3JobId) {
    const range = request.method === "GET" ? request.headers.get("Range") : null;
    const ifRange = request.headers.get("If-Range");
    for (let attempt = 0; attempt < 2; attempt++) {
      const head = await bucket.head(key);
      if (!head) return null;
      const totalSize = head.size;
      const modified = head.uploaded?.toUTCString();
      const contentType = mediaContentType(kind, head.httpMetadata?.contentType);
      const headers = new Headers({
        "Content-Type": contentType,
        "Accept-Ranges": "bytes",
        ETag: head.httpEtag,
        "Cache-Control": "private, no-store",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "X-Content-Type-Options": "nosniff"
      });
      if (modified) headers.set("Last-Modified", modified);
      if (download) {
        const extension = kind === "video" ? "mp4" : contentType.split("/")[1].replace(/^jpeg$/, "jpg");
        headers.set("Content-Disposition", 'attachment; filename="rph-h3-' + h3JobId + "." + extension + '"');
      }
      const single = range && /^bytes=/i.test(range) && !/^bytes=(?:\s*(?:\d+-\d*|-\d+)\s*,)+\s*(?:\d+-\d*|-\d+)\s*$/i.test(range) && (ifRange === null || ifRange === head.httpEtag || ifRange === modified);
      const parsed = single ? parseSingleByteRange(range, totalSize) : null;
      if (parsed === "invalid") {
        headers.set("Content-Range", "bytes */" + totalSize);
        return new Response(null, { status: 416, headers });
      }
      headers.set("Content-Length", String(parsed?.length ?? totalSize));
      if (parsed) {
        headers.set("Content-Range", "bytes " + parsed.start + "-" + parsed.end + "/" + totalSize);
      }
      if (request.method === "HEAD") return new Response(null, { headers });
      const object = await bucket.get(key, {
        onlyIf: { etagMatches: head.etag },
        range: parsed ? { offset: parsed.start, length: parsed.length } : void 0
      });
      if (!object) return null;
      if ("body" in object) return new Response(object.body, { status: parsed ? 206 : 200, headers });
    }
    throw new H3ApiError(503, "media_changed", "媒体正在更新，请稍后重试");
  }

  // src/films.ts
  var encoder = new TextEncoder();
  var uuid = () => crypto.randomUUID();
  var validId = (s) => typeof s === "string" && /^[a-f0-9-]{36}$/.test(s);
  var json = (v, status = 200, headers = {}) => Response.json(v, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
  var selected = (c) => c.takes[c.selected];
  var manifest = (r) => JSON.parse(r.spec);
  var prefix = (r) => "studio/" + r.owner + "/" + r.id + "/";
  var currentTime = () => Date.now();
  var studioReady = (e) => Boolean(
    e.ACCESS_TOKEN?.trim() && e.H3_MEDIA && e.STUDIO_DB && (e.STUDIO_SECRET?.length ?? 0) >= 32 && (e.RUNNER_TOKEN?.length ?? 0) >= 24 && e.STUDIO_SECRET !== e.RUNNER_TOKEN
  );
  var amount = (raw, max = 1e8) => {
    if (raw === void 0 || raw === null || raw === "") return 0;
    if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0 || raw > max) fail("预算或次数无效");
    return Math.round(raw * 1e6) / 1e6;
  };
  async function readBody(req, max = 120 * 1024) {
    if (!req.body) fail("缺少请求体");
    const blob = await collectBlob(readChunks(req.body), max, () => new H3ApiError(413, "too_large", "提交数据过大"));
    try {
      return obj(JSON.parse(await blob.text()));
    } catch {
      return fail("需要 JSON 请求");
    }
  }
  async function digest2(s) {
    return new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(s)));
  }
  async function vaultKey(secret) {
    return crypto.subtle.importKey("raw", await digest2(secret), "AES-GCM", false, ["encrypt", "decrypt"]);
  }
  async function lock(c, id, s) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: encoder.encode(id) },
      await vaultKey(c.secret),
      encoder.encode(JSON.stringify(s))
    );
    return encode64(iv) + "." + encode64(new Uint8Array(ciphertext));
  }
  async function unlock(c, r) {
    const [iv, content] = r.vault.split(".");
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: decode64(iv, 12), additionalData: encoder.encode(r.id) },
      await vaultKey(c.secret),
      decode64(content, 32768)
    );
    const value = JSON.parse(new TextDecoder().decode(plain));
    if (value.expires < currentTime()) fail("后台授权已过期。仍可下载已完成的片段。");
    return value;
  }
  async function readRow(c, id, owner) {
    const row = await c.db.prepare("SELECT * FROM films WHERE id=? AND (? IS NULL OR owner=?)").bind(id, owner ?? null, owner ?? null).first();
    if (!row) fail("项目不存在或无权访问", 404);
    return row;
  }
  function summary(row, p) {
    return {
      id: row.id,
      revision: row.rev,
      control: row.control,
      updated: row.updated,
      active: Boolean(row.active),
      title: p.title,
      phase: p.phase,
      message: p.message,
      done: p.clips.filter(selected).length,
      total: p.clips.length
    };
  }
  async function save(c, row, p, active, delay = 0, keepLease = false, clearControl = false) {
    const spec = JSON.stringify(p);
    if (encoder.encode(spec).length > 155e4) fail("项目记录已满，请导出后建立新项目");
    const res = await c.db.prepare(
      "UPDATE films SET spec=?,rev=rev+1,active=?,wake=?,lease=?,until_ms=?,updated=?,control=CASE WHEN ? THEN '' ELSE control END WHERE id=? AND rev=? AND lease=?"
    ).bind(
      spec,
      +active,
      currentTime() + delay,
      keepLease ? row.lease : "",
      keepLease ? currentTime() + 9e5 : 0,
      currentTime(),
      +clearControl,
      row.id,
      row.rev,
      row.lease
    ).run();
    if (!res.meta.changes) fail("项目已变更，请刷新后重试", 409, "lease_changed");
    row.rev++;
    row.spec = spec;
    row.active = +active;
    if (!keepLease) row.lease = "";
  }
  function pictureInputs(input) {
    if (input == null) return [];
    if (!Array.isArray(input) || input.length > 4) fail("最多可导入 4 张参考图");
    const blobs = input.map(
      (v) => picture(
        decode64(field(v, 6 * MiB, "参考图").replace(/^data:image\/(?:png|jpeg|webp);base64,/, ""), 4 * MiB),
        4 * MiB
      )
    );
    if (blobs.reduce((n, b) => n + b.size, 0) > 8 * MiB) fail("输入参考图总计不能超过 8 MiB");
    return blobs;
  }
  function imageProvider(raw, origin2) {
    const p = provider(raw, origin2);
    if (p.kind === "chat") fail("需要选择图片协议");
    return p;
  }
  async function createFilm(c, owner, body, base2, card) {
    const id = body.id;
    if (!validId(id)) fail("需要稳定的项目编号");
    const prior = await c.db.prepare("SELECT id FROM films WHERE id=? AND owner=?").bind(id, owner).first();
    if (prior) return json({ id, replay: true });
    if (!card || !base2) fail("请先设置 H3 接口和卡密");
    const n = Number(body.seconds), length = Number(body.length);
    if (![15, 30].includes(n) || !Number.isInteger(length) || length < n || length > 300 || length % n)
      fail("时长须为单段时长的整数倍，最长 300 秒");
    const presets2 = await fetchH3Presets2(base2, card, true, true);
    const preset = presets2.presets.find((x) => x.name === body.preset && x.available && x.inputKind === "text");
    if (!preset || !(preset.durations.length ? preset.durations : [preset.defaultSeconds]).includes(n))
      fail("实时 H3 预设不支持计划时长，请刷新后重选");
    const portrait = (x) => x.width && x.height ? x.width < x.height : x.name.includes("portrait");
    const secondary = body.shortPreset ? presets2.presets.find((x) => x.name === body.shortPreset && x.available && x.inputKind === "text") : void 0;
    if (body.shortPreset && (!secondary || length !== 300 || n !== 30 || portrait(secondary) !== portrait(preset) || !(secondary.durations.length ? secondary.durations : [secondary.defaultSeconds]).includes(15)))
      fail("混合节奏需要同方向的 30 秒、15 秒预设，且总时长为 5 分钟");
    const durations = secondary ? [30, 30, 30, 30, 15, 15, 15, 15, 15, 15, 15, 15, 30, 30] : Array(length / n).fill(n);
    const maxImages = Math.min(preset.maxImages, secondary?.maxImages ?? preset.maxImages);
    const supplied = body.segments;
    if (supplied !== void 0 && (!Array.isArray(supplied) || supplied.length !== durations.length))
      fail("手动剧本段数与目标时长不符");
    const story = field(body.story, 24e3, "剧情", Array.isArray(supplied));
    const needs = Array.isArray(body.needs) ? body.needs.map((x) => field(x, 180, "参考图说明")) : [];
    const blobs = pictureInputs(body.refs);
    if (needs.length > 4 || blobs.length + needs.length + (body.continuity !== false && length > n ? 1 : 0) > maxImages)
      fail("参考图或接拍帧超出预设容量，请减少素材或关闭接拍");
    if (body.authorize !== true) fail("请确认后台授权及请求上限");
    const expires = currentTime() + 7 * 864e5;
    const secret = { base: base2, card, expires };
    if (!supplied || body.validate === true) {
      secret.chat = provider(body.chat, c.origin);
      if (secret.chat.kind !== "chat") fail("请选择分镜模型");
    }
    if (needs.length) secret.image = imageProvider(body.image, c.origin);
    const cost = obj(body.costs);
    let start = 0;
    const clips = durations.map((seconds, i) => {
      const item = Array.isArray(supplied) ? obj(supplied[i]) : {};
      const short = secondary && seconds === 15;
      const offset = start;
      start += seconds;
      return {
        seconds,
        start: offset,
        preset: short ? secondary.name : preset.name,
        price: amount(short ? cost.short : cost.video),
        prompt: supplied ? field(item.prompt, 12e3, "视频分镜") : "",
        caption: field(item.caption, 300, "字幕", true),
        cut: i === 0 || item.cut === true || body.continuity === false,
        takes: [],
        selected: -1
      };
    });
    const mode = body.mode === "sample" || body.mode === "review" ? body.mode : "auto";
    const counts = {
      video: clips.length,
      images: needs.length,
      text: (supplied ? 0 : clips.length + 1) + (body.validate === true ? clips.length : 0)
    };
    const costs = { video: amount(cost.video), images: amount(cost.images), text: amount(cost.text) };
    const budget = amount(body.budget);
    if (budget && Object.keys(costs).some((k) => counts[k] && !costs[k]))
      fail("金额限制需要填写所有使用项目的正单价，或仅限制次数");
    if (budget && clips.some((x) => !x.price)) fail("请填写两种视频预设单价");
    if (budget && clips.reduce((sum, x) => sum + x.price, 0) + costs.images * counts.images + costs.text * counts.text > budget + 1e-7)
      fail("首轮预计费用超过预算");
    const limit = counts.video + counts.images + counts.text;
    if (limit !== body.limit) fail("请求次数已变化，请重新确认");
    const p = {
      title: field(body.title, 80, "片名"),
      story,
      preset: secondary ? preset.name + " + " + secondary.name : preset.name,
      maxImages,
      shotSeconds: n,
      totalSeconds: length,
      vertical: portrait(preset),
      outline: supplied ? "手动剧本" : "",
      clips,
      needs,
      images: [],
      preview: 0,
      inspect: body.continuity !== false,
      phase: "queued",
      message: "等待后台领取",
      retries: 0,
      limit,
      used: 0,
      costs,
      budget,
      spent: 0,
      log: [],
      exports: [],
      mode,
      reviewAfter: mode === "sample" ? Math.min(2, clips.length) : mode === "review" ? 1 : 0,
      validate: body.validate === true,
      source: new URL(base2).host,
      model: secret.chat?.model || "",
      drawing: secret.image?.model || "",
      expires
    };
    subtitles(p);
    const uploaded = [];
    try {
      for (const [i, blob] of blobs.entries()) {
        const key = uuid();
        const label = Array.isArray(body.labels) ? field(body.labels[i], 64, "图片标签", true) : "";
        await c.bucket.put(prefix({ id, owner }) + key, blob, { httpMetadata: { contentType: blob.type } });
        uploaded.push(key);
        p.images.push({ key, label: label || "参考图 " + (i + 1) });
      }
      const result = await c.db.prepare("INSERT OR IGNORE INTO films(id,owner,spec,vault,updated) VALUES(?,?,?,?,?)").bind(id, owner, JSON.stringify(p), await lock(c, id, secret), currentTime()).run();
      if (!result.meta.changes) {
        if (uploaded.length) await c.bucket.delete(uploaded.map((k) => prefix({ id, owner }) + k));
        await readRow(c, id, owner);
      }
      return json({ id }, 202);
    } catch (e) {
      const known = await c.db.prepare("SELECT id FROM films WHERE id=? AND owner=?").bind(id, owner).first();
      if (!known && uploaded.length) await c.bucket.delete(uploaded.map((k) => prefix({ id, owner }) + k));
      throw e;
    }
  }
  async function loadImage(c, r, key) {
    const data = await c.bucket.get(prefix(r) + key);
    if (!data || data.size > 12 * MiB) fail("缺少项目图片或文件过大");
    return picture(new Uint8Array(await data.arrayBuffer()));
  }
  function hold(p, phase, message) {
    p.phase = phase;
    p.message = message;
  }
  async function reserve(c, r, p, kind, index) {
    const price = kind === "video" ? p.clips[index].price : p.costs[kind];
    if (p.used >= p.limit || p.used >= 100 || p.spent + price > p.budget + 1e-7 && p.budget > 0)
      fail("请求次数或预算已用尽，请确认后追加");
    const key = uuid();
    p.pending = { kind, clip: index, key };
    p.log.push({ ...p.pending, at: currentTime(), status: "pending" });
    p.used++;
    p.spent = Math.round((p.spent + price) * 1e6) / 1e6;
    const res = await c.db.prepare(
      "UPDATE films SET spec=?,rev=rev+1,until_ms=?,updated=? WHERE id=? AND rev=? AND lease=? AND control=''"
    ).bind(JSON.stringify(p), currentTime() + 48e4, currentTime(), r.id, r.rev, r.lease).run();
    if (!res.meta.changes) fail("已暂停、取消或变更", 409, "lease_changed");
    r.rev++;
    r.spec = JSON.stringify(p);
    return key;
  }
  function settle(p, status, job) {
    if (!p.pending) return;
    const entry = p.log[p.log.length - 1];
    entry.status = status;
    if (job !== void 0) entry.job = job;
    delete p.pending;
  }
  function resetMaster(p, i) {
    delete p.master;
    const next = p.clips[i + 1];
    if (next && !next.cut && selected(next)) next.stale = selected(next).from !== selected(p.clips[i])?.tail;
  }
  function ready(p) {
    return p.clips.every((clip) => selected(clip) && !clip.stale);
  }
  function subtitles(p) {
    const stamp = (s) => new Date(Math.round(s * 1e3)).toISOString().slice(11, 23).replace(".", ",");
    let text = "", index = 0;
    for (const clip of p.clips) {
      const raw = clip.caption.trim();
      if (!raw) continue;
      const timed = raw.match(/^\[(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)s?\](?:\s*([\s\S]*))?$/);
      const lower = timed ? Number(timed[1]) : 0, upper = timed ? Number(timed[2]) : 6;
      const body = timed ? timed[3] ?? "" : raw;
      if (upper > clip.seconds || upper - lower < 0.05) fail("字幕时间需在本段范围内且结束晚于开始");
      const line = body.replace(/\s+/g, " ").replace(/[<>]/g, (v) => v === "<" ? "＜" : "＞").trim();
      if (line)
        text += ++index + "\n" + stamp(clip.start + lower) + " --> " + stamp(clip.start + upper) + "\n" + line + "\n\n";
    }
    return text;
  }
  function frameRequired(p, i) {
    return Boolean(p.validate || i + 1 < p.clips.length && p.inspect && !p.clips[i + 1].cut);
  }
  function needsFrame(p, i) {
    const take = selected(p.clips[i]);
    if (!take || take.tail || take.skipFrame) return false;
    return frameRequired(p, i) || i === 0;
  }
  function bindings(p, i) {
    const clip = p.clips[i], tail = i && !clip.cut && p.inspect ? selected(p.clips[i - 1])?.tail : void 0;
    const refs = [...tail ? [{ key: tail, label: "上一段结束画面，承接动作、空间和光线" }] : [], ...p.images];
    if (refs.length > p.maxImages) fail("预设图片位不足");
    const text = clip.prompt.replace(/@图片(\d+)/g, (_, n) => {
      if (+n < 1 || +n > p.images.length) fail("分镜引用的图片不存在");
      return "@图片" + (+n + (tail ? 1 : 0));
    });
    const prompt = refs.map((ref, j) => "@图片" + (j + 1) + " " + ref.label).concat(text).join("\n");
    return { refs: refs.map((x) => x.key), prompt, from: tail };
  }
  async function tick(c) {
    const now = currentTime(), lease = uuid();
    await c.db.prepare("INSERT OR REPLACE INTO studio_health (id,ping) VALUES (1,?)").bind(now).run();
    const claimed = await c.db.prepare(
      "UPDATE films SET lease=?,until_ms=?,rev=rev+1 WHERE id=(SELECT id FROM films WHERE active=1 AND wake<=? AND until_ms<=? ORDER BY wake,updated LIMIT 1) RETURNING *"
    ).bind(lease, now + 48e4, now, now).first();
    if (!claimed) return json({ idle: true });
    const r = claimed;
    const p = manifest(r);
    async function done(phase, msg, active = true, wait = 0) {
      hold(p, phase, msg);
      await save(c, r, p, active, wait, false, !active);
      return json({ phase, id: r.id });
    }
    async function media2(task, files, index, optional = false) {
      hold(p, task, task === "frame" ? "正在提取第 " + (index + 1) + " 段的接拍帧" : "正在合成 MP4");
      await save(c, r, p, true, 0, true);
      return json({
        task,
        id: r.id,
        lease,
        files,
        index,
        ...task === "frame" && optional ? { optional: true } : {},
        vertical: p.vertical,
        subtitles: index < 0 ? subtitles(p) : "",
        seconds: index < 0 ? p.clips.map((x) => x.seconds) : p.clips[index].seconds
      });
    }
    try {
      if (p.pending) return await done("unknown", "上次提交未收到明确结果，请先核对上游账单和任务号", false);
      if (r.control === "cancel") {
        if (p.job) {
          const s = await unlock(c, r);
          const result = await cancelH3Job2(s.base, s.card, p.job.id);
          if (result.status !== "cancelled" && result.status !== "failed")
            return await done("error", "上游尚未确认取消，请继续查询或稍后重试", false);
          p.log[p.log.length - 1].status = result.status;
          delete p.job;
        }
        return await done("cancelled", "已取消后续任务，已受理的调用可能仍会计费", false);
      }
      if (p.job) {
        const j = p.job, s = await unlock(c, r), clip = p.clips[j.clip];
        const job = await getH3Job2(s.base, s.card, j.id);
        if (job.client_request_id && job.client_request_id !== p.log[p.log.length - 1].key) {
          return await done("error", "上游任务标识发生变化，已停止读取以避免串片", false);
        }
        if (job.status === "failed" || job.status === "cancelled") {
          p.log[p.log.length - 1].status = job.status;
          delete p.job;
          return await done(
            "error",
            "上游任务" + (job.status === "failed" ? "失败" : "已取消") + "，请核实后决定是否重拍",
            false
          );
        }
        if (job.status !== "done" || !job.has_video) {
          if (currentTime() - j.since > 6 * 36e5)
            return await done("error", "等待超过六小时，请核实任务后继续查询", false);
          return await done(
            "waiting",
            "第 " + (j.clip + 1) + " 段正在生成" + (r.control ? "，归档后暂停" : ""),
            true,
            15e3
          );
        }
        const key = uuid();
        await putMediaResponseToR2(
          c.bucket,
          prefix(r) + key,
          await fetchH3Media2(s.base, s.card, j.id, "video"),
          "video",
          256 * MiB
        );
        clip.selected = clip.takes.push({
          job: j.id,
          prompt: clip.prompt,
          caption: clip.caption,
          key,
          from: j.from,
          refs: j.refs,
          cut: clip.cut
        }) - 1;
        p.log[p.log.length - 1].status = "archived";
        delete p.job;
        clip.stale = false;
        resetMaster(p, j.clip);
        p.retries = 0;
        return await done("archived", "第 " + (j.clip + 1) + " 段已归档");
      }
      if (r.control === "pause") return await done("paused", "已暂停，已完成的内容保留", false);
      const total = p.clips.length;
      const info = [
        "剧情与设定",
        p.story,
        "片长 " + p.totalSeconds + " 秒，共 " + total + " 段，各段秒数依次为 " + p.clips.map((x) => x.seconds).join("、") + "。",
        p.vertical ? "竖屏" : "横屏"
      ].join("\n");
      if (!p.outline) {
        const s = await unlock(c, r);
        await reserve(c, r, p, "text", -1);
        p.outline = await chat(
          s.chat,
          "按给定段数输出中文分段大纲，每段一行。忠实保留原话，标注动作交接、人物站位、服装、道具、转场及结尾。不要重复剧情。",
          info,
          6e3
        );
        settle(p, "done");
        return await done("planning", "大纲已保存");
      }
      if (p.needs.length) {
        const s = await unlock(c, r);
        const label = p.needs[0];
        const refs = p.images.length ? [await loadImage(c, r, p.images[0].key)] : [];
        const key = await reserve(c, r, p, "images", -1);
        const photo = await generate(
          s.image,
          [
            "为影视制作单张无文字的参考图：" + label,
            info.slice(0, 5e3),
            p.outline.slice(0, 1800),
            "锁定已有参考人物外貌和服装。"
          ].join("\n"),
          refs,
          p.vertical,
          c.origin
        );
        await c.bucket.put(prefix(r) + key, photo, { httpMetadata: { contentType: photo.type } });
        p.needs.shift();
        p.images.push({ key, label });
        settle(p, "done");
        return await done("images", "已生成 " + label);
      }
      const planIndex = p.clips.findIndex((x) => !x.prompt);
      if (planIndex >= 0) {
        const i = planIndex, clip = p.clips[i], s = await unlock(c, r);
        const text = [
          info,
          "完整大纲",
          p.outline,
          "上段结尾",
          p.clips[i - 1]?.prompt.slice(-800) || "开场",
          "可用参考图",
          p.images.map((x, j) => "@图片" + (j + 1) + " " + x.label).join("\n") || "无",
          "只写第 " + (i + 1) + " 段，全片 " + clip.start + "–" + (clip.start + clip.seconds) + " 秒。"
        ].join("\n");
        await reserve(c, r, p, "text", i);
        const result = await chat(
          s.chat,
          "只输出本段中文分镜。第一行写「接拍」或「切场」，第二行写「字幕：[1-5s] 一句简短的原文对白」，给出本段内的起止秒数，无对白时只写「字幕：」。之后每行用 [0-4s] 格式，从 0 连续到规定的段长，写画面动作、运镜、对白，末尾写环境声场和背景配乐。承接前段动作，保持面貌、左右手、道具和朝向。不写解释和不存在的图片编号。",
          text,
          6e3
        );
        const lines = result.split(/\r?\n/);
        while (lines.length && !lines[0].trim()) lines.shift();
        if (lines.length && /^(接拍|切场)$/.test(lines[0].trim()))
          clip.cut = lines.shift().trim() === "切场" || clip.cut;
        while (lines.length && !lines[0].trim()) lines.shift();
        if (lines.length && /^字幕[：:]/.test(lines[0].trim()))
          clip.caption = lines.shift().trim().slice(3).trim().slice(0, 300);
        const script = lines.join("\n").trim();
        if (!script) fail("本段没有分镜正文");
        clip.prompt = script;
        settle(p, "done");
        try {
          subtitles(p);
        } catch {
          clip.caption = clip.caption.replace(/^\[[^\]]*\]\s*/, "");
        }
        const badMention = [...clip.prompt.matchAll(/@图片(\d+)/g)].some(
          (m) => +m[1] < 1 || +m[1] > p.images.length
        );
        if (badMention)
          return await done("review", "第 " + (i + 1) + " 段分镜引用了不存在的图片编号，请修改后继续", false);
        return await done("planning", "分镜 " + (i + 1) + "/" + total + " 已保存");
      }
      if (p.mode === "review" && !p.preview) {
        p.preview = 1;
        return await done("review", "请确认分镜和参考图，继续后逐段确认", false);
      }
      for (let i = 0; i < total; i++) {
        const clip = p.clips[i], take = selected(clip);
        if (take) {
          if (clip.stale) return await done("review", "第 " + (i + 1) + " 段依赖旧尾帧，请选择保留或重拍", false);
          if (needsFrame(p, i)) return await media2("frame", [take.key], i, !frameRequired(p, i));
          if (p.validate && !take.checked && take.tail) {
            const s2 = await unlock(c, r), frames = [];
            if (i && selected(p.clips[i - 1]).tail)
              frames.push(await loadImage(c, r, selected(p.clips[i - 1]).tail));
            frames.push(await loadImage(c, r, take.tail));
            await reserve(c, r, p, "text", i);
            p.report = await chat(
              s2.chat,
              "审查所给段尾图和分镜的角色、服装、道具是否明显冲突。切场可改变环境。首行只写「通过」或「复核」，再简述依据。",
              clip.prompt,
              1500,
              frames
            );
            take.checked = true;
            settle(p, "done");
            const verdict = p.report.trim().split(/\r?\n/, 1)[0].replace(/[*「」【】[\]`\s]/g, "");
            if (!verdict.startsWith("通过"))
              return await done("review", "视觉检查建议复核第 " + (i + 1) + " 段", false);
            return await done("checked", "已复核第 " + (i + 1) + " 段");
          }
          if (p.reviewAfter === i + 1) {
            p.reviewAfter = p.mode === "review" && i + 1 < total ? i + 2 : 0;
            return await done("review", "请检查前 " + (i + 1) + " 段样片，继续将复用已完成的片段", false);
          }
          continue;
        }
        const s = await unlock(c, r), b = bindings(p, i);
        const images = [];
        for (const key of b.refs) {
          const file2 = await loadImage(c, r, key);
          const asset = await uploadH3Asset2(s.base, s.card, {
            file: file2,
            filename: "reference." + file2.type.split("/")[1],
            kind: "image"
          });
          images.push(asset.ref);
        }
        const requestKey = await reserve(c, r, p, "video", i);
        const { job } = await createH3Job2(
          s.base,
          s.card,
          { preset: clip.preset, prompt: b.prompt, seconds: clip.seconds, ...images.length ? { images } : {} },
          requestKey
        );
        p.job = { id: job.id, clip: i, prompt: b.prompt, since: currentTime(), refs: b.refs, from: b.from };
        settle(p, "accepted", job.id);
        return await done("waiting", "第 " + (i + 1) + " 段已接单", true, job.status === "done" ? 0 : 1e4);
      }
      return await media2(
        "export",
        p.clips.map((x) => selected(x).key),
        -1
      );
    } catch (e) {
      if (e instanceof H3ApiError && e.code === "lease_changed") {
        await c.db.prepare("UPDATE films SET lease='',until_ms=0 WHERE id=? AND lease=?").bind(r.id, r.lease).run();
        return json({ changed: true });
      }
      const msg = e instanceof H3ApiError ? e.message : "服务请求中断，请检查连接和存储";
      if (p.pending) {
        if (e instanceof H3ApiError && (e.code === "provider_rejected" || e.code === "h3_auth_failed" || e.code === "h3_upstream_error" && [400, 403, 413, 422, 429].includes(e.status))) {
          settle(p, "rejected");
        } else return await done("unknown", msg + "。可能已扣费，暂停自动提交。", false);
      }
      if (p.job && !r.control && ++p.retries <= 3)
        return await done("waiting", "查询或归档失败，仅重试读取", true, 15e3 * p.retries);
      return await done("error", msg, false);
    }
  }
  async function action(c, r, b) {
    const p = manifest(r);
    const op = b.action;
    if (op === "pause" || op === "cancel") {
      if (!r.active && op === "pause") fail("任务当前未在运行");
      if (!r.active && op === "cancel" && !p.job) {
        if (p.pending) fail("请先核对未决任务");
        hold(p, "cancelled", "已取消后续任务");
        await save(c, r, p, false, 0, false, true);
      } else {
        const q = await c.db.prepare("UPDATE films SET control=?,wake=0,active=1 WHERE id=? AND rev=? AND control<>'cancel'").bind(op, r.id, r.rev).run();
        if (!q.meta.changes) fail("状态已变化，请刷新", 409);
      }
      return json({ ok: true });
    }
    if (r.active || r.lease || r.rev !== b.revision) fail("请等待任务暂停并刷新最新版本", 409);
    if (op === "delete") {
      if (p.job || p.pending) fail("请先处理尚未完成的任务");
      const res = await c.db.prepare("UPDATE films SET vault='',control='delete',rev=rev+1 WHERE id=? AND rev=? AND active=0").bind(r.id, r.rev).run();
      if (!res.meta.changes) fail("状态已变化", 409);
      for (; ; ) {
        const files = await c.bucket.list({ prefix: prefix(r), limit: 500 });
        if (!files.objects.length) break;
        await c.bucket.delete(files.objects.map((x) => x.key));
      }
      await c.db.prepare("DELETE FROM films WHERE id=? AND control='delete'").bind(r.id).run();
      return json({ deleted: true });
    }
    if (r.control === "delete") fail("删除未结束，请重试删除");
    if (p.pending) {
      if (op === "link" && p.pending.kind === "video" && isH3JobId(b.job)) {
        const i2 = p.pending.clip, values = bindings(p, i2);
        const s = await unlock(c, r);
        const job = await getH3Job2(s.base, s.card, b.job);
        if (job.client_request_id && job.client_request_id !== p.pending.key || job.prompt !== values.prompt || job.preset !== p.clips[i2].preset || p.log.some((x) => String(x.job) === String(b.job)))
          fail("任务与当前分镜不符，无法关联");
        p.job = { id: b.job, clip: i2, ...values, since: currentTime() };
        settle(p, "linked", b.job);
        hold(p, "waiting", "继续查询已核对任务");
        await save(c, r, p, true);
        return json({ ok: true });
      }
      if (op !== "ack" || b.confirm !== true) fail("必须先核对上游是否已接单");
      settle(p, "acknowledged");
      hold(p, "paused", "已记录核对结果。原次数仍占用，必要时另行追加。");
      await save(c, r, p, false);
      return json({ ok: true });
    }
    if (op === "extend") {
      const count = Number(b.count);
      if (!Number.isInteger(count) || count < 1 || count > 20 || p.limit + count > 100)
        fail("可追加 1–20 次，项目最多 100 次");
      p.limit += count;
      if (p.budget) p.budget += amount(b.budget);
      hold(p, "paused", "已调整上限，请核对后继续");
      await save(c, r, p, false);
      return json({ ok: true });
    }
    if (op === "resume" || op === "export") {
      if (op === "export" && !ready(p)) fail("尚有缺段或待确认的衔接");
      if (op === "resume" && p.master) fail("整片已完成");
      if (p.job) p.job.since = currentTime();
      p.retries = 0;
      if (op === "export") {
        p.reviewAfter = 0;
        p.preview = 1;
        for (const clip2 of p.clips) selected(clip2).checked = true;
      }
      hold(p, "queued", "等待后台领取");
      await save(c, r, p, true);
      return json({ ok: true });
    }
    if (p.job) fail("在途任务只能继续查询或取消");
    const i = Number(b.index);
    const clip = p.clips[i];
    if (!Number.isInteger(i) || !clip) fail("无效片段");
    const old = selected(clip);
    if (op === "keep" && old) {
      clip.stale = false;
    } else if (op === "skip-frame" && old && !old.tail) {
      old.skipFrame = true;
      const next = p.clips[i + 1];
      if (next && !selected(next)) next.cut = true;
    } else if (op === "select" && typeof b.take === "number" && clip.takes[b.take]) {
      clip.selected = b.take;
      clip.prompt = selected(clip).prompt;
      clip.cut = selected(clip).cut;
      clip.caption = selected(clip).caption;
      clip.stale = false;
      resetMaster(p, i);
    } else if (op === "caption") {
      clip.caption = field(b.caption, 300, "字幕", true);
      subtitles(p);
      delete p.master;
      if (old) old.caption = clip.caption;
    } else if (op === "edit" || op === "retake") {
      if (old && op !== "retake") fail("已有成片，请使用重拍");
      if (clip.takes.length >= 6) fail("每段最多保存 6 版");
      clip.prompt = field(b.prompt, 12e3, "分镜");
      clip.cut = i === 0 || !p.inspect || b.cut === true;
      clip.selected = -1;
      clip.stale = false;
      resetMaster(p, i);
      if (op === "retake") {
        if (!old || b.confirm !== true) fail("请选择已有版本并确认重拍");
        if (p.used >= p.limit || p.budget > 0 && p.spent + clip.price > p.budget + 1e-7)
          fail("请先追加重拍的次数和预算");
        hold(p, "queued", "已安排第 " + (i + 1) + " 段重拍");
        await save(c, r, p, true);
        return json({ ok: true });
      }
    } else fail("无效操作");
    hold(p, "paused", "已保存修改");
    await save(c, r, p, false);
    return json({ ok: true });
  }
  async function file(c, r, p, key, request, runner = false) {
    const video = p.exports.some((x) => x.file === key) || p.clips.some((x) => x.takes.some((t) => t.key === key));
    const image = p.images.some((x) => x.key === key) || p.clips.some((x) => x.takes.some((t) => t.tail === key));
    if (!validId(key) || !video && !image || runner && !video) fail("素材不存在", 404);
    const response = await servePrivateMedia(
      request,
      c.bucket,
      prefix(r) + key,
      video ? "video" : "poster",
      new URL(request.url).searchParams.has("download"),
      key
    );
    if (!response) fail("素材不存在", 404);
    return response;
  }
  async function runnerApi(c, request, path) {
    if (path === "tick" && request.method === "POST") return tick(c);
    const [id, op, key] = path.split("/");
    const lease = request.headers.get("X-Studio-Lease");
    if (!validId(id) || !validId(lease)) fail("领取标识无效", 403);
    const r = await readRow(c, id);
    const p = manifest(r);
    if (!r.active || r.lease !== lease || r.until_ms < currentTime() || !["frame", "export"].includes(p.phase))
      fail("处理权已失效", 409);
    if (op === "input" && request.method === "GET") return file(c, r, p, key, request, true);
    if (request.method !== "POST") fail("无效方法", 405);
    const dst = prefix(r) + lease;
    if (op === "heartbeat") {
      await c.db.prepare("UPDATE films SET until_ms=? WHERE id=? AND lease=?").bind(currentTime() + 9e5, id, lease).run();
      await c.db.prepare("INSERT OR REPLACE INTO studio_health (id,ping) VALUES (1,?)").bind(currentTime()).run();
      return json({ ok: true });
    }
    if (op === "fail") {
      const b = await readBody(request);
      hold(p, "error", field(b.message, 360, "合片错误"));
      await save(c, r, p, false, 0, false, true);
      return json({ ok: true });
    }
    if (p.phase === "frame" && op === "frame" && request.body) {
      const index = p.clips.findIndex((_, i) => needsFrame(p, i));
      if (index < 0) fail("没有待提帧的片段");
      if (request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json")) {
        const b = await readBody(request);
        if (b.skipped === true && !frameRequired(p, index)) {
          selected(p.clips[index]).skipFrame = true;
          hold(p, "queued", "第 " + (index + 1) + " 段无需接拍图，已跳过暗场封面");
          await save(c, r, p, true);
          return json({ ok: true });
        }
        fail("必须提供有效的接拍图");
      }
      const data = await collectBlob(
        readChunks(request.body),
        3 * MiB,
        () => new H3ApiError(413, "large", "接拍图过大")
      );
      const photo = picture(new Uint8Array(await data.arrayBuffer()));
      await c.bucket.put(dst, photo, { httpMetadata: { contentType: photo.type } });
      selected(p.clips[index]).tail = lease;
      resetMaster(p, index);
      hold(p, "queued", "第 " + (index + 1) + " 段接拍图已保存");
      await save(c, r, p, true);
      return json({ ok: true });
    }
    if (p.phase !== "export") fail("当前任务不可合片");
    if (op === "begin") {
      const upload3 = await c.bucket.createMultipartUpload(dst, { httpMetadata: { contentType: "video/mp4" } });
      return json({ uploadId: upload3.uploadId });
    }
    const upload2 = c.bucket.resumeMultipartUpload(dst, field(request.headers.get("X-Upload-Id"), 2048, "上传标识"));
    if (op === "abort") {
      await upload2.abort();
      return json({ ok: true });
    }
    if (op === "part" && request.body) {
      const number = Number(key);
      if (!Number.isInteger(number) || number < 1 || number > 256) fail("分片超出上限");
      const declared = Number(request.headers.get("Content-Length"));
      if (declared > 8 * MiB) fail("分片超出上限", 413);
      const data = await collectBlob(
        readChunks(request.body),
        8 * MiB,
        () => new H3ApiError(413, "part_too_large", "分片超出上限")
      );
      if (!data.size) fail("分片为空");
      const part = await upload2.uploadPart(number, await data.arrayBuffer());
      return json(part);
    }
    if (op === "finish") {
      const b = await readBody(request);
      if (b.frames !== p.totalSeconds * 24 || !Array.isArray(b.parts) || !b.parts.length || b.parts.length > 256)
        fail("成片帧数或文件分片无效");
      const parts = b.parts.map((x, i) => ({ partNumber: i + 1, etag: field(obj(x).etag, 200, "分片校验值") }));
      await upload2.complete(parts);
      p.exports.push({ file: lease, clips: p.clips.map((x) => selected(x).key), at: currentTime() });
      p.master = lease;
      hold(p, "done", "整片已完成，可播放或下载");
      await save(c, r, p, false, 0, false, true);
      return json({ ok: true });
    }
    return fail("操作不存在", 404);
  }
  async function studio(request, env, base2 = "", card = "") {
    const { pathname, origin: origin2 } = new URL(request.url);
    const path = pathname.slice("/__h3/api/studio/".length);
    const post = request.method === "POST";
    if (!env.ACCESS_TOKEN?.trim()) fail("站点需设置 RP_SYNC_PASSWORD 或 H3_ACCESS_TOKEN 才能使用第三方转发及长片", 403);
    if (path === "models" && post) return json(await models2(provider(await readBody(request), origin2, true)));
    if (path === "image" && post) {
      const body = await readBody(request, 12 * MiB);
      const image = await generate(
        imageProvider(body, origin2),
        field(body.prompt, 12e3, "图片描述"),
        pictureInputs(body.refs),
        body.vertical === true,
        origin2
      );
      return new Response(image, {
        headers: {
          "Content-Type": image.type,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff"
        }
      });
    }
    if (!studioReady(env)) fail("长片需配置 D1、R2、STUDIO_SECRET 和 RUNNER_TOKEN", 503);
    const c = { db: env.STUDIO_DB, bucket: env.H3_MEDIA, secret: env.STUDIO_SECRET, origin: origin2 };
    if (path.startsWith("runner/")) {
      if (!await constantTimeEqual(request.headers.get("X-Runner-Token") ?? "", env.RUNNER_TOKEN))
        fail("后台认证失败", 403);
      return runnerApi(c, request, path.slice(7));
    }
    const cookie = readCookieValue(request.headers.get("Cookie"), "__h3_studio");
    const token = cookie && /^[a-f0-9-]{72}$/.test(cookie) ? cookie : uuid() + uuid();
    const owner = Array.from(await digest2(token), (x) => x.toString(16).padStart(2, "0")).join("");
    if (path === "projects" && request.method === "GET") {
      const rows = await c.db.prepare(
        "SELECT id,rev,active,updated,control,json_extract(spec,'$.title') title,json_extract(spec,'$.phase') phase FROM films WHERE owner=? ORDER BY updated DESC LIMIT 100"
      ).bind(owner).all();
      const health = await c.db.prepare("SELECT ping FROM studio_health WHERE id=1").first();
      return json({ items: rows.results, online: Boolean(health && currentTime() - health.ping < 48e4) }, 200, {
        "Set-Cookie": "__h3_studio=" + token + "; Max-Age=31536000; HttpOnly; SameSite=Strict; Path=/__h3" + (origin2.startsWith("https:") ? "; Secure" : "")
      });
    }
    if (!cookie || cookie !== token) fail("请先刷新项目列表", 403);
    if (path === "projects" && post) return createFilm(c, owner, await readBody(request, 12 * MiB), base2, card);
    const [root, id, op, key] = path.split("/");
    if (root !== "projects" || !validId(id)) fail("项目不存在", 404);
    const r = await readRow(c, id, owner), p = manifest(r);
    if (!op && request.method === "GET") return json({ ...p, ...summary(r, p), subtitles: subtitles(p) });
    if (op === "media" && ["GET", "HEAD"].includes(request.method)) return file(c, r, p, key, request);
    if (op === "action" && post) return action(c, r, await readBody(request));
    return fail("无效操作", 404);
  }

  // src/standalone.ts
  function standalone() {
    return new Response(
      `<!doctype html>
<html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>RPH 影像工作台</title>
<style>
body{font:16px system-ui;margin:0;display:grid;min-height:100dvh;place-items:center;background:#101622;color:white}
main{text-align:center;padding:32px}button{background:#d1f5e2;color:#154039;padding:14px 30px;border:0;border-radius:12px;font:inherit;cursor:pointer}
</style></head><body><main><h1>RPH 影像工作台</h1><p>分镜 · 参考图 · 长片</p><button id="launch">打开工作台</button></main>
<script src="/h3-video.js"><\/script><script>
document.documentElement.dataset.appTheme=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";
document.getElementById("rph-h3-addon-root").dataset.standalone="true";
const start=()=>window.RPH_H3_OPEN("studio");
document.getElementById("launch").onclick=start;
start();
<\/script></body></html>`,
      {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
          "X-Frame-Options": "DENY",
          "X-Content-Type-Options": "nosniff"
        }
      }
    );
  }
  return __toCommonJS(stdin_exports);
})();
// END RP FILM STUDIO
