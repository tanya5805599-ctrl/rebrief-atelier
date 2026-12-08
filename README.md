# Rebrief · 品牌物料设计工作台（Python 本地版）

围绕同一份项目 Brief，组织**品牌资料 → 设计依据 → 物料创作 → 反馈迭代 → 版本档案**。首页恢复创作工作台，提供品牌海报、社交媒体、名片、折页、视觉规范板、横幅六种载体，并保留包装与文创方向。

使用 Python 独立启动，不需要 ChatGPT 账号、原对话、Node.js 或 Streamlit。图像生成与对话使用个人 API，未配置时可使用模板预览和本地资料检索。

资料库支持批量导入 TXT / Markdown、原文检索与出处定位；创作区可将检索片段附到生图请求，保存生成版本时保留引用快照。反馈、澄清、任务与连续协作档案仍然可用。

「灵感素材库」提供品牌方或制作方公开发布的 AI 广告案例。联网查看作品图、制作说明和出处。「设计资料库」内的「收录品牌案例摘录」会把案例英文短引、制作方法和编辑观察加入当前项目，供后续检索。

「品牌视频」页可以保存分镜、关联设计版本并导出创作单。使用 Google Gemini 的同学可以在终端读取这份创作单，生成 MP4。页面中的 CloseAI / Veo 预设仍处于创作准备阶段。[运行视频示例](#gemini-video)

## 直接启动

1. 安装 [Python](https://www.python.org/downloads/) **3.10 或以上版本**。Windows 安装时勾选 `Add python.exe to PATH`。
2. 完整解压本文件夹。
3. 双击 `start-macos.command`（Mac）或 `start-windows.cmd`（Windows）。Linux 运行 `sh start-linux.sh`。
4. 浏览器打开 **http://127.0.0.1:8502/**，保持启动的终端窗口打开。按 `Ctrl+C` 停止。

也可以在项目文件夹中打开终端：

Mac / Linux：

```bash
python3 server.py
```

Windows：

```bat
py -3 server.py
```

如果你使用 Conda，且 `python --version` 不低于 3.10，也可以运行 `python server.py`。

**正常使用不需要运行 pip install 或 npm install。** 三维引擎已随包提供。不要通过双击 `public/index.html` 或 `python -m http.server` 代替上述命令：它们不会启动工作台的 API 后端。

## 先完成一组品牌物料

1. 在「品牌工作台」选择载体，进入「物料创作」。风格、品牌、标题与辅助文案独立调整；模板明确标记为概念预览。
2. 到「设计资料库」批量导入自己的 TXT / Markdown 原文，或粘贴规范并填写出处。支持直接检索，返回最多 5 个连续原文片段、来源、行号。
3. 在创作区点击「检索本次设计依据」，核对出处。有效引用随下一次生图提交；更改设定、Brief 或资料后须重新检索，避免沿用过期依据。
4. 连接图像 API 后主动生成图像。图像与提示词、原文引用快照保存在版本中。模板 SVG 可单独导出，AI 图像属于概念图，仍需专业排版与生产文件深化。
5. 从「反馈与改稿」继续处理意见，在「版本档案」与「协作档案」复盘。视频页目前提供创作单，不代表已连接生成服务。

初始 7 份资料是明确标记的虚构 AETHER 教学示例；扩大的是导入容量与检索能力，不声称内置了 200 份真实设计案例。批量上传仅支持文本，不解析 PDF、扫描件或图像，也不自动抓取来源网址。

<a id="gemini-video"></a>

## 从品牌分镜生成视频预览

以虚构护理品牌 AETHER 为例，设计师希望回应「包装颜色太冷」的反馈。样例用六秒呈现三个画面：暖光扫过纸盒压纹，镜头拉远露出护理瓶，最后定格品牌名称。[查看分镜](examples/aether-video.md) · [查看脚本](examples/gemini_video.py)

**先在本机检查分镜。** 在包含 `server.py` 的项目目录运行以下命令。终端将显示准备发送的提示词、模型、画幅、时长和分辨率。这一步无需 Key 或额外安装。

```bash
python3 examples/gemini_video.py
```

要使用自己的方案，在工作台「品牌视频」填好分镜，点击「导出视频创作单」。把下载的 Markdown 路径作为参数。Mac 示例：

```bash
python3 examples/gemini_video.py "$HOME/Downloads/rebrief-brand-video.md"
```

**确认分镜后生成 MP4。** 使用 Python 3.11 或以上版本，在已开通 Gemini API 付费层的 Google 项目创建 Key。在 Mac 终端依次执行以下命令。`read` 运行后粘贴自己的 Google Key 并按回车，终端会隐藏输入。已设置 `GEMINI_API_KEY` 的同学可跳过读取密钥的两行。

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -U google-genai
read -rs GEMINI_API_KEY
export GEMINI_API_KEY
python examples/gemini_video.py --generate
open outputs/brand-preview.mp4
```

最后两行会生成并打开 AETHER 样例短片。要生成自己的方案，可将生成命令换成下面这行。脚本按创作单提交画幅和时长，使用 720p 输出。参考版本仅留作项目记录，当前示例发送文字。每次提交按 Google 项目费率计费。

```bash
python examples/gemini_video.py "$HOME/Downloads/rebrief-brand-video.md" --generate --output outputs/my-preview.mp4
```

课堂提交时，将使用的创作单、实际生成的 MP4 和播放检查结果放在一起。分镜预览与模拟返回的验证记录见 [docs/python-verification.md](docs/python-verification.md)。

[Google 视频接口](https://aistudio.google.com/docs/omni) · [模型价格](https://aistudio.google.com/docs/pricing#gemini-omni-1.2-flash)

## 先跑通一个反馈案例

1. 进入「设计资料库」，检查或添加自己的 Brief、规范和参考原文。新工作空间包含 7 份明确标记的 AETHER 教学资料；旧工作空间可手动添加，不覆盖原项目。
2. 在「反馈与改稿」填写反馈，也可以点「填入反馈示例」。先点「先检索资料（无需 Key）」，检查来源、原文和行号。
3. 按下节连接对话 API，再点「检索并分析反馈」。模型将结合 Brief 和检索片段拟定问题及任务。
4. 如有澄清问题，完整回答后点「提交回答，更新修改计划」。计划无待澄清问题后，选择任务、编辑标题与验收条件，再确认加入当前项目。
5. 从「分析档案」回看本轮记录。任务保留原话、修改对象、理由、验收条件和原文引用；完整数据随工作空间 JSON 备份。

完整示例见 [docs/demo-walkthrough.md](docs/demo-walkthrough.md)，课程功能选型与实现说明见 [docs/agent-flow.md](docs/agent-flow.md)。当前分析只读取文字，不自动判断版本图片。

## 连续迭代与协作档案

左侧「协作档案」集中保存反馈轮次与通用 Agent 操作。可以展开实际工具输入和返回结果，查看当时的 Brief、原话、澄清回答与资料片段，并导出本轮 JSON 或 Markdown 复盘。

- **连续反馈**：从档案点击「新增下一轮反馈」，保留父轮关联，并把上一轮摘要和任务状态提供给下一轮分析。不会自动调用 API。
- **版本关联**：原版本与成果版本分别记录。可手动关联同一项目的已有成果；也可在已确认计划上点击「按此计划继续创作」，页面显示关联提示，之后保存的新版本会归入该计划。图像生成按发起时的计划关联，避免等待期间改变上下文导致串轮。
- **工具结果**：通用 Agent 保存实际调用参数和返回结果，包括真实创建的任务编号、检索片段及生成版本编号。长输入或输出会明确标为截断，图片和三维二进制数据保存在版本中，不复制到日志。
- **刷新恢复**：保存已完成工具结果的对话检查点。刷新后恢复对话与档案，但不会自动重发请求或重放工具；上次尚未记录完成的运行标为「上次中断」。API Key 仍需重新填写。
- **失败与取消**：保留原始输入和已经返回的工具结果；不将失败操作伪装成成功。重试由用户主动点击。
- **人工验收**：关联成果不会自动把任务标为完成。设计师勾选任务完成时，记录会明确标为人工确认。

数据属于当前浏览器的项目空间，随「设置与数据」的 JSON 一起导入导出。仅保存观察到的模型回复与工具行为，不保存模型内部思考。Key、认证头和连接配置不进入执行记录。

当前保留上限为 60 轮反馈 / 检索、40 轮 Agent 记录；每轮最近 60 个执行事件。输入、输出和可恢复对话也有体积限制，页面与导出中标明截断情况。普通运行仍只需 Python。

## 可选：本地 Embedding 检索

默认 BM25 是无需额外模型的文字检索基线，不能将它描述为已启用神经网络 Embedding。若需要演示本地向量检索，可使用 [BAAI/bge-small-zh-v1.5](https://huggingface.co/BAAI/bge-small-zh-v1.5)：

```bash
python3 -m pip install -r requirements-rag.txt
python3 scripts/download_embedding.py
```

下载需要联网，模型权重不会进入 GitHub 仓库。安装完成后，Mac / Linux 在根目录运行：

```bash
REBRIEF_EMBEDDING_MODEL="$PWD/models/bge-small-zh-v1.5" python3 server.py
```

Windows PowerShell：

```powershell
$env:REBRIEF_EMBEDDING_MODEL=(Resolve-Path .\models\bge-small-zh-v1.5).Path
py -3 server.py
```

重启后在反馈工作台选择「本地 Embedding」。服务器只从该本地目录加载，不在启动时自动下载；缺少依赖或加载失败会明确报错，不会把 BM25 伪装成向量检索。

文字原文在浏览器保存，每次请求只提供当前项目资料。Python 进程在内存中缓存最近两套文字索引以支持重复检索，资料改变后重建，服务器重启清除；不写入磁盘。当前支持 TXT / Markdown / 粘贴正文，不解析 PDF、网页或图像。每个项目最多 200 份、200 万字符，每份最多 64000 字符；整个工作空间最多 1000 份、400 万字符；每次最多返回 5 个片段。示例资料为虚构课堂素材，可用真实资料替换。

## 填自己的 API

页面左侧「API 连接」→「对话模型」：

| 字段 | 内容 |
| --- | --- |
| Base URL | `https://api.openai-proxy.org/v1`（CloseAI） |
| 模型名称 | 从你自己的 CloseAI 模型列表复制实际可用名称 |
| API Key | 你购买的 Key |

先测试连接，再进行对话。Agent 使用 Chat Completions 的 `tools` 协议；模型需要支持此能力。Responses 专用模型需要另外适配，不能只改模型名称。

图像服务单独设置，需要支持 `/images/generations`。真实照片转三维使用独立 Meshy Key；CloseAI 的对话 Key 不替代 Meshy 权限。Meshy 请求保留原版协议；服务端模型名称与参数会随供应商更新，需要以账号权限和服务文档为准。

Key 仅存在当前页面会话和相应请求内，不写入源码、项目备份或磁盘，刷新后需要重新填写。网页打开时不会自动调用付费模型。点击连接测试会调用一次模型，按服务规则计费。

## 功能与网络

| 功能 | 是否需要 API |
| --- | --- |
| 项目、Brief、任务、参考素材、评审、版本对比与 JSON 备份 | 不需要 |
| 设计资料管理、本地 BM25 检索与原文引用 | 不需要 |
| 本地向量检索 | 可选本地 Embedding 模型，无需对话 Key |
| 反馈理解、澄清问题与修改计划 | 对话 API |
| 包装 / 文创参数预览、SVG 导出 | 不需要 |
| 摄像头采集、轮廓拉伸、旋转成型、三维编辑、材质、GLB / OBJ 导出 | 不需要 |
| 对话、设计建议、Agent 工具调用 | 对话 API |
| AI 效果图 | 图像 API |
| 从创作单生成视频预览（终端示例） | Google Gemini API；检查分镜可离线运行 |
| 真实照片转三维模型 | Meshy API |

基础工具在本机运行。AI 调用、外部参考链接，以及部分浏览器语音识别需要联网。摄像头和麦克风取决于浏览器权限。轮廓建模是概念近似，刚体模拟采用包围盒碰撞，不能代替精确扫描或工程验证。

取消等待会中断本地正在进行的上游连接；已经提交的生成任务可能仍在供应商服务器执行并计费。Meshy 异步任务可以重新查询。

## 搬迁原站项目

原站「设置与数据」→「导出 JSON 备份」；Python 本地版同一位置 →「导入 JSON 备份」。导入会替换本地工作空间，有本地内容时先备份。

原站和本机的数据分别属于各自浏览器来源，不会随源码自动迁移。本包是干净的示例空间。数据保存在浏览器 IndexedDB，请固定使用 `http://127.0.0.1:8502/`；换浏览器、端口、改用 `localhost` 或清理浏览器数据都会影响看到的项目。

之前的 Node 本地版和这个 Python 版如果使用**同一浏览器、同一完整地址**，会使用同一个浏览器存储。更换版本前仍建议导出备份。两个服务器不能同时占用 8502 端口，先关闭旧服务器。

## 上传到 GitHub，提交给老师

1. 解压下载的代码包，打开包含 `server.py` 和 `public/` 的文件夹。
2. 在 GitHub 新建一个空仓库，名为 `rebrief-atelier`。在仓库首页点 **uploading an existing file**，拖入刚才文件夹里的源文件和子目录，填写提交说明并提交。Mac 可按 `⌘ + Shift + .` 显示包内的 `.gitignore`。已有仓库从 **Add file → Upload files** 进入。
3. 检查仓库首页能直接看到 `server.py`、`public/` 和这份 README。把该仓库的网址交给老师。若选择私有仓库，请邀请老师的 GitHub 账号。

老师可以点 **Code → Download ZIP**，完整解压，在包含 `server.py` 的目录运行 `python3 server.py`（Windows 使用 `py -3 server.py`）。打开 [本地工作台](http://127.0.0.1:8502/)，按需在页面上配置自己的 API Key。GitHub Pages 提供静态托管，这套工作台的 API 由本机 Python 服务处理。

逐步操作与后续更新方式见 [GitHub 上传指南](GITHUB_UPLOAD.md)。

## 常见问题

**端口被占用**：先关闭原来的 Node / Python 服务。或者更换端口：

Mac / Linux：

```bash
REBRIEF_PORT=8503 python3 server.py
```

Windows PowerShell：

```powershell
$env:REBRIEF_PORT="8503"
py -3 server.py
```

然后打开 http://127.0.0.1:8503/ 。不同端口使用不同的浏览器存储，需要导入备份。

**Mac 无法双击启动文件**：在解压目录的终端直接运行 `python3 server.py` 即可。

**Mac 的 Python 证书报错**：通过 python.org 安装的 Python 如遇 HTTPS 证书问题，可运行对应 Python 应用文件夹中的 `Install Certificates.command`，然后重试。不要关闭 TLS 证书校验。

**网页能打开、模型连不上**：检查 API 根地址、模型名称、Key 和额度；左侧网络诊断只检查固定 CloseAI 地址的可达性，不验证 Key 或模型权限。

## 开发与验证

运行 Python 验证（不需要付费 Key）：

```bash
python3 -m unittest discover -s tests -p 'test_*.py' -v
```

检查教学样例的预期检索来源：

```bash
python3 scripts/evaluate_retrieval.py
```

前端开发验证（需先运行 `npm ci`）：

```bash
npm test
```

| 路径 | 作用 |
| --- | --- |
| `server.py` | 本地 HTTP 服务、静态资源、API 路由与客户端取消监听 |
| `rebrief_backend.py` | Python 对话 / 图像 / Meshy 适配器和 HTTPS 出站请求 |
| `revision_api.py` | 反馈分析、澄清续轮、JSON 输出和来源校验 |
| `knowledge_rag.py` | 原文切分、BM25 与可选本地 Embedding 检索 |
| `public/history.js` / `public/project-history.js` | 协作档案、执行事件、对话检查点与版本关联 |
| `public/revision*.js` | 反馈工作台、设计资料库与任务确认门槛 |
| `examples/` | 明确标记的教学规范、Brief、案例及反馈 |
| `protocol.json` | 与原工作台一致的工具定义和系统提示词 |
| `public/` | 完整浏览器界面、资源、预构建三维引擎 |
| `tests/` | HTTP 集成验证和 API 协议验证 |
| `docs/` | 产品说明、三维说明与验证范围 |

默认 Python 运行依赖均来自标准库，可选向量检索依赖单列于 `requirements-rag.txt`。附带的 `package.json`、构建脚本和 JavaScript 测试用于前端验证或三维引擎重建，普通用户无需安装 Node。重新构建方法：安装 Node.js 22.13+，运行 `npm ci`、`npm run build:model`。

本版只绑定本机 `127.0.0.1`，校验 Host / Origin，限制请求与上游响应体积。出站只接受公开 HTTPS，实际连接使用已检查的 DNS 地址并保留 TLS 主机名校验，禁止自动跟随跳转。它面向个人本地运行，公网多人服务需要额外部署设计。

本版使用 [Python HTTP 服务标准库](https://docs.python.org/3/library/http.server.html) 和 [HTTPS 客户端标准库](https://docs.python.org/3/library/http.client.html)。第三方资源归属见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
