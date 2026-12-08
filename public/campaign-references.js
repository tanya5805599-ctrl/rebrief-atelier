import {BRAND_CASES} from './brand-cases.js';

const bySlug = new Map(BRAND_CASES.map(item => [item.slug, item]));
const seedProject = 'p-aether';

export function campaignFor(reference) {
  const item = bySlug.get(reference?.caseSlug);
  return item?.url === reference?.url ? item : undefined;
}

export function campaignReference(item, projectId, board, favorite = false) {
  return {
    id: `case-${projectId}-${item.slug}`,
    projectId, caseSlug: item.slug, title: item.title, source: '官方案例', author: item.author,
    url: item.url, image: '', category: item.category, tags: [...item.tags],
    board, favorite, note: item.note, createdAt: ''
  };
}

export function seedCampaigns() {
  return BRAND_CASES.map((item, index) =>
    campaignReference(item, seedProject, [2, 5].includes(index) ? '品牌系统' : 'AETHER 灵感板', index < 3)
  );
}

export function projectCatalog(projectId, board) {
  return BRAND_CASES.map(item => campaignReference(item, projectId, board));
}

export function referenceSearchText(reference) {
  const item = campaignFor(reference);
  return [reference.title, reference.note, ...reference.tags, reference.category, reference.author,
    item?.brand, item?.year, item?.aiUse].filter(Boolean).join(' ').toLowerCase();
}

export function officialLink(reference, escape) {
  const item = campaignFor(reference);
  return item ? `<a class="campaign-original" href="${escape(item.url)}" target="_blank" rel="noopener noreferrer" aria-label="查看 ${escape(item.brand)} 的官方案例">官方原作 ↗</a>` : '';
}

export function referencePreview(reference, escape, detail = false) {
  const item = campaignFor(reference);
  // User-provided image data stays local. Only the compiled catalog can supply a remote preview URL.
  const image = reference.image || item?.imageUrl;
  const alt = reference.image ? reference.title : item?.alt || item?.title || reference.title;
  const caption = item ? item.brand : reference.author || reference.source;
  const fallback = image ? '预览图暂未载入' : '链接收藏';
  return `<span class="campaign-cover${detail ? ' campaign-cover-detail' : ''}">
    ${image ? `<img class="${detail ? 'detail-image' : 'reference-preview'}" data-reference-image src="${escape(image)}" alt="${escape(alt)}" loading="${detail ? 'eager' : 'lazy'}" decoding="async" referrerpolicy="no-referrer">` : ''}
    <span class="campaign-offline" ${image ? 'hidden' : ''}><strong>${escape(caption)}</strong><small>${fallback}</small></span>
  </span>`;
}

export function installPreviewFallback(root) {
  root.addEventListener('error', event => {
    const image = event.target;
    if (!image.matches?.('img[data-reference-image]')) return;
    const fallback = image.parentElement?.querySelector('.campaign-offline');
    if (fallback) {
      image.hidden = true;
      fallback.hidden = false;
    }
  }, true);
}

export function caseFacts(reference, escape) {
  const item = campaignFor(reference);
  if (!item) return '';
  return `<dl class="campaign-facts">
    <div><dt>品牌 / 年份</dt><dd>${escape(item.brand)} · ${escape(item.year)}</dd></div>
    <div><dt>创意团队</dt><dd>${escape(item.author)}</dd></div>
    <div><dt>作品图源</dt><dd>${escape(item.credit)}</dd></div>
    <div><dt>AI 的使用</dt><dd>${escape(item.aiUse)}</dd></div>
    ${reference.image ? '<div><dt>预览图</dt><dd>此项目使用了个人上传的替代图片。</dd></div>' : ''}
  </dl>`;
}
