const ESCAPE_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPE_MAP[c]);
}

export function formatInlineCode(text) {
  const str = String(text ?? '');
  const parts = str.split(/(`[^`]+`)/g);
  return parts.map((part) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return `<code>${esc(part.slice(1, -1))}</code>`;
    }
    return esc(part);
  }).join('');
}

export function renderDefinitions() {
  return `          <defs>
            <marker id="arrowhead" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
              <polygon points="0 0, 8 3, 0 6" class="m-default"/>
            </marker>
            <marker id="arrowhead-emphasis" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
              <polygon points="0 0, 8 3, 0 6" class="m-emphasis"/>
            </marker>
            <marker id="arrowhead-security" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
              <polygon points="0 0, 8 3, 0 6" class="m-security"/>
            </marker>
            <marker id="arrowhead-dashed" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
              <polygon points="0 0, 8 3, 0 6" class="m-dashed"/>
            </marker>
            <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse">
              <path d="M 32 0 L 0 0 0 32" class="c-grid" stroke-width="0.6"/>
            </pattern>
          </defs>`;
}

export function renderHeader(meta, defaultEyebrow) {
  const eyebrow = esc(meta.eyebrow || defaultEyebrow);
  const title = esc(meta.title);
  const subtitle = meta.subtitle
    ? `\n      <p class="subtitle">${esc(meta.subtitle)}</p>`
    : '';
  const insight = meta.insight
    ? `\n      <div class="hero-insight">${formatInlineCode(meta.insight)}</div>`
    : '';
  return `    <header class="hero" aria-labelledby="bw-page-title">
      <span class="hero-eyebrow">${eyebrow}</span>
      <h1 id="bw-page-title">${title}</h1>${subtitle}${insight}
    </header>`;
}

export function renderCards(cards) {
  const list = Array.isArray(cards) ? cards : [];
  if (list.length === 0) return '';
  const gridClass = list.length === 3 ? 'cards cards-3' : (list.length === 2 ? 'cards cards-2' : 'cards');
  return `    <section class="${gridClass}" aria-label="架构说明卡片">
${list.map((card) => {
    const foot = card.footer
      ? `\n        <div class="card-foot">${formatInlineCode(card.footer)}</div>`
      : '';
    return `      <article class="card">
        <div class="card-header">
          <span class="card-dot ${esc(card.dot)}"></span>
          <h3>${esc(card.title)}</h3>
        </div>
        <ul>
${card.items.map((item) => `          <li>${formatInlineCode(item)}</li>`).join('\n')}
        </ul>${foot}
      </article>`;
  }).join('\n')}
    </section>`;
}

export function renderFooter(meta, footerLabel) {
  const source = meta.source
    ? formatInlineCode(meta.source)
    : '本图谱基于浅蓝白契约与确定性排版引擎生成。';
  return `    <footer class="bottom-foot">
      <span><strong>口径说明</strong> · ${source}</span>
      <span class="meta-mono">${esc(footerLabel)} · Kitt Diagram</span>
    </footer>`;
}

const HEADER_SLOT_RE = /    <!-- BW_DIAGRAM:HEADER_SLOT_START -->[\s\S]*?    <!-- BW_DIAGRAM:HEADER_SLOT_END -->/;
const SVG_SLOT_RE = /        <!-- BW_DIAGRAM:SVG_SLOT_START -->[\s\S]*?        <!-- BW_DIAGRAM:SVG_SLOT_END -->/;
const CARDS_SLOT_RE = /    <!-- BW_DIAGRAM:CARDS_SLOT_START -->[\s\S]*?    <!-- BW_DIAGRAM:CARDS_SLOT_END -->/;
const FOOTER_SLOT_RE = /    <!-- BW_DIAGRAM:FOOTER_SLOT_START -->[\s\S]*?    <!-- BW_DIAGRAM:FOOTER_SLOT_END -->/;
const TITLE_RE = /<title>[\s\S]*?<\/title>/;

export function applyTemplate(template, { title, header, svg, cards, footer }) {
  for (const [name, re] of [
    ['HEADER_SLOT', HEADER_SLOT_RE],
    ['SVG_SLOT', SVG_SLOT_RE],
    ['CARDS_SLOT', CARDS_SLOT_RE],
    ['FOOTER_SLOT', FOOTER_SLOT_RE],
    ['TITLE', TITLE_RE],
  ]) {
    if (!re.test(template)) {
      throw new Error(`applyTemplate: template missing ${name}`);
    }
  }
  return template
    .replace(TITLE_RE, () => `<title>${esc(title)} · 浅蓝白图谱</title>`)
    .replace(HEADER_SLOT_RE, () => header)
    .replace(SVG_SLOT_RE, () => svg)
    .replace(CARDS_SLOT_RE, () => cards)
    .replace(FOOTER_SLOT_RE, () => footer);
}

const FULLWIDTH_RE = /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦　-〿\u{1F000}-\u{1FAFF}\u{20000}-\u{3FFFD}]/u;

export function textUnits(text) {
  let units = 0;
  for (const ch of String(text ?? '')) units += FULLWIDTH_RE.test(ch) ? 2 : 1;
  return units;
}

export function estimateTextPx(text, fontSize, isMono = false) {
  let width = 0;
  const ascFactor = isMono ? 0.62 : 0.56;
  const cjkFactor = isMono ? 1.08 : 1.02;
  for (const ch of String(text ?? '')) {
    width += FULLWIDTH_RE.test(ch) ? fontSize * cjkFactor : fontSize * ascFactor;
  }
  return width;
}
