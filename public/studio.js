import {seedCampaigns} from './campaign-references.js';
import {validVideoDraft} from './video-core.js';
import {validRetrieval} from './revision-core.js';
import {sampleKnowledge,validateRevisionData} from './revision-core.js';
import {renderPackaging} from './packaging-preview.js';
import {validateScene as validateModelScene} from './model-core.js';
import {validateCreativeRecord} from './creative.js';
export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const uid = prefix => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`;
export const safeUrl = value => {try {const u = new URL(value); return ['https:','http:'].includes(u.protocol) ? u.href : '';} catch {return '';}};
export const detectSource = value => {try {const h=new URL(value).hostname.toLowerCase();return /(^|\.)pinterest\.[a-z.]+$|(^|\.)pin\.it$/.test(h)?'Pinterest':/(^|\.)behance\.net$/.test(h)?'Behance':/(^|\.)u-d-l\.com$/.test(h)?'UDL':'网页';}catch{return '上传';}};
export const STAGES = [
 {name:'定义需求',en:'DISCOVER',output:'项目 Brief',checks:['明确目标受众与使用场景','确认交付范围、时间和限制'],deliverable:'说明设计要解决的问题、目标用户与交付清单。'},
 {name:'研究洞察',en:'RESEARCH',output:'研究与情绪板',checks:['收集并分类有效参考','写清参考的借鉴点与差异'],deliverable:'整理参考来源，提炼视觉关键词与设计机会。'},
 {name:'概念探索',en:'CONCEPT',output:'概念与方向',checks:['形成至少一个可展示的方向','说明概念与品牌策略的关系'],deliverable:'形成概念说明、色彩、字体与关键视觉。'},
 {name:'设计深化',en:'DESIGN',output:'设计方案',checks:['建立一致的视觉系统','完成核心应用与设计版本'],deliverable:'完善品牌系统与包装、数字或空间应用。'},
 {name:'评审迭代',en:'REVIEW',output:'反馈与修改记录',checks:['记录评审意见及其来源','完成本阶段全部修改任务'],deliverable:'逐条关联意见、任务与版本，记录取舍。'},
 {name:'成果交付',en:'DELIVER',output:'交付档案',checks:['核对规格、工艺和文件命名','完成最终复核与交付清单'],deliverable:'导出项目档案，附源文件清单和待确认事项。'}
];
export const defaultConfig = {brand:'AETHER',line:'DAILY RITUAL / 01',color:'#c6c5b5',accent:'#262b26',layout:'essential',shape:'set',density:42,background:'#d9d6ce'};
const legacyRows = [
 ['make-sense','MAKE SENSE · 金属剃须刀包装','make-sense.webp','make-sense-all-metal-razor-packaging',['包装结构','工业质感'],'从金属材质与开启结构建立统一产品体验。','材质与工艺'],
 ['guyu','谷雨 · 东方科技护肤','guyu.webp','guyu-zen-technology',['品牌系统','自然色彩'],'观察产品系列的色彩区分与瓶器比例。','包装与结构'],
 ['benshi','ft. 本事 · 品牌叙事','benshi.webp','featbenshi',['字体排版','品牌系统'],'从信息秩序与字体系统理解品牌叙事。','字体与版式'],
 ['grid','Grid Coffee · 线上零售包装','grid-coffee.webp','grid-coffee-online-retail-packaging',['字体排版','包装结构'],'关注零售场景中的信息层级与系列化。','字体与版式'],
 ['alva','瑷尔博士 · 包装语言','dr-alva.webp','dr-alva-parkaging',['自然色彩','包装结构'],'拆解材质、品牌识别与产品信息的关系。','包装与结构'],
 ['naisnow','奈雪 · 品牌焕新','naisnow.webp','naisnow',['品牌系统','自然色彩'],'研究品牌更新如何保持识别并扩展应用。','品牌与识别']
];

// Only untouched old defaults may be replaced. Changed notes, bookmarks, uploads and project data survive.
export function migrateSeedCampaigns(state) {
  const updated = seedCampaigns();
  const knownIds = new Set(state.references.map(ref => ref.id));
  state.references = state.references.map(reference => {
    if (reference.projectId !== 'p-aether' || reference.source !== 'UDL' ||
        reference.author !== 'UDL Studios' || reference.createdAt !== '2026-11-30') return reference;
    const index = legacyRows.findIndex(([key]) => reference.id === 'ref-' + key);
    if (index < 0 || !updated[index] || knownIds.has(updated[index].id)) return reference;
    const [, title, filename, url, tags, note, category] = legacyRows[index];
    const oldBoard = [2, 5].includes(index) ? '品牌系统' : 'AETHER 灵感板';
    const base = 'assets/references/' + filename.slice(0, -4);
    const untouchedImage = ['webp', 'png', 'jpg'].some(ext => reference.image === base + ext);
    const untouched = reference.title === title && reference.url === 'https://u-d-l.com/en/work/' + url + '/' &&
      JSON.stringify(reference.tags) === JSON.stringify(tags) && reference.note === note &&
      reference.category === category && reference.board === oldBoard && reference.favorite === (index < 3) && untouchedImage;
    return untouched ? updated[index] : reference;
  });
}
export function createSeed(){return {
 knowledge:sampleKnowledge('p-aether'),revisionRuns:[],
 schemaVersion:2,activeProject:'p-aether',projects:[{id:'p-aether',name:'AETHER · 日常气息',type:'品牌识别 / 跨媒介物料',brief:'为日常护理品牌 AETHER 建立克制、温暖且有辨识度的视觉系统。面向注重日常仪式感的年轻人，建立海报、社交媒体、名片与包装之间一致的视觉表达。',audience:'25–35 岁，关注生活品质与日常仪式感的人群',keywords:'克制、自然、秩序、触感',stage:2,checks:[true,true,true,true,false,false,false,false,false,false,false,false],createdAt:'2026-11-30'}],
 references:seedCampaigns(),
 boards:['AETHER 灵感板','品牌系统','未分类'],
 tasks:[{id:'t1',projectId:'p-aether',title:'明确主视觉与产品信息的层级',status:'todo',priority:'high',stage:2,source:'创意评审 · 示例',quote:'希望品牌更突出，产品信息可以再收一点。',versionId:'version-1',category:'信息层级'}, {id:'t2',projectId:'p-aether',title:'对比两种瓶盒的色彩关系',status:'doing',priority:'normal',stage:2,source:'设计笔记 · 示例',quote:'尝试纸盒与瓶器的同色系和反差配色。',versionId:'version-1',category:'色彩系统'}, {id:'t3',projectId:'p-aether',title:'确认包装系列的版式网格',status:'done',priority:'normal',stage:1,source:'研究整理 · 示例',quote:'建立统一边距与信息区域。',versionId:'version-1',category:'字体版式'}],
 feedback:[{id:'feedback-1',projectId:'p-aether',text:'希望品牌更突出，产品信息可以再收一点。',source:'创意评审 · 示例',versionId:'version-1',createdAt:'2026-11-30'}],
 versions:[{id:'version-1',projectId:'p-aether',name:'01 / Essential',note:'自然灰绿 / 克制排版 / 瓶盒组合 · 示例概念',config:{...defaultConfig},image:'',createdAt:'2026-11-30'}],config:{...defaultConfig},activity:[{text:'创建 AETHER 品牌概念项目',date:'示例记录'},{text:'收录品牌与创作团队发布的 AI 视觉案例',date:'示例记录'}],updatedAt:null
};}
export function classifyReference(ref){
 const s=(ref.title+' '+ref.note+' '+ref.tags.join(' ')).toLowerCase();
 if(/字体|排版|typograph|type|grid|editorial/.test(s))return '字体与版式';
 if(/金属|纸张|工艺|材质|metal|material|paper|texture/.test(s))return '材质与工艺';
 if(/包装|瓶|盒|packag|bottle|box/.test(s))return '包装与结构';
 if(/界面|交互|ui|ux|digital/.test(s))return '数字与交互';
 if(/品牌|标志|brand|identity|logo/.test(s))return '品牌与识别';
 return '未分类';
}
export function analyzeFeedback(text){
 const lines=text.split(/[\n。；;！!?？]+/).map(t=>t.trim()).filter(Boolean);
 const rules=[
  [/品牌|logo|标志|辨识/,'品牌识别','对照 Brief 调整品牌识别的视觉权重','确认品牌名称、标志和核心识别在主要场景下清晰可辨。'],
  [/字|排版|信息|层级|阅读|太花|杂|简洁/,'信息层级','梳理信息层级与版式留白','确认品牌、产品名、说明信息的阅读顺序，并对比修改前后。'],
  [/色|饱和|冷|暖|调/,'色彩系统','比较主色、辅助色与材质的关系','在同一展示环境中对比配色，记录最终选择与理由。'],
  [/结构|材质|工艺|纸|瓶|盒|包装/,'包装与工艺','核对包装结构、材料与应用效果','结合使用场景核对比例、开启方式与生产限制。'],
  [/风格|高级|设计感|感觉|融合/,'概念表达','明确审美反馈对应的具体设计目标','将模糊形容词转成可比较的样例与修改项。']
 ];
 return lines.slice(0,12).map(line=>{const matches=rules.filter(([re])=>re.test(line)); const r=matches[0]; return {id:uid('draft'),quote:line,category:r?.[1]||'待澄清',title:r?.[2]||'澄清反馈并确认修改范围',acceptance:r?.[3]||'补充具体位置、预期效果与参考，确认后执行。',priority:/必须|优先|首先|一定|严重/.test(line)?'high':'normal',needsClarification:!r||/高级|设计感|感觉|不好看|再好/.test(line)};});
}
export function packagingSvg(config=defaultConfig,variant=0){return renderPackaging({...defaultConfig,...config},variant,escapeHtml);}
export function validateState(s){
 const strings=(o,keys)=>o&&keys.every(k=>typeof o[k]==='string');
 const config=c=>strings(c,['brand','line','color','accent','layout','shape','background'])&&c.brand.length<=40&&c.line.length<=100&&['color','accent','background'].every(k=>/^#[a-f0-9]{6}$/i.test(c[k]))&&['essential','bold','technical'].includes(c.layout)&&['set','bottle','box'].includes(c.shape)&&Number.isFinite(c.density)&&c.density>=0&&c.density<=100;
 const image=v=>!v||/^assets\/references\/[a-z-]+\.(png|jpg|webp)$/.test(v)||/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(v);
 if(!s||s.schemaVersion!==2||!['projects','references','boards','tasks','feedback','versions','activity'].every(k=>Array.isArray(s[k])))return false;
 if(!s.projects.length||s.projects.length>40||s.references.length>500||s.tasks.length>1000||s.versions.length>150||s.feedback.length>500||s.boards.length>100||!config(s.config))return false;
 const unique=a=>new Set(a.map(x=>x.id)).size===a.length;
 if(!['projects','references','tasks','feedback','versions'].every(k=>unique(s[k])))return false;
 const ps=new Set(s.projects.map(p=>p.id)),vs=new Set(s.versions.map(v=>v.id));
 const related=(id,pid)=>!id||s.versions.some(v=>v.id===id&&v.projectId===pid);
 if(s.boards.length!==new Set(s.boards).size)return false;
 if(s.projects.some(p=>p.draft&&!config(p.draft)))return false;
 const creative=c=>validateCreativeRecord(c)&&['brand','headline','subline','culturalMotif','culturalSource','culturalRules','prompt'].every(k=>c[k]===undefined||(typeof c[k]==='string'&&c[k].length<=12000))&&(!c.aspect||['1024x1024','1536x1024','1024x1536'].includes(c.aspect))&&(!c.quality||['low','medium','high'].includes(c.quality));
 if(s.projects.some(p=>p.creative&&!creative(p.creative)))return false;
 if(s.projects.some(p=>p.videoDraft&&(!validVideoDraft(p.videoDraft)||p.videoDraft.referenceId&&!s.versions.some(v=>v.id===p.videoDraft.referenceId&&v.projectId===p.id))))return false;
 if(s.versions.some(v=>v.generation?.designEvidence&&!(typeof v.generation.designEvidence.query==='string'&&v.generation.designEvidence.query.length<=6000&&validRetrieval(v.generation.designEvidence.retrieval))))return false;
 if(s.projects.some(p=>p.modelLab&&!validateModelScene(p.modelLab))||s.versions.some(v=>v.modelScene&&!validateModelScene(v.modelScene,false)))return false;
 return validateRevisionData(s)&&ps.has(s.activeProject)&&s.projects.every(p=>strings(p,['id','name','type','brief','audience','keywords'])&&Number.isInteger(p.stage)&&p.stage>=0&&p.stage<6&&Array.isArray(p.checks)&&p.checks.length===12&&p.checks.every(c=>typeof c==='boolean'))&&s.boards.every(b=>typeof b==='string'&&b.length<100)&&s.references.every(r=>strings(r,['id','title','url','image','source','author','note','category','board','projectId'])&&ps.has(r.projectId)&&s.boards.includes(r.board)&&(!r.url||safeUrl(r.url))&&image(r.image)&&Array.isArray(r.tags)&&r.tags.every(t=>typeof t==='string')&&typeof r.favorite==='boolean')&&s.tasks.every(t=>strings(t,['id','title','status','priority','source','quote','versionId','projectId','category'])&&ps.has(t.projectId)&&['todo','doing','done'].includes(t.status)&&['normal','high'].includes(t.priority)&&Number.isInteger(t.stage)&&t.stage>=0&&t.stage<6&&related(t.versionId,t.projectId))&&s.feedback.every(f=>strings(f,['id','text','source','projectId','versionId'])&&ps.has(f.projectId)&&related(f.versionId,f.projectId))&&s.versions.every(v=>strings(v,['id','projectId','name','note','image'])&&ps.has(v.projectId)&&image(v.image)&&config(v.config))&&s.activity.every(a=>strings(a,['text','date']));
}
