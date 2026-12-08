import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {createSeed, validateState, migrateSeedCampaigns, escapeHtml} from '../public/studio.js';
import {campaignFor, caseFacts, referencePreview, installPreviewFallback, projectCatalog, referenceSearchText} from '../public/campaign-references.js';

const oldSeed = {
  id:'ref-make-sense',projectId:'p-aether',source:'UDL',author:'UDL Studios',createdAt:'2026-11-30',
  title:'MAKE SENSE · 金属剃须刀包装',url:'https://u-d-l.com/en/work/make-sense-all-metal-razor-packaging/',
  image:'assets/references/make-sense.webp',tags:['包装结构','工业质感'],category:'材质与工艺',
  note:'从金属材质与开启结构建立统一产品体验。',board:'AETHER 灵感板',favorite:true
};

test('only untouched legacy cards migrate; deletions, uploads and private annotations survive', () => {
  for(const changes of [{}, {image:'assets/references/make-sense.jpg'}, {note:'留给客户的独立笔记'}, {favorite:false},
    {category:'自定义分类'}, {board:'品牌系统'}, {image:'data:image/png;base64,YQ=='},{projectId:'new'},{id:'imported-reference'}]){
    const state=createSeed(),old={...oldSeed,...changes},versions=structuredClone(state.versions);
    state.references=[old];
    migrateSeedCampaigns(state);
    const replaced=Object.keys(changes).length===0||changes.image?.endsWith('.jpg');
    if(replaced) assert.ok(campaignFor(state.references[0]));
    else assert.equal(state.references[0],old);
    assert.equal(state.references.length,1);
    assert.deepEqual(state.versions,versions);
    const snapshot=structuredClone(state.references);
    migrateSeedCampaigns(state);
    assert.deepEqual(state.references,snapshot);
  }
  const empty=createSeed();empty.references=[];migrateSeedCampaigns(empty);assert.equal(empty.references.length,0);
});

test('official catalog previews use pinned image URL, show authorship and recover when offline', () => {
  const state=createSeed(),refs=projectCatalog('other','未分类');
  assert.equal(validateState(state),true);
  assert.equal(new Set(refs.map(c=>c.url)).size,6);
  for(const r of refs){
    const item=campaignFor(r);
    const html=referencePreview({...r,imageUrl:'https://unverified.test/a.png'},escapeHtml)+caseFacts(r,escapeHtml);
    const dom=new JSDOM(html),doc=dom.window.document,img=doc.querySelector('img'),fallback=doc.querySelector('.campaign-offline');
    assert.equal(img.src,item.imageUrl);assert.equal(img.alt,item.alt);assert.equal(img.getAttribute('referrerpolicy'),'no-referrer');
    assert.match(doc.querySelector('dl').textContent,/AI 的使用/);assert.ok(doc.body.textContent.includes(item.aiUse));
    assert.ok(referenceSearchText(r).includes(item.brand.toLowerCase()));assert.ok(fallback.hidden);
    installPreviewFallback(doc);img.dispatchEvent(new dom.window.Event('error'));assert.ok(img.hidden);assert.equal(fallback.hidden,false);
    dom.window.close();
  }
});
