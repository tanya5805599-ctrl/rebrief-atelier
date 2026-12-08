// Serializable, browser-local model state. No credentials are stored here.
export const MATERIALS = {
 ceramic:{name:'哑光陶瓷',color:'#b9cec4',roughness:.65,metalness:0,friction:.55,restitution:.15},
 oak:{name:'浅色橡木',color:'#b69b76',roughness:.78,metalness:0,friction:.6,restitution:.25},
 metal:{name:'拉丝金属',color:'#aebec8',roughness:.3,metalness:.88,friction:.35,restitution:.4},
 rubber:{name:'柔软橡胶',color:'#4c7270',roughness:.9,metalness:0,friction:.9,restitution:.72},
 glass:{name:'磨砂玻璃',color:'#bedee1',roughness:.2,metalness:0,friction:.25,restitution:.12},
 clay:{name:'赤陶',color:'#c48c73',roughness:.9,metalness:0,friction:.65,restitution:.1}
};
export const KINDS={chair:'曲面椅',bottle:'瓶器',vase:'花器',box:'立方体',sphere:'球体',beam:'结构横梁',organic:'有机形体',extrude:'轮廓拉伸',lathe:'轴对称模型',imported:'导入模型'};
export const newId=()=>crypto.randomUUID();
export function newObject(kind='box',index=0){return {id:newId(),name:KINDS[kind]||'模型',kind,material:kind==='chair'?'oak':'ceramic',color:kind==='chair'?MATERIALS.oak.color:MATERIALS.ceramic.color,position:[index*.8,0,0],rotation:[0,0,0],scale:[1,1,1],mass:1,friction:.55,restitution:.2,fixed:false,spring:false,depth:.35,points:[]};}
export function emptyScene(){return {objects:[newObject('chair')],settings:{wireframe:false,grid:true,autoRotate:false,display:'material',gravity:9.81},captures:[],assets:{},task:null};}
const vector=v=>Array.isArray(v)&&v.length===3&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<10000);
export function validateScene(s,full=true){
 if(!s||!Array.isArray(s.objects)||s.objects.length>24||!s.settings)return false;
 if(new Set(s.objects.map(o=>o.id)).size!==s.objects.length)return false;
 if(s.objects.some(o=>!o||typeof o.id!=='string'||o.id.length>80||typeof o.name!=='string'||o.name.length>100||!KINDS[o.kind]||!MATERIALS[o.material]||!/^#[a-f0-9]{6}$/i.test(o.color)||!vector(o.position)||!vector(o.rotation)||!vector(o.scale)||o.scale.some(v=>v<=0||v>10)||!Number.isFinite(o.mass)||o.mass<.1||o.mass>100||!Number.isFinite(o.friction)||o.friction<0||o.friction>1||!Number.isFinite(o.restitution)||o.restitution<0||o.restitution>1||typeof o.fixed!=='boolean'||typeof o.spring!=='boolean'||!Number.isFinite(o.depth)||o.depth<.02||o.depth>4||!Array.isArray(o.points)||o.points.length>512||o.points.some(p=>!Array.isArray(p)||p.length!==2||p.some(v=>!Number.isFinite(v)||Math.abs(v)>10))||o.assetId!==undefined&&(typeof o.assetId!=='string'||o.assetId.length>80)))return false;
 if(!['material','wire','clay'].includes(s.settings.display)||typeof s.settings.grid!=='boolean'||typeof s.settings.autoRotate!=='boolean'||!Number.isFinite(s.settings.gravity)||s.settings.gravity<0||s.settings.gravity>30)return false;
 if(!full)return true;
 if(!Array.isArray(s.captures)||s.captures.length>4||s.captures.some(c=>!c||typeof c.id!=='string'||typeof c.name!=='string'||c.name.length>100||!/^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(c.image)||c.image.length>1800000))return false;
 if(!s.assets||Array.isArray(s.assets)||typeof s.assets!=='object')return false;
 let total=0;for(const [id,a] of Object.entries(s.assets)){if(id.length>80||typeof a!=='string'||!/^data:(?:model\/gltf-binary|application\/octet-stream);base64,[a-z0-9+/=]+$/i.test(a))return false;total+=a.length;}return total<=36000000;
}
export function sceneSnapshot(scene){return structuredClone({objects:scene.objects,settings:scene.settings});}
export function foregroundOutline(data,width,height,threshold=50){
 if(!data||data.length!==width*height*4||width<4||height<4)throw Error('图片数据不可用。');
 const border=[];for(let x=0;x<width;x+=Math.max(1,Math.floor(width/24))){border.push(x,(height-1)*width+x);}for(let y=0;y<height;y+=Math.max(1,Math.floor(height/24))){border.push(y*width,y*width+width-1);}
 const bg=[0,1,2].map(k=>border.map(i=>data[i*4+k]).sort((a,b)=>a-b)[Math.floor(border.length/2)]);
 const mask=new Uint8Array(width*height),seen=new Uint8Array(mask.length),queue=new Int32Array(mask.length);let best=[];
 for(let i=0;i<mask.length;i++){const j=i*4;mask[i]=data[j+3]>40&&Math.hypot(data[j]-bg[0],data[j+1]-bg[1],data[j+2]-bg[2])>threshold?1:0;}
 for(let i=0;i<mask.length;i++){if(!mask[i]||seen[i])continue;let h=0,t=1;queue[0]=i;seen[i]=1;const component=[];while(h<t){const p=queue[h++],x=p%width;component.push(p);const ns=[p-width,p+width,...(x>0?[p-1]:[]),...(x<width-1?[p+1]:[])];for(const n of ns)if(n>=0&&n<mask.length&&mask[n]&&!seen[n]){seen[n]=1;queue[t++]=n;}}if(component.length>best.length)best=component;}
 if(best.length<width*height*.015||best.length>width*height*.92)throw Error('没有分离出清晰物体。请使用纯色背景、让物体居中，并调整背景分离阈值。');
 mask.fill(0);best.forEach(i=>mask[i]=1);let minX=width,minY=height,maxX=0,maxY=0;const edges=new Map();
 const add=(x,y,nx,ny)=>{const key=y*(width+1)+x;if(!edges.has(key))edges.set(key,[]);edges.get(key).push(ny*(width+1)+nx);};
 for(const p of best){const x=p%width,y=Math.floor(p/width);minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);if(y===0||!mask[p-width])add(x,y,x+1,y);if(x===width-1||!mask[p+1])add(x+1,y,x+1,y+1);if(y===height-1||!mask[p+width])add(x+1,y+1,x,y+1);if(x===0||!mask[p-1])add(x,y+1,x,y);}
 let longest=[];while(edges.size){const first=edges.keys().next().value;let cur=first;const loop=[];for(let k=0;k<width*height*4;k++){loop.push([cur%(width+1),Math.floor(cur/(width+1))]);const targets=edges.get(cur);if(!targets?.length)break;const next=targets.pop();if(!targets.length)edges.delete(cur);cur=next;if(cur===first)break;}if(loop.length>longest.length)longest=loop;}
 const simplify=(points,tolerance)=>{if(points.length<=2)return points;const a=points[0],b=points.at(-1),dx=b[0]-a[0],dy=b[1]-a[1];let max=0,at=0;for(let i=1;i<points.length-1;i++){const p=points[i],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1))),d=Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);if(d>max){max=d;at=i;}}return max>tolerance?[...simplify(points.slice(0,at+1),tolerance).slice(0,-1),...simplify(points.slice(at),tolerance)]:[a,b];};
 const sampled=longest.filter((_,i)=>i%Math.max(1,Math.floor(longest.length/450))===0);const shape=simplify([...sampled,sampled[0]],1).slice(0,-1);const scale=1.8/(maxY-minY+1),centerX=(minX+maxX+1)/2;
 const outline=shape.map(([x,y])=>[(x-centerX)*scale,(maxY+1-y)*scale]);const profile=[];for(let y=maxY;y>=minY;y-=Math.max(1,Math.floor((maxY-minY)/50))){let left=width,right=-1;for(let x=minX;x<=maxX;x++)if(mask[y*width+x]){left=Math.min(left,x);right=Math.max(right,x);}if(right>=left)profile.push([Math.max(.015,(right-left+1)*scale/2),(maxY-y)*scale]);}profile.unshift([0,0]);profile.push([0,1.8]);
 return {outline,profile,bounds:{minX,minY,maxX,maxY},coverage:best.length/(width*height),background:bg};
}
export function localCommand(text){const t=String(text).trim();if(!t)throw Error('先输入一个建模指令。');const shape=/椅|chair/i.test(t)?'chair':/花瓶|花器|vase/i.test(t)?'vase':/瓶|bottle/i.test(t)?'bottle':/球|sphere/i.test(t)?'sphere':/梁|beam/i.test(t)?'beam':/方|cube|box/i.test(t)?'box':null;const material=/木|wood|oak/i.test(t)?'oak':/金属|metal/i.test(t)?'metal':/陶|ceramic/i.test(t)?'ceramic':/橡胶|rubber/i.test(t)?'rubber':/玻璃|glass/i.test(t)?'glass':null;if(material&&/改成|换成|设为|替换|change|replace/i.test(t))return {action:'material',material};if(shape)return {action:'add',kind:shape,material};if(material)return {action:'material',material};if(/缩小/.test(t))return {action:'scale',factor:.8};if(/放大/.test(t))return {action:'scale',factor:1.2};if(/旋转/.test(t))return {action:'rotate',degrees:parseFloat(t.match(/-?\d+/)?.[0]||'45')};throw Error('可试试：添加一把木椅、改成金属、放大、旋转45度。');}
