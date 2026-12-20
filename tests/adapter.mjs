import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><html><head></head><body><div id="app"></div></body></html>', { url: 'https://test.local/', runScripts: 'outside-only' });
const w = dom.window;
w.eval(await readFile(new URL('../page/adapter/rp-hub-v2.js', import.meta.url), 'utf8'));
w.eval(await readFile(require.resolve('vue/dist/vue.global.prod.js'), 'utf8'));
await Promise.resolve();
const saved = [];
let failListSave = false;
w.RPHubStorage = {
    setStoredValue: async (key, value) => saved.push([key, value]),
    setStoredValues: async values => { for (const [k, v] of Object.entries(values)) saved.push(['batch:' + k, v]); },
    prepareListSave: (name, id, items) => async () => {
        if (failListSave) throw new Error('quota exceeded');
        saved.push(['list:' + name + ':' + id, items]);
    },
    saveUsageRecord: async record => saved.push(['usage', record]),
    pauseWrites: () => {}
};
const isConversationBusy = w.isConversationBusy = w.Vue.ref(false);
const chatHistory = w.chatHistory = w.Vue.ref([{ content: 'image###night, blue sky###' }]);
const currentStoryBranch = w.currentStoryBranch = w.Vue.ref({ id: 'main' });
const worldInfo = w.worldInfo = w.Vue.ref([]);
const presets = w.presets = w.Vue.ref(null);
const requests = [];
let task;
let failNext = true;
w.RPHubExternal.register('image-request', input => {
    requests.push(input);
    const job = failNext ? (failNext = false, { status: 'failed', error: 'upstream unavailable' }) : { status: 'done', imageUrl: 'blob:original' };
    const next = { cards: new Set([input.card]), promise: Promise.resolve().then(() => { input.render(input.card, next, job); return job; }) };
    return task = next;
});
w.RPHubUtils = { getImageTagRegex: () => /image###([^#]+)###/g };
w.RPHubCardUtils = {
    findUnprotectedMatches: (text, re) => [...text.matchAll(re)],
    getImageStyleArtists: style => style === 'vertical' ? 'artist-a' : ''
};
w.eval(`
const signal = Vue.ref(0);
Vue.createApp({ setup() {
    const settings = Vue.ref({ stream: true, temperature: 0.8, imageGenKey: 'YNAI-demo', imageModel: 'nai-diffusion-4-5-full', imageStyle: 'vertical', imageSize: '竖图' });
    const currentCharacter = Vue.ref({ uuid: 'test', name: 'test' });
    const currentCharacterAvatar = Vue.ref('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=');
    const user = Vue.ref({ name: 'Visitor' });
    const chatContainer = Vue.ref(null);
    Vue.watch(chatContainer, () => {});
    Vue.watch(signal, () => { const _memorySettingsSaveTimer = setTimeout(() => RPHubStorage.setStoredValue('memory', signal.value), 60000); });
    Vue.watch(signal, () => { const debouncedCharacterSave = setTimeout(() => RPHubStorage.setStoredValue('character', signal.value), 60000); });
    Vue.watch(signal, () => { const debouncedSave = setTimeout(() => RPHubStorage.setStoredValues({ settings: signal.value }), 60000); });
    Vue.watch(signal, () => { const scheduleChatHistorySave = setTimeout(() => { const write = RPHubStorage.prepareListSave('chat', 'main', signal.value); Promise.resolve().then(() => write()); }, 60000); });
    Vue.onMounted(async () => {});
    return { settings, currentCharacter, currentCharacterAvatar, currentStoryBranch, user, chatHistory, worldInfo, presets, chatContainer, isConversationBusy };
}, template: '<div ref="chatContainer"><div data-chat-index="0"><div class="generated-image-card" data-image-tag="night, blue sky"><img><span class="generated-image-progress-label"></span><button type="button" class="generated-image-reroll">重绘</button></div></div></div>' }).mount('#app');
signal.value = 1;
`);
await w.Vue.nextTick(); await Promise.resolve();
assert.equal(w.RPHubExternal.status().mounted, true);
assert.ok(Object.values(w.RPHubExternal.status().saveWatchers).every(Boolean));
const result = await w.RPHubExternal.flush();
assert.equal(result.ok, true, result.reason);
assert.equal(saved.length, 4);
assert.ok(saved.every(([, value]) => value === 1));
assert.ok(saved.some(([key]) => key === 'batch:settings'));
assert.ok(saved.some(([key]) => key === 'list:chat:main'));
// prepareListSave 写入失败必须阻断 flush；重存成功后恢复。
failListSave = true;
await w.RPHubStorage.prepareListSave('chat', 'main', 2)().catch(() => {});
assert.equal((await w.RPHubExternal.flush()).ok, false);
failListSave = false;
await w.RPHubStorage.prepareListSave('chat', 'main', 2)();
assert.equal((await w.RPHubExternal.flush()).ok, true);
// saveUsageRecord 纳入写追踪。
await w.RPHubStorage.saveUsageRecord({ id: 'u1', tokens: 10 });
assert.ok(saved.some(([key, value]) => key === 'usage' && value.id === 'u1'));

const builtUrl = new URL(w.RPHubExternal.imageRequestUrl('night, blue sky'));
assert.equal(builtUrl.pathname, '/api/rp-image');
assert.equal(builtUrl.searchParams.get('tag'), 'night, blue sky');
assert.equal(builtUrl.searchParams.get('model'), 'nai-diffusion-4-5-full');
assert.equal(builtUrl.searchParams.get('artist'), 'artist-a');
assert.equal(builtUrl.searchParams.get('size'), '竖图');
assert.equal(builtUrl.searchParams.get('token'), 'YNAI-demo');
assert.ok(builtUrl.searchParams.get('negative').includes('{{missing arms}},{missing fingers}},{{missing legs}}'));

const card = w.document.querySelector('.generated-image-card');
assert.equal((await task.promise).status, 'failed');
const retry = card.querySelector('.magic-image-retry-btn');
assert.equal(retry?.textContent, '原样重试');
assert.equal(retry.type, 'button');
isConversationBusy.value = true;
retry.click();
assert.equal(requests.length, 1);
isConversationBusy.value = false;
retry.click();
assert.equal(requests.length, 2);
assert.equal(requests[1].fresh, false);
assert.equal(requests[1].requestUrl, requests[0].requestUrl);
assert.equal((await task.promise).status, 'done');
assert.equal(w.RPHubExternal.context(card).message.content, 'image###night, blue sky###');
assert.equal(card.querySelector('.magic-image-retry-btn'), null);

// P2-4: 重抽失败后点「原样重试」必须重放重抽后的 tag 与 fresh=true，且成功后回写消息内容。
failNext = true;
card.querySelector('.generated-image-reroll').click();
await Promise.resolve(); await Promise.resolve();
assert.equal(requests.length, 3);
assert.equal(requests[2].fresh, true);
assert.equal(new URL(requests[2].requestUrl).searchParams.get('tag'), 'blue sky, night');
assert.equal((await task.promise).status, 'failed');
assert.equal(w.RPHubExternal.context(card).message.content, 'image###night, blue sky###');
const rerollRetry = card.querySelector('.magic-image-retry-btn');
assert.ok(rerollRetry, 'failed reroll shows retry button');
rerollRetry.click();
await Promise.resolve(); await Promise.resolve();
assert.equal(requests.length, 4);
assert.equal(requests[3].fresh, true, 'reroll retry keeps fresh=true so fixed image does not shadow it');
assert.equal(requests[3].requestUrl, requests[2].requestUrl, 'reroll retry replays the shuffled request');
assert.equal((await task.promise).status, 'done');
await Promise.resolve();
assert.equal(w.RPHubExternal.context(card).message.content, 'image###blue sky, night###', 'successful reroll retry commits shuffled tags to message');
assert.equal(card.querySelector('.magic-image-retry-btn'), null);
const h3 = w.RPHubExternal.h3Context;
assert.equal(h3.character().avatar, '', 'RP-Hub 2.0.7 SVG defaultAvatar must not leak into H3 character avatar');
worldInfo.value = [
    { comment: ' <b>Harbor</b> ', content: '<p>Fog</p>\n  rolls in.' },
    { enabled: false, content: 'Hidden' },
    { comment: 'Empty', content: '<br>' },
    { content: 'The docks are quiet.' }
];
assert.equal(h3.worldInfo(), 'Harbor：Fog rolls in.\nThe docks are quiet.');
worldInfo.value = [
    { content: 'General lore' },
    { key: 'palace，throne', content: 'Royal court' },
    { keys: ['  harbor ', ''], content: '<b>Foggy pier</b>' },
    { keywords: ' sea; port\n', content: 'Fishing boats' },
    { keys: ['unused'], constant: true, content: 'Permanent rule' },
    { enabled: false, constant: true, content: 'Disabled rule' }
];
assert.equal(h3.worldInfo('HARBOR to the sea'), 'Permanent rule\nFoggy pier\nFishing boats\nGeneral lore');
assert.equal(h3.worldInfo(), 'Permanent rule\nGeneral lore\nRoyal court\nFoggy pier\nFishing boats');
worldInfo.value = Array.from('abcdef', letter => ({ content: letter.repeat(430) }));
assert.equal(h3.worldInfo('harbor'), Array.from('abcdef', letter => letter.repeat(430)).join('\n'));

assert.equal(h3.presets(), null);
assert.equal(h3.presetList(), null);
presets.value = [
    { id: 42, name: 'Style', content: ' Film grain. h3video###\nprivate card\n### ' },
    { name: 'Disabled', enabled: false, content: 'Omit this.' },
    { name: 'H3 视频分镜', enabled: true, content: 'Recursive prompt.' },
    { name: 'Empty', content: 'h3video###remove this###' },
    { content: 'Unlabelled.' }
];
assert.deepEqual(structuredClone(h3.presetList()), [
    { key: '42', name: 'Style', enabled: true, content: 'Film grain.' },
    { key: 'Disabled', name: 'Disabled', enabled: false, content: 'Omit this.' },
    { key: '4', name: '预设 5', enabled: true, content: 'Unlabelled.' }
]);
assert.equal(h3.presets(), '[Style] Film grain.\n\nUnlabelled.');
presets.value = [{ content: 'a'.repeat(6500) }];
assert.equal(h3.presets(), 'a'.repeat(6500));

chatHistory.value = [
    { content: 'Oldest' },
    null,
    { role: 'system', content: 'System instruction' },
    { content: 'Arriving' },
    { content: '  \n ' },
    { role: 'user', content: 'Hello' },
    { role: 'assistant', content: ' Welcome ' },
    { isSelf: true, content: 'Thanks' },
    { content: 'Next' },
    { content: 'Latest' }
];
const latest = h3.history(null, 4);
assert.equal(latest.branchId, 'main');
assert.deepEqual(Array.from(latest.messages, m => m.index), [6, 7, 8, 9]);
assert.equal(latest.total, 7);
assert.equal(latest.hasEarlier, true);
assert.equal(latest.worldInfo, h3.worldInfo());
assert.deepEqual(structuredClone(latest.messages.slice(0, 2)), [
    { index: 6, role: 'assistant', isSelf: false, speaker: 'test', content: ' Welcome ' },
    { index: 7, role: 'user', isSelf: true, speaker: 'Visitor', content: 'Thanks' }
]);
const anchored = h3.history(6, 4);
assert.deepEqual(Array.from(anchored.messages, m => m.index), [3, 5, 6, 7]);
assert.equal(anchored.messages[1].isSelf, true);
assert.equal(anchored.hasEarlier, true);
const older = h3.history(9, 3, 7);
assert.deepEqual(Array.from(older.messages, m => m.index), [3, 5, 6]);
assert.equal(older.hasEarlier, true);
const earliest = h3.history(null, 3, 3);
assert.deepEqual(Array.from(earliest.messages, m => m.index), [0]);
assert.equal(earliest.hasEarlier, false);
currentStoryBranch.value = { id: 'alternate' };
chatHistory.value = [];
const empty = h3.history();
assert.equal(empty.branchId, 'alternate');
assert.equal(empty.messages.length, 0);
// pauseWrites 触发后 flush 必须拒绝上传，防止读档失败后的空白状态覆盖云端。
w.RPHubStorage.pauseWrites();
assert.equal(w.RPHubExternal.status().writesPaused, true);
assert.equal((await w.RPHubExternal.flush()).ok, false);
w.close();
console.log('adapter: real Vue UMD initialization, watcher hooks, timer drain, exact retry and H3 context passed');
