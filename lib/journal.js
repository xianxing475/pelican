// Optional story features. Only structured, reader-facing fiction is kept.
export const growthModes={
    fixed:'固定人格',natural:'自然成长',free:'自由成长',ask:'变化前确认',
};
export const goalModes={follow:'服从目标',plan:'自主规划',free:'自由意志'};
export const rhythms={slow:'慢节奏',normal:'自然节奏',fast:'快节奏',focus:'目标优先',dramatic:'戏剧化'};
export const choiceStyles={role:'符合人设',goal:'追求目标',story:'戏剧变化',surprise:'意外选择',safe:'保守稳妥'};
export const sources={seen:'亲历',heard:'转述',guess:'推测',pending:'待证实',false:'已推翻',reader:'仅读者所知'};
export const feelings={mood:'心情',want:'愿望',intent:'当前意图',worry:'顾虑',traits:'性格变化',goal:'自主目标'};
export const planStates={todo:'待办',doing:'进行中',done:'完成',blocked:'受阻'};
export const safeText=(s,n=180)=>typeof s==='string' && !/[<>{}\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s)
    ?s.trim().slice(0,n):'';
const choice=(map,v,key)=>Object.hasOwn(map,v)?v:key;
const percent=v=>Number.isFinite(v)?Math.max(0,Math.min(100,Math.round(v))):undefined;
const plain=o=>o && typeof o==='object' && !Array.isArray(o);
export function preferences(raw={}) {
    const p=raw??{};
    return {
        enabled:p.enabled===true,voice:p.voice===true,social:p.social===true,
        knowledge:p.knowledge===true,diary:Number.isSafeInteger(p.diary)&&p.diary>=0&&p.diary<=100?p.diary:0,
        growth:choice(growthModes,p.growth,'fixed'),goals:choice(goalModes,p.goals,'follow'),
        pace:choice(rhythms,p.pace,'normal'),style:choice(choiceStyles,p.style,'role'),
        options:Math.min(4,Math.max(1,Number.isInteger(p.options)?p.options:1)),
        compact:p.compact===true,learned:safeText(p.learned,1000),
    };
}
function named(list,key,normalize,max) {
    if (!Array.isArray(list)) return [];
    const accepted=new Map();
    for (const value of list.slice(0,max)) {
        if (!plain(value)) continue;
        const id=safeText(value[key],key==='name'?40:120);
        if (id) accepted.set(id,{[key]:id,...normalize(value)});
    }
    return [...accepted.values()];
}
export function entry(raw,p,diaryDue) {
    if (!p.enabled || !plain(raw)) return {};
    const out={};
    for (const k of Object.keys(feelings)) {
        if (k==='traits' && p.growth==='fixed' || k==='goal' && p.goals!=='free') continue;
        const value=safeText(raw[k],130);
        if (value) out[k]=value;
    }
    for (const key of ['stress','confidence']) {
        const value=percent(raw[key]);
        if (value!==undefined) out[key]=value;
    }
    if (p.voice && safeText(raw.voice)) out.voice=safeText(raw.voice);
    if (diaryDue && p.diary && safeText(raw.diary,1200)) out.diary=safeText(raw.diary,1200);
    if (p.goals!=='follow' && Array.isArray(raw.plan)) {
        out.plan=named(raw.plan,'task',x=>({state:choice(planStates,x.state,'todo')}),8);
    }
    if (p.social && Array.isArray(raw.people)) {
        out.people=named(raw.people,'name',x=>{
            const rel={};
            for (const k of ['relation','event','belief']) {
                const value=safeText(x[k],100);
                if (value) rel[k]=value;
            }
            for (const k of ['trust','affinity','caution']) {
                const value=percent(x[k]);
                if (value!==undefined) rel[k]=value;
            }
            return rel;
        },4);
    }
    if (p.knowledge && Array.isArray(raw.facts)) {
        out.facts=named(raw.facts,'item',x=>({source:choice(sources,x.source,'pending')}),5);
    }
    return out;
}
export function lifeState(records) {
    const mind={}, cast=new Map(), truths=new Map(), pages=[], voices=[], timeline=[];
    for (const {index,life:e} of records) {
        if (!plain(e)) continue;
        for (const k of [...Object.keys(feelings),'stress','confidence','plan']) {
            if (Object.hasOwn(e,k)) mind[k]=e[k];
        }
        for (const who of e.people??[]) {
            const old=cast.get(who.name);
            const history=old?.history??[];
            const person={...old,...who,history,index};
            if (who.event || who.trust!==undefined || who.affinity!==undefined || who.caution!==undefined) {
                history.push({index,trust:person.trust,affinity:person.affinity,caution:person.caution,event:who.event});
            }
            cast.delete(who.name);cast.set(who.name,person);
        }
        for (const fact of e.facts??[]) {
            truths.delete(fact.item);truths.set(fact.item,{...fact,index});
        }
        if (e.voice) voices.push({index,text:e.voice});
        if (e.diary) pages.push({index,text:e.diary});
        if (e.mood || e.intent || e.traits || e.goal) timeline.push({index,mood:e.mood,intent:e.intent,traits:e.traits,goal:e.goal});
    }
    return {mind,cast:[...cast.values()].reverse(),facts:[...truths.values()].reverse(),pages,voices,timeline};
}
const rhythmRules={
    slow:'放慢步调，留意生活细节和对方的感受。',
    normal:'',
    fast:'减少客套，及时结束重复对话，做具体的下一步。',
    focus:'优先选择能验证线索或推动目标的具体行动。',
    dramatic:'偏好带来选择和变化的言行，仍由世界决定后果。',
};
export function lifePrompt(p,state,mode) {
    const extra=[],rules=[];
    if (p.learned) extra.push('真人提供的扮演习惯\n'+p.learned);
    if (rhythmRules[p.pace]) extra.push(rhythmRules[p.pace]);
    if (p.style!=='role') extra.push('优先考虑'+choiceStyles[p.style]+'的行动。');
    if (p.options>1 && ['review','critical'].includes(mode)) {
        rules.push('每次需要确认时，包括半自动的每轮，请在同一对象增加 alternatives 数组，给出最多 '+(p.options-1)+' 个不同备选。每项含 label 短标题、action 玩家言行和 outlook 简短主观预估。');
    }
    if (!p.enabled) return {extra:extra.join('\n'),rules:rules.join('\n')};
    const {mind,cast,facts,pages}=state.life;
    const status={...mind};
    if (p.growth==='fixed') delete status.traits;
    if (p.goals!=='free') delete status.goal;
    if (p.goals==='follow') delete status.plan;
    if (Object.keys(status).length) extra.push('主角近况 '+JSON.stringify(status));
    if (p.social && cast.length) extra.push('主观印象 '+JSON.stringify(cast.slice(0,6).map(({history,index,...p})=>p)));
    if (p.knowledge && facts.length) {
        const known=facts.filter(f=>f.source!=='reader').slice(0,14).map(f=>sources[f.source]+' · '+f.item);
        if (known.length) extra.push('知情范围。推测与转述不能直接当事实，已推翻的不要再用。\n'+known.join('\n'));
    }
    if (p.diary && pages.length) extra.push('上一则私人日记\n'+pages.at(-1).text.slice(-350));
    const shape={mood:'心情',stress:30,confidence:60,want:'愿望',intent:'意图',worry:'顾虑'};
    if (p.growth!=='fixed') {
        shape.traits='变化后的性格补充';
        rules.push(p.growth==='free'?'重大经历可使人格明显变化。':'只在经历足以影响人格时缓慢成长。没有变化就省略 traits。');
    }
    if (p.goals!=='follow') {
        shape.plan=[{task:'子目标',state:'doing'}];
        rules.push('结合结果调整计划，返回完整计划，最多 8 步。状态用 todo、doing、done 或 blocked。');
        if (p.goals==='free') shape.goal='有充分经历时才更新的长期目标';
    }
    if (p.voice) shape.voice='第一人称文学独白，描写此刻感受，不写分析过程';
    if (p.social) shape.people=[{name:'姓名',relation:'关系',belief:'主观印象',trust:50,affinity:50,caution:50,event:'已发生的共同经历'}];
    if (p.knowledge) {
        shape.facts=[{item:'简短命题',source:'seen'}];
        rules.push('来源用 seen 亲历、heard 转述、guess 推测、pending 待证实、false 推翻、reader 仅读者所知。更新同一命题沿用 item 原文。不要据读者信息行动。');
    }
    if (p.diary && (state.actions.length+1)%p.diary===0) shape.diary='用主角口吻写一小段回顾已发生事件的私人日记';
    rules.push('在 JSON 增加 life 对象。仅按以下字段记录本轮确有变化的虚构状态，数值 0～100，示例数字不是事实。不要预判行动结果，不写思维过程。'+JSON.stringify(shape));
    return {extra:extra.join('\n'),rules:rules.join('\n')};
}
export function growthReview(p,previous,update) {
    if (p.enabled && p.growth==='ask' && update?.traits && update.traits!==previous?.traits) {
        return '主角性格将发生变化 · '+update.traits;
    }
    return '';
}
export function summarizeHabits(rows) {
    const lines=rows.map(r=>r.body.trim()).filter(Boolean);
    if (!lines.length) throw new Error('请至少勾选一条本人发言');
    const lengths=lines.map(s=>Array.from(s).length).sort((a,b)=>a-b);
    const freq=re=>lines.filter(line=>re.test(line)).length/lines.length;
    const voice=freq(/[“「『"]/)>0.45?'经常用引号区分对话':'偏好直接表达';
    const rhythm=freq(/[？?]/)>0.4?'常用问题带动交流':freq(/[！!]/)>0.3?'语气比较鲜明':'以陈述句为主';
    const action=freq(/\*[^*]+\*|（.+）|\(.+\)/)>0.3?'用括号或星号补充动作':'把动作自然放入正文';
    const person=freq(/我/)>0.5?'常以第一人称表达':'沿用对话中的称呼';
    return '从 '+lines.length+' 条本人发言概括，典型长度约 '+lengths[Math.floor(lengths.length/2)]+' 字。'+[voice,rhythm,action,person].join('，')+'。';
}
export function diaryText(pages) {
    return pages.map(({index,text})=>'## 第 '+(index+1)+' 条消息 · 主角日记\n\n'+text).join('\n\n');
}
