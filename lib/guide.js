import { readLibrary } from './plays.js';
import { connection } from './model.js';

export const groups=[
    {id:'flow',name:'运行控制',icon:'circle-play',pages:['run','plays','limits']},
    {id:'identity',name:'玩家设定',icon:'user',pages:['actor','mind','status']},
    {id:'memory',name:'记忆系统',icon:'bookmark',pages:['notes','journal']},
    {id:'director',name:'剧情导演',icon:'clapperboard',pages:['orders','watch','branches']},
    {id:'model',name:'模型与提示词',icon:'sliders',pages:['api','context','rules']},
    {id:'other',name:'高级设置',icon:'gear',pages:['custom','party','stats']},
];
export const groupOf=page=>groups.find(g=>g.pages.includes(page));
export function layoutPreferences(input) {
    const raw=input??{};
    const favorites=Array.isArray(raw.favorites)?[...new Set(raw.favorites.filter(key=>groupOf(key)))].slice(0,8):[];
    return {mode:raw.mode==='pro'?'pro':'simple',guide:raw.guide!==false,
        dock:raw.dock==='float'?'float':'bar',edge:raw.edge==='left'?'left':'right',
        y:Number.isFinite(raw.y)?Math.min(1,Math.max(0,raw.y)):0.67,
        favorites,library:readLibrary(raw.library)};
}
export function toggleFavorite(layout,key) {
    if (!groupOf(key)) return;
    if (layout.favorites.includes(key)) layout.favorites=layout.favorites.filter(x=>x!==key);
    else if (layout.favorites.length<8) layout.favorites.push(key);
    else throw new Error('常用入口最多 8 个，请先取消一个');
}
// Explicit catalog. Never index user text, prompts, account names, or API data.
export const catalog=[
    ['run','确认方式、单步与重大抉择','', '全自动 半自动 关键抉择 暂停'],
    ['run','演绎轮数','rounds','自动次数 连续 无限', '想先看效果可以选 1～5 轮，0 表示持续运行。'],
    ['run','回合间隔','interval','速度 托管时间', '角色回复后到下一次行动前等待的秒数。建议先用 3 秒。'],
    ['run','玩家回复长度','min','字数 篇幅 最短 最长', '给玩家的写作建议，默认 50～200 字。最终长度由模型决定。'],
    ['run','玩家超时','timeout','网络 等待 秒', '玩家请求最长等待时间。默认 120 秒，较慢的模型可适当提高。'],
    ['run','托管标识','badge','角标 标签'],
    ['run','配置导入、导出和恢复默认','@export','备份 json 重置'],
    ['plays','玩法预设和另存方案','','推荐 躺平追剧 命运托管 幕后导演 小说模式 恋爱养成 悬疑推理 沉浸扮演 野心家 人生模拟'],
    ['smart','智能配置','','一句话 自动设置 AI'],
    ['limits','运行时间上限','maxMinutes','分钟 限额', '本批托管累计活动时间上限，暂停不计时。0 表示不限。'],
    ['limits','玩家请求次数上限','maxRequests','限额 重试', '会计入重试、取消和重新生成。可设 10 次用于试跑。'],
    ['limits','玩家费用上限','maxCost','价格 预算 消费', '填写连接的输入和输出单价后生效。只估算玩家请求，角色端另计。'],
    ['limits','格式重试','retries','json 自动修复', '只有输出格式错误才尝试重新请求。默认 0，每次都可能产生费用。'],
    ['limits','桌面通知与提示音','sound','声音 提醒'],
    ['limits','桌面快捷键','shortcuts','热键 键盘'],
    ['actor','同步 Persona','sync','玩家名字 身份 人设'],
    ['actor','人格和行为模板','template','性格 行动倾向 说话风格 叙述方式 导入 导出'],
    ['actor','长期目标与短期目标','actor.goal','计划 任务'],
    ['actor','行为原则和禁忌','actor.principle','底线 限制'],
    ['actor','按角色卡记住玩法','@bindCard','绑定卡片 连接方案'],
    ['mind','主角成长与自由意志','life.enabled','心理 压力 情绪 成长 人格 心情 自主目标 社交 知情范围 关系 日记 独白', '可先开一两项。成长信息会占用玩家输出长度。'],
    ['mind','确认时的候选数量','life.options','多方案 备选 选择', '半自动或关键抉择下可请求 1～4 个方案。模型可能少给。'],
    ['mind','演绎节奏与行动偏好','life.pace','剧情 快节奏 慢节奏', '节奏影响主角的写法。修改每轮等待时间请用回合间隔。'],
    ['mind','学习我的扮演习惯','life.learned','真人 样本 反馈'],
    ['mind','精简长笔记','life.compact','压缩 摘要'],
    ['status','主角状态卡','','最近行动 近况 进度 心情 关系'],
    ['notes','个人记忆与锁定','note.facts','笔记 线索 事实 目标进度 承诺 态度 计划'],
    ['journal','人物关系与日记','','知情范围 信任 曲线 人物日记 时间线 独白 导出'],
    ['orders','幕后干预','order','指令 操作 有效期'],
    ['orders','临时接管','loan','手动 自动交还'],
    ['watch','剧情条件','cueKind','导演 自动暂停 触发 关键词 事件 看到这里 每隔'],
    ['branches','分支试演','forkAt','平行世界 重来 重开 人格'],
    ['api','玩家模型与 API 连接','connection','跟随酒馆 独立 地址 密钥 口令 加密 解锁 测试 中转'],
    ['api','温度 Temperature','temp','随机性', '数值越高通常越多变。先留空，格式不稳定时可试 0.5。'],
    ['api','采样范围 Top P','topP','核采样 topp', '越接近 1，候选范围通常越大。先留空，避免同时大幅改动温度和 Top P。'],
    ['api','最大输出 Token','output','长度 截断', '包含行动和笔记。默认 1024，开启成长和多个候选时可按模型能力调高。'],
    ['api','玩家模型单价','priceIn','花费 价格 输入 输出 token', '按每百万 Token 填写，输入、输出和费用上限使用同一种货币。'],
    ['api','上下文预算 Token','budget','上下限 窗口', '含玩家输入和预留输出。默认 8192，不能超过模型支持的窗口。'],
    ['context','近期消息数','count','短期 历史', '默认保留最近 20 条有效消息。超预算时优先保留最近的剧情。'],
    ['context','玩家视角和完整上下文','','角色卡 隐藏信息 世界书 上下文 预设'],
    ['context','补充背景','background','世界观'],
    ['context','正文筛选','include','排除 状态栏 选择器'],
    ['context','最终提示预览','@preview','请求内容 查看上下文'],
    ['rules','基础提示词模板','rules','prompt 编辑 恢复'],
    ['custom','界面和悬浮球','','布局 控制栏 浮窗 个性化 收藏 常用 简单 专业 入门 引导'],
    ['custom','恢复推荐设置','@recommend','还原 参数 重置'],
    ['party','多玩家与群聊','','开启 多人 行动顺序 轮换'],
    ['stats','运行记录与统计','','错误 费用 token 耗时 原因 日志'],
    ['reader','小说阅读器','','书签 排版 夜读 夜间 阅读进度 导出 txt md epub'],
];
const normal=s=>s.toLowerCase().replace(/[\s_\-]/g,'');
export function searchPages(query) {
    const q=normal(query).slice(0,80);
    if (!q) return [];
    return catalog.map(([page,label,target,aliases])=>{
        const score=normal(label).includes(q)?3:normal(aliases).includes(q)?2:normal(groupOf(page)?.name??'').includes(q)?1:0;
        return {page,label,target,score};
    }).filter(x=>x.score).sort((a,b)=>b.score-a.score);
}
export function playerRoute(host) {
    const frame=host.frame();
    try {
        const cfg=host.settingsFor?.(frame)??host.config();
        const p=connection(cfg);
        if (p) {
            const label=p.name+(p.model?' · '+p.model:'');
            if (!p.url || !p.model.trim()) return {label,hint:'补全玩家地址和模型名',page:'api',cfg};
            if (!host.vault.get(p)) return {label,hint:'请先解锁或输入玩家密钥',page:'api',cfg};
            return {label,cfg};
        }
        const ok=['openai','textgenerationwebui'].includes(frame.api?.split('|')[0]);
        const label='跟随酒馆'+(frame.api?.split('|')[2]?' · '+frame.api.split('|')[2]:'');
        return {label,cfg,hint:!ok?'当前后端不支持跟随，请选择独立连接':frame.online===false?'请先连接酒馆的角色模型':'',page:'api'};
    } catch {
        return {label:'玩家连接待设置',hint:'请重新选择玩家连接',page:'party'};
    }
}
export function pauseHelp(reason) {
    if (!reason || /已完成指定|已暂停$|已停止$|已交还输入框$|命中暂停条件|手动行动|接管.*后/.test(reason)) return null;
    if (/无可用|没有可用成员|当前群聊|玩家重名|群聊自动|玩家的独立连接已删除/.test(reason)) return ['party','检查玩家'];
    if (/提前生成|标为已读|阅读进度/.test(reason)) return ['reader','继续阅读'];
    if (/JSON|玩家结果缺少|没有返回有效|不符合.*格式/.test(reason)) return ['api','检查格式与模型'];
    if (/费用|用量|余额|上限|额度|计费|限额/.test(reason)) return ['limits','检查限额'];
    if (/重复|相似|策略|行动过多/.test(reason)) return ['orders','调整策略'];
    if (/可读|上下文|预组装|正文|提示过长/.test(reason)) return ['context','查看上下文'];
    if (/连接|网络|接口|模型|密钥|地址|超时|API|限流/.test(reason)) return ['api','检查连接'];
    if (/草稿|附件|编辑楼层/.test(reason)) return ['take','回到输入框'];
    return ['stats','查看记录'];
}
