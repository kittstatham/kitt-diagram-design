import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { esc, renderDefinitions, estimateTextPx } from '../shared/utils.mjs';
import { animateAttr, loadDiagram, writeDiagram, svgRootAttrs, svgA11yTags } from '../shared/cli.mjs';
import {
  asArray,
  isFinitePoint,
  rectsOverlap,
  segmentIntersectsRect,
  segmentEntersRectInterior,
  pathsProperlyCross,
  pointsToSegments,
  anchor,
  defaultFromSide,
  defaultToSide,
  chosenSide,
  roundedPath,
  labelPoint,
  componentFill,
  componentText,
  arrowClassMap,
  variantAccent,
} from '../shared/geometry.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const { diagram: df, template, outPath } = loadDiagram({
  rendererDir: __dirname,
  diagramType: 'dataflow',
});

const stageCount = asArray(df.stages).length;
const layout = {
  stageGap: stageCount <= 3 ? 250 : 210,
  stageX0: 120,
  stageW: 168,
  stageY: 42,
  rowYs: [118, 224, 330, 436, 542],
  defaultW: 126,
  defaultH: 64,
  legendH: 52,
};

const stageX = (idx) => layout.stageX0 + idx * layout.stageGap;
const maxRow = Math.max(...asArray(df.nodes).map((n) => n.row), 1);
const stageBottomY = (layout.rowYs[maxRow] ?? 224) + 74;
const viewBox = df.meta?.viewBox || [
  Math.max(680, stageX(Math.max(0, stageCount - 1)) + layout.stageW / 2 + 44),
  stageBottomY + layout.legendH + 22,
];

function measureNode(n) {
  const w = n.width ?? layout.defaultW;
  const h = n.height ?? layout.defaultH;
  const cx = stageX(n.stage);
  const cy = (layout.rowYs[n.row] ?? NaN) + (n.yOffset || 0);
  return { ...n, x: cx - w / 2, y: cy - h / 2, width: w, height: h, cx, cy };
}

const nodes = new Map(asArray(df.nodes).map((n) => [n.id, measureNode(n)]));
const nodeSteps = new Map(asArray(df.nodes).map((n, i) => [n.id, n.stage ?? i]));

function routeVia(flow, start, end) {
  if (flow.via) return flow.via;
  const route = flow.route || 'auto';
  if (route === 'straight') return [];
  if (route === 'vertical-channel') {
    const cx = flow.channelX ?? (start[0] + end[0]) / 2;
    return [[cx, start[1]], [cx, end[1]]];
  }
  if (route === 'bottom-channel') {
    const cy = flow.channelY ?? stageBottomY + 12;
    return [[start[0], cy], [end[0], cy]];
  }
  if (route === 'top-channel') {
    const cy = flow.channelY ?? layout.stageY + 26;
    return [[start[0], cy], [end[0], cy]];
  }
  if (Math.abs(start[0] - end[0]) < 2 || Math.abs(start[1] - end[1]) < 2) return [];
  const midX = (start[0] + end[0]) / 2;
  return [[midX, start[1]], [midX, end[1]]];
}

const pathCache = new Map();
function pathFor(flow) {
  if (pathCache.has(flow)) return pathCache.get(flow);
  const from = nodes.get(flow.from);
  const to = nodes.get(flow.to);
  const start = anchor(from, chosenSide(flow.fromSide, defaultFromSide(from, to)));
  const end = anchor(to, chosenSide(flow.toSide, defaultToSide(from, to)));
  const points = [start, ...routeVia(flow, start, end), end];
  const routed = { d: roundedPath(points, 8), points };
  pathCache.set(flow, routed);
  return routed;
}

function validateDataflow() {
  const problems = [];
  if (nodes.size !== asArray(df.nodes).length) problems.push('Node ids must be unique.');
  const focalCount = [...nodes.values()].filter((n) => n.focal === true).length;
  if (focalCount > 3) problems.push(`Focal budget exceeded: ${focalCount} > 3.`);

  for (const n of nodes.values()) {
    if (n.stage >= stageCount) problems.push(`Node "${n.id}" stage=${n.stage} out of range.`);
    if (n.row >= layout.rowYs.length) problems.push(`Node "${n.id}" row=${n.row} out of range (0..4).`);
    if (!isFinitePoint(n.x, n.y, n.width, n.height) || n.width <= 0 || n.height <= 0) {
      problems.push(`Node "${n.id}" invalid coordinates.`);
      continue;
    }
    const bottomNote = [n.tag, n.src].filter(Boolean).join(' · ');
    const minH = 38 + (n.badge ? 14 : 0) + (n.sublabel ? 14 : 0) + (bottomNote ? 14 : 0);
    if (n.height < minH) {
      problems.push(`Node "${n.id}" height (${n.height}px) is too small for its content (need >= ${minH}px).`);
    }
    if (n.badge) {
      const bw = Math.max(26, estimateTextPx(n.badge, 7, true) + 10);
      if (bw > n.width - 12) problems.push(`Badge "${n.badge}" is wider than node "${n.id}" (${n.width}px).`);
    }
    if (estimateTextPx(n.label, 11, false) > n.width - 10) {
      problems.push(`Node "${n.id}" label "${n.label}" wider than ${n.width}px.`);
    }
    if (n.sublabel && estimateTextPx(n.sublabel, 8, true) > n.width - 10) {
      problems.push(`Node "${n.id}" sublabel "${n.sublabel}" wider than ${n.width}px.`);
    }
    if (bottomNote && estimateTextPx(bottomNote, 7, true) > n.width - 10) {
      problems.push(`Node "${n.id}" bottom note "${bottomNote}" wider than ${n.width}px.`);
    }
  }
  const list = [...nodes.values()];
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      if (rectsOverlap(list[i], list[j], 8)) {
        problems.push(`Nodes "${list[i].id}" and "${list[j].id}" overlap.`);
      }
    }
  }

  const routedList = [];
  for (const flow of asArray(df.flows)) {
    if (!nodes.has(flow.from) || !nodes.has(flow.to)) {
      problems.push(`Flow "${flow.label}" references unknown node.`);
      continue;
    }
    const routed = pathFor(flow);
    const segs = pointsToSegments(routed.points);
    routedList.push({ flow, points: routed.points, segs });
    for (const seg of segs) {
      if (Math.abs(seg.start[0] - seg.end[0]) > 1 && Math.abs(seg.start[1] - seg.end[1]) > 1) {
        problems.push(`Flow "${flow.label}" contains diagonal segment.`);
      }
      for (const n of nodes.values()) {
        if (n.id === flow.from || n.id === flow.to) {
          if (segmentEntersRectInterior(seg, n, 3)) {
            problems.push(`Flow "${flow.label}" enters interior of endpoint "${n.id}".`);
          }
          continue;
        }
        if (segmentIntersectsRect(seg, n, 3)) {
          problems.push(`Flow "${flow.label}" crosses node "${n.id}".`);
        }
      }
    }
  }
  for (let i = 0; i < routedList.length; i += 1) {
    for (let j = i + 1; j < routedList.length; j += 1) {
      if (pathsProperlyCross([routedList[i].points], [routedList[j].points])) {
        problems.push(`Flow "${routedList[i].flow.label}" crosses "${routedList[j].flow.label}".`);
      }
    }
  }
  if (problems.length) {
    throw new Error(`Dataflow layout validation failed:\n- ${problems.join('\n- ')}`);
  }
}

function renderStage(stage, idx) {
  const cx = stageX(idx);
  const x = cx - layout.stageW / 2;
  const h = stageBottomY - layout.stageY;
  const label = `${String(idx + 1).padStart(2, '0')} / ${stage.label}`;
  const lw = Math.max(84, estimateTextPx(label, 9, true) + 18);
  return `          <rect x="${x}" y="${layout.stageY}" width="${layout.stageW}" height="${h}" rx="10" class="c-lane" stroke-width="1"/>
          <rect x="${cx - lw / 2}" y="${layout.stageY - 7}" width="${lw}" height="14" rx="3" class="c-mask"/>
          <text x="${cx}" y="${layout.stageY + 3}" class="t-mono t-muted" font-size="9" font-weight="600" text-anchor="middle">${esc(label)}</text>`;
}

function renderNode(n) {
  const isFocal = n.focal === true;
  const baseFill = componentFill[n.type] || 'c-external';
  const cls = isFocal ? `${baseFill} is-focal` : baseFill;
  const accent = isFocal ? 't-focal' : (componentText[n.type] || 't-muted');
  const sw = isFocal ? '1.8' : '1';
  const bottomNote = [n.tag, n.src].filter(Boolean).join(' · ');
  const hasBadge = Boolean(n.badge);

  const badgeSvg = hasBadge
    ? (() => {
        const bw = Math.max(26, estimateTextPx(n.badge, 7, true) + 10);
        const bCls = isFocal ? 'c-badge-focal' : 'c-badge';
        return `\n          <rect x="${n.x + 6}" y="${n.y + 6}" width="${bw}" height="12" rx="2" class="${bCls}" stroke-width="0.8"/>
          <text x="${n.x + 6 + bw / 2}" y="${n.y + 15}" class="t-mono ${accent}" font-size="6.5" font-weight="600" text-anchor="middle">${esc(n.badge)}</text>`;
      })()
    : '';

  const titleY = hasBadge
    ? n.y + (n.sublabel || bottomNote ? 30 : 37)
    : n.y + (n.sublabel || bottomNote ? 24 : 36);
  const sub = n.sublabel
    ? `\n          <text x="${n.cx}" y="${titleY + 16}" class="t-mono t-muted" font-size="8" text-anchor="middle">${esc(n.sublabel)}</text>`
    : '';
  const noteSvg = bottomNote
    ? `\n          <text x="${n.cx}" y="${n.y + n.height - 7}" class="t-mono ${accent}" font-size="7" text-anchor="middle">${esc(bottomNote)}</text>`
    : '';

  return `          <rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="7" class="c-mask"/>
          <rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="7" class="${cls}"${animateAttr(df.meta, 'node', nodeSteps.get(n.id))} stroke-width="${sw}"/>${badgeSvg}
          <text x="${n.cx}" y="${titleY}" class="t-primary" font-size="11" font-weight="600" text-anchor="middle">${esc(n.label)}</text>${sub}${noteSvg}`;
}

function renderFlowPath(flow, idx) {
  const [cls, marker] = arrowClassMap[flow.variant || 'default'] || arrowClassMap.default;
  const routed = pathFor(flow);
  const sw = flow.width || (flow.variant === 'emphasis' ? 1.6 : 1.25);
  return `          <path d="${routed.d}" class="${cls}"${animateAttr(df.meta, 'edge', idx)} stroke-width="${sw}" marker-end="url(#${marker})"/>`;
}

function renderFlowLabel(flow) {
  const [lx, ly] = labelPoint(flow, pathFor(flow).points);
  const lw = Math.max(40, Math.max(estimateTextPx(flow.label, 8, true), estimateTextPx(flow.classification || '', 7, true)) + 14);
  const lh = flow.classification ? 25 : 14;
  const clsText = flow.classification
    ? `\n          <text x="${lx}" y="${ly + 11}" class="t-mono t-dim" font-size="7" text-anchor="middle">${esc(flow.classification)}</text>`
    : '';
  return `          <rect x="${lx - lw / 2}" y="${ly - 10}" width="${lw}" height="${lh}" rx="3" class="c-mask"/>
          <text x="${lx}" y="${ly}" class="t-mono ${variantAccent(flow.variant)}" font-size="8" font-weight="600" text-anchor="middle">${esc(flow.label)}</text>${clsText}`;
}

function renderLegend() {
  const lineY = viewBox[1] - 40;
  const y = viewBox[1] - 18;
  return `          <line x1="36" y1="${lineY}" x2="${viewBox[0] - 36}" y2="${lineY}" class="c-grid" stroke-width="1"/>
          <text x="36" y="${y}" class="t-mono t-muted" font-size="9" font-weight="600">LEGEND</text>
          <path d="M 116 ${y - 4} L 146 ${y - 4}" class="a-emphasis" stroke-width="1.6" marker-end="url(#arrowhead-emphasis)"/>
          <text x="154" y="${y}" class="t-muted" font-size="10">核心数据流</text>
          <path d="M 244 ${y - 4} L 274 ${y - 4}" class="a-security" stroke-width="1.25" marker-end="url(#arrowhead-security)"/>
          <text x="282" y="${y}" class="t-muted" font-size="10">隐私 / 策略隔离</text>
          <path d="M 396 ${y - 4} L 426 ${y - 4}" class="a-dashed" stroke-width="1.25" marker-end="url(#arrowhead-dashed)"/>
          <text x="434" y="${y}" class="t-muted" font-size="10">异步批处理</text>`;
}

function renderSvg() {
  const autoDesc = `数据流图包含 ${stageCount} 个阶段与 ${nodes.size} 个处理节点。`;
  return `        <svg viewBox="0 0 ${viewBox[0]} ${viewBox[1]}" ${svgRootAttrs(df.meta)}>
${svgA11yTags(df.meta, autoDesc)}
${renderDefinitions()}

          <rect width="100%" height="100%" class="c-bg-rect"/>
          <rect width="100%" height="100%" fill="url(#grid)"/>

          <!-- Stages -->
${asArray(df.stages).map(renderStage).join('\n\n')}

          <!-- Flows -->
${asArray(df.flows).map(renderFlowPath).join('\n')}

          <!-- Nodes -->
${[...nodes.values()].map(renderNode).join('\n\n')}

          <!-- Flow Labels -->
${asArray(df.flows).map(renderFlowLabel).join('\n')}

          <!-- Legend -->
${renderLegend()}
        </svg>`;
}

validateDataflow();
writeDiagram({
  outPath,
  template,
  meta: df.meta,
  defaultEyebrow: 'DATAFLOW · 数据血缘与管线图',
  footerLabel: 'Dataflow Mode',
  svg: renderSvg(),
  cards: df.cards,
});
