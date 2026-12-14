import { config, connection, selectConnection, tuning, TUNING, RULES, PROFILE, NEW, RANGES, editNote, addOrder, portable, readPortable, cleanTemplates } from './model.js';
import { phases } from './engine.js';
import { endpoint } from './api.js';
import { esc, btn, bird, tabs, view } from './views.js';

function download(filename,json) {
    const url=URL.createObjectURL(new Blob([JSON.stringify(json,null,2)],{type:'application/json'}));
    const link=document.createElement('a');
    link.href=url;link.download=filename;link.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function el(tag,id,markup,parent) {
    const node=document.createElement(tag);
    node.id=id; node.innerHTML=markup; parent.append(node);return node;
}
export function mount(host,engine) {
    const ui={tab:'run',actor:0,rules:0,fold:true};
    const form=document.querySelector('#send_form');
    const bar=el('div','pelican-bar',`
        <div class="p-status">${btn('fold',bird+'鹈鹕','plain','aria-label="展开或收起鹈鹕"')}
            <span class="p-dot"></span><span class="p-label" role="status"></span></div>
        <div class="p-controls"></div>
        ${btn('settings','<i class="fa-solid fa-gear"></i>','plain','aria-label="鹈鹕设置" title="鹈鹕设置"')}
        <div class="p-why"></div>`,form);
    form.prepend(bar);
    const entry=el('div','pelican-entry',`<strong>${bird} 鹈鹕 Pelican</strong>${btn('settings','打开设置')}`,
        document.querySelector('#extensions_settings2')??document.querySelector('#extensions_settings'));
    const panel=el('dialog','pelican-panel',`
        <header><strong>${bird} 鹈鹕 <small>PELICAN</small></strong>${btn('close','×','plain pel-close','aria-label="关闭"')}</header>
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
    const message=(value='',error=false)=>{
        $('.p-feedback').textContent=value;
        $('.p-feedback').classList.toggle('err',error);
    };
    const report=e=>{
        const msg=e.name==='Error'?e.message:'操作未完成，请检查连接、文件或浏览器权限';
        if (panel.open) message(msg,true);
        else globalThis.toastr?.warning(msg,'鹈鹕');
    };
    function page(name=ui.tab) {
        if (name==='review' && !engine.candidate) name='run';
        ui.tab=name;
        apiEpoch++;test?.abort();test=null;
        $('nav').innerHTML=Object.entries(tabs).map(([key,[label,icon]])=>
            btn('nav',`<i class="fa-solid fa-${icon}"></i>${label}`,name===key?'selected':'',`data-key="${key}"`)).join('');
        $('.p-content').innerHTML=view(name,host,engine,ui);
        $('.p-content').scrollTop=0;
        message(name==='review'?'确认前不会发送':'修改自动保存');
        if (!panel.open) panel.showModal();
        $('nav .selected')?.scrollIntoView({block:'nearest',inline:'nearest'});
        footer();
    }
    function close() {
        apiEpoch++;test?.abort();test=null;panel.close();
        $('.p-content').replaceChildren();
    }
    function footer() {
        const live=!!engine.active;
        $('.p-actions').innerHTML=engine.candidate ? (ui.tab==='review'?'':btn('review','查看候选','main'))+btn('stop','停止','danger') :
            live ? btn('pause','暂停')+btn('stop','立即停止','danger') :
                btn('step','单步')+btn('start',engine.phase==='paused'?'继续':'开始','main');
    }
    function update() {
        const live=!!engine.active, candidate=engine.candidate;
        const waiting=!!candidate || engine.phase==='paused';
        if (candidate || (waiting && !live) || (live && bar.dataset.tone!=='live')) ui.fold=false;
        bar.classList.toggle('folded',ui.fold);
        bar.dataset.tone=waiting?'wait':live?'live':'off';
        bar.querySelector('[data-act=fold]').setAttribute('aria-expanded',String(!ui.fold));
        bar.querySelector('.p-label').textContent=phases[engine.phase]+(engine.stats.turns || live ? ' · 已完成 '+engine.stats.turns+' 轮':'');
        bar.querySelector('.p-why').textContent=engine.reason;
        bar.querySelector('.p-why').hidden=!engine.reason || ['已暂停','已停止','已交还输入框'].includes(engine.reason);
        const controls=bar.querySelector('.p-controls');
        controls.innerHTML=(candidate?btn('review','确认','main'):live?btn('pause','暂停','main'):btn('start',waiting?'继续':'开始','main'))+
            btn('step','单步','',live||candidate?'disabled':'')+btn('orders','干预')+btn('take','接管')+btn('stop','停止','danger');
        if (candidate && candidate!==lastCandidate) page('review');
        else if (panel.open && ui.tab==='review' && !candidate) {ui.tab='run';close();}
        lastCandidate=candidate;
        if (panel.open) {
            footer();
            if (engine.reason && !candidate) message(engine.reason);
            if (ui.tab==='stats') $('.p-content').innerHTML=view('stats',host,engine,ui);
        }
    }
    function changed() {
        clearTimeout(saveTimer);
        if (panel.open) close();
        ui.fold=true;ui.tab='run';ui.actor=0;ui.rules=0;update();
    }
    function pauseForSettings() {
        if (engine.running) engine.halt('设置已修改，请确认后继续');
    }
    function chatRequired() {if (!host.frame().id) throw new Error('请先打开单人角色聊天');}
    function setting(e) {
        const node=e.target,k=node.dataset.field;
        if (!k || node.readOnly) return;
        const val=node.type==='checkbox'?node.checked:node.value;
        if (k==='duration') {get('life').hidden=val!=='n';return;}
        if (k==='template') {ui[ui.tab]=Number(val);return;}
        if (k==='key' || k==='pass' || k==='draft' || k==='order' || k==='life' || /^(note|lock)\./.test(k)) return;
        if (k==='modelChoice') {get('api.model').value=val;return setting({target:get('api.model')});}
        const p=connection(cfg());
        if (k.startsWith('actor.') || ['sync','background'].includes(k)) {
            chatRequired(); pauseForSettings();
            if (k.startsWith('actor.')) st().actor[k.slice(6)]=val;
            else st()[k]=val;
            store();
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
            if (k!=='badge') pauseForSettings();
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
            if (k==='badge') host.badges();
        }
        message('修改已保存');
    }
    panel.addEventListener('input',e=>{
        if (e.target.dataset.field==='draft' && engine.candidate) engine.candidate.draft=e.target.value;
    });
    panel.addEventListener('change',e=>{try {setting(e);} catch(err){report(err);}});
    panel.addEventListener('cancel',e=>{e.preventDefault();close();});
    panel.addEventListener('keydown',e=>e.stopPropagation());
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
        if (action==='settings') return page(ui.tab);
        if (action==='nav') return page(node.dataset.key);
        if (action==='orders'||action==='review') return page(action);
        if (action==='close') return close();
        if (action==='start' || action==='step') {
            if (cfg().min>cfg().max) throw new Error('最短字数应不大于最长字数');
            if (test) throw new Error('请等待连接测试结束');
            close(); engine.start(action==='step');return;
        }
        if (action==='pause') return engine.halt('已暂停');
        if (action==='stop'||action==='take') {
            close();engine.halt(action==='take'?'已交还输入框':'已停止',true,true);
            if(action==='take') document.querySelector('#send_textarea')?.focus();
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
            case 'choose':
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
            case 'models':case 'test':await apiAction(action,p);break;
            case 'preview':case 'goPreview': {
                if (action==='goPreview') page('context');
                const target=$('#pelican-preview');target.textContent='正在整理…';
                try {target.textContent=(await engine.preview()).map(m=>m.role.toUpperCase()+'\n'+m.content).join('\n\n');}
                catch (e) {target.textContent='';throw e;}
                break;
            }
            case 'note':case 'wipe':
                chatRequired();pauseForSettings();
                editNote(st(),host.stableChain(),key,action==='wipe'?'':get('note.'+key).value,action!=='wipe' && get('lock.'+key).checked);
                store();page(tab);message('当前楼层的笔记已更新');break;
            case 'push':{
                chatRequired();
                const n=get('duration').value;
                if (n==='n' && (!get('life').value || !get('life').checkValidity())) throw new Error('请输入 1～10000 轮');
                addOrder(st(),host.stableChain(),get('order').value,n==='n'?Number(get('life').value):Number(n));
                store();close();engine.intervene();break;
            }
            case 'cancelOrder':
                st().orders=st().orders.filter(o=>o.id!==key);store();page('orders');engine.intervene();break;
        }
    }
    for (const surface of [entry,panel,bar]) surface.addEventListener('click',event=>{
        const node=event.target.closest('button[data-act]');
        if (node) {event.preventDefault();event.stopPropagation();perform(node.dataset.act,node).catch(report);}
    });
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
