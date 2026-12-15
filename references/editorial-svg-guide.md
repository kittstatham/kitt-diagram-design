# 自由 Editorial SVG 与多源重绘指南

## 目录

1. [适用场景与模板替换清单](#1-适用场景与模板替换清单)
2. [常见非标图型布局速查](#2-常见非标图型布局速查)
3. [自由 SVG 编写铁律](#3-自由-svg-编写铁律)
4. [外部格式语义重排映射](#4-外部格式语义重排映射)
5. [交付前必跑 10 项体检](#5-交付前必跑-10-项体检)

---

## 1. 适用场景与模板替换清单

当图表不属于 5 种标准研发编译模式时，采用自由 Editorial SVG 模式（所有命令保持在用户项目目录执行）：

1. 复制 [light-diagram-template.html](../assets/light-diagram-template.html) 到用户项目目标路径（如 `./diagram.html`）。
2. 保留 `<html lang="zh-CN" data-blue-white-style="light" data-theme="light">`、完整 `<style>` 与交互 `<script>` 不动。
3. **完整替换 6 处内容并删除所有 `<!-- BW_DIAGRAM:*_SLOT_* -->` 占位注释**（10 项体检的 `template_hygiene` 会自动拦截残留占位注释与默认示例标题）：
   - `<title>...</title>`（同步影响浏览器标题与导出默认文件名）
   - `HEADER_SLOT`（首屏标签、主标题、副标题与单句结论）
   - `<section class="diagram-card" aria-label="...">` 的无障碍名称
   - `SVG_SLOT`（完整 `<svg>`，含 `<title id="bw-svg-title">` 与 `<desc id="bw-svg-desc">`）
   - `CARDS_SLOT`（推荐黄金三栏说明卡）
   - `FOOTER_SLOT`（口径说明与来源）

---

## 2. 常见非标图型布局速查

| 图型大类 | 典型案例 | 浅蓝白正交布局约定 |
|---|---|---|
| **时间线 / 路线图** | 里程碑、演进史、甘特图 | 水平主轴 `.a-emphasis`，上下交替排布节点防标签互压；用 `.c-region` 框出季度/阶段带 |
| **分层爆炸架构** | 内核分层、技术栈能力矩阵 | 横向等宽分层带（`.c-lane` / `.c-region`），层内 3–5 列等距白瓷卡片，层间仅保留关键垂直通道 |
| **桑基 / 流量分配** | 预算流向、转化漏斗、资源占比 | 阶段列对齐（如 4 列），流向用不同 `stroke-width` 表达占比，标签统一垫 `.c-mask` 置中 |
| **四象限 / 战略图** | Wardley 演进图、优先级矩阵 | 坐标轴用 `.c-lifeline` + `.t-mono`，象限标签贴四角留白，最多 2 个核心定位点加 `.is-focal` |
| **树状图 / 思维导图** | 组织架构、目录拓扑、决策树 | 自上而下或自左向右正交总线分叉（共享母线锚点），同层节点等高对齐 `4px` 网格 |
| **网络 / 硬件拓扑** | 家庭 NAS、多云跨区组网 | 用 `.c-region` 划网段/机房、`.c-security-group` 划隔离区，跨区连线走顶部/底部独立通道防交叉 |

---

## 3. 自由 SVG 编写铁律

1. **无障碍契约**：`<svg>` 必须带 `xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="bw-svg-title bw-svg-desc"`，且内部首行提供匹配 ID 的非空 `<title>` 与 `<desc>`；所有尺寸与坐标对齐 `4px` 网格。
2. **严格禁用裸色值**：SVG 主体内（`<defs>` 之外）严禁出现双引号/单引号的 `fill="#..."`、`stroke="#..."` 或 `style="fill:..."`，必须全部使用模板语义类：
   - 画布与遮罩：`.c-bg-rect`、`fill="url(#grid)"`、`.c-mask`
   - 节点语义：`.c-frontend`、`.c-backend`、`.c-database`、`.c-cloud`、`.c-security`、`.c-messagebus`、`.c-external`、`.c-success`；核心焦点在业务类上追加 `.is-focal`（全图 ≤ 3 个，推荐 1–2 个）
   - 分区与泳道：`.c-region`、`.c-security-group`、`.c-lane`、`.c-lifeline`
   - 文本与角标：`.t-primary`、`.t-muted`、`.t-dim`、`.t-mono`、`.t-<semantic>`
   - 连线与箭头：`.a-default` / `.a-emphasis` / `.a-security` / `.a-dashed` 配对应 `marker-end="url(#arrowhead[-variant])"`
3. **绘制顺序**：`背景网格 → 分区/泳道（标题垫 .c-mask）→ 正交圆角连线（r=8）→ .c-mask + 节点主体框 + 左上角 .c-badge + 文字 → 连线标签 .c-mask + 文字 → <!-- Legend --> 水平图例条`。
4. **纯正交与零交叉**：所有连线仅由水平/垂直线段及 `Q` 圆角拐角组成（不支持 `transform` 或任意贝塞尔曲线 `C/S/A`），非共享端点绝不交叉；底部图例必须以 `<!-- Legend -->` 注释标记且位于所有分区下方留白区。

---

## 4. 外部格式语义重排映射

收到 Mermaid / `.drawio` / PlantUML / Excalidraw 时，**丢弃原工具的粗阴影与随机配色**，仅提取拓扑语义重新编排：

| 来源格式 | 语义抽取规则 | 推荐落点 |
|---|---|---|
| Mermaid `flowchart` / `graph` | `subgraph` → `lanes` 或 `boundaries`；`{}` 菱形 → `security` / 决策节点；边标签精简为短动词 | 优先 `workflow` / `architecture` JSON |
| Mermaid `sequenceDiagram` | `participant` → 参与方；`->>` → `emphasis`；`-->>` → `return`；`rect` → `segments` | `sequence` JSON |
| Mermaid `stateDiagram` | `[*]` → `start` / `terminal` 泳道；状态迁移 → `transitions` | `lifecycle` JSON |
| `.drawio` / Excalidraw / PlantUML | 解析节点分组、核心枢纽（加 `focal: true`）与跨边界流向 | 5 种 JSON 或自由 Editorial SVG |

---

## 5. 交付前必跑 10 项体检

手写自由 SVG 完成后，保持在用户项目目录运行统一体检命令（脚本位于 [bin/kitt-diagram.mjs](../bin/kitt-diagram.mjs)），全部 10 项返回 `true` 方可交付：

```bash
node "<SKILL_DIR>/bin/kitt-diagram.mjs" check ./output.html
```

确因图型特殊（如全连接网状图）无法避免交叉时，须向用户说明原因后使用 `--allow-crossings` 复核其余 9 项（输出 JSON 将显式标记 `"waived": true`）。对原始模板文件本身自检时可附加 `--allow-template`。
