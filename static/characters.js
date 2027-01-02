import {$,el,icon,img,toast,api} from "./ui.js";
import {figure3d} from "./figure3d.js";
import {heroineBlocks} from "./heroine.js";

// Heroine presets. Options come from assets/characters.json through /api/characters so the
// server and this page always validate against the same list.
const CUSTOM = "custom:";
const LS_SELECTED = "posefolio.character", LS_DRAFT = "posefolio.characterDraft", LS_PROMPT = "posefolio.characterPrompt";
const store = {
  get(k){try{return localStorage.getItem(k)||""}catch{return ""}},
  set(k,v){try{localStorage.setItem(k,v)}catch{}},
  del(k){try{localStorage.removeItem(k)}catch{}}
};
const UNTITLED = "未儲存的調整";
const SCOPES = [["all", "全部外貌（髮型、妝容、表情、膚色、身材）"], ["look", "只髮型、髮色、妝容、表情"], ["off", "不套用"]];
function readPrompt(){
  try{
    const v = JSON.parse(store.get(LS_PROMPT) || "null");
    return {on: v?.on !== false, scope: SCOPES.some(s=>s[0] === v?.scope) ? v.scope : "all"};
  }catch{return {on:true, scope:"all"}}
}

function step(n, label, extra){
  const node = el("div", "step");
  node.append(el("b", "", String(n)), document.createTextNode(label));
  if(extra) node.append(extra);
  return node;
}

function askName(value){
  return new Promise(resolve=>{
    const d = el("dialog", "compact");
    d.id = "charName";
    d.innerHTML = '<form id="charNameForm"><div class="dialogHead"><h2>儲存女主角</h2>'
      + '<button type="button" class="icon right" aria-label="關閉"></button></div>'
      + '<div class="pad"><label class="field">女主角名稱<input id="charNameInput" maxlength="80" required '
      + 'placeholder="例如：日系清新、都會OL、度假風"></label>'
      + '<small>會儲存在本機資料庫，之後可在「女主角庫」選回這組設定。</small></div>'
      + '<div class="dialogFoot"><button type="button" class="right close">取消</button>'
      + '<button type="submit" class="primary">儲存</button></div></form>';
    d.querySelector(".dialogHead .icon").append(icon("close"));
    const input = d.querySelector("input");
    input.value = value;
    document.body.append(d);
    let done = false;
    const finish = result=>{if(done)return; done = true; d.close(); d.remove(); resolve(result)};
    d.querySelector(".dialogHead .icon").onclick = () => finish("");
    d.querySelector(".close").onclick = () => finish("");
    d.querySelector("form").onsubmit = e=>{e.preventDefault(); finish(input.value.trim())};
    d.addEventListener("close", ()=>finish(""));
    d.showModal(); input.focus(); input.select();
  });
}

export function characterPanel(){
  const aside = $("character"), dialog = $("characterDialog"), main = aside.closest("main");
  const wide = matchMedia("(min-width:1400px)");
  const state = {settings:{}, current:"", list:[], options:null, prompt:readPrompt()};
  let dirty = false, ready = false, view = null;
  const controls = [];

  const summary = el("p", "charSummary");
  const figure = el("div", "figureBox");
  figure.id = "figure3d";
  figure.append(el("div", "figurePlaceholder", "3D 人型剪影"), el("small", "", "載入中…"));
  const select = el("select");
  select.id = "charSelect"; select.setAttribute("aria-label", "女主角庫");
  const save = el("button", "link", "另存…"), update = el("button", "link", "更新");
  const remove = el("button", "link danger", "刪除");
  save.type = update.type = remove.type = "button";
  const libLine = el("div", "charLib");
  const pickBox = el("div", "pick");
  pickBox.append(icon("heart"), select, icon("down"));
  const actions = el("div", "charActions");
  actions.append(save, update, remove);
  libLine.append(pickBox, actions);
  const status = el("small", "charStatus");
  status.setAttribute("aria-live", "polite");

  // How the heroine reaches the image prompt. Private options only apply to NSFW outfits.
  const promptBox = el("div", "charPrompt");
  const usePrompt = el("input"); usePrompt.type = "checkbox"; usePrompt.id = "charUsePrompt";
  const useLabel = el("label", "check"); useLabel.append(usePrompt, document.createTextNode("套用到生圖提示詞"));
  const scopeField = el("label", "field charScopeField");
  const scopePick = el("div", "pick");
  const scope = el("select"); scope.id = "charScope"; scope.setAttribute("aria-label", "提示詞套用範圍");
  for(const [value, name] of SCOPES) scope.append(new Option(name, value));
  scopePick.append(icon("sparkle"), scope, icon("down"));
  scopeField.append("套用範圍", scopePick);
  const promptPreview = el("small", "charHint charPromptPreview");
  promptPreview.id = "charPromptPreview";
  promptBox.append(useLabel, scopeField, promptPreview,
    el("small", "charNote", "私密部位只在選到 NSFW 服裝時寫入提示詞。"));
  usePrompt.onchange = scope.onchange = ()=>{
    state.prompt = {on: usePrompt.checked, scope: scope.value};
    store.set(LS_PROMPT, JSON.stringify(state.prompt));
    persist();
  };
  const currentBlocks = ()=>state.options && state.prompt.on ? heroineBlocks(state.settings, state.options, state.prompt.scope) : null;
  function syncPrompt(){
    usePrompt.checked = state.prompt.on;
    scope.value = state.prompt.scope;
    scope.disabled = !state.prompt.on;
    const blocks = currentBlocks();
    const line = blocks?.line || "";
    promptPreview.textContent = blocks ? (line.length > 150 ? line.slice(0, 150) + "…" : line || "目前沒有要寫入的外貌描述。") : "目前設定不會寫入提示詞。";
    promptPreview.title = line;
  }

  const head = el("div", "studioHead");
  head.append(icon("tune"), el("h2", "", "女主角設定"));
  const reset = el("button", "icon right", "");
  reset.type = "button"; reset.title = "重設為預設"; reset.setAttribute("aria-label", "重設為預設");
  reset.append(icon("reset"));
  head.append(reset);

  const body = el("div", "studioBody");
  body.append(figure, summary, step(1, "女主角庫"), libLine, status, step("✎", "提示詞"), promptBox);
  aside.replaceChildren(head, body);

  const groups = ()=>[...state.options.groups, ...state.options.body];
  const find = (key, value)=>{
    const g = state.options && groups().find(g=>g.key===key);
    return g ? g.options.find(o=>o.id===value) : null;
  };
  const label = (key, value)=>{
    if(value.startsWith(CUSTOM)) return value.slice(CUSTOM.length);
    const o = find(key, value);
    return o ? o.name : value;
  };

  function updateSummary(){
    const o = state.options;
    if(!o) return;
    const names = state.options.groups.map(g=>label(g.key, state.settings[g.key]));
    const body = state.options.body.map(g=>label(g.key, state.settings[g.key]));
    summary.replaceChildren(el("strong", "", names.join("・")), el("span", "", body.join("・")));
  }

  function persist(){
    updateSummary();
    syncPrompt();
    const current = state.list.find(c=>c.id===state.current);
    select.options[0].textContent = (dirty ? "● " : "") + (current ? current.name : UNTITLED);
    update.disabled = !current;
    remove.disabled = !current || current.builtin;
    update.title = current?.builtin ? "內建的預設女主角可更新，但不可刪除。" : "";
    status.textContent = dirty ? (current ? "已修改「" + current.name + "」，尚未儲存。" : "目前是未儲存的調整，可按「另存…」保留。")
      : current?.builtin ? "內建的預設女主角，可調整後按「更新」儲存。" : "";
    store.set(LS_DRAFT, JSON.stringify({id:state.current, settings:state.settings, dirty}));
    view?.update(state.settings);
    document.dispatchEvent(new CustomEvent("characterchange", {detail:{
      settings:state.settings, on:state.prompt.on, scope:state.prompt.scope,
      label:(dirty ? "● " : "") + (current ? current.name : UNTITLED), blocks:currentBlocks()
    }}));
  }

  function setValue(key, value){
    state.settings[key] = value;
    dirty = true;
    controls.forEach(c=>c.sync());
    persist();
  }

  // ---- custom text option shared by every group that allows it ----
  function customBox(g){
    const wrap = el("div", "charCustom");
    wrap.hidden = true;
    const area = el("textarea");
    area.rows = 1; area.maxLength = 80; area.placeholder = "自訂" + g.name + "描述（最多 80 字）";
    area.setAttribute("aria-label", "自訂" + g.name);
    area.oninput = ()=>setValue(g.key, CUSTOM + area.value.trim());
    area.onblur = ()=>{
      if(state.settings[g.key] === CUSTOM){
        area.value = "";
        setValue(g.key, g.default);
      }
    };
    wrap.append(area);
    return {wrap, area};
  }

  function selectControl(g){
    const pick = el("div", "pick");
    const sel = el("select");
    sel.dataset.key = g.key; sel.setAttribute("aria-label", g.name);
    for(const o of g.options){
      const opt = new Option(o.name, o.id);
      opt.dataset.hint = o.hint || "";
      sel.append(opt);
    }
    if(g.custom) sel.append(new Option("自訂…", CUSTOM));
    const custom = g.custom ? customBox(g) : null;
    const hint = el("small", "charHint");
    pick.append(icon(g.key), sel, icon("down"));
    const box = el("div", "charField");
    box.dataset.key = g.key;
    box.append(pick, hint);
    if(custom) box.append(custom.wrap);
    const sync = ()=>{
      const value = state.settings[g.key] ?? g.default;
      sel.value = value.startsWith(CUSTOM) ? CUSTOM : value;
      const isCustom = sel.value === CUSTOM;
      if(custom){
        custom.wrap.hidden = !isCustom;
        if(isCustom && document.activeElement !== custom.area) custom.area.value = value.slice(CUSTOM.length);
      }
      const opt = find(g.key, value);
      hint.textContent = isCustom ? "自訂描述會直接寫進提示詞。" : opt?.hint || opt?.en || "";
      hint.title = opt?.en || "";
    };
    sel.onchange = ()=>setValue(g.key, sel.value === CUSTOM ? CUSTOM : sel.value);
    controls.push({key:g.key, sync});
    return box;
  }

  function gridControl(g){
    const box = el("div", "charField");
    box.dataset.key = g.key;
    const grid = el("div", g.type === "swatch" ? "swatchGrid" : "thumbGrid");
    grid.setAttribute("role", "radiogroup");
    grid.setAttribute("aria-label", g.name);
    for(const o of g.options){
      const b = el("button", "thumb" + (g.type === "swatch" ? " swatch" : ""));
      b.type = "button"; b.dataset.value = o.id; b.title = o.hint || o.en;
      b.setAttribute("role", "radio"); b.setAttribute("aria-checked", "false");
      if(g.type === "swatch"){
        const dot = el("i");
        dot.style.background = o.accent ? "linear-gradient(135deg," + o.color + " 55%," + o.accent + " 55%)" : o.color;
        b.append(dot);
      }else{
        if(o.icon){
          b.classList.add("iconOption");
          b.append(el("i", "", o.icon));
        }else{
          const picture = img("/static/chars/" + g.key + "/" + o.id + ".webp", o.name);
          picture.loading = "lazy";
          picture.onerror = ()=>{picture.remove(); b.classList.add("noimg"); b.prepend(el("i", "", o.name.slice(0, 1)))};
          b.append(picture);
        }
      }
      b.append(el("span", "", o.name));
      b.onclick = ()=>setValue(g.key, o.id);
      grid.append(b);
    }
    const custom = g.custom ? customBox(g) : null;
    if(g.custom){
      const b = el("button", "thumb custom");
      b.type = "button"; b.dataset.value = CUSTOM;
      b.setAttribute("role", "radio"); b.setAttribute("aria-checked", "false");
      b.append(el("i", "", "✎"), el("span", "", "自訂…"));
      b.onclick = ()=>{custom.wrap.hidden = false; custom.area.focus(); if(state.settings[g.key].startsWith(CUSTOM)) setValue(g.key, CUSTOM)};
      grid.append(b);
    }
    const hint = el("small", "charHint");
    box.append(grid, hint);
    if(custom) box.append(custom.wrap);
    const sync = ()=>{
      const value = state.settings[g.key] ?? g.default;
      for(const b of grid.querySelectorAll("button")){
        const on = b.dataset.value === value || (b.dataset.value === CUSTOM && value.startsWith(CUSTOM));
        b.classList.toggle("current", on);
        b.setAttribute("aria-checked", String(on));
      }
      if(custom){
        custom.wrap.hidden = !value.startsWith(CUSTOM);
        if(value.startsWith(CUSTOM) && document.activeElement !== custom.area) custom.area.value = value.slice(CUSTOM.length);
      }
      const opt = find(g.key, value);
      hint.textContent = value.startsWith(CUSTOM) ? "自訂描述會直接寫進提示詞。" : opt?.hint || "";
      hint.title = opt?.en || "";
    };
    controls.push({key:g.key, sync});
    return box;
  }

  function build(){
    let n = 2;
    for(const g of state.options.groups) body.append(step(n++, g.name), g.type === "select" ? selectControl(g) : gridControl(g));
    const toggle = el("label", "check charPrivate");
    const box = el("input"); box.type = "checkbox"; box.id = "charPrivate";
    toggle.append(box, document.createTextNode("私密部位只寫入提示詞，3D 剪影不顯示"));
    body.append(step(n, "身材", toggle), el("small", "charNote", "身高、腰、臀、胸部、肌肉與膚色會即時反映在 3D 人型剪影。"));
    for(const g of state.options.body) body.append(selectControl(g));
    box.checked = store.get("posefolio.charPrivate") === "1";
    box.onchange = ()=>store.set("posefolio.charPrivate", box.checked ? "1" : "0");
    controls.forEach(c=>c.sync());
  }

  function fillLibrary(){
    select.replaceChildren(new Option("", ""), ...state.list.map(c=>new Option(c.name, c.id)));
    select.value = state.current;
    store.set(LS_SELECTED, state.current);
  }

  function load(selectId){
    const current = state.list.find(c=>c.id === selectId);
    state.current = current ? current.id : "";
    state.settings = {...(current ? current.settings : defaults)};
    dirty = false;
    fillLibrary();
    controls.forEach(c=>c.sync());
    persist();
  }

  select.onchange = ()=>load(select.value);
  reset.onclick = ()=>{state.settings = {...defaults}; dirty = !!state.current; controls.forEach(c=>c.sync()); persist(); toast("已重設為預設女主角設定");};

  async function saveAs(){
    const current = state.list.find(c=>c.id === state.current);
    const name = await askName(current?.builtin ? "" : current?.name || "");
    if(!name) return;
    await post(name, false);
  }
  async function post(name, overwrite){
    const r = await api("characters", {name, settings:state.settings, overwrite});
    if(r.exists && !overwrite){
      if(!confirm("女主角庫已有「" + name + "」，要以目前設定覆寫嗎？")) return false;
      return post(name, true);
    }
    await reload(r.id);
    toast(overwrite || r.overwrote ? "已更新「" + name + "」" : "已儲存「" + name + "」");
    return true;
  }
  save.onclick = ()=>saveAs().catch(e=>toast(e.message));
  update.onclick = async ()=>{
    const current = state.list.find(c=>c.id === state.current);
    if(!current) return;
    try{
      if(current.builtin) await post(current.name, true);
      else{
        await api("characters/" + current.id, {name:current.name, settings:state.settings}, "PUT");
        await reload(current.id); toast("已更新「" + current.name + "」");
      }
    }catch(e){toast(e.message)}
  };
  remove.onclick = async ()=>{
    const current = state.list.find(c=>c.id === state.current);
    if(!current || current.builtin) return;
    if(!confirm("確定刪除女主角「" + current.name + "」？")) return;
    try{
      await api("characters/" + current.id, null, "DELETE");
      await reload("");
      toast("已刪除「" + current.name + "」");
    }catch(e){toast(e.message)}
  };

  let defaults = {};
  let first = true;
  async function reload(selectId){
    const data = await api("characters");
    state.options = data.options; defaults = data.defaults;
    state.list = data.characters;
    if(!ready){ build(); ready = true; }
    if(!view){ figure.removeAttribute("id"); view = figure3d(figure, state.options); }
    // A refresh keeps unsaved edits; an explicit reload (after save/delete) shows the stored copy.
    const draft = first ? readDraft(data.characters) : null;
    first = false;
    if(draft){
      state.current = draft.id || "";
      state.settings = draft.settings;
      dirty = true;
      fillLibrary();
      controls.forEach(c=>c.sync());
      persist();
    }else load(selectId === undefined ? (state.current || store.get(LS_SELECTED) || state.list[0]?.id) : selectId);
  }
  function readDraft(list){
    try{
      const draft = JSON.parse(store.get(LS_DRAFT) || "null");
      if(!draft || !draft.dirty || !draft.settings) return null;
      if(draft.id && !list.some(c=>c.id === draft.id)) return null;
      return draft;
    }catch{return null}
  }

  // The panel is the third column on wide screens and moves into a dialog on narrower ones.
  function place(){
    if(wide.matches){
      if(!aside.parentElement || aside.parentElement !== main) main.append(aside);
      if(dialog.open) dialog.close();
    }else if(!dialog.contains(aside)){
      dialog.append(aside);
    }
  }
  wide.addEventListener("change", place);
  place();
  $("characterOpen").onclick = ()=>dialog.showModal();
  dialog.addEventListener("close", ()=>document.dispatchEvent(new CustomEvent("characterdialog")));

  const panel = {state, reload:(id)=>reload(id).catch(e=>{figure.lastChild.textContent = e.message}),
    settings:()=>state.settings, setFigure:(node)=>{figure.replaceChildren(node)}};
  reload().catch(e=>{figure.lastChild.textContent = "無法載入女主角設定：" + e.message});
  return panel;
}
