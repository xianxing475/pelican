import { config, story, parseAnswer } from './model.js';
import { promptFor } from './prompt.js';
import { matchScene } from './director.js';

// A synthetic, reproducible prompt with no chat fields or templates from the user's profile.
const scenes=[{query:'站长已经走进候车室'}];
export function diagnosticPrompt(settings) {
    const cfg=config({budget:settings.budget,output:settings.output});
    const st=story({actor:{character:'沉着，喜欢先核实消息',task:'问清下一趟车的时间'}});
    return promptFor({cfg,st,name:'旅客',persona:'途经小镇的乘客',state:{notes:{},orders:[],flat:0},
        rows:[{i:0,player:false,name:'站长',body:'站长走进候车室，看着你手中的票，问道：“需要帮忙吗？”'}],scenes});
}
export function inspectSample(response) {
    let answer;
    try {answer=parseAnswer(response.raw);}
    catch {throw new Error('未通过扮演测试。请检查输出上限，或选用能稳定返回 JSON 的玩家模型');}
    const usage=Number.isFinite(response.input)&&Number.isFinite(response.output)?'接口已报告用量':'接口未报告用量';
    let events='事件未命中';
    try {if (matchScene(scenes,answer.hits).length) events='事件命中';} catch {events='缺少事件字段';}
    return '行动格式通过 · '+events+' · '+usage;
}
