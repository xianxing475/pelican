import { ID, config, connection, story, anchors, selectConnection } from './model.js';
import { history, reference } from './prompt.js';
import { endpoint, listModels, request, Vault } from './api.js';
import { sleep } from './engine.js';
import { localCheckpoint } from './director.js';
import { alerts } from './notifications.js';
import { forkStory, manualHandoff, safeBranch } from './branches.js';
import {activeStory,currentPlayer,playerSettings,speakerPrefix,groupInfo,groupSpeaker} from './cast.js';
import {cardPlan} from './plays.js';
import {layoutPreferences} from './guide.js';

// Keep dependencies on the versioned SillyTavern frontend here.
const ctx=()=>globalThis.SillyTavern.getContext();
const input=()=>document.getElementById('send_textarea');
const hasDraft=()=>!!(input()?.value || document.getElementById('file_form_input')?.files.length ||
    document.querySelector('#chat .edit_textarea'));
const stopVisible=()=>!!document.getElementById('mes_stop')?.getClientRects().length;
export async function hostAdapter() {
    const [core,oai,tc,user,groups]=await Promise.all([
        import('/script.js'),import('/scripts/openai.js'),import('/scripts/textgen-settings.js'),import('/scripts/user.js'),
        import('/scripts/group-chats.js'),
    ]);
    const vault=new Vault(user.getCurrentUserHandle());
    const approved=new Set();
    const {eventSource:bus,eventTypes:events}=ctx();
    let defaults=config(ctx().extensionSettings[ID]);
    const layout=layoutPreferences(ctx().extensionSettings[ID]?.layout);
    function saveLayout() {
        ctx().extensionSettings[ID]={...ctx().extensionSettings[ID],layout};
        ctx().saveSettingsDebounced();
    }
    let cfg=defaults;
    const cards=new Map();
    const stored=ctx().extensionSettings[ID]?.cards;
    if (Array.isArray(stored)) for (const item of stored) {
        if (typeof item?.avatar!=='string' || typeof item.connection!=='string') continue;
        const saved=cardPlan(config({mode:item.mode}),story(item));
        if (!item.mode) delete saved.mode;
        cards.set(item.avatar,{...saved,avatar:item.avatar,connection:item.connection});
    }
    let card='';
    function selectCard() {
        const c=ctx();
        card=c.groupId?'':c.characters[c.characterId]?.avatar??'';
        cfg=defaults;
        const binding=cards.get(card);
        if (binding) {
            cfg=config(defaults);
            if (binding.mode) cfg.mode=binding.mode;
            if (binding.connection==='follow' || cfg.profiles.some(p=>p.id===binding.connection)) selectConnection(cfg,binding.connection);
        }
    }
    selectCard();
    let record, metadata, owner=null, engine, assembling=false, handoff, moving=false;
    const listen=(event,fn)=>{
        if (!events[event]) return ()=>{};
        bus.on(events[event],fn);
        return ()=>bus.removeListener(events[event],fn);
    };
    function frame() {
        const c=ctx();
        const character=c.characters[c.characterId];
        const group=c.groupId?groupInfo(c.groups.find(g=>g.id===c.groupId),c.characters,groups.is_group_automode_enabled):null;
        return {
            id:!c.chatId?'':group?JSON.stringify(['group',group.id,c.chatId]):
                c.groupId || !character?'':JSON.stringify([character.avatar,c.chatId]),
            group,
            online:c.onlineStatus!=='no_connection',
            chat:c.chat, name:c.name1, personaId:core.user_avatar, persona:c.powerUserSettings.persona_description??'',
            title:group?.name??character?.name??c.name2,
            parent:c.chatMetadata?.main_chat,chatName:c.chatId,
            connectionId:c.mainApi==='openai' ? JSON.stringify([c.chatCompletionSettings.custom_url,c.chatCompletionSettings.reverse_proxy]) :
                c.mainApi==='textgenerationwebui' ? JSON.stringify([c.textCompletionSettings.type,tc.getTextGenModel(),tc.getTextGenServer()]) : '',
            api:c.mainApi+'|'+(c.mainApi==='openai'? c.chatCompletionSettings.chat_completion_source+'|'+c.getChatCompletionModel() : c.onlineStatus),
        };
    }
    function root() {
        const current=ctx().chatMetadata;
        if (current!==metadata || !record) {
            metadata=current; record=story(current?.[ID]??cards.get(card));
        }
        return record;
    }
    function seatFrame(f) {
        return owner?.id===f.id?{...f,chat:f.chat.slice(0,owner.start)}:f;
    }
    function actor(f=frame()) {return currentPlayer(root(),seatFrame(f));}
    function data() {return activeStory(root(),seatFrame(frame()));}
    function settingsFor(f=frame()) {return playerSettings(cfg,actor(f).link);}
    function saveSettings(next=cfg) {
        cfg=next;
        const bind=cards.get(card);
        if (bind) {
            bind.connection=cfg.connection;
            const normal=defaults.connection;
            const previousMode=defaults.mode;
            bind.mode=cfg.mode;
            defaults=config(cfg);
            defaults.mode=previousMode;
            selectConnection(defaults,defaults.profiles.some(p=>p.id===normal)?normal:'follow');
        } else defaults=cfg;
        for (const [key,profile] of cards) {
            if (profile.connection!=='follow' && !defaults.profiles.some(p=>p.id===profile.connection)) cards.delete(key);
        }
        ctx().extensionSettings[ID]={...defaults,cards:[...cards.values()],layout};
        ctx().saveSettingsDebounced();
    }
    function bindCard(enabled) {
        if (!card || !frame().id || root().party.enabled) throw new Error('请在关闭多玩家的单聊中绑定角色卡');
        if (enabled) {
            cards.set(card,{avatar:card,...cardPlan(cfg,data())});
        } else {
            cards.delete(card);
            cfg=defaults;
        }
        saveSettings();
        selectCard();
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
        if (!f.id) throw new Error('请先打开一个聊天');
        if (f.group) {
            if (!root().party.group) throw new Error('请先在「多玩家」手动允许当前群聊托管');
            groupSpeaker(f.group,f.chat);
        }
        if (root().party.enabled) {
            if (root().party.players.some(x=>x.name===f.name)) throw new Error('玩家重名，请修改多玩家名称');
            speakerPrefix(actor(f));
        }
        if (!f.chat.length) throw new Error('请先完成开场');
        if (!preview && ctx().onlineStatus==='no_connection') throw new Error('角色 API 尚未连接');
        if (hasDraft()) throw new Error('检测到草稿、附件或消息编辑，已保留原内容');
        if (!input() || !core.sendMessageAsUser || !core.setSendButtonState) throw new Error('缺少酒馆 1.18.0 的原生发送接口');
    }
    function busy() {
        return busyForPlayerEdit() || core.isChatSaving;
    }
    function busyForPlayerEdit() {
        return moving || assembling || core.isGenerating() || groups.is_group_generating || stopVisible();
    }
    async function authorize(settings) {
        const p=connection(settings);
        if (!p) return;
        const url=endpoint(p.url);
        const key=JSON.stringify([frame().id,p.id,url,data().view,actor().id]);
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
    async function send(action,name) {
        if (busy() || hasDraft()) throw new Error('检测到消息编辑或其他生成，请检查聊天');
        // Match the lock held during an ordinary send, including tokenization and native chat save.
        core.setSendButtonState(true);
        try { return await core.sendMessageAsUser(action,'',null,false,name); }
        catch {throw new Error('原生发送失败，请检查最后一条消息后继续');}
        finally {core.setSendButtonState(false);}
    }
    async function role(kind='normal') {
        const c=ctx(), f=frame(), box=input();
        check(f);
        const ticket={id:f.id,start:f.chat.length-(kind==='continue'?1:0),stopped:false,received:false,
            started:false,canAbort:false,cancelRequested:false};
        if (f.group) ticket.member=groupSpeaker(f.group,f.chat,kind==='continue').id;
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
            const options={automatic_trigger:true};
            if (f.group) options.force_chid=ticket.member;
            const result=await c.generate(kind,options);
            unlock();
            ticket.finished=!!result && ticket.received;
            const deadline=Date.now()+300000;
            // Native auto-continue can begin a second generation before the first resolves.
            do {
                await sleep(140);
                if (ticket.stopped || frame().id!==f.id) return false;
                if (Date.now()>deadline) throw new Error();
            } while (busy());
            return Boolean(result && ticket.received && !ticket.stopped && (!f.group || ticket.drafted) && !ctx().streamingProcessor?.isStopped);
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
    async function locate(i) {
        const f=frame();
        if (!Number.isInteger(i) || !f.chat[i]) throw new Error('楼层已改变');
        const first=Number(document.querySelector('#chat .mes[mesid]')?.getAttribute('mesid'));
        if (first>i) await core.showMoreMessages(first-i);
        if (frame().id!==f.id) return;
        document.querySelector(`#chat .mes[mesid="${i}"]`)?.scrollIntoView({block:'center'});
    }
    async function branchTo(i,hash,profile) {
        const start=frame();
        if (start.group || root().party.enabled) throw new Error('分支试演目前用于单人单聊');
        check(start,true);
        if (engine.running || busy() || handoff.counting || engine.loan) throw new Error('请先结束托管和临时接管');
        const {branchChat}=await import('/scripts/bookmarks.js');
        const source=frame();
        if (source.id!==start.id || !Number.isInteger(i) || !source.chat[i] || source.chat[i].is_user ||
            anchors(source.chat)[i]!==hash || busy() || engine.running) throw new Error('分支起点已改变，请重新选择');
        check(source,true);
        const inherited=forkStory(data(),source.chat.slice(0,i+1),profile);
        moving=true;
        try {
            await persist();
            if (frame().id!==source.id || anchors(frame().chat)[i]!==hash || hasDraft()) throw new Error('聊天已改变');
            const name=await branchChat(i);
            const f=frame();
            if (!name || f.id===source.id || f.chatName!==name || anchors(f.chat).at(-1)!==hash) throw new Error('请检查酒馆是否成功打开分支');
            metadata=ctx().chatMetadata;record=inherited;await persist();
            return name;
        } finally {moving=false;}
    }
    async function returnToChat(target) {
        if (frame().group || root().party.enabled) throw new Error('分支返回目前用于单人单聊');
        if (engine.running || engine.loan || busy() || !safeBranch(target)) throw new Error('请先停止托管并检查聊天名称');
        const f=frame();check(f,true);
        moving=true;
        try {
            const names=await core.getPastCharacterChats();
            if (f.id!==frame().id || hasDraft() || !names.some(x=>x.file_name===target+'.jsonl' || x.file_name===target)) {
                throw new Error('未能在当前角色的历史聊天里找到分支');
            }
            await persist();
            if (f.id===frame().id) await ctx().openCharacterChat(target);
        } finally {moving=false;}
    }
    function bind(e,refresh) {
        engine=e;
        handoff=manualHandoff({frame,check,busy,busyForPlayerEdit},engine);
        const changed=()=>{
            handoff.cancel();
            record=null;metadata=null;
            engine.changed();
            selectCard();
            refresh();
            setTimeout(badges,0);
        };
        for (const event of ['CHAT_CHANGED','CHAT_RENAMED','PERSONA_CHANGED','PERSONA_UPDATED']) listen(event,changed);
        const pause=reason=>{if (engine.loan) handoff.cancel(reason);if (engine.running) engine.halt(reason);};
        for (const event of ['MESSAGE_DELETED','MESSAGE_EDITED','MESSAGE_SWIPED','MESSAGE_SWIPE_DELETED','CHARACTER_FIRST_MESSAGE_SELECTED']) {
            listen(event,()=>{
                if (engine.active) engine.active.edited=true;
                pause('历史消息改变，请确认后继续');badges();
            });
        }
        for (const event of ['MAIN_API_CHANGED','CHATCOMPLETION_MODEL_CHANGED','CHATCOMPLETION_SOURCE_CHANGED','CONNECTION_PROFILE_LOADED']) {
            listen(event,()=>pause('角色连接改变，已暂停'));
        }
        listen('GROUP_MEMBER_DRAFTED',id=>{
            if (!owner || owner.member===undefined) return;
            if (id===owner.member && owner.id===frame().id) owner.drafted=true;
            else {stopRole();pause('群成员已改变，暂停托管');}
        });
        const ourGeneration=(type,options)=>type==='continue' || (type==='normal' && (options?.automatic_trigger ||
            (owner?.drafted && options?.signal && options.force_chid===owner.member)));
        listen('GENERATION_STARTED',(type,options,dry)=>{
            if (dry) return;
            if (engine.loan && [undefined,'normal','continue'].includes(type) && !handoff.counting) return;
            if (owner && owner.id===frame().id && ourGeneration(type,options)) {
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
            if (!ourGeneration(type,options)) return;
            owner.canAbort=true;
            if (owner.cancelRequested) ctx().stopGeneration();
        });
        listen('GENERATION_STOPPED',()=>{if(owner) owner.stopped=true;if (!engine.active?.hard) pause('生成已中断');});
        listen('MESSAGE_SENT',i=>{if (engine.loan) handoff.sent(i);else if (engine.phase!=='sending') pause('检测到手动发送');});
        listen('CHARACTER_MESSAGE_RENDERED',(i,type)=>handoff.received(i,type));
        listen('MORE_MESSAGES_LOADED',badges);
        input()?.addEventListener('input',()=>{if(input().value && (!engine.loan || handoff.counting)) pause('已交还输入框');});
        document.getElementById('file_form_input')?.addEventListener('change',()=>pause('检测到待发送附件'));
        window.addEventListener('pagehide',()=>{handoff.cancel();if (engine.running) engine.halt('页面已离开',true);});
        badges();
    }
    return {vault,frame,check,root,actor,settingsFor,config:()=>cfg,saveSettings,story:data,persist,stage,stableChain,busy,busyForPlayerEdit,authorize,exclusive,
        layout,saveLayout,
        checkpoint:localCheckpoint(user.getCurrentUserHandle()),...alerts(()=>cfg),
        rows:(f,n)=>history(f.chat,n,data()),full,player,send,role,stopRole,bind,badge,badges,
        bindCard,bound:()=>cards.has(card),locate,branchTo,returnToChat,
        lend:n=>{
            if (frame().group || root().party.enabled) throw new Error('限次接管目前用于单人单聊，可直接按接管');
            handoff.lend(n);
        },cancelLoan:()=>handoff?.cancel(),
        earlier:async()=>{if (!busy()) await core.showMoreMessages(80);},
        models:(p,signal)=>listModels(ctx(),p,vault,signal),
        diagnose:err=>err?.name==='Error'?err.message:'操作未完成，请检查连接或设置'};
}
