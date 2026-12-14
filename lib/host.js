import { ID, config, connection, story, anchors } from './model.js';
import { history, reference } from './prompt.js';
import { endpoint, listModels, request, Vault } from './api.js';
import { sleep } from './engine.js';

// Keep dependencies on the versioned SillyTavern frontend here.
const ctx=()=>globalThis.SillyTavern.getContext();
const input=()=>document.getElementById('send_textarea');
const hasDraft=()=>!!(input()?.value || document.getElementById('file_form_input')?.files.length ||
    document.querySelector('#chat .edit_textarea'));
const stopVisible=()=>!!document.getElementById('mes_stop')?.getClientRects().length;
export async function hostAdapter() {
    const [core,oai,tc,user]=await Promise.all([
        import('/script.js'),import('/scripts/openai.js'),import('/scripts/textgen-settings.js'),import('/scripts/user.js'),
    ]);
    const vault=new Vault(user.getCurrentUserHandle());
    const approved=new Set();
    const {eventSource:bus,eventTypes:events}=ctx();
    let cfg=config(ctx().extensionSettings[ID]);
    let record, metadata, owner=null, engine, assembling=false;
    const listen=(event,fn)=>{
        if (!events[event]) return ()=>{};
        bus.on(events[event],fn);
        return ()=>bus.removeListener(events[event],fn);
    };
    function frame() {
        const c=ctx();
        const character=c.characters[c.characterId];
        return {
            id:c.groupId || !character || !c.chatId ? '' : JSON.stringify([character.avatar,c.chatId]),
            chat:c.chat, name:c.name1, personaId:core.user_avatar, persona:c.powerUserSettings.persona_description??'',
            connectionId:c.mainApi==='openai' ? JSON.stringify([c.chatCompletionSettings.custom_url,c.chatCompletionSettings.reverse_proxy]) :
                c.mainApi==='textgenerationwebui' ? JSON.stringify([c.textCompletionSettings.type,tc.getTextGenModel(),tc.getTextGenServer()]) : '',
            api:c.mainApi+'|'+(c.mainApi==='openai'? c.chatCompletionSettings.chat_completion_source+'|'+c.getChatCompletionModel() : c.onlineStatus),
        };
    }
    function data() {
        const current=ctx().chatMetadata;
        if (current!==metadata || !record) {
            metadata=current; record=story(current?.[ID]);
        }
        return record;
    }
    function saveSettings(next=cfg) {
        cfg=next;
        ctx().extensionSettings[ID]=cfg;
        ctx().saveSettingsDebounced();
    }
    function stage() {
        if (!frame().id || metadata!==ctx().chatMetadata || !record) return false;
        metadata[ID]=record;
        return true;
    }
    function stableChain() {
        const f=frame();
        return anchors(owner && owner.id===f.id ? f.chat.slice(0,owner.start) : f.chat);
    }
    async function persist() {
        if (!stage() || owner) return;
        await ctx().saveMetadata();
    }
    function check(f,preview=false) {
        if (!f.id) throw new Error('请先打开一个单人角色聊天');
        if (!f.chat.length) throw new Error('请先完成开场');
        if (!preview && ctx().onlineStatus==='no_connection') throw new Error('角色 API 尚未连接');
        if (hasDraft()) throw new Error('检测到草稿、附件或消息编辑，已保留原内容');
        if (!input() || !core.sendMessageAsUser || !core.setSendButtonState) throw new Error('缺少酒馆 1.18.0 的原生发送接口');
    }
    function busy() {
        return assembling || core.isGenerating() || core.isChatSaving || stopVisible();
    }
    async function authorize(settings) {
        const p=connection(settings);
        if (!p) return;
        const url=endpoint(p.url);
        const key=JSON.stringify([frame().id,p.id,url,data().view]);
        if (approved.has(key)) return;
        const extra=data().view==='full' ? '完整上下文可能含隐藏角色资料、预设、世界书、附件文字及其他提示内容。' : '包含玩家设定、个人笔记和可读剧情。';
        if (!window.confirm(`将玩家输入发送到 ${url}\n${extra}\n请确认信任这个服务。`)) throw new Error('已取消外发');
        approved.add(key);
    }
    async function exclusive(start) {
        if (!navigator.locks?.request || !frame().id) return start();
        const key=ID+'-'+user.getCurrentUserHandle()+'-'+frame().id;
        return navigator.locks.request(key,{ifAvailable:true},async lock=>{
            if (!lock) throw new Error('另一个标签页正在托管这段聊天。请先在那里停止，再重新载入本页');
            return start();
        });
    }
    async function full() {
        if (busy()) throw new Error('请等待酒馆空闲后再读取完整提示');
        const id=frame().id;
        let result='', attempts=0, conflict=false;
        const start=listen('GENERATION_STARTED',(_type,_args,dry)=>{
            if (!dry || ++attempts>1) conflict=true;
        });
        const after=listen('GENERATE_AFTER_DATA',(payload,dry)=>{
            if (dry && attempts===1 && !conflict && id===frame().id) result=reference(payload.prompt??payload.input);
        });
        assembling=true;
        try {
            await ctx().generate('normal',{automatic_trigger:true},true);
            if (conflict || id!==frame().id) throw new Error();
            return result;
        } catch {throw new Error('酒馆预组装未完成或发生竞争，请检查预设再试');}
        finally {start();after();assembling=false;}
    }
    async function follow(c,s,messages) {
        if (c.mainApi==='openai') {
            const copy={...c.chatCompletionSettings,openai_max_tokens:s.output,stream_openai:false,request_images:false,enable_web_search:false};
            const result=await oai.createGenerationParameters(copy,c.getChatCompletionModel(),'quiet',messages);
            return result.generate_data;
        }
        const settings=c.textCompletionSettings;
        const formatted=c.powerUserSettings.instruct?.enabled
            ? c.TextCompletionService.constructPrompt(messages,c.powerUserSettings.instruct)
            : messages.map(m=>m.content).join('\n\n');
        return tc.createTextGenGenerationData(settings,tc.getTextGenModel(settings),formatted,s.output);
    }
    function player(settings,messages,signal) {
        return request(ctx(),settings,messages,vault,follow,signal);
    }
    async function send(action) {
        if (busy() || hasDraft()) throw new Error('检测到消息编辑或其他生成，请检查聊天');
        // Match the lock held during an ordinary send, including tokenization and native chat save.
        core.setSendButtonState(true);
        try { return await core.sendMessageAsUser(action,''); }
        catch {throw new Error('原生发送失败，请检查最后一条消息后继续');}
        finally {core.setSendButtonState(false);}
    }
    async function role(kind='normal') {
        const c=ctx(), f=frame(), box=input();
        check(f);
        const ticket={id:f.id,start:f.chat.length-(kind==='continue'?1:0),stopped:false,received:false,
            started:false,canAbort:false,cancelRequested:false};
        owner=ticket;
        const before=box.readOnly;
        // Generate consumes the input field even when automatic_trigger is set. Protect its short startup window.
        box.readOnly=true;
        let restored=false;
        const unlock=()=>{if (!restored) {box.readOnly=before;restored=true;}};
        const ready=listen('GENERATE_AFTER_DATA',(_,dry)=>{if(!dry) unlock();});
        const received=listen('CHARACTER_MESSAGE_RENDERED',(i,type)=>{
            if (i>=ticket.start && type!=='first_message') ticket.received=true;
        });
        try {
            const result=await c.generate(kind,{automatic_trigger:true});
            unlock();
            ticket.finished=!!result && ticket.received;
            const deadline=Date.now()+300000;
            // Native auto-continue can begin a second generation before the first resolves.
            do {
                await sleep(140);
                if (ticket.stopped || frame().id!==f.id) return false;
                if (Date.now()>deadline) throw new Error();
            } while (busy());
            return Boolean(result && ticket.received && !ticket.stopped && !ctx().streamingProcessor?.isStopped);
        } catch {throw new Error('角色生成失败。继续时只补角色回复，请先检查连接');}
        finally {ready();received();unlock();if (owner===ticket) owner=null;}
    }
    function stopRole() {
        if (owner && owner.id===frame().id && !owner.stopped) {
            if (owner.finished && !core.isGenerating() && !stopVisible()) return;
            owner.stopped=true;
            owner.cancelRequested=true;
            if (owner.canAbort) ctx().stopGeneration();
        }
    }
    function badge(i) {
        const target=document.querySelector(`#chat .mes[mesid="${i}"] .ch_name`);
        if (!target) return;
        target.querySelector('.pelican-badge')?.remove();
        if (cfg.badge && ctx().chat[i]?.is_user && ctx().chat[i]?.extra?.pelican) {
            const tag=document.createElement('span');
            tag.className='pelican-badge';tag.textContent='托管';target.append(tag);
        }
    }
    function badges() {
        document.querySelectorAll('#chat .mes[mesid]').forEach(m=>badge(Number(m.getAttribute('mesid'))));
    }
    function bind(e,refresh) {
        engine=e;
        const changed=()=>{
            record=null;metadata=null;
            engine.changed();
            refresh();
            setTimeout(badges,0);
        };
        for (const event of ['CHAT_CHANGED','CHAT_RENAMED','PERSONA_CHANGED','PERSONA_UPDATED']) listen(event,changed);
        const pause=reason=>{if (engine.running) engine.halt(reason);};
        for (const event of ['MESSAGE_DELETED','MESSAGE_EDITED','MESSAGE_SWIPED','MESSAGE_SWIPE_DELETED','CHARACTER_FIRST_MESSAGE_SELECTED']) {
            listen(event,()=>{
                if (engine.active) engine.active.edited=true;
                pause('历史消息改变，请确认后继续');badges();
            });
        }
        for (const event of ['MAIN_API_CHANGED','CHATCOMPLETION_MODEL_CHANGED','CHATCOMPLETION_SOURCE_CHANGED','CONNECTION_PROFILE_LOADED']) {
            listen(event,()=>pause('角色连接改变，已暂停'));
        }
        listen('GENERATION_STARTED',(type,options,dry)=>{
            if (dry) return;
            if (owner && owner.id===frame().id && (type==='continue' || (options?.automatic_trigger && type==='normal'))) {
                owner.started=true;
                owner.canAbort=false;
                owner.finished=false;
                if (type==='continue') owner.received=false;
                return;
            }
            if (owner) {owner.stopped=true;owner.started=false;owner.canAbort=false;}
            pause('检测到其他生成，已暂停托管');
        });
        // ST replaces its abort controller *after* GENERATION_STARTED listeners resolve.
        // A stop requested while a listener is waiting must target the replacement.
        listen('GENERATION_AFTER_COMMANDS',(type,options,dry)=>{
            if (dry || !owner?.started || owner.id!==frame().id) return;
            if (type!=='continue' && !(type==='normal' && options?.automatic_trigger)) return;
            owner.canAbort=true;
            if (owner.cancelRequested) ctx().stopGeneration();
        });
        listen('GENERATION_STOPPED',()=>{if(owner) owner.stopped=true;if (!engine.active?.hard) pause('生成已中断');});
        listen('MESSAGE_SENT',()=>{if (engine.phase!=='sending') pause('检测到手动发送');});
        listen('MORE_MESSAGES_LOADED',badges);
        input()?.addEventListener('input',()=>{if(input().value) pause('已交还输入框');});
        document.getElementById('file_form_input')?.addEventListener('change',()=>pause('检测到待发送附件'));
        window.addEventListener('pagehide',()=>{if (engine.running) engine.halt('页面已离开',true,true);});
        badges();
    }
    return {vault,frame,check,config:()=>cfg,saveSettings,story:data,persist,stage,stableChain,busy,authorize,exclusive,
        rows:(f,n)=>history(f.chat,n),full,player,send,role,stopRole,bind,badge,badges,
        models:(p,signal)=>listModels(ctx(),p,vault,signal),
        diagnose:err=>err?.name==='Error'?err.message:'操作未完成，请检查连接或设置'};
}
