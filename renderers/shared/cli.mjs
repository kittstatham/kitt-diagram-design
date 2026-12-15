import fs from 'node:fs';
import path from 'node:path';
import { applyTemplate, renderCards, renderHeader, renderFooter, esc } from './utils.mjs';
import { validateSchema } from './validator.mjs';

export function loadDiagram({ rendererDir, diagramType }) {
  const skillRoot = path.resolve(rendererDir, '../..');
  const inputArg = process.argv[2];
  if (!inputArg) {
    throw new Error(`Usage: render-${diagramType}.mjs <input.json> [output.html]`);
  }
  const inputPath = path.resolve(inputArg);
  const diagram = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
  validateSchema(diagramType, diagram);
  const template = fs.readFileSync(path.join(skillRoot, 'assets/light-diagram-template.html'), 'utf8');
  const outPath = path.resolve(process.cwd(), process.argv[3] || diagram.meta?.output || `${diagramType}.html`);
  return { diagram, template, outPath };
}

export function writeDiagram({ outPath, template, meta, defaultEyebrow, footerLabel, svg, cards }) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const html = applyTemplate(template, {
    title: meta.title,
    header: renderHeader(meta, defaultEyebrow),
    svg,
    cards: renderCards(cards),
    footer: renderFooter(meta, footerLabel),
  });
  fs.writeFileSync(outPath, html, 'utf8');
  console.log(outPath);
}

export function svgRootAttrs(meta) {
  const animation = meta.animation === 'trace' ? ' data-animation="trace"' : '';
  const grid = meta.grid === 'off' ? ' data-grid="off"' : '';
  return `xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="bw-svg-title bw-svg-desc"${animation}${grid}`;
}

export function svgA11yTags(meta, autoDesc) {
  const descText = meta.desc || autoDesc || (meta.subtitle ? `${meta.title}：${meta.subtitle}` : meta.title);
  return `          <title id="bw-svg-title">${esc(meta.title)}</title>
          <desc id="bw-svg-desc">${esc(descText)}</desc>`;
}

export function animateAttr(meta, kind, step) {
  const safeStep = Number.isFinite(step) && step >= 0 ? Math.floor(step) : 0;
  return ` data-animate="${kind}" style="--step:${safeStep}"`;
}
