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
const { diagram: wf, template, outPath } = loadDiagram({
  rendererDir: __dirname,
  diagramType: 'workflow',
});

const layout = {
  colXs: [96, 240, 384, 528, 672, 816],
  defaultW: 118,
  defaultH: 68,
  laneX: 24,
  laneW: 932,
  laneY: 64,
  laneH: 130,
  laneGap: 18,
  laneTitleH: 26,
  legendH: 52,
};

const lanes = new Map(asArray(wf.lanes).map((l, idx) => [l.id, { ...l, index: idx }]));
const laneTop = (laneId) => layout.laneY + (lanes.get(laneId)?.index ?? 0) * (layout.laneH + layout.laneGap);

function measureNode(n) {
  const lane = lanes.get(n.lane);
  const w = n.width ?? layout.defaultW;
  const h = n.height ?? layout.defaultH;
  const cx = layout.colXs[n.col] ?? NaN;
  const x = cx - w / 2;
  const cy = lane ? laneTop(n.lane) + layout.laneTitleH + (layout.laneH - layout.laneTitleH) / 2 + (n.yOffset || 0) : NaN;
  const y = cy - h / 2;
  return { ...n, x, y, width: w, height: h, cx, cy };
}

const nodes = new Map(asArray(wf.nodes).map((n) => [n.id, measureNode(n)]));
const bottomY = layout.laneY + Math.max(1, lanes.size) * layout.laneH + Math.max(0, lanes.size - 1) * layout.laneGap;
const viewBox = wf.meta?.viewBox || [980, bottomY + layout.legendH + 24];

const mainStepMap = new Map(asArray(wf.mainPath).map((id, i) => [id, i]));
function nodeStep(n) {
  return mainStepMap.has(n.id) ? mainStepMap.get(n.id) : n.col;
}

function routeVia(edge, from, to, start, end) {
  if (edge.via) return edge.via;
  const route = edge.route || 'auto';
  if (route === 'straight') return [];
  if (route === 'drop') {
    const bias = edge.bias ?? 0.5;
    if (start[1] === end[1]) return [];
    if (edge.fromSide === 'bottom' || edge.toSide === 'top') {
      const midY = start[1] + (end[1] - start[1]) * bias;
      return [[start[0], midY], [end[0], midY]];
    }
    const midX = start[0] + (end[0] - start[0]) * bias;
    return [[midX, start[1]], [midX, end[1]]];
  }
  if (route === 'outside-right') {
    const cx = edge.channelX ?? layout.laneX + layout.laneW - 14;
    return [[cx, start[1]], [cx, end[1]]];
  }
  if (route === 'return-left') {
    const cx = edge.channelX ?? layout.laneX + 18;
    return [[cx, start[1]], [cx, end[1]]];
  }
  if (route === 'bottom-channel') {
    const cy = edge.channelY ?? bottomY + 12;
    return [[start[0], cy], [end[0], cy]];
  }
  if (route === 'up-channel') {
    const cy = edge.channelY ?? layout.laneY - 12;
    return [[start[0], cy], [end[0], cy]];
  }
  if (Math.abs(start[0] - end[0]) < 2 || Math.abs(start[1] - end[1]) < 2) return [];
  const midX = (start[0] + end[0]) / 2;
  return [[midX, start[1]], [midX, end[1]]];
}

const pathCache = new Map();
function pathFor(edge) {
  if (pathCache.has(edge)) return pathCache.get(edge);
  const from = nodes.get(edge.from);
  const to = nodes.get(edge.to);
  const start = anchor(from, chosenSide(edge.fromSide, defaultFromSide(from, to)));
  const end = anchor(to, chosenSide(edge.toSide, defaultToSide(from, to)));
  const points = [start, ...routeVia(edge, from, to, start, end), end];
  const routed = { d: roundedPath(points, 8), points };
  pathCache.set(edge, routed);
  return routed;
}

function validateWorkflow() {
  const problems = [];
  if (nodes.size !== asArray(wf.nodes).length) problems.push('Node ids must be unique.');
  const focalCount = [...nodes.values()].filter((n) => n.focal === true).length;
  if (focalCount > 3) problems.push(`Focal budget exceeded: ${focalCount} > 3.`);

  for (const ph of asArray(wf.phases)) {
    if (ph.fromCol > ph.toCol) problems.push(`Phase "${ph.id}" has fromCol (${ph.fromCol}) > toCol (${ph.toCol}).`);
  }
  for (const gr of asArray(wf.groups)) {
    if (!lanes.has(gr.lane)) problems.push(`Group "${gr.id}" references unknown lane "${gr.lane}".`);
    if (gr.fromCol > gr.toCol) problems.push(`Group "${gr.id}" has fromCol (${gr.fromCol}) > toCol (${gr.toCol}).`);
  }

  for (const n of nodes.values()) {
    if (!lanes.has(n.lane)) {
      problems.push(`Node "${n.id}" references unknown lane "${n.lane}".`);
      continue;
    }
    if (!isFinitePoint(n.x, n.y, n.width, n.height) || n.width <= 0 || n.height <= 0) {
      problems.push(`Node "${n.id}" has invalid coordinates.`);
      continue;
    }
    const lt = laneTop(n.lane);
    if (n.x < layout.laneX + 4 || n.x + n.width > layout.laneX + layout.laneW - 4 || n.y < lt + 12 || n.y + n.height > lt + layout.laneH - 4) {
      problems.push(`Node "${n.id}" extends outside its lane "${n.lane}" bounds.`);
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
      problems.push(`Label "${n.label}" is wider than node "${n.id}" (${n.width}px).`);
    }
    if (n.sublabel && estimateTextPx(n.sublabel, 8, true) > n.width - 10) {
      problems.push(`Sublabel "${n.sublabel}" is wider than node "${n.id}" (${n.width}px).`);
    }
    if (bottomNote && estimateTextPx(bottomNote, 7, true) > n.width - 10) {
      problems.push(`Bottom note "${bottomNote}" is wider than node "${n.id}" (${n.width}px).`);
    }
  }

  const list = [...nodes.values()];
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      if (rectsOverlap(list[i], list[j], 8)) {
        problems.push(`Nodes "${list[i].id}" and "${list[j].id}" overlap or are <8px apart.`);
      }
    }
  }

  const routedList = [];
  for (const edge of asArray(wf.edges)) {
    if (!nodes.has(edge.from) || !nodes.has(edge.to)) {
      problems.push(`Edge "${edge.from}->${edge.to}" references unknown node.`);
      continue;
    }
    const routed = pathFor(edge);
    const segs = pointsToSegments(routed.points);
    routedList.push({ edge, points: routed.points, segs });
    for (const seg of segs) {
      if (Math.abs(seg.start[0] - seg.end[0]) > 1 && Math.abs(seg.start[1] - seg.end[1]) > 1) {
        problems.push(`Edge "${edge.from}->${edge.to}" contains diagonal segment.`);
      }
      for (const n of nodes.values()) {
        if (n.id === edge.from || n.id === edge.to) {
          if (segmentEntersRectInterior(seg, n, 3)) {
            problems.push(`Edge "${edge.from}->${edge.to}" enters interior of endpoint "${n.id}".`);
          }
          continue;
        }
        if (segmentIntersectsRect(seg, n, 3)) {
          problems.push(`Edge "${edge.from}->${edge.to}" crosses node "${n.id}".`);
        }
      }
    }
  }

  for (let i = 0; i < routedList.length; i += 1) {
    for (let j = i + 1; j < routedList.length; j += 1) {
      if (pathsProperlyCross([routedList[i].points], [routedList[j].points])) {
        problems.push(`Edge "${routedList[i].edge.from}->${routedList[i].edge.to}" crosses "${routedList[j].edge.from}->${routedList[j].edge.to}".`);
      }
    }
  }

  if (problems.length) {
    throw new Error(`Workflow layout validation failed:\n- ${problems.join('\n- ')}`);
  }
}

function renderLane(lane, index) {
  const y = layout.laneY + index * (layout.laneH + layout.laneGap);
  const isEx = lane.variant === 'exception';
  const cls = isEx ? 'c-security-group' : 'c-lane';
  const labelCls = isEx ? 't-mono t-security' : 't-mono t-muted';
  const prefix = isEx ? 'EX' : String(index + 1).padStart(2, '0');
  const titleText = `${prefix} / ${lane.label}`;
  const labelW = Math.max(88, estimateTextPx(titleText, 9, true) + 18);
  return `          <rect x="${layout.laneX}" y="${y}" width="${layout.laneW}" height="${layout.laneH}" rx="10" class="${cls}" stroke-width="1"/>
          <rect x="${layout.laneX + 12}" y="${y - 7}" width="${labelW}" height="14" rx="3" class="c-mask"/>
          <text x="${layout.laneX + 12 + labelW / 2}" y="${y + 3}" class="${labelCls}" font-size="9" font-weight="600" text-anchor="middle">${esc(titleText)}</text>`;
}

function renderPhase(phase) {
  const x1 = (layout.colXs[phase.fromCol] ?? 96) - 52;
  const x2 = (layout.colXs[phase.toCol] ?? 816) + 52;
  const cx = (x1 + x2) / 2;
  const [lineCls] = arrowClassMap[phase.variant || 'default'] || arrowClassMap.default;
  const textCls = variantAccent(phase.variant);
  const tw = Math.max(60, estimateTextPx(phase.label, 8, true) + 16);
  return `          <line x1="${x1}" y1="30" x2="${x2}" y2="30" class="${lineCls}" stroke-width="1"/>
          <rect x="${cx - tw / 2}" y="22" width="${tw}" height="15" rx="3" class="c-mask"/>
          <text x="${cx}" y="33" class="t-mono ${textCls}" font-size="8" font-weight="600" text-anchor="middle">${esc(phase.label)}</text>`;
}

function renderGroup(group) {
  const x1 = (layout.colXs[group.fromCol] ?? 96) - 62;
  const x2 = (layout.colXs[group.toCol] ?? 816) + 62;
  const y = laneTop(group.lane) + 14;
  const h = layout.laneH - 22;
  const cls = group.variant === 'security' ? 'c-security-group' : 'c-region';
  const tw = Math.max(54, estimateTextPx(group.label, 7.5, true) + 14);
  return `          <rect x="${x1}" y="${y}" width="${x2 - x1}" height="${h}" rx="8" class="${cls}" stroke-width="1"/>
          <rect x="${x1 + 8}" y="${y - 6}" width="${tw}" height="12" rx="3" class="c-mask"/>
          <text x="${x1 + 8 + tw / 2}" y="${y + 3}" class="t-mono ${variantAccent(group.variant)}" font-size="7.5" font-weight="600" text-anchor="middle">${esc(group.label)}</text>`;
}

function renderNode(n) {
  const isFocal = n.focal === true;
  const baseFill = componentFill[n.type] || 'c-external';
  const cls = isFocal ? `${baseFill} is-focal` : baseFill;
  const accent = isFocal ? 't-focal' : (componentText[n.type] || 't-muted');
  const strokeW = isFocal ? '1.8' : '1';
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
    ? n.y + (n.sublabel || bottomNote ? 30 : 38)
    : n.y + (n.sublabel || bottomNote ? 24 : 37);
  const sub = n.sublabel
    ? `\n          <text x="${n.cx}" y="${titleY + 17}" class="t-mono t-muted" font-size="8" text-anchor="middle">${esc(n.sublabel)}</text>`
    : '';
  const noteSvg = bottomNote
    ? `\n          <text x="${n.cx}" y="${n.y + n.height - 7}" class="t-mono ${accent}" font-size="7" text-anchor="middle">${esc(bottomNote)}</text>`
    : '';

  return `          <rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="7" class="c-mask"/>
          <rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="7" class="${cls}"${animateAttr(wf.meta, 'node', nodeStep(n))} stroke-width="${strokeW}"/>${badgeSvg}
          <text x="${n.cx}" y="${titleY}" class="t-primary" font-size="11" font-weight="600" text-anchor="middle">${esc(n.label)}</text>${sub}${noteSvg}`;
}

function renderEdgePath(edge, idx) {
  const [cls, marker] = arrowClassMap[edge.variant || 'default'] || arrowClassMap.default;
  const routed = pathFor(edge);
  const sw = edge.width || (edge.variant === 'emphasis' ? 1.6 : 1.25);
  return `          <path d="${routed.d}" class="${cls}"${animateAttr(wf.meta, 'edge', idx)} stroke-width="${sw}" marker-end="url(#${marker})"/>`;
}

function renderEdgeLabel(edge) {
  if (!edge.label) return '';
  const [lx, ly] = labelPoint(edge, pathFor(edge).points);
  const w = Math.max(36, estimateTextPx(edge.label, 8, true) + 12);
  return `          <rect x="${lx - w / 2}" y="${ly - 10}" width="${w}" height="14" rx="3" class="c-mask"/>
          <text x="${lx}" y="${ly}" class="t-mono ${variantAccent(edge.variant)}" font-size="8" font-weight="600" text-anchor="middle">${esc(edge.label)}</text>`;
}

function renderLegend() {
  const lineY = viewBox[1] - 40;
  const y = viewBox[1] - 18;
  return `          <line x1="${layout.laneX}" y1="${lineY}" x2="${viewBox[0] - layout.laneX}" y2="${lineY}" class="c-grid" stroke-width="1"/>
          <text x="${layout.laneX}" y="${y}" class="t-mono t-muted" font-size="9" font-weight="600">LEGEND</text>
          <rect x="104" y="${y - 9}" width="14" height="10" rx="2" class="c-backend is-focal" stroke-width="1.8"/>
          <text x="124" y="${y}" class="t-muted" font-size="10">核心步骤框</text>
          <rect x="216" y="${y - 9}" width="14" height="10" rx="2" class="c-backend" stroke-width="1"/>
          <text x="236" y="${y}" class="t-muted" font-size="10">执行服务</text>
          <rect x="316" y="${y - 9}" width="14" height="10" rx="2" class="c-security" stroke-width="1"/>
          <text x="336" y="${y}" class="t-muted" font-size="10">门禁 / 异常</text>
          <path d="M 436 ${y - 4} L 466 ${y - 4}" class="a-emphasis" stroke-width="1.6" marker-end="url(#arrowhead-emphasis)"/>
          <text x="474" y="${y}" class="t-muted" font-size="10">主干路径</text>`;
}

function renderSvg() {
  const autoDesc = `工作流图包含 ${lanes.size} 条泳道与 ${nodes.size} 个步骤节点。`;
  return `        <svg viewBox="0 0 ${viewBox[0]} ${viewBox[1]}" ${svgRootAttrs(wf.meta)}>
${svgA11yTags(wf.meta, autoDesc)}
${renderDefinitions()}

          <rect width="100%" height="100%" class="c-bg-rect"/>
          <rect width="100%" height="100%" fill="url(#grid)"/>

          <!-- Swimlanes -->
${asArray(wf.lanes).map(renderLane).join('\n\n')}

          <!-- Phases & Groups -->
${asArray(wf.phases).map(renderPhase).join('\n')}
${asArray(wf.groups).map(renderGroup).join('\n')}

          <!-- Edges -->
${asArray(wf.edges).map(renderEdgePath).join('\n')}

          <!-- Nodes -->
${[...nodes.values()].map(renderNode).join('\n\n')}

          <!-- Edge Labels -->
${asArray(wf.edges).map(renderEdgeLabel).join('\n')}

          <!-- Legend -->
${renderLegend()}
        </svg>`;
}

validateWorkflow();
writeDiagram({
  outPath,
  template,
  meta: wf.meta,
  defaultEyebrow: 'WORKFLOW · 协同流程泳道图',
  footerLabel: 'Workflow Mode',
  svg: renderSvg(),
  cards: wf.cards,
});
