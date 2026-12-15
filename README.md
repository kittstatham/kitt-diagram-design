<div align="center">

# Kitt Diagram Design

**浅蓝白编辑级技术图谱技能 · 确定性 JSON 编译 · 10 项几何与无障碍体检 · 单文件离线交付**

[![Version](https://img.shields.io/badge/version-1.1.0-1d4ed8?style=flat-square)](./package.json)
[![Node.js](https://img.shields.io/badge/node-%E2%89%A516.9-0f2a52?style=flat-square)](./package.json)
[![Dependencies](https://img.shields.io/badge/npm%20dependencies-0-059669?style=flat-square)](./package.json)
[![QA Checks](https://img.shields.io/badge/QA%20checks-10%2F10-2563eb?style=flat-square)](./scripts/check-diagram.mjs)
[![Offline](https://img.shields.io/badge/delivery-single--file%20HTML-3b82f6?style=flat-square)](./assets/light-diagram-template.html)

</div>

---

**`kitt-diagram-design`** 是一套面向 AI Agent（Antigravity / Claude Code / Codex）与研发团队的编辑级技术图谱技能。它将 **浅蓝白视觉契约（Light v3.4）**、**克制正交零交叉排版** 与 **Typed JSON 确定性编译 + 10 项自动化体检门禁** 融合为一体，零外部 npm 依赖、零外网字体请求，交付双击即可离线打开、支持夜览切换与最高 4× 高清导出的独立 HTML 图谱。

## 双主题实拍预览

默认首屏固定为**浅蓝白**（墨蓝正文 + 缎面白浮主卡 + 唯一浮动磨砂工具栏），内置快捷键 `T` 一键切换同源**深海夜览**，打印自动完整回退浅蓝白：

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/previews/architecture-light.png" alt="系统架构图 · 浅蓝白默认模式" />
      <br />
      <sub><strong>默认 · 浅蓝白模式</strong>（<code>news-ingest.architecture.json</code>）</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/previews/architecture-dark.png" alt="系统架构图 · 深海夜览模式" />
      <br />
      <sub><strong>快捷键 <code>T</code> · 同源深海夜览</strong>（自适应对比度与矢量导出）</sub>
    </td>
  </tr>
</table>

---

## 核心特性

| 维度 | 设计亮点 |
|---|---|
| **零依赖确定性编译** | 纯 Node.js ESM 实现，零外部 npm 依赖、零外网 Google Fonts 请求；相同 JSON 输入 100% 产出确定性拓扑与坐标。 |
| **克制正交与零交叉** | 所有连线仅用水平/垂直折线与 `r=8` 圆角拐点，强制拦截斜线、穿入节点内部与非共享端点交叉；节点与标题均垫 `.c-mask` 防压字。 |
| **焦点预算与语义解耦** | 全图严格限制至多 `1–3` 个 `focal: true` 焦点节点，采用独立 `.is-focal` 主蓝高亮边框叠加在业务语义底色之上，不覆盖原有类型色。 |
| **10 项自动化体检门禁** | `render` 先在系统临时目录编译并通过 10 项几何/无障碍/配色/占位残留校验后才原子落盘，失败绝不破坏已有文件。 |
| **开箱即用交互工具栏** | 单文件内置 `G` 网格开关、`M` 路径脉冲动效、`T` 浅蓝白/夜览切换、`E` 导出菜单（剪贴板复制 PNG、最高 4× PNG/JPEG/WebP、双主题自适应 `.svg`）。 |

---

## 编译与门禁管线

```mermaid
flowchart LR
    A["事实调研<br/>源码 / 配置 / 文档"] --> B{"图型选型"}
    B -->|"5 大研发标准图型"| C["Typed JSON IR<br/>schemas/*.schema.json"]
    B -->|"非标图型 / 多源重绘"| D["Editorial 自由 SVG<br/>light-diagram-template.html"]
    C --> E["确定性渲染器<br/>render-*.mjs"]
    E --> F["临时目录 + 10 项 QA 体检<br/>check-diagram.mjs"]
    D --> F
    F -->|"10/10 通过"| G["原子落盘交付<br/>独立离线 HTML"]
    F -->|"任意项失败"| H["报错拦截<br/>不覆盖旧产物"]
```

---

## 五大内置编译模式画廊

除系统架构图（`architecture`）外，还内置 **多泳道流程图**、**接口时序图**、**数据血缘管线**、**状态机生命周期** 四大编译模式，并支持自由 Editorial SVG 与 Mermaid / `.drawio` / PlantUML / Excalidraw 语义重绘：

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/previews/workflow-light.png" alt="Workflow 多泳道业务流程图" />
      <br />
      <sub><strong><code>workflow</code> · 业务与审批泳道</strong>（<a href="./schemas/workflow.schema.json">Schema</a> · <a href="./examples/release-gate.workflow.json">示例 JSON</a>）</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/previews/sequence-light.png" alt="Sequence 接口交互时序图" />
      <br />
      <sub><strong><code>sequence</code> · 接口调用与缓存时序</strong>（<a href="./schemas/sequence.schema.json">Schema</a> · <a href="./examples/auth-cache.sequence.json">示例 JSON</a>）</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/previews/dataflow-light.png" alt="Dataflow 数据血缘与 PII 隔离" />
      <br />
      <sub><strong><code>dataflow</code> · 数据血缘与 PII 隔离</strong>（<a href="./schemas/dataflow.schema.json">Schema</a> · <a href="./examples/event-lineage.dataflow.json">示例 JSON</a>）</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/previews/lifecycle-light.png" alt="Lifecycle 状态机生命周期" />
      <br />
      <sub><strong><code>lifecycle</code> · 状态机与终态流转</strong>（<a href="./schemas/lifecycle.schema.json">Schema</a> · <a href="./examples/task-state.lifecycle.json">示例 JSON</a>）</sub>
    </td>
  </tr>
</table>

---

## 快速开始

### 1. 作为 AI Agent Skill 安装

前置要求：**Node.js ≥ 16.9**（无需 `npm install`）。

```bash
git clone https://github.com/kittstatham/kitt-diagram-design.git ~/.agents/skills/kitt-diagram-design
```

安装后即可在 Antigravity、Claude Code、Codex 等支持 Agent Skills 的工具中自动发现触发；也可通过 `teamai pull` 在团队内一键同步。

### 2. CLI 常用命令

建议**保持在你的项目目录执行**，通过技能路径调用 [bin/kitt-diagram.mjs](./bin/kitt-diagram.mjs)：

```bash
KITT_DIAGRAM="$HOME/.agents/skills/kitt-diagram-design/bin/kitt-diagram.mjs"

# 1. 编译 Typed JSON + 10 项体检通过后原子输出 HTML（省略 output 时优先读取 meta.output）
node "$KITT_DIAGRAM" render architecture ./arch.json ./out.html

# 2. 复杂网状图确无法避免交叉时，显式豁免交叉项（结果将标注 WAIVED）
node "$KITT_DIAGRAM" render architecture ./mesh.json ./mesh.html --allow-crossings

# 3. 仅在临时目录编译校验（不落盘，成功与失败均严格返回合法 JSON）
node "$KITT_DIAGRAM" validate workflow ./flow.json --json

# 4. 单独体检任意生成或手写自由 SVG HTML（10 项全检）
node "$KITT_DIAGRAM" check ./out.html

# 5. 一键验证全部 5 个内置示例（期望全部 10/10 checks）
node "$KITT_DIAGRAM" examples
```

---

## 10 项自动化体检门禁

每次 `render` / `validate` / `check` 都会执行 [scripts/check-diagram.mjs](./scripts/check-diagram.mjs) 的 10 项严格校验：

| # | 体检项 | 拦截目标 |
|---|---|---|
| 1 | `single_svg` | 确保页面仅含唯一 `<svg>` 主画布 |
| 2 | `finite_svg` | 拦截 `NaN` / `undefined` / `Infinity` 几何属性与负宽高矩形 |
| 3 | `a11y_contract` | 强制 `data-blue-white-style="light"`、`role="img"` 与 `aria-labelledby` 精确关联 `<title>` / `<desc>` |
| 4 | `blue_white_fallbacks` | 校验 `@supports`、`@media print`、`prefers-reduced-motion`、`forced-colors` 非空回退与 CSS 变量闭环 |
| 5 | `token_hygiene` | 严禁 `<defs>` 之外的裸 `#hex` / `rgb(...)` 内联色值 |
| 6 | `orthogonal_arrows` | 强制纯正交折线与短圆角，禁止斜线段、非法路径与 `transform` 绕过 |
| 7 | `zero_crossings` | 整条路径端点上下文零交叉检测（跨连线及同 `<path>` 多子路径） |
| 8 | `box_and_label_clearance` | 校验焦点预算 `≤ 3`、节点不重叠、标签遮罩不互压、连线不穿非起止节点及不反穿端点内部 |
| 9 | `viewbox_and_legend_bounds` | 校验所有矩形、文本、连线折点均在 `viewBox` 内且包含不压线的 `<!-- Legend -->` 图例区 |
| 10 | `template_hygiene` | 拦截自由 SVG 模式遗漏的 `BW_DIAGRAM:*_SLOT_*` 占位注释与模板默认示例标题 |

---

## 目录结构

```text
kitt-diagram-design/
├── SKILL.md                           # Agent Skill 主指令（触发路由、4 步闭环、渐进披露入口）
├── package.json                       # 版本与 Node >= 16.9 声明
├── bin/
│   └── kitt-diagram.mjs               # 统一 CLI（render / validate / check / examples）
├── scripts/
│   └── check-diagram.mjs              # 10 项几何、无障碍与模板卫生体检引擎
├── assets/
│   └── light-diagram-template.html    # 浅蓝白 + 深海夜览独立 HTML 模板（内置导出工具栏）
├── references/
│   ├── typed-ir-guide.md              # 5 大编译模式坐标、路由与报错调优指南
│   └── editorial-svg-guide.md         # 非标图型自由 SVG 与 Mermaid/Draw.io 重绘指南
├── schemas/                           # 6 份 JSON Schema (Draft 2020-12)
├── examples/                          # 5 份全量可运行示例 JSON
├── renderers/                         # 5 大确定性渲染器 + shared 几何/校验核心
└── docs/previews/                     # README 高清实拍预览图
```

---

## 适用边界

- **推荐使用**：系统架构图、微服务/网络拓扑、多泳道业务/审批流、接口调用时序、数据血缘/ETL、状态机生命周期、以及将 Mermaid / Draw.io / PlantUML / Excalidraw 重绘为高质量离线 HTML 图谱。
- **不适用场景**：仅需原始 Mermaid / PlantUML 文本代码块、统计图表（柱状/饼图/热力图/雷达图）、深色多品牌主题定制，或多页长文报告 / PPTX 演示文稿。
