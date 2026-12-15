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
  arrowClassMap,
  variantAccent,
} from '../shared/geometry.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const { diagram: lc, template, outPath } = loadDiagram({
  rendererDir: __dirname,
  diagramType: 'lifecycle',
});

const layout = {
  phaseXs: [110, 290, 470, 650, 830],
  midXs: [190, 470, 750],
  termXs: [190, 470, 750],
  phaseY: 64,
  midY: 220,
  termY: 376,
  bandH: 120,
  bandX: 36,
  bandW: 888,
  defaultW: 132,
  defaultH: 64,
  legendH: 52,
};

const viewBox = lc.meta?.viewBox || [960, layout.termY + layout.bandH + layout.legendH + 22];

function bandFor(laneId) {
  if (laneId === 'main') return 'phase';
  if (laneId === 'terminal') return 'terminal';
  return 'middle';
}

function measureState(s) {
  const band = bandFor(s.lane);
  const w = s.width ?? layout.defaultW;
  const h = s.height ?? layout.defaultH;
  const xs = band === 'phase' ? layout.phaseXs : (band === 'terminal' ? layout.termXs : layout.midXs);
  const baseY = band === 'phase' ? layout.phaseY : (band === 'terminal' ? layout.termY : layout.midY);
  const cx = xs[s.col] ?? NaN;
  const cy = baseY + 66 + (s.yOffset || 0);
  return { ...s, x: cx - w / 2, y: cy - h / 2, width: w, height: h, cx, cy };
}

const laneIds = new Set(asArray(lc.lanes).map((l) => l.id));
const states = new Map(asArray(lc.states).map((s) => [s.id, measureState(s)]));
const stateSteps = new Map(asArray(lc.states).map((s, i) => [s.id, i]));

// active 不再占用 c-focal，确保业务语义与 focal 高亮描边彻底解耦
const typeClass = {
  start: 'c-backend',
  active: 'c-frontend',
  waiting: 'c-cloud',
  decision: 'c-messagebus',
  success: 'c-success',
  failure: 'c-security',
  neutral: 'c-database',
  external: 'c-external',
};

const textClass = {
  start: 't-backend',
  active: 't-frontend',
  waiting: 't-cloud',
  decision: 't-messagebus',
  success: 't-success',
  failure: 't-security',
  neutral: 't-database',
  external: 't-external',
};

function routeVia(tr, start, end) {
  if (tr.via) return tr.via;
  const route = tr.route || 'auto';
  if (route === 'straight') return [];
  if (route === 'drop') {
    if (start[1] === end[1]) return [];
    const midY = (start[1] + end[1]) / 2;
    return [[start[0], midY], [end[0], midY]];
  }
  if (route === 'bottom-channel') {
    const cy = tr.channelY ?? layout.termY + layout.bandH + 12;
    return [[start[0], cy], [end[0], cy]];
  }
  if (route === 'top-channel') {
    const cy = tr.channelY ?? layout.phaseY - 12;
    return [[start[0], cy], [end[0], cy]];
  }
  if (route === 'right-channel') {
    const cx = tr.channelX ?? layout.bandX + layout.bandW - 14;
    return [[cx, start[1]], [cx, end[1]]];
  }
  if (route === 'left-channel') {
    const cx = tr.channelX ?? layout.bandX + 14;
    return [[cx, start[1]], [cx, end[1]]];
  }
  if (Math.abs(start[0] - end[0]) < 2 || Math.abs(start[1] - end[1]) < 2) return [];
  const midX = (start[0] + end[0]) / 2;
  return [[midX, start[1]], [midX, end[1]]];
}

const pathCache = new Map();
function pathFor(tr) {
  if (pathCache.has(tr)) return pathCache.get(tr);
  const from = states.get(tr.from);
  const to = states.get(tr.to);
  const start = anchor(from, chosenSide(tr.fromSide, defaultFromSide(from, to)));
  const end = anchor(to, chosenSide(tr.toSide, defaultToSide(from, to)));
  const points = [start, ...routeVia(tr, start, end), end];
  const routed = { d: roundedPath(points, tr.cornerRadius ?? 8), points };
  pathCache.set(tr, routed);
  return routed;
}

function validateLifecycle() {
  const problems = [];
  if (states.size !== asArray(lc.states).length) problems.push('State ids must be unique.');
  const focalCount = [...states.values()].filter((s) => s.focal === true).length;
  if (focalCount > 3) problems.push(`Focal budget exceeded: ${focalCount} > 3.`);

  for (const s of states.values()) {
    if (!laneIds.has(s.lane)) problems.push(`State "${s.id}" references unknown lane "${s.lane}".`);
    if (!isFinitePoint(s.x, s.y, s.width, s.height) || s.width <= 0 || s.height <= 0) {
      problems.push(`State "${s.id}" invalid coordinates.`);
      continue;
    }
    const minH = 38 + (s.sublabel ? 14 : 0) + (s.tag ? 14 : 0);
    if (s.height < minH) {
      problems.push(`State "${s.id}" height (${s.height}px) is too small for its content (need >= ${minH}px).`);
    }
    if (estimateTextPx(s.label, 11, false) > s.width - 10) {
      problems.push(`State "${s.id}" label "${s.label}" wider than ${s.width}px.`);
    }
    if (s.sublabel && estimateTextPx(s.sublabel, 8, true) > s.width - 10) {
      problems.push(`State "${s.id}" sublabel "${s.sublabel}" wider than ${s.width}px.`);
    }
    if (s.tag && estimateTextPx(s.tag, 7, true) > s.width - 10) {
      problems.push(`State "${s.id}" tag "${s.tag}" wider than ${s.width}px.`);
    }
  }
  const list = [...states.values()];
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      if (rectsOverlap(list[i], list[j], 8)) problems.push(`States "${list[i].id}" and "${list[j].id}" overlap.`);
    }
  }
  const routedList = [];
  for (const tr of asArray(lc.transitions)) {
    if (!states.has(tr.from) || !states.has(tr.to)) {
      problems.push(`Transition "${tr.from}->${tr.to}" references unknown state.`);
      continue;
    }
    const routed = pathFor(tr);
    const segs = pointsToSegments(routed.points);
    routedList.push({ tr, points: routed.points, segs });
    for (const seg of segs) {
      if (Math.abs(seg.start[0] - seg.end[0]) > 1 && Math.abs(seg.start[1] - seg.end[1]) > 1) {
        problems.push(`Transition "${tr.from}->${tr.to}" contains diagonal segment.`);
      }
      for (const s of states.values()) {
        if (s.id === tr.from || s.id === tr.to) {
          if (segmentEntersRectInterior(seg, s, 3)) {
            problems.push(`Transition "${tr.from}->${tr.to}" enters interior of endpoint "${s.id}".`);
          }
          continue;
        }
        if (segmentIntersectsRect(seg, s, 3)) {
          problems.push(`Transition "${tr.from}->${tr.to}" crosses state "${s.id}".`);
        }
      }
    }
  }
  for (let i = 0; i < routedList.length; i += 1) {
    for (let j = i + 1; j < routedList.length; j += 1) {
      if (pathsProperlyCross([routedList[i].points], [routedList[j].points])) {
        problems.push(`Transition "${routedList[i].tr.from}->${routedList[i].tr.to}" crosses "${routedList[j].tr.from}->${routedList[j].tr.to}".`);
      }
    }
  }
  if (problems.length) {
    throw new Error(`Lifecycle layout validation failed:\n- ${problems.join('\n- ')}`);
  }
}

function renderBands() {
  const byBand = new Map();
  for (const l of asArray(lc.lanes)) {
    const b = bandFor(l.id);
    if (!byBand.has(b)) byBand.set(b, l.label);
  }
  const specs = [
    ['phase', layout.phaseY, '01'],
    ['middle', layout.midY, '02'],
    ['terminal', layout.termY, '03'],
  ];
  return specs
    .filter(([key]) => byBand.has(key))
    .map(([key, y, num]) => {
      const label = `${num} / ${byBand.get(key)}`;
      const lw = Math.max(88, estimateTextPx(label, 9, true) + 18);
      return `          <rect x="${layout.bandX}" y="${y}" width="${layout.bandW}" height="${layout.bandH}" rx="10" class="c-lane" stroke-width="1"/>
          <rect x="${layout.bandX + 12}" y="${y - 7}" width="${lw}" height="14" rx="3" class="c-mask"/>
          <text x="${layout.bandX + 12 + lw / 2}" y="${y + 3}" class="t-mono t-muted" font-size="9" font-weight="600" text-anchor="middle">${esc(label)}</text>`;
    })
    .join('\n\n');
}

function renderState(s) {
  const isFocal = s.focal === true;
  const baseFill = typeClass[s.type] || 'c-external';
  const cls = isFocal ? `${baseFill} is-focal` : baseFill;
  const accent = isFocal ? 't-focal' : (textClass[s.type] || 't-muted');
  const sw = isFocal ? '1.8' : '1';
  const step = s.step
    ? `\n          <text x="${s.x + 10}" y="${s.y + 15}" class="t-mono ${accent}" font-size="7.5" font-weight="600">${esc(s.step)}</text>`
    : '';
  const sub = s.sublabel
    ? `\n          <text x="${s.cx}" y="${s.y + 42}" class="t-mono t-muted" font-size="8" text-anchor="middle">${esc(s.sublabel)}</text>`
    : '';
  const tag = s.tag
    ? `\n          <text x="${s.cx}" y="${s.y + s.height - 8}" class="t-mono ${accent}" font-size="7" text-anchor="middle">${esc(s.tag)}</text>`
    : '';
  return `          <rect x="${s.x}" y="${s.y}" width="${s.width}" height="${s.height}" rx="8" class="c-mask"/>
          <rect x="${s.x}" y="${s.y}" width="${s.width}" height="${s.height}" rx="8" class="${cls}"${animateAttr(lc.meta, 'node', stateSteps.get(s.id))} stroke-width="${sw}"/>${step}
          <text x="${s.cx}" y="${s.y + (s.sublabel || s.tag ? 24 : 36)}" class="t-primary" font-size="11" font-weight="600" text-anchor="middle">${esc(s.label)}</text>${sub}${tag}`;
}

function renderTransitionPath(tr, idx) {
  const [cls, marker] = arrowClassMap[tr.variant || 'default'] || arrowClassMap.default;
  const routed = pathFor(tr);
  const sw = tr.width || (tr.variant === 'emphasis' ? 1.6 : 1.25);
  return `          <path d="${routed.d}" class="${cls}"${animateAttr(lc.meta, 'edge', idx)} stroke-width="${sw}" marker-end="url(#${marker})"/>`;
}

function renderTransitionLabel(tr) {
  if (!tr.label && !tr.note) return '';
  const [lx, ly] = labelPoint(tr, pathFor(tr).points);
  const primary = tr.label || tr.note;
  const secondary = tr.label && tr.note ? tr.note : '';
  const lw = Math.max(36, Math.max(estimateTextPx(primary, 8, true), estimateTextPx(secondary, 7, true)) + 14);
  const lh = secondary ? 25 : 14;
  const secSvg = secondary
    ? `\n          <text x="${lx}" y="${ly + 11}" class="t-mono t-dim" font-size="7" text-anchor="middle">${esc(secondary)}</text>`
    : '';
  return `          <rect x="${lx - lw / 2}" y="${ly - 10}" width="${lw}" height="${lh}" rx="3" class="c-mask"/>
          <text x="${lx}" y="${ly}" class="t-mono ${tr.label ? variantAccent(tr.variant) : 't-dim'}" font-size="8" font-weight="600" text-anchor="middle">${esc(primary)}</text>${secSvg}`;
}

function renderLegend() {
  const lineY = viewBox[1] - 40;
  const y = viewBox[1] - 18;
  return `          <line x1="${layout.bandX}" y1="${lineY}" x2="${viewBox[0] - layout.bandX}" y2="${lineY}" class="c-grid" stroke-width="1"/>
          <text x="${layout.bandX}" y="${y}" class="t-mono t-muted" font-size="9" font-weight="600">LEGEND</text>
          <rect x="108" y="${y - 9}" width="14" height="10" rx="2" class="c-frontend" stroke-width="1"/>
          <text x="128" y="${y}" class="t-muted" font-size="10">活跃执行态</text>
          <rect x="216" y="${y - 9}" width="14" height="10" rx="2" class="c-cloud" stroke-width="1"/>
          <text x="236" y="${y}" class="t-muted" font-size="10">挂起 / 等待</text>
          <rect x="328" y="${y - 9}" width="14" height="10" rx="2" class="c-success" stroke-width="1"/>
          <text x="348" y="${y}" class="t-muted" font-size="10">成功终态</text>
          <rect x="432" y="${y - 9}" width="14" height="10" rx="2" class="c-security" stroke-width="1"/>
          <text x="452" y="${y}" class="t-muted" font-size="10">失败 / 终止</text>
          <rect x="548" y="${y - 9}" width="14" height="10" rx="2" class="c-backend is-focal" stroke-width="1.8"/>
          <text x="568" y="${y}" class="t-muted" font-size="10">核心焦点框</text>`;
}

function renderSvg() {
  const autoDesc = `生命周期图包含 ${states.size} 个状态节点与 ${asArray(lc.transitions).length} 条状态流转。`;
  return `        <svg viewBox="0 0 ${viewBox[0]} ${viewBox[1]}" ${svgRootAttrs(lc.meta)}>
${svgA11yTags(lc.meta, autoDesc)}
${renderDefinitions()}

          <rect width="100%" height="100%" class="c-bg-rect"/>
          <rect width="100%" height="100%" fill="url(#grid)"/>

          <!-- Bands -->
${renderBands()}

          <!-- Transitions -->
${asArray(lc.transitions).map(renderTransitionPath).join('\n')}

          <!-- States -->
${[...states.values()].map(renderState).join('\n\n')}

          <!-- Transition Labels -->
${asArray(lc.transitions).map(renderTransitionLabel).join('\n')}

          <!-- Legend -->
${renderLegend()}
        </svg>`;
}

validateLifecycle();
writeDiagram({
  outPath,
  template,
  meta: lc.meta,
  defaultEyebrow: 'LIFECYCLE · 状态机与生命周期图',
  footerLabel: 'Lifecycle Mode',
  svg: renderSvg(),
  cards: lc.cards,
});
