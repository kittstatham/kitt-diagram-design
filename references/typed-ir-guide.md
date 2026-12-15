# Typed JSON IR 契约与编译调优指南

## 目录

1. [共享元数据与卡片契约](#1-共享元数据与卡片契约)
2. [五大编译模式坐标、预算与 Schema/示例索引](#2-五大编译模式坐标预算与-schema示例索引)
3. [正交路由与防交叉策略](#3-正交路由与防交叉策略)
4. [常见校验报错调优表](#4-常见校验报错调优表)

---

## 1. 共享元数据与卡片契约

所有 Typed JSON 必须包含 `"schema_version": 1`、`diagram_type` 与 `meta.title`（完整定义见 [common.schema.json](../schemas/common.schema.json)）：

- `meta.eyebrow`：顶部胶囊标签（如 `"ARCHITECTURE · 核心链路"`）。
- `meta.insight`：首屏左竖线导语（支持反引号 `` `code` `` 渲染为行内代码胶囊）。
- `meta.source`：底部口径或代码仓库来源说明。
- `meta.desc`：自定义 `<desc>` 无障碍长描述（不填则自动汇总节点与连线数量）。
- `meta.output`：可选默认输出文件名（如 `"./docs/arch.html"`）；当 `kitt-diagram render <type> <in.json>` 未显式传入第 3 个输出路径参数时自动生效。
- `meta.animation`：`"trace"` 开启默认路径脉冲动画，`"none"` 或省略为静态。
- `meta.grid`：`"on"`（默认）或 `"off"`。
- `cards`：强烈建议提供 **3 张卡片**以激活 `1.15fr 1fr 0.85fr` 黄金三栏布局；每张卡片支持 `dot`（`primary` / `ink` / `link` / `amber` / `rose` / `emerald` / `slate`）、`title`、`items`（支持 `` `code` ``）与可选 `footer`（适合放代码行号溯源）。

---

## 2. 五大编译模式坐标、预算与 Schema/示例索引

编写任意模式 JSON 前，建议先对照其 Schema 与对应内置示例：

| 模式 | 结构数组 | 坐标体系与硬预算 | 关键扩展字段 | Schema 与范本 |
|---|---|---|---|---|
| `architecture` | `components`, `boundaries`, `connections` | 自由坐标 `pos: [x, y]`，默认 `size: [156, 82]`，组件间距 ≥ 10px | `focal`（≤3）、`badge`（传 `""` 隐藏）、`src`、`wraps` | [architecture.schema.json](../schemas/architecture.schema.json) · [news-ingest.architecture.json](../examples/news-ingest.architecture.json) |
| `workflow` | `lanes`, `phases`, `groups`, `mainPath`, `nodes`, `edges` | 固定 6 列 `col: 0..5`（中心 x `[96, 240, 384, 528, 672, 816]`，泳道 `x=24, w=932`），默认节点 `118×64` | `lane.variant: "exception"`、`route: "drop"\|"bottom-channel"\|...`、`badge`、`src` | [workflow.schema.json](../schemas/workflow.schema.json) · [release-gate.workflow.json](../examples/release-gate.workflow.json) |
| `sequence` | `participants`, `segments`, `messages`, `activations` | 参与方从左到右等距排列；`messages[].y >= 150`；`segments` 与 `activations` 的 `from/to` 为 y 像素值 | `variant: "return"` 虚线返回、`note`、`focal`（≤3） | [sequence.schema.json](../schemas/sequence.schema.json) · [auth-cache.sequence.json](../examples/auth-cache.sequence.json) |
| `dataflow` | `stages`, `nodes`, `flows` | 2–5 个 `stages`（列），5 行 `row: 0..4`（y `[118, 224, 330, 436, 542]`） | `flows[].classification`（如 `"PII touch"`、`"non-PII"`）、`badge`、`src` | [dataflow.schema.json](../schemas/dataflow.schema.json) · [event-lineage.dataflow.json](../examples/event-lineage.dataflow.json) |
| `lifecycle` | `lanes`, `states`, `transitions` | `main` 占顶部阶段带（`col: 0..4`）；`terminal` 占底部终态带（`col: 0..2`）；其余 `lane.id` 共享中间带（`col: 0..2`） | `state.step`（`"01"`）、`state.type: "start"\|"active"\|"waiting"\|"decision"\|"success"\|"failure"`、`note` | [lifecycle.schema.json](../schemas/lifecycle.schema.json) · [task-state.lifecycle.json](../examples/task-state.lifecycle.json) |

---

## 3. 正交路由与防交叉策略

- 渲染器与 [check-diagram.mjs](../scripts/check-diagram.mjs) 严禁两点斜拉对角线与非共享端点交叉。
- 跨行/跨列连线优先指定 `fromSide` / `toSide` 配合 `route`：
  - `architecture`：`orthogonal-h`、`orthogonal-v` 或显式 `via: [[x, y], ...]`。
  - `workflow`：`drop`（配合 `bias: 0..1`）、`bottom-channel`、`up-channel`、`outside-right`、`return-left`。
  - `dataflow`：`vertical-channel`、`bottom-channel`、`top-channel`。
  - `lifecycle`：`drop`、`bottom-channel`、`top-channel`、`right-channel`、`left-channel`。
- 若标签压住节点，使用 `labelDx`、`labelDy`、`labelSegment` 或显式 `labelAt: [x, y]` 将其移入空白通道。

---

## 4. 常见校验报错调优表

| 报错关键词 | 根因 | 修复方式 |
|---|---|---|
| `must NOT have additional properties` | 字段拼写错误或使用了未定义字段 | 按对应 `schemas/<type>.schema.json` 修正字段名 |
| `Focal budget exceeded` | `focal: true` 超过 3 个 | 仅保留最关键的 1–2 个核心枢纽或终态 |
| `label is wider than component/node` | 中文或英文标题过长 | 精简主标题至 4–8 字，细节移至 `sublabel` 或增大 `size[0]` / `width` |
| `crosses component/node` | 连线穿过中间未连接节点 | 改用 `fromSide`/`toSide` 走上下通道或指定 `via` 绕行 |
| `crosses "..."` (`zero_crossings`) | 两条连线发生十字交叉 | 调整节点行/列位置，或一条走 `top-channel` 一条走 `bottom-channel`；确无法避开且已向用户说明时传 `--allow-crossings` |
