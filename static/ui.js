export const $ = id => document.getElementById(id);
const paths = {
  users:"M16 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM16 3.2a4 4 0 0 1 0 7.6M22 20v-2a4 4 0 0 0-3-3.9",
  location:"M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  grid:"M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  heart:"M20.6 5.6a5.1 5.1 0 0 0-7.2 0L12 7l-1.4-1.4a5.1 5.1 0 1 0-7.2 7.2L12 21l8.6-8.2a5.1 5.1 0 0 0 0-7.2Z",
  compare:"M9 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4m6 0h4a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-4M12 2v20M3 16l4-4 2 2m6 0 3-3 3 3",
  database:"M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0M4 6v12a8 3 0 1 0 16 0V6M4 12a8 3 0 1 0 16 0",
  settings:"M10 2h4l.7 2.4 2.1 1.2 2.5-.5 2 3.6-1.7 1.9v2.8l1.7 1.9-2 3.6-2.5-.5-2.1 1.2L14 22h-4l-.7-2.4-2.1-1.2-2.5.5-2-3.6 1.7-1.9v-2.8L2.7 8.7l2-3.6 2.5.5 2.1-1.2ZM8.5 12a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0",
  plus:"M12 4v16M4 12h16",close:"M5.5 5.5l13 13m0-13-13 13",check:"M5 12l5 5L20 7",
  image:"M12 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-8M3 17l5-5 3 3 3-3 6 6M16 5h6m-3-3v6M8 8h.2",
  search:"M18 10.5a7.5 7.5 0 1 0-15 0 7.5 7.5 0 1 0 15 0ZM16 16l5 5",
  sort:"M8 20V4L4 8m4-4 4 4m4-4v16l4-4m-4 4-4-4",
  sparkle:"M10 3c1.2 6.4 2.8 8 9 9-6.2 1-7.8 2.6-9 9-1-6.4-2.6-8-8-9 5.4-1 7-2.6 8-9ZM19 2v5m-2.5-2.5h5M20 17v4m-2-2h4",
  reset:"M4 4v6h6M4 10a8.5 8.5 0 1 1 1.6 7.2",
  down:"M6 9l6 6 6-6",right:"M9 5l7 7-7 7",
  shirt:"M8 3 2 6l2 6 3-1v10h10V11l3 1 2-6-6-3a4 4 0 0 1-8 0Z",
  tune:"M3 7h3m4 0h11M3 17h11m4 0h3M6 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M14 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  copy:"M10 9h9q2 0 2 2v8q0 2-2 2h-9q-2 0-2-2v-8q0-2 2-2ZM15 5V4q0-1-2-1H5q-2 0-2 2v9q0 1 2 1",
  download:"M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  upload:"M12 16V3M7 8l5-5 5 5M4 15v5h16v-5",
  lock:"M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2ZM8 10V7a4 4 0 0 1 8 0v3m-4 5v2",
  trash:"M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7",
  harddrive:"M2 14h20v6H2zM2 14l4-10h12l4 10m-16 3h1m3 0h1",
  enlarge:"M3 9V3h6m6 0h6v6M9 21H3v-6m18 0v6h-6",
};
export function icon(name){
  const box=document.createElement("span");
  box.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>';
  return box.firstChild;
}
document.querySelectorAll("[data-i]").forEach(node=>{
  const svg=icon(node.dataset.i); svg.setAttribute("class",node.className); node.replaceWith(svg);
});
export function el(tag,cls="",text=""){
  const node=document.createElement(tag);
  node.className=cls; node.textContent=text; return node;
}
export function img(src,alt){
  const node=el("img");node.alt=alt;node.src=src;return node;
}
export function btn(name,cls,label){
  const node=el("button",cls);node.title=label;node.setAttribute("aria-label",label);
  node.append(icon(name));return node;
}
export function toast(t){
  const node=$("toast");node.textContent=t;
  if(!node.matches(":popover-open"))node.showPopover();
  clearTimeout(toast.timer);toast.timer=setTimeout(()=>node.hidePopover(),3900);
}
window.addEventListener("unhandledrejection",e=>toast(e.reason?.message || "操作未完成，請再試一次。"));
export async function api(path,body,method,headers={}){
  const opts={method:method || (body?"POST":"GET"),headers:{"X-Posefolio":"1",...headers}};
  if(body instanceof FormData) opts.body=body;
  else if(body){opts.body=JSON.stringify(body);opts.headers["Content-Type"]="application/json"}
  let r;
  try{r=await fetch("/api/"+path,opts)}
  catch{throw Error("無法連上本機服務，請確認啟動視窗仍開著。")}
  if(!r.ok) throw Error((await r.json().catch(()=>({}))).error || "本機服務回應錯誤。");
  return r.headers.get("Content-Type")?.includes("application/json")?r.json():r.blob();
}
export function saveBlob(blob,name){
  const a=el("a"); a.href=URL.createObjectURL(blob);a.download=name;a.hidden=true;
  document.body.append(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
export async function copy(text,message="已複製提示詞"){
  if(!text.trim())return toast("尚無可複製的提示詞。");
  try{await navigator.clipboard.writeText(text);toast(message)}
  catch{const area=el("textarea");area.value=text;(document.querySelector("dialog[open]")||document.body).append(area);area.select();
    const ok=document.execCommand("copy");area.remove();toast(ok?message:"請手動選取文字並複製。")}
}
export function fileInput(id,onfiles,drop){
  const input=$(id);
  input.onchange=()=>{const files=[...input.files];input.value="";if(files.length)onfiles(files)};
  if(!drop)return;
  const target=$(drop);target.onclick=()=>input.click();
  target.ondragover=e=>{e.preventDefault();target.classList.add("over")};
  target.ondragleave=()=>target.classList.remove("over");
  target.ondrop=e=>{e.preventDefault();target.classList.remove("over");const files=[...e.dataTransfer.files];if(files.length)onfiles(files)};
}
document.querySelectorAll(".close").forEach(b=>b.onclick=()=>b.closest("dialog").requestClose());
export function validatePhoto(f){
  if(!["image/png","image/jpeg","image/webp"].includes(f.type)||!f.size||f.size>25*1024*1024)
    throw Error("請選擇 25 MB 以內的 JPG、PNG 或 WebP 照片。");
}
