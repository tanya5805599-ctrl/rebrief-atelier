import {styleFor,objectFor} from './creative.js';

export function describeVersion(version) {
  const v=version||{},generation=v.generation;
  const type=v.modelScene?'三维场景':generation?.kind==='generated'?'AI 生成':!v.image||generation?.kind==='template'?'参数化概念':'上传设计稿';
  const summary=String(v.note||'尚未记录本版设计说明。').split('\n').find(line=>line.trim())||'尚未记录本版设计说明。';
  const style=v.modelScene?'空间与形体':type==='上传设计稿'?'保留原稿':generation?.style?styleFor(generation.style).name:{essential:'克制留白',technical:'系统秩序',bold:'鲜明表达'}[v.config?.layout]||'视觉探索';
  const object=v.modelScene?`${v.modelScene.objects.length} 个场景物体`:type==='上传设计稿'?'图像文件':generation?.objectType?objectFor(generation.domain||'packaging',generation.objectType).name:{set:'瓶盒组合',bottle:'瓶器',box:'纸盒'}[v.config?.shape]||'设计稿';
  return {type,summary,style,object,editable:!v.image||!!v.modelScene||generation?.kind==='template',hasDetails:String(v.note||'').length>180||String(v.note||'').includes('\n'),shortSummary:summary.slice(0,180)};
}
