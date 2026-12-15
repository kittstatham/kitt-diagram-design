---
name: kitt-diagram-design
description: >-
  Generate standalone, offline-ready, light blue-white editorial HTML technical diagrams
  with deterministic JSON compilation, orthogonal zero-crossing routing, 10-point QA checks,
  and high-DPI PNG/SVG export toolbar. Use when creating architecture diagrams, workflows,
  sequence diagrams, data lineage/ETL flows, state lifecycles, network topologies, or
  redrawing Mermaid/Draw.io/PlantUML/Excalidraw into polished HTML diagrams.
  绘制系统架构图、业务流程图、时序图、数据血缘、状态机、网络拓扑或将 Mermaid/Draw.io
  重绘为可离线交互与高清导出的浅蓝白独立 HTML 图谱时使用。
  Do NOT trigger when the user only wants raw Mermaid/PlantUML text, statistical charts
  (bar/pie/heatmap/radar), dark-branded themes, or multi-page reports/PPT decks.
metadata:
  version: "1.1.0"
---

# Kitt Diagram Design · 浅蓝白编辑级技术图谱技能

将「**浅蓝白视觉契约（Light v3.4）** + **编辑级克制排版与焦点预算** + **Typed JSON 确定性编译与 10 项体检**」融合为一体，零外部 npm 依赖、零外网字体请求，交付单文件可离线打开、可交互、可高清导出的 HTML 技术图谱。

> **运行前提与调用约定**：
> - 运行环境需 **Node.js ≥ 16.9**（详见 [package.json](./package.json)）。
> - **始终在用户当前项目目录执行命令**，通过绝对路径或当前技能目录下的 [bin/kitt-diagram.mjs](./bin/kitt-diagram.mjs) 调用，避免切换工作目录导致输入/输出相对路径错位或把产物写进技能目录。

## 标准工作流（4 步闭环）

1. **先调研事实，禁止编造**：绘制既有代码库、基础设施或业务流程前，必须先读取真实源码、配置或文档再抽象节点与连线；不得凭空虚构组件名、路径或接口关系。
2. **模式选型与读取契约**：按下方选型表确定模式，**先读取对应指南 + Schema + 示例 JSON** 再编写输入文件，切忌盲猜字段名。
3. **编译与 10 项体检**：Typed JSON 走 `render`（临时目录编译 + 10 项体检通过后原子落盘，失败不覆盖旧文件）；自由 SVG 填槽后必须运行 `check` 通过全部 10 项校验。
4. **视觉核验与离线交付**：直接交付生成的独立离线 `.html` 文件路径（切勿依赖易失的本地临时 HTTP 服务作为唯一入口）；若当前环境具备浏览器工具，建议截图目视复核中文换行、留白与层次后再最终交付。

## 模式选型与渐进披露导航

| 场景与输入 | 模式 | 指南 / Schema / 示例 |
|---|---|---|
| 系统架构、微服务、网络边界、组件部署 | `architecture` | [Typed IR 指南](./references/typed-ir-guide.md) · [Schema](./schemas/architecture.schema.json) · [示例](./examples/news-ingest.architecture.json) |
| 业务流程、CI/CD、审批流、多泳道协同 | `workflow` | [Typed IR 指南](./references/typed-ir-guide.md) · [Schema](./schemas/workflow.schema.json) · [示例](./examples/release-gate.workflow.json) |
| 接口调用链、鉴权缓存、异步时序 | `sequence` | [Typed IR 指南](./references/typed-ir-guide.md) · [Schema](./schemas/sequence.schema.json) · [示例](./examples/auth-cache.sequence.json) |
| 数据血缘、ETL/ELT 管线、PII 隔离 | `dataflow` | [Typed IR 指南](./references/typed-ir-guide.md) · [Schema](./schemas/dataflow.schema.json) · [示例](./examples/event-lineage.dataflow.json) |
| 状态机、任务生命周期、重试与终态 | `lifecycle` | [Typed IR 指南](./references/typed-ir-guide.md) · [Schema](./schemas/lifecycle.schema.json) · [示例](./examples/task-state.lifecycle.json) |
| 非标图型（时间线、分层爆炸、桑基、战略图等） | Editorial 自由 SVG | [自由 SVG 指南](./references/editorial-svg-guide.md) · [HTML 模板](./assets/light-diagram-template.html) |
| Mermaid / `.drawio` / PlantUML / Excalidraw | 语义重绘 | 丢弃旧样式，抽取拓扑后转入上述任一模式（见 [自由 SVG 指南 §4](./references/editorial-svg-guide.md#4-外部格式语义重排映射)） |

共享字段与元数据定义见 [common.schema.json](./schemas/common.schema.json)。

## 核心铁律（不可违背）

1. **浅蓝白主视觉与唯一玻璃层**：默认首屏固定为浅蓝开场（`data-blue-white-style="light"`）+ 墨蓝正文（`#0f2a52`）+ 缎面白浮主卡 + 浅蓝收尾；仅跨首屏下沿浮动工具条使用一处 `16px` 磨砂玻璃，图画布与说明卡片绝不玻璃化、绝不加左/顶粗装饰色条。
2. **焦点预算与语义不冲突**：全图仅允许 **1–2 个（至多 3 个）** `focal: true` 核心焦点节点，采用 `is-focal` 主蓝高亮边框叠加在原业务语义底色之上（不覆盖原类型色）；其余节点保持 1px 细描边，严禁裸 `#hex` / `rgb(...)` 内联色值。
3. **纯正交、零交叉与遮罩防压字**：连线仅使用水平/垂直折线与 `r=8` 圆角拐点，严禁斜线、穿入节点内部或非共享端点交叉；节点与分区标题必须垫 `.c-mask` 遮罩块防止穿线压字。
4. **黄金三栏说明卡与结论先行**：首屏用 `meta.insight` 一句话点明核心判断；图表下方推荐配置 3 张 `cards`（自动以 `1.15fr 1fr 0.85fr` 黄金比例呈现），支持 `` `code` `` 标签与 `footer` 代码溯源。
5. **10 项体检门禁与显式豁免**：所有产物交付前必须通过 `kitt-diagram.mjs` 的 10 项体检（含模板占位残留拦截）；仅在图型本身确实无法避开交叉且向用户说明原因时，方可使用 `--allow-crossings`（产物输出将显式标记 `WAIVED`）。

## 常用 CLI 命令

以下命令中的 `KITT_DIAGRAM` 指本技能目录下的 [bin/kitt-diagram.mjs](./bin/kitt-diagram.mjs)：

```bash
# 1. 编译、10 项体检通过后原子输出目标 HTML（省略 output 时优先读取 meta.output，否则 <type>.html）
node "$KITT_DIAGRAM" render architecture ./arch.json ./out.html

# 2. 确因复杂网状拓扑无法避免交叉时，向用户说明后显式豁免交叉项
node "$KITT_DIAGRAM" render architecture ./mesh.json ./mesh.html --allow-crossings

# 3. 在临时目录编译并校验（不写目标路径，失败也严格输出合法 JSON）
node "$KITT_DIAGRAM" validate workflow ./flow.json --json

# 4. 单独体检任意生成或手写自由 SVG HTML 图谱（10 项全检，含模板占位残留检查）
node "$KITT_DIAGRAM" check ./out.html

# 5. 批量编译并校验全部 5 个内置示例
node "$KITT_DIAGRAM" examples
```

## 交互快捷键与产物能力

生成的单文件 HTML 零外部依赖、零外网字体请求，内置无障碍工具栏支持：
- `G`：显示 / 隐藏画布辅助网格
- `M`：开启 / 关闭克制的路径流向脉冲动效（保留原有虚线语义，导出时自动剥离）
- `T`：在默认 **浅蓝白** 与同源 **深海夜览** 之间切换（打印强制完整回退浅蓝白）
- `E`：打开支持 APG 键盘导航的导出菜单（剪贴板复制高清 PNG、下载最高 4× PNG/JPEG/WebP 并如实提示实际倍率、下载双主题自适应矢量 `.svg`）
