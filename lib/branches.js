import {anchors,matches,story} from './model.js';
import {frameKey} from './engine.js';

// ST copies current chat metadata even when branching at an earlier message.
// Only carry over records whose entire history prefix can be verified.
export function forkStory(parent,messages,profile) {
    const chain=anchors(messages);
    const shared=structuredClone(story(parent));
    for (const key of ['log','orders','hits','cues']) shared[key]=shared[key].filter(x=>matches(chain,x));
    for (const member of shared.party.players) {
        for (const key of ['log','orders','hits','cues']) member.data[key]=member.data[key].filter(x=>matches(chain,x));
    }
    if (shared.unfinished && !matches(chain,shared.unfinished)) shared.unfinished=null;
    shared.reader.marks=shared.reader.marks.filter(x=>matches(chain,x));
    if (shared.reader.page && !matches(chain,shared.reader.page)) shared.reader.page=null;
    if (profile) {
        shared.actor={...profile.value,goal:shared.actor.goal,task:shared.actor.task};
    }
    return shared;
}
export function timeline(frame,rows) {
    return rows.filter(r=>!r.player && frame.chat[r.i] && !frame.chat[r.i].is_system).reverse().map(r=>({
        index:r.i,preview:r.body.slice(0,58).replace(/\s+/g,' '),
    }));
}
export function safeBranch(name) {
    return typeof name==='string' && name.length>0 && !/[\\/\u0000-\u001f]/.test(name) && !/^\.+$/.test(name);
}

// User explicitly hands back control after a number of *real* native exchanges.
// A reload or any external change disarms it. The countdown never survives a tab close.
export function manualHandoff(host,engine) {
    let plan=null, timer=0;
    function cancel(reason='') {
        if (!plan) return;
        clearTimeout(timer);plan=null;engine.loan=null;
        if (reason) engine.state('paused',reason);
        else engine.notify();
    }
    function lend(n) {
        // Handing back the text box does not generate or write a message.
        // A background metadata save should only gate the later automatic reply.
        const occupied=host.busyForPlayerEdit?.()??host.busy();
        if (engine.active || occupied) throw new Error('请先暂停并等待本轮完成');
        if (![1,2,3,5].includes(n)) throw new Error('请选择有效的接管次数');
        const f=host.frame();
        host.check(f);
        if (f.chat.at(-1)?.is_user) throw new Error('请先等上一条玩家行动获得回复');
        if (engine.candidate) engine.halt('已交还输入框');
        cancel();
        plan={id:frameKey(f),remaining:n,last:f.chat.length-1,proof:anchors(f.chat).at(-1),pending:null};
        engine.loan=plan;
        engine.state('paused','你接管 '+n+' 次行动后恢复托管 · 可随时停止');
    }
    function sent(i) {
        if (!plan) return;
        const f=host.frame(), m=f.chat[i],chain=anchors(f.chat);
        if (frameKey(f)!==plan.id || plan.pending || i!==plan.last+1 || chain[plan.last]!==plan.proof || !m?.is_user || m.extra?.pelican) {
            return cancel('手动消息位置已变，自动交还已取消');
        }
        plan.pending={index:i,hash:chain[i]};
    }
    function received(i,type) {
        if (!plan?.pending || !['normal',undefined,'continue','appendFinal'].includes(type) || i<=plan.pending.index) return;
        const token=plan;
        clearTimeout(timer);
        const check=()=>{
            if (plan!==token) return;
            const f=host.frame();
            if (frameKey(f)!==token.id) return cancel('身份或连接已改变，已取消自动交还');
            if (host.busy()) {timer=setTimeout(check,180);return;}
            const chain=anchors(f.chat),msg=f.chat.at(-1);
            if (!matches(chain,token.pending) || msg?.is_user || msg?.is_system || !msg?.mes?.trim() || msg.mes==='...') {
                return cancel('角色回应不完整，已取消自动交还');
            }
            token.last=f.chat.length-1;token.proof=chain.at(-1);token.pending=null;
            token.remaining--;
            if (token.remaining>0) {engine.state('paused','还可手动行动 '+token.remaining+' 次');return;}
            engine.state('paused','3 秒后恢复托管 · 输入或停止可取消');
            timer=setTimeout(()=>{
                if (plan!==token) return;
                const now=host.frame();
                if (frameKey(now)!==token.id || anchors(now.chat).at(-1)!==token.proof || host.busy()) return cancel('剧情改变，已取消自动交还');
                try {host.check(now);} catch {return cancel('已保留草稿，自动交还已取消');}
                cancel();engine.start();
            },3000);
        };
        timer=setTimeout(check,280);
    }
    return {lend,cancel,sent,received,get counting(){return plan?.remaining===0;}};
}
