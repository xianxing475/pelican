import {anchors,config,selectConnection,point,matches,NEW,story} from './model.js';

// Seats live in a single chat. Each one owns its prompts and private history.
// The roster only contains local profile ids, never addresses or credentials.
export const PRIMARY='main';
export const partyModes={round:'依次行动',fixed:'固定一位，由我切换'};
const validId=s=>typeof s==='string' && /^[A-Za-z0-9-]{6,80}$/.test(s);
const validPoint=p=>Number.isInteger(p?.index) && typeof p.hash==='string';
const nameOK=s=>typeof s==='string' && /^[\p{L}\p{N}·._ -]{1,24}$/u.test(s) && !!s.trim();
const clean=s=>typeof s==='string'?s.trim().slice(0,5000):'';
export function readParty(source,readState) {
    const p=source??{}, players=[];
    for (const raw of Array.isArray(p.players)?p.players.slice(0,3):[]) {
        if (!validId(raw?.id) || !nameOK(raw.name) || players.some(x=>x.id===raw.id || x.name===raw.name.trim())) continue;
        const link=raw.link==='follow'||validId(raw.link)?raw.link:raw.link?'missing-link':'';
        players.push({id:raw.id,name:raw.name.trim(),persona:clean(raw.persona),link,data:readState(raw.data)});
    }
    return {group:p.group===true,enabled:p.enabled===true && players.length>0,players,
        mode:p.mode==='fixed'?'fixed':'round',
        first:players.some(x=>x.id===p.first)?p.first:PRIMARY,
        anchor:validPoint(p.anchor)?{index:p.anchor.index,hash:p.anchor.hash}:null};
}
export function assignPlayer(root,main,info,chain) {
    const p=root.party;
    const {id,persona,link}=info,name=clean(info.name);
    if (!nameOK(name)) throw new Error('玩家名限 1～24 字。可用文字、数字、空格、点或短横线');
    if (name===main || p.players.some(x=>x.id!==id && x.name===name)) throw new Error('请为每位玩家使用不同的名字');
    const data={name,persona:clean(persona),link:link==='follow'||validId(link)?link:''};
    let current=p.players.find(x=>x.id===id);
    if (id && !current) throw new Error('未找到当前玩家，请重新选择');
    if (current) Object.assign(current,data);
    else {
        if (p.players.length>=3) throw new Error('每个聊天最多 4 位玩家，包含原玩家');
        const {party,...saved}=story({actor:info.actor});
        current={id:NEW(),...data,data:saved};
        p.players.push(current);
        if (!p.anchor) p.anchor=point(chain);
    }
    return current;
}
export function pickSeat(p,id,chain) {
    if (id!==PRIMARY && !p.players.some(x=>x.id===id)) throw new Error('请先添加这位玩家');
    p.first=id;p.anchor=point(chain);
}
export function seatOf(root,chain) {
    const p=root.party;
    if (!p.enabled || !p.players.length) return PRIMARY;
    const pinned=p.anchor && matches(chain,p.anchor);
    const first=pinned?p.first:PRIMARY;
    if (p.mode==='fixed') return first;
    const order=[PRIMARY,...p.players.map(x=>x.id)];
    let at=pinned?p.anchor.index:-1, chosen=first;
    const partial=root.unfinished && matches(chain,root.unfinished);
    const boundary=partial?root.unfinished.index-1:chain.length-1;
    const stories=[root,...p.players.map(x=>x.data)];
    for (const [i,data] of stories.entries()) {
        // Until the world answers, the player who just sent still owns the turn.
        const turn=data.log.findLast(e=>e.turn && e.index>at && e.index<boundary && matches(chain,e));
        if (turn) {at=turn.index;chosen=order[(i+1)%order.length];}
    }
    return chosen;
}
export function currentPlayer(root,f) {
    const party=root.party;
    const id=party.enabled?seatOf(root,anchors(f.chat)):PRIMARY;
    const member=party.players.find(m=>m.id===id);
    return {id,name:member?.name??f.name,persona:member?.persona??f.persona,
        data:member?.data??root,link:member?.link??'',multi:party.enabled};
}
// Keep shared reading progress and recovery markers on the root, never in the public text.
export function activeStory(root,f) {
    if (!root.party.enabled && !f.group) return root;
    const {data}=currentPlayer(root,f);
    const shared=new Set(['reader','openBook','bookAutoAhead','unfinished','include','exclude']);
    return new Proxy(data,{
        get(target,k){return k==='view'?'visible':shared.has(k)?root[k]:target[k];},
        set(target,k,value){
            if (k==='view' && value!=='visible') throw new Error('群聊和多玩家暂只支持玩家视角');
            if (shared.has(k)) root[k]=value;
            else if (k!=='view') target[k]=value;
            return true;
        },
    });
}
export function playerSettings(settings,link) {
    if (!link || link===settings.connection) return settings;
    if (link!=='follow' && !settings.profiles.some(p=>p.id===link)) {
        throw new Error('这位玩家的独立连接已删除，请在「多玩家」重新选择');
    }
    const selected=config(settings);
    selectConnection(selected,link);
    return selected;
}
export function castPrompt(rows,actor,chat) {
    if (!actor?.multi) return rows;
    return rows.map(r=>r.player?{...r,peer:(chat[r.i]?.extra?.pelicanSeat??PRIMARY)!==actor.id}:r);
}
export function speakerPrefix(actor) {
    if (!actor?.multi) return '';
    if (!nameOK(actor.name)) throw new Error('多玩家需使用 1～24 字的普通玩家名，请检查 Persona 名称');
    return '【'+actor.name.trim()+'】';
}
export function groupInfo(group,characters,automode) {
    if (!group) return null;
    const list=[];
    for (const avatar of new Set(group.members??[])) {
        if (group.disabled_members?.includes(avatar)) continue;
        const id=characters.findIndex(c=>c?.avatar===avatar);
        if (id>=0) list.push({id,avatar,name:characters[id].name});
    }
    return {id:group.id,name:group.name,list,automode:!!automode,
        roster:JSON.stringify([group.id,group.generation_mode,group.members,group.disabled_members,list,!!automode])};
}
export function groupSpeaker(group,chat,continuation=false) {
    if (!group?.list.length) throw new Error('群聊没有可用成员，请先启用一位角色');
    if (group.automode) throw new Error('请先关闭酒馆原生群聊自动模式，避免同时生成');
    const last=chat.findLast(m=>!m.is_user && !m.is_system && m.extra?.type!=='comment' && !m.extra?.tool_invocations);
    const pos=last?group.list.findIndex(c=>last.original_avatar?c.avatar===last.original_avatar:c.name===last.name):-1;
    if (continuation && pos<0) throw new Error('上一位群成员已不可用，请在酒馆检查未完成的回复');
    return group.list[continuation?pos:(pos+1)%group.list.length];
}
