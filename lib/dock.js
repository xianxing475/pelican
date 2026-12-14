import {bird,btn} from './views.js';

// Both display styles reuse the same controls and the same run. Only store
// the edge and a fraction of the available height, never fixed device pixels.
export function mountDock(host,bar,form) {
    const {layout}=host;
    const dock=document.createElement('aside');
    dock.id='pelican-float';
    dock.setAttribute('aria-label','鹈鹕快捷操作');
    dock.innerHTML=btn('bubble',bird+'<span></span>','','aria-label="展开鹈鹕" aria-controls="pelican-bar" aria-expanded="false"');
    document.body.append(dock);
    const handle=dock.querySelector('button');
    let open=false,drag=null,discard=false,lastWait=false;
    const place=()=>{
        if (dock.hidden) return;
        const h=window.visualViewport?.height||window.innerHeight;
        const offset=window.visualViewport?.offsetTop||0;
        const size=handle.offsetHeight||46;
        dock.dataset.edge=layout.edge;
        dock.style.top=(offset+12+(h-size-24)*layout.y)+'px';
        dock.style.setProperty('--p-available',Math.max(110,h-size-32)+'px');
        if (!open) return;
        const y=handle.getBoundingClientRect().top;
        const below=y-offset+size+8;
        const height=bar.offsetHeight;
        bar.style.top=(below+height<=h-8?size+8:Math.max(offset+8-y,-height-8))+'px';
        if (y+bar.offsetTop+height>offset+h-8) bar.style.top=(offset+h-8-height-y)+'px';
    };
    function toggle(next) {
        open=next;
        handle.setAttribute('aria-expanded',String(open));
        handle.setAttribute('aria-label',open?'收起鹈鹕':'展开鹈鹕');
        bar.hidden=layout.dock==='float' && !open;
        bar.style.removeProperty('top');place();
    }
    function sync() {
        dock.hidden=layout.dock!=='float';
        if (dock.hidden) {if (bar.parentNode!==form) form.prepend(bar);}
        else if (bar.parentNode!==dock) dock.append(bar);
        lastWait=false;toggle(false);
    }
    function refresh(wait) {
        if (dock.hidden) return;
        dock.dataset.tone=bar.dataset.tone;
        handle.title=bar.querySelector('.p-label').textContent;
        if (wait && !lastWait) toggle(true);
        lastWait=wait;
        place();
    }
    handle.addEventListener('pointerdown',e=>{
        if (e.button!==0 || !e.isPrimary) return;
        e.stopPropagation();discard=false;
        drag={x:e.clientX,y:e.clientY,pointer:e.pointerId};
        handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener('pointermove',e=>{
        if (e.pointerId!==drag?.pointer) return;
        if (!discard && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6) return;
        discard=true;
        const height=window.visualViewport?.height||innerHeight;
        layout.y=Math.max(0,Math.min(1,(e.clientY-(window.visualViewport?.offsetTop||0)-12-handle.offsetHeight/2)/
            Math.max(1,height-handle.offsetHeight-24)));
        layout.edge=e.clientX<innerWidth/2?'left':'right';
        place();
    });
    handle.addEventListener('lostpointercapture',()=>{
        if (drag && discard) host.saveLayout();
        drag=null;
    });
    handle.addEventListener('click',e=>{
        e.stopPropagation();e.preventDefault();
        if (!discard || !e.detail) toggle(!open);
        discard=false;
    });
    document.addEventListener('pointerdown',e=>{
        if (open && !dock.contains(e.target)) toggle(false);
    },true);
    dock.addEventListener('keydown',e=>{
        if (e.key==='Escape') {e.stopPropagation();toggle(false);handle.focus();}
    });
    window.addEventListener('resize',place);
    window.visualViewport?.addEventListener('resize',place);
    window.visualViewport?.addEventListener('scroll',place);
    if (globalThis.ResizeObserver) new ResizeObserver(place).observe(bar);
    sync();
    return {sync,refresh,hide:()=>toggle(false)};
}
