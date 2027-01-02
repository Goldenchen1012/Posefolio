import {$,btn,copy,el,icon,img,toast,api,saveBlob,fileInput,validatePhoto} from "./ui.js";
import {studio} from "./studio.js";
import {poseCharacterEditor} from "./pose-character.js";
import {characterPanel} from "./characters.js";
import {promptSync} from "./prompt-sync.js";
import {motionOnly,poseMotion} from "./prompts.js";
import {applyLimbs,emptyLimbs,isSet,normalizeLimbs,optionAllowed,optionOf,searchText} from "./limbs.js";

let poses=[],categories=[],kind="",favorites=false,limit=64,chosen=null,limbCatalog=null;
const styleOptions={
  "坐姿":["椅坐","盤腿坐","蜷坐"],
  "躺姿":["側躺","仰躺","俯臥","半躺","枕臂"],
  "跪姿":["俯身跪","前臂支撐","手掌支撐","回眸"]
};
let styleFilter="";
const modelKey="posefolio.v2.model";
let model=localStorage.getItem(modelKey)??(localStorage.getItem("posefolio.model")||null);
const isDual=()=>model==="@dual";
const modeName=()=>isDual()?"本機雙模型 · Qwen3-VL + RTMPose":model?"本機 Ollama · "+model:"本機 RTMPose · 依關節位置推估動作";
const photo=(p,kind="photo")=>"/api/poses/"+p.id+"/"+kind;
const create=studio(photo);
const tabs=[...$("libraryTabs").querySelectorAll('[role="tab"]')];
function showLibrary(tab,focus=false){
  for(const button of tabs){
    const active=button===tab;
    button.setAttribute("aria-selected",active);
    button.tabIndex=active?0:-1;
    $(button.getAttribute("aria-controls")).hidden=!active;
  }
  if(focus){
    tab.focus({preventScroll:true});
    const heading=$("heading");
    if(heading.getBoundingClientRect().top<0)heading.scrollIntoView({block:"start"});
  }
}
for(const [i,tab] of tabs.entries()){
  tab.onclick=()=>showLibrary(tab);
  tab.onkeydown=e=>{
    const index={ArrowLeft:(i+tabs.length-1)%tabs.length,ArrowRight:(i+1)%tabs.length,Home:0,End:tabs.length-1}[e.key];
    if(index===undefined)return;
    e.preventDefault();
    showLibrary(tabs[index],true);
  };
}
function openCharacter(){
  if(favorites)clearFilters();
  showLibrary($("characterTab"),true);
}
$("characterOpen").onclick=openCharacter;
const character=characterPanel(openCharacter);
create.example=()=>{
  const p=poses.find(p=>p.source==="示意"&&p.name==="微笑持噴霧瓶");
  if(p)select(p);
  return !!p;
};
const settings=$("prefs");
$("settings").onclick=()=>openSettings(false);
function showMode(){
  const mode=$("mode").value;
  $("modelRow").hidden=mode!=="ollama";
  $("modelHint").textContent=mode==="@dual"
    ?"Qwen3-VL 2B 判讀動作、道具和表情，RTMPose 核對關節與支撐位置。兩者都在本機運算。首次載入約需一分鐘，閒置五分鐘後釋放記憶體。"
    :mode==="ollama"
    ?"需先在本機 Ollama 安裝視覺模型。會將照片送至本機 11434 埠，請使用離線模型。無法連線時使用關節推估。"
    :"隨附姿勢模型離線運作，依關節位置推估肢體動作。表情、道具與遮擋處請自行補充。";
}
function openSettings(focus){
  $("mode").value=isDual()?"@dual":model?"ollama":"";
  $("model").value=model&&!isDual()?model:"qwen2.5vl:3b";
  $("key").value=create.key;showMode();settings.showModal();
  if(focus)$("key").focus();
}
settings.onclose=()=>{$("key").value=""};
$("mode").onchange=showMode;
$("prefSave").onclick=()=>{
  const mode=$("mode").value;
  const value=mode==="ollama"?$("model").value.trim():mode;
  if(mode==="ollama"&&(!value||/cloud/i.test(value)||value==="@dual"))return toast("請輸入本機視覺模型名稱。");
  model=value;localStorage.setItem(modelKey,model);
  create.key=$("key").value.trim();settings.close();toast("已套用設定");
};
create.openSettings=()=>openSettings(true);

function searchable(value){
  return value.toLowerCase().replace(/(?:俯|趴)[臥卧躺]姿?|趴姿/g,"俯臥")
    .replaceAll("臥姿","躺姿").replaceAll("躺臥","躺姿")
    .replace(/([側仰半])臥/g,"$1躺")
    .replace(/彎身|弯腰/g,"彎腰")
    .replace(/跪姿俯身|俯身跪姿|跪姿前傾/g,"俯身跪")
    .replace(/手臂當枕|臂枕|枕手臂/g,"枕臂")
    .replace(/肘撐|手肘支撐/g,"前臂支撐")
    .replace(/倚靠牆|倚墙|靠牆|靠墙|貼牆|扶牆|倚壁/g,"倚牆")
    .replace(/斜靠|側倚|側靠/g,"斜倚")
    .replace(/坐椅|椅上坐|倚椅/g,"椅坐")
    .replace(/[盤盘]腿坐?|[盤盘]坐/g,"盤腿坐")
    .replace(/抱膝坐?|蜷縮坐/g,"蜷坐")
    .replace(/下蹲|蹲下|蹲著|蹲着|蹲式/g,"蹲姿");
}
function results(){
  const query=searchable($("query").value).trim().split(/\s+/);
  let rows=poses.filter(p=>{
    if((favorites&&!p.favorite)||(kind&&p.category!==kind))return false;
    if(styleFilter&&!p.tags.some(t=>searchable(t)===styleFilter))return false;
    const text=searchable([p.name,p.description,...p.tags,p.category,p.prompt,p.source,
      p.subject,p.outfit,p.sceneNote,p.character?.name,
      p.limbs&&limbCatalog?searchText(limbCatalog,p.limbs):"",
      ["斜倚","倚牆"].includes(p.category)?"倚靠":"",
      p.category==="彎腰"?"俯身 彎腰俯身":""].join(" "));
    return query.every(q=>text.includes(q));
  });
  if($("sort").value==="oldest")rows.reverse();
  if($("sort").value==="name")rows.sort((a,b)=>a.name.localeCompare(b.name,"zh-Hant"));
  return rows;
}
function thumbnail(p){
  const node=img(photo(p,"thumb"),"");
  node.onload=()=>node.classList.toggle("landscape",node.naturalWidth>node.naturalHeight);
  return node;
}
function select(p){
  chosen=p;create.select(p);
  document.querySelectorAll(".card").forEach(c=>{
    const active=c.dataset.id===p?.id;
    c.classList.toggle("selected",active);c.firstChild.setAttribute("aria-pressed",active);
  });
  $("chosen").replaceChildren();
  $("detail").disabled=!p;
  if(!p){$("chosen").textContent="請在圖庫選擇姿勢";return}
  const text=el("div");text.append(el("strong","",p.name),el("small","",p.description));
  const look=[p.outfit,p.sceneNote].filter(Boolean).join(" · ");
  if(look)text.append(el("small","lookMeta",look));
  $("chosen").append(thumbnail(p),text);
}
function card(p){
  const node=el("article","card"+(chosen?.id===p.id?" selected":""));node.dataset.id=p.id;
  const tile=el("button","tile"),art=el("span","art"),tick=el("span","tick");
  tile.setAttribute("aria-pressed",chosen?.id===p.id);tick.append(icon("check"));
  const thumb=thumbnail(p);thumb.loading="lazy";
  art.append(thumb,tick);
  tile.append(art,el("strong","",p.name),el("span","meta",[p.category,...p.tags.slice(0,2)].join("  ·  ")));
  tile.title="選用「"+p.name+"」";tile.onclick=()=>{select(p);if(matchMedia("(max-width:860px)").matches)toast("已選用「"+p.name+"」")};
  const heart=btn("heart","heart"+(p.favorite?" on":""),p.favorite?"取消收藏":"加入收藏");
  heart.setAttribute("aria-pressed",p.favorite);
  heart.onclick=async()=>{
    heart.disabled=true;
    try{await api("poses/"+p.id,{...p,favorite:!p.favorite},"PUT");p.favorite=!p.favorite;render()}
    finally{heart.disabled=false}
  };
  const expand=btn("enlarge","enlarge","檢視與編輯「"+p.name+"」");
  expand.onclick=()=>edit(p);
  node.append(tile,heart,expand);return node;
}
function filterCategory(category,style=""){
  kind=category;styleFilter=style;limit=64;
  const url=new URL(location.href);
  for(const [key,value] of [["category",kind],["style",styleFilter]]){
    if(value)url.searchParams.set(key,value);
    else url.searchParams.delete(key);
  }
  history.replaceState(null,"",url);
  render();
}
function render(){
  $("heading").textContent=favorites?"我的收藏":"知識圖庫";
  $("libraryTabs").hidden=favorites;
  $("favoriteCount").hidden=!favorites;
  $("poseLibrary").setAttribute("aria-labelledby",favorites?"heading":"poseTab");
  $("all").classList.toggle("current",!favorites);$("favs").classList.toggle("current",favorites);
  const list=results();$("count").textContent=list.length;
  $("favoriteCount").textContent=list.length;
  $("chips").replaceChildren(...["",...categories].map(cat=>{
    const b=el("button",kind===cat?"active":"",cat||"全部");
    if(cat.length>2)b.classList.add("longCategory");
    b.setAttribute("aria-pressed",kind===cat);b.onclick=()=>filterCategory(cat);
    return b;
  }));
  const styles=Object.hasOwn(styleOptions,kind)?styleOptions[kind]:null;
  $("styleFilters").hidden=!styles;
  if(styles)$("styleFilters").replaceChildren(...["",...styles].map(style=>{
    const b=el("button","",style||"全部"+kind);
    b.setAttribute("aria-pressed",styleFilter===style);
    b.onclick=()=>filterCategory(kind,style);
    return b;
  }));
  $("cards").replaceChildren(...list.slice(0,limit).map(card));
  $("empty").hidden=!!list.length;$("more").hidden=list.length<=limit;
  $("empty").querySelector("h3").textContent=favorites&&!poses.some(p=>p.favorite)?"按愛心收藏喜歡的姿勢":!poses.length?"新增第一張姿勢照片":"沒有符合的姿勢";
  $("legacy").textContent="匯出 "+list.length+" 筆姿勢選項";$("legacy").disabled=!list.length;
}
function clearFilters(fav=false){
  showLibrary($("poseTab"));
  favorites=fav;$("query").value="";$("sort").value="recent";filterCategory("");
}
async function load(prefer=chosen?.id){
  const data=await api("library");
  poses=data.poses;categories=data.categories;create.hasKey=data.hasKey;
  limbCatalog=Object.fromEntries((data.limbs||[]).map(g=>[g.key,g]));
  sync.ready(data.dualReady);
  $("dualMode").disabled=!data.dualReady;
  $("dualMode").textContent=data.dualReady?"雙模型 · Qwen3-VL + RTMPose":"雙模型 · 尚未安裝 Qwen3-VL";
  $("report").hidden=!data.hasReport;
  if(model===null)model=data.dualReady?"@dual":"";
  if(isDual()&&!data.dualReady)model="";
  $("keyHint").textContent=data.hasKey?"偵測到 KREA_API_KEY。留空即可沿用環境設定。":"金鑰只留在目前分頁記憶體。重新整理即清除。";
  refreshCategories();
  select(poses.find(p=>p.id===prefer)||poses[0]);
  if(kind&&!categories.includes(kind))filterCategory("");
  else render();
}
$("query").oninput=$("sort").onchange=()=>{limit=64;render()};
$("all").onclick=$("clear").onclick=()=>clearFilters();
$("favs").onclick=()=>clearFilters(true);
$("more").onclick=()=>{limit+=64;render()};
$("chosen").onclick=()=>chosen?edit(chosen):$("add").click();
$("detail").onclick=()=>edit(chosen);

// Entries are kept in memory for review. Nothing is written until the user saves.
const editor=$("editor"),editForm=$("editForm");
let queue=[],current=0,existing=null,activeDraft=null,run=0,busy=false,saving=false;
const draftCategories=new Set();
const sync=promptSync(editForm,updateSave);
const poseRole=poseCharacterEditor(character);
const batchDefaults={character:null};
function updateSave(){
  if(saving)return;
  const ready=queue.filter(q=>q.fields).length;
  const translating=sync.pending();
  $("save").disabled=busy||translating||(!existing&&!ready);
  $("save").textContent=translating?"同步英文中…":existing?"儲存修改":"新增姿勢（"+ready+"）";
}
function readFields(){
  const fields=Object.fromEntries(new FormData(editForm));
  fields.tags=fields.tags.split(/[，、,\s]+/).filter(Boolean);
  // undefined removes a stored "limbs" from the spread pose on save.
  fields.limbs=isSet(limb.state)?limb.state:undefined;
  return fields;
}

// Hand and leg options rewrite the description and prompt fields together.
// The text from before the first change is kept in "original" for undo.
const limb={state:null};
const limbGroups=["hands","legs"],limbSides=["left","right","both"];
const limbSelect=(group,side)=>$("limb-"+group+"-"+side);
function limbCategory(){return editForm.elements.category.value}
function renderLimbSelects(){
  if(!limbCatalog.hands||!limbCatalog.legs)return;
  const category=limbCategory();
  for(const key of limbGroups){
    const group=limbCatalog[key],unavailable=!!group.hideCats?.includes(category);
    for(const side of limbSides){
      const select=limbSelect(key,side),previous=select.value;
      select.replaceChildren(new Option(side==="both"?"雙側沿用原圖動作":"沿用原圖動作",""));
      for(const opt of group.options){
        const allowed=!unavailable&&optionAllowed(opt,side,category);
        const option=new Option(opt.name+(allowed?"":"（不適用目前分類）"),opt.id);
        option.disabled=!allowed;select.append(option);
      }
      select.value=previous;
    }
    if(key==="legs")$("limbLegsHint").hidden=!unavailable;
    $("limb"+key[0].toUpperCase()+key.slice(1)).classList.toggle("unavailable",unavailable);
  }
}
function syncLimbSelects(){
  const st=limb.state,editable=!!activeDraft?.fields;
  for(const key of limbGroups){
    const row=st?.[key]||{};
    const opt=optionOf(limbCatalog[key],row.left);
    const both=!!row.left&&row.left===row.right&&!!opt?.sides.includes("both");
    for(const side of ["left","right"]){
      const select=limbSelect(key,side);
      select.value=row[side]||"";select.disabled=!editable||both;
    }
    const all=limbSelect(key,"both");
    all.value=both?row.left:"";all.disabled=!editable;
  }
  $("limbRestore").hidden=!isSet(st);
  $("limbRestore").disabled=!editable;
}
function limbSummary(){
  if(!isSet(limb.state))return "目前沿用原圖動作。";
  const names=[];
  for(const key of limbGroups){
    const row=limb.state[key],group=limbCatalog[key];
    const both=!!row.left&&row.left===row.right&&!!optionOf(group,row.left)?.sides.includes("both");
    for(const side of both?["both"]:["left","right"]){
      const value=side==="both"?(row.left&&row.left===row.right&&optionOf(group,row.left)?.sides.includes("both")?row.left:null):row[side];
      const opt=optionOf(group,value);
      if(opt)names.push(group.sides[side]+" "+opt.name);
    }
  }
  return "已套用："+names.join("、")+"。";
}
function showLimbNote(text,warn=false){
  const note=$("limbNote");
  note.textContent=text;note.classList.toggle("warn",warn);
}
function limbBase(){
  const st=limb.state;
  if(st?.original)return st.original;
  // Hand and leg options start from the motion only, never from a pasted summary.
  const fields=editForm.elements;
  return {description:motionOnly(fields.description.value),prompt:motionOnly(fields.prompt.value)};
}
function setLimbFields(zh,en){
  sync.hold("description");
  editForm.elements.description.value=zh;
  editForm.elements.prompt.value=en;
  editForm.elements.prompt.dispatchEvent(new Event("input",{bubbles:true}));
}
function applyLimbChange(){
  if(!limbCatalog.hands)return;
  const st=limb.state,base=limbBase();
  if(!isSet(st)){
    if(st?.original)setLimbFields(st.original.description,st.original.prompt);
    limb.state=null;
    showLimbNote(st?.original?"已還原原圖動作。":"目前沿用原圖動作。");
    syncLimbSelects();return;
  }
  const result=applyLimbs(limbCatalog,base,st);
  st.original=base;
  setLimbFields(result.description,result.prompt);
  const removed=result.removed.zh.length?"已移除 "+result.removed.zh.length+" 段原圖手腳描述":"";
  showLimbNote([...result.added.zh,removed,...result.warnings].filter(Boolean).join("　"),!!result.warnings.length);
  syncLimbSelects();
}
function revalidateLimbs(){
  renderLimbSelects();
  if(!isSet(limb.state)){syncLimbSelects();return}
  const next=normalizeLimbs(limbCatalog,limb.state,limbCategory());
  if(JSON.stringify(next)===JSON.stringify(limb.state)){syncLimbSelects();return}
  const original=limb.state.original;
  limb.state=next&&{...next,original};
  applyLimbChange();
  toast("新分類不適用部分手腳動作，已取消。");
}
for(const key of limbGroups)for(const side of limbSides){
  const select=limbSelect(key,side);
  select.onchange=()=>{
    if(!limb.state)limb.state=emptyLimbs();
    const row=limb.state[key],value=select.value||null;
    if(side==="both")row.left=row.right=value;
    else{
      const other=side==="left"?"right":"left";
      if(value&&optionOf(limbCatalog[key],value)?.pair==="one"&&row[other]===value)row[other]=null;
      row[side]=value;
    }
    applyLimbChange();
  };
}
$("limbRestore").onclick=()=>{
  const st=limb.state;
  if(!st)return;
  if(st.original)setLimbFields(st.original.description,st.original.prompt);
  limb.state=null;
  syncLimbSelects();
  showLimbNote("已還原原圖動作。");
};
// Re-analysis replaces the text, so the chosen hand and leg options are
// applied again on the new draft, which becomes the new "original" text.
function reapplyLimbs(draft){
  if(!isSet(limb.state)||!draft.prompt)return draft;
  const before=searchText(limbCatalog,limb.state);
  const limbs=normalizeLimbs(limbCatalog,limb.state,draft.category);
  if(!limbs)return {...draft,note:(draft.note||"")+" 新分類不適用已選的手部或腿部動作，已取消。"};
  const base={description:draft.description||"",prompt:draft.prompt};
  const result=applyLimbs(limbCatalog,base,limbs);
  const dropped=before!==searchText(limbCatalog,limbs)?" 部分手腳動作不適用新分類，已取消。":"";
  return {...draft,description:result.description,prompt:result.prompt,
    limbs:{...limbs,original:base},note:(draft.note||"")+dropped};
}
function refreshCategories(){
  const select=editForm.elements.category,previous=select.value;
  const names=new Set([...categories,...draftCategories]);
  select.replaceChildren(...[...names].map(c=>new Option(c,c)));
  if(names.has(previous))select.value=previous;
}
function refreshNames(){
  const category=editForm.elements.category.value;
  const names=new Set([...poses,...queue.map(q=>q.fields)].filter(p=>p?.category===category&&p.name).map(p=>p.name));
  $("poseNames").replaceChildren(...[...names].map(n=>new Option(n,n)));
}
$("newCategory").onclick=()=>{
  $("categoryName").value="";$("categoryName").setCustomValidity("");
  $("categoryDialog").showModal();
};
$("categoryName").oninput=()=>$("categoryName").setCustomValidity("");
$("categoryForm").onsubmit=e=>{
  e.preventDefault();
  const input=$("categoryName");
  let category=input.value.trim();
  if(!category||category==="全部"||/[\p{C}\p{Zl}\p{Zp}]/u.test(category)){
    input.setCustomValidity("請輸入有效的分類名稱，不能使用「全部」。");
    input.reportValidity();return;
  }
  if(category==="臥姿")category="躺姿";
  if(!categories.includes(category))draftCategories.add(category);
  refreshCategories();
  editForm.elements.category.value=category;
  editForm.elements.category.dispatchEvent(new Event("input",{bubbles:true}));
  $("categoryDialog").close();
  editForm.elements.name.focus();
  editForm.elements.name.select();
};
const tagOptions={
  "坐姿":[...styleOptions["坐姿"],"分膝","單手近臉","托腮","垂手","持杯","持勺","側傾"],
  "倚牆":["側身","探頭","前臂貼牆","扶牆","指尖搭牆","肩靠牆","背靠牆","歪頭"],
  "斜倚":["側倚","屈肘支撐","手靠臉側","枕手","前臂平放","垂臂","肩頸特寫"],
  "躺姿":[...styleOptions["躺姿"],"前臂支撐","上身抬起","伸腿","腳踝交疊","回眸","手放身側","屈膝","屈肘","微笑"],
  "跪姿":[...styleOptions["跪姿"],"側身","轉頭","垂眸","屈肘"],
  "蹲姿":["低蹲","半蹲","併膝","屈肘","微前傾","扶物"],
  "彎腰":["俯身","深彎腰","屈膝","雙手下探","扶物","抬頭"]
};
function updatePoseTags(){
  const category=editForm.elements.category.value;
  const options=Object.hasOwn(tagOptions,category)?tagOptions[category]:null;
  $("poseTags").hidden=!options||editForm.elements.category.disabled;
  if($("poseTags").hidden)return;
  const tags=readFields().tags;
  $("poseTags").replaceChildren(...options.map(tag=>{
    const b=el("button","",tag);b.type="button";
    const style=styleOptions[category]?.includes(tag);
    const matches=t=>(style?searchable(t):t)===tag;
    const active=tags.some(matches);
    b.setAttribute("aria-pressed",active);
    b.onclick=()=>{
      // One seated leg position, but compatible actions such as 側躺 and 枕臂.
      const keep=category==="坐姿"&&style
        ?tags.filter(t=>!styleOptions[category].includes(searchable(t)))
        :tags.filter(t=>!matches(t));
      if(!active)keep.unshift(tag);
      editForm.elements.tags.value=keep.join("、");
      editForm.oninput();
    };
    return b;
  }));
}
function drawBones(points){
  const lines=[[0,1],[0,2],[1,3],[2,4],[5,6],[5,7],[7,9],[6,8],[8,10],[5,11],[6,12],[11,12],[11,13],[13,15],[12,14],[14,16]];
  const svg=$("skeleton");svg.replaceChildren();svg.style.display=$("bones").checked?"block":"none";
  function shape(tag,attrs){
    const node=document.createElementNS("http://www.w3.org/2000/svg",tag);
    for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);svg.append(node);
  }
  for(const [a,b] of lines)if(points[a]&&points[b])shape("line",{x1:points[a][0]*1000,y1:points[a][1]*1000,x2:points[b][0]*1000,y2:points[b][1]*1000,stroke:"#7cf8d1","stroke-width":7});
  points.forEach(p=>{if(p)shape("circle",{cx:p[0]*1000,cy:p[1]*1000,r:11,fill:"#fff",stroke:"#087557","stroke-width":4})});
}
$("bones").onchange=()=>{$("skeleton").style.display=$("bones").checked?"block":"none"};
function showEvidence(e){
  const box=$("evidence");box.replaceChildren();box.hidden=!e;
  if(!e)return;
  box.classList.toggle("review",e.conflict);
  const head=el("div","line");
  head.append(el("strong","",e.fallback?"僅關節推估":e.conflict?"需要核對":"雙模型 · 分類一致"),
    el("small","right",[e.device,e.seconds+" 秒"].filter(Boolean).join(" · ")));
  box.append(head,el("p","","RTMPose　"+e.jointCategory+" · "+(e.jointName||"未定位")));
  if(e.visual){
    const v=e.visual;
    box.append(el("p","","Qwen3-VL　分類 "+v.category+" · 景別 "+v.framing));
    const look=[v.subject,v.outfit,v.sceneNote].filter(Boolean).join("；");
    if(look)box.append(el("small","","外貌（含創作預設）、服裝與場景　"+look));
    const detail=el("details");
    detail.append(el("summary","","查看視覺模型原始判讀"),el("p","",v.observation),
      el("small","","支撐與腿部　"+v.support+" · "+v.limbs),
      el("small","","手臂與道具　"+v.hands+" · "+v.prop),
      el("small","","視線與表情　"+v.gaze+" · "+v.expression));
    if(v.name)detail.append(el("small","","原始名稱　"+v.name));
    box.append(detail);
  }
  box.append(el("small","",e.reason));
}
function showVisualChoices(item){
  const choices=item.evidence?.choices||[];
  const box=$("visualChoices");
  $("visualSuggestions").hidden=!choices.length;
  box.replaceChildren();
  choices.forEach((choice,index)=>{
    const line=el("label"),check=el("input");
    check.type="checkbox";check.checked=item.pick?.index===index;
    line.append(check,el("span","",choice.name),el("small","right",(index?"景別":"分類")+" · "+choice.category));
    check.onchange=()=>{
      const {name,category}=editForm.elements;
      const before=item.pick?.before||{name:name.value,category:category.value};
      const next=check.checked?choice:before;
      item.pick=check.checked?{index,before}:null;
      for(const node of box.querySelectorAll("input"))if(node!==check)node.checked=false;
      name.value=next.name;category.value=next.category;
      editForm.oninput();refreshNames();
      if(!existing)batchView(false);
    };
    box.append(line);
  });
}
function fill(item){
  activeDraft=item;
  poseRole.bind(item);
  for(const field of ["name","tags","category","description","prompt",
    "subject","subjectPrompt","outfit","outfitPrompt","sceneNote","scenePrompt"]){
    editForm.elements[field].value=field==="tags"?(item.fields?.tags||[]).join("、"):item.fields?.[field]||"";
  }
  $("editPhoto").src=item.src;
  $("source").textContent=item.label;
  $("note").textContent=item.note||"";
  showEvidence(item.evidence);
  showVisualChoices(item);refreshNames();
  drawBones(item.points||[]);
  editForm.querySelectorAll("input,textarea,select,button").forEach(node=>node.disabled=!item.fields);
  sync.show(item);
  updatePoseTags();
  limb.state=normalizeLimbs(limbCatalog,item.fields?.limbs,limbCategory());
  renderLimbSelects();syncLimbSelects();
  showLimbNote(isSet(limb.state)?limbSummary():"目前沿用原圖動作。");
  refreshCleanPose();
}
// A pasted appearance/outfit/scene summary inside the motion fields adds a
// second person to the prompt. Offer to move it out of the way.
function summaryLeft(){
  const fields=editForm.elements;
  return fields.description.value.trim()&&(motionOnly(fields.description.value)!==fields.description.value.trim()||
    motionOnly(fields.prompt.value)!==fields.prompt.value.trim());
}
function refreshCleanPose(){
  const button=$("cleanPose"),editable=!!activeDraft?.fields;
  button.hidden=!editable||!summaryLeft();
}
$("cleanPose").onclick=()=>{
  const fields=editForm.elements,zh=motionOnly(fields.description.value),en=motionOnly(fields.prompt.value);
  if(!zh||!en)return toast("動作欄只有外貌、服裝或場景摘要，沒有動作。請手動補上動作。");
  if(limb.state){
    const original=limb.state.original||{description:fields.description.value,prompt:fields.prompt.value};
    limb.state.original={description:motionOnly(original.description),prompt:motionOnly(original.prompt)};
    applyLimbChange();
  }else setLimbFields(zh,en);
  refreshCleanPose();
  toast("已清理動作欄中的外貌、服裝或場景摘要");
};
let previousDraft=null, originalPoints=[];
async function edit(p){
  const token=++run;
  existing=p;previousDraft=null;
  $("reanalyze").hidden=false;$("reanalyze").disabled=true;$("reanalyze").textContent="重新辨識";
  $("editTitle").textContent="編輯姿勢";$("batch").hidden=true;
  $("fields").hidden=$("save").hidden=$("remove").hidden=false;$("skip").hidden=true;
  $("save").disabled=false;$("save").textContent="儲存修改";$("bones").checked=false;
  fill({fields:{...p},character:p.character,src:photo(p),label:p.source==="示意"?"AI 生成示意圖":"我的照片",note:"動作提示詞會用於原景生圖與 V0.5 匯出。"});
  editor.showModal();
  const pts=await api("poses/"+p.id+"/points");
  if(token===run){originalPoints=pts;drawBones(pts);$("reanalyze").disabled=false}
}
$("reanalyze").onclick=async()=>{
  if(!existing||saving||busy)return;
  if(sync.pending()||sync.failure())return toast("請先完成英文同步，或取消勾選自動同步。");
  const item={character:activeDraft.character,src:photo(existing),label:$("source").textContent};
  const button=$("reanalyze");
  if(previousDraft){
    sync.reset();
    fill({...item,...previousDraft});previousDraft=null;button.textContent="重新辨識";
    return;
  }
  const token=run;
  const form=new FormData();form.append("model",model);
  busy=true;button.disabled=$("save").disabled=$("remove").disabled=true;
  $("poseRoleBar").inert=editForm.inert=true;button.textContent=isDual()?"雙模型辨識中，初次載入約需一分鐘…":"正在辨識…";
  try{
    const result=await api("poses/"+existing.id+"/analyze",form);
    if(token!==run)return;
    if(!result.draft.name){
      if(!result.evidence?.choices?.length){toast(result.draft.note);return}
      result.draft={...readFields(),note:"關節資訊不足，可選用 Qwen3-VL 建議。"};
    }else result.draft=reapplyLimbs(result.draft);
    if(result.evidence && existing.category !== result.draft.category){
      result.evidence.conflict=true;
      result.evidence.reason+=" 原分類為「"+existing.category+"」，請確認是否變更。";
    }
    previousDraft={fields:readFields(),points:originalPoints,note:$("note").textContent};
    sync.reset();
    fill({...item,fields:result.draft,points:result.points,evidence:result.evidence,note:"目前為預覽，儲存後才會取代原有圖文說明。"+result.draft.note});
  }finally{
    if(token===run){
      busy=false;$("poseRoleBar").inert=editForm.inert=false;button.disabled=$("save").disabled=$("remove").disabled=false;
      button.textContent=previousDraft?"還原辨識前內容":"重新辨識";
    }
  }
};
function batchView(refresh=true){
  const item=queue[current],ready=queue.filter(q=>q.fields).length;
  $("batchDrop").hidden=!!item;$("batchStatus").parentElement.hidden=!item;
  $("fields").hidden=$("skip").hidden=$("save").hidden=!item;
  $("skip").disabled=busy||saving;
  updateSave();
  $("batchStatus").textContent=busy?"辨識中 "+queue.filter(q=>q.done).length+" / "+queue.length:"共 "+queue.length+" 張 · 可加入 "+ready+" 張";
  $("queue").replaceChildren(...queue.map((q,i)=>{
    const b=el("button",i===current?"active":"");b.title=q.label;
    const mark=q.fields?(!q.fields.name||!q.fields.prompt?"補字":q.evidence?.conflict&&!q.pick?"核對":"✓"):q.done?"略過":"…";
    b.append(img(q.src,q.label),el("b",mark==="✓"?"":"warn",mark));
    b.onclick=()=>{current=i;batchView()};return b;
  }));
  if(!item)poseRole.bind(batchDefaults,true);
  else if(refresh)fill(item);
}
$("add").onclick=()=>{
  $("reanalyze").hidden=true;
  existing=null;current=0;$("editTitle").textContent="新增姿勢";$("batch").hidden=false;
  $("remove").hidden=true;$("bones").checked=true;
  $("analyzer").textContent=modeName()+"。"+(isDual()?"首次載入約需一分鐘，請優先檢查標示「核對」的照片。":"請在儲存前檢查名稱與描述。");
  batchView();editor.showModal();
};
editForm.oninput=e=>{
  const field=e?.target.name;
  const manual=activeDraft?.pick&&(field==="name"||field==="category");
  if(manual){
    activeDraft.pick=null;
    showVisualChoices(activeDraft);
  }
  if(!existing&&queue[current]?.fields)queue[current].fields=readFields();
  if(manual&&!existing)batchView(false);
  if(field==="category"){refreshNames();revalidateLimbs()}
  updatePoseTags();
  refreshCleanPose();
};
editForm.onsubmit=e=>{e.preventDefault();$("save").click()};
$("useZh").onclick=()=>{
  editForm.elements.prompt.value=editForm.elements.description.value;
  editForm.elements.prompt.dispatchEvent(new Event("input",{bubbles:true}));
};
$("copyPose").onclick=()=>{
  const text=motionOnly(editForm.elements.prompt.value);
  if(!text)return toast("請先填寫人物動作。");
  copy(text);
};
$("append").onclick=()=>$("batchFile").click();
fileInput("batchFile",async files=>{
  if(saving)return;
  let bad=0;
  for(const f of files){
    try{validatePhoto(f)}catch{bad++;continue}
    queue.push({character:batchDefaults.character,file:f,label:f.name,src:URL.createObjectURL(f),note:"等待辨識…"});
  }
  if(bad)toast("已略過 "+bad+" 張無效或超過 25 MB 的照片");
  if(busy){batchView(false);return}
  const token=run;busy=true;batchView();
  for(const q of queue){
    if(q.done)continue;
    const body=new FormData();body.append("photo",q.file);body.append("model",model);
    try{
      const r=await api("analyze",body);
      if(token!==run)return;
      q.points=r.points;
      if(r.exists||queue.some(other=>other.id===r.id))q.note="照片重複，儲存時將略過。";
      else{q.id=r.id;q.fields=r.draft;q.note=r.draft.note;q.evidence=r.evidence}
    }catch(e){q.note=e.message}
    if(token!==run)return;
    q.done=true;batchView(queue[current]===q);
  }
  busy=false;batchView(false);
},"batchDrop");
$("skip").onclick=()=>{
  sync.remove(queue[current]);
  URL.revokeObjectURL(queue.splice(current,1)[0].src);current=Math.max(0,Math.min(current,queue.length-1));batchView();
};
editor.oncancel=e=>{if(saving||(queue.length&&!confirm("放棄尚未儲存的照片與編輯？")))e.preventDefault()};
editor.onclose=()=>{
  activeDraft=null;draftCategories.clear();refreshCategories();sync.reset();run++;busy=false;existing=null;
  $("cleanPose").hidden=true;
  limb.state=null;
  batchDefaults.character=null;poseRole.bind(batchDefaults,true);
  $("poseRoleBar").inert=editForm.inert=false;$("remove").disabled=false;
  for(const q of queue)URL.revokeObjectURL(q.src);
  queue=[];$("editPhoto").removeAttribute("src");
};
$("remove").onclick=async()=>{
  if(!confirm("確定從圖庫刪除「"+existing.name+"」及其參考圖？"))return;
  await api("poses/"+existing.id,null,"DELETE");editor.close();await load();toast("已刪除姿勢");
};
$("save").onclick=async()=>{
  if(saving||busy||sync.pending())return;
  const failure=sync.failure();
  if(failure){
    if(!existing){current=queue.indexOf(failure.item);batchView()}
    if(failure.source!=="description")$("looks").open=true;
    editForm.elements[failure.source].focus();
    return toast("英文尚未同步，請重試、手動填寫英文或取消勾選自動同步。");
  }
  // Check the whole batch before the first write. A pasted model summary
  // belongs in the separate appearance, outfit and scene fields, so drop it
  // automatically; keep blocking when nothing but the summary is left.
  const drafts=existing?[readFields()]:queue.map(q=>q.fields);
  let cleaned=false;
  for(const [i,fields] of drafts.entries()){
    if(!fields)continue;
    const zh=fields.description?.trim()?motionOnly(fields.description):fields.description,
      en=fields.prompt?.trim()?motionOnly(fields.prompt):fields.prompt;
    if(zh===fields.description?.trim()&&en===fields.prompt?.trim())continue;
    if((fields.description?.trim()&&!zh)||(fields.prompt?.trim()&&!en)){
      if(!existing){current=i;batchView()}
      editForm.elements[zh?"prompt":"description"].focus();
      return toast("動作欄只有外貌、服裝或場景摘要，沒有動作。請補上動作，外貌與服裝請填下方對應欄位。");
    }
    fields.description=zh;fields.prompt=en;cleaned=true;
    const draft=existing||queue[i];
    if(draft===activeDraft)setLimbFields(zh,en);
    if(draft===activeDraft&&limb.state)limb.state.original={description:zh,prompt:en};
  }
  if(cleaned)refreshCleanPose();
  if(existing&&!editForm.reportValidity())return;
  saving=true;$("poseRoleBar").inert=true;$("save").disabled=true;$("skip").disabled=true;editForm.inert=true;
  try{
    if(existing){
      await api("poses/"+existing.id,{...existing,...drafts[0],character:activeDraft.character??null,refreshPoints:!!previousDraft},"PUT");editor.close();await load();toast("已更新姿勢");return;
    }
    const first=queue.findIndex(q=>q.fields&&["name","description","prompt"].some(k=>!q.fields[k]?.trim()));
    if(first!==-1){current=first;batchView();editForm.reportValidity();toast("請先補齊第 "+(first+1)+" 張的名稱與描述，或移除此張。");return}
    let n=0,last;
    for(const [i,q] of queue.entries()){
      if(!q.fields)continue;
      const form=new FormData();form.append("photo",q.file);form.append("fields",JSON.stringify({...q.fields,character:q.character}));
      try{
        const r=await api("poses",form);if(r.added){n++;last=r.id}
        q.fields=null;q.note="已儲存或已存在";$("save").textContent="已加入 "+n+" 張";
      }catch(e){current=i;batchView();await load(last);throw e}
    }
    const skipped=queue.length-n;editor.close();await load(last);clearFilters();
    toast("已加入 "+n+" 個姿勢"+(skipped?"，略過 "+skipped+" 張":""));
  }finally{saving=false;$("poseRoleBar").inert=false;editForm.inert=false;$("skip").disabled=false;updateSave()}
};

$("manage").onclick=()=>$("data").showModal();
$("roleManage").onclick=()=>{
  $("manage").click();
  $("charExport").focus({preventScroll:true});
  $("roleDataTitle").scrollIntoView({block:"center"});
};
$("charImport").onclick=()=>$("charImportFile").click();
fileInput("charImportFile",async ([f])=>{
  if(f.size>4*1024*1024)return toast("角色資料庫 JSON 請小於 4 MB。");
  const form=new FormData();form.append("file",f);form.append("overwrite",$("charOverwrite").checked?"1":"0");
  $("charImport").disabled=true;$("charImportStatus").textContent="匯入中…";
  try{
    const r=await api("characters/import",form);
    $("charImportStatus").textContent="新增 "+r.added+" 位，更新 "+r.changed+" 位，略過 "+r.skipped+" 位。";
    await character.reload();
  }catch(e){$("charImportStatus").textContent=e.message}
  finally{$("charImport").disabled=false}
});
$("backfill").onclick=async()=>{
  const status=$("backfillStatus"),button=$("backfill");
  if(!isDual())return toast("批次補齊需要先在設定套用「雙模型」辨識方式。");
  const todo=poses.filter(p=>!p.subjectPrompt&&!p.outfitPrompt&&!p.scenePrompt);
  if(!todo.length)return toast("所有照片都已標注外貌、服裝或場景。");
  if(!confirm("將以本機雙模型重新辨識 "+todo.length+" 張照片，只補空白的外貌、服裝與場景欄位，不改動其他內容。開始？"))return;
  button.disabled=true;let done=0,fail=0;
  for(const [i,p] of todo.entries()){
    status.textContent="補齊中 "+(i+1)+" / "+todo.length+"，可保持視窗開啟。";
    try{
      const form=new FormData();form.append("model","@dual");
      const r=await api("poses/"+p.id+"/analyze",form),d=r.draft||{};
      const merged={...p};
      for(const k of ["subject","subjectPrompt","outfit","outfitPrompt","sceneNote","scenePrompt"])
        if(!p[k]&&d[k])merged[k]=d[k];
      if(merged.subjectPrompt||merged.outfitPrompt||merged.scenePrompt){
        await api("poses/"+p.id,merged,"PUT");done++;
      }
    }catch(e){fail++}
  }
  status.textContent="已補齊 "+done+" 張"+(fail?"，"+fail+" 張失敗":"")+"。";
  button.disabled=false;await load();
};
$("restore").onclick=()=>$("restoreFile").click();
fileInput("restoreFile",async ([f])=>{
  const form=new FormData();form.append("backup",f);form.append("overwrite",$("overwrite").checked?"1":"0");
  $("restore").disabled=true;$("restoreStatus").textContent="正在檢查備份…";
  try{
    const r=await api("restore",form);
    const c=r.characters||{added:0,changed:0};
    $("restoreStatus").textContent="新增 "+r.added+" 筆，更新 "+r.changed+" 筆，略過 "+r.skipped+" 筆。角色資料庫新增 "+c.added+" 位，更新 "+c.changed+" 位。";
    await load();await character.reload();clearFilters();
  }catch(e){$("restoreStatus").textContent=e.message}
  finally{$("restore").disabled=false}
});
$("legacy").onclick=()=>{
  const pose=results().map(p=>({label:p.name+" · "+p.id.slice(0,6),prompt:poseMotion(p)}));
  if(pose.some(p=>!p.prompt))return toast("部分姿勢缺少動作描述，請先核對再匯出。");
  saveBlob(new Blob([JSON.stringify({pose},null,2)],{type:"application/json"}),"Posefolio-V0.5.json");
};
await load();
const params=new URLSearchParams(location.search);
const rawCategory=params.get("category")||"";
const requested=searchable(rawCategory);
const initialCategory=categories.includes(rawCategory)?rawCategory:requested==="俯身"?"彎腰":requested==="俯臥"?"躺姿":requested;
if(categories.includes(initialCategory)){
  kind=initialCategory;
  const style=requested==="俯臥"?requested:searchable(params.get("style")||"");
  if(Object.hasOwn(styleOptions,kind)&&styleOptions[kind].includes(style))styleFilter=style;
  select(results()[0]||chosen);render();
}
