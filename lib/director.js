// Conditions are evaluated against an anchored position. No model output can author a rule.
import { NEW, addOrder, anchors, matches, point } from './model.js';

export const cueKinds = { word:'关键词', scene:'剧情事件', every:'每隔数轮' };
export function addCue(st,chain,{kind,query,command='',repeat=false,action='pause'}) {
    const condition=String(query??'').trim();
    if (!Object.hasOwn(cueKinds,kind) || !condition || condition.length>300) throw new Error('请填写不超过 300 字的条件');
    if (kind==='every' && (!/^\d{1,5}$/.test(condition) || Number(condition)<1)) throw new Error('间隔应为 1～99999 轮');
    if (action==='order' && (!command.trim() || command.length>1500)) throw new Error('请填写不超过 1500 字的干预内容');
    if (st.cues.length>=60) throw new Error('本聊天最多 60 条规则，请先清理不用的规则');
    const cue={...point(chain),id:NEW(),view:st.view,kind,query:condition,repeat:!!repeat,enabled:true,
        command:action==='order'?command.trim():''};
    st.cues.push(cue);
    return cue;
}

export function cueList(st,chain) {
    const found=new Map();
    const last=point(chain);
    for (const event of st.hits) {
        if (!matches(chain,event)) continue;
        const status=found.get(event.id)??{count:0,here:false};
        status.count++;
        status.here ||= event.index===last.index;
        found.set(event.id,status);
    }
    return st.cues.filter(c=>c.view===st.view && matches(chain,c)).map(c=>{
        const {count=0,here=false}=found.get(c.id)??{};
        return {...c,count,ready:c.enabled && !here && (c.repeat || !count)};
    });
}
export function matchLocal(st,chain,latest) {
    const rules=cueList(st,chain).filter(c=>c.ready && c.kind!=='scene');
    if (!rules.length) return [];
    const text=latest?.body?.normalize('NFKC').toLowerCase();
    if (!text && rules.some(c=>c.kind==='word')) throw new Error('最新回复没有可读正文，无法核对关键词。请检查正文范围');
    return rules.filter(c=>{
        if (c.kind==='word') return text.includes(c.query.normalize('NFKC').toLowerCase());
        const turns=st.log.filter(e=>e.turn && e.index>c.index && e.index<chain.length-1 && matches(chain,e)).length;
        return turns>0 && turns % Number(c.query)===0;
    });
}
export function sceneRules(st,chain) {
    return cueList(st,chain).filter(c=>c.ready && c.kind==='scene');
}
export function sceneInstructions(rules) {
    if (!rules.length) return '';
    return '判断下列事件是否在最新已发生的剧情中达成。只看已发生的事实，不考虑未来预测、角色卡背景或本次拟议行动。必须给 JSON 增加 hits 字段，仅放命中事件的数字编号，未命中写 "hits": []。不要复述条件。\n'+
        rules.map((c,i)=>(i+1)+'. '+c.query).join('\n');
}
export function matchScene(rules,reported) {
    if (!rules.length) return [];
    if (!Array.isArray(reported) || reported.some(i=>!Number.isInteger(i) || i<1 || i>rules.length)) {
        throw new Error('模型未按要求核对剧情事件，行动未发送。可重试或改用关键词');
    }
    return rules.filter((_,i)=>reported.includes(i+1));
}
export function applyCues(st,chain,hits) {
    const pause=[];
    for (const cue of hits) {
        st.hits.push({...point(chain),id:cue.id});
        if (cue.command) {
            addOrder(st,chain,cue.command,1);
            Object.assign(st.orders.at(-1),{view:st.view,cue:cue.id});
        } else pause.push(cue.kind==='every'?'每 '+cue.query+' 轮':cue.query);
    }
    return pause.length?'命中暂停条件 · '+pause.join('、'):'';
}
export function removeCue(st,id) {
    st.cues=st.cues.filter(c=>c.id!==id);
    st.orders=st.orders.filter(o=>o.cue!==id);
    st.hits=st.hits.filter(e=>e.id!==id);
}

// Caps are cumulative across retries, re-rolls and pauses, and never cover the role's native API.
export function limitReason(cfg,s,elapsed,beforeRequest=false) {
    if (cfg.maxMinutes && elapsed>=cfg.maxMinutes*60000) return '已达到本次运行时间上限';
    if (cfg.maxRequests && s.requests>=cfg.maxRequests) return '已达到玩家请求次数上限';
    if (cfg.maxCost) {
        if (!Number.isFinite(cfg.priceIn) || !Number.isFinite(cfg.priceOut)) return '启用费用上限前，请填写当前玩家连接的输入与输出单价';
        if (s.priced!==s.requests) return '有玩家请求未返回可计费用量，已暂停以免超出预算';
        if (s.cost>=cfg.maxCost) return '已达到玩家费用估算上限';
        const reserve=((cfg.budget-cfg.output)*cfg.priceIn+cfg.output*cfg.priceOut)/1e6;
        if (beforeRequest && s.cost+Math.max(0,reserve)>cfg.maxCost) return '剩余额度不足以预留一轮玩家请求，请检查预算或上下文上限';
    }
    return '';
}

const counters=['turns','requests','ms','elapsed','input','output','reported','priced','cost'];
// Only numeric counters and non-reversible content markers are stored. No messages, model names or prompts.
export function fingerprint(text) {
    return anchors([{mes:text}])[0];
}
export function snapshot(engine,frame,identity) {
    const remaining=Number.isFinite(engine.goal)?Math.max(0,engine.goal-engine.stats.turns):null;
    const numbers=Object.fromEntries(counters.map(k=>[k,k==='elapsed'?engine.elapsed:engine.stats[k]]));
    return {...point(anchors(frame.chat)),who:fingerprint(identity),remaining,numbers,updated:Date.now()};
}
export function resumeData(saved,frame,identity) {
    if (!saved || saved.who!==fingerprint(identity) || saved.index!==frame.chat.length-1 ||
        !matches(anchors(frame.chat),saved) || !Number.isSafeInteger(saved.updated)) return null;
    if (saved.remaining!==null && (!Number.isSafeInteger(saved.remaining) || saved.remaining<1 || saved.remaining>100000)) return null;
    if (!counters.every(k=>Number.isFinite(saved.numbers?.[k]) && saved.numbers[k]>=0)) return null;
    const numbers=Object.fromEntries(counters.map(k=>[k,saved.numbers[k]]));
    return {remaining:saved.remaining,numbers,updated:saved.updated};
}
export function localCheckpoint(account) {
    const key=frame=>'pelican.resume.1.'+fingerprint(JSON.stringify([account,frame.id]));
    return {
        get(frame) {try {return JSON.parse(sessionStorage.getItem(key(frame)));}catch {return null;}},
        put(frame,data) {try {sessionStorage.setItem(key(frame),JSON.stringify(data));} catch {/* Private browsing may deny storage. */}},
        drop(frame) {try {sessionStorage.removeItem(key(frame));} catch { /* no saved checkpoint */ }},
    };
}
