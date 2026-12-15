import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { esc, renderDefinitions, estimateTextPx } from '../shared/utils.mjs';
import { animateAttr, loadDiagram, writeDiagram, svgRootAttrs, svgA11yTags } from '../shared/cli.mjs';
import { asArray, componentFill } from '../shared/geometry.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const { diagram: seq, template, outPath } = loadDiagram({
  rendererDir: __dirname,
  diagramType: 'sequence',
});

const list = asArray(seq.participants);
const spacing = Math.max(126, Math.min(180, Math.floor(840 / Math.max(1, list.length - 1))));
const startX = 96;
const maxMsgY = Math.max(...asArray(seq.messages).map((m) => m.y), 260);
const viewBox = seq.meta?.viewBox || [
  Math.max(760, startX * 2 + (list.length - 1) * spacing),
  Math.max(480, maxMsgY + 136),
];

const layout = {
  boxW: 112,
  boxH: 52,
  headY: 54,
  footY: viewBox[1] - 98,
  legendLineY: viewBox[1] - 40,
  legendY: viewBox[1] - 18,
};

const participants = new Map(
  list.map((p, idx) => {
    const cx = startX + idx * spacing;
    return [p.id, { ...p, cx, x: cx - layout.boxW / 2, y: layout.headY, width: layout.boxW, height: layout.boxH }];
  })
);

function validateSequence() {
  const problems = [];
  if (participants.size !== list.length) problems.push('Participant ids must be unique.');
  const focalCount = list.filter((p) => p.focal === true).length;
  if (focalCount > 3) problems.push(`Focal budget exceeded: ${focalCount} > 3.`);

  for (const p of participants.values()) {
    if (estimateTextPx(p.label, 11, false) > p.width - 10) {
      problems.push(`Participant label "${p.label}" is wider than box (${p.width}px).`);
    }
    if (p.sublabel && estimateTextPx(p.sublabel, 8, true) > p.width - 10) {
      problems.push(`Participant sublabel "${p.sublabel}" is wider than box (${p.width}px).`);
    }
  }
  for (const seg of asArray(seq.segments)) {
    if (seg.to <= seg.from) problems.push(`Segment "${seg.label}" has to (${seg.to}) <= from (${seg.from}).`);
  }
  for (const act of asArray(seq.activations)) {
    if (!participants.has(act.participant)) {
      problems.push(`Activation references unknown participant "${act.participant}".`);
    }
    if (act.to <= act.from) {
      problems.push(`Activation on "${act.participant}" has to (${act.to}) <= from (${act.from}).`);
    }
  }
  for (const msg of asArray(seq.messages)) {
    if (!participants.has(msg.from) || !participants.has(msg.to)) {
      problems.push(`Message "${msg.label}" references unknown participant.`);
    }
    if (msg.from === msg.to) problems.push(`Self-message "${msg.label}" is not supported on same lifeline.`);
    if (msg.y > layout.footY - 18) problems.push(`Message "${msg.label}" y=${msg.y} exceeds timeline bottom.`);
  }
  if (problems.length) {
    throw new Error(`Sequence layout validation failed:\n- ${problems.join('\n- ')}`);
  }
}

function renderSegment(seg) {
  const x = 36;
  const w = viewBox[0] - 72;
  const lw = Math.max(88, estimateTextPx(seg.label, 8, true) + 16);
  return `          <rect x="${x}" y="${seg.from}" width="${w}" height="${seg.to - seg.from}" rx="8" class="c-lane" stroke-width="1"/>
          <rect x="${x + 10}" y="${seg.from - 7}" width="${lw}" height="14" rx="3" class="c-mask"/>
          <text x="${x + 10 + lw / 2}" y="${seg.from + 3}" class="t-mono t-frontend" font-size="8" font-weight="600" text-anchor="middle">${esc(seg.label)}</text>`;
}

function renderLifeline(p) {
  return `          <line x1="${p.cx}" y1="${layout.headY + layout.boxH}" x2="${p.cx}" y2="${layout.footY}" class="c-lifeline" stroke-width="1.2"/>`;
}

function renderActivation(act) {
  const p = participants.get(act.participant);
  const cls = componentFill[act.type || p.type] || 'c-backend';
  return `          <rect x="${p.cx - 5}" y="${act.from}" width="10" height="${act.to - act.from}" rx="2" class="c-mask"/>
          <rect x="${p.cx - 5}" y="${act.from}" width="10" height="${act.to - act.from}" rx="2" class="${cls}" stroke-width="1.2"/>`;
}

function renderParticipantBox(p, y, isMirror = false) {
  const isFocal = p.focal === true;
  const baseFill = componentFill[p.type] || 'c-external';
  const cls = isFocal ? `${baseFill} is-focal` : baseFill;
  const sw = isFocal ? '1.8' : '1';
  const mirrorAttr = isMirror ? ' data-mirror="true"' : '';
  const sub = p.sublabel
    ? `\n          <text x="${p.cx}" y="${y + 38}" class="t-mono t-muted" font-size="8" text-anchor="middle">${esc(p.sublabel)}</text>`
    : '';
  return `          <rect x="${p.x}" y="${y}" width="${p.width}" height="${p.height}" rx="7" class="c-mask"/>
          <rect x="${p.x}" y="${y}" width="${p.width}" height="${p.height}" rx="7" class="${cls}"${mirrorAttr} stroke-width="${sw}"/>
          <text x="${p.cx}" y="${y + (p.sublabel ? 22 : 30)}" class="t-primary" font-size="11" font-weight="600" text-anchor="middle">${esc(p.label)}</text>${sub}`;
}

const arrowClass = {
  default: ['a-default', 'arrowhead'],
  emphasis: ['a-emphasis', 'arrowhead-emphasis'],
  security: ['a-security', 'arrowhead-security'],
  dashed: ['a-dashed', 'arrowhead-dashed'],
  return: ['a-return', 'arrowhead'],
};

function renderMessage(msg, idx) {
  const from = participants.get(msg.from);
  const to = participants.get(msg.to);
  const dir = to.cx > from.cx ? 1 : -1;
  const x1 = from.cx + dir * 7;
  const x2 = to.cx - dir * 7;
  const [cls, marker] = arrowClass[msg.variant || 'default'] || arrowClass.default;
  const sw = msg.variant === 'emphasis' ? 1.6 : 1.25;
  const cx = (x1 + x2) / 2;
  const lw = Math.max(40, estimateTextPx(msg.label, 8.5, true) + 14);
  const textCls = msg.variant === 'security' ? 't-security' : (msg.variant === 'emphasis' ? 't-focal' : 't-muted');
  const note = msg.note
    ? `\n          <text x="${cx}" y="${msg.y + 15}" class="t-mono t-dim" font-size="7.5" text-anchor="middle">${esc(msg.note)}</text>`
    : '';
  return `          <path d="M ${x1} ${msg.y} L ${x2} ${msg.y}" class="${cls}"${animateAttr(seq.meta, 'edge', idx)} stroke-width="${sw}" marker-end="url(#${marker})"/>
          <rect x="${cx - lw / 2}" y="${msg.y - 16}" width="${lw}" height="14" rx="3" class="c-mask"/>
          <text x="${cx}" y="${msg.y - 6}" class="t-mono ${textCls}" font-size="8.5" font-weight="600" text-anchor="middle">${esc(msg.label)}</text>${note}`;
}

function renderLegend() {
  const y = layout.legendY;
  return `          <line x1="36" y1="${layout.legendLineY}" x2="${viewBox[0] - 36}" y2="${layout.legendLineY}" class="c-grid" stroke-width="1"/>
          <text x="36" y="${y}" class="t-mono t-muted" font-size="9" font-weight="600">LEGEND</text>
          <path d="M 116 ${y - 4} L 146 ${y - 4}" class="a-emphasis" stroke-width="1.6" marker-end="url(#arrowhead-emphasis)"/>
          <text x="154" y="${y}" class="t-muted" font-size="10">核心请求</text>
          <path d="M 236 ${y - 4} L 266 ${y - 4}" class="a-return" stroke-width="1.25" marker-end="url(#arrowhead)"/>
          <text x="274" y="${y}" class="t-muted" font-size="10">响应返回</text>
          <path d="M 356 ${y - 4} L 386 ${y - 4}" class="a-security" stroke-width="1.25" marker-end="url(#arrowhead-security)"/>
          <text x="394" y="${y}" class="t-muted" font-size="10">鉴权校验</text>`;
}

function renderSvg() {
  const pList = [...participants.values()];
  const autoDesc = `时序图包含 ${pList.length} 个参与方与 ${asArray(seq.messages).length} 条交互消息。`;
  return `        <svg viewBox="0 0 ${viewBox[0]} ${viewBox[1]}" ${svgRootAttrs(seq.meta)}>
${svgA11yTags(seq.meta, autoDesc)}
${renderDefinitions()}

          <rect width="100%" height="100%" class="c-bg-rect"/>
          <rect width="100%" height="100%" fill="url(#grid)"/>

          <!-- Segments -->
${asArray(seq.segments).map(renderSegment).join('\n')}

          <!-- Lifelines -->
${pList.map(renderLifeline).join('\n')}

          <!-- Activations -->
${asArray(seq.activations).map(renderActivation).join('\n')}

          <!-- Messages -->
${asArray(seq.messages).map(renderMessage).join('\n')}

          <!-- Participants -->
${pList.map((p) => renderParticipantBox(p, layout.headY, false)).join('\n')}
${pList.map((p) => renderParticipantBox(p, layout.footY, true)).join('\n')}

          <!-- Legend -->
${renderLegend()}
        </svg>`;
}

validateSequence();
writeDiagram({
  outPath,
  template,
  meta: seq.meta,
  defaultEyebrow: 'SEQUENCE · 接口调用时序图',
  footerLabel: 'Sequence Mode',
  svg: renderSvg(),
  cards: seq.cards,
});
