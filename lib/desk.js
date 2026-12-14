import {FIELDS,anchors,current} from './model.js';
import {growthModes, goalModes, rhythms, choiceStyles, planStates} from './journal.js';
import {cueList} from './director.js';
import {playbooks,playModes,quickPersona} from './plays.js';
import {groups,groupOf,playerRoute,searchPages,pauseHelp} from './guide.js';
import {btn,esc,tabs,view,row,area,field,check,select,heading,card,grid,textInput} from './views.js';

export const pages={...tabs,home:['简单模式','house'],plays:['玩法预设','layer-group'],smart:['智能配置','wand-magic-sparkles'],
    plan:['方案预览','file-lines'],status:['主角近况','address-card'],custom:['界面偏好','gear'],reader:['小说阅读','book-open'],review:['确认行动','check']};
export const icon=name=>`<i aria-hidden="true" class="fa-solid fa-${name}"></i>`;
const arrow=icon('chevron-right');
const pageTitle=(key,caption)=>icon(pages[key][1])+'<span>'+esc(caption||pages[key][0])+'</span>';
export const link=(key,caption,css='',end='')=>btn(key==='reader'?'reader':'nav',pageTitle(key,caption)+end,css,'data-key="'+key+'"');
const gridLinks=keys=>'<div class="p-jumps">'+keys.map(key=>link(key)).join('')+'</div>';
const chosen=(name,options,value)=>'<div class="p-segment">'+options.map(([v,label])=>
    btn(name,esc(label),v===value?'selected':'',`data-value="${esc(v)}" aria-pressed="${v===value}"`)).join('')+'</div>';
export function helpLink(reason) {
    const help=pauseHelp(reason);
    return !help?'':help[0]==='take'?btn('take',help[1]):link(help[0],help[1]);
}
export function modeBar(layout) {
    return chosen('layout',[['simple','简单'],['pro','专业']],layout.mode);
}
export function menu(ui) {
    const page=ui.tab==='smart'||ui.tab==='plan'?'plays':ui.tab;
    const active=groups.find(g=>g.id===ui.group);
    return groups.map(g=>btn('group',icon(g.icon)+g.name+icon(g===active?'chevron-down':'chevron-right'),
        'p-section'+(g.pages.includes(page)?' current':''),`data-group="${g.id}" aria-expanded="${active===g}"`)+
        (active===g?'<div class="p-sublinks">'+g.pages.map(k=>link(k,({run:'演绎方式',actor:'人设与目标'})[k],k===page?'selected':'')).join('')+'</div>':'')).join('');
}
export function results(text,layout) {
    const items=searchPages(text);
    if (!text.trim()) return (layout.favorites.length?'<h3>常用</h3>'+gridLinks(layout.favorites):'')+
        groups.map(g=>'<h3>'+g.name+'</h3>'+gridLinks(g.pages)).join('')+
        '<h3>快捷操作</h3>'+gridLinks(['smart','reader']);
    return items.map(({page,label,target})=>btn('result',pageTitle(page,label)+'<small>'+pages[page][0]+'</small>',
        'p-result',`data-key="${page}" data-target="${esc(target)}"`)).join('')||'<p>没找到匹配项。可以试试“模型”“目标”“群聊”或“快捷键”。</p>';
}
function breadcrumb(ui,layout) {
    if (ui.tab==='home') return '';
    const group=groupOf(ui.tab);
    const pinned=layout.favorites.includes(ui.tab);
    const up=ui.tab==='plan'?(ui.plan?.source||'plays'):ui.tab==='smart'?'plays':layout.mode==='simple'?'home':'';
    const back=up?btn('nav',icon('arrow-left')+esc(up==='home'?'首页':pages[up][0]),'plain','data-key="'+up+'"'):'';
    return '<div class="p-path">'+back+'<span>'+esc(group?.name===pages[ui.tab]?.[0]?'':group?.name||'')+'</span>'+
        (group?btn('pin',icon('star')+(pinned?'已常用':'设为常用'),pinned?'plain pinned':'plain',`aria-pressed="${pinned}"`):'')+'</div>';
}
function guide() {
    return '<div class="p-guide">'+
        '<span><b>1</b> 选玩法</span>'+arrow+'<span><b>2</b> 写目标（选填）</span>'+arrow+'<span><b>3</b> 点开始</span>'+
        btn('hideGuide','×','plain','aria-label="收起入门引导" title="收起入门引导"')+'</div>';
}
function badges(host,st,frame,cfg) {
    const chain=anchors(frame.chat),orders=current(st,chain).orders;
    const rules=cueList(st,chain).filter(c=>c.enabled && (!c.count || c.repeat));
    const p=st.life,items=[];
    if (frame.group) items.push(['party',host.root().party.group?'群聊托管':'群聊待开启']);
    if (host.actor(frame).multi) items.push(['party','多玩家']);
    if (host.bound()) items.push(['actor','已绑卡']);
    if (orders.length) items.push(['orders','干预 × '+orders.length]);
    if (rules.length) items.push(['watch','条件 × '+rules.length]);
    if (!st.sync) items.push(['actor','未同步人设']);
    if (st.include || st.exclude) items.push(['context','正文筛选']);
    if (p.enabled) {
        items.push(['mind',p.goals==='free'?'自由意志':'主角成长']);
        if (p.knowledge) items.push(['journal','知情范围']);
        if (p.social) items.push(['journal','人物关系']);
        if (p.diary) items.push(['journal','日记']);
    }
    if (p.options>1 && ['critical','review'].includes(cfg.mode)) items.push(['mind',p.options+' 个方案']);
    if (p.learned || p.pace!=='normal' || p.style!=='role' || p.compact) items.push(['mind','扮演偏好']);
    if (st.openBook || st.reader.ahead>=0) items.push(['reader',st.openBook?'自动阅读':'预读限制']);
    if (cfg.maxMinutes || cfg.maxRequests || cfg.maxCost || cfg.retries) items.push(['limits','限额与重试']);
    if (cfg.desktop || cfg.sound) items.push(['limits','提醒']);
    return items.length?'<div class="p-tags"><small>生效中</small>'+items.map(([key,label])=>link(key,label)).join('')+'</div>':'';
}
function home(host,engine) {
    const {layout}=host,frame=host.frame(),cfg=host.config(),st=host.story(),route=playerRoute(host);
    const who=host.actor(frame);
    const profile=quickPersona(cfg,st), options=[['sync',st.sync?'沿用当前人设':'不加额外性格'],
        ...cfg.characters.map((t,i)=>[i,t.name]),...(profile==='custom'?[['custom','自定义性格']]:[])];
    const rounds=[1,5,10,0];
    if (!rounds.includes(cfg.rounds)) rounds.splice(3,0,cfg.rounds);
    const play=[...playbooks,...layout.library].find(x=>x.id===st.playId);
    const mode=Object.entries(playModes).filter(([key])=>key!=='step'||cfg.mode==='step');
    const checkpoint=engine.phase==='off'?engine.saved():null;
    const nudge=!frame.id?'<p class="p-alert">请先在酒馆打开一个角色聊天。</p>':
        frame.group && !host.root().party.group?link('party','请先开启本群托管','p-alert',arrow):
        frame.online===false?'<p class="p-alert">请先连接酒馆的角色模型。</p>':
        route.hint?link(route.page,route.hint,'p-alert',arrow):'';
    const lastGoal=st.actor.task||st.actor.goal;
    return '<div class="p-home">'+(layout.guide?guide():'')+
        '<div class="p-who"><div><small>当前主角</small><h2>'+esc(who.name||'玩家')+'</h2></div>'+
        link('status','主角近况','plain',arrow)+'</div>'+
        '<div class="p-launchers">'+link('plays',play?.name||(st.playId==='smart'?'智能方案':'选择玩法'),'p-presets',arrow)+link('smart','一句话设置','p-smart')+'</div>'+
        nudge+
        (checkpoint?card('<b>有上次的托管进度</b><p>已完成 '+checkpoint.numbers.turns+' 轮 · 延续上次的计数和限额</p>'+
            row(btn('resume','从断点继续','main')+btn('resetRun','放弃断点')),true):'')+
        '<div class="p-basics">'+
        '<div class="p-line"><strong>扮演风格</strong>'+select('quickPersona',options,profile,'扮演风格')+link('actor','细调','plain')+'</div>'+
        field('主角目标 <small>选填</small>',area('actor.goal',st.actor.goal,2,'例如，取得宰相的信任，找到失踪的妹妹。'))+
        (st.actor.task?link('actor','短期目标 · '+lastGoal,'plain p-subgoal',arrow):'')+
        '<div class="p-line"><strong>如何演绎</strong>'+chosen('playMode',mode,cfg.mode)+'</div>'+
        (cfg.mode==='step' ?'<p>只演一个完整回合。选择其他方式即可连续演绎。</p>':
            '<div class="p-line"><strong>演几轮</strong>'+chosen('rounds',rounds.map(n=>[n,n?n+' 轮':'不限']),cfg.rounds)+'</div>')+
        '<div class="p-connections">'+link(who.link?'party':'api',route.label,'plain',arrow)+
        link('context',st.view==='full'?'完整上下文':'玩家视角','plain',arrow)+'</div></div>'+
        badges(host,st,frame,cfg)+
        (layout.favorites.length?'<div class="p-tags p-usual"><small>常用</small>'+layout.favorites.map(k=>link(k)).join('')+'</div>':'')+
        '<div class="p-quick">'+link('reader','阅读')+link('orders','干预')+link('custom','界面')+
        btn('search',icon('grip')+'全部设置')+'</div></div>';
}
function status(host) {
    const frame=host.frame(),st=host.story(),who=host.actor(frame);
    const {life:{mind,cast},actions,notes}=current(st,anchors(frame.chat));
    let last='';
    try {last=host.rows(frame,60).find(r=>r.i===actions.at(-1))?.body??'';} catch { /* Some cards hide the body. */ }
    const item=(label,value)=>value?'<div><dt>'+label+'</dt><dd>'+esc(value)+'</dd></div>':'';
    const meter=(label,v)=>Number.isFinite(v)?'<div class="p-meter"><span>'+label+'</span><b>'+v+'</b><progress max="100" value="'+v+'"></progress></div>':'';
    return heading('主角近况','这份快照来自当前聊天中已提交的行动和笔记。')+
        card('<h3>'+esc(who.name)+'</h3><dl class="p-snapshot">'+item('心情',mind.mood)+item('打算',mind.intent)+
            item('目标',st.actor.goal||mind.goal||'自然扮演')+item('眼前',st.actor.task)+item('进度',notes.progress)+
            item('最近行动',last.length>240?last.slice(0,240)+'…':last)+'</dl>'+meter('心理压力',mind.stress)+meter('自信',mind.confidence),true)+
        (mind.plan?.length?'<h3>下一步</h3>'+mind.plan.map(x=>'<div class="p-task"><span>'+esc(planStates[x.state])+'</span>'+esc(x.task)+'</div>').join(''):'')+
        (cast.length?'<h3>人物关系</h3>'+card(cast.slice(-5).map(r=>row('<b>'+esc(r.name)+'</b>'+esc(r.relation||'相识')+(Number.isFinite(r.trust)?' · 信任 '+r.trust:''))).join('')):'')+
        (st.life.enabled?'':'<p>开启主角成长后，行动会逐步补充心情和计划。开启人物关系还可以查看信任变化。</p>')+
        row(link('mind','成长设置')+link('actor','人设与目标')+link('journal')+link('notes'));
}
function plays(host) {
    const {library}=host.layout;
    const st=host.story();
    const tile=p=>btn('play','<b>'+icon(p.icon||'star')+esc(p.name)+'</b><span>'+esc(p.description||playModes[p.value.mode])+'</span>',
        'p-play'+(st.playId===p.id?' p-recent':''),`data-key="${p.id}"`);
    return heading('玩法预设','先选一种，检查方案后再应用。目标、记忆、连接和运行限额以现有设置为准，个人方案可带回自己的目标。')+
        row(link('smart','一句话设置','main')+btn('savePlay',icon('plus')+'收藏当前玩法'))+
        (library.length?'<h3>我的玩法</h3><div class="p-tiles">'+library.map(tile).join('')+'</div><h3>内置玩法</h3>':'')+
        '<div class="p-tiles">'+playbooks.map(tile).join('')+'</div>'+
        '<p>收藏会保存当前扮演设定和目标供其他聊天使用。连接、限额、指令、聊天和笔记不会随方案复制。</p>';
}
const tips=['我想谨慎调查失踪案，记下线索，大事先问我。','让主角主动争取机会，按目标制定计划。','慢慢培养感情，记录关系，每五次行动写一篇日记。'];
function smart(host,ui) {
    const route=playerRoute(host);
    return heading('一句话设置','写下你希望主角如何行动。生成方案后可以逐项修改，由你决定是否应用。')+
        card(field('想怎么玩？',area('idea',ui.idea,4,'例如，主角谨慎但不被动，先结识盟友，重大决定前让我选。'))+
            '<div class="p-examples">'+tips.map((s,i)=>btn('idea',esc(s),'plain','data-index="'+i+'"')).join('')+'</div>',true)+
        row(link(route.page??'api',route.label)+(route.hint?'<small>'+esc(route.hint)+'</small>':''))+
        '<p>仅将这里的文字和配置格式交给玩家模型。不要输入密钥或隐私。单独计费，不计入托管限额。不会启动故事。</p>'+
        row(btn('generatePlan',icon('wand-magic-sparkles')+'生成方案 · 调用 1 次','main')+btn('cancelPlan','取消请求','','hidden')+link('plays','选内置玩法'));
}
export const ideaAt=i=>tips[i];
export function playSummary(value) {
    const p=value.life;
    const words=[p.enabled?'主角成长':'关闭成长'];
    if (p.enabled) {
        if (p.growth!=='fixed') words.push(growthModes[p.growth]);
        if (p.goals!=='follow') words.push(goalModes[p.goals]);
        if (p.social) words.push('人物关系');
        if (p.knowledge) words.push('知情范围');
        if (p.voice) words.push('文学独白');
        if (p.diary) words.push('每 '+p.diary+' 次写日记');
    }
    if (p.options>1 && ['review','critical'].includes(value.mode)) words.push(p.options+' 个方案');
    if (p.style!=='role') words.push(choiceStyles[p.style]);
    if (p.pace!=='normal') words.push(rhythms[p.pace]);
    return words.join(' · ');
}
function plan(host,ui) {
    const {value:p,name,id,source}=ui.plan;
    const mine=host.layout.library.some(x=>x.id===id);
    const menu=(k,title,items)=>field(title,select('plan.life.'+k,Object.entries(items),p.life[k],title));
    const checkbox=(k,title)=>check(title,'plan.life.'+k,p.life[k]);
    const inputs=keys=>keys.map(k=>field(FIELDS[k],area('plan.actor.'+k,p.actor[k],2,'沿用人设'))).join('');
    const scope=host.bound()?'本卡':'其他未绑定的聊天';
    const simple=host.layout.mode==='simple';
    return heading(esc(name),'连接、轮数、限额和笔记都会保留。确认方式也会影响'+scope+'。')+
        '<p class="p-play-summary">'+esc(playSummary(p))+'</p>'+
        card(grid(field('确认方式',select('plan.mode',Object.entries(playModes),p.mode,'确认方式'))+
            check('同步当前 Persona','plan.sync',p.sync))+
            grid(inputs(['character','goal','task','approach']),true),true)+
        '<details '+(source==='smart'?'open':'')+'><summary>原则、禁忌和表达</summary>'+
            grid(inputs(['principle','limit','voice','narration']),true)+'</details>'+
        '<details '+(simple?'':'open')+'><summary>成长与选择</summary>'+
            row(checkbox('enabled','启用主角成长')+checkbox('social','人物关系')+checkbox('knowledge','知情范围')+checkbox('voice','文学独白'))+
            grid(menu('growth','人格成长',growthModes)+menu('goals','目标权限',goalModes)+
                menu('pace','演绎节奏',rhythms)+menu('style','行动偏好',choiceStyles)+
                menu('options','确认时方案数',{1:'1 个',2:'2 个',3:'3 个',4:'4 个'})+
                field('日记间隔 · 0 关闭',textInput('plan.life.diary',p.life.diary,'','number','min="0" max="100" step="1"')))+
             '<p>人物关系、知情范围、独白、日记和自主成长需启用主角成长。</p></details>'+
        '<details '+(p.openBook || host.story().view==='full'?'open':'')+'><summary>阅读与视角</summary>'+
            row(check('开始时打开阅读并自动滚动','plan.openBook',p.openBook)+checkbox('compact','精简长笔记'))+
            field('提前生成',select('plan.ahead',[[-1,'不限'],[0,'手动读完'],[1,'1 轮'],[3,'3 轮'],[5,'5 轮']],p.ahead,'提前生成'))+
            check('限定玩家视角，取消勾选则维持当前范围','plan.visible',p.visible)+'</details>'+
        row(btn('savePlay',icon('plus')+'另存为我的玩法')+
            (mine?btn('replacePlay','更新收藏')+btn('removePlay','删除收藏','danger'):'')+
            (source==='smart'?link('smart','重写愿望'):''));
}
function custom(host) {
    const layout=host.layout;
    return heading('界面偏好','切换简单和专业模式时，共用同一份设置和演绎进度。')+
        card('<h3>聊天快捷控制</h3>'+chosen('dock',[['bar','输入框上方'],['float','悬浮球']],layout.dock)+
            '<p>按住鹈鹕图标可拖动悬浮球，它会自动贴边。遇到暂停或需要确认时会展开。</p>'+
            row(check('显示简单模式入门引导','guide',layout.guide)+btn('recenter','重置悬浮位置')),true)+
        '<h3>常用入口 · '+layout.favorites.length+' / 8</h3><p>在设置页右上角点星标，可以将它放到首页。再次点星可取消。</p>'+
        gridLinks(layout.favorites)+
        row(btn('search',icon('magnifying-glass')+'搜索全部设置')+link('limits','提醒和快捷键'))+
        '<h3>恢复推荐设置</h3><p>恢复自然扮演、玩家视角、自动观看、3 秒间隔、50～200 字、20 条历史，关闭成长、自动阅读和格式重试。保留目标、原则、禁忌、记忆、指令、轮数、限额与模型连接。</p>'+
        row(btn('recommend','恢复推荐设置')+link('run','导入与备份'));
}
export function body(host,engine,ui) {
    const make={home,plays,custom,status,smart:()=>smart(host,ui),plan:()=>plan(host,ui)}[ui.tab];
    const hint=ui.tab==='review' && /相似|JSON|玩家结果缺少|格式/.test(engine.reason)?helpLink(engine.reason):'';
    return breadcrumb(ui,host.layout)+(make?make(host,engine):view(ui.tab,host,engine,ui))+hint;
}
