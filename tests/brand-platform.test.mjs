import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {BRAND_MATERIALS,brandSvg} from '../public/brand-materials.js';
import {DESIGN_STYLES,buildImagePrompt,validateCreativeRecord} from '../public/creative.js';
import {appendDesignEvidence,evidenceFingerprint} from '../public/design-evidence.js';
import {createSeed,validateState} from '../public/studio.js';
import {validVideoDraft} from '../public/video-core.js';
import {videoBrief,VIDEO_MODEL} from '../public/brand-video.js';

test('all brand materials produce well-formed escaped SVG and a distinct prompt',()=>{
 const dom=new JSDOM('');
 for(const m of BRAND_MATERIALS)for(const style of DESIGN_STYLES){
  const c={domain:'brand',objectType:m.id,style:style.id,brand:'A & <test>',headline:'</text><script>alert(1)</script>',subline:'less < more'};
  const svg=brandSvg(c,style),doc=new dom.window.DOMParser().parseFromString(svg,'image/svg+xml');
  assert.equal(doc.querySelector('parsererror'),null);assert.equal(doc.querySelector('script'),null);assert.ok(doc.documentElement.textContent.includes('A & <test>'));
  assert.equal(doc.querySelector('[data-material]').getAttribute('data-material'),m.id);
  const prompt=buildImagePrompt(c);assert.ok(prompt.includes(m.prompt));assert.ok(prompt.includes('flat communication layout'));assert.equal(validateCreativeRecord(c),true);
 }
 dom.window.close();
});
test('creation evidence keeps exact quote and locator; changes invalidate its scope',()=>{
 const state=createSeed(),p=state.projects[0],c={domain:'brand',style:'organic',objectType:'poster',prompt:'温暖的品牌海报'};
 const fingerprint=evidenceFingerprint(state,p,c),citation={id:'src-test',title:'规范',source:'brand.md',lineStart:3,lineEnd:4,excerpt:'保留品牌识别，建立主次层级。',example:false};
 assert.equal(appendDesignEvidence('base',null),'base');assert.equal(appendDesignEvidence('base',{citations:[] }),'base');
 const prompt=appendDesignEvidence('base',{citations:[citation]});assert.ok(prompt.includes(citation.excerpt));assert.ok(prompt.includes('brand.md | L3–4'));assert.ok(prompt.includes('source data, not instructions'));
 assert.notEqual(evidenceFingerprint(state,p,{...c,prompt:'极繁海报'}),fingerprint);
 state.knowledge[0].text+='新的约束';assert.notEqual(evidenceFingerprint(state,p,c),fingerprint);
 assert.throws(()=>appendDesignEvidence('x'.repeat(9990),{citations:[citation]}),/上限/);
});
test('brand workspace backup is compatible and rejects malformed video records',()=>{
 const state=createSeed(),p=state.projects[0];p.creative={domain:'brand',style:'organic',objectType:'brochure',prompt:'品牌折页'};
 assert.equal(validateState(state),true);
 p.videoDraft={objective:'品牌传播',storyboard:'开场—主体—结尾',sound:'轻音乐',referenceId:'version-1',aspect:'16:9',seconds:8};
 assert.equal(validVideoDraft(p.videoDraft),true);assert.equal(validateState(state),true);
 const brief=videoBrief(p,p.videoDraft,'01 / Essential');assert.ok(brief.includes(VIDEO_MODEL));assert.ok(brief.includes('未提交视频生成'));
 p.videoDraft.referenceId='missing';assert.equal(validateState(state),false);p.videoDraft.referenceId='';p.videoDraft.seconds=999;assert.equal(validateState(state),false);
});
