// 图片任务与固定记录；聊天使用原图，图库独立维护缩略图。
(function () {
    'use strict';
    const E = window.RPHubExternal, P = window.RPClient;
    if (!E || E.version !== 2 || !P) return;
    const prefix = 'rp_hub_image_renders_', tasks = new Map(), writes = new Set(), retired = new Set(), failures = new Map();
    const params = ['tag', 'model', 'artist', 'size', 'steps', 'scale', 'cfg', 'sampler', 'negative', 'nocache', 'noise_schedule'];
    // Only remember the channel outside the sync namespace. Keys stay in path-scoped HttpOnly cookies.
    const channelKey = 'rp-image-channel-v1';
    const channels = {
        gpt: { label: 'GPT Image', endpoint: 'https://api.openai.com/v1', options: [['auto', '自动'], ['low', '低'], ['medium', '中'], ['high', '高']] },
        seedream: { label: 'Seedream 5.5', endpoint: 'https://ark.cn-beijing.volces.com/api/v3', options: [['2K', '2K'], ['1.5K', '1.5K'], ['1K', '1K']] }
    };
    function channel() {
        const name = localStorage.getItem(channelKey);
        return Object.hasOwn(channels, name) ? name : '';
    }
    async function callImage(input, extraSignal) {
        const password = localStorage.getItem(RPCore.KEYS.password);
        if (!password) throw new Error('请先在云同步中填写站点口令，再打开生图设置。');
        const timeout = AbortSignal.timeout(input.action === 'generate' ? 300000 : 15000);
        const signal = extraSignal && typeof AbortSignal.any === 'function' ? AbortSignal.any([timeout, extraSignal]) : (extraSignal || timeout);
        const response = await fetch('/api/rp-image/custom', {
            method: 'POST', signal,
            headers: { 'content-type': 'application/json', 'x-rp-sync-password': password },
            body: JSON.stringify(input)
        });
        if (!response.ok) {
            const data = await response.json().catch(() => ({}));
            throw new Error(data.error || '生图请求失败，HTTP ' + response.status);
        }
        return input.action === 'generate' ? response : response.json();
    }
    // Credentials are never copied into RP records, local storage or the model dropdown.
    async function blobToDataUrl(blob) {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let binary = '';
        for (let i = 0; i < bytes.length; i += 16384) binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
        return 'data:' + blob.type + ';base64,' + btoa(binary);
    }
    async function compressPicture(blob, maxBytes) {
        const url = URL.createObjectURL(blob);
        try {
            const img = document.createElement('img');
            img.src = url;
            await img.decode();
            for (const [maxEdge, quality] of [[2048, 0.92], [1536, 0.86], [1280, 0.8]]) {
                const ratio = Math.min(1, maxEdge / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
                const canvas = document.createElement('canvas');
                canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
                canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
                const ctx = canvas.getContext('2d');
                if (!ctx) break;
                ctx.fillStyle = 'white';
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                const dataUrl = canvas.toDataURL('image/jpeg', quality);
                const estBytes = Math.ceil((dataUrl.length - dataUrl.indexOf(',') - 1) * 3 / 4);
                if (dataUrl.startsWith('data:image/jpeg;base64,') && estBytes <= maxBytes) return dataUrl;
            }
        } catch { /* fall through to size error */ }
        finally { URL.revokeObjectURL(url); }
        return '';
    }
    async function pictureData(blob) {
        const maxBytes = 6 * 1024 ** 2;
        if (!blob?.size || !/^image\/(png|jpeg|webp)$/.test(blob.type)) {
            throw new Error('请选择 PNG、JPEG 或 WebP 图片。');
        }
        if (blob.size <= maxBytes) return blobToDataUrl(blob);
        const compressed = await compressPicture(blob, maxBytes);
        if (compressed) return compressed;
        throw new Error('请选择 6 MiB 以内的 PNG、JPEG 或 WebP 图片。');
    }
    function openStudio(card) {
        const original = card && cardTasks.get(card);
        if (card && (!original || original.job.status !== 'done')) return;
        const owner = original && E.context?.(card);
        if (card && !owner) return;
        const dialog = document.createElement('dialog');
        dialog.className = 'rp-pictures';
        dialog.setAttribute('aria-label', '生图设置');
        dialog.innerHTML = `
          <style>
            .rp-pictures{--ink:#182839;--soft:#536475;--line:#d4dfe7;--accent:#12645b;--paper:#fff;--slab:#f1f6f7;
              width:min(520px,calc(100vw - 24px));background:var(--paper);color:var(--ink);border:1px solid var(--line);
              padding:0;border-radius:20px;max-height:90dvh;overflow:auto;margin:auto;box-shadow:0 24px 88px #081a3040;font:14px/1.55 system-ui,sans-serif;overscroll-behavior:contain}
            .rp-pictures::backdrop{background:#0a192d85}
            .rp-pictures *{box-sizing:border-box;min-width:0}
            .rp-pictures header,.rp-pictures .rp-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
            .rp-pictures header{padding:15px 20px;justify-content:space-between;border-bottom:1px solid var(--line)}
            .rp-pictures h2{font:650 19px/1.3 system-ui;margin:0;color:inherit}
            .rp-pictures section,.rp-pictures fieldset{display:grid;gap:14px;padding:0;margin:0;border:0}
            .rp-pictures section{padding:18px 20px}
            .rp-pictures label{display:grid;gap:5px;font-weight:600}
            .rp-pictures p{color:var(--soft);margin:0;overflow-wrap:anywhere;font-size:13px}
            .rp-pictures input,.rp-pictures select,.rp-pictures textarea,.rp-pictures button{border:1px solid var(--line);
              min-height:42px;border-radius:10px;padding:8px 10px;font:inherit;color:inherit;background:var(--paper);width:100%}
            .rp-pictures button{width:auto;cursor:pointer;font-weight:600}
            .rp-pictures button:disabled{opacity:.55;cursor:wait}
            .rp-pictures .rp-main{background:var(--accent);border-color:var(--accent);color:white;flex:1}
            .rp-pictures .rp-pair{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:8px}
            .rp-pictures details{padding:12px;border-radius:12px;background:var(--slab)}
            .rp-pictures summary{cursor:pointer;font-weight:600}
            .rp-pictures details>*+*{margin-top:10px}
            .rp-pictures img{width:100%;max-height:210px;object-fit:contain;border-radius:10px}
            .rp-pictures [hidden]{display:none!important}
            .rp-pictures [role=status]{color:var(--accent);font-weight:600}
            .rp-pictures [role=status][data-error=true]{color:#c64444}
            @media(prefers-color-scheme:dark){.rp-pictures{--ink:#eff4fc;--soft:#b7c4d5;--line:#3a4a5d;--paper:#172434;--slab:#213244;--accent:#24796f;color-scheme:dark}.rp-pictures [role=status]{color:#7de7cd}.rp-pictures [role=status][data-error=true]{color:#ff9999}}
          </style>
          <header><h2>生图设置</h2><button data-act="close" aria-label="关闭">关闭</button></header>
          <section>
            <p data-act="current"></p>
            <fieldset>
              <label>接口类型<select data-act="provider"><option value="gpt">GPT Image</option><option value="seedream">Seedream 5.5</option></select></label>
              <label>接口地址<input data-act="endpoint" type="url" spellcheck="false" autocomplete="off"></label>
              <label>API Key<input data-act="key" type="password" autocomplete="new-password"></label>
              <div class="rp-pair">
                <label>模型 ID<input data-act="model" spellcheck="false" placeholder="可手动填写"></label>
                <button data-act="list">拉取模型</button>
              </div>
              <select data-act="models" aria-label="模型列表" hidden></select>
              <label><span data-act="quality"></span><select data-act="option"></select></label>
              <p>保存后，聊天自动出图与重绘将使用此接口。密钥仅保存在本站浏览器的 HttpOnly Cookie 中，30 天过期，不参与云同步。</p>
              <div class="rp-actions"><button data-act="save" class="rp-main">保存并启用</button><button data-act="reset">用原服务</button><button data-act="clear">清除此密钥</button></div>
              <details>
                <summary>单独生图或使用参考图</summary>
                <label>画面描述<textarea data-act="prompt" rows="3" placeholder="描述希望保留和调整的细节"></textarea></label>
                <label>画面比例<select data-act="size"><option>竖图</option><option>横图</option><option>方图</option></select></label>
                <label>参考图（可选，最多 6 MiB）<input data-act="file" type="file" accept="image/png,image/jpeg,image/webp"></label>
                <img data-act="preview" alt="本次参考图" hidden>
                <button data-act="remove" hidden>移除参考图</button>
                <p data-act="cost"></p>
                <button data-act="generate" class="rp-main">保存配置并生成 1 张</button>
                <img data-act="result" alt="生图结果" hidden>
              </details>
            </fieldset>
            <p data-act="notice" role="status"></p>
          </section>`;
        const el = key => dialog.querySelector('[data-act="' + key + '"]');
        const form = dialog.querySelector('fieldset');
        let reference, outputUrl, activeAbort = null;
        const message = (text, error = false) => { el('notice').textContent = text; el('notice').dataset.error = String(error); };
        function showChannel() {
            el('current').textContent = '当前聊天生图 · ' + (channels[channel()]?.label || '原服务');
        }
        function useReference(value) {
            reference = value;
            el('preview').hidden = el('remove').hidden = !value;
            if (value) el('preview').src = value;
            else { el('preview').removeAttribute('src'); el('file').value = ''; }
        }
        async function locked(fn) {
            if (form.disabled) return;
            form.disabled = true;
            message('处理中…');
            try { await fn(); } catch (e) { message(e.message, true); }
            finally { form.disabled = false; }
        }
        const profile = () => ({ provider: el('provider').value, endpoint: el('endpoint').value.trim(),
            key: el('key').value.trim(), model: el('model').value.trim(), option: el('option').value });
        async function loadProfile() {
            const provider = el('provider').value, item = channels[provider];
            el('endpoint').value = item.endpoint;
            el('model').value = el('key').value = '';
            el('key').placeholder = '请输入 API Key';
            el('quality').textContent = provider === 'gpt' ? '画质' : '分辨率';
            el('models').hidden = true;
            el('option').replaceChildren(...item.options.map(([id, title]) => new Option(title, id)));
            const saved = await callImage({ action: 'status', provider });
            if (saved.configured) {
                for (const key of ['endpoint', 'model', 'option']) el(key).value = saved[key];
                el('key').placeholder = '已保存，地址不变可留空';
            }
            message('');
        }
        async function saveProfile(activate) {
            const data = profile();
            const saved = await callImage({ ...data, action: 'save' });
            el('key').value = '';
            el('key').placeholder = '已保存，地址不变可留空';
            el('endpoint').value = saved.endpoint;
            if (activate) localStorage.setItem(channelKey, data.provider);
            showChannel();
            message(activate ? '已启用 ' + channels[data.provider].label : '正在生成，请勿重复提交…');
            return data.provider;
        }
        el('close').onclick = () => dialog.close();
        dialog.addEventListener('close', () => {
            activeAbort?.abort();
            activeAbort = null;
            if (outputUrl) URL.revokeObjectURL(outputUrl);
            useReference();
            el('key').value = '';
            dialog.remove();
        });
        el('provider').value = channel() || 'gpt';
        el('provider').onchange = () => locked(loadProfile);
        el('endpoint').oninput = () => { el('models').hidden = true; el('key').value = ''; el('key').placeholder = '更换地址需重新输入'; };
        el('list').onclick = () => locked(async () => {
            const { items, truncated } = await callImage({ ...profile(), action: 'models' });
            el('models').replaceChildren(new Option('请选择图片模型', ''), ...items.map(item => new Option(item.id, item.id)));
            el('models').hidden = false;
            message('已获取 ' + items.length + ' 个模型' + (truncated ? '，列表已截断' : '') + '。请确认模型支持生图。');
        });
        el('models').onchange = () => { if (el('models').value) el('model').value = el('models').value; };
        el('save').onclick = () => locked(() => saveProfile(true));
        el('reset').onclick = () => { localStorage.removeItem(channelKey); showChannel(); message('已恢复聊天原服务。'); };
        el('clear').onclick = () => locked(async () => {
            await callImage({ provider: el('provider').value, action: 'clear' });
            if (channel() === el('provider').value) localStorage.removeItem(channelKey);
            await loadProfile();
            showChannel();
            message('已清除此接口的配置。');
        });
        el('file').onchange = () => locked(async () => {
            const file = el('file').files[0];
            if (!file) return;
            useReference();
            useReference(await pictureData(file));
            message('参考图已就绪。');
        });
        el('remove').onclick = () => useReference();
        el('cost').textContent = '本次会向所选接口发送描述和参考图，可能产生费用。结果存入 R2 图库' +
            (original ? '并更新当前消息的图片。' : '。若该接口已启用，配置会同步更新。');
        el('generate').onclick = () => locked(async () => {
            const prompt = el('prompt').value.trim(), size = el('size').value;
            if (!prompt) throw new Error('请先填写画面描述。');
            const check = () => {
                if (!original) return;
                const now = E.context(card);
                if (!card.isConnected || !now || now.busy || now.characterId !== owner.characterId ||
                    now.storyScopeId !== owner.storyScopeId || now.message !== owner.message ||
                    tasks.get(original.slot) !== original || retired.has(owner.characterId)) {
                    throw new Error('当前对话或图片已变化，请从图库查看已生成的图片。');
                }
            };
            check();
            const provider = await saveProfile(false);
            if (!dialog.isConnected || !dialog.open) return;
            check();
            const nonce = crypto.randomUUID();
            const controller = new AbortController();
            activeAbort = controller;
            const job = (async () => {
                const response = await callImage({ provider, action: 'generate', prompt, size, reference, nonce,
                    characterName: owner?.characterName || '自由创作' }, controller.signal);
                const blob = await response.blob();
                const imageKey = decodeURIComponent(response.headers.get('x-rp-image-key') || '');
                if (!blob.size || !imageKey) throw new Error('没有收到可用的图片。');
                check();
                if (original) {
                    const previous = original.record;
                    const record = { ...previous, imageKey, paramsSnapshot: { ...snapshot(response, provider, size, nonce), editPrompt: prompt } };
                    const rendered = { status: 'done', imageKey, imageUrl: URL.createObjectURL(blob) };
                    if (localStorage.getItem('rp_hub_magic_fixed_image') !== '0') {
                        try { await save(owner.characterId, record, previous); failures.delete(original.slot); }
                        catch (error) { failures.set(original.slot, { id: owner.characterId, record, previous, error }); rendered.storageError = true; }
                    }
                    try { check(); }
                    catch (e) { URL.revokeObjectURL(rendered.imageUrl); throw e; }
                    revokeCardUrl(card, original.objectUrl);
                    original.objectUrl = rendered.imageUrl;
                    cardUrls.set(card, rendered.imageUrl);
                    original.record = record;
                    publish(original, rendered);
                }
                if (dialog.isConnected) {
                    if (outputUrl) URL.revokeObjectURL(outputUrl);
                    outputUrl = URL.createObjectURL(blob);
                    el('result').src = outputUrl;
                    el('result').hidden = false;
                    el('result').scrollIntoView({ block: 'nearest' });
                    message('已生成并保存至图库。');
                }
            })();
            writes.add(job);
            try { await job; }
            catch (e) { if (controller.signal.aborted) return; throw e; }
            finally { if (activeAbort === controller) activeAbort = null; writes.delete(job); }
        });
        showChannel();
        document.body.append(dialog);
        dialog.showModal();
        if (original) {
            dialog.querySelector('h2').textContent = '图生图';
            dialog.querySelector('details').open = true;
            el('prompt').value = original.record.paramsSnapshot?.editPrompt || original.record.prompt;
            const size = original.record.paramsSnapshot?.size;
            if (['方图', '横图', '竖图'].includes(size)) el('size').value = size;
        }
        void locked(async () => {
            await loadProfile();
            if (original) {
                const url = new URL(original.job.imageUrl, location.href);
                if (url.origin !== location.origin || (url.protocol !== 'blob:' && url.pathname !== '/api/rp-image')) throw new Error('请手动选择参考图。');
                const response = await fetch(url);
                if (!response.ok) throw new Error('原图读取失败，请手动选择。');
                useReference(await pictureData(await response.blob()));
                el('prompt').focus();
            }
        });
    }
    window.RPH_IMAGE_OPEN = () => openStudio();
    function snapshot(response, provider, size, nonce) {
        return { provider, size, model: decodeURIComponent(response.headers.get('x-rp-model') || ''), option: response.headers.get('x-rp-option'), rerollNonce: nonce };
    }
    const cardTasks = new WeakMap();
    const cardUrls = new WeakMap();
    function revokeCardUrl(card, extraUrl = '') {
        const tracked = cardUrls.get(card);
        if (tracked) { URL.revokeObjectURL(tracked); cardUrls.delete(card); }
        if (extraUrl && extraUrl !== tracked) URL.revokeObjectURL(extraUrl);
    }
    function hash(text) {
        let value = 2166136261;
        for (const ch of String(text || '').split('')) { value ^= ch.charCodeAt(0); value = Math.imul(value, 16777619); }
        return (value >>> 0).toString(16);
    }
    const recordKey = r => [encodeURIComponent(r.storyScopeId || 'main'), r.messageId || (r.messageIndex != null ? 'index:' + r.messageIndex : r.contentHash || 'message'), r.occurrenceIndex || 0, r.promptHash || hash(r.prompt)].join(':');
    const open = () => P.open('RPHubDB', db => { if (!db.objectStoreNames.contains('store')) db.createObjectStore('store'); });
    async function records(id) {
        const db = await open();
        try { const tx = db.transaction('store', 'readonly'), r = tx.objectStore('store').get(prefix + id); return await P.txDone(tx, () => Array.isArray(r.result) ? r.result : []); }
        finally { db.close(); }
    }
    async function save(id, record, previous) {
        if (retired.has(id)) return;
        const db = await open();
        try {
            const tx = db.transaction('store', 'readwrite'), store = tx.objectStore('store'), r = store.get(prefix + id);
            r.onsuccess = () => {
                if (retired.has(id)) return;
                const list = Array.isArray(r.result) ? r.result : [];
                const next = list.filter(item => recordKey(item) !== record.key && recordKey(item) !== previous?.key);
                next.push(record); store.put(next, prefix + id);
            };
            await P.txDone(tx);
        } finally { db.close(); }
    }
    function publish(task, job) {
        task.job = job;
        for (const card of task.cards) {
            if (!card.isConnected) { task.cards.delete(card); continue; }
            card.hidden = Boolean(job.suppressed);
            task.render(card, task, job);
            cardTasks.set(card, task);
            let edit = card.querySelector('[data-rp-edit]');
            if (job.imageUrl && !edit) {
                edit = document.createElement('button');
                edit.type = 'button'; edit.style.cssText = 'position:absolute;top:0.65rem;left:0.65rem;bottom:auto;height:1.9rem;line-height:1;padding:0 12px;cursor:pointer;border-radius:20px;background:#132435de;color:white;font-size:13px;z-index:4'; edit.dataset.rpEdit = ''; edit.textContent = '图生图';
                edit.addEventListener('click', event => {
                    event.preventDefault(); event.stopPropagation();
                    openStudio(card);
                });
                card.append(edit);
            }
            if (edit) edit.hidden = !job.imageUrl || Boolean(job.deleted);
            let warning = card.querySelector('[data-rp-image-save-error]');
            if (job.storageError && !warning) { warning = document.createElement('small'); warning.dataset.rpImageSaveError = ''; warning.className = 'magic-image-save-warning'; card.append(warning); }
            if (warning) { if (job.storageError) warning.textContent = '固定记录未保存，请勿刷新'; else warning.remove(); }
        }
        return job;
    }
    function prune() {
        for (const [slot, task] of tasks) {
            for (const card of task.cards) if (!card.isConnected) task.cards.delete(card);
            if (tasks.size <= 128) break;
            if (task.job.status === 'running' || task.cards.size) continue;
            if (task.objectUrl) URL.revokeObjectURL(task.objectUrl);
            tasks.delete(slot);
        }
    }
    async function run(task, input) {
        const source = new URL(input.requestUrl, location.href), descriptor = E.describeCard(input.card);
        if (!descriptor || retired.has(input.characterId)) return publish(task, { status: 'done', suppressed: true });
        const prompt = (source.searchParams.get('tag') || '').trim();
        const record = { storyScopeId: input.storyScopeId || 'main', messageId: String(input.message?.id || ''), messageIndex: descriptor.messageIndex, contentHash: hash(input.message?.content || prompt), occurrenceIndex: descriptor.occurrenceIndex, prompt, promptHash: hash(prompt), paramsSnapshot: {}, imageKey: '' };
        record.key = recordKey(record);
        task.record = record;
        const list = await records(input.characterId);
        const previous = list.find(item => recordKey(item) === record.key) || (input.fresh ? list.findLast(item => (item.storyScopeId || 'main') === record.storyScopeId && (record.messageId ? item.messageId === record.messageId : item.messageIndex === record.messageIndex) && item.occurrenceIndex === record.occurrenceIndex) : null);
        if (previous && (!input.fresh || input.autoImageGen === false)) {
            const url = previous.imageKey ? '/api/rp-image?key=' + encodeURIComponent(previous.imageKey) : restoreUrl(previous, input.characterName);
            task.record = previous;
            return publish(task, { status: 'done', imageUrl: url });
        }
        if (input.autoImageGen === false) return publish(task, { status: 'done', suppressed: true });
        const provider = channel();
        let response;
        if (provider) {
            const size = source.searchParams.get('size') || '竖图', nonce = input.fresh ? crypto.randomUUID() : '';
            response = await callImage({ provider, action: 'generate', prompt, size, nonce, characterName: input.characterName });
            record.paramsSnapshot = snapshot(response, provider, size, nonce);
        } else {
            const url = new URL('/api/rp-image', location.origin);
            for (const name of params) if (source.searchParams.has(name)) url.searchParams.set(name, source.searchParams.get(name));
            const token = source.searchParams.get('token') || input.imageGenKey || '';
            if (token.toUpperCase().startsWith('YNAI-') && localStorage.getItem('rp_hub_magic_ynai_model')) url.searchParams.set('model', localStorage.getItem('rp_hub_magic_ynai_model'));
            url.searchParams.set('character_name', input.characterName || '未命名角色');
            if (input.fresh) url.searchParams.set('reroll_nonce', crypto.randomUUID());
            for (const [name, value] of url.searchParams) if (name !== 'token' && name !== 'tag') record.paramsSnapshot[name === 'character_name' ? 'characterName' : name === 'reroll_nonce' ? 'rerollNonce' : name] = value;
            url.searchParams.set('token', token);
            response = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(300000) });
        }
        if (!response.ok) { const error = await response.json().catch(() => ({})); throw new Error(error.error || '生图失败：HTTP ' + response.status); }
        const blob = await response.blob();
        if (!blob.size) throw new Error('生图服务返回空图片。');
        if (retired.has(input.characterId) || tasks.get(task.slot) !== task) return { status: 'done', suppressed: true };
        const deleted = response.headers.get('x-rp-image-deleted') === '1' || blob.type === 'image/svg+xml';
        record.imageKey = decodeURIComponent(response.headers.get('x-rp-image-key') || '');
        task.objectUrl = URL.createObjectURL(blob);
        for (const c of task.cards) { revokeCardUrl(c); cardUrls.set(c, task.objectUrl); }
        const job = { status: 'done', imageUrl: task.objectUrl, imageKey: record.imageKey, ...(deleted ? { deleted: true } : {}) };
        if (!deleted && localStorage.getItem('rp_hub_magic_fixed_image') !== '0') {
            try { await save(input.characterId, record, previous); failures.delete(task.slot); }
            catch (e) { failures.set(task.slot, { id: input.characterId, record, previous, error: e }); job.storageError = true; }
        }
        return publish(task, job);
    }
    function restoreUrl(record, characterName) {
        const url = new URL('/api/rp-image', location.origin);
        url.searchParams.set('tag', record.prompt || '');
        for (const [name, value] of Object.entries(record.paramsSnapshot || {})) if (name !== 'token') url.searchParams.set(name === 'characterName' ? 'character_name' : name === 'rerollNonce' ? 'reroll_nonce' : name, value);
        if (!url.searchParams.has('character_name')) url.searchParams.set('character_name', characterName || '未命名角色');
        return url.href;
    }
    function requestImage(input) {
        const descriptor = E.describeCard(input.card);
        const slot = JSON.stringify([input.characterId, input.storyScopeId || 'main', input.message?.id || descriptor?.messageIndex, descriptor?.occurrenceIndex]);
        const existing = tasks.get(slot);
        if (!input.fresh && existing && existing.requestUrl === input.requestUrl && existing.job.status !== 'failed' && (!existing.job.suppressed || input.autoImageGen === false)) { existing.cards.add(input.card); existing.render = input.render; queueMicrotask(() => publish(existing, existing.job)); return existing; }
        const task = { slot, characterId: input.characterId, requestUrl: input.requestUrl, cards: new Set([input.card]), render: input.render, retry: input.retry, job: { status: 'running' }, objectUrl: '', promise: null };
        tasks.set(slot, task);
        task.promise = run(task, input).catch(e => publish(task, { status: 'failed', error: e.message })).finally(prune);
        writes.add(task.promise); task.promise.finally(() => writes.delete(task.promise));
        return task;
    }
    E.register('image-request', requestImage);
    // Custom models reroll the same scene without rewriting the message.
    async function runCustomReroll(card, button, requestUrl, render) {
        const current = card && E.context?.(card);
        if (!current || current.busy || current.autoImageGen === false) return;
        if (button) button.disabled = true;
        try {
            const retry = () => { if (channel()) void runCustomReroll(card, card.querySelector('.generated-image-reroll'), requestUrl, render); };
            const pending = requestImage({ ...current, card, requestUrl, render, fresh: true, retry });
            publish(pending, pending.job);
            await pending.promise;
        } finally { if (button) button.disabled = false; }
    }
    window.addEventListener('click', async event => {
        const button = event.target.closest?.('.generated-image-reroll');
        if (!button || !channel()) return;
        const card = button.closest('.generated-image-card'), task = cardTasks.get(card);
        const current = card && E.context?.(card);
        if (!task || !current) return;
        event.preventDefault(); event.stopImmediatePropagation();
        if (button.disabled || current.busy || current.autoImageGen === false) return;
        await runCustomReroll(card, button, task.requestUrl, task.render);
    }, true);
    E.register('character-deleted', async id => {
        retired.add(String(id));
        for (const [slot, task] of tasks) if (task.characterId === id) { if (task.objectUrl) URL.revokeObjectURL(task.objectUrl); tasks.delete(slot); failures.delete(slot); }
        const db = await open();
        try { const tx = db.transaction('store', 'readwrite'); tx.objectStore('store').delete(prefix + id); await P.txDone(tx); }
        finally { db.close(); }
    });
    window.RPH_MAGIC_FLUSH_IMAGES = async () => {
        while (writes.size) await Promise.all([...writes]);
        for (const [slot, item] of failures) { await save(item.id, item.record, item.previous); failures.delete(slot); const task = tasks.get(slot); if (task) publish(task, { ...task.job, storageError: false }); }
    };
    window.addEventListener('pagehide', () => { for (const task of tasks.values()) if (task.objectUrl) URL.revokeObjectURL(task.objectUrl); });
    E.installUi();
})();
