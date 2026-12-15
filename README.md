<div align="center">

# kitt-diagram-design

**给 AI 用的技术画图 Skill：支持架构/流程/时序/数据流/状态机五种图，输出单文件 HTML，开箱即用。**

[![Version](https://img.shields.io/badge/version-1.1.0-1d4ed8?style=flat-square)](./package.json)
[![Node.js](https://img.shields.io/badge/node-%E2%89%A516.9-0f2a52?style=flat-square)](./package.json)
[![Dependencies](https://img.shields.io/badge/npm%20dependencies-0-059669?style=flat-square)](./package.json)
[![License](https://img.shields.io/badge/license-MIT-3b82f6?style=flat-square)](./LICENSE)

</div>

---

直接让 AI 手写 SVG 经常出现连线斜穿节点、文字挤出框、每次重画样式都变的问题。

这个 Skill 的做法很简单：**让 AI 只负责写结构化 JSON，排版、走线和检查全部交给确定性脚本**。零外部 npm 依赖、不请求外网字体，生成的单个 HTML 文件双击就能离线打开，自带浅色/暗色切换和高清导出。

## 效果预览

默认是浅蓝白配色，按键盘 `T` 可切换暗色模式，打印时自动切回浅色：

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/previews/architecture-light.png" alt="系统架构图 · 浅色模式" />
      <br />
      <sub><strong>浅色模式（默认）</strong> · <code>news-ingest.architecture.json</code></sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/previews/architecture-dark.png" alt="系统架构图 · 暗色模式" />
      <br />
      <sub><strong>暗色模式（按 <code>T</code> 切换）</strong> · 同一份 HTML 文件</sub>
    </td>
  </tr>
</table>

---

## 能解决什么问题

- **不靠运气排版**：用 JSON 描述节点和连线，脚本按固定规则算坐标和正交折线，同一份输入每次结果完全一致。
- **自动拦住画坏的图**：输出前必须跑过 10 项静态检查（连线交叉、穿过节点、文字超框、颜色乱写、模板占位符忘删等），不通过直接报错，不会覆盖旧文件。
- **开箱即用、零依赖**：只需要本机有 Node.js（≥ 16.9），不用 `npm install`，也不用联网拉字体或 JS 库。
- **方便分享和贴文档**：页面顶部自带工具栏，支持开关网格（`G`）、开关路径动画（`M`）、切暗色（`T`）、复制高清 PNG 或下载最高 4× PNG/JPEG/WebP/SVG（`E`）。

---

## 工作流程

```mermaid
flowchart LR
    A["读代码 / 文档"] --> B{"选图型"}
    B -->|"5 种标准图"| C["写 JSON<br/>schemas/*.schema.json"]
    B -->|"其他图 / 重绘 Mermaid"| D["用 HTML 模板手写 SVG"]
    C --> E["渲染脚本<br/>render-*.mjs"]
    E --> F["10 项自动检查<br/>check-diagram.mjs"]
    D --> F
    F -->|"全部通过"| G["输出单文件 HTML"]
    F -->|"有报错"| H["拦截并打印原因"]
```

---

## 支持的五种标准图型

除了上面的系统架构图（`architecture`），还内置了流程图、时序图、数据流和状态机四种模式；非标图型（时间线、四象限、树状图等）和 Mermaid / `.drawio` / PlantUML / Excalidraw 重绘走自由 SVG 模式。

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/previews/workflow-light.png" alt="Workflow 多泳道流程图" />
      <br />
      <sub><strong><code>workflow</code> 流程图</strong>（<a href="./schemas/workflow.schema.json">Schema</a> · <a href="./examples/release-gate.workflow.json">示例</a>）</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/previews/sequence-light.png" alt="Sequence 接口时序图" />
      <br />
      <sub><strong><code>sequence</code> 时序图</strong>（<a href="./schemas/sequence.schema.json">Schema</a> · <a href="./examples/auth-cache.sequence.json">示例</a>）</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/previews/dataflow-light.png" alt="Dataflow 数据流图" />
      <br />
      <sub><strong><code>dataflow</code> 数据流 / 血缘</strong>（<a href="./schemas/dataflow.schema.json">Schema</a> · <a href="./examples/event-lineage.dataflow.json">示例</a>）</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/previews/lifecycle-light.png" alt="Lifecycle 状态机" />
      <br />
      <sub><strong><code>lifecycle</code> 状态机</strong>（<a href="./schemas/lifecycle.schema.json">Schema</a> · <a href="./examples/task-state.lifecycle.json">示例</a>）</sub>
    </td>
  </tr>
</table>

---

## 安装与使用

### 作为 Agent Skill 安装

适用于 Antigravity、Claude Code、Codex 等支持 `~/.agents/skills/` 的工具（需要 Node.js ≥ 16.9）：

```bash
git clone https://github.com/kittstatham/kitt-diagram-design.git ~/.agents/skills/kitt-diagram-design
```

### 命令行直接运行

建议在你的项目目录下直接调用 [bin/kitt-diagram.mjs](./bin/kitt-diagram.mjs)：

```bash
KITT_DIAGRAM="$HOME/.agents/skills/kitt-diagram-design/bin/kitt-diagram.mjs"

# 编译 JSON -> HTML（先跑 10 项检查，通过后再写入目标路径）
node "$KITT_DIAGRAM" render architecture ./arch.json ./out.html

# 确实避不开交叉的网状图，可以显式放行交叉检查
node "$KITT_DIAGRAM" render architecture ./mesh.json ./mesh.html --allow-crossings

# 只检查不写文件（适合脚本集成，成功和失败都返回合法 JSON）
node "$KITT_DIAGRAM" validate workflow ./flow.json --json

# 单独检查任意生成或手写的 HTML 图
node "$KITT_DIAGRAM" check ./out.html

# 跑一遍内置的 5 个示例
node "$KITT_DIAGRAM" examples
```

---

## 10 项自动检查查什么

[scripts/check-diagram.mjs](./scripts/check-diagram.mjs) 会在每次出图前做以下检查：

| # | 检查项 | 作用 |
|---|---|---|
| 1 | `single_svg` | 页面里只能有一个主 `<svg>` |
| 2 | `finite_svg` | 拦掉坐标里的 `NaN` / `undefined` / `Infinity` 和负宽高矩形 |
| 3 | `a11y_contract` | 检查 `role="img"` 和 `<title>` / `<desc>` 无障碍标签是否完整 |
| 4 | `blue_white_fallbacks` | 检查打印样式、减弱动效、高对比度回退和 CSS 变量有没有写漏 |
| 5 | `token_hygiene` | 禁止在 `<defs>` 外硬写 `#hex` / `rgb(...)`，确保浅暗色切换不破图 |
| 6 | `orthogonal_arrows` | 连线必须是横平竖直的正交折线，不允许斜线和 `transform` 绕过 |
| 7 | `zero_crossings` | 连线之间（以及同一条路径内部）不能十字交叉 |
| 8 | `box_and_label_clearance` | 高亮节点不超过 3 个；节点、标签互不重叠；连线不穿过节点内部 |
| 9 | `viewbox_and_legend_bounds` | 所有图形、文字、折点都在 `viewBox` 内，且图例区存在且不被压线 |
| 10 | `template_hygiene` | 手写 SVG 时拦住没删干净的模板占位注释和默认标题 |

---

## 目录结构

```text
kitt-diagram-design/
├── SKILL.md                           # Skill 主入口说明
├── package.json                       # 版本与 Node 版本声明
├── bin/kitt-diagram.mjs               # CLI 入口（render / validate / check / examples）
├── scripts/check-diagram.mjs          # 10 项静态检查脚本
├── assets/light-diagram-template.html # 浅色/暗色独立 HTML 模板（含导出工具栏）
├── references/                        # JSON 编写指南 & 自由 SVG 重绘指南
├── schemas/                           # 6 份 JSON Schema
├── examples/                          # 5 份内置示例 JSON
├── renderers/                         # 5 种图型渲染器与几何工具
└── docs/previews/                     # README 预览图
```

## 什么时候不用它

- 只需要贴一段纯文本 Mermaid / PlantUML 代码时
- 要画柱状图、饼图、热力图、雷达图等统计图表时
- 需要深色品牌海报风、或多页汇报 / PPT 时
