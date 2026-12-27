# RP Hub v4.0.0 · 视频平台设置

打开「H3 视频 → 创作」。已有配置时点「切换 / 修改」。先选密钥的签发平台，再填接口地址和密钥。原有 H3 用户可继续使用原配置。若之前把 RunningHub 地址填进 H3 卡密模式，请改选「RunningHub · 官方 API Key」。

## 接入方法

1. **选择协议**。直连平台可以沿用默认值。自定义地址需要使用公网 HTTPS 域名，保留版本路径，不附带查询参数。请确认域名可信，密钥和生成内容会发送至该地址。
2. **选择视频模型**。有「获取模型」按钮时可读取目录。通用目录也可能包含聊天或图片模型，请只选已开通的视频模型。其他平台可参考候选项或填写服务商给出的完整模型 ID。模型名、任务参数、查询方式和返回格式都需要和所选协议匹配。
3. **确认时长**。多个可用秒数用逗号分隔，例如 `5,10,15`。保存后选横竖屏，在「高级参数与参考音视频」中切换时长。设置秒数不会改变模型本身的限制。
4. **保存**。H3 校验预设，RunningHub 查询账户。其余协议的「保存并使用」只检查配置格式，未验证账户权限。生成会按所选服务计费。

## 中转站怎样选

假设服务商给出的地址是 `https://video.example.com/v1/videos`，根地址可填 `https://video.example.com/v1`。根据服务商的提交示例选下表中的一项。

| 接口文档中的提交方式 | RP 选项 | 传入参数 |
|---|---|---|
| POST /v1/videos，multipart/form-data | 中转站 · /v1/videos | model、prompt、seconds、size，可带首帧文件 |
| POST /v1/videos，application/json | 中转站 · /v1/videos（JSON） | model、prompt、seconds、size |
| POST /v1/video/generations，application/json | New API · /v1/video/generations | model、prompt、duration、width、height，可带 image |

这三种模板需要异步任务号和对应的查询接口。只有聊天接口、只返回同步视频文件或使用自有字段的站点，仍需单独适配。参考 [New API 视频任务](https://docs.newapi.pro/zh/docs/api/ai-model/videos/sora/createvideo) 和 [通用视频接口](https://docs.newapi.pro/zh/docs/api/ai-model/videos/createvideogeneration)。

## 平台和模型范围

下表列的是 RP 已实现的请求方式。每个服务商可能只开放部分地区、模型或参数。未用真实密钥逐个平台验证。

| 选择 | RP 目前支持的输入和注意事项 |
|---|---|
| H3 卡密 | 保留原预设列表、素材上传、生成、查询、取消、超分和归档。具体能力由 H3 服务返回的预设决定。 |
| [RunningHub 中国站](https://www.runninghub.cn/runninghub-api-doc-cn/) | 固定官方地址，填 API Key。MiniMax H3、Seedance 2.5、Seedance 2.5 Flash 支持文字和多模态参考。可灵 3.0、万相 3.0、Vidu Q3 Turbo 仅文字。六种模型均有横竖屏。 |
| [OpenRouter](https://openrouter.ai/docs/guides/overview/multimodal/video-generation) | 可获取视频模型目录并按模型读取时长、比例和首尾帧能力。Veo 可优先在这里查找。 |
| [火山方舟](https://docs.volcengine.com/docs/ark/create-video-generation-task-api) | 填 Seedance 模型 ID 或 ep- 开头的推理接入点，支持文字和首尾帧。 |
| [百炼万相](https://help.aliyun.com/zh/model-studio/image-to-video-general-api-reference) 和 [可灵](https://help.aliyun.com/zh/model-studio/kling-video-generation-api-reference/) | 百炼 Key 和对应地域地址。万相 t2v 用文字，i2v 需首帧。可灵走百炼文生视频，也可选 RunningHub 或 fal 的可灵模型。未接入可灵原厂密钥。 |
| [MiniMax 官方](https://platform.minimax.io/docs/api-reference/video-generation-v2-create) | H3 V2 接口，文字或首尾帧，默认 768P。与原 H3 卡密模式分别使用。 |
| [硅基流动](https://docs.siliconflow.cn/docs/userguide/capabilities/video) | 视频提交和查询协议，按 MiniMax H3 文生视频参数发送。可读取模型目录。 |
| [Vidu](https://platform.vidu.com/) | 文生或单张首帧，按有无参考图切换任务接口。 |
| [PixVerse](https://docs.platform.pixverse.ai/start-here-2394989m0) | 文生视频，默认 720p。 |
| [腾讯云混元](https://cloud.tencent.com/document/api/1616/126160) | 固定官方签名接口和任务类型，填写 SecretId:SecretKey 及地域。文字最多 200 字，时长和比例由平台决定。 |
| [Runway](https://docs.dev.runwayml.com/api/) | Gen-4.5 支持文字或首帧，Gen-4 Turbo 需首帧。 |
| [Luma](https://docs.lumalabs.ai/docs/video-generation) | 文生或首尾帧。图片只接受公开 HTTPS 链接。 |
| [Grok Imagine](https://docs.x.ai/developers/model-capabilities/video/generation) | 文生或单张首帧，搭配 /v1/videos/generations 接口。 |
| [Google Gemini](https://aistudio.google.com/docs/omni) | Omni 的 Interactions 文生视频任务，读取内嵌视频。 |
| [fal.ai](https://fal.ai/docs/api-reference/inference-api) 和 [WaveSpeedAI](https://wavespeed.ai/docs/rest-api) | 填完整模型路径。适配接受 prompt、duration、aspect_ratio 的文生视频模型。 |
| [Replicate](https://replicate.com/docs/topics/predictions/create-a-prediction/) | 以 owner/model 填官方模型，按 Seedance 格式提交文字或首帧。 |

## 使用限制

- 新平台有首帧功能时，本地参考图上限为每张 4 MB，接受 JPG、PNG、WebP。Luma 使用公开链接。原 H3 与 RunningHub 沿用原上传规则。
- 长片沿用原后台，每段需支持 15 秒或 30 秒。纯文字模型请关闭接拍并移除图片。只支持更短时长的模型请使用「创作」。
- 配置通过当前浏览器的 HttpOnly Cookie 保存，每种接入方式保存最近一份。新增平台更换地址需重新填写密钥。原 H3 在切换镜像时可沿用本地卡密，请先确认新地址可信。要继续查询未归档任务，请切回原平台、地址、模型和密钥。「清除」会移除本浏览器全部视频配置。
- 第三方任务在 RP 中删除仅移除本站记录和归档。超时后请先核对平台订单，避免重复扣费。绑定 RP_SYNC_R2 可持久保存提交记录及超长任务号映射，未绑定时这两项仅在当前 Worker 实例暂存。建议及时下载或归档成片。
