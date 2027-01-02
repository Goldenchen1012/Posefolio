import {$,api,el,img,toast,copy,saveBlob,fileInput,validatePhoto} from "./ui.js";
import {sceneGroups} from "./scenes.js";
import {NSFW_NOTE,buildPrompt,handBasePrompt,motionOnly,poseMotion,subjectMotion,portraitSubject,referenceInstruction,referenceSetting,resolveFrame,singleNegatives} from "./prompts.js";
import {GENITAL_TERM,stripExpression,heroineBlocks as roleBlocks} from "./heroine.js";

// 保留原照固定排第一，自訂文字與參考照固定排最後，任何分類下都看得到。
const KEEP=["保留原照服裝","Keep the original outfit, including details and accessories."];
const CUSTOM=["自訂服裝文字","custom"],CLOTH=["使用服裝參考照","cloth"];
const BLUE_DRESS="an opaque powder-blue short-sleeved cotton midi dress with a fitted waist, square neckline and small buttons down the front";
const outfitCats=[
  {id:"nsfw",name:"NSFW 成人 18+",nsfw:true,items:[
    ["全裸","completely nude, artistic fine-art nude photography, natural body, no clothing"],
    ["全裸＋雙手遮胸","nude with both arms crossed covering the chest"],
    ["全裸側身背影","nude rear view, looking back over her shoulder"],
    ["只穿內褲","topless, wearing only plain cotton briefs"],
    ["只穿蕾絲內褲","topless, wearing only black lace panties"],
    ["只穿丁字褲","topless, wearing only a black thong"],
    ["只穿上衣（下身裸）","wearing only an oversized T-shirt, bottomless"],
    ["內褲半脫","topless, panties pulled halfway down the thighs"],
    ["胸罩下拉","bra pulled down below the breasts, breasts exposed"],
    ["上衣掀起","T-shirt lifted up to expose the breasts"],
    ["透明濕身襯衫","wet translucent white shirt, no bra"],
    ["開襟浴袍半脫","bathrobe loosely open, one shoulder slipping down"],
    ["毛巾裹身露肩","wrapped in a bath towel, shoulders and one leg bare"],
    ["情趣睡衣","sheer see-through lingerie nightgown"],
    ["上身裸＋瑜珈褲","topless, wearing high-waisted yoga leggings only"]
  ]},
  {id:"lingerie",name:"內衣居家",items:[
    ["黑色蕾絲內衣組","a black lace bra and matching panties"],
    ["白色純棉內衣組","a white cotton bra and panties set"],
    ["絲質睡衣","an opaque silk slip nightgown"],
    ["絲質睡袍","a satin robe loosely tied at the waist"],
    ["薄紗睡衣","a translucent chiffon babydoll nightgown"],
    ["寬大T恤＋短褲","an oversized T-shirt and cotton shorts"],
    ["圍裙","an apron worn over bare skin"]
  ]},
  {id:"daily",name:"日常休閒",items:[
    ["白襯衫與牛仔褲","a crisp buttoned white shirt and straight-leg blue jeans"],
    ["白T＋牛仔褲","a white T-shirt and light-wash blue jeans"],
    ["連帽衛衣＋短褲","a relaxed hoodie and denim shorts"],
    ["寬大毛衣","a relaxed oversized knit sweater and a pleated skirt"],
    ["格紋襯衫＋A字裙","a plaid flannel shirt tucked into an A-line skirt"],
    ["針織開襟外套＋長裙","a cream knit cardigan over a long pleated skirt"],
    ["背心＋熱褲","a fitted tank top and high-waisted denim shorts"],
    ["牛仔外套＋長裙","a cropped denim jacket over a flowing midi skirt"]
  ]},
  {id:"dress",name:"洋裝裙裝",items:[
    ["粉藍方領洋裝",BLUE_DRESS],
    ["米白亞麻長裙","a cream linen maxi dress with a softly gathered waist"],
    ["黑色小洋裝","a fitted black cocktail dress, knee length"],
    ["白色露背長禮服","an elegant white backless evening gown"],
    ["紅色緞面吊帶裙","a red satin slip dress with thin straps"],
    ["碎花洋裝","a small floral print summer dress with short sleeves"],
    ["牛仔吊帶褲","denim overalls over a white tank top"]
  ]},
  {id:"costume",name:"制服角色",items:[
    ["日系水手服","a Japanese-style navy sailor school uniform"],
    ["OL白襯衫＋鉛筆裙","a white blouse with a high-waisted pencil skirt"],
    ["和服浴衣","a light cotton yukata with a floral sash"],
    ["女僕裝","a classic black-and-white maid costume with an apron"],
    ["啦啦隊服","a cheerleader uniform with a pleated mini skirt"]
  ]},
  {id:"formal",name:"正式上班",items:[
    ["黑色西裝套裝","a tailored black blazer over a white blouse with matching black trousers"],
    ["白襯衫＋窄裙","a crisp white shirt and a navy pencil skirt"],
    ["晚禮服","a long elegant evening gown"],
    ["套裝＋低胸上衣","a tailored blazer over a deep neckline camisole"]
  ]},
  {id:"sport",name:"運動",items:[
    ["運動套裝","a sports top and high-waisted athletic shorts"],
    ["網球裙裝","a tennis dress with a pleated skirt"],
    ["單車褲＋運動內衣","a sports bra and biker shorts"],
    ["瑜珈服","a sports bra and high-waisted yoga leggings"]
  ]},
  {id:"swim",name:"泳裝",items:[
    ["連身泳裝","a classic one-piece swimsuit"],
    ["比基尼","a two-piece bikini"],
    ["高衩連身泳衣","a high-cut one-piece swimsuit"],
    ["細帶比基尼","a string bikini"],
    ["泳裝半脫","a bikini with one strap slipping off the shoulder"]
  ]}
];
const nsfwValues=new Set(outfitCats.filter(c=>c.nsfw).flatMap(c=>c.items.map(i=>i[1])));
const LS_CAT="posefolio.outfitCat",LS_WEAR="posefolio.outfit";
const store={
  get(k){try{return localStorage.getItem(k)||""}catch{return ""}},
  set(k,v){try{localStorage.setItem(k,v)}catch{}},
  del(k){try{localStorage.removeItem(k)}catch{}}
};
function figure(url,label){
  const f=el("figure");f.append(img(url,label),el("figcaption","",label));return f;
}
export function studio(photo){
  const state={key:"",hasKey:false};
  // The heroine panel sends its settings, name and prompt blocks with every change.
  let heroine=null;
  const usePoseRole=$("usePoseRole");
  const poseRole=()=>usePoseRole.checked ? pose?.character : null;
  const heroineLabel=()=>poseRole()?.name || heroine?.label || "未儲存的調整";
  function heroineBlocks(){
    const role=poseRole();
    return role && heroine?.options ? roleBlocks(role.settings,heroine.options,role.scope) : heroine?.blocks || null;
  }
  document.addEventListener("characterchange",e=>{
    if(heroine) usePoseRole.checked=false;
    heroine=e.detail;
    compose();
  });
  usePoseRole.onchange=compose;
  const media={},wear=$("wear"),catSel=$("wearCat"),age=$("wear18");
  const usePoseOutfit=$("usePoseOutfit"),poseOutfitOption=new Option("參考姿勢的服裝","pose");
  poseOutfitOption.disabled=true;
  let previousWear=KEEP[1];
  const scene=$("scene"),customScene=$("customScene"),preserve=$("preserve");
  const usePoseScene=$("usePoseScene"),poseSceneOption=$("poseSceneOption");
  let previousScene="original";
  for(const [group,items] of sceneGroups){
    const section=el("optgroup");section.label=group;
    for(const [id,name,hint,prompt] of items){
      const option=new Option(name,id);
      option.dataset.hint=hint;option.dataset.prompt=prompt;
      section.append(option);
    }
    scene.append(section);
  }
  function selectScene(id){
    if(id!=="pose")previousScene=id;
    scene.value=id;
    usePoseScene.checked=id==="pose";
    preserve.checked=id==="original";
    customScene.hidden=id!=="custom";
    $("sceneHint").textContent=scene.selectedOptions[0].dataset.hint||
      (preserve.checked?"沿用構圖與光線":id==="free"?"由模型決定":"可輸入地點與光線");
  }
  function updatePoseChoice(input,option,preview,label,zh,en){
    const note=zh?.trim(),description=en?.trim()||note||"";
    option.dataset.prompt=description;
    input.disabled=option.disabled=!description;
    preview.textContent=note||description||(pose?"尚無"+label+"，請在「查看詳情」補上。":"請先選擇參考姿勢。");
    preview.title=description;
  }
  selectScene("original");
  usePoseScene.onchange=()=>{selectScene(usePoseScene.checked?"pose":previousScene);compose()};
  scene.onchange=()=>{selectScene(scene.value);compose()};
  preserve.oninput=()=>{selectScene(preserve.checked?"original":"free");compose()};
  let pose=null,result=null,task=null;
  catSel.add(new Option("全部分類","all"));
  outfitCats.forEach(c=>catSel.add(new Option(c.name,c.id)));
  const savedCat=store.get(LS_CAT),savedWear=store.get(LS_WEAR);
  catSel.value=outfitCats.some(c=>c.id===savedCat)?savedCat:"all";
  function fill(catId,value){
    const cats=outfitCats.filter(c=>catId==="all"||c.id===catId);
    wear.replaceChildren(new Option(KEEP[0],KEEP[1]),poseOutfitOption);
    for(const c of cats){
      const g=el("optgroup");g.label=c.name;
      c.items.forEach(([l,v])=>g.append(new Option(l,v)));
      wear.append(g);
    }
    wear.append(new Option(CUSTOM[0],CUSTOM[1]),new Option(CLOTH[0],CLOTH[1]));
    wear.value=[...wear.options].some(o=>!o.disabled&&o.value===value)?value:catId!=="all"&&cats.length?cats[0].items[0][1]:KEEP[1];
    syncOutfit();
  }
  function syncOutfit(){
    usePoseOutfit.checked=wear.value===poseOutfitOption.value;
    if(!usePoseOutfit.checked)previousWear=wear.value;
    age.hidden=usePoseOutfit.checked||!(catSel.value==="nsfw"||nsfwValues.has(wear.value));
  }
  function selectOutfit(cat,value){
    catSel.value=cat;fill(cat,value);store.set(LS_CAT,cat);store.set(LS_WEAR,previousWear);
  }
  fill(catSel.value,savedWear||KEEP[1]);
  wear.onchange=()=>{syncOutfit();store.set(LS_WEAR,previousWear);compose()};
  catSel.onchange=()=>{selectOutfit(catSel.value,"");compose()};
  usePoseOutfit.onchange=()=>{
    wear.value=usePoseOutfit.checked?poseOutfitOption.value:previousWear;
    syncOutfit();compose();
  };
  function file(role,file){
    if(file)validatePhoto(file);
    if(media[role])URL.revokeObjectURL(media[role].url);
    const preview=$(role+"Preview");
    media[role]=file?{file,url:URL.createObjectURL(file)}:null;
    $(role+"Drop").hidden=!!file;preview.hidden=!file;
    const image=preview.querySelector("img");
    if(file)image.src=media[role].url;else image.removeAttribute("src");
    if(role==="target")compose();
  }
  for(const role of ["target","cloth"]){
    fileInput(role+"File",([f])=>file(role,f),role+"Drop");
    const box=$(role+"Preview");
    box.querySelector(".icon").onclick=()=>file(role,null);
    box.querySelector(".replace").onclick=()=>$(role+"File").click();
  }
  const modeSelect=$("promptMode"),legacy=$("legacyPrompt"),prompt=$("prompt");
  const activeMode=()=>legacy.checked?"legacy":modeSelect.value;
  const modeName=()=>legacy.checked?"舊版提示詞":modeSelect.selectedOptions[0].textContent;
  const hints={
    turbo:"以逗號分隔寫真短語。在 Venice 使用時，請將「複製正向」的內容貼到主提示欄。",
    compact:"用簡短英文描述人物、動作與場景，省略權重。貼到 Venice 時請按「複製正向」。",
    natural:"以完整英文句子描述人物、動作與拍攝環境。",
    multi:"依上傳順序標明原照、姿勢與服裝，適合直接生成。",
    legacy:"已套用舊版完整編輯指令。取消勾選即可回到所選模式。"
  };
  const singleSubject=$("singleSubject"),frameSelect=$("photoFrame"),negative=$("negativePrompt");
  // Only remove exclusions this switch added. A hand-edited negative prompt
  // should otherwise survive changes to camera, pose and prompt mode.
  let exclusionsOn=false,negativeDraft=null;
  function setTerm(term,present){
    const terms=negative.value.split(/[,，\n]/).map(t=>t.trim()).filter(Boolean);
    const at=terms.findIndex(t=>t.toLowerCase()===term);
    if(present&&at<0)terms.push(term);
    else if(!present&&at>=0)terms.splice(at,1);
    else return;
    negative.value=terms.join(", ");
  }
  // Private heroine options only apply to NSFW outfits; they replace the default
  // "exposed genitals" exclusion, which comes back when the outfit changes.
  let genitalOff=false;
  function syncGenital(remove){
    if(remove){setTerm(GENITAL_TERM,false);genitalOff=true}
    else if(genitalOff){setTerm(GENITAL_TERM,true);genitalOff=false}
  }
  function syncNegatives(enabled){
    if(enabled===exclusionsOn)return;
    exclusionsOn=enabled;
    if(enabled){
      const base=negative.value;
      if(negativeDraft?.base!==base){
        const existing=new Set(base.split(/[,，\n]/).map(t=>t.trim().toLowerCase()));
        const added=singleNegatives.filter(term=>!existing.has(term));
        negativeDraft={base,added,text:[base,...added].filter(Boolean).join(", ")};
      }
      negative.value=negativeDraft.text;
    }else{
      const {added,text}=negativeDraft;
      if(negative.value!==text){
        // Remember edits (including removed terms) for the return from legacy.
        negativeDraft.text=negative.value;
        negativeDraft.base=negative.value.split(",").filter(term=>!added.includes(term.trim())).join(",").trimStart();
      }
      negative.value=negativeDraft.base;
    }
  }
  function syncComposition(mode){
    const old=mode==="legacy";
    $("composition").hidden=old;
    syncNegatives(!old&&singleSubject.checked);
    const auto=resolveFrame(pose);
    const frame=old?null:resolveFrame(pose,frameSelect.value);
    frameSelect.options[0].textContent=auto?"自動 · "+auto.label:"依姿勢自動";
    $("frameHint").textContent=!pose?"請先選擇參考姿勢。":frame?.hint||
      (preserve.checked?"沿用人物原照的構圖。":"不另指定構圖，依場景取景。");
    $("preserveLabel").textContent=frame?"保留原場景與光線":"保留原場景、構圖與光線";
    if(preserve.checked)$("sceneHint").textContent=frame?"沿用背景與光線":"沿用構圖與光線";
    $("poreTexture").textContent=mode==="turbo"?"保留毛孔 (1.15)":"保留毛孔";
  }
  singleSubject.onchange=frameSelect.onchange=compose;
  const drafts=new Map();
  let base="";
  const handSteps=$("handSteps");
  function syncHandSteps(){
    handSteps.hidden=legacy.checked||!handBasePrompt(base)||!handBasePrompt(prompt.value);
    if(handSteps.hidden)handSteps.open=false;
  }
  prompt.oninput=()=>{
    drafts.set(activeMode(),{base,text:prompt.value});
    syncHandSteps();
  };
  modeSelect.onchange=legacy.onchange=compose;
  for(const control of $("photoSettings").querySelectorAll("select"))control.onchange=compose;

  function cameraSetting(id,enabled){
    const control=$(id);
    // Display "依場景" while locked and restore the user's choice when unlocked.
    if(enabled&&control.disabled)control.value=control.dataset.choice||"";
    if(!enabled&&!control.disabled){
      control.dataset.choice=control.value;
      control.value="";
    }
    control.disabled=!enabled;
    return control.value;
  }
  function cameraOptions(){
    const locked=preserve.checked,lightAllowed=["free","custom"].includes(scene.value);
    $("photoHint").textContent=locked?"沿用原照的拍攝角度與光線。構圖在第 5 步選擇。":
      usePoseScene.checked?"拍攝角度與光線沿用參考姿勢的場景描述。":
      lightAllowed?"自訂場景若已描述光線，可選「依場景」。":"預設場景已包含光線。自訂或不指定場景時可另選光線。";
    return {
      style:$("photoStyle").value,texture:$("skinTexture").value,
      lens:$("photoLens").value,depth:$("photoDepth").value,
      frame:frameSelect.value,pores:$("poreTexture").selected,
      angle:cameraSetting("photoAngle",!locked&&!usePoseScene.checked),
      light:cameraSetting("photoLight",lightAllowed)
    };
  }
  function compose(){
    const mode=activeMode(),photoMode=["turbo","compact","natural"].includes(mode);
    const nsfw=nsfwValues.has(wear.value);
    syncComposition(mode);
    const hero=heroineBlocks();
    $("currentRole").textContent=hero ? heroineLabel()+(poseRole()?" · 取自姿勢":"") : "未套用";
    $("currentRole").title=$("currentRole").textContent;
    $("useLook").disabled=!!poseRole();
    syncGenital(!legacy.checked&&nsfw&&!!hero?.priv.length);
    modeSelect.disabled=legacy.checked;
    $("modeHint").textContent=hints[mode]+(photoMode&&!media.target&&
      (preserve.checked||wear.value===KEEP[1])?" 未上傳原照時，會略過需沿用原照的內容。":"");
    $("photoSettings").hidden=!photoMode;
    $("clothBlock").hidden=wear.value!=="cloth";$("custom").hidden=wear.value!=="custom";
    const useLook=!poseRole()&&$("useLook").checked;
    $("subjectHint").hidden=legacy.checked&&!(useLook&&pose?.subjectPrompt);
    const camera=cameraOptions();
    if(!pose){base=prompt.value="";syncHandSteps();return}
    const setting=scene.value==="custom"?customScene.value.trim():scene.selectedOptions[0].dataset.prompt;
    const outfit=usePoseOutfit.checked?poseOutfitOption.dataset.prompt:
      wear.value===KEEP[1]?null:wear.value===CUSTOM[1]?$("custom").value.trim():wear.value;
    const references={poseScene:usePoseScene.checked,poseOutfit:usePoseOutfit.checked};
    const sceneNote=$("sceneStatus");
    const enhanced=photoMode&&references.poseScene&&referenceSetting({setting,pose,mode,extra:$("extra").value.trim()})!==setting;
    sceneNote.textContent=preserve.checked&&!media.target&&photoMode
      ?"未上傳人物原照，複製的提示詞不含場景。可勾選「沿用參考姿勢的場景」或在上方選擇地點。"
      :enhanced?"這筆場景只有地點標籤，已補入建議布景。可在「自訂場景」改寫。":"";
    sceneNote.hidden=!sceneNote.textContent;
    base=legacy.checked?originalPrompt(setting,outfit,references,hero,nsfw):buildPrompt({
      mode,pose,useLook,hasTarget:!!media.target,ref:$("useRef").checked,cloth:wear.value===CLOTH[1],
      outfit,original:preserve.checked,setting,...references,
      camera,singleSubject:singleSubject.checked,extra:$("extra").value.trim(),heroine:hero,nsfw
    });
    const draft=drafts.get(mode);
    prompt.value=draft?.base===base?draft.text:base;
    syncHandSteps();
  }
  function originalPrompt(setting,outfit,references,hero,nsfw){
    const use=$("useRef").checked;
    const change=hero?"the pose, outfit and hairstyle":"the pose and requested outfit";
    const lines=[hero?"Edit image 1 into one natural photograph of the same adult subject. Preserve facial identity.":
      "Edit image 1 into one natural photograph of the same adult subject. Preserve facial identity, age, hairstyle, skin tone and body proportions."];
    if(scene.value==="original")lines.push("Keep the exact setting of image 1, including background objects, lighting, shadows, viewpoint, framing and aspect ratio. Change only "+change+". Adapt any necessary support to existing furniture when possible.");
    else if(setting){
      lines.push("Replace the setting of image 1 with the following scene: "+setting);
      lines.push("Keep the original aspect ratio. Match the subject's lighting, perspective and contact shadows to the new scene. Use suitable surfaces or furniture there to support the requested pose.");
    }
    if(use)lines.push(referenceInstruction(references,true));
    const action=poseMotion(pose);
    if(!action)return "";
    const motion=hero?subjectMotion(action):action;
    const target=hero?.overridesPose?stripExpression(motion):motion;
    if(target)lines.push("Target pose: "+target);
    if(!poseRole()&&$("useLook").checked&&pose.subjectPrompt)lines.push("Match the reference person's appearance: "+portraitSubject(pose.subjectPrompt)+".");
    if(hero?.line)lines.push("Heroine look: "+hero.line+".");
    if(hero?.expression)lines.push("Expression: "+hero.expression+".");
    if(hero&&nsfw&&hero.priv.length)lines.push("Show: "+hero.priv.join(", ")+".");
    if(outfit===null)lines.push(KEEP[1]);
    else if(wear.value===CLOTH[1])lines.push("Use only the outfit from image "+(use?3:2)+", matching its materials, colors and cut. Ignore that image's model and background.");
    else lines.push("Dress the person in "+outfit.replace(/^wearing\s+/i,"").replace(/[.。]+$/,"")+".");
    if(nsfw)lines.push(NSFW_NOTE);
    if($("extra").value.trim())lines.push($("extra").value.trim());
    lines.push("Keep natural anatomy, plausible balance, realistic contact points and fabric folds. No duplicate people, extra limbs, text, borders or collage.");
    return lines.join("\n");
  }
  state.select=p=>{
    if(pose?.id!==p?.id)drafts.clear();
    pose=p;
    if(!p?.character)usePoseRole.checked=false;
    $("poseRoleChoice").hidden=!p?.character;
    $("poseRolePreview").textContent=p?.character
      ? p.character.name+" · "+(p.character.scope==="look"?"只套用造型與表情":"全部外貌")+"。勾選後優先使用這份設定。"
      : "";
    const notice=$("motionNotice");
    notice.hidden=!p||motionOnly(p.prompt)===p.prompt.trim();
    if(!notice.hidden){
      const fallback=motionOnly(p.prompt)?"已略過動作欄中的外貌、服裝與場景摘要。":
        motionOnly(p.description)?"英文動作欄是外貌摘要，暫用中文描述。":
        poseMotion(p)?"中英文動作欄都是外貌摘要，暫用名稱與標籤推估動作。":"動作欄缺少姿勢描述。";
      notice.textContent=fallback+"請到「查看詳情」核對動作。";
    }
    updatePoseChoice(usePoseOutfit,poseOutfitOption,$("poseOutfitPreview"),"服裝",p?.outfit,p?.outfitPrompt);
    updatePoseChoice(usePoseScene,poseSceneOption,$("poseScenePreview"),"場景",p?.sceneNote,p?.scenePrompt);
    if(usePoseOutfit.checked&&usePoseOutfit.disabled){wear.value=previousWear;syncOutfit()}
    if(usePoseScene.checked&&usePoseScene.disabled)selectScene(previousScene);
    compose();
  };
  for(const id of ["custom","customScene","extra","useRef","useLook"])$(id).oninput=compose;
  $("reset").onclick=()=>{
    file("target",null);file("cloth",null);
    catSel.value="all";fill("all",KEEP[1]);store.del(LS_CAT);store.del(LS_WEAR);
    $("custom").value=$("extra").value=customScene.value="";$("useRef").checked=true;$("useLook").checked=false;
    usePoseRole.checked=false;
    drafts.clear();modeSelect.value="turbo";legacy.checked=false;
    for(const control of $("photoSettings").querySelectorAll("select")){
      control.selectedIndex=0;
      delete control.dataset.choice;
    }
    singleSubject.checked=true;frameSelect.value="auto";
    exclusionsOn=false;negativeDraft=null;negative.value=negative.defaultValue;
    $("photoSettings").open=false;
    selectScene("original");
    compose();$("advanced").open=false;toast("已重設生圖選項");
  };
  $("mobile").onclick=()=>$("studio").scrollIntoView({behavior:"smooth"});
  new IntersectionObserver(([e])=>$("mobile").classList.toggle("inStudio",e.isIntersecting)).observe($("studio"));

  function showExample(){
    $("resultTitle").textContent="原景換裝與姿勢示範";
    $("comparison").replaceChildren(figure("/static/original.jpg","人物原照"),figure("/static/gesture.jpg","姿勢參考"),figure("/static/example.png","換姿勢與服裝後"));
    $("caption").textContent="以掀簾照為原圖，改成雙手持噴霧瓶、穿粉藍方領洋裝。三張均為 AI 示意圖，成品由內建影像工具預先生成，實際效果依模型與原照而異。";
    $("downloadResult").href="/static/example.png";$("try").hidden=false;$("result").showModal();
  }
  $("example").onclick=showExample;
  async function useExample(){
    const r=await fetch("/static/original.jpg");
    file("target",new File([await r.blob()],"example.jpg",{type:"image/jpeg"}));
  }
  $("try").onclick=async()=>{
    $("try").disabled=true;
    try{await useExample()}finally{$("try").disabled=false}
    drafts.clear();
    $("result").close();selectOutfit("dress",BLUE_DRESS);
    selectScene("original");$("useRef").checked=true;$("useLook").checked=false;$("extra").value="";
    if(!state.example())toast("圖庫已移除此範例姿勢，請另選參考圖。");
    compose();$("studio").scrollIntoView({behavior:"smooth",block:"nearest"});
  };
  $("useExample").onclick=useExample;
  function verify(requireTarget){
    if(!pose)throw Error("請先在圖庫選擇姿勢。");
    if(requireTarget&&!media.target)throw Error("請先上傳人物原照，或按「試用範例」。");
    if(wear.value==="custom"&&!$("custom").value.trim())throw Error("請先填寫服裝描述。");
    if(scene.value==="custom"&&!customScene.value.trim()){
      customScene.focus();throw Error("請先填寫自訂場景描述。");
    }
    if(requireTarget&&wear.value==="cloth"&&!media.cloth)throw Error("請提供服裝參考照。");
    if(!$("prompt").value.trim())throw Error("提示詞不可留空。");
  }
  function payload(){
    verify(true);
    const form=new FormData();form.append("photo",media.target.file);
    form.append("prompt",$("prompt").value);
    if($("useRef").checked)form.append("reference",pose.id);
    if(wear.value==="cloth")form.append("outfit",media.cloth.file);
    return form;
  }
  function copyPrompt(includeNegative){
    try{verify(false)}catch(e){toast(e.message);return}
    const positive=prompt.value;
    if(includeNegative){
      copy("Positive prompt:\n"+positive+"\n\nNegative prompt:\n"+negative.value,
        "已複製正負兩段，請勿一起貼進同一欄。");
    }else{
      copy(positive,"已複製正向提示詞");
    }
  }
  $("copyHandBase").onclick=()=>{
    try{verify(false)}catch(e){toast(e.message);return}
    const text=handBasePrompt(prompt.value);
    if(text)copy(text,"已複製握拳底圖提示詞，原本的正向提示詞已保留。");
  };
  $("copyHandEdit").onclick=()=>copy(
    "Edit only the masked fist. Extend its index and middle fingers upward and slightly apart. "+
    "Keep the thumb folded over the curled ring and little fingers. Preserve the wrist position, skin tone, lighting and everything outside the mask.",
    "已複製手指重繪提示詞，請搭配局部遮罩使用。"
  );
  $("copy").onclick=()=>copyPrompt(true);
  $("copyPositive").onclick=()=>copyPrompt(false);
  $("copyNegative").onclick=()=>copy(negative.value,"已複製負向提示詞，請貼到負向欄。");
  $("bundle").onclick=async()=>{
    $("bundle").disabled=true;
    try{saveBlob(await api("bundle",payload()),"Posefolio-kit.zip")}
    finally{$("bundle").disabled=false}
  };
  $("generate").onclick=async()=>{
    verify(true);
    if(!state.key&&!state.hasKey){state.openSettings();toast("直接生圖需要 Krea API 金鑰，也可使用「下載素材包」。");return}
    const items=[figure(media.target.url,"原照")];
    if($("useRef").checked)items.push(figure(photo(pose),"姿勢"));
    if(wear.value==="cloth")items.push(figure(media.cloth.url,"服裝"));
    $("confirmScene").textContent="場景選擇　"+scene.selectedOptions[0].textContent;
    $("confirmMode").textContent="提示詞　"+modeName();
    $("confirmHeroine").textContent="女主角　"+(heroineBlocks()?heroineLabel():"不套用");
    $("uploads").replaceChildren(...items);$("confirmGen").showModal();
  };
  function showResult(){
    $("resultTitle").textContent="生成結果";
    const items=[figure(result.original,"人物原照")];
    if(result.reference)items.push(figure(result.reference,"姿勢參考"));
    items.push(figure(result.url,"生成照片"));
    $("comparison").replaceChildren(...items);$("caption").textContent=result.label;
    $("try").hidden=true;$("downloadResult").href=result.url;$("result").showModal();
  }
  function progress(t){$("progress").textContent=t;$("progress").hidden=false}
  function headers(){return state.key?{"X-Krea-Key":state.key}:{}}
  async function generate(resume){
    $("generate").disabled=true;$("resume").hidden=true;
    try{
      if(!resume){
        const data=payload();data.append("consent","yes");
        const snapshot={original:media.target.file,reference:$("useRef").checked?photo(pose):null,
          label:pose.name+" · "+wear.selectedOptions[0].textContent+" · "+scene.selectedOptions[0].textContent};
        progress("上傳至 Krea，請保留此分頁…");task=null;
        const {job}=await api("generate",data,"POST",headers());
        task={job,...snapshot};
      }
      progress("生成中，請保留此分頁。任務編號 "+task.job);
      for(let i=0;i<120;i++){
        await new Promise(resolve=>setTimeout(resolve,2500));
        const blob=await api("jobs/"+task.job,null,"POST",headers());
        if(blob.pending)continue;
        if(result){URL.revokeObjectURL(result.original);URL.revokeObjectURL(result.url)}
        result={...task,url:URL.createObjectURL(blob),original:URL.createObjectURL(task.original)};
        task=null;progress("已生成，請在離開此分頁前下載成品。");$("viewResult").hidden=false;
        if(!document.querySelector("dialog[open]"))showResult();return;
      }
      throw Error("仍在處理，可重新查詢進度。");
    }catch(e){
      progress(e.message+(task?" 任務編號 "+task.job:""));$("resume").hidden=!task;
    }finally{$("generate").disabled=false}
  }
  $("send").onclick=()=>{$("confirmGen").close();generate(false)};
  $("resume").onclick=()=>generate(true);$("viewResult").onclick=showResult;
  return state;
}
