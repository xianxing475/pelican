import { FIELDS, MODES, NEW, presets, DEFAULTS } from './model.js';
import { preferences, safeText, growthModes, goalModes, rhythms, choiceStyles } from './journal.js';

// A play describes how the player acts. Never deserialize a play into a connection,
// a spending limit, a tool call, or any of the history-bound records.
export const playbooks=[
    {id:'watch',name:'躺平追剧',icon:'couch',description:'按原人设自然行动，连着看故事。',mode:'auto'},
    {id:'immerse',name:'沉浸扮演',icon:'masks-theater',description:'同步 Persona，按玩家见闻做决定。',mode:'auto',visible:true,sync:true,life:{enabled:true,knowledge:true}},
    {id:'ambition',name:'野心家',icon:'chess-king',description:'主动争取机会，把长期目标拆成几步。',mode:'auto',actor:1,life:{enabled:true,goals:'plan',pace:'focus',style:'goal'}},
    {id:'love',name:'恋爱养成',icon:'heart',description:'慢慢相处，记录人物关系和每 5 次行动的日记。',mode:'auto',actor:4,life:{enabled:true,pace:'slow',social:true,diary:5}},
    {id:'mystery',name:'悬疑推理',icon:'magnifying-glass',description:'只看公开剧情，区分亲历、转述与猜测。',mode:'critical',actor:2,visible:true,life:{enabled:true,knowledge:true,goals:'plan',style:'safe'}},
    {id:'grow',name:'人生模拟',icon:'seedling',description:'让主角随经历成长，自己调整计划与目标。',mode:'auto',life:{enabled:true,growth:'natural',goals:'free',social:true,diary:5}},
    {id:'fate',name:'命运托管',icon:'dice',description:'偏爱意外的选择，允许性格和志向自由发展。',mode:'auto',actor:5,life:{enabled:true,growth:'free',goals:'free',style:'surprise'}},
    {id:'direct',name:'幕后导演',icon:'clapperboard',description:'大事先问你，尽量给出 3 个行动方案。',mode:'critical',life:{options:3,style:'story'}},
    {id:'book',name:'小说模式',icon:'book-open',description:'开始时打开阅读页，边读边生成，保留书签。',mode:'auto',openBook:true},
];
export const playModes={auto:'自动观看',critical:'大事问我',review:'每次确认',step:'只演一步'};
export const lookKeys=['character','approach','voice'];
const actorFields=Object.keys(FIELDS);
const lifeKeys=['enabled','growth','goals','pace','style','options','voice','social','knowledge','diary','compact'];
const subset=(obj,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(obj??{},k)).map(k=>[k,obj[k]]));
const bounded=v=>typeof v==='string'?v.slice(0,32000):'';
const validMode=(v,def)=>typeof v==='string' && Object.hasOwn(MODES,v)?v:def;
const safeLife=source=>subset(preferences(source),lifeKeys);
const aheadValues=[-1,0,1,3,5];
const validId=s=>typeof s==='string' && /^[a-zA-Z0-9-]{6,80}$/.test(s);
export const idForPlay=()=> 'mine-'+NEW();
export function actorPatch(actor,template) {
    const fields=subset(template,lookKeys);
    return {...actor,...Object.fromEntries(Object.entries(fields).map(([key,v])=>[key,bounded(v)]))};
}
export function quickPersona(cfg,st) {
    if (lookKeys.every(k=>!st.actor[k])) return 'sync';
    const index=cfg.characters.findIndex(x=>lookKeys.every(k=>st.actor[k]===x.value[k]));
    return index<0?'custom':String(index);
}
export function capturePlay(cfg,st) {
    return {
        mode:cfg.mode,actor:subset(st.actor,actorFields),life:safeLife(st.life),sync:st.sync,
        visible:st.view==='visible',openBook:!!st.openBook,ahead:st.reader.ahead,
    };
}
export function normalizePlay(raw,base) {
    const p=raw??{},fallback=base??{actor:{},mode:'auto',sync:true,ahead:-1,visible:false,openBook:false};
    const actor={};
    for (const k of actorFields) actor[k]=bounded(typeof p.actor?.[k]==='string'?p.actor[k]:fallback.actor[k]);
    const plan={actor,mode:validMode(p.mode,fallback.mode),life:safeLife({...fallback.life,...subset(p.life,lifeKeys)}),
        ahead:aheadValues.includes(p.ahead)?p.ahead:fallback.ahead};
    for (const k of ['sync','visible','openBook']) plan[k]=typeof p[k]==='boolean'?p[k]:fallback[k];
    return plan;
}
export function planFor(id,cfg,st,library=[]) {
    const base=capturePlay(cfg,st);
    const saved=library.find(p=>p.id===id);
    if (saved) return normalizePlay(saved.value,base);
    const play=playbooks.find(p=>p.id===id);
    if (!play) throw new Error('未找到玩法，请重新选择');
    // Start from the user's goals and personal constraints. Only theme-specific
    // presets replace the three style fields. Growth history is retained.
    const actor=play.actor===undefined?base.actor:actorPatch(base.actor,presets()[play.actor].value);
    const ahead=play.openBook && base.ahead<0?1:!play.openBook && st.bookAutoAhead?-1:base.ahead;
    const life=preferences({compact:st.life.compact,...play.life});
    return normalizePlay({actor,life,mode:play.mode,openBook:!!play.openBook,ahead,
        visible:play.visible||base.visible,sync:play.sync??base.sync},base);
}
export function commitPlay(cfg,st,raw,id='') {
    const play=normalizePlay(raw,capturePlay(cfg,st));
    cfg.mode=play.mode;
    st.actor=play.actor;
    st.life=preferences({...st.life,...play.life});
    st.sync=play.sync;
    if (play.visible && st.view!=='visible') st.view='visible';
    st.bookAutoAhead=play.openBook && play.ahead===1 && (st.reader.ahead<0 || st.bookAutoAhead);
    st.openBook=play.openBook;
    st.reader.ahead=play.ahead;
    st.playId=id==='smart'||playbooks.some(p=>p.id===id)||validId(id)?id:'';
}
export function savedPlay(library,name,raw) {
    const title=safeText(name,32);
    if (!title) throw new Error('请填写一个简短的玩法名称');
    if ([...playbooks,...library].some(p=>p.name===title)) throw new Error('已经有同名玩法，请换个名字');
    if (library.length>=40) throw new Error('最多保存 40 套自定义玩法，请先清理不用的方案');
    return {id:idForPlay(),name:title,value:normalizePlay(raw)};
}
export function readLibrary(list) {
    if (!Array.isArray(list)) return [];
    const out=[],known=new Set();
    for (const item of list.slice(0,40)) {
        if (!validId(item?.id) || !item.id.startsWith('mine-') || known.has(item.id) || !safeText(item.name,32) || !item.value?.actor) continue;
        known.add(item.id);
        out.push({id:item.id,name:safeText(item.name,32),value:normalizePlay(item.value)});
    }
    return out;
}
export function recommended(cfg,st) {
    // A one-click reset is deliberately narrower than a full settings reset.
    // Keep billing limits, endpoints, issued instructions, goals and notes.
    for (const key of ['interval','min','max','count','retries']) {
        cfg[key]=DEFAULTS[key];
    }
    cfg.mode='auto';
    st.life=preferences({learned:st.life.learned});
    if (st.bookAutoAhead) st.reader.ahead=-1;
    st.bookAutoAhead=false;st.openBook=false;st.playId='watch';st.sync=true;
    if (st.view==='full') st.view='visible';
    st.actor=actorPatch(st.actor,{character:'',voice:'',approach:''});
}
export function cardPlan(cfg,st) {
    return {connection:cfg.connection,mode:cfg.mode,actor:{...st.actor},include:st.include,exclude:st.exclude,
        sync:st.sync,life:safeLife(st.life),openBook:!!st.openBook,bookAutoAhead:st.bookAutoAhead,reader:{ahead:st.reader.ahead},playId:st.playId};
}

export const configMarker='PELICAN_SETUP_V1';
const smartFields=['character','principle','limit','goal','task','voice','approach'];
const enums={growth:growthModes,goals:goalModes,pace:rhythms,style:choiceStyles};
export function setupMessages(input) {
    const idea=input.trim();
    if (!idea || idea.length>1600) throw new Error('请用 1～1600 字描述你想要的玩法');
    const schema={mode:'auto|step|critical|review',actor:subset(FIELDS,smartFields),life:{
        enabled:true,growth:'fixed|natural|ask|free',goals:'follow|plan|free',pace:'slow|normal|fast|focus|dramatic',
        style:'role|goal|story|surprise|safe',social:true,knowledge:true,voice:false,diary:5,options:3,
    }};
    return [
        {role:'system',content:configMarker+'\n你是玩家扮演配置助手。将一句玩法愿望整理成简洁中文设置。只输出一个 JSON 对象，不写推理、代码或说明。仅填愿望中提到的项目，不复制示例默认值。'
            +'mode 为 auto 自动、step 单步、critical 重大决定确认、review 每次确认。life 中 growth 是成长，goals 是目标自主性，social 是关系，knowledge 是知情范围，voice 是文学独白，diary 为日记间隔 0～100，options 为方案总数 1～4。'
            +'不设置费用、接口、轮数、系统规则、秘密、宏或外部操作。允许的结构如下。'+JSON.stringify(schema)},
        {role:'user',content:idea},
    ];
}
export function setupPlan(raw,base) {
    if (typeof raw!=='string'||raw.length>20000) throw new Error('没有收到有效的配置建议');
    const text=raw.trim().replace(/^\x60\x60\x60(?:json)?\s*([\s\S]*?)\s*\x60\x60\x60$/i,'$1');
    let parsed;
    try {parsed=JSON.parse(text);} catch {throw new Error('未能识别方案，请重试或改用内置玩法');}
    const patch={actor:{},life:{}};
    const mode=validMode(parsed?.mode,null);
    if (mode) patch.mode=mode;
    for (const key of smartFields) {
        const value=safeText(parsed?.actor?.[key],400);
        if (value && !/(?:^|\n)\s*\/|[\u200B-\u200F\u202A-\u202E\uFEFF]/.test(value)) patch.actor[key]=value;
    }
    const p=parsed?.life??{};
    for (const [key,values] of Object.entries(enums)) {
        if (typeof p[key]==='string' && Object.hasOwn(values,p[key])) patch.life[key]=p[key];
    }
    for (const key of ['enabled','social','knowledge','voice']) if (typeof p[key]==='boolean') patch.life[key]=p[key];
    if (Number.isInteger(p.diary) && p.diary>=0 && p.diary<=100) patch.life.diary=p.diary;
    if (Number.isInteger(p.options) && p.options>=1 && p.options<=4) patch.life.options=p.options;
    if (!mode && !Object.keys(patch.actor).length && !Object.keys(patch.life).length) {
        throw new Error('模型没有给出可用的扮演设置，请换个说法或选择预设');
    }
    if (p.enabled===undefined && (patch.life.social || patch.life.voice || patch.life.knowledge || patch.life.diary ||
        (patch.life.growth && patch.life.growth!=='fixed') || (patch.life.goals && patch.life.goals!=='follow'))) patch.life.enabled=true;
    return normalizePlay(patch,base);
}
