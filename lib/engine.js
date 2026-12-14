import { anchors, point, matches, current, recordTurn, similar, parseAnswer, validateAction } from './model.js';
import { promptFor } from './prompt.js';

export const phases={off:'未启动',waiting:'等待酒馆空闲',building:'整理剧情',thinking:'玩家正在决策',review:'等你确认',sending:'发送玩家行动',reply:'等待角色回复',rest:'回合间隔',paused:'已暂停',ending:'本轮结束后暂停',stopping:'正在停止'};
export const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const freshStats=()=>({turns:0,requests:0,ms:0,started:0,elapsed:0,input:0,output:0,reported:0,priced:0,cost:0,events:[]});
const CANCEL=Symbol('cancel');
// Ignore trailing system notices (e.g. extension status lines) when determining who speaks.
const lastSpoken=chat=>chat.findLastIndex(m=>!m.is_system && !m.extra?.tool_invocations && m.extra?.type!=='comment');
export function frameKey(frame) {
    return JSON.stringify([frame.id,frame.personaId,frame.name,frame.persona,frame.api,frame.connectionId]);
}
export class Engine {
    constructor(host,notify=()=>{}) {
        this.host=host;
        this.notify=notify;
        this.phase='off';
        this.reason='';
        this.stats=freshStats();
        this.candidate=null;
        this.active=null;
        this.identity='';
        this.goal=Infinity;
        this.again=false;
        this.job=null;
    }
    get running(){return !!this.active || !!this.candidate;}
    get elapsed(){return this.stats.elapsed+(this.stats.started?Date.now()-this.stats.started:0);}
    state(phase,reason='') {
        this.phase=phase;
        this.reason=reason;
        if (!['off','paused','review'].includes(phase)) {
            if (!this.stats.started) this.stats.started=Date.now();
        } else {
            this.stats.elapsed=this.elapsed; this.stats.started=0;
        }
        if (reason && phase!=='review') {
            this.stats.events.unshift({time:new Date().toLocaleTimeString(),reason});
            this.stats.events.length=Math.min(this.stats.events.length,25);
        }
        this.notify();
    }
    halt(reason='已暂停',hard=false,reset=false) {
        const run=this.active;
        this.candidate=null;
        if (run) {
            run.stop=reason;
            run.reset ||= reset;
            run.restart=false;
            run.hard ||= hard;
            run.wake?.();
            run.controller?.abort();
            if (run.hard && run.inReply) this.host.stopRole();
            this.state(run.hard?'stopping':'ending');
        } else this.state(reset?'off':'paused',reason);
    }
    changed(reason='聊天已切换') {
        if (this.running) this.halt(reason,true,true);
        else this.state('off');
        this.stats=freshStats();
        this.identity=''; this.again=false;
        this.notify();
    }
    intervene() {
        if (this.candidate) return this.reroll();
        const r=this.active;
        if (r && !r.stop && (['thinking','building'].includes(this.phase) || r.awaitingSend)) {
            r.restart=true;
            r.controller?.abort();
        }
    }
    start(single=false) {
        if (this.running) return this.job;
        const cfg=this.host.config(), frame=this.host.frame();
        if (this.phase==='off' || frameKey(frame)!==this.identity) this.stats=freshStats();
        this.identity=frameKey(frame);
        this.goal=single || cfg.mode==='step' ? this.stats.turns+1 :
            cfg.rounds ? this.stats.turns+cfg.rounds : Infinity;
        return this.launch();
    }
    reroll() {
        if (!this.candidate || this.active) return;
        this.candidate=null; this.again=true;
        return this.launch();
    }
    approve(text) {
        if (!this.candidate || this.active) return;
        const action=validateAction(text);
        const approved=this.candidate;
        this.candidate=null;
        if (action!==approved.answer.action) approved.answer={action,memory:{}};
        return this.launch(approved);
    }
    launch(approved=null) {
        const run={stop:'',hard:false,restart:false,inReply:false};
        this.active=run;
        this.state('waiting');
        const start=()=>this.run(run,approved);
        this.job=(this.host.exclusive ? this.host.exclusive(start) : start()).catch(e=>{
            if (run.stop || e===CANCEL) return;
            this.state('paused',this.host.diagnose?.(e)??e.message??'发生异常，已暂停');
        }).finally(()=>{
            this.active=null;
            if (run.stop) this.state(run.reset?'off':'paused',run.stop);
            else this.notify();
        });
        return this.job;
    }
    guard(run,stamp=null) {
        if (run.stop) throw CANCEL;
        const f=this.host.frame();
        if (frameKey(f)!==this.identity) throw new Error('聊天、Persona 或角色连接已改变');
        if (stamp && (f.chat.length!==stamp.index+1 || !matches(anchors(f.chat),stamp))) throw new Error('剧情已变更，请重新生成');
        this.host.check(f);
        return f;
    }
    delay(run,ms) {
        return new Promise(resolve=>{
            const finish=()=>{clearTimeout(timer);run.wake=null;resolve();};
            const timer=setTimeout(finish,ms);
            run.wake=finish;
        });
    }
    async idle(run) {
        const until=Date.now()+120000;
        while(this.host.busy()) {
            this.guard(run);
            if (Date.now()>until) throw new Error('酒馆长时间繁忙，请稍后再试');
            await this.delay(run,120);
        }
    }
    async build(f,cfg,again=false) {
        const st=this.host.story();
        const state=current(st,anchors(f.chat));
        const rows=this.host.rows(f,cfg.count);
        const full=st.view==='full' ? await this.host.full() : '';
        if (st.view==='full' && !full) throw new Error('未取得完整提示，已停止以免误用上下文');
        if (!full && rows.at(-1)?.i!==lastSpoken(f.chat)) throw new Error('最新消息没有可读正文，请检查显示内容');
        const messages=promptFor({cfg,st,state,rows,full,again,name:f.name,persona:f.persona});
        return {messages,used:state.orders.map(o=>o.id),previous:state.actions.slice(-2).map(i=>f.chat[i]?.mes??'')};
    }
    async preview() {
        if (this.active || this.host.busy()) throw new Error('请先暂停并等待当前生成结束');
        const f=this.host.frame(), id=frameKey(f);
        this.host.check(f,true);
        const result=await this.build(f,this.host.config(),this.again);
        if (id!==frameKey(this.host.frame())) throw new Error('聊天已改变');
        return result.messages;
    }
    async decide(run,f,cfg,stamp) {
        this.state('building');
        run.restart=false;
        const info=await this.build(f,cfg,this.again);
        this.guard(run,stamp);
        if (run.restart) return;
        this.again=false;
        this.state('thinking');
        const controller=new AbortController();
        run.controller=controller;
        const timeout=setTimeout(()=>controller.abort(),cfg.timeout*1000);
        this.stats.requests++;
        const start=Date.now(), {priceIn,priceOut}=cfg;
        let response;
        try {
            response=await this.host.player(cfg,info.messages,controller.signal);
            controller.signal.throwIfAborted();
        } catch(e) {
            if (run.restart || run.stop) return;
            if (controller.signal.aborted) throw new Error('玩家生成超时，已取消请求');
            throw e;
        } finally {
            clearTimeout(timeout);
            run.controller=null;
            this.stats.ms+=Date.now()-start;
        }
        this.guard(run,stamp);
        if (Number.isFinite(response.input) && Number.isFinite(response.output)) {
            this.stats.input+=response.input; this.stats.output+=response.output;this.stats.reported++;
            if (priceIn!=='' && priceOut!=='' && Number.isFinite(priceIn) && Number.isFinite(priceOut)) {
                this.stats.cost+=(response.input*priceIn+response.output*priceOut)/1e6;
                this.stats.priced++;
            }
        }
        let answer;
        try {answer=parseAnswer(response.raw);}
        catch(e) {
            this.candidate={answer:{action:'',memory:{}},stamp,used:info.used};
            this.state('review',e.message);
            return;
        }
        const item={answer,stamp,used:info.used};
        const repeat=info.previous.length===2 && info.previous.every(a=>similar(a,answer.action));
        if (repeat || cfg.mode==='review' || (cfg.mode==='critical' && answer.pause)) {
            this.candidate=item;
            const reasons=[];
            if (answer.pause && ['critical','review'].includes(cfg.mode)) reasons.push(answer.reason || '涉及关键抉择');
            if (repeat) reasons.push('连续三次行动过于相似，请调整策略');
            this.state('review',reasons.join(' · ') || '请检查本轮玩家行动');
            return;
        }
        return item;
    }
    async send(run,item) {
        // A debounced metadata save can start while the player model is answering.
        // Wait for that save, then recheck both the conversation and the last message.
        if (this.host.busy()) {
            run.awaitingSend=true;
            this.state('waiting');
            await this.idle(run);
            run.awaitingSend=false;
            if (run.restart) return;
        }
        const before=this.guard(run,item.stamp);
        const n=before.chat.length;
        if (this.host.busy()) throw new Error('其他生成已开始，行动未发送');
        this.state('sending');
        const message=await this.host.send(validateAction(item.answer.action));
        const after=this.host.frame();
        const chain=anchors(after.chat);
        if (this.identity!==frameKey(after) || !matches(chain,item.stamp) || after.chat.length!==n+1 ||
            after.chat[n]!==message || !message?.is_user || !message.mes?.trim()) {
            throw new Error('无法核对已发送的楼层，请检查聊天后再继续');
        }
        message.extra??={}; message.extra.pelican=true;
        recordTurn(this.host.story(),chain,message.mes.trim()===item.answer.action ? item.answer : {memory:{}},item.used);
        this.host.badge?.(n);
        await this.host.persist();
        return point(chain);
    }
    async run(run,approved) {
        this.guard(run);
        while (!run.stop) {
            this.state('waiting');
            await this.idle(run);
            const f=this.guard(run,approved?.stamp);
            const cfg=this.host.config();
            const chain=anchors(f.chat);
            let stamp=point(chain);
            const last=f.chat[lastSpoken(f.chat)];
            const pending=this.host.story().unfinished;
            const resume=!!pending && pending.index===stamp.index && matches(chain,pending) &&
                !last?.is_user && !last?.is_system && f.chat.at(-2)?.is_user;
            if (resume) {
                if (!last.mes?.trim() || last.mes==='...') throw new Error('最后一条为空，请先在酒馆重生成这条回复');
                stamp=point(chain.slice(0,-1));
            } else if (!last?.is_user) {
                if (last?.is_system || !last?.mes?.trim() || last.mes==='...') throw new Error('请先让角色给出一条完整的开场或回复');
                if (!approved) {
                    await this.host.authorize(cfg);
                    this.guard(run,stamp);
                }
                const item=approved??await this.decide(run,f,cfg,stamp);
                approved=null;
                if (run.restart) continue;
                if (!item || run.stop) return;
                stamp=await this.send(run,item);
                if (run.restart) continue;
            }
            const expected=resume ? point(chain) : stamp;
            this.guard(run,expected);
            await this.idle(run);
            this.guard(run,expected);
            const prior=resume?last.mes:'';
            run.inReply=true;
            this.state('reply');
            let completed, failure;
            try {completed=await this.host.role(resume?'continue':'normal');}
            catch (e) {failure=e;}
            finally {run.inReply=false;}
            const next=this.host.frame();
            const reply=next.chat[lastSpoken(next.chat)];
            const after=anchors(next.chat);
            if (frameKey(next)!==this.identity || !matches(after,stamp)) throw new Error('聊天已变更，请检查当前消息');
            if (!completed || reply?.is_user || reply?.is_system || !reply?.mes?.trim() || reply.mes==='...' || (resume && reply.mes===prior)) {
                if (after.length===stamp.index+2 && !reply.is_user && !reply.is_system && !run.edited) {
                    this.host.story().unfinished=point(after);
                    await this.host.persist();
                    const warning='角色回复中断。再次启动会续写末条，也可先在酒馆手动重生成';
                    if (run.stop) run.stop=warning;
                    throw new Error(warning);
                }
                throw failure??new Error('角色回复未完成。末条为玩家时继续只补角色回复');
            }
            if (run.hard) return;
            if (pending) {this.host.story().unfinished=null;await this.host.persist();}
            this.stats.turns++;
            if (run.stop) return;
            if (this.stats.turns>=this.goal) {this.state('paused','已完成指定轮数');return;}
            this.state('rest');
            await this.delay(run,cfg.interval*1000);
        }
    }
}
