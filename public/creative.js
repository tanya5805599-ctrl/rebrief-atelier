import {BRAND_MATERIALS} from './brand-materials.js';
/* Original design directions and editable concept studies.
   This module does not generate AI images or claim that a template is an API result. */

export const DESIGN_STYLES = Object.freeze([
  { id: 'swiss', name: '瑞士秩序', en: 'Swiss Grid', description: '精确网格、强信息层级、黑白与单一强调色。', prompt: 'Swiss International Typographic Style, rigorous modular grid, asymmetric composition, precise grotesk typography, generous negative space, one restrained signal color, no decorative clutter', palette: ['#e9e7df', '#202628', '#b84331'] },
  { id: 'editorial', name: '当代编辑', en: 'Editorial', description: '书刊式版面、衬线对比、精致而安静的叙事。', prompt: 'contemporary editorial design, refined serif and sans-serif contrast, carefully paced typography, magazine-like hierarchy, tactile uncoated paper, quiet art direction, sophisticated restrained composition', palette: ['#e7e2d6', '#292c28', '#797d61'] },
  { id: 'organic', name: '自然有机', en: 'Organic Matter', description: '流动轮廓、自然低饱和配色与触感材料。', prompt: 'organic contemporary graphic design, flowing abstract biomorphic forms, desaturated natural pigments, tactile paper and linen, subtle material grain, warm soft side lighting, deliberate visual restraint', palette: ['#dcd9c8', '#3e5148', '#9eae86'] },
  { id: 'eastern', name: '东方当代', en: 'Eastern Modern', description: '以结构、节奏与留白重释文化母题。', prompt: 'contemporary East Asian visual language, abstract reinterpretation of cultural structure and rhythm, architectural proportions, generous negative space, mineral pigment palette, refined typographic hierarchy; do not paste traditional symbols as decoration', palette: ['#e7dfcf', '#343f3c', '#ad604a'] },
  { id: 'geometric', name: '几何实验', en: 'Modular Play', description: '模块、形状与鲜明色块构成有识别度的系统。', prompt: 'experimental geometric visual identity, modular shapes, bold yet disciplined color blocks, circles and architectural arcs, playful systematic compositions, crisp flat graphic design translated consistently across physical objects', palette: ['#e7e7e1', '#233f56', '#d9aa48'] },
  { id: 'retro', name: '复古印刷', en: 'Print Archive', description: '限色套印、颗粒与档案感，保留清晰秩序。', prompt: 'restrained retro printmaking and risograph aesthetic, two-color spot ink, slight registration offset, tactile recycled paper, subtle halftone grain, archival numbering and typographic hierarchy; contemporary original composition rather than imitation of an existing poster', palette: ['#e3d7bb', '#384e58', '#b9573c'] }
]);

export const DESIGN_OBJECTS = Object.freeze({
  brand: BRAND_MATERIALS,
  packaging: Object.freeze([
    { id: 'box', name: '纸盒包装', prompt: 'an original folding carton packaging concept, front and three-quarter view, legible visual hierarchy' },
    { id: 'bottle', name: '瓶器包装', prompt: 'an original bottle and label packaging concept, realistic proportions and a coherent label system' },
    { id: 'giftbox', name: '礼盒系统', prompt: 'a coordinated rigid gift box system, opening experience, inner arrangement and outer identity' },
    { id: 'pouch', name: '软包装', prompt: 'a flexible stand-up pouch packaging system, contemporary front-face graphic layout and practical information zones' },
    { id: 'set', name: '系列组合', prompt: 'a coherent family of bottles and cartons, systematic typography, recognizable series differences' }
  ]),
  culture: Object.freeze([
    { id: 'tote', name: '帆布袋', prompt: 'a cultural merchandise tote bag, realistic textile construction, an original graphic adapted to the printable area' },
    { id: 'postcard', name: '明信片', prompt: 'a coordinated front-and-back postcard series, collectible editorial layout, an original cultural graphic system' },
    { id: 'pin', name: '徽章', prompt: 'a small coordinated cultural badge and pin collection, bold simple silhouettes, shapes readable at miniature scale' },
    { id: 'sticker', name: '贴纸组件', prompt: 'an original die-cut cultural sticker sheet, a family of distinct modular graphics with clean cutlines and consistent visual language' },
    { id: 'mug', name: '杯器', prompt: 'a cultural merchandise ceramic mug, original artwork mapped to the curved surface, coherent handle and print placement' },
    { id: 'giftset', name: '文创礼盒', prompt: 'a coordinated cultural merchandise gift set with a rigid box, printed cards and an everyday-use object, consistent design system across every item' }
  ])
});

export function styleFor(id) {
  const value = typeof id === 'object' && id ? id.id : id;
  return DESIGN_STYLES.find(style => style.id === value) || DESIGN_STYLES[0];
}

export function objectFor(domain, id) {
  const objects = DESIGN_OBJECTS[domain] || DESIGN_OBJECTS.packaging;
  return objects.find(object => object.id === id) || objects[0];
}

const text = (value, max = 4000) => String(value ?? '').trim().slice(0, max);
const xml = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[character]));
const validColor = (value, fallback) => /^#[0-9a-f]{6}$/i.test(value || '') ? value : fallback;

export function buildImagePrompt(options = {}) {
  const project = options.project || {};
  const domain = ['brand','culture','packaging'].includes(options.domain)?options.domain:'packaging';
  const style = styleFor(options.style);
  const object = objectFor(domain, options.objectType);
  const lines = [
    '创作一张原创设计概念图 / Create one original design concept image.',
    `项目 / Project: ${text(project.name, 160) || text(options.brand, 80) || 'New creative study'}.`,
    `设计任务 / Brief: ${text(project.brief) || '建立一致、清晰、适用于真实载体的视觉系统。'}`,
    `目标受众 / Audience: ${text(project.audience, 600) || '以项目确认的人群与使用场景为准。'}`,
    `关键词 / Keywords: ${text(project.keywords, 600) || '清晰、原创、系统化。'}`,
    `设计领域 / Domain: ${domain==='brand'?'品牌平面物料 / Brand communication materials':domain === 'culture' ? '文化创意产品 / Cultural merchandise' : '包装设计 / Packaging design'}.`,
    `载体 / Object: ${object.name}. ${object.prompt}.`,
    `视觉风格 / Visual direction: ${style.name} / ${style.en}. ${style.prompt}.`,
    `建议配色 / Suggested palette: ${style.palette.join(', ')}.`,
    `品牌或系列 / Brand or collection: ${text(options.brand, 100) || text(project.name, 100) || 'STUDIO / COLLECTION 01'}.`
  ];
  if (domain === 'culture') {
    lines.push(
      `文化母题 / Cultural motif: ${text(options.culturalMotif, 1200) || '待定义；使用抽象原创几何，不虚构具体文化归属。'}`,
      `文化来源 / Cultural source: ${text(options.culturalSource, 1600) || '尚未提供可核查来源；不得声称图形来自特定文物或传统。'}`,
      `提取与转译规则 / Translation rules: ${text(options.culturalRules, 1800) || '从结构、比例、节奏与颜色提炼视觉规则，再适配载体；避免直接粘贴文化符号。'}`,
      '文创设计方法 / Method: cultural motif → visual extraction rules → original graphic components → adaptation to the selected object. Preserve the cultural context and explainable design logic.'
    );
  }
  if(domain==='brand')lines.push(`标题 / Headline: ${text(options.headline,100)||'以清晰的品牌识别与主次层级为准'}`,`辅助文字 / Supporting copy: ${text(options.subline,300)||'保持简短，避免虚构联系方式和产品功效。'}`);
  if (text(options.prompt)) lines.push(`本次设计要求 / Additional direction: ${text(options.prompt)}`);
  const aspectMap={'1024x1024':'1:1','1536x1024':'3:2','1024x1536':'2:3'};
  const aspect = aspectMap[options.aspect] || (['1:1', '3:2', '2:3', '16:9', '4:3'].includes(options.aspect) ? options.aspect : '3:2');
  lines.push(
    `构图比例 / Aspect ratio: ${aspect}. ${domain==='brand'?'Prioritize the selected flat communication layout, clear typographic hierarchy, consistent brand identity and appropriate print margins.':'Show the selected physical object clearly, with appropriate printable margins and believable materials.'}`,
    domain==='brand'?'呈现 / Presentation: premium graphic art direction, flat print-ready composition study, crisp edges, disciplined grid and legible copy. Use one coherent visual language. Do not invent product claims.':'呈现 / Presentation: professional studio art direction, soft directional lighting, calm background, crisp edges, balanced hierarchy. Use a single coherent design language. Avoid irrelevant extra objects and illegible pseudo-text.',
    '原创约束 / Originality: do not reproduce reference logos, signature layouts or an identifiable designer’s exact work. Reference visual principles, not a studio’s copyrighted identity. This is a concept exploration, not a production-ready dieline or verified manufacturable design.'
  );
  return lines.join('\n\n');
}

function identity(options) {
  const style = styleFor(options.style);
  const palette = Array.isArray(options.palette) ? options.palette : style.palette;
  return {
    style,
    paper: validColor(palette[0], style.palette[0]),
    ink: validColor(palette[1], style.palette[1]),
    accent: validColor(palette[2], style.palette[2]),
    brand: text(options.brand || options.project?.name || 'FORM / FIELD', 24),
    subtitle: text(options.culturalMotif || 'EVERYDAY CULTURE', 38),
    prefix: `creative-${style.id}-${objectFor('culture', options.objectType).id}`
  };
}

function pattern(style, paper, ink, accent, variant = 0) {
  const frame = `<rect width="300" height="360" fill="${paper}"/>`;
  const label = `<text x="22" y="333" font-family="Arial,Helvetica,sans-serif" font-size="8" letter-spacing="2" fill="${ink}">FORM / FIELD — ${String(variant + 1).padStart(2, '0')}</text>`;
  let marks;
  if (style === 'swiss') {
    marks = `<path d="M25 92H275M25 289H275" stroke="${ink}" stroke-width="1"/><circle cx="187" cy="178" r="71" fill="${accent}"/><path d="M37 115H77V259H37Z" fill="${ink}"/><text x="25" y="67" font-family="Arial,Helvetica,sans-serif" font-size="40" letter-spacing="-2" fill="${ink}">0${variant + 1}</text><path d="M100 115V259M109 115V259M118 115V259" stroke="${ink}" stroke-width="1"/><text x="275" y="69" text-anchor="end" font-family="Arial,sans-serif" font-size="7" letter-spacing="1.5" fill="${ink}">CULTURAL / STUDY</text>`;
  } else if (style === 'editorial') {
    marks = `<rect x="30" y="30" width="240" height="265" fill="none" stroke="${ink}" stroke-width=".7"/><path d="M60 215C60 104 240 104 240 215V267H60Z" fill="${accent}"/><circle cx="150" cy="181" r="41" fill="${paper}"/><text x="45" y="85" font-family="Georgia,serif" font-size="37" letter-spacing="-1.5" fill="${ink}">The quiet</text><text x="45" y="122" font-family="Georgia,serif" font-style="italic" font-size="37" letter-spacing="-1" fill="${ink}">between.</text><path d="M45 282H255" stroke="${ink}" stroke-width=".7"/>`;
  } else if (style === 'organic') {
    marks = `<path d="M28 214C6 164 69 142 70 95S127 19 163 66S282 83 274 152S211 215 221 263S69 304 28 214Z" fill="${accent}"/><path d="M70 242C138 202 94 119 185 89M83 262C162 209 128 124 209 108M104 280C182 237 159 152 237 126" fill="none" stroke="${ink}" stroke-width="2.2"/><circle cx="56" cy="56" r="12" fill="${ink}"/><text x="26" y="310" font-family="Arial,sans-serif" font-size="9" letter-spacing="3" fill="${ink}">GROW / TOGETHER</text>`;
  } else if (style === 'eastern') {
    marks = `<path d="M55 276V115C55 64 245 64 245 115V276Z" fill="${ink}"/><path d="M78 276V125C78 87 222 87 222 125V276Z" fill="${paper}"/><path d="M100 276V139C100 114 200 114 200 139V276Z" fill="${accent}"/><path d="M118 276V152C118 134 182 134 182 152V276Z" fill="${paper}"/><path d="M31 295H269M31 302H269" stroke="${ink}" stroke-width=".7"/><circle cx="226" cy="47" r="16" fill="${accent}"/><path d="M45 30V67M52 30V67M59 30V67" stroke="${ink}" stroke-width="1"/><text x="278" y="157" transform="rotate(90 278 157)" font-family="Arial,sans-serif" font-size="7" letter-spacing="2" fill="${ink}">INTERVAL / CONTINUITY</text>`;
  } else if (style === 'geometric') {
    marks = `<rect x="28" y="42" width="119" height="119" rx="2" fill="${ink}"/><path d="M157 161V42H276V161Z" fill="${accent}"/><path d="M176 161V61H257V161Z" fill="${paper}"/><circle cx="87" cy="226" r="59" fill="${accent}"/><rect x="157" y="174" width="119" height="119" rx="59" fill="${ink}"/><path d="M28 161 147 42M28 42 147 161" stroke="${paper}" stroke-width="1.5"/><path d="M157 233H276M216 174V293" stroke="${paper}" stroke-width="1"/>`;
  } else {
    marks = `<circle cx="149" cy="168" r="101" fill="${accent}"/><circle cx="156" cy="164" r="101" fill="none" stroke="${ink}" stroke-width="2"/><path d="M63 197H240M63 206H240M71 215H232M85 224H220M105 233H205" stroke="${paper}" stroke-width="3"/><path d="M41 31H259M41 297H259" stroke="${ink}" stroke-width="1.5"/><text x="150" y="65" text-anchor="middle" font-family="Georgia,serif" font-size="27" fill="${ink}">NEW ARCHIVE</text><text x="150" y="287" text-anchor="middle" font-family="Arial,sans-serif" font-size="8" letter-spacing="4" fill="${ink}">A DAILY EDITION</text>`;
  }
  return `<g data-layer="original-graphic-${style}">${frame}${marks}${label}</g>`;
}

function graphic(x, y, width, height, design, variant = 0) {
  return `<g transform="translate(${x} ${y}) scale(${width / 300} ${height / 360})">${pattern(design.style.id, design.paper, design.ink, design.accent, variant)}</g>`;
}

function wordmark(x, y, size, design, extra = '') {
  const fontSize = Math.min(size, 270 / Math.max(design.brand.length * .64, 1));
  return `<text x="${x}" y="${y}" font-family="Arial,Helvetica,sans-serif" font-size="${fontSize}" font-weight="500" letter-spacing="${size > 16 ? 1 : 1.5}" fill="${design.ink}" ${extra}>${xml(design.brand)}</text>`;
}

function tote(design) {
  const p = design.prefix;
  return `<g data-layer="tote"><ellipse cx="610" cy="690" rx="206" ry="18" fill="${design.ink}" opacity=".12" filter="url(#${p}-blur)"/><path d="M475 236V148C475 58 698 58 698 148V236" fill="none" stroke="#adab9e" stroke-width="23"/><path d="M475 232V147C475 70 698 70 698 147V232" fill="none" stroke="#ede9dd" stroke-width="15"/><path d="M407 205Q585 223 764 204L793 627Q791 665 752 673Q576 694 411 665Q386 658 389 625Z" fill="url(#${p}-fabric)"/><path d="M415 221 403 625Q405 649 426 651M751 222 777 622Q779 650 751 656" fill="none" stroke="#acae9f" stroke-width="1" stroke-dasharray="3 3"/><path d="M407 205Q579 224 764 204" fill="none" stroke="#b5b5a7" stroke-width="2"/>${graphic(463, 278, 250, 300, design)}${wordmark(460, 623, 12, design)}<path d="M434 245 433 629M739 245 758 630" fill="none" stroke="#fff" opacity=".28" stroke-width="9"/></g>`;
}

function postcard(design) {
  const p = design.prefix;
  return `<g data-layer="postcard-back" transform="translate(205 283) rotate(-9 220 150)"><rect width="470" height="310" rx="2" fill="#000" opacity=".12" transform="translate(8 13)" filter="url(#${p}-blur)"/><rect width="470" height="310" fill="#f0eee7"/><path d="M234 36V272M267 153H423M267 184H423M267 215H423" stroke="${design.ink}" opacity=".35" stroke-width=".8"/><rect x="389" y="28" width="48" height="57" fill="none" stroke="${design.ink}" stroke-width=".7"/><text x="27" y="41" font-family="Arial,sans-serif" font-size="11" letter-spacing="3" fill="${design.ink}">CORRESPONDENCE</text><text x="27" y="269" font-family="Arial,sans-serif" font-size="8" letter-spacing="2" fill="${design.ink}">A NOTE FROM SOMEWHERE.</text></g><g data-layer="postcard-front" transform="translate(528 151) rotate(8 190 235)"><rect width="360" height="462" rx="2" fill="#000" opacity=".15" transform="translate(9 15)" filter="url(#${p}-blur)"/><rect width="360" height="462" fill="${design.paper}"/>${graphic(20, 22, 320, 370, design)}${wordmark(24, 433, 13, design)}<text x="336" y="433" text-anchor="end" font-family="monospace" font-size="9" fill="${design.ink}">01 / 06</text></g>`;
}

function pin(design) {
  const p = design.prefix;
  return `<g data-layer="badge-card"><rect x="301" y="145" width="565" height="499" rx="3" fill="#000" opacity=".12" transform="translate(9 15)" filter="url(#${p}-blur)"/><rect x="301" y="145" width="565" height="499" rx="3" fill="${design.paper}"/><path d="M329 180H838" stroke="${design.ink}" stroke-width=".6"/>${wordmark(330, 215, 18, design)}<text x="838" y="211" text-anchor="end" font-family="monospace" font-size="9" fill="${design.ink}">OBJECTS 01–03</text><g transform="translate(385 295)"><circle cx="81" cy="100" r="99" fill="#000" opacity=".12" transform="translate(7 10)" filter="url(#${p}-blur)"/><circle cx="81" cy="100" r="98" fill="${design.ink}"/><circle cx="81" cy="100" r="93" fill="#eeeade"/><g clip-path="url(#${p}-badge)">${graphic(-8, -4, 180, 216, design)}</g><circle cx="81" cy="100" r="92" fill="none" stroke="#fff" stroke-width="2" opacity=".55"/></g><g transform="translate(645 300) rotate(9)"><rect width="127" height="170" rx="62" fill="#000" opacity=".15" transform="translate(7 9)" filter="url(#${p}-blur)"/><rect width="127" height="170" rx="62" fill="${design.accent}"/><path d="M25 84Q63 4 103 84Q63 169 25 84Z" fill="${design.paper}"/><path d="M63 41V130M35 84H92" stroke="${design.ink}" stroke-width="2"/><circle cx="63" cy="84" r="17" fill="${design.ink}"/></g><text x="330" y="605" font-family="Arial,sans-serif" font-size="9" letter-spacing="2" fill="${design.ink}">SMALL OBJECTS. A SHARED LANGUAGE.</text></g>`;
}

function sticker(design) {
  const p = design.prefix;
  return `<g data-layer="sticker-sheet" transform="translate(365 124) rotate(-5 230 275)"><rect width="468" height="549" rx="4" fill="#000" opacity=".12" transform="translate(8 15)" filter="url(#${p}-blur)"/><rect width="468" height="549" rx="4" fill="#eeece5"/>${wordmark(29, 45, 16, design)}<text x="439" y="44" text-anchor="end" font-family="monospace" font-size="8" fill="${design.ink}">GRAPHIC COMPONENTS</text><path d="M25 66H443" stroke="${design.ink}" stroke-width=".6"/><g transform="translate(29 92)"><rect width="183" height="214" rx="12" fill="#fff" stroke="#d4d2ca" stroke-width=".7"/>${graphic(8, 8, 167, 198, design)}</g><g transform="translate(243 98)"><circle cx="88" cy="88" r="89" fill="#fff" stroke="#d4d2ca" stroke-width=".7"/><circle cx="88" cy="88" r="80" fill="${design.accent}"/><path d="M42 129V70C42 27 134 27 134 70V129Z" fill="${design.ink}"/><path d="M60 129V73C60 49 116 49 116 73V129Z" fill="${design.paper}"/></g><g transform="translate(34 339)"><path d="M0 58Q0 0 58 0H123V116H58Q0 116 0 58Z" fill="#fff" stroke="#d4d2ca"/><path d="M9 58Q9 9 58 9H114V107H58Q9 107 9 58Z" fill="${design.ink}"/><circle cx="61" cy="58" r="31" fill="${design.paper}"/><path d="M61 27V89M30 58H92" stroke="${design.accent}" stroke-width="10"/></g><g transform="translate(201 328)"><rect width="226" height="145" rx="12" fill="#fff" stroke="#d4d2ca"/><rect x="8" y="8" width="210" height="129" rx="5" fill="${design.paper}"/><path d="M27 108 69 35 112 108 154 35 197 108" fill="none" stroke="${design.ink}" stroke-width="17"/><circle cx="112" cy="40" r="15" fill="${design.accent}"/></g><text x="29" y="520" font-family="Arial,sans-serif" font-size="8" letter-spacing="2" fill="${design.ink}">A COLLECTION OF ORIGINAL FORMS / 04 ELEMENTS</text></g>`;
}

function mug(design) {
  const p = design.prefix;
  return `<g data-layer="ceramic-mug"><ellipse cx="605" cy="660" rx="205" ry="22" fill="${design.ink}" opacity=".12" filter="url(#${p}-blur)"/><path d="M754 268C961 209 1005 540 779 541" fill="none" stroke="#c4c0b3" stroke-width="46"/><path d="M754 263C946 227 974 511 777 520" fill="none" stroke="#ece9df" stroke-width="32"/><path d="M386 239Q574 181 781 239L759 584Q754 650 578 656Q402 650 403 589Z" fill="url(#${p}-ceramic)"/><ellipse cx="584" cy="239" rx="198" ry="57" fill="#eeebe3"/><ellipse cx="584" cy="239" rx="171" ry="39" fill="#a6a397"/><ellipse cx="584" cy="245" rx="164" ry="31" fill="#c4c0b2"/><path d="M407 274Q434 289 443 289L451 587Q450 620 431 615Z" fill="#fff" opacity=".24"/><g clip-path="url(#${p}-mug)">${graphic(450, 301, 253, 294, design)}</g><path d="M390 241Q582 298 780 241" fill="none" stroke="#fff" stroke-width="3" opacity=".55"/></g>`;
}

function giftset(design) {
  const p = design.prefix;
  return `<g data-layer="gift-set"><ellipse cx="619" cy="648" rx="311" ry="34" fill="${design.ink}" opacity=".12" filter="url(#${p}-blur)"/><g transform="translate(253 295)"><path d="M0 49 351 0 581 109 226 169Z" fill="${design.paper}"/><path d="M0 49V246L226 363V169Z" fill="${design.accent}"/><path d="M226 169 581 109V306L226 363Z" fill="${design.paper}"/><path d="M226 169 581 109V306L226 363Z" fill="#000" opacity=".1"/><path d="M0 49 351 0 581 109 226 169Z" fill="#fff" opacity=".14"/><g transform="matrix(1 -.16 0 1 248 216)">${wordmark(0, 30, 24, design)}<path d="M0 49H272" stroke="${design.ink}" stroke-width=".7"/><text x="0" y="82" font-family="Arial,sans-serif" font-size="10" letter-spacing="2" fill="${design.ink}">OBJECTS FOR THE EVERYDAY</text></g></g><g transform="translate(477 109) rotate(10 165 160)"><rect width="273" height="318" rx="2" fill="#000" opacity=".15" transform="translate(7 10)" filter="url(#${p}-blur)"/>${graphic(0, 0, 273, 318, design)}</g><g transform="translate(206 178) rotate(-13 105 80)"><rect width="209" height="143" rx="2" fill="#000" opacity=".12" transform="translate(5 8)" filter="url(#${p}-blur)"/><rect width="209" height="143" fill="${design.ink}"/><circle cx="61" cy="72" r="43" fill="${design.paper}"/><path d="M61 29V115M18 72H104" stroke="${design.accent}" stroke-width="10"/><text x="123" y="57" font-family="Arial,sans-serif" font-size="8" letter-spacing="2" fill="${design.paper}">FORM</text><text x="123" y="75" font-family="Arial,sans-serif" font-size="8" letter-spacing="2" fill="${design.paper}">FIELD</text><text x="123" y="110" font-family="monospace" font-size="7" fill="${design.paper}">01 / 06</text></g></g>`;
}

export function conceptSvg(options = {}) {
  const design = identity(options);
  const object = objectFor('culture', options.objectType);
  const p = design.prefix;
  const background = validColor(options.background, '#d4d1c8');
  const renders = { tote, postcard, pin, sticker, mug, giftset };
  const renderObject = renders[object.id] || tote;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800" role="img" aria-label="${xml(design.brand)} ${xml(object.name)} 原创概念示意"><defs><filter id="${p}-blur" x="-50%" y="-100%" width="200%" height="300%"><feGaussianBlur stdDeviation="9"/></filter><linearGradient id="${p}-fabric" x1="0" y1="0" x2="1" y2=".2"><stop stop-color="#b7b8aa"/><stop offset=".12" stop-color="#e6e2d2"/><stop offset=".48" stop-color="#eae7d8"/><stop offset=".88" stop-color="#d7d6c8"/><stop offset="1" stop-color="#c0c3b4"/></linearGradient><linearGradient id="${p}-ceramic" x1="0" y1="0" x2="1" y2=".2"><stop stop-color="#c7c4b9"/><stop offset=".22" stop-color="#f1eee5"/><stop offset=".7" stop-color="#e7e4da"/><stop offset="1" stop-color="#b8b6aa"/></linearGradient><radialGradient id="${p}-light" cx=".35" cy=".15" r=".9"><stop stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient><clipPath id="${p}-badge"><circle cx="81" cy="100" r="91"/></clipPath><clipPath id="${p}-mug"><path d="M450 305Q573 326 703 303V594Q574 625 450 594Z"/></clipPath></defs><g data-layer="environment"><rect width="1200" height="800" fill="${background}"/><rect width="1200" height="800" fill="url(#${p}-light)"/><path d="M0 630 1200 533V800H0Z" fill="${design.ink}" opacity=".025"/></g><g data-layer="object">${renderObject(design)}</g><g data-layer="caption" fill="${design.ink}"><text x="47" y="48" font-family="Arial,Helvetica,sans-serif" font-size="9" letter-spacing="2.8" opacity=".72">${xml(design.brand)} / CULTURAL OBJECTS</text><text x="1153" y="48" text-anchor="end" font-family="monospace" font-size="9" letter-spacing="1.5" opacity=".62">${xml(design.style.en.toUpperCase())}</text><path d="M47 739H1153" stroke="${design.ink}" stroke-width=".6" opacity=".25"/><text x="47" y="767" font-family="Arial,Helvetica,sans-serif" font-size="9" letter-spacing="2.2" opacity=".7">CONCEPT STUDY / ORIGINAL GRAPHIC SYSTEM</text><text x="1153" y="767" text-anchor="end" font-family="monospace" font-size="8" letter-spacing="1" opacity=".6">PARAMETRIC PREVIEW — NOT AN AI IMAGE</text></g></svg>`;
}

export function validateCreativeRecord(record) {
  if (!record || typeof record !== 'object') return false;
  if (!['packaging', 'culture', 'brand'].includes(record.domain)) return false;
  if (!DESIGN_STYLES.some(style => style.id === record.style)) return false;
  if (!DESIGN_OBJECTS[record.domain].some(object => object.id === record.objectType)) return false;
  if (record.prompt !== undefined && (typeof record.prompt !== 'string' || record.prompt.length > 12000)) return false;
  if (record.kind !== undefined && !['template', 'generated'].includes(record.kind)) return false;
  return true;
}
