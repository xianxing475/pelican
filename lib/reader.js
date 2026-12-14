import { anchors, matches, NEW } from './model.js';
import { chapters, plainBook, epub, unread } from './book.js';
import { bird, esc } from './views.js';
import { phases } from './engine.js';

const button=(name,title,css='')=>`<button type="button" class="${css}" data-book="${name}">${title}</button>`;
const select=(name,label,options)=>`<label>${label}<select data-read="${name}">${options.map(([value,title])=>`<option value="${value}">${title}</option>`).join('')}</select></label>`;
const settings=select('tone','纸张',[['day','暖纸'],['night','夜读'],['leaf','青瓷']])+
    select('font','字体',[['serif','宋体'],['sans','黑体']])+select('size','字号',[16,18,20,22,24,28].map(n=>[n,n]))+
    select('height','行距',[1.6,1.9,2.2].map(n=>[n,n]))+select('speed','滚动',[12,22,36,56].map(n=>[n,n+' px/s']))+
    select('chapter','分章',[5,10,20,40].map(n=>[n,n+' 次行动']))+
    select('ahead','提前生成',[[-1,'不限'],[0,'手动读完'],[1,'1 轮'],[3,'3 轮'],[5,'5 轮']]);
const jump=(i,title)=>`<button type="button" data-jump="${i}">${esc(title)}</button>`;
export function mountReader(host,engine,controls) {
    const panel=document.createElement('dialog');
    panel.id='pelican-book';panel.setAttribute('aria-label','鹈鹕阅读');
    panel.innerHTML=`<header><div>${bird}<strong></strong></div>
        ${button('toc','目录')+button('options','排版')+button('exit','返回聊天')}</header>
        <div class="b-meter"><i></i></div>
        <main tabindex="0"><article></article></main>
        <aside hidden><div class="b-title"><b></b>${button('hide','关闭')}</div>
          <section class="b-toc"></section>
          <section class="b-settings" hidden><div>${settings}</div>
            <p>选「手动读完」需点“读到这里”才生成下一轮。其他限制会在滚动后更新进度。单步可临时越过限制。</p>
            <h3>导出已加载的正文</h3>
            <p>只含当前可读的消息，不含独白、记忆或设定。要导出更早内容，请先从目录加载。</p>
            ${button('txt','TXT')+button('md','Markdown')+button('epub','EPUB')}
          </section>
        </aside>
        <footer><div class="b-top"><span role="status"></span><small></small></div>
        <div class="b-tools">${button('run','开始','primary')+button('step','单步')+button('order','干预')+button('mind','状态')+button('take','接管')+button('stop','停止')}</div>
        <div class="b-tools b-quiet">${button('mark','读到这里')+button('auto','自动滚动')+button('star','加书签')+button('latest','到最新')}</div></footer>`;
    document.body.append(panel);
    const $=selector=>panel.querySelector(selector);
    const main=$('main'),article=$('article'),aside=$('aside');
    const pref=()=>host.story().reader;
    let currentId='',signature='',sections=[],rows=[],animation=0,scrollTimer=0,auto=false;
    const item=i=>article.querySelector('[data-row="'+Number(i)+'"]');
    function active() {return panel.open && currentId===host.frame().id;}
    function style() {
        const p=pref();
        panel.dataset.tone=p.tone;
        article.style.fontFamily=p.font==='serif'?'"Source Han Serif SC", "Noto Serif SC", SimSun, serif':'inherit';
        article.style.fontSize=p.size+'px';article.style.lineHeight=String(p.height);
        for (const select of panel.querySelectorAll('[data-read]')) select.value=String(p[select.dataset.read]);
    }
    function jumpTo(i) {
        const node=item(i);
        if (!node) return;
        main.scrollTop+=node.getBoundingClientRect().top-main.getBoundingClientRect().top-36;
    }
    function location(bottom=false) {
        const b=main.getBoundingClientRect();
        let result=null;
        for(const node of article.querySelectorAll('[data-row]')) {
            const r=node.getBoundingClientRect();
            if (bottom && r.bottom>b.bottom+1) break;
            if (!bottom && r.bottom<b.top+20) continue;
            result=Number(node.dataset.row);
            if (!bottom) break;
        }
        return result;
    }
    function progress() {
        const f=host.frame(),p=pref();
        const chain=anchors(f.chat), left=unread(f.chat,chain,p);
        const total=f.chat.filter(m=>!m.is_user && !m.is_system && m.extra?.type!=='comment' && !m.extra?.tool_invocations).length;
        $('.b-top small').textContent='已读 '+(total-left)+' / '+total+' 段';
        $('.b-meter i').style.width=(total?100*(total-left)/total:0)+'%';
    }
    function mark(manual=false) {
        if (!active()) return;
        const p=pref(),index=location(true);
        if (index===null) {
            if (manual) $('.b-top span').textContent='请先读到这一段的末尾';
            return;
        }
        if (!manual && (p.ahead===0 || !aside.hidden || engine.phase==='reply')) return;
        const f=host.frame(),chain=anchors(f.chat);
        if (p.page && matches(chain,p.page) && index<=p.page.index && !manual) return;
        if (!chain[index]) return;
        p.page={index,hash:chain[index]};
        controls.save();progress();engine.readerChanged();
    }
    function refresh(force=false) {
        if (!active()) return;
        const f=host.frame(),p=pref(),chain=anchors(f.chat);
        const status=engine.phase==='reading'?'等你读完 · 可点“读到这里”':phases[engine.phase];
        $('.b-top span').textContent=engine.reason && engine.phase==='paused'?engine.reason:status;
        $('[data-book=run]').textContent=engine.candidate?'看候选':engine.active?'暂停':engine.phase==='paused'?'继续':'开始';
        $('[data-book=step]').disabled=engine.running;
        progress();
        if (!force && (signature===chain.at(-1) || ['sending','reply','ending','stopping'].includes(engine.phase))) return;
        const visible=host.rows(f,f.chat.length);
        if (!visible.length && !force) return;
        rows=visible;
        signature=chain.at(-1);
        const prev=main.scrollTop;
        sections=chapters(rows,p.chapter);
        article.innerHTML=sections.map(c=>`<h2>${esc(c.title)}</h2>`+c.rows.map(r=>
            `<div data-row="${r.i}" class="${r.player?'b-player':''}">${r.body.split(/\n+/).filter(Boolean).map(s=>'<p>'+esc(s)+'</p>').join('')}</div>`).join('')).join('')||
            '<p>还没有可读正文。请返回酒馆检查显示范围。</p>';
        main.scrollTop=prev;
    }
    function directory() {
        const p=pref(),chain=anchors(host.frame().chat);
        const marks=p.marks.filter(m=>matches(chain,m));
        $('.b-toc').innerHTML=button('earlier','加载更早的消息')+
            '<h3>章节 · 已加载 '+rows.length+' 条</h3>'+
            sections.map(c=>jump(c.rows[0].i,c.title+'　'+c.rows[0].body.slice(0,17))).join('')+
            '<h3>书签</h3>'+(marks.map(m=>`<div>${jump(m.index,m.title||'第 '+(m.index+1)+' 条')}<button type="button" data-unmark="${m.index}" aria-label="删除此书签">×</button></div>`).join('')||'<p>点底部“加书签”记录当前位置。</p>');
    }
    function open(scroll=false) {
        const f=host.frame();
        if (!f.id) throw new Error('请先进入聊天');
        currentId=f.id;style();
        $('header strong').textContent=f.title||'故事';
        if (!panel.open) panel.showModal();
        aside.hidden=true;
        refresh(true);
        main.scrollTop=0;
        const p=pref().page;
        if (p && matches(anchors(f.chat),p)) jumpTo(p.index);
        main.focus({preventScroll:true});
        if (scroll && !auto) move();
    }
    function stopScroll() {
        cancelAnimationFrame(animation);auto=false;
        $('[data-book=auto]').textContent='自动滚动';
    }
    function close() {
        clearTimeout(scrollTimer);stopScroll();panel.close();article.replaceChildren();
        $('.b-toc').replaceChildren();currentId='';sections=[];rows=[];signature='';
    }
    function move() {
        if (auto) return stopScroll();
        auto=true;
        $('[data-book=auto]').textContent='停止滚动';
        let last=performance.now(),fraction=0,stamp=0;
        const tick=t=>{
            if (!active() || !auto) return;
            if (aside.hidden && !document.hidden && !engine.candidate) {
                fraction+=pref().speed*Math.min(0.09,(t-last)/1000);
                const step=Math.floor(fraction);fraction-=step;
                if (step) main.scrollTop+=step;
                if (t-stamp>=850) {mark();stamp=t;}
            }
            last=t;animation=requestAnimationFrame(tick);
        };
        animation=requestAnimationFrame(tick);
    }
    function exportBook(type) {
        if (!sections.length) throw new Error('暂无可导出的正文');
        const title=host.frame().title||'故事';
        const blob=type==='epub'?epub(title,sections,'urn:pelican:'+NEW()):new Blob([plainBook(title,sections,type==='md')],{type:'text/plain;charset=utf-8'});
        const a=document.createElement('a');
        a.href=URL.createObjectURL(blob);a.download='Pelican-'+title.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_')+'.'+type;
        a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    }
    function handle(event) {
        const b=event.target.closest('button');
        if (!b || !active()) return;
        const {book:key,jump,unmark}=b.dataset;
        const p=pref();
        if (jump!==undefined) {
            if (!item(jump)) throw new Error('请先加载更早的消息');
            aside.hidden=true;jumpTo(jump);return;
        }
        if (unmark!==undefined) {
            p.marks=p.marks.filter(m=>m.index!==Number(unmark));
            controls.save();directory();return;
        }
        switch (key) {
            case 'exit':close();break;
            case 'hide':aside.hidden=true;break;
            case 'options':case 'toc':
                aside.hidden=false;$('.b-title b').textContent=key==='toc'?'目录与书签':'阅读设置';
                $('.b-toc').hidden=key!=='toc';$('.b-settings').hidden=key!=='options';
                if (key==='toc') directory();
                break;
            case 'run':
                if (engine.candidate) controls.page('review');
                else if (engine.active) engine.halt();
                else {host.prime();engine.start();}
                break;
            case 'step': host.prime();engine.start(true);break;
            case 'stop':engine.halt('已停止',true,true);break;
            case 'order':controls.page('orders');break;
            case 'mind':controls.page('status');break;
            case 'take':close();engine.halt('已交还输入框',true,true);document.getElementById('send_textarea')?.focus();break;
            case 'latest':main.scrollTop=main.scrollHeight;break;
            case 'auto':move();break;
            case 'mark':mark(true);break;
            case 'star': {
                const index=location();
                if (index===null) break;
                const title=prompt('书签名称',rows.find(r=>r.i===index)?.body.slice(0,20)??'')?.trim();
                if (!title) break;
                p.marks=p.marks.filter(m=>m.index!==index);
                p.marks.push({index,hash:anchors(host.frame().chat)[index],title:title.slice(0,70)});
                p.marks=p.marks.slice(-200);controls.save();$('.b-top span').textContent='已添加书签';break;
            }
            case 'earlier': {
                if (engine.active || host.busy()) throw new Error('请先暂停并等本轮结束');
                const current=location();
                return host.earlier().then(()=>{if (active()) {refresh(true);jumpTo(current);directory();}});
            }
            case 'txt':case 'epub':case 'md':exportBook(key);break;
        }
    }
    function error(e) {$('.b-top span').textContent=e?.message||'操作未完成';}
    panel.addEventListener('click',e=>{try {handle(e)?.catch(error);} catch(ex){error(ex);}});
    panel.addEventListener('change',e=>{
        const key=e.target.dataset.read;
        if (!key || !active()) return;
        const p=pref();
        p[key]=['tone','font'].includes(key)?e.target.value:Number(e.target.value);
        if (key==='ahead') host.story().bookAutoAhead=false;
        controls.save();style();refresh(true);engine.readerChanged();
    });
    panel.addEventListener('cancel',e=>{e.preventDefault();if (aside.hidden) close();else aside.hidden=true;});
    for (const event of ['keydown','keyup']) panel.addEventListener(event,e=>e.stopPropagation());
    for (const name of ['wheel','touchstart','pointerdown']) main.addEventListener(name,stopScroll,{passive:true});
    main.addEventListener('scroll',()=>{
        clearTimeout(scrollTimer);
        if (!auto) scrollTimer=setTimeout(()=>mark(),220);
    });
    return {open,close,refresh,get active(){return active();}};
}
