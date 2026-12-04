import {icon} from './icons.js';
export const $ = (s,root=document)=>root.querySelector(s);
export const esc = s=>String(s??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'})[c]);
export const num = v=>Number(Number(v).toFixed(2));
export const uid=()=>globalThis.crypto?.randomUUID?.() ?? `board-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
export const layerDefs=[
  {id:'top',name:'Top copper',color:'#d4be74'}, {id:'inner1',name:'Inner 1',color:'#9a88cc'},
  {id:'inner2',name:'Inner 2',color:'#75a2cb'}, {id:'bottom',name:'Bottom copper',color:'#62afa2'}
];
export function blank(name='Untitled board',count=2,width=80,height=50){
  return {version:1,id:uid(),name,width,height,layers:layerDefs.filter(l=>count===4 || ['top','bottom'].includes(l.id)).map(l=>({...l,visible:true})),objects:[],templates:[],silk:[],holes:[]};
}
export const button=(action,label,symbol,cls='btn')=>`<button type="button" class="${cls}" data-action="${action}">${symbol?icon(symbol):''}${esc(label)}</button>`;
export const choice=(action,symbol,label,desc,data='')=>`<button type="button" class="choice" data-action="${action}" ${data}>${icon(symbol,20)}<span><strong>${esc(label)}</strong><small>${esc(desc)}</small></span></button>`;
export const field=(name,label,value,type='text',attrs='')=>`<label class="field"><span>${esc(label)}</span><input name="${name}" type="${type}" value="${esc(value)}" ${attrs}></label>`;
export const numeric=(name,label,value,min='any',step='any')=>field(name,label,Number(Number(value).toFixed(6)),'number',`step="${step}" ${min==='any'?'':'min="'+min+'"'} required`);
export const opts=(pairs,current)=>pairs.map(([value,label])=>`<option value="${esc(value)}" ${value===current?'selected':''}>${esc(label)}</option>`).join('');
export const selectField=(name,label,pairs,value)=>`<label class="field"><span>${esc(label)}</span><select name="${name}">${opts(pairs,value)}</select></label>`;
export function modal(title,body,footer=''){
  const d=$('#modal');
  d.innerHTML=`<div class="modal-head"><h2 id="modal-title">${esc(title)}</h2><button class="icon-button" data-action="close" aria-label="Close dialog">${icon('close')}</button></div><div class="modal-body">${body}<div class="notice error" id="modal-error" role="alert" hidden></div></div>${footer?'<div class="modal-footer">'+footer+'</div>':''}`;
  if(!d.open)d.showModal();
}
export function showError(err){
  const message=err instanceof Error?err.message:String(err);
  if($('#modal').open){const el=$('#modal-error');el.hidden=false;el.textContent=message}else toast(message);
}
let toastTimer;
export function toast(message){clearTimeout(toastTimer);const el=$('#toast');el.textContent=message;el.hidden=false;toastTimer=setTimeout(()=>el.hidden=true,4200)}
export function download(name,text,type){
  const url=URL.createObjectURL(new Blob([text],{type}));
  const link=document.createElement('a');link.href=url;link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
}
export function downloadName(name){return name.trim().replace(/[^a-zA-Z0-9_.-]+/g,'-').replace(/^-+|-+$/g,'').toLowerCase()||'board'}
let database;
function db(){
  if(!database)database=new Promise((resolve,reject)=>{
    const req=indexedDB.open('tracematrix-workbench',1);
    req.onupgradeneeded=()=>{req.result.createObjectStore('boards',{keyPath:'id'});req.result.createObjectStore('settings')};
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
  return database;
}
async function read(store,operation){
  const database=await db();
  return new Promise((resolve,reject)=>{const req=operation(database.transaction(store).objectStore(store));req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
}
export const loadProject=id=>read('boards',s=>s.get(id));
export const savedProjects=()=>read('boards',s=>s.getAll());
export async function lastProject(){
  const id=await read('settings',s=>s.get('active'));return id?loadProject(id):null;
}
export async function clearSavedProjects(){
  const database=await db();
  return new Promise((resolve,reject)=>{
    const tx=database.transaction(['boards','settings'],'readwrite');
    tx.objectStore('boards').clear();
    tx.objectStore('settings').clear();
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
  });
}
export async function saveProject(p){
  const database=await db();
  return new Promise((resolve,reject)=>{
    const tx=database.transaction(['boards','settings'],'readwrite');
    tx.objectStore('boards').put(p);tx.objectStore('settings').put(p.id,'active');
    tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
  });
}
