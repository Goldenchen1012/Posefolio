import {$,api,el,img,toast,copy,saveBlob,fileInput,validatePhoto} from "./ui.js";
import {sceneGroups} from "./scenes.js";

// 保留原照固定排第一，自訂文字與參考照固定排最後，任何分類下都看得到。
const KEEP=["保留原照服裝","Keep the original outfit, including details and accessories."];
const CUSTOM=["自訂服裝文字","custom"],CLOTH=["使用服裝參考照","cloth"];
const BLUE_DRESS="an opaque powder-blue short-sleeved cotton midi dress with a fitted waist, square neckline and small buttons down the front";
const NSFW_NOTE="The subject is a consenting adult over 18; this is tasteful artistic nude photography with natural anatomy and soft studio lighting.";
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
  const media={},wear=$("wear"),catSel=$("wearCat"),age=$("wear18");
  const scene=$("scene"),customScene=$("customScene"),preserve=$("preserve");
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
    scene.value=id;
    preserve.checked=id==="original";
    customScene.hidden=id!=="custom";
    $("sceneHint").textContent=scene.selectedOptions[0].dataset.hint||
      (preserve.checked?"沿用構圖與光線":id==="free"?"由模型決定":"可輸入地點與光線");
  }
  selectScene("original");
  scene.onchange=()=>{selectScene(scene.value);compose()};
  preserve.oninput=()=>{selectScene(preserve.checked?"original":"free");compose()};
  let pose=null,result=null,task=null;
  catSel.add(new Option("全部分類","all"));
  outfitCats.forEach(c=>catSel.add(new Option(c.name,c.id)));
  const savedCat=store.get(LS_CAT),savedWear=store.get(LS_WEAR);
  catSel.value=outfitCats.some(c=>c.id===savedCat)?savedCat:"all";
  function fill(catId,value){
    const cats=outfitCats.filter(c=>catId==="all"||c.id===catId);
    wear.replaceChildren(new Option(KEEP[0],KEEP[1]));
    for(const c of cats){
      const g=el("optgroup");g.label=c.name;
      c.items.forEach(([l,v])=>g.append(new Option(l,v)));
      wear.append(g);
    }
    wear.append(new Option(CUSTOM[0],CUSTOM[1]),new Option(CLOTH[0],CLOTH[1]));
    wear.value=[...wear.options].some(o=>o.value===value)?value:catId!=="all"&&cats.length?cats[0].items[0][1]:KEEP[1];
  }
  function syncAge(){age.hidden=!(catSel.value==="nsfw"||nsfwValues.has(wear.value))}
  function selectOutfit(cat,value){
    catSel.value=cat;fill(cat,value);store.set(LS_CAT,cat);store.set(LS_WEAR,wear.value);syncAge();
  }
  fill(catSel.value,savedWear||KEEP[1]);syncAge();
  wear.onchange=()=>{store.set(LS_WEAR,wear.value);syncAge();compose()};
  catSel.onchange=()=>{fill(catSel.value,"");store.set(LS_CAT,catSel.value);wear.onchange()};
  function file(role,file){
    if(file)validatePhoto(file);
    if(media[role])URL.revokeObjectURL(media[role].url);
    const preview=$(role+"Preview");
    media[role]=file?{file,url:URL.createObjectURL(file)}:null;
    $(role+"Drop").hidden=!!file;preview.hidden=!file;
    const image=preview.querySelector("img");
    if(file)image.src=media[role].url;else image.removeAttribute("src");
  }
  for(const role of ["target","cloth"]){
    fileInput(role+"File",([f])=>file(role,f),role+"Drop");
    const box=$(role+"Preview");
    box.querySelector(".icon").onclick=()=>file(role,null);
    box.querySelector(".replace").onclick=()=>$(role+"File").click();
  }
  function compose(){
    $("clothBlock").hidden=wear.value!=="cloth";$("custom").hidden=wear.value!=="custom";
    if(!pose){$("prompt").value="";return}
    const use=$("useRef").checked;
    const lines=["Edit image 1 into one natural photograph of the same adult subject. Preserve facial identity, age, hairstyle, skin tone and body proportions."];
    const setting=scene.value==="custom"?customScene.value.trim():scene.selectedOptions[0].dataset.prompt;
    if(scene.value==="original")lines.push("Keep the exact setting of image 1, including background objects, lighting, shadows, viewpoint, framing and aspect ratio. Change only the pose and requested outfit. Adapt any necessary support to existing furniture when possible.");
    else if(setting){
      lines.push("Replace the setting of image 1 with the following scene: "+setting);
      lines.push("Keep the original aspect ratio. Match the subject's lighting, perspective and contact shadows to the new scene. Use suitable surfaces or furniture there to support the requested pose.");
    }
    if(use)lines.push("Use image 2 only for the pose and gesture. Do not copy the reference person's identity, outfit, or setting.");
    lines.push("Target pose: "+pose.prompt);
    const keep=wear.value===KEEP[1];
    if($("useLook").checked){
      if(pose.subjectPrompt)lines.push("Match the reference person's appearance: "+pose.subjectPrompt+".");
      if(keep&&use&&pose.outfitPrompt)lines.push("Outfit from the reference image: "+pose.outfitPrompt+".");
    }
    if(keep)lines.push(wear.value);
    else if(wear.value===CLOTH[1])lines.push("Use only the outfit from image "+(use?3:2)+", matching its materials, colors and cut. Ignore that image's model and background.");
    else lines.push("Dress the person in "+(wear.value===CUSTOM[1]?$("custom").value.trim():wear.value)+".");
    if(nsfwValues.has(wear.value))lines.push(NSFW_NOTE);
    if($("extra").value.trim())lines.push($("extra").value.trim());
    lines.push("Keep natural anatomy, plausible balance, realistic contact points and fabric folds. No duplicate people, extra limbs, text, borders or collage.");
    $("prompt").value=lines.join("\n");
  }
  state.select=p=>{pose=p;compose()};
  for(const id of ["custom","customScene","extra","useRef","useLook"])$(id).oninput=compose;
  $("reset").onclick=()=>{
    file("target",null);file("cloth",null);
    fill("all",KEEP[1]);catSel.value="all";store.del(LS_CAT);store.del(LS_WEAR);syncAge();
    $("custom").value=$("extra").value=customScene.value="";$("useRef").checked=true;$("useLook").checked=false;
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
  $("copy").onclick=()=>{try{verify(false);copy($("prompt").value)}catch(e){toast(e.message)}};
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
