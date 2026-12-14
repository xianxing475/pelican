import { config, connection, selectConnection, tuning, TUNING, RULES, PROFILE, NEW, RANGES, editNote, addOrder, portable, readPortable, cleanTemplates } from './model.js';
import { phases } from './engine.js';
import { endpoint } from './api.js';
import { esc, btn, bird } from './views.js';
import { icon,modeBar,body,menu,results,helpLink } from './desk.js';
import { catalog,groupOf } from './guide.js';
import { studio } from './studio.js';
import { mountDock } from './dock.js';
import { addCue, removeCue } from './director.js';
import { allowNotifications } from './notifications.js';
import { filterSelector } from './prompt.js';
import { diagnosticPrompt, inspectSample } from './sample.js';
import { summarizeHabits, diaryText, preferences } from './journal.js';
import { anchors, current } from './model.js';
import { mountReader } from './reader.js';
import {assignPlayer,pickSeat,PRIMARY} from './cast.js';

function download(filename,json) {
    const documentText=typeof json==='string';
    const url=URL.createObjectURL(new Blob([documentText?json:JSON.stringify(json,null,2)],{type:documentText?'text/markdown;charset=utf-8':'application/json'}));
    const link=document.createElement('a');
    link.href=url;link.download=filename;link.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function el(tag,id,markup,parent) {
    const node=document.createElement(tag);
    node.id=id; node.innerHTML=markup; parent.append(node);return node;
}
export function mount(host,engine) {
    const {layout}=host;
    const ui={tab:layout.mode==='simple'?'home':'run',actor:0,rules:0,fold:layout.dock!=='float',idea:''};
    const form=document.querySelector('#send_form');
    const bar=el('div','pelican-bar',`
        <div class="p-status">${btn('fold',bird+'鹈鹕','plain','aria-label="展开或收起鹈鹕"')}
            <span class="p-dot"></span><span class="p-label" role="status"></span></div>
        <div class="p-controls"></div>
        ${btn('reader','<i class="fa-solid fa-book-open"></i>','plain','aria-label="小说阅读" title="小说阅读"')}
        ${btn('settings','<i class="fa-solid fa-gear"></i>','plain','aria-label="鹈鹕设置" title="鹈鹕设置"')}
        <div class="p-goal"></div><div class="p-why"></div>`,form);
    form.prepend(bar);
    const entry=el('div','pelican-entry',`<strong>${bird} 鹈鹕 Pelican</strong>${btn('settings','打开设置')}`,
        document.querySelector('#extensions_settings2')??document.querySelector('#extensions_settings'));
    const panel=el('dialog','pelican-panel',`
        <header><strong>${bird} 鹈鹕 <small>PELICAN</small></strong>
            <div class="p-modes"></div>
            ${btn('search',icon('magnifying-glass'),'plain','aria-label="搜索全部设置" aria-expanded="false" title="搜索全部设置"')}
            ${btn('close','×','plain pel-close','aria-label="关闭"')}</header>
        <div class="p-finder" hidden>
            <div class="p-search"><input type="search" data-field="search" placeholder="搜索设置，例如 人格、密钥、字数" aria-label="搜索设置" autocomplete="off" maxlength="80">
                ${btn('search','返回')}</div><div class="p-hits"></div></div>
        <div class="p-column"><nav aria-label="鹈鹕设置"></nav><div class="p-content"></div></div>
        <footer><div role="status" class="p-feedback"></div><div class="p-actions"></div></footer>`,document.body);
    panel.setAttribute('aria-label','鹈鹕玩家托管');
    const $=selector=>panel.querySelector(selector);
    const get=key=>$(`[data-field="${key}"]`);
    const file=el('input','pelican-import','',document.body);
    file.type='file';file.accept='application/json,.json';file.hidden=true;
    let fileKind='', test=null, lastCandidate=null, saveTimer, apiEpoch=0;
    const cfg=()=>host.config(), st=()=>host.story();
    const save=()=>host.saveSettings();
    const store=()=>{
        host.stage();
        clearTimeout(saveTimer);
        saveTimer=setTimeout(()=>host.persist(),180);
    };
    const reader=mountReader(host,engine,{page,save:store});
    const message=(value='',error=false)=>{
        $('.p-feedback').textContent=value;
        $('.p-feedback').classList.toggle('err',error);
    };
    const report=e=>{
        const msg=e.name==='Error'?e.message:'操作未完成，请检查连接、文件或浏览器权限';
        if (panel.open) message(msg,true);
        else globalThis.toastr?.warning(msg,'鹈鹕');
    };
    function cueFields() {
        const kind=get('cueKind').value;
        $('#pelican-cue-body').hidden=get('cueAction').value!=='order';
        get('cueQuery').placeholder=({word:'例如，皇后驾到',scene:'例如，主角第一次与皇后单独见面',every:'填写相隔的回合数，例如 5'})[kind];
        $('#pelican-cue-help').textContent=({
            word:'在本机查找最新可读回复中的文字。英文不区分大小写。添加后会检查当前最后一条回复。',
            scene:'在下一次玩家请求中判断剧情是否达成，可能误判。命中干预后会额外请求一次玩家以执行新指令。',
            every:'从添加规则后开始计算托管完成的回合。勾选重复可定期触发。'
        })[kind];
    }
    const dock=mountDock(host,bar,form);
    const plan=studio(host,engine,ui,{
        page,get,message,saveStory:store,update,dock,requireChat:chatRequired,pauseForSettings,
        button:act=>$('button[data-act="'+act+'"]'),
        pinned(){
            const pin=$('[data-act=pin]'),active=layout.favorites.includes(ui.tab);
            pin.classList.toggle('pinned',active);
            pin.setAttribute('aria-pressed',String(active));
            pin.innerHTML=icon('star')+(active?'已常用':'设为常用');
            message(active?'已添加到首页常用入口':'已从首页移除');
        }
    });
    function hideSearch() {
        $('.p-finder').hidden=true;
        $('.p-hits').replaceChildren();
        get('search').value='';
        $('.p-column').hidden=false;
        $('[data-act=search]').setAttribute('aria-expanded','false');
    }
    function search() {
        if (!$('.p-finder').hidden) return hideSearch();
        $('.p-finder').hidden=false;
        $('.p-column').hidden=true;
        $('.p-hits').innerHTML=results('',layout);
        $('[data-act=search]').setAttribute('aria-expanded','true');
        get('search').focus();
    }
    function locate(target) {
        if (!target) return;
        let field=target[0]==='@'?$('[data-act="'+target.slice(1)+'"]'):get(target);
        let note='';
        if (!field && target.startsWith('life.')) {field=get('life.enabled');note='先打开主角成长即可设置';}
        if (!field) {message('此项需要在对应聊天或开启相关功能后使用');return;}
        const details=field.closest('details');
        if (details) details.open=true;
        field.scrollIntoView({block:'center'});
        field.focus({preventScroll:true});
        field.classList.add('p-highlight');
        setTimeout(()=>field.classList.remove('p-highlight'),2100);
        if (note) message(note);
    }
    function explain() {
        for (const [page,,key,,help] of catalog) {
            if (page!==ui.tab || !help) continue;
            const field=get(key);
            if (!field) continue;
            field.title=help;
            const wrap=field.closest('label');
            if (wrap) {
                const tip=document.createElement('small');
                tip.className='p-tip';tip.textContent=help;
                tip.id='pelican-help-'+key;field.setAttribute('aria-describedby',tip.id);
                wrap.append(tip);
            }
        }
    }
    const scratch=new Map();
    const scratchField=/^(?:seat\..+|cue[A-Z].+|order|duration|life|loan|note\..+|lock\..+)$/;
    // Capture the pane's source, not the current view at blur time. A pending
    // draft is never copied onto a new turn or across perspectives or seats.
    const historyKey=()=>{
        const chain=host.stableChain();
        return chain.length+'-'+(chain.at(-1)??'');
    };
    const scratchKey=name=>name==='party'?name:[name,ui.seat,ui.view].join('|');
    function stash() {
        if (!panel.open) return;
        const items=[];
        for (const node of $('.p-content').querySelectorAll('[data-field]')) {
            const k=node.dataset.field;
            if (!scratchField.test(k)) continue;
            const value=node.type==='checkbox'?node.checked:node.value;
            items.push([k,value]);
        }
        if (items.length) scratch.set(scratchKey(ui.tab),{items,at:ui.at,editCue:ui.editCue});
    }
    function restore(name) {
        const id=scratchKey(name),draft=scratch.get(id);
        if (!draft) return;
        scratch.delete(id);
        if (name!=='party' && draft.at!==ui.at) return;
        if (name==='watch' && draft.editCue!==ui.editCue) return;
        for (const [key,value] of draft.items) {
            const node=get(key);
            if (!node) continue;
            if (node.type==='checkbox') node.checked=value; else node.value=value;
        }
        if (get('duration')) get('life').hidden=get('duration').value!=='n';
    }
    const landing=()=>layout.mode==='simple'?'home':'run';
    function page(name=ui.tab) {
        if ((name==='review' && !engine.candidate) || (name==='plan' && !ui.plan)) name=landing();
        if (name==='home' && layout.mode==='pro') name='run';
        const who=host.actor();
        if (ui.seat!==undefined && who.id!==ui.seat) {
            scratch.clear();ui.plan=null;ui.idea='';ui.editSeat=null;ui.editCue=null;ui.samples=null;
            if (name==='plan') name=landing();
        }
        if (name!=='party' && !scratch.has('party')) ui.editSeat=null;
        if (name==='review' && ui.tab!=='review' && ui.seat===who.id) stash();
        if (ui.view!==st().view) ui.editCue=null;
        ui.seat=who.id;ui.view=st().view;
        ui.at=['notes','watch','orders'].includes(name)?historyKey():null;
        $('header small').toggleAttribute('data-multi',!!who.multi);
        $('header small').textContent=who.multi?'当前 · '+who.name:'PELICAN';
        ui.tab=name;
        if (name!=='mind') ui.samples=null;
        apiEpoch++;test?.abort();test=null;plan.cancel();
        hideSearch();
        panel.dataset.layout=layout.mode;
        panel.dataset.page=name;
        $('.p-modes').innerHTML=modeBar(layout);
        ui.group=groupOf(name)?.id??'flow';
        $('nav').hidden=layout.mode==='simple';
        $('nav').innerHTML=layout.mode==='pro'?menu(ui):'';
        $('.p-content').innerHTML=body(host,engine,ui);
        restore(name);
        if (name==='watch') cueFields();
        explain();
        $('.p-content').scrollTop=0;
        message(({home:'通常每轮调用两次模型',review:'确认前不会发送',party:'编辑玩家后点保存',plan:'确认前保留当前设置',
            smart:'仅在点击生成后调用模型',plays:'预览不调用模型',orders:'提交后生效',notes:'每项单独保存',watch:'添加后生效',
            status:'仅展示已经发生的剧情'})[name]||'修改自动保存');
        if (!panel.open) panel.showModal();
        $('nav .selected')?.scrollIntoView({block:'nearest',inline:'nearest'});
        footer();
    }
    function close() {
        apiEpoch++;test?.abort();test=null;plan.cancel();hideSearch();panel.close();
        $('.p-content').replaceChildren();
    }
    function footer() {
        const live=!!engine.active;
        const start=engine.phase==='paused'?'继续':ui.tab==='home'?icon('play')+'开始演绎':'开始';
        const html=engine.candidate ? (ui.tab==='review'?'':btn('review','查看候选','main'))+btn('stop','停止','danger') :
            live ? btn('pause','暂停')+btn('stop','立即停止','danger') :
                ui.tab==='plan'?btn('nav','返回','','data-key="'+(ui.plan?.source||'plays')+'"')+btn('applyPlay','应用方案','main'):
                ui.tab==='smart'||ui.tab==='plays'?btn('nav','返回'+(layout.mode==='simple'?'首页':'运行控制'),'','data-key="'+landing()+'"'):
                btn('step','单步')+btn('start',start,'main');
        // Replacing a pressed submit button while a text field blurs loses its click.
        const actions=$('.p-actions');
        if (actions.dataset.html!==html) {actions.innerHTML=html;actions.dataset.html=html;}
    }
    function update() {
        const live=!!engine.active, candidate=engine.candidate;
        reader.refresh();
        const waiting=!!candidate || engine.phase==='paused';
        if (candidate || (waiting && !live) || (live && bar.dataset.tone!=='live')) ui.fold=false;
        bar.classList.toggle('folded',ui.fold);
        bar.dataset.tone=waiting?'wait':live?'live':'off';
        bar.querySelector('[data-act=fold]').setAttribute('aria-expanded',String(!ui.fold));
        const who=host.actor();
        bar.querySelector('.p-label').textContent=(who.multi?who.name+' · ':'')+phases[engine.phase]+(engine.stats.turns || live ? ' · 已完成 '+engine.stats.turns+' 轮':'');
        const goal=bar.querySelector('.p-goal');
        const actor=st().actor;
        goal.textContent=actor.task||actor.goal?'目标 · '+(actor.task||actor.goal):'';
        goal.hidden=!goal.textContent;
        const why=bar.querySelector('.p-why');
        why.innerHTML='<span>'+esc(engine.reason)+'</span>'+(!candidate?helpLink(engine.reason):'');
        why.hidden=!engine.reason || ['已暂停','已停止','已交还输入框'].includes(engine.reason);
        const controls=bar.querySelector('.p-controls');
        controls.innerHTML=(candidate?btn('review','确认','main'):live?btn('pause','暂停','main'):btn('start',waiting?'继续':'开始','main'))+
            btn('step','单步','',live||candidate?'disabled':'')+btn('orders','干预')+btn('take','接管')+btn('stop','停止','danger');
        dock.refresh(waiting);
        if (layout.guide && engine.stats.turns>0 && live) {
            layout.guide=false;host.saveLayout();$('.p-guide')?.remove();
        }
        if (candidate && candidate!==lastCandidate) page('review');
        else if (panel.open && ui.tab==='review' && !candidate) {ui.tab=landing();close();}
        lastCandidate=candidate;
        if (panel.open) {
            if (ui.seat!==who.id) {
                page();message('行动人已切换为 '+who.name);
            }
            footer();
            if (engine.reason && !candidate) message(engine.reason);
            if (ui.tab==='stats'||ui.tab==='status') $('.p-content').innerHTML=body(host,engine,ui);
        }
    }
    function changed() {
        reader.close();dock.hide();
        clearTimeout(saveTimer);
        if (panel.open) close();
        ui.fold=layout.dock!=='float';ui.tab=landing();ui.actor=0;ui.rules=0;ui.editCue=null;ui.editSeat=null;ui.samples=null;
        lastCandidate=null;ui.idea='';ui.plan=null;scratch.clear();update();
    }
    function pauseForSettings() {
        if (engine.running || engine.loan) engine.halt('设置已修改，请确认后继续');
    }
    function chatRequired() {if (!host.frame().id) throw new Error('请先打开一个聊天');}
    function editableParty() {
        chatRequired();
        if (engine.running || engine.loan || host.busyForPlayerEdit()) throw new Error('请先停止托管或接管，等待酒馆空闲后再调整玩家');
        return host.root().party;
    }
    function setting(e) {
        const node=e.target,k=node.dataset.field;
        if (!k || node.readOnly) return;
        const val=node.type==='checkbox'?node.checked:node.value;
        if (k==='search'||plan.change(k,val,node)||k.startsWith('seat.')) return;
        if (k.startsWith('party.')) {
            try {
                const party=editableParty();
                if (k==='party.enabled') {
                    if (val && !party.players.length) throw new Error('请先在下方添加一位玩家');
                    party.enabled=!!val;
                    pickSeat(party,PRIMARY,host.stableChain());
                } else if (k==='party.group' && host.frame().group) party.group=!!val;
                else if (k==='party.mode') {
                    const actor=host.actor();
                    party.mode=val==='fixed'?'fixed':'round';
                    pickSeat(party,actor.id,host.stableChain());
                }
                store();update();page('party');
            } catch(e) {page('party');throw e;}
            return;
        }
        if (k.startsWith('life.')) {
            chatRequired();
            if (k==='life.diary' && (!node.checkValidity() || val==='')) {
                node.value=st().life.diary;throw new Error('日记间隔需为 0～100 的整数');
            }
            pauseForSettings();
            const key=k.slice(5);
            st().life=preferences({...st().life,[key]:['diary','options'].includes(key)?Number(val):val});
            if (key==='learned') node.value=st().life.learned;
            store();if (key==='enabled') page('mind');
            message('主角设置已保存');return;
        }
        if (k==='cueKind' || k==='cueAction') {cueFields();return;}
        if (k.startsWith('cue')) return;
        if (k==='include' || k==='exclude') {
            chatRequired();
            try {node.value=filterSelector(val);} catch (err) {node.value=st()[k];throw err;}
            pauseForSettings();st()[k]=node.value;store();return;
        }
        if (k==='duration') {get('life').hidden=val!=='n';return;}
        if (k==='template') {ui[ui.tab]=Number(val);return;}
        if (k==='key' || k==='pass' || k==='draft' || k==='order' || k==='life' || /^(note|lock)\./.test(k)) return;
        if (k==='modelChoice') {get('api.model').value=val;return setting({target:get('api.model')});}
        const p=connection(cfg());
        if (k.startsWith('actor.') || ['sync','background'].includes(k)) {
            chatRequired(); pauseForSettings();
            if (k.startsWith('actor.')) st().actor[k.slice(6)]=val;
            else st()[k]=val;
            store();update();
        } else if (k.startsWith('api.') && p) {
            pauseForSettings();
            const key=k.slice(4);
            if (key==='url' && val!==p.url) {
                host.vault.lock(p);get('key').value='';get('pass').value='';
                $('#pelican-key-status').textContent='地址已更换，请重新输入密钥';
                try {p.url=val ? endpoint(val):'';} catch(e) {node.value=p.url;throw e;}
                node.value=p.url;
            } else p[key]=val.trim();
            save();
        } else if (Object.hasOwn(cfg(),k)) {
            let value=val;
            if (RANGES[k]) {
                value=val==='' && ['priceIn','priceOut','topP','temp'].includes(k)?'':Number(val);
                if (value!=='' && (val==='' || !node.checkValidity() || !Number.isFinite(value))) {
                    node.value=cfg()[k];throw new Error('数值超出范围，请输入 '+RANGES[k].join('～'));
                }
            }
            if (!['badge','shortcuts'].includes(k)) pauseForSettings();
            if (k==='connection') selectConnection(cfg(),value);
            else {
                cfg()[k]=value;
                if (TUNING.includes(k)) {
                    if (p) p.parameters=tuning(cfg());
                    else cfg().follow=tuning(cfg());
                }
            }
            save();
            if (k==='connection') page('api');
            if (k==='sound') host.prime();
            if (k==='badge') host.badges();
        }
        message('修改已保存');
    }
    panel.addEventListener('input',e=>{
        const key=e.target.dataset.field;
        if (key==='idea') ui.idea=e.target.value;
        if (key==='search') {
            $('.p-hits').innerHTML=results(e.target.value,layout);
            $('.p-hits').scrollTop=0;
        }
        if (key==='draft' && engine.candidate) engine.candidate.draft=e.target.value;
    });
    panel.addEventListener('change',e=>{try {setting(e);} catch(err){report(err);}});
    panel.addEventListener('cancel',e=>{e.preventDefault();if (!$('.p-finder').hidden) hideSearch(); else close();});
    panel.addEventListener('keydown',e=>{
        e.stopPropagation();
        if (e.key==='Enter' && !e.isComposing && e.target.dataset.field==='search') {
            e.preventDefault();$('.p-hits button')?.click();
        }
    });
    panel.addEventListener('keyup',e=>e.stopPropagation());
    async function apiAction(action,p) {
        if (engine.running || test) throw new Error('请先暂停并等待当前请求结束');
        const epoch=apiEpoch, controller=test=new AbortController();
        const timeout=setTimeout(()=>controller.abort(),cfg().timeout*1000);
        message('正在连接…');
        try {
            if (action==='models') {
                const names=await host.models(p,controller.signal);
                if (epoch!==apiEpoch) return;
                const opts=names.map(id=>`<option value="${esc(id)}">${esc(id)}</option>`).join('');
                $('#pelican-models').innerHTML=opts;
                $('#pelican-model-options').innerHTML=names.length?`<select aria-label="选择模型" data-field="modelChoice"><option disabled selected>选择模型</option>${opts}</select>`:'';
                message(names.length?'已获取 '+names.length+' 个模型':'服务未返回模型列表，请手动填写');
            } else if (action==='diagnostic') {
                const response=await host.player(cfg(),diagnosticPrompt(cfg()),controller.signal);
                if (epoch===apiEpoch) message(inspectSample(response));
            } else {
                const response=await host.player({...cfg(),output:64},[{role:'user',content:'Reply only with OK.'}],controller.signal);
                if (epoch===apiEpoch) message(response.raw?.trim()?'连接成功，已收到回复':'接口可达，未返回有效文本');
            }
        } catch(e) {if(epoch===apiEpoch) report(controller.signal.aborted?new Error('连接测试超时'):e);}
        finally {clearTimeout(timeout);if(test===controller)test=null;}
    }
    async function perform(action,node) {
        if (action==='fold') {
            ui.fold=!ui.fold;bar.classList.toggle('folded',ui.fold);
            node.setAttribute('aria-expanded',String(!ui.fold));return;
        }
        if (action==='settings') return page(layout.mode==='simple'?'home':ui.tab);
        if (action==='reader') {chatRequired();close();dock.hide();if (!reader.active) reader.open();return;}
        if (action==='search') return search();
        if (action==='layout') {
            const value=node.dataset.value;
            if (layout.mode===value) {hideSearch();return;}
            layout.mode=value;host.saveLayout();
            // Keep the editor mounted throughout a pending decision or setup request.
            if (['review','smart','plan'].includes(ui.tab)) {
                hideSearch();panel.dataset.layout=value;
                $('.p-modes').innerHTML=modeBar(layout);
                $('nav').hidden=value==='simple';$('nav').innerHTML=value==='pro'?menu(ui):'';
                footer();return;
            }
            stash();page(landing());
            return;
        }
        if (action==='group') {
            const group=node.dataset.group;
            ui.group=ui.group===group?'':group;
            $('nav').innerHTML=menu(ui);
            $('nav [data-group="'+group+'"]')?.focus({preventScroll:true});
            return;
        }
        if (action==='nav'||action==='result') {
            if (node.dataset.key==='reader') return perform('reader',node);
            page(node.dataset.key);locate(node.dataset.target);return;
        }
        if (action==='orders'||action==='review') return page(action);
        if (action==='close') return close();
        const handled=plan.handle(action,node);
        if (handled!==false) return handled;
        if (action==='start' || action==='step' || action==='resume') {
            if (cfg().min>cfg().max) throw new Error('最短字数应不大于最长字数');
            if (test || plan.busy) throw new Error('请等待当前请求结束');
            const book=st().openBook;
            host.prime();close();dock.hide();
            if (book && !reader.active) reader.open(true);
            if (action==='resume') engine.resume();
            else engine.start(action==='step');
            return;
        }
        if (action==='pause') return engine.halt('已暂停');
        if (action==='stop'||action==='take') {
            close();engine.halt(action==='take'?'已交还输入框':'已停止',true,true);
            if(action==='take') {reader.close();document.querySelector('#send_textarea')?.focus();}
            dock.hide();
            return;
        }
        if (action==='approve') {engine.approve(get('draft').value);return;}
        if (action==='reroll') {engine.reroll();return;}
        const p=connection(cfg()), key=node.dataset.key;
        const tab=ui.tab, isRule=tab==='rules';
        const list=isRule?cfg().prompts:cfg().characters;
        const selected=list[ui[tab]];
        const value=isRule?cfg().rules:{...st().actor};
        switch(action) {
            case 'switchSeat': {
                const party=editableParty();
                pickSeat(party,key,host.stableChain());
                ui.editSeat=null;store();update();page('party');
                message('下一轮行动人 · '+host.actor().name);break;
            }
            case 'cancelSeat':case 'editSeat':
                ui.editSeat=action==='editSeat'?key:null;page('party');
                if (ui.editSeat) get('seat.name')?.focus();
                break;
            case 'saveSeat': {
                editableParty();
                const profile=cfg().characters[Number(get('seat.template')?.value)];
                const name=get('seat.name').value;
                const link=get('seat.link').value;
                if (link && link!=='follow' && !cfg().profiles.some(p=>p.id===link)) throw new Error('请重新选择玩家连接');
                assignPlayer(host.root(),host.frame().name,{id:ui.editSeat,name,link,persona:get('seat.persona').value,actor:profile?.value},host.stableChain());
                ui.editSeat=null;
                store();update();page('party');message(host.root().party.enabled?'已保存玩家':'已保存，勾选「开启多玩家」后生效');break;
            }
            case 'deleteSeat': {
                const party=editableParty(), id=ui.editSeat;
                if (!party.players.some(x=>x.id===id)) break;
                if (!confirm('要移除该玩家并清除其单独保存的设置、指令和记忆吗？已发送的聊天内容会保留。')) break;
                party.players=party.players.filter(x=>x.id!==id);
                if (!party.players.length) party.enabled=false;
                pickSeat(party,PRIMARY,host.stableChain());
                ui.editSeat=null;store();update();page('party');message('已移除玩家');break;
            }
            case 'fork': {
                const [i,hash]=get('forkAt').value.split('.');
                const index=get('forkProfile').value;
                if (!confirm('会新建一份酒馆聊天，保留原聊天。继续吗？')) break;
                await host.branchTo(Number(i),hash,index==='same'?null:cfg().characters[Number(index)]);
                page('branches');message('已进入新分支。选择单步可开始试演');break;
            }
            case 'openChat':await host.returnToChat(key);break;
            case 'lend':
                host.lend(Number(get('loan').value));
                close();reader.close();document.getElementById('send_textarea')?.focus();break;
            case 'pick': {
                const candidate=engine.candidate;
                const i=Number(node.dataset.index);
                const option=i===0?candidate.answer:candidate.answer.alternatives[i-1];
                if (option) {candidate.draft=option.action;page('review');}
                break;
            }
            case 'samples': {
                chatRequired();
                const f=host.frame();
                ui.samples=host.rows(f,500).filter(r=>r.player && !f.chat[r.i]?.extra?.pelican).slice(-25);
                page('mind');
                if (!ui.samples.length) message('没有找到已加载的本人发言');
                else get('example.0').scrollIntoView({block:'nearest'});
                break;
            }
            case 'learn':case 'feedback': {
                chatRequired();
                const field=get('life.learned');
                const summary=action==='learn'?summarizeHabits(ui.samples.filter((_,i)=>get('example.'+i).checked)):
                    prompt('希望主角下次怎样做？','')?.trim();
                if (!summary) break;
                field.value=(action==='learn'?'':field.value+'\n')+summary;
                field.focus();field.scrollIntoView({block:'center'});
                message('请检查概括，确认后点保存习惯');break;
            }
            case 'saveHabits':setting({target:get('life.learned')});break;
            case 'exportDiary': {
                const pages=current(st(),anchors(host.frame().chat)).life.pages;
                if (pages.length) download('Pelican-私人日记.md',diaryText(pages));
                break;
            }
            case 'locate':close();reader.close();await host.locate(Number(node.dataset.index));break;
            case 'bindCard':case 'unbindCard':
                chatRequired();pauseForSettings();
                host.bindCard(action==='bindCard');page('actor');message(action==='bindCard'?'角色卡方案已保存':'已恢复默认连接');break;
            case 'resetRun':
                if (engine.running) throw new Error('请先暂停托管');
                if (confirm('清除本次运行计数和断点？聊天和记忆保留。')) {engine.reset();page(tab);}
                break;
            case 'notifications':
                if (!cfg().desktop) await allowNotifications();
                cfg().desktop=!cfg().desktop;save();page('limits');break;
            case 'testAlert':
                if (!cfg().desktop && !cfg().sound) throw new Error('请先开启一种提醒');
                host.prime();host.alert('paused');message('已尝试发送提醒');break;
            case 'cancelCue':case 'editCue':
                ui.editCue=action==='cancelCue'?null:key;page('watch');break;
            case 'switchCue':case 'removeCue':{
                chatRequired();pauseForSettings();
                const cue=st().cues.find(c=>c.id===key);
                if (!cue) throw new Error('规则不存在');
                if (action==='removeCue') removeCue(st(),key);
                else cue.enabled=!cue.enabled;
                ui.editCue=null;store();page(tab);break;
            }
            case 'addCue': {
                chatRequired();pauseForSettings();
                const old=ui.editCue;
                addCue(st(),host.stableChain(),{kind:get('cueKind').value,action:get('cueAction').value,
                    query:get('cueQuery').value,command:get('cueCommand').value,repeat:get('cueRepeat').checked});
                if (old) removeCue(st(),old);
                ui.editCue=null;store();page(tab);message('已从当前剧情开始判断');break;
            }
            case 'choose':
                if (node.dataset.value===(key==='view'?st().view:cfg().mode)) break;
                pauseForSettings();
                if (key==='view') {chatRequired();st().view=node.dataset.value;store();}
                else {cfg().mode=node.dataset.value;save();}
                page(tab);break;
            case 'load':
                pauseForSettings();
                if (isRule) {cfg().rules=selected.value;save();}
                else {chatRequired();st().actor={...selected.value};store();}
                page(tab);break;
            case 'save':
                if (!confirm('覆盖模板「'+selected.name+'」？')) break;
                selected.value=value;save();message('已覆盖模板');break;
            case 'duplicate': {
                const name=prompt('新模板名称',selected.name+' 副本')?.trim();
                if (!name) break;
                list.push({name:name.slice(0,80),value});ui[tab]=list.length-1;
                save();page(tab);break;
            }
            case 'removeTpl':
                if (list.length===1) throw new Error('请至少保留一个模板');
                if (confirm('删除当前模板？')) {list.splice(ui[tab],1);ui[tab]=0;save();page(tab);}
                break;
            case 'exportTpl':download('Pelican-'+selected.name+'.json',{format:'pelican/'+tab,template:selected});break;
            case 'export':download('Pelican-设置.json',portable(cfg(),st()));break;
            case 'import':case 'importTpl':fileKind=action==='import'?'all':tab;file.value='';file.click();break;
            case 'resetRules':pauseForSettings();cfg().rules=RULES;save();page('rules');break;
            case 'reset':
                if (confirm('恢复默认运行参数和内置模板？保留连接、当前聊天人设及个人笔记。')) {
                    pauseForSettings();const next=config({profiles:cfg().profiles});
                    host.saveSettings(next);ui.actor=0;ui.rules=0;page('run');host.badges();
                }
                break;
            case 'newApi': {
                const name=prompt('给这套独立连接起个名字',PROFILE.name)?.trim();
                if (!name) break;
                pauseForSettings();
                const id=NEW();
                cfg().profiles.push({...PROFILE,id,name,parameters:tuning()});selectConnection(cfg(),id);save();page('api');break;
            }
            case 'delApi':
                if (confirm('删除这套连接和本机已保存的密钥？')) {
                    pauseForSettings();await host.vault.forget(p);
                    if (cfg().connection===p.id) selectConnection(cfg(),'follow');
                    cfg().profiles=cfg().profiles.filter(q=>q.id!==p.id);
                    save();page('api');
                }
                break;
            case 'reveal':{
                const field=get('key');
                if (field.type==='password' && !field.value) field.value=host.vault.get(p);
                field.type=field.type==='password'?'text':'password';
                node.textContent=field.type==='text'?'隐藏':'显示';break;
            }
            case 'useKey':case 'seal':case 'unlock':case 'lock':case 'forget': {
                pauseForSettings();
                if (action==='forget' && !confirm('清除本页和本机保存的这把密钥？')) break;
                const pass=get('pass')?.value;
                if ((action==='useKey'||action==='seal') && (get('key').value || action==='useKey')) host.vault.set(p,get('key').value);
                if (get('pass')) get('pass').value='';
                get('key').value='';get('key').type='password';
                if (action==='seal') await host.vault.save({...p},pass);
                if (action==='unlock') await host.vault.unlock({...p},pass);
                if (action==='lock') host.vault.lock(p);
                if (action==='forget') await host.vault.forget(p);
                if (panel.open && ui.tab==='api' && connection(cfg())===p) {
                    page('api');message(({useKey:'仅本页使用',seal:'已加密保存在当前浏览器',unlock:'已解锁',lock:'已锁定',forget:'已清除'})[action]);
                }
                break;
            }
            case 'models':case 'test':case 'diagnostic':await apiAction(action,p);break;
            case 'preview':case 'goPreview': {
                if (action==='goPreview') page('context');
                const target=$('#pelican-preview');target.textContent='正在整理…';
                try {target.textContent=(await engine.preview()).map(m=>m.role.toUpperCase()+'\n'+m.content).join('\n\n');}
                catch (e) {target.textContent='';throw e;}
                break;
            }
            case 'note':case 'wipe':
                chatRequired();
                if (ui.view!==st().view || ui.seat!==host.actor().id || ui.at!==historyKey()) {
                    page('notes');throw new Error('剧情或视角已变化，已重新载入笔记，请核对后再保存');
                }
                pauseForSettings();
                editNote(st(),host.stableChain(),key,action==='wipe'?'':get('note.'+key).value,action!=='wipe' && get('lock.'+key).checked);
                store();page(tab);message('当前楼层的笔记已更新');break;
            case 'push':{
                chatRequired();
                const n=get('duration').value;
                if (n==='n' && (!get('life').value || !get('life').checkValidity())) throw new Error('请输入 1～10000 轮');
                addOrder(st(),host.stableChain(),get('order').value,n==='n'?Number(get('life').value):Number(n));
                store();close();engine.intervene();update();break;
            }
            case 'cancelOrder':
                st().orders=st().orders.filter(o=>o.id!==key);store();page('orders');engine.intervene();break;
        }
    }
    for (const surface of [entry,panel,bar]) surface.addEventListener('click',event=>{
        const node=event.target.closest('button[data-act]');
        if (node) {event.preventDefault();event.stopPropagation();perform(node.dataset.act,node).catch(report);}
    });
    window.addEventListener('keydown',event=>{
        if (!cfg().shortcuts || !event.isTrusted || event.defaultPrevented || event.repeat || event.isComposing ||
            !event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) return;
        const code=event.code;
        if (code!=='KeyX' && (event.target.closest?.('input,textarea,select,[contenteditable=true]') ||
            document.querySelector('dialog[open]:not(#pelican-book)') || engine.loan || !host.frame().id)) return;
        const action={KeyP:engine.active?'pause':engine.candidate?'review':'start',KeyN:'step',KeyX:'stop',KeyR:'reader'}[code];
        if (!action || (action==='step' && engine.running) || (action==='stop' && !engine.running && !engine.loan)) return;
        event.preventDefault();event.stopImmediatePropagation();
        if (action==='reader' && reader.active) reader.close();
        else perform(action).catch(report);
    },true);
    file.addEventListener('change',async()=>{
        try {
            const item=file.files[0]; if(!item) return;
            if (item.size>2e6) throw new Error('文件超过 2 MB');
            const data=JSON.parse((await item.text()).replace(/^\uFEFF/,''));
            if (!panel.open) return;
            if (fileKind==='all') {
                const parsed=readPortable(data);
                if (!confirm('导入会替换运行设置和模板，合并独立连接，再切回跟随酒馆。已有笔记保留。')) return;
                const existing=cfg().profiles;
                parsed.cfg.profiles=[...existing,...parsed.cfg.profiles.filter(q=>
                    !existing.some(old=>old.url===q.url && old.model===q.model && old.name===q.name))];
                pauseForSettings(); host.saveSettings(parsed.cfg);ui.actor=0;ui.rules=0;
                if (host.frame().id) {st().actor=parsed.actor;store();}
                page('run');host.badges();
            } else {
                const rules=fileKind==='rules', list=rules?cfg().prompts:cfg().characters;
                const [template]=cleanTemplates([data.template],rules);
                if (!template || data.format!=='pelican/'+fileKind) throw new Error('模板类型不匹配');
                list.push(template);ui[fileKind]=list.length-1;save();page(fileKind);
            }
            message('导入成功');
        } catch(e){report(e);}
    });
    return {update,changed};
}
