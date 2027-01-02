import {motionOnly,motionFromCues} from "./prompts.js";

// Hand and leg overrides. The pose keeps its Chinese description and English
// motion as the single source of prompts: applying an option removes the old
// clauses for that body part and appends one sentence for the chosen option.
// The text from before the first change is kept as "original" so the editor
// can always return to the pose exactly as it was photographed.
export const GROUPS=["hands","legs"];
export const ZH_SIDE={left:"左",right:"右"};
export const EN_SIDE={left:"left",right:"right"};

const HAND_CUES=/\b(?:hands?|palms?|fingers?|fingertips?|arms?|elbows?|wrists?)\b|手|手臂|指尖|手腕|手肘/i;
const LEG_CUES=/\b(?:legs?|knees?|thighs?|ankles?|feet|foot|shins?|heels?|toes?|calves)\b|腿|膝|踝|腳|足/i;
const LEFT_CUE=/\bleft\b|左/i;
const RIGHT_CUE=/\bright\b|右/i;
// "brace one palm ... rest the other hand ..." describes both sides at once.
const OTHER_CUE=/\b(?:one|the other)\b|一手|另一手|另一隻|一腿|另一腿|一腳|另一腳|兩手|雙手|兩腿|雙腿|兩腳|雙腳/i;

export function emptyLimbs(){
  return {hands:{left:null,right:null},legs:{left:null,right:null},original:null};
}
export function isSet(limbs){
  return !!limbs && GROUPS.some(g=>limbs[g]?.left||limbs[g]?.right);
}
export function optionOf(group,id){
  return group?.options.find(o=>o.id===id)||null;
}
export function optionAllowed(opt,side,category){
  if(!opt||!opt.sides.includes(side))return false;
  return !opt.cats||opt.cats.includes(category);
}
// Replace {side} and {other} with the language's own words.
export function optionText(opt,side,lang){
  if(!opt)return "";
  const words=lang==="zh"?ZH_SIDE:EN_SIDE,other=side==="left"?"right":"left";
  const both=side==="both",text=(both&&opt[lang+"2"])||opt[lang]||"";
  return text.replace(/\{side\}/g,words[side]).replace(/\{other\}/g,words[other]);
}
// A pose's selections, in the order the editor shows them. "both" is stored as
// the same id on both sides, only for options that describe both limbs at once.
export function selections(limbs,key){
  const row=limbs?.[key]||{};
  if(!row.left&&!row.right)return [];
  if(row.left&&row.left===row.right)return [{side:"both",id:row.left}];
  return [row.left&&{side:"left",id:row.left},row.right&&{side:"right",id:row.right}].filter(Boolean);
}

function splitSentences(text){
  return (String(text||"").trim().match(/[^.!?。！？]+[.!?。！？]*/g)||[]).map(s=>s.trim()).filter(Boolean);
}
function splitClauses(sentence){
  const end=/[.!?。！？]\s*$/.exec(sentence)?.[0]||"";
  const body=end?sentence.slice(0,-end.length):sentence;
  const parts=body.trim().split(/(?:\s*[,;，；]\s*(?:(?:and|while)\s+)?|\s+(?:and|while)\s+)/i);
  return {parts:parts.map(p=>p.trim()).filter(Boolean),end:end||"."};
}
// Whether a clause belongs to a changed body part. "other" marks a clause that
// also describes the side the user is keeping, so the removal is reported.
function removal(clause,changed){
  const hand=HAND_CUES.test(clause),leg=LEG_CUES.test(clause);
  if(!hand&&!leg)return {remove:false};
  const hit=sides=>{
    if(!sides.length)return {remove:false};
    const left=LEFT_CUE.test(clause),right=RIGHT_CUE.test(clause);
    if((left&&right)||(OTHER_CUE.test(clause)&&sides.length===1))return {remove:true,other:sides.length===1};
    if(left)return {remove:sides.includes("left")};
    if(right)return {remove:sides.includes("right")};
    return {remove:true};
  };
  if(hand&&leg)return {remove:true};
  return hit(changed[hand?"hands":"legs"]);
}

function filterText(text,changed,removed,separator){
  const kept=[];
  for(const sentence of splitSentences(text)){
    const {parts,end}=splitClauses(sentence),keep=[];
    for(const part of parts){
      const r=removal(part,changed);
      if(r.remove){removed.push(part);if(r.other)removed.other=true;continue}
      keep.push(part);
    }
    if(keep.length)kept.push(keep.join(separator)+end);
  }
  return kept.join(" ");
}

function sentenceCase(text){
  const value=text.trim().replace(/[.。]+$/,"");
  return value?value[0].toUpperCase()+value.slice(1)+".":"";
}
function additions(catalog,limbs,key,lang){
  return selections(limbs,key).map(({side,id})=>{
    const opt=optionOf(catalog?.[key],id);
    const text=optionText(opt,side,lang);
    if(!text)return "";
    return lang==="zh"?text.replace(/[。]+$/,"")+"。":sentenceCase(text);
  }).filter(Boolean);
}
// Returns the rewritten description and prompt for the stored selections.
export function applyLimbs(catalog,original,limbs,pose={}){
  // Keep the undo snapshot intact. Old captions can be entirely metadata.
  let base={description:motionOnly(original.description),prompt:motionOnly(original.prompt)};
  if(!base.description&&!base.prompt)base=motionFromCues(pose);
  const changed={hands:[],legs:[]};
  for(const key of GROUPS){
    for(const {side} of selections(limbs,key)){
      for(const part of side==="both"?"left right".split(" "):[side])if(!changed[key].includes(part))changed[key].push(part);
    }
  }
  const removedEn=[],removedZh=[];
  let description=filterText(base.description,changed,removedZh,"，");
  let prompt=filterText(base.prompt,changed,removedEn,", ");
  const addEn=GROUPS.flatMap(key=>additions(catalog,limbs,key,"en"));
  const addZh=GROUPS.flatMap(key=>additions(catalog,limbs,key,"zh"));
  description=(description.trim()+addZh.join("")).trim();
  prompt=[prompt.trim(),addEn.join(" ")].filter(Boolean).join(" ");
  const warnings=[];
  if(removedEn.other||removedZh.other)warnings.push("有子句同時寫到左右兩邊，已整段移除，請確認另一邊的描述是否仍完整。");
  return {description,prompt,removed:{zh:removedZh,en:removedEn},added:{zh:addZh,en:addEn},warnings};
}
// Drop selections that no longer fit after a re-analysis changed the category
// or the option no longer exists. "pair" options keep one side only.
export function normalizeLimbs(catalog,raw,category=""){
  if(!raw||typeof raw!=="object")return null;
  const limbs=emptyLimbs();
  for(const key of GROUPS){
    const raw0=raw[key]||{},hidden=catalog?.[key]?.hideCats?.includes(category);
    const left=hidden?null:raw0.left||null,right=hidden?null:raw0.right||null;
    for(const side of ["left","right"]){
      const id=side==="left"?left:right,opt=optionOf(catalog?.[key],id);
      const pair=!!id&&left===right&&opt?.sides.includes("both");
      limbs[key][side]=optionAllowed(opt,side,category)||(pair&&optionAllowed(opt,"both",category))?id:null;
    }
    if(limbs[key].left&&limbs[key].left===limbs[key].right){
      const opt=optionOf(catalog[key],limbs[key].left);
      if(!opt.sides.includes("both")&&opt.pair==="one")limbs[key].right=null;
    }
  }
  if(!isSet(limbs))return null;
  const original=raw.original;
  if(original&&typeof original.description==="string"&&typeof original.prompt==="string"&&original.prompt.trim()){
    limbs.original={description:original.description,prompt:original.prompt};
  }
  return limbs;
}
export function searchText(catalog,limbs){
  return GROUPS.flatMap(key=>selections(limbs,key).map(({id})=>optionOf(catalog?.[key],id)?.name||"")).join(" ");
}
export function hasLegs(limbs){
  return !!limbs?.legs&&!!(limbs.legs.left||limbs.legs.right);
}
