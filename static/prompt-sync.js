import {$,api} from "./ui.js";

const pairs={
  description:"prompt",subject:"subjectPrompt",outfit:"outfitPrompt",sceneNote:"scenePrompt"
};

export function promptSync(form,onChange){
  const toggle=$("autoTranslate"),fields=form.elements;
  // A batch reuses the same form for multiple drafts. A job belongs to one draft and one pair.
  const jobs=new Set();
  let current=null,available=false,pipeline=Promise.resolve();
  const find=(item,source)=>[...jobs].find(j=>j.item===item&&j.source===source);
  const pending=()=>[...jobs].some(j=>j.pending);
  const failure=()=>[...jobs].find(j=>j.error);

  function render(){
    toggle.disabled=!available||!current?.fields;
    $("syncHint").textContent=!available?"未安裝 Qwen3-VL，請手動填寫":toggle.checked?"本機翻譯 · 中文 → 英文":"手動編輯英文";
    for(const [source,target] of Object.entries(pairs)){
      const job=find(current,source),input=fields[target];
      const head=input.previousElementSibling;
      const status=head.querySelector("small");
      status.textContent=job?.error||job?.status||"";
      status.classList.toggle("error",!!job?.error);
      head.querySelector("button").hidden=!job?.error;
      input.setAttribute("aria-busy",String(!!job?.pending));
    }
    $("copyPose").disabled=!current?.fields||!!find(current,"description")?.pending;
    onChange();
  }

  function cancel(job){
    if(!job)return;
    clearTimeout(job.timer);
    jobs.delete(job);
  }

  async function translate(job){
    if(!jobs.has(job))return;
    const {item,source,text}=job,target=pairs[source];
    job.status="本機翻譯中…";
    render();
    try{
      const english=text?(await api("translate",{field:source,text})).english:"";
      // An English edit, newer source, skip, or closed dialog invalidates this response.
      if(!jobs.has(job))return;
      if(typeof english!=="string"||(text&&!english.trim()))throw Error("未取得英文譯文。");
      item.fields[target]=english;
      if(item===current)fields[target].value=english;
      job.status=text?"已同步":"已清空";
    }catch(e){
      job.error=e.message||"翻譯失敗，請重試。";
    }finally{
      job.pending=false;
      if(jobs.has(job))render();
    }
  }

  function schedule(source,composing=false,delay=800){
    if(!current?.fields||!available||!toggle.checked)return;
    cancel(find(current,source));
    const job={item:current,source,text:fields[source].value.trim(),status:"等待輸入完成…",pending:true};
    jobs.add(job);
    render();
    if(composing)return;
    job.timer=setTimeout(()=>{
      // Serialize requests to the single local worker, skipping superseded edits.
      pipeline=pipeline.then(()=>translate(job));
    },delay);
  }

  function manual(source){
    const job=find(current,source);
    if(!job)return;
    cancel(job);
    jobs.add({item:current,source,status:"已手動修改"});
    render();
  }

  for(const [source,target] of Object.entries(pairs)){
    fields[source].addEventListener("input",e=>schedule(source,e.isComposing));
    fields[source].addEventListener("compositionend",()=>schedule(source));
    fields[target].addEventListener("input",()=>manual(source));
    fields[target].previousElementSibling.querySelector("button").onclick=()=>schedule(source,false,0);
  }
  function clear(){
    for(const job of jobs)cancel(job);
  }
  toggle.onchange=()=>{
    if(!toggle.checked)clear();
    render();
  };
  return {
    pending,failure,
    ready(installed){available=installed;if(!available)toggle.checked=false},
    // A source field rewritten by another control (hand and leg options)
    // must not be re-translated over the English written with it.
    hold(source,status="已隨手腳動作更新"){
      if(!current?.fields)return;
      cancel(find(current,source));
      jobs.add({item:current,source,status});
      render();
    },
    show(item){current=item;render()},
    remove(item){
      for(const job of jobs)if(job.item===item)cancel(job);
      if(current===item)current=null;
      render();
    },
    reset(){clear();current=null}
  };
}
