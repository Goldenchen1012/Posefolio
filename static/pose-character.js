import {$,el,toast} from "./ui.js";
import {buildCharacterControls} from "./characters.js";
import {figure3d} from "./figure3d.js";

// The parent draft owns the snapshot. Changing the selection or cancelling this
// dialog must never mutate a library preset, a sibling photo or the studio draft.
export function poseCharacterEditor(library){
  const dialog = $("poseRoleDialog"), editor = $("poseRoleEditor"), picker = $("poseRoleLibrary");
  const controls = [], state = {options:null, settings:{}};
  const name = $("poseRoleName"), scope = $("poseRoleScope"), query = $("poseRoleQuery");
  let active, beforeUpload, figure, modified = false;

  function bind(item, initial=false){
    active = item;
    beforeUpload = initial;
    const role = item.character;
    $("poseRoleBar").hidden = !!item.done && !item.fields;
    $("clearPoseRole").hidden = !role;
    const prefix = initial ? "新加入的照片" : "這張姿勢";
    $("poseRoleStatus").textContent = role
      ? prefix+" · "+role.name+" · "+(role.scope==="look"?"只套用造型與表情":"全部外貌")
      : initial ? "選填。上傳前選擇角色可套用到整批，之後可逐張調整。" : "選填。只調整這張姿勢，儲存後仍可編輯。";
  }
  function sync(){
    controls.forEach(c=>c.sync());
    figure?.update(state.settings);
  }
  function change(key,value){
    state.settings[key] = value;
    modified = true;
    sync();
  }
  function load(role){
    state.settings = {...role.settings};
    name.value = role.name;
    scope.value = role.scope || "all";
    modified = false;
    sync();
  }
  function read(){
    if(Object.values(state.settings).includes("custom:")){
      toast("請填寫自訂描述，或改選其他選項。");
      return null;
    }
    return {name:name.value.trim() || "自訂女主角",settings:{...state.settings},scope:scope.value};
  }
  function apply(){
    const role = read();
    if(!role) return;
    active.character = role;
    bind(active,beforeUpload);
    dialog.close();
  }
  function showList(list){
    picker.hidden = !list;
    editor.hidden = list;
    $("poseRoleTitle").textContent = list ? "角色資料庫" : "女主角設定";
    $("switchPoseRole").textContent = list ? "女主角設定" : "角色資料庫";
    $("applyPoseRole").hidden = list;
    dialog.scrollTop = 0;
    if(list) render();
    else if(!figure){
      figure = figure3d($("poseFigure"), state.options);
      figure.update(state.settings);
    }
  }
  function render(){
    const roles = library.matchingRoles(query.value);
    $("poseRoleHint").textContent = roles.length ? "選用會複製角色設定，可再個別調整。縮圖為造型示意。" : "沒有符合的角色，可改用女主角設定。";
    $("poseRoleCards").replaceChildren(...roles.map(role=>{
      const card = library.rolePreview(role);
      const actions = el("div","pair"), edit = el("button","","調整"), pick = el("button","primary","選用");
      function choose(direct){
        if(modified && !confirm("要用這個角色取代目前視窗中的調整嗎？")) return;
        load(role);
        if(direct) apply();
        else showList(false);
      }
      edit.onclick = ()=>choose(false);
      pick.onclick = ()=>choose(true);
      actions.append(edit,pick);
      card.append(actions);
      return card;
    }));
  }
  function open(list){
    const initial = active.character || library.snapshot();
    if(!initial || !library.options) return toast("角色資料庫尚未載入，請稍後再試。");
    state.options = library.options;
    load(initial);
    if(!controls.length) buildCharacterControls($("poseRoleFields"),state,change,controls,true);
    query.value = "";
    $("applyPoseRole").textContent = beforeUpload ? "套用至整批" : "套用至姿勢";
    dialog.showModal();
    showList(list);
  }
  name.oninput = scope.onchange = ()=>{modified = true};
  query.oninput = render;
  $("editPoseRole").onclick = ()=>open(false);
  $("pickPoseRole").onclick = ()=>open(true);
  $("clearPoseRole").onclick = ()=>{active.character=null;bind(active,beforeUpload)};
  $("applyPoseRole").onclick = apply;
  $("switchPoseRole").onclick = ()=>showList(picker.hidden);
  dialog.onclose = ()=>$("poseRoleCards").replaceChildren();
  $("saveRoleCopy").onclick = async ()=>{
    const role = read();
    if(!role) return;
    $("saveRoleCopy").disabled = true;
    try{
      const saved = await library.saveCopy(role);
      if(saved){
        name.value = saved;
        toast("已另存「"+saved+"」到角色資料庫");
      }
    }catch(e){toast(e.message)}
    finally{$("saveRoleCopy").disabled = false}
  };
  return {bind};
}
