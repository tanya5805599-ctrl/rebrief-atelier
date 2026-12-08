import {escapeHtml} from './studio.js';

const services = [
  {id:'chat', label:'对话模型', icon:'spark', empty:'连接 CloseAI · 对话与 Agent'},
  {id:'image', label:'图像生成', icon:'image', empty:'按需启用生图'},
  {id:'model', label:'三维生成', icon:'box', empty:'Meshy · 可选独立服务'},
];
const labels = {unconfigured:'未配置', configured:'待验证', checking:'验证中', connected:'已连通', error:'需检查'};
const same = (a,b) => !!a && !!b && ['baseUrl','model','apiKey'].every(k => a[k] === b[k]);

// Credentials remain in this closure. Only non-secret display metadata leaves it.
export function createApiConnections(onChange = () => {}) {
  const entries = Object.fromEntries(services.map(({id}) => [id,{connection:null, phase:'unconfigured', ticket:0, completed:null}]));
  function configure(id, value) {
    const entry=entries[id], next=value?.apiKey ? {...value} : null;
    if (next && same(entry.connection,next)) return;
    entry.ticket++;
    entry.connection=next;
    entry.phase=!next ? 'unconfigured' : same(next,entry.completed?.connection) ? entry.completed.phase : 'configured';
    if (!next || !same(next,entry.completed?.connection)) entry.completed=null;
    onChange();
  }
  function request(id, value) {
    const entry=entries[id], connection={...value}, ticket=++entry.ticket, previous=entry.phase;
    if (same(entry.connection,connection)) {entry.phase='checking'; onChange();}
    return (outcome='success') => {
      if (ticket!==entry.ticket) return;
      if (outcome==='aborted') {
        if (same(entry.connection,connection)) entry.phase=previous==='checking'?'configured':previous;
      } else {
        const phase=outcome==='success'?'connected':'error';
        entry.completed={connection,phase};
        if (same(entry.connection,connection)) entry.phase=phase;
      }
      onChange();
    };
  }
  function snapshot() {
    return services.map(service => {
      const {connection,phase}=entries[service.id];
      let provider='';
      if (connection) {
        try {const host=new URL(connection.baseUrl).hostname;provider=host==='api.openai-proxy.org'?'CloseAI':host==='api.openai.com'?'OpenAI':host==='api.meshy.ai'?'Meshy':host;} catch {}
      }
      return {...service, phase, status:labels[phase], configured:!!connection, provider, model:connection?.model||''};
    });
  }
  return {configure,request,snapshot};
}

export function apiConnectionsMarkup(statuses,icon) {
  const configured=statuses.filter(s=>s.configured).length;
  return `<div class="api-connections-heading"><strong>API 连接</strong><span>已配置 ${configured}/3</span></div><div class="api-connections-list">${statuses.map(s=>{
    const detail=s.phase==='checking'?'正在验证当前配置':s.phase==='error'?'最近调用未完成，请检查配置':s.configured?[s.provider,s.model].filter(Boolean).join(' · '):s.empty;
    const accessible=`${s.label}：${s.status}。${detail}。点击配置`;
    return `<button class="api-service" data-action="api-config" data-service="${s.id}" data-phase="${s.phase}" aria-label="${escapeHtml(accessible)}" title="${escapeHtml(accessible)}"><span class="api-service-icon">${icon(s.icon)}<i></i></span><span class="api-service-copy"><span><strong>${s.label}</strong><em>${s.status}</em></span>${s.configured||s.id==='model'?`<small>${escapeHtml(detail)}</small>`:''}</span></button>`;
  }).join('')}</div><p class="api-connections-note">${configured?'本次会话有效 · 刷新需重填':'本地工具无需 API'}</p>`;
}
