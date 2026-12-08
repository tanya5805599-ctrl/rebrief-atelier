# Rebrief Atelier · Design workflow Agent

## 信息结构

项目概览、灵感素材库、设计流程、创作实验室、设计 Agent、反馈迭代、版本档案。侧栏统一呈现 API 连接状态，并保留个人 API 和数据设置。

项目 Brief 与六阶段流程贯穿创作、Agent 与版本。布局围绕中央画布与上下文检查器展开；减少重复宣传式标题，提高字号与对比度。

视觉与结构参考：
- Linear 的安静分层与位置导航/视图操作分离：https://linear.app/now/behind-the-latest-design-refresh
- Are.na 的素材关联与研究语境：https://www.are.na/about
- Polestar 的按当前任务展示必要信息：https://www.polestar.com/global/concept-cars/precept/hmi/
- Krea 的风格、画布与迭代：https://www.krea.ai/blog/krea-2-deep-dive-walkthrough

## 创作实验室

品牌物料、包装和文创均支持选择载体、风格、画幅与质量。六种视觉风格可搭配六种平面物料、五种包装与六种文创载体。文创还记录母题、来源与转译规则。

模板实时预览不发起模型调用。生成按钮发起真实图像 API 请求，显示运行、失败、取消与结果状态；成功结果保存为项目版本。Agent 发起生图会请求用户确认。生成图像与模板明确区分，不伪装持续逐帧实时生图。

## 四种模式

基础对话无项目上下文与工具；设计顾问带项目文本上下文；语音对话使用浏览器识别、可编辑转写与朗读；Agent 带固定工具 schema，执行模型选择的调用，将实际结果回传模型。

工具为读取项目、搜索已收藏参考、创建任务、生成设计图像。只在发起请求的项目中执行；不冒充联网采集。工具记录是简短执行事件，不暴露或编造内部推理。

## 连接与数据

个人对话与图像 API 独立配置，经服务器转发；密钥仅在当前会话内存和当前请求中，不进入项目持久化、备份、提示或源码。连接测试为真实调用，失败不会显示模拟成功。本地 API 仅从本机地址访问，并校验当前工作台的同源请求。

原 IndexedDB 命名与基础结构保留；新增创作配置作为可验证的可选元数据。素材收藏、分类、任务、阶段检查、上传版本、备份和 Markdown 导出继续可用。

## 方法参考

六阶段：需求 → 研究 → 概念 → 深化 → 评审 → 交付。参考 UDL 公开服务结构与立入禁止跨媒介实践介绍，属于产品设计中的通用流程，不宣称获得公司内部工作规范。

- https://u-d-l.com/en/about/
- https://www.studionaeo.com/
- https://developers.openai.com/api/docs/guides/function-calling
- https://developers.openai.com/api/docs/guides/image-generation

三维工作台、API 状态、接入步骤与验证边界见 `docs/model-lab.md`。

## 界面与作品展示

全站采用一致的页标题、分区标题、正文与辅助信息层级。项目概览以作品、Brief 和进展为主；版本档案提供完整画板、设计说明、关联记录与版本对照。内置瓶盒概念增加纸张、玻璃、金属盖的材质与光影表达，仍是可编辑示意，不标记为 AI 生图。现有上传图像及已保存版本不作替换。
