// Opt in from a user gesture. No story content goes into system notifications.
export function alerts(config) {
    let audio;
    function prime() {
        if (!config().sound) return;
        try {
            audio??=new AudioContext();
            if (audio.state==='suspended') audio.resume().catch(()=>{});
        } catch { /* Unsupported or blocked. */ }
    }
    function alert(phase) {
        const cfg=config();
        try {
            if (cfg.sound && audio?.state==='running') {
                const osc=audio.createOscillator(),gain=audio.createGain();
                osc.connect(gain);gain.connect(audio.destination);
                const t=audio.currentTime;
                osc.frequency.setValueAtTime(660,t);
                osc.frequency.setValueAtTime(880,t+0.13);
                gain.gain.setValueAtTime(0.0001,t);
                gain.gain.exponentialRampToValueAtTime(0.085,t+0.025);
                gain.gain.exponentialRampToValueAtTime(0.0001,t+0.44);
                osc.start(t);osc.stop(t+0.46);
            }
            if (cfg.desktop && globalThis.Notification?.permission==='granted') {
                const n=new Notification('鹈鹕 · Pelican',{body:phase==='review'?'有一条行动等你确认':'托管已暂停，打开酒馆查看',tag:'pelican-wait',silent:true});
                n.onclick=()=>{window.focus();n.close();};
            }
        } catch { /* An unavailable notification must not interrupt the engine. */ }
    }
    return {prime,alert};
}
export async function allowNotifications() {
    if (!globalThis.Notification?.requestPermission) throw new Error('此浏览器不支持桌面通知');
    const result=await Notification.requestPermission();
    if (result!=='granted') throw new Error('尚未允许通知，请检查浏览器的站点设置');
}
