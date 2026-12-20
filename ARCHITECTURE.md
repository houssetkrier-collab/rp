# 架构文档（ARCHITECTURE）

面向维护者：适配脚本链与契约、同步协议、测试体系与维护约定。

## 1. 设计前提

- **个人单用户**：同步是整体替换语义，不为并发设计任何机制；多标签页靠一把 Web Locks 互斥锁串行化全部同步操作。
- **国内高延迟**：一切协议决策向"更少请求、更少字节"倾斜——分片 gzip 内容寻址、无变化零请求、增量只动受影响的桶。
- **Cloudflare 免费版**：分片正文永远由 Worker 把 `request.body` 流式直通 R2（FixedLengthStream + 条件写），不进 isolate 内存聚合。
- **作者前端会变**：应对手段是更新一个外部可执行脚本（第 2 节），不是自动探测魔法。
- **正文直通、计算给浏览器**：差分/分片/gzip 全部在客户端完成，Worker 只做校验与转发。

## 2. 适配脚本链（核心）

### 2.1 脚本链

```
1. 外部适配脚本   ← page/config.json 的 adapter.externalUrl（env RPHUB_ADAPTER_URL 可覆盖）
2. 部署兜底脚本   ← page/adapter/rp-hub-v2.js（开箱即用）
3. R2 last-good   ← rp-adapter/last-good-script-v2.js（最近一次验证通过的副本）
→ 全部失败：主页仍注入协议内核、变更追踪与 H3 视频入口，同步/图片显式报错
```

- 外部脚本必定优先：Worker 拉取（10s 超时、512KiB 上限、成功缓存 30s/失败 5s、按源 URL 键控），经 ASSETS 内联注入主页。**作者改版后的维护动作只有一个**：写新脚本 → 传到外部源，刷新即生效。
- 轻校验：非空、大小上限、含契约标记 `RPHubExternal`。可执行代码不做字段级 schema 校验——任何字段级校验都是新的一票否决点。
- **注入只在主页**（`/` 与 `/character`、`/novel` 等工坊页不注入）：作者把角色工坊拆成了独立页，那边没有聊天数据可同步。
- 旧版契约 v1 脚本 `page/adapter/rp-hub.js` 是旧版部署的外部脚本源存档：仓库与本地正本均保留（新代码零引用、部署清单不含），勿从仓库删除——配置了 raw 地址的旧部署会断供。

### 2.2 稳定契约：window.RPHubExternal v2

| 成员 | 语义 |
|---|---|
| `version` | 常量 `2`；不符按未适配处理 |
| `flush()` | 作者内存数据落盘；`{ok:true}` 或 `{ok:false,reason}`，不 throw |
| `context(card)` | 图片卡上下文（角色/分支/消息/自动生图开关/密钥/忙碌）；探测不到返回 `null` |
| `describeCard(card)` | 槽位 `{messageIndex, occurrenceIndex}` |
| `register(name, handler)` | `image-request` / `character-deleted` 回调；返回解绑函数 |
| `imageKey()` | 生图密钥 |
| `capabilities()` / `status()` | 逐能力健康度 + missing 列表 / 诊断摘要 |
| `installUi()` | 同步按钮、图片管理入口、固定生图开关、YNAI 下拉、滚动按钮 |

### 2.3 与作者真实代码的对接事实（2026-12 实测）

- 作者存储层：`window.RPHubStorage = Object.freeze({...})`，方法为内联箭头函数直连 dbWrite/dbGet；适配层经 `defineProperty` 拦截赋值并包装（冻结原对象不可写，包装出的是新对象）。app.js 在 data-services.js 之后装载，解构到的已是包装版。
- 写入追踪包装：`setStoredValue / deleteStoredValue / setScopedStoredValue / deleteScopedStoredValue / setStoredValues / prepareListSave / saveUsageRecord / pauseWrites`（作者 2026-12 改版将聊天与经典记忆切换为 `prepareListSave` 分块增量写入，将批量设置切换为 `setStoredValues`，将 Token 用量切换为 `saveUsageRecord`，读档失败时调用 `pauseWrites`；全部必须一并包装，否则新写入或读档失败停写不进 flush 等待与拒绝对照）。
- **角色删除钩子**：作者删除角色时对 `CHARACTER_SCOPED_STORAGE_NAMES = ['chat','classic_memories','branches']` 的每个作用域名调用 `deleteScopedStoredValue(name, id)`，id 含裸角色 uuid 与分支 scopeId。适配层在 `name === 'branches'` 时触发 `character-deleted(id)`；分支 scopeId 传入属无害空操作（不匹配任何记录键）。
- 保存 watcher 标记：`_memorySettingsSaveTimer / debouncedCharacterSave / debouncedSave / scheduleChatHistorySave`，均存于 app.js；适配层经包装 `Vue.watch` 按函数文本捕获。
- **图片卡（2026-12 作者改版）**：作者从 `data-image-request`（完整 `/generate?...` URL）改为 `data-image-tag`（仅 tag）+ 异步任务 API（`/api/jobs`）。适配层按 `ANCHORS.card` 匹配 `data-image-tag`，用 tag + 当前 `settings` 经 `imageRequestUrl()` 合成同源 `/api/rp-image?...`，继续走 Worker 旧 `/generate`（或自定义 GPT Image / Seedream / YNAI 渠道）与 R2 固定记录；因此不会获得作者新 job API 的排队/进度百分比，重掷与原样重试仍由适配层拦截并刷新 tag。
- 写新脚本的规范：锚点全集中在头部 `ANCHORS`；UI 安装经 MutationObserver + reconcile，每步独立容错；**flush 无法确认作者保存完成必须拒绝**；上下文探测失败返回 null（图片退化、同步不受影响）。
- 作者自己的 cloud-backup（键控式云端备份）与本项目并存不冲突。

注入顺序为 core.js → client.js（事务日志/写屏障）→ 适配脚本（内联）→ images.js → sync.js → h3-video.js。最后三个脚本使用 defer。

## 3. 同步协议 v2（`rp-sync/v2/`）

### 3.1 布局与根清单

```
rp-sync/v2/manifest.json        全量根清单（JSON，customMetadata.history 指向当前不可变历史文件，单次 CAS 原子发布）
rp-sync/v2/history/<sha256>.json 不可变历史清单与回收围栏（保留最近 2 版，旧版 history.json 仅作只读兼容回退）
rp-sync/v2/packs/<sha256>.bin   gzip 后内容寻址分片（customMetadata.entries = 记录数）
```

```json
{ "format": "rp-sync-manifest-v2", "version": 3, "updatedAt": 1730000000000,
  "compression": "gzip", "totalBytes": 980, "entryCount": 24, "checksum": "<hex64>",
  "packs": [{ "bucket": "source:<sha256>", "checksum": "<hex64>", "length": 101, "entries": 3 }] }
```

**canonical 校验和源（Worker 与 core.js 逐字双写，parity 测试断言）**：

```js
JSON.stringify([FORMAT, m.compression, m.totalBytes, m.entryCount,
  m.packs.map(p => [p.bucket, p.checksum, p.length, p.entries])])
```

- checksum 只覆盖内容（不含 version/updatedAt）：无变化上传靠它 1 个 status 判等；version 单调递增 + CAS etag 防过期覆盖。
- 上限：快照 2GiB、4096 分片、单片 gzip 6MiB（原始 4MiB）、512 条。`entries` 允许 0：单条记录超分片缓冲时先落纯字节填充片，记录跨片拼接，恢复按行重组。

### 3.2 源分片布局（客户端，与旧实现的差别）

快照不是"全库按桶切块"，而是**按源组织**：

```
localStorage            → 全部应用键值一组
header:<db>             → 数据库头（版本/store 定义）
bucket:<db>/<store>/<0..63> → 每个对象存储固定 64 桶（FNV-1a(canonical(key)) % 64）
footer:<db>/<store>     → storeEnd 标记
end:<db>                → databaseEnd 标记
```

- 每个源独立 4MiB 缓冲分片；**未变化分片凭原始内容摘要跳过压缩**（rawHashes 与上次对比），改一条记录只重压所在桶。
- 小记录库不再爆分片数：5000 条小记录 67 片（逐记录布局会 5000+ 片撞 4096 上限）；300MiB 库 129 片。
- 恢复端按 header → bucket → footer → end 顺序逐行校验（键序、内联键一致、无重复、跨桶不串），两遍语义：validateOnly 全量校验 → 写冻结标记（其他标签页被 client.js 拦截写入+遮罩）→ 写屏障 → 第二遍应用 → 清派生索引。
- 变更日志水位（journal 自增主键）随快照同一事务持久化：后台准备只扫水位之后的新事件，成本恒定；上传成功 acknowledge 合并水位。索引失效（layout/epoch/库集变化）自动全量重建自愈。

### 3.3 端点

| 端点 | 方法 | 语义 |
|---|---|---|
| `/api/rp-sync` | POST | JSON 动作：`auth-status` / `status`（附 `history` 摘要）/ `commit` / `rollback` / `sweep` |
| `/api/rp-sync/pack` | PUT | 上传一片（sha256 条件写、FixedLengthStream 定长直通、幂等 204） |
| `/api/rp-sync/pack?c=` | GET | 下载一片（边缘 Cache API，immutable，需密码头） |
| `/api/rp-storage` | GET | 汇总 `RP_SYNC_R2` 空间占用（`sync` / `images` / `videos` 拆分与 10GiB 配额占比，60s 内存缓存，需密码头） |

认证：`RP_SYNC_PASSWORD` 设置后所有同步端点与图库管理端点要求 `x-rp-sync-password` 头。图库页面里图片经 fetch+blob 读取，密码不进 URL。

### 3.4 上传流程（客户端）

1. `RPHubExternal.flush()`（作者保存链路）→ `RPH_MAGIC_FLUSH_IMAGES`（图片记录落盘）→ 写屏障。
2. buildSnapshot 增量准备；status 与准备并行不了的部分省略——准备完成后本地算根校验和。
3. **无变化快速通道**（仅自动保存）：journal 已全部确认 + 未过 1 小时验证间隔 ⇒ 零网络直接 acknowledge。
4. status 判等 ⇒ "已是最新"；若云端 `entryCount >= 50` 且本地为空（`<= 10`）或条目与字节均暴跌至云端 40% 以下，自动保存熔断拦截并引导恢复，手动上传须明确确认（或 `force: true`）后才放行；否则并发 6 路 PUT 缺失分片 → commit（先写不可变历史与回收围栏再单次 CAS 发布根清单，保留最近 2 版；回收旧分片受围栏保护防并发复用误删，版本单调 + 缺包 409 带回 missing 补传，最多 3 轮；回滚支持带 `checksum` 幂等重试并在本地未恢复前暂停自动保存）。
5. commit 响应带 `reclaimed`：>0 或距上次清扫满一天 ⇒ sweep 兜底（清中断上传的孤儿分片与过期未引用历史文件，1 小时宽限；跳过当前与历史仍引用的分片）。
6. 本地分片缓存按新根修剪；acknowledge 水位。

### 3.5 多标签页与崩溃安全

- `navigator.locks.request('rp-sync-v2')` 串行化 prepare/upload/restore——快照从生成到确认期间不被并发修改。
- 恢复冻结：`rp_sync_restore_active` + epoch 双标记，client.js 在事务与 Storage 层直接抛错拦截写入，并显示遮罩。
- 触库写屏障：恢复前对每个库发起一次 readwrite 事务，确保在飞事务全部落盘再取水位。
- 后台准备低占空比（工作 6ms → 让出 8ms），上传路径全速；页面隐藏自动暂停。

## 4. 图片模块

- R2 键：`rp-images/characters/<角色名>/<签名sha256>`（缩略图 `thumbs/`、墓碑 `_deleted/`）。签名 provider 恒 `sta1n`——ynai/sta1n 共享内容寻址缓存，历史键稳定；参数表与默认值在 Worker 与 images.js 双写，parity 测试断言。
- 生图只接受 POST（GET/HEAD 只读或 404，爬虫不扣费）；24MiB/16MiB/2MiB 有界读取；墓碑优先（删除后旧链接返回占位 SVG）。
- 两阶段删除：先墓碑后台清理；每批 ≤15 目标（免费版 50 子请求上限内），清空角色游标续传。墓碑不参与分片回收。
- **聊天卡片恒显原图**（懒加载 IntersectionObserver），生图失败卡片提供不改 tag 的「原样重试」；图库页自带按需缩略图回填（480px WebP，并发 3）、角色快捷定位、查看器原图下载与一键带图跳首页 H3 拍视频，与聊天互不影响。
- ynai 端点只认 `page/config.json`，缺失时显式 503。

### H3 视频

- 首页加载独立的 `h3-video.js`（v2.0），彻底移除悬浮球：侧边导航「H3 视频」与 DOM 锚点统一由 `rp-hub-v2.js` 治理并接受 `tests/author.mjs` 审计；Shadow DOM 抽屉跟随 `html[data-app-theme]` 与 `rphub-theme-change` 同步浅/深双主题，并在全站锁屏（`.rp-sync-lock`）期间禁止呼出；访问首页附带 `?vanilla=1` 时跳过全部魔改扩展注入（保留 CDN 改写且不动用户数据），作为原作者更新兼容逃生阀；支持通过 `/#h3Image=...&h3Char=...`（纯前端 Fragment，不随代理发往上游源站，且解锁后自动续接）承接图库页直传参考图、创作台内直选 R2 角色图库、成片当前帧/尾帧 `<canvas>` 抽帧续拍（单条续拍承接上一幕状态），以及后台任务完成/失败轻量浮窗通知。
- 支持双轨分镜：`rp-hub-v2.js` 暴露 `h3Preset` 对接 RP-Hub 原生「预设管理」（`H3 视频分镜` 默认关闭，开启后高光时输出轻量 `h3video###...###` 原生卡片，主按钮先进工作台确认）以及 `h3Context`（含 `history()`、按对话关键词优先触发的 `worldInfo(contextText)`（≤2,000 字）与自动剔除 `H3 视频分镜` 的 `presets()`，无适配器时回退 DOM 扫描）；工作台 AI 编译器全量采用电影级实拍英文六区块导演协议（含 `<Subject N>` 与 `@图片N` 人物/视角映射、`<d>[Chinese]台词</d>`、15s 单段 / 30s `---------` 双段及 60–120s 逐 Part 接力与可选中文大纲），支持状态栏视觉锚点提炼、分辨率与画幅统一、自定义追加导演指令、可选附带 RP-Hub 启用预设、`finish_reason` 截断告警与一键续写、推理模型 `temperature` 省略与 `max_tokens` 可选配置、最近一次真实请求调试台（脱敏展示 `messages`/耗时/`finish_reason`/Token 用量）、可选单次多模态看图分镜、以及经 `rp_hub_h3_visual_profiles_v1` 自动纳入 `sync.js` 云同步的角色视觉档案与三视图/多形态图库槽位。
- `/__h3/api/*` 与 `/__h3/media/*` 统一受 `H3_ACCESS_TOKEN || RP_SYNC_PASSWORD` 保护（支持 30 天 `__h3_auth` HttpOnly Cookie 静默衔接）。写请求严格校验同源或浏览器原生 `Sec-Fetch-Site: same-origin`。前端通过 `POST/DELETE /__h3/api/config` 提交自定义公网 HTTPS 接口地址与卡密，实时调 `/presets` 验真后仅写入当前浏览器 `__h3_base`/`__h3_card` HttpOnly Cookie（环境变量 `H3_BASE_URL`/`H3_CARD_CODE` 作兜底），`/presets` 具备 60s 内存缓存；另提供受口令与 SSRF 防护的 `POST /__h3/api/chat-proxy` 供分镜编译器按需经服务端转发以规避浏览器 CORS 限制（严禁向外转发服务端密钥与自环/内网地址）。
- 复用 `RP_SYNC_R2`，键位于 `rp-h3/jobs/<id>/`（含 `video.mp4`、`poster.webp`、`meta.json`、`ctx.json`、`deleted`；`meta.json` 保存 ≤16,000 字符完整导演提示词，单对象读取上限 64 KiB）。`/__h3/api/library` 单次 prefix 扫描同步过滤墓碑并统计 `totalVideoBytes`、`totalsTruncated` 与可用角色列表，支持游标分页（`cursor`/`limit`）、按 `character` 筛选与脱敏后的关键词 `q` 搜索；`POST /__h3/api/jobs/batch-delete` 支持每批 ≤12 条批量删除。

## 5. 测试

```text
npm test          # 协议、Worker、前端、H3、锚点和部署器回归
npm run scale     # 300MiB 规模（RP_MIB 可调）
npm run serve     # 本地验收服务器；RP_FIXTURE=1 时作者源站=真实作者线上版 fixture
npm run lint      # ESLint 死代码门禁
```

| 文件 | 覆盖 |
|---|---|
| `tests/parity.mjs` | Worker↔core.js 协议双写（布局/校验和源/限额）、图片参数表、密码键、资产清单、契约版本 |
| `tests/worker.mjs` | 鉴权、缺包 409、条件写、长度不符、提交幂等、缓存鉴权、墓碑、删除故障、HEAD 透传、注入完整性、CDN 改写（主页+工坊页）与白名单 |
| `tests/client.mjs` | 事务日志原子性、中止不留脏、水位确认、恢复冻结 |
| `tests/adapter.mjs` | 真实 Vue UMD 初始化、4 个保存标记捕获、防抖定时器排空、flush |
| `tests/sync.mjs` | 全量建索引、重复准备稳定、单桶增量、分片缓存校验、长会话追加 |
| `tests/images.mjs` | 禁止生图语义、固定记录、已有图保留、角色删除清理 |
| `tests/roundtrip.mjs` | 上传→无变化零请求→恢复字节级→本地清理→预设保留 |
| `tests/author.mjs` | **真实作者线上版锚点审计**：适配层 ANCHORS 单源提取，逐项在 fixture 中核对 |
| `tests/gallery.mjs` | 真实 gallery.html+js 端到端：认证门、分组限量渲染、搜索、查看器翻页、乐观删除、15/批分块 |
| `tests/scale.mjs` | 300MiB：分片数、耗时、无变化零压缩、增量 |
| `tests/serve.mjs` | 真实浏览器验收服务器（内存 R2）；`RP_FIXTURE=1` 切换真实作者 fixture |
| `tests/h3-video.mjs` | H3 鉴权、上传、任务、R2 持久化与 Range，以及抽屉、同源参考图和直连聊天模型 |
| `deployer/test-*.mjs` | blake3 官方向量 + 部署全流程（multipart 形状、isMod 校验、重试、更新拒绝非魔改版）；已并入 `npm test` 链 |

测试基建：`tests/platform.mjs`（内存 R2 桶——含定长流与条件写拒绝语义、Cache、FixedLengthStream、HTMLRewriter 桩）。

## 6. 维护约定

- Worker 单文件、无构建、无 import/顶层 await；代理超时 = 8s 响应头 + 30s 正文空闲（bodyIdleGuard，proxy 与 /cdn/ 共用），慢线路长正文不断流。
- `page/` 包含 12 个部署文件及旧版契约存档 `adapter/rp-hub.js`。手动部署上传这 12 个文件。
- Worker 里的静态资产分支（`/core.js` 等直供）生产环境不可达——`_routes.json` 已把这些路径排除给 Pages 静态服务 + `_headers`；该分支仅供本地测试（tests 仿真 ASSETS 无 _routes 概念）与 _routes 配错时的兜底。
- CDN 兜底（`/cdn/<主机>/<路径>`）：白名单 `cdn.jsdelivr.net`/`unpkg.com`/`cdn.tailwindcss.com`（TTL 24h/24h/5min），三个 HTML 入口（/、/character、/novel）的 script src 与 stylesheet href 一律改写为同源路径——作者页硬编码境外 CDN，jsdelivr 在部分网络间歇 RST 会杀死 Vue 挂载（白屏）。注入（core/client/adapter/images/sync）仍只发生在主页。新增作者 CDN 依赖时在 `CDN_HOSTS` 表加一行即可。
- 改同步协议必须同时改 `page/_worker.js` 与 `page/core.js`，跑 `npm test`（parity 会拦双写漂移）；往 `page/` 增删部署文件必须同步 `deployer/worker.js` 的 ASSETS 清单（parity 第 7 节双向锁死）。
- 改适配层：锚点变化只改 `ANCHORS` 并跑 `npm test`（author 审计逐项核对 fixture）；契约变化必须升 `version` 并同步系统侧。
- 作者改版维护流程：`curl` 拉新版 → 覆盖 `tests/fixtures/author/` → `npm test` → 按失活项改 ANCHORS → 新脚本传外部源。fixture 是作者代码的本地快照，因版权不入公开仓库（.gitignore 已排除），换机器需重新拉取。
- 不推送 GitHub（除非明确要求）；不删除线上 R2 数据。
- 免费版上限优先于美观：禁止把全量分片聚合进单次 Worker 内存（根清单除外，≤1MiB 有界读取）。
