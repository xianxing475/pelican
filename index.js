import { hostAdapter } from './lib/host.js';
import { Engine } from './lib/engine.js';
import { mount } from './lib/ui.js';

async function start() {
    if (document.getElementById('pelican-bar')) return;
    try {
        const host=await hostAdapter();
        const engine=new Engine(host);
        const ui=mount(host,engine);
        engine.notify=ui.update;
        host.bind(engine,ui.changed);
        ui.update();
    } catch(error) {
        console.error('[Pelican] 启动失败',error?.name, error?.stack?.split('\n').slice(1,3));
        globalThis.toastr?.error('鹈鹕未能初始化，请检查扩展文件及酒馆版本');
    }
}

const {eventSource,eventTypes}=SillyTavern.getContext();
eventSource.on(eventTypes.APP_READY,()=>{setTimeout(start,0);});
