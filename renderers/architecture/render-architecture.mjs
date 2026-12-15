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
  DEFAULT_BADGE,
  arrowClassMap,
  variantAccent,
} from '../shared/geometry.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const { diagram: arch, template, outPath } = loadDiagram({
  rendererDir: __dirname,
  diagramType: 'architecture',
});

const layout = {
  defaultW: 156,
  defaultH: 82,
  margin: 40,
  boundaryPad: 32,
  boundaryExtraBottom: 24,
  legendH: 48,
};

function measureComponent(c) {
  const [x, y] = Array.isArray(c.pos) ? c.pos : [NaN, NaN];
  const [w, h] = Array.isArray(c.size) ? c.size : [layout.defaultW, layout.defaultH];
  return { ...c, x, y, width: w, height: h, cx: x + w / 2, cy: y + h / 2 };
}

const components = new Map(asArray(arch.components).map((c) => [c.id, measureComponent(c)]));
const componentSteps = new Map();
for (const [index, conn] of asArray(arch.connections).entries()) {
  if (!componentSteps.has(conn.from)) componentSteps.set(conn.from, index);
  if (!componentSteps.has(conn.to)) componentSteps.set(conn.to, index + 1);
}
for (const [index, c] of asArray(arch.components).entries()) {
  if (!componentSteps.has(c.id)) componentSteps.set(c.id, index);
}

function boundaryRect(boundary) {
  const members = asArray(boundary.wraps).map((id) => components.get(id)).filter(Boolean);
  if (!members.length) return null;
  const minX = Math.min(...members.map((m) => m.x));
  const minY = Math.min(...members.map((m) => m.y));
  const maxX = Math.max(...members.map((m) => m.x + m.width));
  const maxY = Math.max(...members.map((m) => m.y + m.height));
  const pad = boundary.pad ?? layout.boundaryPad;
  return {
    ...boundary,
    x: minX - pad,
    y: minY - pad,
    width: maxX - minX + pad * 2,
    height: maxY - minY + pad + layout.boundaryExtraBottom,
  };
}

const boundaries = asArray(arch.boundaries).map(boundaryRect).filter(Boolean);

const pathCache = new Map();
function routeVia(conn, start, end) {
  if (conn.via) return conn.via;
  switch (conn.route || 'auto') {
    case 'straight':
      return [];
    case 'orthogonal-h': {
      const midX = (start[0] + end[0]) / 2;
      return [[midX, start[1]], [midX, end[1]]];
    }
    case 'orthogonal-v': {
      const midY = (start[1] + end[1]) / 2;
      return [[start[0], midY], [end[0], midY]];
    }
    case 'auto':
    default: {
      if (Math.abs(start[0] - end[0]) < 2 || Math.abs(start[1] - end[1]) < 2) return [];
      const midX = (start[0] + end[0]) / 2;
      return [[midX, start[1]], [midX, end[1]]];
    }
  }
}

function pathFor(conn) {
  if (pathCache.has(conn)) return pathCache.get(conn);
  const from = components.get(conn.from);
  const to = components.get(conn.to);
  const start = anchor(from, chosenSide(conn.fromSide, defaultFromSide(from, to)));
  const end = anchor(to, chosenSide(conn.toSide, defaultToSide(from, to)));
  const points = [start, ...routeVia(conn, start, end), end];
  const routed = { d: roundedPath(points, 8), points };
  pathCache.set(conn, routed);
  return routed;
}

function autoViewBox() {
  let maxX = 0;
  let maxY = 0;
  for (const c of components.values()) {
    maxX = Math.max(maxX, c.x + c.width);
    maxY = Math.max(maxY, c.y + c.height);
  }
  for (const b of boundaries) {
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }
  for (const conn of asArray(arch.connections)) {
    if (!components.has(conn.from) || !components.has(conn.to)) continue;
    for (const [px, py] of pathFor(conn).points) {
      if (Number.isFinite(px)) maxX = Math.max(maxX, px);
      if (Number.isFinite(py)) maxY = Math.max(maxY, py);
    }
  }
  return [
    Math.ceil(Math.max(maxX + layout.margin, 640)),
    Math.ceil(maxY + layout.margin + layout.legendH),
  ];
}

const viewBox = arch.meta?.viewBox || autoViewBox();
const legendLineY = () => viewBox[1] - 42;
const legendY = () => viewBox[1] - 18;

function validateArchitecture() {
  const problems = [];
  if (components.size !== asArray(arch.components).length) {
    problems.push('Component ids must be unique.');
  }
  const focalCount = [...components.values()].filter((c) => c.focal === true).length;
  if (focalCount > 3) {
    problems.push(`Focal budget exceeded: ${focalCount} focal components (maximum 3 allowed).`);
  }

  for (const c of components.values()) {
    if (!isFinitePoint(c.x, c.y, c.width, c.height) || c.width <= 0 || c.height <= 0) {
      problems.push(`Component "${c.id}" has invalid pos/size.`);
      continue;
    }
    if (c.x < 0 || c.y < 0 || c.x + c.width > viewBox[0] || c.y + c.height > viewBox[1] - layout.legendH) {
      problems.push(`Component "${c.id}" falls outside canvas bounds ${viewBox[0]}x${viewBox[1] - layout.legendH}.`);
    }
    const badgeText = c.badge === '' ? '' : (c.badge ?? DEFAULT_BADGE[c.type] ?? 'SVC');
    const bottomNote = c.src || c.tag || '';
    const minH = 44 + (badgeText ? 14 : 0) + (c.sublabel ? 14 : 0) + (bottomNote ? 12 : 0);
    if (c.height < minH - 6) {
      problems.push(`Component "${c.id}" height (${c.height}px) is too small for its content (need >= ${minH - 6}px).`);
    }
    if (badgeText) {
      const bw = Math.max(28, estimateTextPx(badgeText, 7, true) + 12);
      if (bw > c.width - 16) problems.push(`Badge "${badgeText}" is wider than component "${c.id}".`);
    }
    const labelPx = estimateTextPx(c.label, 12, false);
    if (labelPx > c.width - 12) {
      problems.push(`Label "${c.label}" (~${Math.round(labelPx)}px) is wider than component "${c.id}" (${c.width}px).`);
    }
    if (c.sublabel) {
      const subPx = estimateTextPx(c.sublabel, 9, true);
      if (subPx > c.width - 12) {
        problems.push(`Sublabel "${c.sublabel}" (~${Math.round(subPx)}px) is wider than component "${c.id}" (${c.width}px).`);
      }
    }
    if (bottomNote) {
      const notePx = estimateTextPx(bottomNote, 7.5, true);
      if (notePx > c.width - 12) {
        problems.push(`Bottom note "${bottomNote}" (~${Math.round(notePx)}px) is wider than component "${c.id}" (${c.width}px).`);
      }
    }
  }

  const list = [...components.values()];
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      if (rectsOverlap(list[i], list[j], 10)) {
        problems.push(`Components "${list[i].id}" and "${list[j].id}" overlap or are <10px apart.`);
      }
    }
  }

  for (const b of asArray(arch.boundaries)) {
    for (const id of asArray(b.wraps)) {
      if (!components.has(id)) problems.push(`Boundary "${b.label}" wraps unknown component "${id}".`);
    }
  }
  for (const b of boundaries) {
    if (b.x < 0 || b.y < 0 || b.x + b.width > viewBox[0] || b.y + b.height > viewBox[1] - layout.legendH + 10) {
      problems.push(`Boundary "${b.label}" extends outside canvas bounds.`);
    }
  }

  const routedList = [];
  for (const conn of asArray(arch.connections)) {
    if (!components.has(conn.from)) problems.push(`Connection references unknown source "${conn.from}".`);
    if (!components.has(conn.to)) problems.push(`Connection references unknown target "${conn.to}".`);
    if (components.has(conn.from) && components.has(conn.to)) {
      const routed = pathFor(conn);
      const segs = pointsToSegments(routed.points);
      routedList.push({ conn, points: routed.points, segs });
      const [start, end] = [routed.points[0], routed.points[routed.points.length - 1]];
      if (Math.hypot(end[0] - start[0], end[1] - start[1]) < 20) {
        problems.push(`Connection "${conn.from}->${conn.to}" is too short (<20px).`);
      }
      for (const [px, py] of routed.points) {
        if (px < 0 || py < 0 || px > viewBox[0] || py > viewBox[1] - layout.legendH + 10) {
          problems.push(`Connection "${conn.from}->${conn.to}" point (${px},${py}) exceeds canvas bounds.`);
        }
      }
      for (const seg of segs) {
        if (Math.abs(seg.start[0] - seg.end[0]) > 1 && Math.abs(seg.start[1] - seg.end[1]) > 1) {
          problems.push(`Connection "${conn.from}->${conn.to}" contains diagonal segment; use orthogonal routing or via.`);
        }
        for (const c of components.values()) {
          if (c.id === conn.from || c.id === conn.to) {
            if (segmentEntersRectInterior(seg, c, 3)) {
              problems.push(`Connection "${conn.from}->${conn.to}" enters interior of endpoint "${c.id}" — adjust fromSide/toSide.`);
            }
            continue;
          }
          if (segmentIntersectsRect(seg, c, 4)) {
            problems.push(`Connection "${conn.from}->${conn.to}" crosses component "${c.id}" — adjust route or via.`);
          }
        }
      }
    }
  }

  for (let i = 0; i < routedList.length; i += 1) {
    for (let j = i + 1; j < routedList.length; j += 1) {
      if (pathsProperlyCross([routedList[i].points], [routedList[j].points])) {
        problems.push(
          `Connection "${routedList[i].conn.from}->${routedList[i].conn.to}" crosses "${routedList[j].conn.from}->${routedList[j].conn.to}".`
        );
      }
    }
  }

  const labelRects = [];
  for (const conn of asArray(arch.connections)) {
    if (!conn.label || !components.has(conn.from) || !components.has(conn.to)) continue;
    const [lx, ly] = labelPoint(conn, pathFor(conn).points);
    const w = Math.max(36, estimateTextPx(conn.label, 8, true) + 12);
    const rect = { label: conn.label, x: lx - w / 2, y: ly - 10, width: w, height: 14 };
    labelRects.push(rect);
    for (const c of components.values()) {
      if (rectsOverlap(rect, c, -1)) {
        problems.push(`Label "${conn.label}" overlaps component "${c.id}" — adjust labelDx/labelDy/labelAt.`);
      }
    }
  }
  for (let i = 0; i < labelRects.length; i += 1) {
    for (let j = i + 1; j < labelRects.length; j += 1) {
      if (rectsOverlap(labelRects[i], labelRects[j], -1)) {
        problems.push(`Labels "${labelRects[i].label}" and "${labelRects[j].label}" overlap.`);
      }
    }
  }

  if (problems.length) {
    throw new Error(`Architecture layout validation failed:\n- ${problems.join('\n- ')}`);
  }
}

function renderBoundary(b) {
  const cls = b.kind === 'security-group' ? 'c-security-group' : 'c-region';
  const labelCls = b.kind === 'security-group' ? 't-mono t-security' : 't-mono t-frontend';
  const rx = b.kind === 'security-group' ? 8 : 10;
  const labelW = Math.max(88, estimateTextPx(b.label, 8, true) + 20);
  return `          <rect x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}" rx="${rx}" class="${cls}" stroke-width="1"/>
          <rect x="${b.x + 14}" y="${b.y - 7}" width="${labelW}" height="14" rx="3" class="c-mask"/>
          <text x="${b.x + 14 + labelW / 2}" y="${b.y + 3}" class="${labelCls}" font-size="8" font-weight="600" text-anchor="middle">${esc(b.label)}</text>`;
}

function renderConnectionPath(conn, index) {
  const [cls, marker] = arrowClassMap[conn.variant || 'default'] || arrowClassMap.default;
  const routed = pathFor(conn);
  const strokeWidth = conn.width || (conn.variant === 'emphasis' ? 1.6 : 1.25);
  return `          <path d="${routed.d}" class="${cls}"${animateAttr(arch.meta, 'edge', index)} stroke-width="${strokeWidth}" marker-end="url(#${marker})"/>`;
}

function renderConnectionLabel(conn) {
  if (!conn.label) return '';
  const [lx, ly] = labelPoint(conn, pathFor(conn).points);
  const w = Math.max(36, estimateTextPx(conn.label, 8, true) + 12);
  return `          <rect x="${lx - w / 2}" y="${ly - 10}" width="${w}" height="14" rx="3" class="c-mask"/>
          <text x="${lx}" y="${ly}" class="t-mono ${variantAccent(conn.variant)}" font-size="8" font-weight="600" text-anchor="middle">${esc(conn.label)}</text>`;
}

function renderComponent(c) {
  const isFocal = c.focal === true;
  const baseFill = componentFill[c.type] || 'c-external';
  const cls = isFocal ? `${baseFill} is-focal` : baseFill;
  const accent = isFocal ? 't-focal' : (componentText[c.type] || 't-muted');
  const strokeWidth = isFocal ? '1.8' : '1';
  const badgeText = c.badge === '' ? '' : (c.badge ?? DEFAULT_BADGE[c.type] ?? 'SVC');
  const hasBadge = badgeText !== '';
  const hasSub = Boolean(c.sublabel);
  const bottomNote = c.src || c.tag || '';
  const hasBottom = Boolean(bottomNote);

  const badgeSvg = hasBadge
    ? (() => {
        const bw = Math.max(28, estimateTextPx(badgeText, 7, true) + 12);
        const bCls = isFocal ? 'c-badge-focal' : 'c-badge';
        return `\n          <rect x="${c.x + 8}" y="${c.y + 8}" width="${bw}" height="14" rx="3" class="${bCls}" stroke-width="0.9"/>
          <text x="${c.x + 8 + bw / 2}" y="${c.y + 18}" class="t-mono ${accent}" font-size="7" font-weight="600" text-anchor="middle">${esc(badgeText)}</text>`;
      })()
    : '';

  let labelY = c.cy + 4;
  if (hasBadge && !hasSub && !hasBottom) labelY = c.y + c.height * 0.60;
  else if (hasBadge && hasSub && !hasBottom) labelY = c.y + c.height * 0.50;
  else if (hasBadge && hasSub && hasBottom) labelY = c.y + c.height * 0.44;
  else if (!hasBadge && hasSub) labelY = c.cy - 4;

  const subSvg = hasSub
    ? `\n          <text x="${c.cx}" y="${labelY + 17}" class="t-mono t-muted" font-size="9" text-anchor="middle">${esc(c.sublabel)}</text>`
    : '';
  const bottomSvg = hasBottom
    ? `\n          <text x="${c.cx}" y="${c.y + c.height - 9}" class="t-mono ${accent}" font-size="7.5" text-anchor="middle">${esc(bottomNote)}</text>`
    : '';

  return `          <rect x="${c.x}" y="${c.y}" width="${c.width}" height="${c.height}" rx="8" class="c-mask"/>
          <rect x="${c.x}" y="${c.y}" width="${c.width}" height="${c.height}" rx="8" class="${cls}"${animateAttr(arch.meta, 'node', componentSteps.get(c.id))} stroke-width="${strokeWidth}"/>${badgeSvg}
          <text x="${c.cx}" y="${labelY}" class="t-primary" font-size="12" font-weight="600" text-anchor="middle">${esc(c.label)}</text>${subSvg}${bottomSvg}`;
}

const TYPE_LABELS = {
  frontend: '接入端',
  backend: '核心服务',
  database: '存储底座',
  cloud: '云端/协同',
  security: '安全校验',
  messagebus: '异步总线',
  external: '外部依赖',
  success: '终态输出',
};

function renderLegend() {
  const lineY = legendLineY();
  const y = legendY();
  let x = layout.margin;
  const parts = [
    `          <line x1="${layout.margin}" y1="${lineY}" x2="${viewBox[0] - layout.margin}" y2="${lineY}" class="c-grid" stroke-width="1"/>`,
    `          <text x="${x}" y="${y}" class="t-mono t-muted" font-size="9" font-weight="600">LEGEND</text>`,
  ];
  x += 64;

  const hasFocal = [...components.values()].some((c) => c.focal === true);
  if (hasFocal) {
    parts.push(`          <rect x="${x}" y="${y - 9}" width="14" height="10" rx="2" class="c-backend is-focal" stroke-width="1.8"/>`);
    parts.push(`          <text x="${x + 20}" y="${y}" class="t-muted" font-size="10">核心焦点框</text>`);
    x += 92;
  }

  const seen = new Set();
  for (const c of components.values()) {
    if (!seen.has(c.type)) {
      seen.add(c.type);
      const label = TYPE_LABELS[c.type] || c.type;
      parts.push(`          <rect x="${x}" y="${y - 9}" width="14" height="10" rx="2" class="${componentFill[c.type] || 'c-external'}" stroke-width="1"/>`);
      parts.push(`          <text x="${x + 20}" y="${y}" class="t-muted" font-size="10">${esc(label)}</text>`);
      x += 34 + Math.ceil(estimateTextPx(label, 10, false));
    }
  }
  return parts.join('\n');
}

function renderSvg() {
  const autoDesc = `架构图包含 ${components.size} 个组件与 ${asArray(arch.connections).length} 条正交连接。`;
  return `        <svg viewBox="0 0 ${viewBox[0]} ${viewBox[1]}" ${svgRootAttrs(arch.meta)}>
${svgA11yTags(arch.meta, autoDesc)}
${renderDefinitions()}

          <rect width="100%" height="100%" class="c-bg-rect"/>
          <rect width="100%" height="100%" fill="url(#grid)"/>

          <!-- Boundaries -->
${boundaries.map(renderBoundary).join('\n\n')}

          <!-- Connections -->
${asArray(arch.connections).map(renderConnectionPath).join('\n')}

          <!-- Components -->
${[...components.values()].map(renderComponent).join('\n\n')}

          <!-- Connection Labels -->
${asArray(arch.connections).map(renderConnectionLabel).join('\n')}

          <!-- Legend -->
${renderLegend()}
        </svg>`;
}

validateArchitecture();
writeDiagram({
  outPath,
  template,
  meta: arch.meta,
  defaultEyebrow: 'ARCHITECTURE · 系统架构图谱',
  footerLabel: 'Architecture Mode',
  svg: renderSvg(),
  cards: arch.cards,
});
