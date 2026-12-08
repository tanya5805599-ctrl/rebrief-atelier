import test from 'node:test';
import assert from 'node:assert/strict';
import { DESIGN_STYLES, DESIGN_OBJECTS, styleFor, objectFor, buildImagePrompt, conceptSvg, validateCreativeRecord } from '../public/creative.js';

test('style and object are independent, bounded choices', () => {
  assert.equal(DESIGN_STYLES.length, 6);
  assert.equal(new Set(DESIGN_STYLES.map(style => style.id)).size, 6);
  assert.equal(DESIGN_OBJECTS.packaging.length, 5);
  assert.equal(DESIGN_OBJECTS.culture.length, 6);
  assert.equal(styleFor('eastern').name, '东方当代');
  assert.equal(styleFor('unknown').id, 'swiss');
  assert.equal(objectFor('culture', 'mug').id, 'mug');
  assert.equal(objectFor('packaging', 'mug').id, 'box');
});

test('cultural prompt carries the actual brief, provenance and translation rule', () => {
  const prompt = buildImagePrompt({ project: { name: '城市记忆', brief: '让日常用品表现城市空间秩序', audience: '艺术展观众', keywords: '几何、节奏' }, domain: 'culture', objectType: 'tote', style: 'eastern', brand: 'INTERVAL', culturalMotif: '砖墙的排列节奏', culturalSource: '本人拍摄的街区照片', culturalRules: '提取长宽比例，以错位模块构成图形', prompt: '避免文字密集', aspect: '3:2' });
  for (const expected of ['城市记忆', '让日常用品表现城市空间秩序', '艺术展观众', '帆布袋', '东方当代', '砖墙的排列节奏', '本人拍摄的街区照片', '错位模块', '避免文字密集', '3:2', 'do not reproduce']) assert.ok(prompt.includes(expected));
  assert.ok(!buildImagePrompt({ domain: 'packaging', style: 'swiss', objectType: 'box' }).includes('Cultural source:'));
});

test('missing cultural provenance remains explicitly missing rather than fabricated', () => {
  const prompt = buildImagePrompt({ domain: 'culture', objectType: 'pin', style: 'retro' });
  assert.ok(prompt.includes('尚未提供可核查来源'));
  assert.ok(prompt.includes('不得声称图形来自特定文物或传统'));
});

test('editable SVG escapes arbitrary text and rejects color injection', () => {
  const svg = conceptSvg({ brand: '<script>&"', objectType: 'tote', style: 'geometric', palette: ['url(javascript:alert(1))', '#123456', '#abcd12'], background: '" onload="bad' });
  assert.ok(!svg.includes('<script>'));
  assert.ok(svg.includes('&lt;script&gt;&amp;&quot;'));
  assert.ok(!svg.includes('javascript:'));
  assert.ok(!svg.includes('onload='));
  assert.ok(svg.includes('CONCEPT STUDY'));
  assert.ok(svg.includes('NOT AN AI IMAGE'));
});

test('all 36 culture/style studies are distinct with fixed export dimensions', () => {
  const images = [];
  for (const style of DESIGN_STYLES) for (const object of DESIGN_OBJECTS.culture) {
    const svg = conceptSvg({ style: style.id, objectType: object.id, brand: 'FORM & FIELD' });
    assert.ok(svg.includes('width="1200" height="800"'));
    assert.ok(svg.includes(`original-graphic-${style.id}`));
    images.push(svg);
  }
  assert.equal(new Set(images).size, 36);

});

test('creative metadata validation does not confuse template with generation', () => {
  assert.equal(validateCreativeRecord({ domain: 'culture', objectType: 'tote', style: 'eastern', kind: 'template', prompt: '文化转译' }), true);
  assert.equal(validateCreativeRecord({ domain: 'culture', objectType: 'bottle', style: 'eastern' }), false);
  assert.equal(validateCreativeRecord({ domain: 'packaging', objectType: 'bottle', style: 'eastern', kind: 'fake-ai' }), false);
  assert.equal(validateCreativeRecord({ domain: 'culture', objectType: 'tote', style: 'studio-copy' }), false);
});
