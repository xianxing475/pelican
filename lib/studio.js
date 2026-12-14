import {connection} from './model.js';
import {endpoint} from './api.js';
import {frameKey} from './engine.js';
import {actorPatch,capturePlay,commitPlay,normalizePlay,planFor,playbooks,
    recommended,savedPlay,setupMessages,setupPlan} from './plays.js';
import {ideaAt,playSummary} from './desk.js';
import {playerRoute,toggleFavorite} from './guide.js';

// The setup draft lives only in this UI session until the user explicitly
// applies it or saves a personal copy. It never enters the turn engine.
export function studio(host,engine,ui,controls) {
    const {page,get,message,saveStory,update,dock,requireChat,pauseForSettings}=controls;
    const cfg=()=>host.config(),st=()=>host.story(),{layout}=host;
    const save=()=>{host.saveSettings();saveStory();update();};
    let pending=null;
    function cancel() {
        pending?.abort();pending=null;
    }
    function guard() {
        requireChat();
        if (pending || engine.running || engine.loan || host.busyForPlayerEdit()) {
            throw new Error('请先结束当前请求、托管或接管，等酒馆空闲后再应用方案');
        }
    }
    function identity() {
        const frame=host.frame(),seat=host.actor(frame),route=playerRoute(host);
        return JSON.stringify([frameKey(frame),seat.id,seat.name,seat.link,st().view,route.cfg?.connection,route.label]);
    }
    function openDraft(id,name,value,source) {
        ui.plan={id,name,value:normalizePlay(value),source,identity:identity()};
        page('plan');
    }
    function draft() {
        if (!ui.plan || ui.plan.identity!==identity()) throw new Error('玩家或连接已变更，请重新选择方案');
        if (get('plan.life.diary') && (get('plan.life.diary').value==='' || !get('plan.life.diary').checkValidity())) {
            throw new Error('日记间隔应为 0～100 的整数');
        }
        return normalizePlay(ui.plan.value,capturePlay(cfg(),st()));
    }
    async function generate() {
        if (pending) return;
        guard();
        const wish=get('idea').value;
        const request=setupMessages(wish);
        const route=playerRoute(host);
        if (!route.cfg || route.hint) throw new Error(route.hint||'请先配置玩家模型');
        const p=connection(route.cfg);
        if (p && !confirm('将这里的愿望和配置格式发给 '+endpoint(p.url)+'，额外调用 1 次。继续吗？')) return;
        const id=identity(),base=capturePlay(cfg(),st()),controller=pending=new AbortController();
        const timeout=setTimeout(()=>controller.abort(),route.cfg.timeout*1000);
        const submit=controls.button('generatePlan'),stop=controls.button('cancelPlan');
        const idea=get('idea');
        submit.disabled=true;stop.hidden=false;idea.readOnly=true;
        message('正在生成方案…');
        try {
            const response=await host.player({...route.cfg,output:Math.min(route.cfg.output,2048)},request,controller.signal);
            if (pending!==controller) return;
            if (controller.signal.aborted) throw new Error('生成超时');
            if (id!==identity() || engine.running) throw new Error('玩家、连接或运行状态已变化，本次建议已作废');
            const value=setupPlan(response.raw,base);
            pending=null;
            openDraft('smart','智能配置建议',value,'smart');
        } catch(e) {
            if (pending===controller) throw controller.signal.aborted?new Error('生成方案超时，请检查连接'):e;
        } finally {
            if (pending===controller) pending=null;
            clearTimeout(timeout);
            submit.disabled=false;stop.hidden=true;idea.readOnly=false;
        }
    }
    function change(k,val,node) {
        if (k==='idea') {ui.idea=val;return true;}
        if (k.startsWith('plan.')) {
            const p=ui.plan?.value;
            if (!p) return true;
            const [,part,item]=k.split('.');
            const to=item?p[part]:p,key=item||part;
            if (!to || !Object.hasOwn(to,key)) return true;
            const numeric=['options','diary','ahead'].includes(key);
            if (numeric && (!node.checkValidity() || val==='')) {
                node.value=to[key];throw new Error('请填写有效整数');
            }
            to[key]=numeric?Number(val):val;
            const summary=node.closest('.p-content')?.querySelector('.p-play-summary');
            if (summary) summary.textContent=playSummary(p);
            return true;
        }
        if (k==='guide') {
            layout.guide=val;host.saveLayout();message('引导偏好已保存');return true;
        }
        if (k==='quickPersona') {
            requireChat();
            if (val==='custom') return true;
            const template=val==='sync'?{character:'',approach:'',voice:''}:cfg().characters[Number(val)]?.value;
            if (!template) throw new Error('人格模板不存在');
            pauseForSettings();
            st().actor=actorPatch(st().actor,template);
            node.querySelector('option[value="custom"]')?.remove();
            saveStory();update();message('已更新扮演风格，保留目标与原则');
            return true;
        }
        return false;
    }
    function handle(action,node) {
        const {key,value}=node.dataset;
        switch(action) {
            case 'rounds':case 'playMode':
                if (action==='rounds'?cfg().rounds===Number(value):cfg().mode===value) break;
                pauseForSettings();
                if (action==='rounds') cfg().rounds=Number(value);
                else cfg().mode=value;
                host.saveSettings();page('home');break;
            case 'hideGuide':
                layout.guide=false;host.saveLayout();page('home');break;
            case 'pin':
                toggleFavorite(layout,ui.tab);host.saveLayout();
                controls.pinned();break;
            case 'dock':case 'recenter':
                if (action==='recenter') {layout.y=0.67;layout.edge='right';}
                else layout.dock=value;
                host.saveLayout();dock.sync();ui.fold=layout.dock!=='float';
                update();page('custom');message('快捷控制已更新');break;
            case 'generatePlan':return generate();
            case 'cancelPlan':
                cancel();page('smart');message('已取消请求');break;
            case 'idea':
                if (!pending) {ui.idea=get('idea').value=ideaAt(Number(node.dataset.index));get('idea').focus();}
                break;
            case 'play': {
                requireChat();
                const p=[...playbooks,...layout.library].find(t=>t.id===key);
                if (p) openDraft(key,p.name,planFor(key,cfg(),st(),layout.library),'plays');
                break;
            }
            case 'applyPlay': {
                guard();
                commitPlay(cfg(),st(),draft(),ui.plan.id);
                ui.plan=null;ui.idea='';save();
                page(layout.mode==='simple'?'home':'run');message('已应用，点开始后演绎');break;
            }
            case 'savePlay': {
                requireChat();
                const data=ui.tab==='plan'?draft():capturePlay(cfg(),st());
                const name=prompt('给玩法起名。扮演设定与目标将保存到酒馆扩展设置，可供其他聊天使用。','');
                if (name===null) break;
                const entry=savedPlay(layout.library,name,data);
                layout.library.push(entry);
                host.saveLayout();
                openDraft(entry.id,entry.name,entry.value,'plays');
                message('已收藏，当前玩法未改变');break;
            }
            case 'replacePlay': {
                const item=layout.library.find(x=>x.id===ui.plan?.id);
                if (item && confirm('更新收藏「'+item.name+'」？已应用到聊天的设置保持原样。')) {
                    item.value=draft();host.saveLayout();message('已更新收藏');
                }
                break;
            }
            case 'removePlay': {
                const item=layout.library.find(x=>x.id===ui.plan?.id);
                if (item && confirm('删除收藏「'+item.name+'」？不影响当前聊天。')) {
                    layout.library=layout.library.filter(p=>p!==item);
                    ui.plan=null;host.saveLayout();page('plays');
                }
                break;
            }
            case 'recommend':
                guard();
                if (!confirm('恢复自动观看、自然扮演和默认节奏，关闭成长、自动阅读与格式重试？保留连接、限额、目标、记忆和指令。')) break;
                recommended(cfg(),st());save();
                page(layout.mode==='simple'?'home':'run');message('已恢复推荐设置');break;
            default:return false;
        }
        return true;
    }
    return {handle,change,cancel,get busy(){return !!pending;}};
}
