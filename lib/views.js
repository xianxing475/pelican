import { MODES, FIELDS, NOTES, RANGES, anchors, current, connection } from './model.js';
import { cueKinds, cueList } from './director.js';
import { growthModes, goalModes, rhythms, choiceStyles, feelings, sources, planStates } from './journal.js';
import { timeline,safeBranch } from './branches.js';
import { PRIMARY, partyModes } from './cast.js';

export const bird=`<svg viewBox="0 0 40 40" aria-hidden="true" fill="none"><rect width="40" height="40" rx="13" fill="#15564D"/><path d="M5 22C10 31 23 33 27 24L24 13C21 4 12 9 13 16Q17 12 19 16L20 22Q15 25 5 22Z" fill="#F2FBF8"/><path d="M14 15L35 18Q32 28 21 23L19 17Z" fill="#F8B976"/><path d="M6 22Q14 23 19 20Q18 28 6 22Z" fill="#77DFBE"/><circle cx="17.5" cy="12.8" r="1.55" fill="#17473C"/></svg>`;
export const tabs={
    run:['运行控制','play'],actor:['玩家设定','user'],api:['API 连接','plug'],context:['上下文','book-open'],
    party:['多玩家','people-group'],orders:['幕后干预','sliders'],watch:['剧情条件','bell'],limits:['运行限额','hourglass-half'],notes:['个人记忆','bookmark'],
    mind:['主角状态','feather'],journal:['人物日记','book'],branches:['分支试演','code-branch'],rules:['提示词','pen-nib'],stats:['运行记录','chart-line'],
};
export const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const btn=(act,caption,css='',attrs='')=>`<button type="button" class="${css}" data-act="${act}" ${attrs}>${caption}</button>`;
const row=contents=>`<div class="p-row">${contents}</div>`;
const area=(key,value,n=3,placeholder='')=>`<textarea data-field="${key}" rows="${n}" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`;
const field=(title,content,wide=false)=>`<label class="p-field ${wide?'p-wide':''}">${title}${content}</label>`;
const check=(title,key,value)=>`<label class="p-check"><input type="checkbox" data-field="${key}" ${value?'checked':''}>${title}</label>`;
const options=(items,selected)=>items.map(([id,name])=>`<option value="${esc(id)}" ${String(id)===String(selected)?'selected':''}>${esc(name)}</option>`).join('');
const select=(key,items,value,label)=>`<select data-field="${key}" aria-label="${label}">${options(items,value)}</select>`;
const heading=(name,help)=>`<h2>${name}</h2><p>${help}</p>`;
const card=(content,highlight=false)=>`<div class="p-card ${highlight?'highlight':''}">${content}</div>`;
const grid=(s,long=false)=>`<div class="p-grid ${long?'p-text':''}">${s}</div>`;
const textInput=(key,value='',placeholder='',type='text',attrs='')=>`<input type="${type}" data-field="${key}" value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="off" ${attrs}>`;
export {row,area,field,check,select,heading,card,grid,textInput};
const templates=(list,pos)=>row(select('template',list.map((it,i)=>[i,it.name]),pos,'模板')+btn('load','应用')+btn('save','覆盖')+btn('duplicate','另存为'))+
    row(btn('exportTpl','导出模板')+btn('importTpl','导入模板')+btn('removeTpl','删除','plain'));
export const seconds=n=>Math.floor(n/60000)+' 分 '+Math.floor(n%60000/1000)+' 秒';
function lifeView(tab,st,state,host,ui) {
    const p=st.life,{mind,cast,facts,pages,voices,timeline}=state.life;
    const menu=(k,name,map)=>field(name,select('life.'+k,Object.entries(map),p[k],name));
    const toggle=(k,title)=>check(title,'life.'+k,p[k]);
    const meter=(title,n)=>Number.isFinite(n)?`<div class="p-meter"><span>${title}</span><b>${n}</b><progress max="100" value="${n}"></progress></div>`:'';
    const jump=i=>btn('locate','第 '+(i+1)+' 条','plain','data-index="'+Number(i)+'"');
    const history=(name,body,open=false)=>'<details '+(open?'open':'')+'><summary>'+name+'</summary>'+body+'</details>';
    const blank='<p>暂无记录。开启相关选项后，主角会在行动时同步更新。</p>';
    const last=voices.at(-1);
    if (tab==='mind') {
        return heading('主角状态','主角只描述自己的感受与打算。成长、关系和日记由同一次玩家请求更新，可能增加输出长度。')+
            card(row(toggle('enabled','启用主角成长')+btn('nav','查看日记与关系','','data-key="journal"'))+
                (p.enabled?grid(menu('growth','人格成长',growthModes)+menu('goals','目标权限',goalModes))+
                    row(toggle('voice','文学独白')+toggle('social','人物关系')+toggle('knowledge','知情范围'))+
                    field('日记间隔 · 每几次行动写一篇，0 关闭',textInput('life.diary',p.diary,'','number','min="0" max="100" step="1"')):'')+
                grid(menu('pace','演绎节奏',rhythms)+menu('style','行动偏好',choiceStyles)+
                    menu('options','确认时方案总数',{1:'仅主方案',2:'2 个',3:'3 个',4:'4 个'})+
                    toggle('compact','精简提示中的长笔记')),true)+
            (p.enabled?'<h3>近况</h3>'+
                (p.voice && last?card('<blockquote>'+esc(last.text)+'</blockquote>'+jump(last.index),true):'')+
                (Object.keys(mind).length?card(
                    meter('心理压力',mind.stress)+meter('自信程度',mind.confidence)+
                    Object.entries(feelings).map(([key,name])=>mind[key]?'<p><strong>'+name+'</strong>　'+esc(mind[key])+'</p>':'').join('')+
                    ((mind.plan??[]).map(s=>'<div class="p-task"><span>'+esc(planStates[s.state])+'</span>'+esc(s.task)+'</div>').join(''))):blank):'')+
            '<p>低输出上限容易截断 JSON。初次建议只开启一两项，按需要调高玩家最大输出。固定人格保留基础人设，自由意志允许提出自主目标。</p>'+
            history('学习我的扮演习惯',
                '<p>只从你勾选的已加载发言中在本地提取长度、语气和动作习惯。鹈鹕托管过的发言已排除，保存前可以改写。</p>'+
                (ui.samples?.length?ui.samples.map((r,i)=>check(esc(r.body.slice(0,95)),'example.'+i,false)).join('<br>'):'')+
                row(btn('samples','列出本人发言')+(ui.samples?.length?btn('learn','概括所选发言'):'')+btn('feedback','补充反馈'))+
                field('扮演习惯 · 当前聊天',area('life.learned',p.learned,4,'例如，少用反问句，先描写一个小动作。'))+
                row(btn('saveHabits','保存习惯'))+
                '<p>只把这里保存的概括交给玩家模型。不会把示例原文当作学习档案保存。</p>',!!ui.samples);
    }
    const curves=history=>{
        const scores=history.filter(e=>Number.isFinite(e.trust)).slice(-30);
        if (scores.length<2) return '';
        const points=scores.map((s,i)=>(i*260/(scores.length-1))+','+(51-0.48*s.trust)).join(' ');
        return `<svg class="p-spark" role="img" aria-label="信任变化" viewBox="0 0 260 54"><path d="M0 27H260" stroke="currentColor" opacity=".24"/><polyline points="${points}" fill="none" stroke="#39bc9b" stroke-width="2.5"/></svg>`;
    };
    const people=cast.map(r=>card('<b>'+esc(r.name)+' · '+esc(r.relation||'相识')+'</b><p>'+esc(r.belief)+'</p>'+
        meter('信任',r.trust)+meter('好感',r.affinity)+meter('戒备',r.caution)+curves(r.history)+
        r.history.filter(h=>h.event).slice(-8).reverse().map(h=>row(jump(h.index)+esc(h.event))).join(''))).join('');
    const events=[...timeline].reverse().map(e=>row(jump(e.index)+esc([e.mood,e.intent,e.traits,e.goal].filter(Boolean).join(' · ')))).join('');
    const show=items=>items.slice().reverse().map(e=>card(jump(e.index)+'<div class="p-prose">'+esc(e.text)+'</div>')).join('')||blank;
    return heading('人物与日记','当前为'+(st.view==='full'?'完整上下文':'玩家视角')+'。这里记录主角的主观印象与文学描写，角色不会直接收到这些资料。')+
        row(btn('nav','成长设置','','data-key="mind"')+btn('exportDiary','导出日记','',pages.length?'':'disabled'))+
        history('私人日记 · '+pages.length,show(pages),true)+
        history('人物关系 · '+cast.length,people||blank,!!people)+
        history('知情范围 · '+facts.length,facts.map(f=>row('<b>'+esc(sources[f.source])+'</b>'+esc(f.item)+jump(f.index))).join('')||blank)+
        history('主角独白 · '+voices.length,show(voices))+
        history('成长时间线 · '+timeline.length,events||blank);
}
function partyView(host,frame,ui,cfg) {
    if (!frame.id) return heading('多玩家','请先选择一个聊天。');
    const party=(host.root?.()??host.story()).party;
    const acting=host.actor?.(frame)??{id:PRIMARY,name:frame.name};
    const selected=party.players.find(x=>x.id===ui.editSeat);
    const links=[['','使用本聊天的玩家连接'],['follow','跟随酒馆'],...cfg.profiles.map(p=>[p.id,p.name+' · '+p.model])];
    if (selected?.link && !links.some(x=>x[0]===selected.link)) links.push([selected.link,'连接已删除，请重新选择']);
    const actors=[{id:PRIMARY,name:frame.name,link:''},...party.players];
    const showPlayer=x=>{
        const active=x.id===acting.id;
        const label=links.find(row=>row[0]===x.link)?.[1]||'连接已删除';
        const args='data-key="'+esc(x.id)+'"';
        return card(row('<strong>'+esc(x.name)+'</strong>'+(active?'<span class="p-current-player">当前</span>':'')+
            (x.id===PRIMARY?'<span>原玩家</span>':btn('editSeat','编辑','',args))+
            (party.enabled && !active?btn('switchSeat','切到此人','',args):'')+
            (active?btn('nav','设定目标','','data-key="actor"')+btn('nav','个人记忆','','data-key="notes"'):''))+
            '<p>'+esc(label)+'</p>',active);
    };
    const group=frame.group;
    return heading('多玩家与群聊','每个聊天单独开启。每轮一位玩家行动，一位角色回应。')+
        (group?card(row(check('允许本群托管','party.group',party.group))+
            '<p>按名单轮流回应 · '+esc(group.list.map(m=>m.name).join('、')||'没有启用的成员')+
            '。请关闭酒馆原生群聊自动模式。不会修改群聊原有设置。</p>',true):'')+
        row(check('开启多玩家','party.enabled',party.enabled)+
            select('party.mode',Object.entries(partyModes),party.mode,'行动顺序'))+
        '<p>依次行动会按名单轮换。点「切到此人」可指定下一位行动人，并编辑其目标、成长、笔记与干预。</p>'+
        actors.map(showPlayer).join('')+
        ((actors.length<4 || selected)?card('<h3>'+(selected?'修改玩家':'添加玩家')+'</h3>'+
            grid(field('公开的玩家名',textInput('seat.name',selected?.name,'例如，小禾','text','maxlength="24"'))+
                field('该玩家使用的连接',select('seat.link',links,selected?.link||'','该玩家使用的连接')))+
            field('独立 Persona',area('seat.persona',selected?.persona||'',3,'只向该玩家模型提供。'))+
            (selected?'':field('初始人格',select('seat.template',cfg.characters.map((t,i)=>[i,t.name]),0,'初始人格')))+
            row(btn('saveSeat',selected?'保存修改':'添加玩家','main')+
                (selected?btn('cancelSeat','取消')+btn('deleteSeat','移除玩家','danger') :''))):'')+
        '<p>多玩家和群聊使用玩家视角。发言会公开标注姓名。目标、指令和记忆分开使用，仍保存在同一份酒馆聊天里。能读取聊天文件的人可看到这些资料。玩家可分别选择连接，提示词模板与运行限额共用。</p>';
}
export function view(tab,host,engine,ui) {
    const cfg=host.config(), st=host.story(), frame=host.frame(), p=connection(cfg);
    const actor=host.actor?.(frame);
    const f=actor?.multi?{...frame,name:actor.name,persona:actor.persona}:frame;
    const restricted=f.group || actor?.multi;
    const playerLink=actor?.link || cfg.connection;
    const playerProfile=cfg.profiles.find(x=>x.id===playerLink);
    const state=current(st,anchors(f.chat));
    const number=(name,label,placeholder='')=>field(label,textInput(name,cfg[name],placeholder,'number',
        `min="${RANGES[name][0]}" max="${RANGES[name][1]}" step="${['interval','maxCost','priceIn','priceOut','temp','topP'].includes(name)?'any':'1'}"`));
    const saved=tab==='run' && engine.phase==='off'?engine.saved():null;
    const choices=(key,map,desc,selected)=>`<div class="p-choice">${Object.entries(map).map(([id,title])=>btn('choose',`<b>${title}</b><small>${desc[id]}</small>`,id===selected?'chosen':'',`data-key="${key}" data-value="${id}" aria-pressed="${id===selected}"`)).join('')}</div>`;
    switch(tab) {
        case 'party': return partyView(host,frame,ui,cfg);
        case 'mind':case 'journal':return lifeView(tab,st,state,host,ui);
        case 'branches': {
            if (restricted) return heading('分支试演','分支试演仅在单人单聊中可用。多玩家请先关闭轮换功能。');
            const chain=anchors(f.chat);
            const choices=timeline(f,host.rows(f,180));
            const links=f.chat.flatMap((m,i)=>Array.isArray(m.extra?.branches)?m.extra.branches.filter(safeBranch).map(name=>({name,i})):[]);
            const open=(name,label)=>btn('openChat',esc(label),'','data-key="'+esc(name)+'"');
            return heading('分支试演','从已加载的角色回复创建酒馆原生分支。原聊天保留，在分支内才切换人格。创建后不会自动调用模型。')+
                card(field('起点楼层',select('forkAt',choices.map(c=>[c.index+'.'+chain[c.index],'第 '+(c.index+1)+' 条 · '+c.preview]),'','起点楼层'))+
                    field('分支中的人格',select('forkProfile',[['same','沿用当前人设'],...cfg.characters.map((t,i)=>[i,t.name])],'same','选择分支人格'))+
                    '<p>沿用当前目标、背景和规则，只继承与分支历史相符的记忆、日记和书签。</p>'+
                    row(btn('fork','创建并进入分支','main',choices.length?'':'disabled')+(safeBranch(f.parent)?open(f.parent,'回到原聊天'):'')),true)+
                '<h3>从这段聊天创建的分支</h3>'+
                (links.map(({i,name})=>card('<p>第 '+(i+1)+' 条</p>'+open(name,name))).join('')||'<p>暂无分支。从同一楼层选择不同人格，可用单步对比它们的选择。</p>');
        }
        case 'run':
            return heading('运行控制','先选本次的观看方式。点开始后，玩家和角色会交替发言。')+
                (restricted?card(row('<strong>'+esc(f.group?.name||'多玩家')+' · '+esc(f.name)+'</strong>'+btn('nav','查看行动顺序','','data-key="party"'))+
                    (f.group && !host.root().party.group?'<p>尚未开启本群托管，请到「多玩家」启用。</p>':''),true):'')+
                (saved?card(`<b>可恢复上次托管</b><p>已完成 ${saved.numbers.turns} 轮 · ${saved.remaining===null?'不限轮数':'还剩 '+saved.remaining+' 轮'} · 使用原累计限额</p>`+
                    row(btn('resume','从断点继续','main')+btn('resetRun','放弃断点')),true):'')+
                choices('mode',MODES,{auto:'连续观看，随时接管',step:'只看一个完整回合',review:'每次发送前由你确认',critical:'仅在重大决定前确认'},cfg.mode)+
                grid(number('rounds','自动轮数 · 0 为无限')+number('interval','回合间隔 · 秒')+number('min','行动最短字数（建议）')+number('max','行动最长字数（建议）')+number('timeout','玩家超时 · 秒')+check('玩家消息显示托管标识','badge',cfg.badge))+
                (cfg.mode==='critical'?field('请在这些选择前暂停',area('critical',cfg.critical,3))+'<p>由模型判断，可能误判。特别重要的场景建议使用半自动。</p>':'')+
                card(`<b>${esc(f.name||'玩家')} · ${st.view==='full'?'完整上下文':'玩家视角'}</b><p>${playerProfile?esc(playerProfile.name)+' / '+esc(playerProfile.model||'未选模型'):playerLink==='follow'?'跟随酒馆当前模型':'请重新选择连接'} · ${cfg.rounds && cfg.mode!=='step' ?cfg.rounds+' 轮':cfg.mode==='step'?'单轮':'持续运行'}</p><p>通常每轮调用两次模型。继续时若末条为玩家消息，只补角色回复。</p>`,true)+
                row(btn('reader','小说阅读')+btn('nav','看到这里叫我','','data-key="watch"')+btn('nav','运行限额','','data-key="limits"'))+
                row(btn('export','导出配置')+btn('import','导入配置')+btn('reset','恢复默认','plain'))+
                '<p>配置文件含当前玩家设定、模板与连接参数，不含凭据、记忆、幕后指令和聊天记录。</p>';
        case 'actor':
            return heading('玩家设定','这里的修改只影响当前聊天。可另存为模板，供其他聊天使用。')+
                card(`<strong>${esc(f.name||'玩家')}</strong> ${check('同步 Persona','sync',st.sync)}<p>${esc(st.sync ? f.persona?.slice(0,240)||'当前 Persona 尚无描述':'已关闭同步')}</p>`,true)+
                templates(cfg.characters,ui.actor)+
                grid(Object.entries(FIELDS).map(([k,label])=>field(label,k==='narration'?
                    select('actor.'+k,[...new Set(['第一人称 · 动作加对话','第三人称 · 动作加对话','纯对话','仅动作',st.actor[k]])].map(x=>[x,x]),st.actor[k],label)
                    :area('actor.'+k,st.actor[k],2,'可留空，沿用人设'))).join(''),true)+
                (restricted?'':card('<b>记住这张卡的玩法</b><p>保存人设和目标、成长偏好、阅读方式与正文筛选，供新聊天使用。已有聊天保留原设置。绑定后这张卡单独记住玩家连接和确认方式。</p>'+
                    row(btn('bindCard',host.bound()?'更新卡片方案':'绑定这张卡','main')+(host.bound()?btn('unbindCard','解除绑定'):''))));
        case 'api': {
            let has=false;
            try {has=p && host.vault.get(p);} catch { /* incomplete address */ }
            return heading('玩家 AI 连接','只影响代你行动的 AI，角色仍使用酒馆原有的连接和预设。')+
                (host.bound()?'<p>当前连接已绑定角色卡。连接的模型和参数在同名配置之间共享。</p>':'')+
                row(select('connection',[['follow','跟随酒馆'],...cfg.profiles.map(q=>[q.id,q.name])],cfg.connection,'连接方式')+btn('newApi','＋ 独立连接'))+
                (p ? grid(field('连接名称',textInput('api.name',p.name))+field('模型名',textInput('api.model',p.model,'手动输入或获取列表','text','list="pelican-models"')+'<datalist id="pelican-models"></datalist>')+
                field('Base URL · OpenAI 兼容接口',textInput('api.url',p.url,'https://api.example.com/v1'),true))+
                card(`<strong id="pelican-key-status">${has?'本页已解锁':'本页未设置密钥'}</strong>
                ${row(textInput('key','','API Key · 仅本页','password','autocomplete="new-password" aria-label="API Key"')+btn('reveal','显示')+btn('useKey','临时使用'))}
                <p>只在本页内存中使用。切换地址后须重新输入或解锁。请确认信任该地址和酒馆服务器。</p>
                ${host.vault.enabled ? row(textInput('pass','','本机加密口令','password','aria-label="加密口令"')+btn('seal','加密保存')+btn('unlock','解锁')) : '<p>当前浏览器仅支持临时使用。</p>'}
                ${row(btn('lock','锁定')+btn('forget','清除密钥','plain'))}`)+
                row(btn('models','获取模型')+btn('test','测试连接')+btn('delApi','删除连接','danger'))+
                '<div id="pelican-model-options"></div>'
                : card(`<b>跟随酒馆</b><p>${esc(f.api.split('|').join(' · '))}</p><p>支持聊天补全和文本补全，沿用模型与采样参数。不会自动切换服务。</p>`,true)+row(btn('test','测试连接')))+
                row(btn('diagnostic','测试扮演格式'))+
                '<p>连接测试和扮演测试各请求一次，使用固定样例，不含聊天正文。测试另行计费。生成参数、预算、超时和单价按连接保存。</p>'+
                grid(number('temp','Temperature','沿用默认')+number('topP','Top P','沿用默认')+number('output','玩家最大输出 Token')+number('budget','上下文总预算 Token'))+
                '<h3>玩家费用估算</h3><p>单价按每百万 Token 计算，使用你填写的同一币种。留空不估算。</p>'+
                grid(number('priceIn','输入单价')+number('priceOut','输出单价'));
        }
        case 'context':
            return heading('上下文','每段聊天可选择独立的信息范围。两个视角使用各自的自动笔记。')+
                (restricted?card('群聊和多玩家固定使用玩家视角。'):choices('view',{visible:'玩家视角',full:'完整上下文'},{visible:'只读可见剧情与玩家资料',full:'加入预设与已触发的世界资料'},st.view))+
                (st.view==='full'?card('完整模式可能把角色秘密、附件文字、预设和世界书发给玩家模型。酒馆预组装会跳过部分扩展处理，内容可能与角色正式请求不同。'):card('只取已加载且可读的聊天正文。公开的内心独白仍可能被读到。代码、折叠正文和嵌入界面不会被读取。'))+
                grid(number('count','近期最大消息数')+number('budget','总预算 Token（估算）'))+
                field('手动补充背景',area('background',st.background,4,'两种模式都会使用这段背景'))+
                '<details><summary>角色正文筛选</summary><p>只在可读区域内选择标签、.类名或 #编号，多项用逗号隔开。只影响角色正文，空白表示默认。完整预组装资料不受此筛选影响。</p>'+
                grid(field('只保留',textInput('include',st.include,'.story'))+field('排除',textInput('exclude',st.exclude,'.status, .menu')))+
                '</details>'+
                row(btn('preview','预览下一次玩家提示','main'))+
                '<p>预算不足时优先保留近期剧情。预览不请求生成。</p><div class="p-copy" id="pelican-preview"></div>';
        case 'notes':
            return heading('个人记忆',`当前为${st.view==='full'?'完整上下文':'玩家视角'}。保存后与当前楼层绑定，锁定的项目不会被 AI 改写。`)+
                Object.entries(NOTES).map(([key,title])=>card(field(title,area('note.'+key,state.notes[key]||'',2,'暂无记录'))+
                    row(check('锁定','lock.'+key,state.locked[key])+btn('note','保存','',`data-key="${key}"`)+btn('wipe','清除','plain',`data-key="${key}"`)))).join('');
        case 'orders':
            return heading('幕后干预','指令只交给玩家 AI。若玩家正在决策，提交会取消旧候选并立即重新生成。')+
                row(btn('nav','满足条件时再干预','','data-key="watch"'))+
                (restricted?'<p>群聊或多玩家可直接接管。限次交还需在单人单聊中使用。</p>':card('<strong>临时接管</strong><p>先暂停，再用酒馆输入框正常聊天。指定次数完成 3 秒后自动恢复托管，可能持续调用模型。停止可随时取消。</p>'+
                    row(select('loan',[[1,'我来 1 次'],[2,'我来 2 次'],[3,'我来 3 次'],[5,'我来 5 次']],1,'接管次数')+btn('lend','临时接管'))))+
                field('下一步想让主角怎么做？',area('order','',4,'例如，先打听船票的来历，别透露自己的身份。'))+
                row(select('duration',[['1','仅下一次行动'],['n','指定轮数'],['0','持续生效']],'1','有效期')+
                    textInput('life','3','','number','min="1" max="10000" aria-label="有效轮数" hidden')+btn('push','提交干预','main'))+
                '<h3>生效中的指令</h3>'+(state.orders.map(o=>card(`<span>${esc(o.body)}</span>${row((o.left===Infinity?'持续生效':'剩余 '+o.left+' 次行动')+btn('cancelOrder','取消','plain',`data-key="${esc(o.id)}"`))}`)).join('')||'<p>当前由玩家 AI 自主行动。</p>');
        case 'watch': {
            const list=cueList(st,anchors(f.chat));
            const editing=list.find(c=>c.id===ui.editCue);
            const kind=editing?.kind??'word',cmd=editing?.command??'';
            return heading('看到这里叫我','以下条件仅在当前聊天、当前视角生效。可以让鹈鹕暂停，也可以让它执行一次幕后指令。')+
                card(grid(field('判断方式',select('cueKind',Object.entries(cueKinds),kind,'判断方式'))+
                    field('命中时',select('cueAction',[['pause','暂停托管'],['order','干预下一次行动']],cmd?'order':'pause','触发动作')))+
                    field('条件',textInput('cueQuery',editing?.query,'例如，皇后驾到','text','maxlength="300"'))+
                    '<div id="pelican-cue-body" '+(cmd?'':'hidden')+'>'+field('命中后交给玩家的指令',area('cueCommand',cmd,3,'例如，先行礼，等对方提问'))+'</div>'+
                    row(check('每次命中都生效','cueRepeat',editing?.repeat)+btn('addCue',editing?'保存修改':'添加条件','main')+(editing?btn('cancelCue','取消'):''))
                    +'<p id="pelican-cue-help"></p>',true)+
                '<h3>当前规则 · '+list.length+'</h3>'+
                (list.map(c=>card(`<small>${cueKinds[c.kind]} · ${c.repeat?'重复':'一次'} · ${!c.enabled?'已关闭':c.count&&!c.repeat?'已完成':'已开启'} · 已触发 ${c.count} 次</small>
                    <b>${esc(c.kind==='every'?'每 '+c.query+' 轮':c.query)}</b>
                    <p>${c.command?'干预 · '+esc(c.command):'命中就暂停'}</p>`+
                    row([['switchCue',c.enabled?'关闭':'开启'],['editCue','编辑'],['removeCue','移除']].map(([act,title])=>btn(act,title,'','data-key="'+esc(c.id)+'"')).join('')))).join('')||
                    '<p>还没有条件。关键词会检查最新可读回复，剧情事件由玩家模型判断。</p>');
        }
        case 'limits': {
            const s=engine.stats;
            const meter=(title,n,max,label)=>'<div class="p-meter"><span>'+title+'</span><strong>'+esc(label)+' / '+(max||'不限')+'</strong><progress value="'+(max?Math.min(1,n/max):0)+'" max="1"></progress></div>';
            return heading('运行限额','填 0 表示不限。暂停或重试会保留计数。已开始的角色回复允许完成。')+
                card(meter('活动分钟',engine.elapsed/60000,cfg.maxMinutes,(engine.elapsed/60000).toFixed(1))+
                    meter('玩家请求',s.requests,cfg.maxRequests,s.requests)+
                    meter('玩家估算费用',s.cost,cfg.maxCost,s.priced?s.cost.toFixed(5):'暂无'),true)+
                grid(number('maxMinutes','最长运行分钟')+number('maxRequests','最多玩家请求')+
                    number('maxCost','玩家费用上限')+number('retries','格式重试 · 0～2 次'))+
                '<p>费用上限按 API 连接中两项单价估算。发起请求前按上下文和输出预算预留，缺少用量会暂停。角色端、连接测试及服务商的额外费用不计入。格式重试会消耗玩家请求。</p>'+
                row(btn('nav','设置模型单价','','data-key="api"')+btn('resetRun','重置本次计数'))+
                '<h3>需要你处理时</h3>'+row(check('提示音','sound',cfg.sound)+btn('notifications',cfg.desktop?'关闭桌面通知':'启用桌面通知')+btn('testAlert','测试提醒'))+
                '<p>提醒不会显示聊天正文。页面刷新后始终停止，可在同一标签页的运行控制中手动恢复有效断点。</p>'+
                row(check('启用桌面快捷键','shortcuts',cfg.shortcuts))+
                '<p>按住 Alt + Shift，再按 P 开始或暂停、N 单步、R 打开或关闭阅读、X 立即停止。输入文字或打开其他对话框时仅停止键有效。</p>';
        }
        case 'rules':
            return heading('玩家提示词','基础规则对所有聊天生效，人物设定和干预指令会在请求时自动合并。')+
                templates(cfg.prompts,ui.rules)+field('基础规则',area('rules',cfg.rules,12))+
                row(btn('resetRules','恢复默认规则')+btn('goPreview','查看最终提示'))+
                '<p>输出格式由扩展统一附加。模型只需提交行动和简短的状态更新，不需要返回推理过程。</p>';
        case 'review': {
            const answer=engine.candidate?.answer;
            const options=[{label:'玩家首选',action:answer?.action},...(answer?.alternatives??[])];
            const proposal=engine.candidate?.draft??answer?.action??'';
            return heading('确认本次行动'+(actor?.multi?' · '+esc(actor.name):''),esc(engine.reason))+
                (options.length>1?'<div class="p-options">'+options.map((it,i)=>btn('pick','<b>'+esc(it.label)+'</b><span>'+esc(it.action.slice(0,100))+'</span><small>'+esc(it.outlook||'')+'</small>',proposal===it.action?'chosen':'','data-index="'+i+'"')).join('')+'</div>':'')+
                field('可以在发送前直接修改',area('draft',proposal,6,'输入你希望发送的行动'))+
                row(btn('approve','确认发送','main')+btn('reroll','重新生成')+btn('take','真人接管'))+
                '<p>改写或选择其他方案会丢弃原候选的记忆和成长记录。预估只代表主角的判断。</p>';
        }
        case 'stats': {
            const s=engine.stats;
            const price=s.priced ? s.cost.toFixed(5) : '未估算';
            return heading('运行记录','只记录本页本段会话的计数和状态，不保存请求正文。')+
                grid([['完成回合',s.turns],['运行时长',seconds(engine.elapsed)],['玩家请求',s.requests],['平均玩家请求耗时',s.requests?(s.ms/s.requests/1000).toFixed(1)+' 秒':'—'],['输入 / 输出 Token',s.reported?s.input+' / '+s.output:'未返回'],['玩家费用估算',price]].map(([label,v])=>card(`${label}<b>${v}</b>`)).join(''))+
                `<p>已获得 ${s.reported} 次玩家用量，其中 ${s.priced} 次按请求时的单价估算。角色端费用另计。</p>`+
                '<h3>最近暂停</h3>'+(s.events.map(x=>`<p>${esc(x.time)}　${esc(x.reason)}</p>`).join('')||'<p>暂无异常或暂停。</p>');
        }
    }
}
