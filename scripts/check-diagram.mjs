#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import {
  rectsOverlap,
  segmentIntersectsRect,
  segmentEntersRectInterior,
  pathsProperlyCross,
  samePoint,
} from '../renderers/shared/geometry.mjs';
import { estimateTextPx } from '../renderers/shared/utils.mjs';

const args = process.argv.slice(2);
const allowCrossings = args.includes('--allow-crossings');
const allowTemplate = args.includes('--allow-template');
const input = args.find((a) => !a.startsWith('-'));

if (!input || args.includes('-h') || args.includes('--help')) {
  console.error('Usage: node scripts/check-diagram.mjs <diagram.html> [--allow-crossings] [--allow-template]');
  process.exit(input ? 0 : 2);
}

const htmlPath = path.resolve(input);
let html;
try {
  html = fs.readFileSync(htmlPath, 'utf8');
} catch (err) {
  console.log(JSON.stringify({
    ok: false,
    file: htmlPath,
    checks: [{ name: 'file_readable', ok: false, details: [err.message] }],
  }, null, 2));
  process.exit(1);
}

const checks = [];
const addCheck = (name, ok, details = [], extra = {}) => checks.push({ name, ok, ...extra, details });

// 1. single_svg
const svgMatches = [...html.matchAll(/<svg\b[\s\S]*?<\/svg>/gi)];
addCheck('single_svg', svgMatches.length === 1, [`found ${svgMatches.length} <svg> block(s)`]);
const svg = svgMatches.length === 1 ? svgMatches[0][0] : '';

// 2. finite_svg（仅检标签属性中的非有限数与负尺寸，不误杀正文文本中的 NaN/undefined）
const finiteIssues = [];
if (!svg) {
  finiteIssues.push('missing <svg>');
} else {
  for (const m of svg.matchAll(/<[a-zA-Z][\w:-]*\b[^>]*>/g)) {
    const tag = m[0];
    if (/\b(?:x|y|x1|y1|x2|y2|cx|cy|r|rx|ry|width|height|d|points|viewBox)\s*=\s*(?:"[^"]*\b(?:NaN|undefined|Infinity|-Infinity)\b[^"]*"|'[^']*\b(?:NaN|undefined|Infinity|-Infinity)\b[^']*')/.test(tag)) {
      finiteIssues.push(`non-finite attribute in ${tag.slice(0, 80)}`);
    }
  }
  for (const m of svg.replace(/<defs\b[\s\S]*?<\/defs>/gi, '').matchAll(/<rect\b[^>]*>/gi)) {
    const attrs = parseAttrs(m[0]);
    const w = attrs.width === '100%' ? 1 : Number.parseFloat(attrs.width);
    const h = attrs.height === '100%' ? 1 : Number.parseFloat(attrs.height);
    if (Number.isFinite(w) && w < 0) finiteIssues.push(`negative rect width (${w}) in ${m[0].slice(0, 80)}`);
    if (Number.isFinite(h) && h < 0) finiteIssues.push(`negative rect height (${h}) in ${m[0].slice(0, 80)}`);
  }
}
addCheck('finite_svg', finiteIssues.length === 0, finiteIssues);

// 3. a11y_contract（严格验证 role="img" 与 aria-labelledby -> <title>/<desc> ID 匹配）
const a11yIssues = [];
if (!/data-blue-white-style\s*=\s*["']light["']/.test(html)) {
  a11yIssues.push('missing data-blue-white-style="light" on <html>');
}
const svgOpenTag = svg.match(/<svg\b[^>]*>/i)?.[0] || '';
const svgAttrs = parseAttrs(svgOpenTag);
if (svgAttrs.role !== 'img') a11yIssues.push('missing role="img" on <svg>');
const titleMatch = svg.match(/<title\b([^>]*)>([\s\S]*?)<\/title>/i);
const descMatch = svg.match(/<desc\b([^>]*)>([\s\S]*?)<\/desc>/i);
const titleId = titleMatch ? parseAttrs(titleMatch[1]).id : '';
const descId = descMatch ? parseAttrs(descMatch[1]).id : '';
if (!titleMatch || !titleMatch[2].trim()) a11yIssues.push('missing non-empty <title> inside <svg>');
if (!descMatch || !descMatch[2].trim()) a11yIssues.push('missing non-empty <desc> inside <svg>');
if (!svgAttrs['aria-labelledby']) {
  a11yIssues.push('missing aria-labelledby on <svg>');
} else {
  const refIds = svgAttrs['aria-labelledby'].trim().split(/\s+/);
  if (!titleId || !refIds.includes(titleId)) a11yIssues.push('aria-labelledby does not reference <title id="...">');
  if (!descId || !refIds.includes(descId)) a11yIssues.push('aria-labelledby does not reference <desc id="...">');
}
addCheck('a11y_contract', a11yIssues.length === 0, a11yIssues);

// 4. blue_white_fallbacks & CSS var hygiene（剥离注释后校验非空回退块）
const styleMatch = html.match(/<style[^>]*>([\s\S]*?)<\/style>/i);
const rawCss = styleMatch ? styleMatch[1] : '';
const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, '');
const fallbackIssues = [];
const requiredRuleHeaders = [
  ['@supports', /@supports\b[^{]*\{/g],
  ['@media print', /@media\s+print\b[^{]*\{/g],
  ['prefers-reduced-motion', /@media[^{]*prefers-reduced-motion\s*:\s*reduce[^{]*\{/g],
  ['forced-colors', /@media[^{]*forced-colors\s*:\s*active[^{]*\{/g],
];
for (const [label, re] of requiredRuleHeaders) {
  if (!hasNonEmptyAtRule(css, re)) fallbackIssues.push(`missing non-empty CSS fallback rule: ${label}`);
}
if (css) {
  const defined = new Set([...css.matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g)].map((m) => m[1]));
  const used = new Set(
    [...css.matchAll(/var\(\s*(--[a-zA-Z0-9_-]+)\s*(,)?/g)]
      .filter((m) => !m[2] && m[1] !== '--step')
      .map((m) => m[1])
  );
  const unused = [...defined].filter((v) => !used.has(v));
  const undef = [...used].filter((v) => !defined.has(v));
  if (unused.length) fallbackIssues.push(`unused CSS variables: ${unused.join(', ')}`);
  if (undef.length) fallbackIssues.push(`undefined CSS variables: ${undef.join(', ')}`);
}
addCheck('blue_white_fallbacks', fallbackIssues.length === 0, fallbackIssues);

// 5. token_hygiene（同时拦截双引号、单引号与 inline style 裸色值）
const svgBodyNoDefs = svg.replace(/<defs\b[\s\S]*?<\/defs>/gi, '');
const inlineColorHits = [
  ...[...svgBodyNoDefs.matchAll(/\b(?:fill|stroke)\s*=\s*(?:"(?:#[0-9a-fA-F]{3,8}|rgba?\([^)]*\))"|'(?:#[0-9a-fA-F]{3,8}|rgba?\([^)]*\))')/gi)].map((m) => m[0]),
  ...[...svgBodyNoDefs.matchAll(/\bstyle\s*=\s*(?:"[^"]*(?:fill|stroke)\s*:\s*(?:#[0-9a-fA-F]{3,8}|rgba?\([^)]*\))[^"]*"|'[^']*(?:fill|stroke)\s*:\s*(?:#[0-9a-fA-F]{3,8}|rgba?\([^)]*\))[^']*')/gi)].map((m) => m[0]),
];
addCheck('token_hygiene', inlineColorHits.length === 0, inlineColorHits.slice(0, 10));

// 解析 viewBox 与区域
const vbNums = (svgAttrs.viewBox || '').trim().split(/\s+/).map(Number);
const vb = vbNums.length === 4 && vbNums.every(Number.isFinite)
  ? { x: vbNums[0], y: vbNums[1], w: vbNums[2], h: vbNums[3] }
  : null;

const legendIdx = svg.indexOf('<!-- Legend -->');
const beforeLegend = legendIdx >= 0 ? svg.slice(0, legendIdx) : svg;
const legendPart = legendIdx >= 0 ? svg.slice(legendIdx) : '';

const { arrows, parseErrors } = collectArrows(beforeLegend);

// 6. orthogonal_arrows（正交检查 + 路径解析错误拦截 + 禁止 SVG 内任意 transform 绕过）
const orthoIssues = [...parseErrors];
if (/\btransform\s*=\s*(?:"[^"]+"|'[^']+')/i.test(svgBodyNoDefs)) {
  orthoIssues.push('transform attribute detected inside <svg>; expand coordinates directly for geometric verification');
}
for (const arrow of arrows) {
  if (arrow.hasTransform) {
    orthoIssues.push(`${arrow.kind} #${arrow.index}: transform attribute is not allowed on routed arrows`);
  }
  for (const seg of arrow.segments) {
    const dx = Math.abs(seg.start[0] - seg.end[0]);
    const dy = Math.abs(seg.start[1] - seg.end[1]);
    if (dx > 1.5 && dy > 1.5) {
      orthoIssues.push(`${arrow.kind} #${arrow.index}: diagonal segment (${seg.start.join(',')})->(${seg.end.join(',')})`);
    }
  }
}
addCheck('orthogonal_arrows', Boolean(svg) && orthoIssues.length === 0, orthoIssues);

// 7. zero_crossings（跨连线及同 <path> 内多子路径零交叉；--allow-crossings 明确标注 waived）
const crossingHits = [];
for (let i = 0; i < arrows.length; i += 1) {
  const subs = arrows[i].subpaths;
  for (let a = 0; a < subs.length; a += 1) {
    for (let b = a + 1; b < subs.length; b += 1) {
      if (pathsProperlyCross([subs[a]], [subs[b]])) {
        crossingHits.push(`arrow #${arrows[i].index} self-crosses between subpath ${a + 1} and ${b + 1}`);
      }
    }
  }
  for (let j = i + 1; j < arrows.length; j += 1) {
    if (pathsProperlyCross(arrows[i].subpaths, arrows[j].subpaths)) {
      crossingHits.push(`arrow #${arrows[i].index} crosses arrow #${arrows[j].index}`);
    }
  }
}
const crossingWaived = allowCrossings && crossingHits.length > 0;
addCheck(
  'zero_crossings',
  allowCrossings || crossingHits.length === 0,
  crossingWaived ? crossingHits.map((h) => `WAIVED (--allow-crossings): ${h}`) : crossingHits,
  crossingWaived ? { waived: true } : {}
);

// 8. box_and_label_clearance（节点重叠 + 焦点预算 <=3 + 标签互压 + 标签压节点 + 连线穿节点）
const nodeBoxes = collectNodeBoxes(beforeLegend);
const clearanceIssues = [];
const focalBoxes = nodeBoxes.filter((b) => b.isFocal);
if (focalBoxes.length > 3) {
  clearanceIssues.push(`focal budget exceeded: ${focalBoxes.length} focal nodes (maximum 3 allowed)`);
}
for (let i = 0; i < nodeBoxes.length; i += 1) {
  for (let j = i + 1; j < nodeBoxes.length; j += 1) {
    if (rectsOverlap(nodeBoxes[i], nodeBoxes[j], 2)) {
      clearanceIssues.push(`boxes overlap: ${nodeBoxes[i].label} & ${nodeBoxes[j].label}`);
    }
  }
}
const labelMasks = collectLabelMasks(beforeLegend);
for (let i = 0; i < labelMasks.length; i += 1) {
  for (let j = i + 1; j < labelMasks.length; j += 1) {
    if (rectsOverlap(labelMasks[i], labelMasks[j], -1)) {
      clearanceIssues.push(`label masks overlap: (${labelMasks[i].x},${labelMasks[i].y}) & (${labelMasks[j].x},${labelMasks[j].y})`);
    }
  }
  for (const box of nodeBoxes) {
    if (rectsOverlap(labelMasks[i], box, -2)) {
      clearanceIssues.push(`label mask (${labelMasks[i].x},${labelMasks[i].y}) overlaps box ${box.label}`);
    }
  }
}
for (const arrow of arrows) {
  const endpoints = [];
  for (const pts of arrow.subpaths) {
    if (pts.length >= 2) endpoints.push(pts[0], pts[pts.length - 1]);
  }
  for (const seg of arrow.segments) {
    for (const box of nodeBoxes) {
      const touchesBoundaryAsEndpoint = endpoints.some((ep) => pointNearRectBoundary(ep, box, 4));
      if (touchesBoundaryAsEndpoint) {
        if (segmentEntersRectInterior(seg, box, 3)) {
          clearanceIssues.push(`arrow #${arrow.index} enters interior of endpoint box ${box.label}`);
        }
      } else if (segmentIntersectsRect(seg, box, 1)) {
        clearanceIssues.push(`arrow #${arrow.index} crosses unrelated box ${box.label}`);
      }
    }
  }
}
addCheck('box_and_label_clearance', clearanceIssues.length === 0, clearanceIssues);

// 9. viewbox_and_legend_bounds（含矩形、文本、连线折点与图例存在性检查）
const boundIssues = [];
if (!vb) {
  boundIssues.push('missing or invalid viewBox');
} else {
  for (const box of collectAllRects(svg)) {
    if (box.x < vb.x - 1 || box.y < vb.y - 1 || box.x + box.width > vb.x + vb.w + 1 || box.y + box.height > vb.y + vb.h + 1) {
      boundIssues.push(`rect (${box.x},${box.y},${box.width}x${box.height}) exceeds viewBox ${vb.w}x${vb.h}`);
    }
  }
  for (const arrow of arrows) {
    for (const pts of arrow.subpaths) {
      for (const [px, py] of pts) {
        if (px < vb.x - 1 || py < vb.y - 1 || px > vb.x + vb.w + 1 || py > vb.y + vb.h + 1) {
          boundIssues.push(`arrow #${arrow.index} point (${px},${py}) exceeds viewBox ${vb.w}x${vb.h}`);
        }
      }
    }
  }
  for (const tb of collectTextBoxes(svg)) {
    if (tb.x1 < vb.x - 2 || tb.y1 < vb.y - 2 || tb.x2 > vb.x + vb.w + 2 || tb.y2 > vb.y + vb.h + 2) {
      boundIssues.push(`text "${tb.label}" exceeds viewBox`);
    }
  }
  if (!legendPart.trim()) {
    boundIssues.push('missing <!-- Legend --> section');
  } else {
    const legendBoxes = [...collectAllRects(legendPart), ...collectTextBoxes(legendPart).map((t) => ({
      x: t.x1, y: t.y1, width: t.x2 - t.x1, height: t.y2 - t.y1, label: t.label,
    }))];
    if (legendBoxes.length === 0) {
      boundIssues.push('<!-- Legend --> section has no drawable legend elements');
    }
    for (const arrow of arrows) {
      for (const seg of arrow.segments) {
        for (const lb of legendBoxes) {
          if (segmentIntersectsRect(seg, lb, 2)) {
            boundIssues.push(`arrow #${arrow.index} crosses legend "${lb.label || 'swatch'}"`);
          }
        }
      }
    }
  }
}
addCheck('viewbox_and_legend_bounds', boundIssues.length === 0, boundIssues);

// 10. template_hygiene（防自由 SVG 模式漏改模板占位注释或默认示例标题）
const templateIssues = [];
if (!allowTemplate) {
  const slotMatches = [...html.matchAll(/<!--\s*BW_DIAGRAM:[A-Z_]+_SLOT_(?:START|END)\s*-->/g)].map((m) => m[0]);
  if (slotMatches.length > 0) {
    templateIssues.push(`unreplaced template slot marker(s): ${slotMatches.slice(0, 4).join(', ')}`);
  }
  const docTitle = html.match(/<title>([\s\S]*?)<\/title>/i)?.[1]?.trim() || '';
  if (docTitle === '系统运行逻辑架构 · 浅蓝白图谱') {
    templateIssues.push('default template <title> was not replaced');
  }
}
addCheck('template_hygiene', templateIssues.length === 0, templateIssues);

const ok = checks.every((c) => c.ok);
console.log(JSON.stringify({ ok, ...(crossingWaived ? { waived: true } : {}), file: htmlPath, checks }, null, 2));
process.exit(ok ? 0 : 1);

function decodeEntities(str) {
  return String(str ?? '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function parseAttrs(tag) {
  const attrs = {};
  for (const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    attrs[m[1]] = m[2] !== undefined ? m[2] : m[3];
  }
  return attrs;
}

function pointNearRectBoundary(pt, rect, tol = 4) {
  const [x, y] = pt;
  const nearX = x >= rect.x - tol && x <= rect.x + rect.width + tol;
  const nearY = y >= rect.y - tol && y <= rect.y + rect.height + tol;
  if (!nearX || !nearY) return false;
  const onLeft = Math.abs(x - rect.x) <= tol;
  const onRight = Math.abs(x - (rect.x + rect.width)) <= tol;
  const onTop = Math.abs(y - rect.y) <= tol;
  const onBottom = Math.abs(y - (rect.y + rect.height)) <= tol;
  return onLeft || onRight || onTop || onBottom;
}

function collectArrows(fragment) {
  const arrows = [];
  const parseErrors = [];
  let idx = 0;
  for (const m of fragment.matchAll(/<(path|line|polyline)\b[^>]*>/gi)) {
    const raw = m[0];
    const attrs = parseAttrs(raw);
    const cls = attrs.class || '';
    if (!/\ba-(?:default|emphasis|security|dashed|return)(?![-\w])/.test(cls)) continue;
    const kind = m[1].toLowerCase();
    idx += 1;
    let subpaths = [];
    if (kind === 'line') {
      const p1 = [Number.parseFloat(attrs.x1), Number.parseFloat(attrs.y1)];
      const p2 = [Number.parseFloat(attrs.x2), Number.parseFloat(attrs.y2)];
      if (p1.every(Number.isFinite) && p2.every(Number.isFinite)) subpaths = [[p1, p2]];
      else parseErrors.push(`line #${idx}: invalid coordinates`);
    } else if (kind === 'polyline') {
      const nums = (attrs.points || '').match(/[-+]?(?:\d*\.)?\d+(?:e[-+]?\d+)?/g)?.map(Number) || [];
      if (nums.length < 4 || nums.length % 2 !== 0) {
        parseErrors.push(`polyline #${idx}: malformed points attribute`);
      } else {
        const pts = [];
        for (let k = 0; k < nums.length; k += 2) pts.push([nums[k], nums[k + 1]]);
        subpaths = [pts];
      }
    } else {
      const parsed = parsePathSubpaths(attrs.d || '', idx);
      subpaths = parsed.subpaths;
      if (parsed.error) parseErrors.push(parsed.error);
    }

    const segments = [];
    for (const pts of subpaths) {
      for (let i = 1; i < pts.length; i += 1) {
        if (!samePoint(pts[i - 1], pts[i], 0.1)) {
          segments.push({ start: pts[i - 1], end: pts[i] });
        }
      }
    }
    arrows.push({ kind, index: idx, raw, subpaths, segments, hasTransform: Boolean(attrs.transform) });
  }
  return { arrows, parseErrors };
}

function parsePathSubpaths(d, arrowIdx) {
  const tokens = d.match(/[A-Za-z]|[-+]?(?:\d*\.)?\d+(?:e[-+]?\d+)?/g) || [];
  const subpaths = [];
  let curPts = null;
  let i = 0;
  let cmd = '';
  let cur = [0, 0];
  let start = null;
  const isCmd = (t) => /^[A-Za-z]$/.test(t);
  const readNum = () => {
    if (i >= tokens.length || isCmd(tokens[i])) return null;
    const n = Number.parseFloat(tokens[i++]);
    return Number.isFinite(n) ? n : null;
  };

  while (i < tokens.length) {
    if (isCmd(tokens[i])) {
      cmd = tokens[i++];
    } else if (!cmd) {
      return { subpaths: [], error: `path #${arrowIdx}: unexpected token "${tokens[i]}" before command` };
    }

    const abs = cmd === cmd.toUpperCase();
    const upper = cmd.toUpperCase();

    if (upper === 'M') {
      const x = readNum();
      const y = readNum();
      if (x === null || y === null) return { subpaths: [], error: `path #${arrowIdx}: incomplete M command` };
      cur = abs ? [x, y] : [cur[0] + x, cur[1] + y];
      start = cur;
      curPts = [cur];
      subpaths.push(curPts);
      // 后续隐式坐标对按 L/l 处理
      cmd = abs ? 'L' : 'l';
    } else if (upper === 'L') {
      const x = readNum();
      const y = readNum();
      if (x === null || y === null) return { subpaths: [], error: `path #${arrowIdx}: incomplete L command` };
      cur = abs ? [x, y] : [cur[0] + x, cur[1] + y];
      if (!curPts) { curPts = [cur]; subpaths.push(curPts); }
      else curPts.push(cur);
    } else if (upper === 'H') {
      const x = readNum();
      if (x === null) return { subpaths: [], error: `path #${arrowIdx}: incomplete H command` };
      cur = abs ? [x, cur[1]] : [cur[0] + x, cur[1]];
      if (!curPts) { curPts = [cur]; subpaths.push(curPts); }
      else curPts.push(cur);
    } else if (upper === 'V') {
      const y = readNum();
      if (y === null) return { subpaths: [], error: `path #${arrowIdx}: incomplete V command` };
      cur = abs ? [cur[0], y] : [cur[0], cur[1] + y];
      if (!curPts) { curPts = [cur]; subpaths.push(curPts); }
      else curPts.push(cur);
    } else if (upper === 'Q') {
      const cx = readNum();
      const cy = readNum();
      const ax = readNum();
      const ay = readNum();
      if (cx === null || cy === null || ax === null || ay === null) {
        return { subpaths: [], error: `path #${arrowIdx}: incomplete Q command` };
      }
      const before = cur;
      const corner = abs ? [cx, cy] : [cur[0] + cx, cur[1] + cy];
      const end = abs ? [ax, ay] : [cur[0] + ax, cur[1] + ay];
      const ortho1 = Math.abs(before[0] - corner[0]) < 1 || Math.abs(before[1] - corner[1]) < 1;
      const ortho2 = Math.abs(corner[0] - end[0]) < 1 || Math.abs(corner[1] - end[1]) < 1;
      const r1 = Math.hypot(corner[0] - before[0], corner[1] - before[1]);
      const r2 = Math.hypot(end[0] - corner[0], end[1] - corner[1]);

      if (!curPts) { curPts = [before]; subpaths.push(curPts); }
      const prev = curPts.length >= 2 ? curPts[curPts.length - 2] : null;
      const collinearWithPrev = prev
        ? ((Math.abs(prev[0] - before[0]) < 1 && Math.abs(before[0] - corner[0]) < 1)
          || (Math.abs(prev[1] - before[1]) < 1 && Math.abs(before[1] - corner[1]) < 1))
        : false;
      if (ortho1 && ortho2 && r1 <= 12 && r2 <= 12 && collinearWithPrev) {
        // 仅当 prev->before->corner 共线且为标准短正交圆角时，替换切点为正交拐点
        curPts[curPts.length - 1] = corner;
        curPts.push(end);
      } else {
        // 斜线接圆角或大跨度曲线：保留原始折点以便 orthogonal_arrows 精准拦截
        curPts.push(corner, end);
      }
      cur = end;
    } else if (upper === 'Z') {
      if (curPts && start) curPts.push(start);
      cur = start || cur;
      if (i < tokens.length && !isCmd(tokens[i])) {
        return { subpaths: [], error: `path #${arrowIdx}: unexpected trailing parameters after Z` };
      }
    } else {
      return { subpaths: [], error: `path #${arrowIdx}: unsupported path command "${cmd}" (use orthogonal M/L/H/V/Q)` };
    }
  }
  return { subpaths, error: null };
}

function hasNonEmptyAtRule(cssText, headerRe) {
  let match;
  while ((match = headerRe.exec(cssText)) !== null) {
    let depth = 1;
    let idx = match.index + match[0].length;
    while (idx < cssText.length && depth > 0) {
      if (cssText[idx] === '{') depth += 1;
      else if (cssText[idx] === '}') depth -= 1;
      idx += 1;
    }
    const body = cssText.slice(match.index + match[0].length, idx - 1);
    if (/[a-zA-Z-]+\s*:\s*[^;{}]+/.test(body)) return true;
  }
  return false;
}

function collectNodeBoxes(fragment) {
  const NODE_CLASSES = /\bc-(?:focal|frontend|backend|database|cloud|security|messagebus|external|success)(?![-\w])/;
  const FOCAL_CLASS = /\b(?:c-focal|is-focal)(?![-\w])/;
  const boxes = [];
  for (const m of fragment.matchAll(/<rect\b[^>]*>/gi)) {
    const attrs = parseAttrs(m[0]);
    const cls = attrs.class || '';
    if (!NODE_CLASSES.test(cls)) continue;
    const x = Number.parseFloat(attrs.x ?? '0');
    const y = Number.parseFloat(attrs.y ?? '0');
    const width = Number.parseFloat(attrs.width);
    const height = Number.parseFloat(attrs.height);
    if (![x, y, width, height].every(Number.isFinite)) continue;
    if (width <= 12) continue;
    boxes.push({
      x, y, width, height,
      isFocal: FOCAL_CLASS.test(cls) && attrs['data-mirror'] !== 'true',
      label: `node@${x},${y}`,
    });
  }
  return boxes;
}

function collectLabelMasks(fragment) {
  const masks = [];
  for (const m of fragment.matchAll(/<rect\b[^>]*>/gi)) {
    const attrs = parseAttrs(m[0]);
    if (!/\bc-mask(?![-\w])/.test(attrs.class || '')) continue;
    const x = Number.parseFloat(attrs.x ?? '0');
    const y = Number.parseFloat(attrs.y ?? '0');
    const width = Number.parseFloat(attrs.width);
    const height = Number.parseFloat(attrs.height);
    if ([x, y, width, height].every(Number.isFinite) && height <= 32) {
      masks.push({ x, y, width, height });
    }
  }
  return masks;
}

function collectAllRects(fragment) {
  const rects = [];
  const noDefs = fragment.replace(/<defs\b[\s\S]*?<\/defs>/gi, '');
  for (const m of noDefs.matchAll(/<rect\b[^>]*>/gi)) {
    const attrs = parseAttrs(m[0]);
    if (attrs.width === '100%' || attrs.height === '100%') continue;
    const x = Number.parseFloat(attrs.x ?? '0');
    const y = Number.parseFloat(attrs.y ?? '0');
    const width = Number.parseFloat(attrs.width);
    const height = Number.parseFloat(attrs.height);
    if ([x, y, width, height].every(Number.isFinite)) {
      rects.push({ x, y, width, height });
    }
  }
  return rects;
}

function collectTextBoxes(fragment) {
  const boxes = [];
  for (const m of fragment.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/gi)) {
    const attrs = parseAttrs(m[1]);
    const x = Number.parseFloat(attrs.x);
    const y = Number.parseFloat(attrs.y);
    const fontSize = Number.parseFloat(attrs['font-size'] || '10');
    if (![x, y, fontSize].every(Number.isFinite)) continue;
    const text = decodeEntities(m[2].replace(/<[^>]*>/g, '')).trim();
    if (!text) continue;
    const isMono = /\bt-mono\b/.test(attrs.class || '');
    const w = estimateTextPx(text, fontSize, isMono);
    const anchor = attrs['text-anchor'] || 'start';
    let x1 = x;
    if (anchor === 'middle') x1 = x - w / 2;
    else if (anchor === 'end') x1 = x - w;
    boxes.push({ x1, y1: y - fontSize, x2: x1 + w, y2: y + fontSize * 0.25, label: text });
  }
  return boxes;
}
