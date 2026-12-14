import { MODES, FIELDS, NOTES, RANGES, anchors, current, connection } from './model.js';

export const bird=`<svg viewBox="0 0 40 40" aria-hidden="true" fill="none"><rect width="40" height="40" rx="13" fill="#15564D"/><path d="M5 22C10 31 23 33 27 24L24 13C21 4 12 9 13 16Q17 12 19 16L20 22Q15 25 5 22Z" fill="#F2FBF8"/><path d="M14 15L35 18Q32 28 21 23L19 17Z" fill="#F8B976"/><path d="M6 22Q14 23 19 20Q18 28 6 22Z" fill="#77DFBE"/><circle cx="17.5" cy="12.8" r="1.55" fill="#17473C"/></svg>`;
export const tabs={run:['运行控制','play'],actor:['玩家设定','user'],api:['API 连接','plug'],context:['上下文','book-open'],notes:['个人记忆','bookmark'],orders:['幕后干预','sliders'],rules:['提示词','pen-nib'],stats:['运行记录','chart-line']};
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
const templates=(list,pos)=>row(select('template',list.map((it,i)=>[i,it.name]),pos,'模板')+btn('load','应用')+btn('save','覆盖')+btn('duplicate','另存为'))+
    row(btn('exportTpl','导出模板')+btn('importTpl','导入模板')+btn('removeTpl','删除','plain'));
export const seconds=n=>Math.floor(n/60000)+' 分 '+Math.floor(n%60000/1000)+' 秒';
export function view(tab,host,engine,ui) {
    const cfg=host.config(), st=host.story(), f=host.frame(), p=connection(cfg);
    const state=current(st,anchors(f.chat));
    const number=(name,label,placeholder='')=>field(label,textInput(name,cfg[name],placeholder,'number',
        `min="${RANGES[name][0]}" max="${RANGES[name][1]}" step="${['interval','priceIn','priceOut','temp','topP'].includes(name)?'any':'1'}"`));
    const choices=(key,map,desc,selected)=>`<div class="p-choice">${Object.entries(map).map(([id,title])=>btn('choose',`<b>${title}</b><small>${desc[id]}</small>`,id===selected?'chosen':'',`data-key="${key}" data-value="${id}" aria-pressed="${id===selected}"`)).join('')}</div>`;
    switch(tab) {
        case 'run':
            return heading('运行控制','先选本次的观看方式。点开始后，玩家和角色会交替发言。')+
                choices('mode',MODES,{auto:'连续观看，随时接管',step:'只看一个完整回合',review:'每次发送前由你确认',critical:'仅在重大决定前确认'},cfg.mode)+
                grid(number('rounds','自动轮数 · 0 为无限')+number('interval','回合间隔 · 秒')+number('min','行动最短字数（建议）')+number('max','行动最长字数（建议）')+number('timeout','玩家超时 · 秒')+check('玩家消息显示托管标识','badge',cfg.badge))+
                (cfg.mode==='critical'?field('请在这些选择前暂停',area('critical',cfg.critical,3))+'<p>由模型判断，可能误判。特别重要的场景建议使用半自动。</p>':'')+
                card(`<b>${esc(f.name||'玩家')} · ${st.view==='full'?'完整上下文':'玩家视角'}</b><p>${p?esc(p.name)+' / '+esc(p.model||'未选模型'):'跟随酒馆当前模型'} · ${cfg.rounds && cfg.mode!=='step' ?cfg.rounds+' 轮':cfg.mode==='step'?'单轮':'持续运行'}</p><p>通常每轮调用两次模型。继续时若末条为玩家消息，只补角色回复。</p>`,true)+
                row(btn('export','导出配置')+btn('import','导入配置')+btn('reset','恢复默认','plain'))+
                '<p>配置文件含当前玩家设定、模板与连接参数，不含凭据、记忆、幕后指令和聊天记录。</p>';
        case 'actor':
            return heading('玩家设定','这里的修改只影响当前聊天。可另存为模板，供其他聊天使用。')+
                card(`<strong>${esc(f.name||'玩家')}</strong> ${check('同步 Persona','sync',st.sync)}<p>${esc(st.sync ? f.persona?.slice(0,240)||'当前 Persona 尚无描述':'已关闭同步')}</p>`,true)+
                templates(cfg.characters,ui.actor)+
                grid(Object.entries(FIELDS).map(([k,label])=>field(label,k==='narration'?
                    select('actor.'+k,[...new Set(['第一人称 · 动作加对话','第三人称 · 动作加对话','纯对话','仅动作',st.actor[k]])].map(x=>[x,x]),st.actor[k],label)
                    :area('actor.'+k,st.actor[k],2,'可留空，沿用人设'))).join(''),true);
        case 'api': {
            let has=false;
            try {has=p && host.vault.get(p);} catch { /* incomplete address */ }
            return heading('玩家 AI 连接','只影响代你行动的 AI，角色仍使用酒馆原有的连接和预设。')+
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
                '<p>测试连接会发起一次短请求，可能产生费用。生成参数、预算、超时和单价按连接保存。</p>'+
                grid(number('temp','Temperature','沿用默认')+number('topP','Top P','沿用默认')+number('output','玩家最大输出 Token')+number('budget','上下文总预算 Token'))+
                '<h3>玩家费用估算</h3><p>单价按每百万 Token 计算，使用你填写的同一币种。留空不估算。</p>'+
                grid(number('priceIn','输入单价')+number('priceOut','输出单价'));
        }
        case 'context':
            return heading('上下文','每段聊天可选择独立的信息范围。两个视角使用各自的自动笔记。')+
                choices('view',{visible:'玩家视角',full:'完整上下文'},{visible:'只读可见剧情与玩家资料',full:'加入预设与已触发的世界资料'},st.view)+
                (st.view==='full'?card('完整模式可能把角色秘密、附件文字、预设和世界书发给玩家模型。酒馆预组装会跳过部分扩展处理，内容可能与角色正式请求不同。'):card('只取已加载且可读的聊天正文。公开的内心独白仍可能被读到。代码、折叠正文和嵌入界面不会被读取。'))+
                grid(number('count','近期最大消息数')+number('budget','总预算 Token（估算）'))+
                field('手动补充背景',area('background',st.background,4,'两种模式都会使用这段背景'))+
                row(btn('preview','预览下一次玩家提示','main'))+
                '<p>预算不足时优先保留近期剧情。预览不请求生成。</p><div class="p-copy" id="pelican-preview"></div>';
        case 'notes':
            return heading('个人记忆',`当前为${st.view==='full'?'完整上下文':'玩家视角'}。保存后与当前楼层绑定，锁定的项目不会被 AI 改写。`)+
                Object.entries(NOTES).map(([key,title])=>card(field(title,area('note.'+key,state.notes[key]||'',2,'暂无记录'))+
                    row(check('锁定','lock.'+key,state.locked[key])+btn('note','保存','',`data-key="${key}"`)+btn('wipe','清除','plain',`data-key="${key}"`)))).join('');
        case 'orders':
            return heading('幕后干预','指令只交给玩家 AI。若玩家正在决策，提交会取消旧候选并立即重新生成。')+
                field('下一步想让主角怎么做？',area('order','',4,'例如，先打听船票的来历，别透露自己的身份。'))+
                row(select('duration',[['1','仅下一次行动'],['n','指定轮数'],['0','持续生效']],'1','有效期')+
                    textInput('life','3','','number','min="1" max="10000" aria-label="有效轮数" hidden')+btn('push','提交干预','main'))+
                '<h3>生效中的指令</h3>'+(state.orders.map(o=>card(`<span>${esc(o.body)}</span>${row((o.left===Infinity?'持续生效':'剩余 '+o.left+' 次行动')+btn('cancelOrder','取消','plain',`data-key="${esc(o.id)}"`))}`)).join('')||'<p>当前由玩家 AI 自主行动。</p>');
        case 'rules':
            return heading('玩家提示词','基础规则对所有聊天生效，人物设定和干预指令会在请求时自动合并。')+
                templates(cfg.prompts,ui.rules)+field('基础规则',area('rules',cfg.rules,12))+
                row(btn('resetRules','恢复默认规则')+btn('goPreview','查看最终提示'))+
                '<p>输出格式由扩展统一附加。模型只需提交行动和简短的状态更新，不需要返回推理过程。</p>';
        case 'review':
            return heading('确认本次行动',esc(engine.reason))+field('可以在发送前直接修改',area('draft',engine.candidate?.draft??engine.candidate?.answer.action??'',8,'输入你希望发送的行动'))+
                row(btn('approve','确认发送','main')+btn('reroll','重新生成')+btn('take','真人接管'))+
                '<p>修改行动后本轮原候选的记忆更新将被丢弃。</p>';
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
