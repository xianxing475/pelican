import { connection } from './model.js';

export function endpoint(input) {
    let url;
    try {url=new URL(input.trim());} catch {throw new Error('请输入完整的 API 地址，例如 https://api.example.com/v1');}
    if (!['http:','https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
        throw new Error('API 地址只接受 HTTP 或 HTTPS，不可包含账号、密钥或查询参数');
    }
    if (url.protocol==='http:' && !['localhost','127.0.0.1','[::1]'].includes(url.hostname)) throw new Error('远程 API 请使用 HTTPS，HTTP 仅可用于本机');
    return url.href.replace(/\/+$/,'').replace(/\/chat\/completions$/,'');
}
const bytes=s=>new TextEncoder().encode(s);
async function derive(pass,salt) {
    if (!pass) throw new Error('请填写加密口令');
    const base=await crypto.subtle.importKey('raw',bytes(pass),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt},base,
        {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function seal(value,pass,binding) {
    const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
    const key=await derive(pass,salt);
    const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:bytes(binding)},key,bytes(value));
    return {v:1,salt,iv,data};
}
export async function unseal(record,pass,binding) {
    try {
        const key=await derive(pass,record.salt);
        const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:record.iv,additionalData:bytes(binding)},key,record.data);
        return new TextDecoder().decode(data);
    } catch { throw new Error('解锁失败，请检查口令及 API 地址'); }
}
function dbAction(method,id,value) {
    return new Promise((resolve,reject)=>{
        const req=indexedDB.open('pelican-keys',1);
        req.onupgradeneeded=()=>req.result.createObjectStore('vault');
        req.onerror=()=>reject(new Error('浏览器未允许本地密钥库'));
        req.onsuccess=()=>{
            const db=req.result;
            const tx=db.transaction('vault',method==='get'?'readonly':'readwrite');
            const kv=tx.objectStore('vault');
            const op=method==='put' ? kv.put(value,id) : kv[method](id);
            tx.oncomplete=()=>{db.close();resolve(op.result);};
            tx.onabort=()=>{db.close();reject(new Error('本机密钥库操作失败'));};
        };
    });
}
export class Vault {
    #session=new Map();
    constructor(account) { this.account=account; }
    get enabled(){
        try {return !!(globalThis.crypto?.subtle && globalThis.indexedDB);} catch {return false;}
    }
    id(p) {return JSON.stringify([this.account,p.id]);}
    bind(p) {return this.id(p)+endpoint(p.url);}
    set(p,val) {
        const key=val.trim();
        if (!key || /\s/.test(key)) throw new Error('密钥为空或格式有误');
        this.#session.set(this.id(p),{binding:this.bind(p),key});
    }
    get(p) {
        const val=this.#session.get(this.id(p));
        return val && val.binding===this.bind(p) ? val.key : '';
    }
    lock(p) {this.#session.delete(this.id(p));}
    async forget(p) {
        this.lock(p);
        if (this.enabled) await dbAction('delete',this.id(p));
    }
    async save(p,pass) {
        if (!this.enabled) throw new Error('当前环境不支持本机加密，只可临时使用');
        if (!this.get(p)) throw new Error('请先输入密钥');
        const record=await seal(this.get(p),pass,this.bind(p));
        await dbAction('put',this.id(p),record);
    }
    async unlock(p,pass) {
        if (!this.enabled) throw new Error('当前环境不支持解锁');
        const record=await dbAction('get',this.id(p));
        if (!record) throw new Error('当前浏览器尚未保存此连接的密钥');
        this.set(p,await unseal(record,pass,this.bind(p)));
    }
}
export function networkError(error) {
    const e=String(error?.message??'');
    if (/401|403|unauthor|authenti|invalid.*key|forbidden/i.test(e)) return new Error('鉴权失败，请检查密钥和模型权限');
    if (/quota|credit|balance|402|余额/i.test(e)) return new Error('额度不足，请检查 API 余额');
    if (/429|limit|too many/i.test(e)) return new Error('请求受限，请稍后再试');
    if (/404|not found/i.test(e)) return new Error('未找到接口或模型，请检查 Base URL 和模型名');
    if (/context|too long/i.test(e)) return new Error('上下文超限，请降低预算');
    return new Error('玩家接口未成功响应，请检查地址、连接和模型参数');
}
export function customPayload(profile,vault) {
    const url=endpoint(profile.url), key=vault.get(profile);
    if (!key) throw new Error('独立 API 尚未解锁，请在连接设置里输入密钥');
    // ST 1.18.0 uses this pair for one request only. Do not activate a global secret.
    return {chat_completion_source:'openai',reverse_proxy:url,proxy_password:key};
}
export async function listModels(ctx,profile,vault,signal) {
    const params=customPayload(profile,vault);
    try {
        const response=await fetch('/api/backends/chat-completions/status',{
            method:'POST',headers:ctx.getRequestHeaders(),body:JSON.stringify(params),signal,cache:'no-store',
        });
        if (!response.ok) throw new Error(String(response.status));
        const body=await response.json();
        const names=(Array.isArray(body)?body:body?.data);
        return Array.isArray(names) ? names.map(m=>m?.id??m).filter(m=>typeof m==='string') : [];
    } catch(error) {throw networkError(error);}
}
export async function request(ctx,cfg,messages,vault,follow,signal) {
    let data, type='openai';
    const profile=connection(cfg);
    if (profile) {
        if (!profile.model.trim()) throw new Error('请先填写独立 API 的模型名');
        data={...customPayload(profile,vault), model:profile.model.trim(), messages, max_tokens:cfg.output,stream:false};
    } else {
        type=ctx.mainApi;
        if (!['openai','textgenerationwebui'].includes(type)) throw new Error('跟随模式支持酒馆的聊天补全和文本补全，请为其他后端指定独立 API');
        try { data=await follow(ctx,cfg,messages); } catch { throw new Error('无法读取当前连接的生成参数，请检查酒馆 API 设置'); }
    }
    if (cfg.temp!=='') data.temperature=cfg.temp;
    if (cfg.topP!=='') data.top_p=cfg.topP;
    data.stream=false;
    delete data.tools; delete data.tool_choice;
    const service=type==='openai' ? ctx.ChatCompletionService : ctx.TextCompletionService;
    if (!service?.sendRequest) throw new Error('酒馆版本缺少自定义生成接口');
    signal.throwIfAborted();
    let result;
    try {result=await service.sendRequest(data,false,signal);}
    catch(error) {signal.throwIfAborted();throw networkError(error);}
    signal.throwIfAborted();
    const content=result?.choices?.[0]?.message?.content;
    const raw=typeof content==='string' ? content : ctx.extractMessageFromData(result,type);
    const usage=result?.usage??result?.usageMetadata??{};
    return {raw:typeof raw==='string'?raw:'', input:usage.prompt_tokens??usage.input_tokens??usage.promptTokenCount,
        output:usage.completion_tokens??usage.output_tokens??usage.candidatesTokenCount};
}
