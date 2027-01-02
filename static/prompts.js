// The Krea formats describe a finished photograph. Only the multi-image
// editor assigns roles to numbered uploads. All formats keep negatives separate.
import {stripExpression} from "./heroine.js";

const trimEnd = text => (text || "").trim().replace(/[.,，。]+$/, "");
const join = parts => parts.filter(Boolean).join(", ");
const sentence = text => {
  const value = text.trim();
  if(!value)return "";
  return value[0].toUpperCase()+value.slice(1)+(/[.!?。！？]$/.test(value)?"":".");
};

// Explicit headings and the older unlabelled "appearance; outfit; scene"
// layout can both turn up in motion fields. A semicolon by itself is valid
// pose prose, so require structured appearance and scene cues as well.
const metadataHeading=/(?:^|[\s;；。.!?])(?:(?:appearance[,\s]+)?(?:clothing|outfit)(?:\s*(?:and|&|\/)\s*(?:setting|scene|background))?|appearance|setting|scene)\s*[:：]|(?:外貌(?:（含創作預設）)?、)?服裝(?:與|及|和|、)場景(?:[ \t]*[:：]|\u3000)/i;
const subjectHeader=/(?:^|[\n。.!?，,])\s*(?:(?:solo|single|單人|单人)\s*[,，]\s*)?(?:1 adult woman\s*[,，]\s*)?(?:(?:young )?(?:adult )?(?:woman|female)|(?:年輕|年轻)?(?:成年)?女性)\s*[,，]\s*(?:aged? )?\d{1,3}(?:\s*[-–]\s*\d{1,3})?\s*(?:years? old|歲|岁)?\s*[,，]/i;
// In free prose a subject may be followed by several genuine actions.
// Require scene attributes in the third field before treating it as metadata.
const sceneCue=/[,，]|\b(?:indoor|outdoor|beach|park|room|studio|street|light|lighting|daylight|view|tones?)\b|室內|室内|戶外|户外|海灘|海滩|公園|公园|攝影棚|自然光/i;
// Translations sometimes append a hair/makeup list after the last sentence
// of real movement. Check for a garment in the following field as well.
const garmentCue=/\b(?:bikini|swimsuit|lingerie|underwear|dress|shirt|blouse|sweater|robe|top|jacket|outfit|skirt|shorts|trousers|jeans|uniform|sleepwear)\b|比基尼|泳裝|泳衣|內衣|洋裝|裙|襯衫|上衣|外套|短褲|浴袍/i;
const appearanceTail=/(?:^|[.。!?！？\n])\s*(?:(?:(?:dark|light|black|brown|blonde|red|long|short|curly|straight|wavy|slightly|shoulder-length)\s+)*(?:hair|ponytail|makeup|twin tails|braided hair|bob haircut)\b|(?:黑色|深棕色|淺棕色|金色|紅色|灰白色|微捲|捲髮|直髮|長髮|短髮|馬尾|丸子頭|編髮|盤髮|淡妝|濃妝)+[，、,])[^.。!?！？\n]*$/i;
function stripSummary(text){
  const parts=text.split(/[;；]/);
  for(let i=0;i+2<parts.length;i++){
    if(!parts[i+1].trim()||!sceneCue.test(parts[i+2]))continue;
    const match=subjectHeader.exec(parts[i])||(garmentCue.test(parts[i+1])&&appearanceTail.exec(parts[i]));
    if(!match)continue;
    const before=parts[i].slice(0,match.index).trim();
    // Preserve an actual action on either side of the three summary fields.
    return [...parts.slice(0,i),before,...parts.slice(i+3)].map(s=>s.trim()).filter(Boolean).join("; ");
  }
  return text;
}
export function motionOnly(text=""){
  const raw=stripLeadingSummary(text.trim());
  if(!metadataHeading.test(raw)&&!subjectHeader.test(raw))return stripSummary(raw);
  const labeled=raw.split(/(?:^|[\s;；。])(?:body pose|pose|action|gesture|動作(?:提示詞)?|姿勢(?:描述)?)\s*[:：]\s*/i);
  return labeled.map(part=>stripSummary(part.split(metadataHeading,1)[0].trim())).filter(Boolean).join(" ");
}

// A pasted vision summary can join the person, outfit and scene with commas
// instead of semicolons, e.g. "Single, young adult woman, 24 years old,
// Japanese, pale, translucent, long dark brown curled hair, light makeup,
// black cotton underwear, on a beach, natural light, eye level, cool tone."
// Kept in the motion field it adds a second woman and fights the heroine and
// the chosen outfit, so drop the leading comma-separated run of such details.
const identityPiece=/\b(?:solo|single|one|1|young|adult|woman|women|female|man|men|years? old|aged?|Japanese|Korean|Chinese|Asian|Caucasian|Latina|Black|Middle Eastern)\b|單人|女性|男性|\d+\s*歲|日本人|中國人|韓國人/i;
const appearancePiece=/\b(?:hair|haircut|ponytail|bun|bob|curls?|curled|wavy|straight|makeup|skin|pale|fair|translucent|luminous|freckles?|eyes?|lips|slim|slender|curvy|petite|tall)\b|髮|妝|膚|白皙|透光|唇|身材|纖細|高挑|微胖/i;
const scenePiece=/\b(?:light|lighting|tones?|level|angle|view|close-up|full[- ]body|three-quarter|indoor|outdoor|beach|park|room|studio|street|background)\b|海灘|海邊|公園|戶外|室內|自然光|窗光|平視|仰視|俯視|冷調|暖調|色調|攝影棚|咖啡/i;
const summaryStart=/^\s*(?:(?:solo|single|1 adult woman)\s*[,，]\s*)*(?:young )?(?:adult )?(?:woman|women|female)\b|^\s*(?:單人|一名成年女性|年輕成年女性|成年女性)/i;
// "Woman leaning against a wall, holding a bag" is the motion itself.
const motionPiece=/\b(?:lean|stand|sit|kneel|squat|lie|lying|walk|hold|holding|look|looking|smile|smiling|raise|touch|turn|bend|spread|rest|cross)\w*|\b(?:arm|hand|hands|leg|legs|knee|knees|shoulder|elbow|wrist|finger)\w*\b|手|腿|臂|膝|肩|肘|腕|指|頭|坐|站|躺|跪|蹲|倚|靠|撫|抱|握|撩|撥|望|看|笑/i;
const metaPiece=piece=>!motionPiece.test(piece)&&(identityPiece.test(piece)||appearancePiece.test(piece)||garmentCue.test(piece)||scenePiece.test(piece));
function stripLeadingSummary(text){
  const sentences=text.match(/[^.!?。！？]+[.!?。！？]*/g);
  if(!sentences?.length||!summaryStart.test(sentences[0]))return text;
  const head=sentences[0],end=/[.!?。！？]\s*$/.exec(head)?.[0]||"";
  const pieces=(end?head.slice(0,-end.length):head).split(/[,，、;；]\s*/).filter(Boolean);
  let cut=0;
  while(cut<pieces.length&&metaPiece(pieces[cut]))cut++;
  // One incidental word ("Standing, smiling") is not a pasted summary.
  if(cut<2)return text;
  // A fully descriptive first sentence is dropped together with its period.
  const rest=pieces.slice(cut).join(", ")+(cut<pieces.length?end:"");
  return [rest,...sentences.slice(1)].filter(Boolean).join(" ").trim();
}

export function poseMotion(pose){
  const action=motionOnly(pose.prompt);
  if(action)return action;
  const description=motionOnly(pose.description);
  if(description)return description;
  return motionFromCues(pose).prompt;
}

export function motionFromCues(pose){
  // Missing movement in both languages. Use only cues explicitly present in
  // the title or tags. A crop such as 半身 cannot tell us whether she stands.
  const cues=[pose.name,...(pose.tags||[])].join(" ");
  const moves=[
    [/跪姿/,"kneeling"],[/坐姿/,"seated"],[/蹲姿/,"squatting"],[/站姿/,"standing"],
    [/側躺|側臥/,"lying on one side"],[/俯臥/,"lying face down"],[/仰躺|仰臥/,"lying on her back"],
    [/斜倚|斜靠|側倚/,"leaning slightly to one side"],[/倚牆|靠牆/,"leaning against a wall"],
    [/(?:上身|身體)?(?:前俯|前傾)|俯身/,"leaning slightly forward"],[/歪頭/,"tilting her head slightly"],
    [/雙手靠攏|雙手併攏/,"holding both hands together"],
    [/直視鏡頭|看鏡頭/,"looking directly at the camera"],[/微笑/,"smiling softly"],
    [/平靜/,"keeping a calm expression"]
  ];
  const zh=[],en=[];
  for(const [pattern,phrase] of moves){
    const match=cues.match(pattern);
    if(match){zh.push(match[0]);en.push(phrase)}
  }
  return {description:zh.length?zh.join("，")+"。":"",prompt:join(en)};
}

// Seed poses use imperatives, while recognized poses often mix actions and
// fragments. Convert only known verbs at clause boundaries, not e.g. "to look".
const actions = new Map(Object.entries({
  stand:"standing",sit:"sitting",kneel:"kneeling",lie:"lying",lay:"laying",recline:"reclining",
  lean:"leaning",bend:"bending",lower:"lowering",raise:"raising",lift:"lifting",
  look:"looking",turn:"turning",tilt:"tilting",face:"facing",gaze:"gazing",
  rest:"resting",hold:"holding",brace:"bracing",support:"supporting",cup:"cupping",
  reach:"reaching",spread:"spreading",extend:"extending",tip:"tipping",close:"closing",
  smile:"smiling",keep:"keeping",cross:"crossing",place:"placing",squat:"squatting",
  laugh:"laughing",purse:"pursing",brush:"brushing",bring:"bringing",draw:"drawing",touch:"touching"
}));
function posePhrases(prompt){
  return trimEnd(prompt).replace(/\.\s+/g,", ")
    .replace(/(^|,\s*|\band\s+)([a-z]+)(?=\s|,|$)/gi,(_,sep,word)=>sep+(actions.get(word.toLowerCase())||word));
}

function poseDescription(prompt){
  // Preserve complete, hand-written sentences. The seed data has separate
  // imperative sentences for torso, limbs and gaze; give each its own subject.
  return trimEnd(prompt).split(/\.\s+/).map(part=>{
    const first=part.split(/\s+/,1)[0].toLowerCase();
    if(actions.has(first))return sentence("They "+first+part.slice(first.length));
    if(/^(the |a |an |she |he |they |[^\x00-\x7f])/i.test(part))return sentence(part);
    const phrase=posePhrases(part);
    return sentence((/^\w+ing\b|^seated\b/i.test(phrase)?"The subject is ":"The pose features ")+phrase);
  }).join(" ");
}

// Keep this creative preset in sync with looks.SUBJECT_PRESET. Only replace
// complete tags so details such as "black long hair" survive older labels.
const subjectTags="solo, 1 adult woman, young adult woman, 24 years old, Japanese";
const identityTag=/^(?:solo|female|male|(?:1 |one )?(?:young )?(?:adult )?(?:woman|man)|aged? \d+(?:\s*[-–]\s*\d+)?|over \d+|\d+(?:\s*[-–]\s*\d+)? years? old|\d+-year-old|Japanese|East Asian|Southeast Asian|South Asian|Caucasian|Black|Middle Eastern|Latina)$/i;
function portraitDetails(look){
  const parts=trimEnd(look).split(/\s*[,，]\s*/).filter(part=>part&&!identityTag.test(part));
  const skin=parts.findIndex(part=>/\bskin(?: tone)?$/i.test(part));
  const tone=skin<0?"fair and luminous skin":parts.splice(skin,1)[0];
  return join([tone,...parts]);
}
export function portraitSubject(look){
  return join([subjectTags,portraitDetails(look)]);
}
// The heroine replaces the built-in identity line. The reference look, when
// switched on, still contributes facial details after it.
function heroineSubject(hero, look){
  return join([join(["solo","1 adult woman",hero.identity]), look?portraitDetails(look):""]);
}
export const NSFW_NOTE="The subject is a consenting adult over 18; this is tasteful artistic nude photography with natural anatomy and soft studio lighting.";

const singleComposition="single subject, single continuous photograph, one person in frame";
export const singleNegatives=[
  "multiple people","two women","duplicate person","cloned person","multiple faces",
  "duplicate face","extra face","extra head","oversized face","foreground face",
  "superimposed face","double exposure","collage","photo montage","split screen",
  "diptych","picture in picture","inset portrait","multiple views","multiple angles","overlapping portraits"
];

// Older library rows already have these two gestures saved as separate
// sentences. Join only the generated pair. Leave other directions and any
// custom wording between the two movements alone.
function pairedFaceGesture(text=""){
  const sign=/\bmaking a peace sign with her (left|right) hand near her face\b/i.exec(text);
  const chin=/\bresting her chin on her (left|right) palm\b/i.exec(text);
  if(!sign||!chin)return null;
  const hand=sign[1].toLowerCase(),palm=chin[1].toLowerCase();
  if(hand===palm)return null;
  const [first,last]=sign.index<chin.index?[sign,chin]:[chin,sign];
  const before=text.slice(0,first.index),after=text.slice(last.index+last[0].length);
  if(!/(?:^|[.,;])\s*$/.test(before)||!/^\s*(?:[.,;]|$)/.test(after))return null;
  if(!/^[.,;]\s*(?:and\s+)?$/i.test(text.slice(first.index+first[0].length,last.index)))return null;
  return {before,after,hand,palm};
}

// Describe the fingers of one specific hand, without a named pose that can
// also suggest a symmetrical gesture. Keep the optional first pass identical
// to the final prompt except for the fingers of this hand.
const raisedFingers="holds only the index and middle fingers up and apart beside her temple, remaining fingers curled";
export function handBasePrompt(text){
  const start=text.indexOf(raisedFingers);
  if(start<0||start!==text.lastIndexOf(raisedFingers))return "";
  return text.replace(raisedFingers,"forms a loose fist beside her temple");
}

function gestureMotion({before,after,hand,palm},frame,front=false){
  // Only use image coordinates for an explicit, non-mirrored front view.
  // The subject's left is then on the right side of the image.
  const support=front?"the open palm on the "+hand+" side of the frame":"her open "+palm+" palm";
  const raised=front?"the hand on the "+palm+" side of the frame":"her "+hand+" hand";
  const down=frame===handCloseUp?"":", elbow pointing down,";
  const out=frame===handFullBody?", elbow angled outward":"";
  return before+"She cups her chin with "+support+down+" while "+raised+" "+raisedFingers+out+after;
}

function isFrontView({original,setting,camera,extra},motion){
  if(original)return false;
  const view=join([setting,camera?.angle]);
  return /\bfront(?:al)?[- ]view\b|正面視角|正面拍攝/i.test(view)&&
    !/\b(?:mirrored|mirror|reflection|(?:rear|back|side|three-quarter)[- ]view|facing away|looking back|over (?:her |the )?shoulder)\b|鏡像|鏡面|背對|側面/i.test(join([view,motion,extra]));
}

// Standalone copies have no camera settings. Keep the subject's own sides.
export function motionForCopy(text){
  const pair=pairedFaceGesture(text);
  return pair?gestureMotion(pair,handFullBody):text;
}

// A single framing choice drives the preview, the suggested lens and all
// prompt formats. Never infer a second crop from a title such as "站姿＋特寫".
const frames={
  "half-body shot":{
    label:"半身",hint:"取景到腰部，保留完整頭部與雙肩。",portrait:true,
    shot:"waist-up",detail:"entire head and both shoulders visible",
    tags:"centered composition, waist-up portrait, entire head visible, both shoulders visible, unobstructed foreground",
    direction:"Center the subject from the waist up with the entire head and both shoulders visible and a clear foreground."
  },
  "close-up portrait":{
    label:"特寫",hint:"聚焦臉部與肩線，保留完整頭部。",portrait:true,
    shot:"close-up",detail:"head and shoulders, eyes in sharp focus",
    tags:"close-up portrait, head and shoulders framing, entire head visible, eyes in sharp focus",
    direction:"Frame a close-up portrait of the head and shoulders with the entire head visible and the eyes in sharp focus."
  },
  "three-quarter length shot":{
    label:"七分身",hint:"從頭頂上方取景到膝上，完整保留頭部並在髮頂留白。",
    shot:"three-quarter length",detail:"framed from the top of her head to just above her knees, entire head visible with space above her hair",
    tags:"three-quarter length shot, from the top of the head to just above the knees, entire head visible with a little headroom",
    direction:"Frame the subject from the top of the head to just above the knees. Keep the entire head in view with a little space above the hair."
  },
  "full-body shot":{
    label:"全身",hint:"從頭到腳完整入鏡，四肢周圍留白。",
    shot:"full-body",detail:"entire figure visible from head to feet",
    tags:"full-body shot, entire figure visible from head to feet, space around the hands and feet",
    direction:"Frame the entire figure from head to feet with space around the hands and feet."
  },
  bent:{
    label:"屈膝全身",hint:"完整呈現姿勢，保留彎曲的膝蓋與支撐點。",
    shot:"full-body",detail:"entire figure visible",
    tags:"full-body shot, entire pose in frame, bent knees and points of support visible",
    direction:"Show the entire pose from head to feet, including the bent knees and points of support."
  },
  reclining:{
    label:"躺姿全身",hint:"建議在生圖工具選 16:9 或 3:2 橫幅。頭頂到雙腳完整入鏡，兩端留白。直接生成沿用原照比例。",
    shot:"wide horizontal full-body",detail:"the camera is far enough back to show her entire body from head to toes, with space beyond her head and both feet",
    intro:"wide full-body shot",
    tags:"horizontal composition, camera pulled back, entire figure visible from head to toes, both feet fully in frame",
    direction:"Pull the camera back for a wide shot. Show the reclining figure from head to toes, with clear space beyond the head and both feet."
  },
  adaptive:{
    label:"動作取景",hint:"依動作範圍留白，保留主要手勢和支撐點。",
    shot:"portrait",detail:"entire gesture visible",
    tags:"balanced portrait composition, clear view of the entire gesture and points of support",
    direction:"Leave enough space for the entire gesture and its points of support."
  }
};
const handCloseUp={
  ...frames["close-up portrait"],handPortrait:true,
  hint:"特寫保留雙手和手腕，略過身材描述。想讓手肘入鏡，請選「半身」。",
  detail:"entire head, shoulders, both wrists and fingertips visible, eyes in sharp focus",
  tags:"loose close-up portrait, entire head and shoulders visible, both hands and wrists in frame, eyes in sharp focus",
  direction:"Frame a loose close-up that includes the entire head, both shoulders, hands and wrists. Keep the eyes in sharp focus."
};
const handWaistUp={
  ...frames["half-body shot"],handPortrait:true,
  hint:"一手托腮，另一手在太陽穴旁伸開食指和中指。手肘低於肩膀，保留完整半身。",
  detail:"entire head visible, elbows in frame below shoulder level",
  tags:"waist-up portrait, entire head visible, elbows in frame below shoulder level",
  direction:"Frame her from the waist up with her entire head visible and her elbows in frame below shoulder level."
};
const handFullBody={
  ...frames["full-body shot"],
  hint:"從頭到腳完整入鏡。比 V 的手肘朝外，托腮的手肘朝下。",
  detail:"entire figure in frame from head to feet, both bent arms fully visible",
  tags:"full-body shot, entire figure visible from head to feet, both bent arms fully in frame",
  direction:"Show her entire figure from head to feet, keeping both bent arms fully in frame."
};
export function resolveFrame(pose,choice="auto",paired=!!pairedFaceGesture(pose?.prompt)){
  if(!choice)return null;
  if(paired&&choice==="close-up portrait")return handCloseUp;
  if(paired&&choice==="half-body shot")return handWaistUp;
  const full=paired?handFullBody:frames["full-body shot"];
  if(choice==="full-body shot")return full;
  if(choice!=="auto")return frames[choice];
  if(!pose)return null;
  const frame=autoFrame(pose),limbs=pose.limbs||{};
  // A chosen leg position must stay in frame; a chosen hand gesture at least
  // needs the adaptive crop when the category alone would crop the upper body.
  if(limbs.legs?.left||limbs.legs?.right||frame===frames["full-body shot"])return full;
  if(paired&&(frame.portrait||frame===frames.adaptive)&&
     !/\b(?:legs?|feet|foot|knees?|ankles?)\b|腿|腳|膝|踝/i.test(pose.prompt))return handWaistUp;
  if((limbs.hands?.left||limbs.hands?.right)&&frame.portrait)return frames.adaptive;
  return frame;
}
function autoFrame(pose){
  const category=pose.category||"";
  if(/^(躺姿|臥姿|俯臥|側躺|仰躺|側臥|仰臥|趴姿)$/.test(category))return frames.reclining;
  if(/^(坐姿|跪姿|蹲姿)$/.test(category))return frames.bent;
  if(/^(站姿|彎腰|全身)$/.test(category))return frames["full-body shot"];
  if(/^(斜倚|倚牆)$/.test(category))return frames["three-quarter length shot"];
  if(category==="特寫")return frames["close-up portrait"];
  if(category==="半身")return frames["half-body shot"];
  const cues=[category,...(pose.tags||[]),pose.name].join(" ");
  if(/躺|臥|趴姿/.test(cues))return frames.reclining;
  if(/坐|蹲|跪/.test(cues))return frames.bent;
  if(/全身|站姿|彎腰/.test(cues))return frames["full-body shot"];
  if(/特寫/.test(cues))return frames["close-up portrait"];
  if(/半身/.test(cues))return frames["half-body shot"];
  return frames.adaptive;
}

// A cropped reference often describes only the upper body. Complete the
// composition without overriding bent knees, crossed ankles or custom leg cues.
function recliningMotion(text,extra){
  // Compress repeated head landmarks from the two common arm-pillow descriptions.
  text=text.replace(/resting the head on the arm below, elbow bent, forearm pulled toward the head|rest the side of the head on the lower arm, bending the elbow so the forearm curls beside the head/gi,
    "resting her head on her bent lower arm")
    .replace(/resting her head on her bent lower arm, (?:slight tilt of the head|head tilted to one side)/i,
      "resting her slightly tilted head on her bent lower arm");
  if(/\b(?:legs?|knees?|ankles?|foot|feet|toes?|shins?|thighs?|heels?)\b|腿|膝|踝|腳|足/i.test(join([text,extra])))return text;
  const side=/\bhead (?:positioned )?(?:on|toward|at) (?:the )?(?:(left|right)(?: side)? of the frame|frame (left|right))\b/i;
  if(!side.test(text))return sentence(text)+" She extends both legs naturally along the surface.";
  return text.replace(side,(_,a,b)=>{
    const start=(a||b).toLowerCase(),end=start==="left"?"right":"left";
    return "head on the "+start+" and both legs extending naturally to the "+end;
  });
}

// Library instructions can contain several verbs per sentence. Inflect only
// known commands, leaving nouns such as "lower legs" and "gaze angled" intact.
const commands=new Set([...actions.keys(),"shift","pinch","bite","let","lay","fold","peek","hinge","grasp","steady","incline"]);
function describeInstruction(text){
  const clause=text.replace(/(^|,\s*(?:and\s+)?|\band\s+)((?:gently|lightly) )?(?!(?:lower (?:legs?|arms?)|gaze angled|face turned)\b)([a-z]+)\b/gi,
    (match,sep,adverb,word)=>{
      const verb=word.toLowerCase();
      if(!commands.has(verb))return match;
      const conjugated=verb==="steady"?"steadies":verb+(/(?:ch|sh|s|x)$/.test(verb)?"es":"s");
      return (sep||"She ")+(adverb||"").toLowerCase()+conjugated;
    });
  return sentence(clause);
}

// Shorten the recurring joint descriptions from recognize.py, keeping the
// actual movement independent from the library category used for framing.
const ongoingActions=new Set([...actions.values(),"seated","posing","walking","running","dancing"]);

// A translated caption can introduce the same woman again. Only fold a
// recognized leading action into the existing subject, never a prop or a name.
export function subjectMotion(text){
  return text.replace(/(^|[,;.!?]\s+)(?:(?:a|the)\s+)?(?:woman|model|subject)\s+(?:is\s+)?([a-z]+)\b/gi,(match,sep,verb)=>{
    const word=verb.toLowerCase();
    const action=ongoingActions.has(word)?word:actions.get(word.replace(/s$/,"")) || actions.get(word.replace(/es$/,""));
    return action ? sep+action : match;
  }).replace(/\bleaning (against [^,;.]+) with her back to the side\b/gi,"leaning sideways $1");
}

function compactPose(prompt,surface){
  const parts=trimEnd(prompt).split(/\.\s+/);
  return parts.map(part=>{
    const text=part.trim().replace(/^(?:a woman|the woman|the subject)\s+/i,"She ")
      .replace(/^She (?=(?:\w+ing|seated)\b)/,"She is ");
    if(/^(?:she|he|they|her|his|the|a|an)\b|[^\x00-\x7f]/i.test(text)||/,\s*the subject \w+s\b/i.test(text)){
      return sentence(text);
    }
    const first=text.replace(/^(gently|lightly) /i,"").split(" ")[0].toLowerCase();
    if(commands.has(first)&&(parts.length>1||!actions.has(first))){
      return describeInstruction(text);
    }
    const phrase=posePhrases(text)
      .replace(/^(?:focus on the upper body gesture|emphasis on the head position and facial gesture),\s*/i,"")
      .replace(/^standing with weight on the legs\b/i,"standing")
      .replace(/^standing(?: upright)?, torso upright\b/i,"standing upright")
      .replace(/^standing with a forward bend at the hips\b/i,"bending forward at the hips")
      .replace(/^lowering into a compact squat with the knees deeply bent\b/i,"squatting low")
      .replace(/^kneeling, shins folded back beneath the thighs\b/i,"kneeling on both knees"+surface+", her lower legs folded naturally behind her")
      .replace(/, torso leaning to the (right|left) of the frame\b/i,". She gently leans her upper body to the $1")
      .replace(/(^|, )arms spread apart to either side\b/i,"$1extending both arms slightly outward for balance")
      .replace(/^one hand raised\b/i,"raising one hand")
      .replace(/\bfacing turned\b/i,"face turned")
      .replace(/\blowering legs\b/i,"lower legs")
      .replace(/, looking surprised$/i," with a surprised expression")
      .replace(/\blooking at the camera\b/i,"looking directly at the camera")
      .replace(/, keeping a calm expression$/i," with a calm expression")
      .replace(/, smiling softly$/i," with a soft smile")
      .replace(/^torso upright\b/i,"holding her torso upright")
      .replace(/^head tilted to one side\b/i,"tilting her head to one side");
    const firstWord=phrase.split(/[\s,]/,1)[0].toLowerCase();
    return sentence(ongoingActions.has(firstWord)?"She is "+firstWord+phrase.slice(firstWord.length):phrase);
  }).join(" ");
}

// A bedroom can also contain a tabletop pose. Only link contact points to
// bedding when the pose identifies the bed and no other support is specified.
function bedroomMotion(pose,extra){
  const {prompt,tags=[]}=pose;
  const namedBed=/\b(?:bed|mattress)\b/i.test(prompt);
  const onBed=namedBed||tags.some(tag=>/^(?:床上|床面)$/.test(tag));
  const otherSupport=/\b(?:tabletop|table|floor|sofa|couch|chair|bench|rug|carpet|mat)\b|桌|地面|地板|沙發|椅|地毯|瑜珈墊/i;
  if(!onBed||otherSupport.test(join([prompt,...tags,extra])))return prompt;
  const located=namedBed?prompt:prompt.replace(
    /\b(?:lie|lies|lying) (?:prone|face down|on (?:one|her) side|on her back)(?= with\b|[,.]|$)/i,
    match=>match+(/ on /i.test(match)?" across the bed":" on the bed"));
  return located
    .replace(/\balong the surface\b/gi,"along the mattress")
    .replace(/\bon the surface\b/gi,"on the sheets");
}

// Older libraries contain only a place label and camera tags. Add visible
// setting cues only for that exact format. Never decorate a custom description.
const sceneDefaults=new Map([
  ["bedroom","a furnished bedroom with a large bed, rumpled sheets, pillows against a headboard and a bedside table by a curtained window"],
  ["bathroom","a bathroom with tiled walls, a washbasin and folded towels"],
  ["living room","a living room with a sofa, cushions, a low table and windows"],
  ["kitchen","a kitchen with cabinets, a countertop, a sink and tiled backsplash"],
  ["street","a city street with a sidewalk, storefronts and distant buildings"],
  ["café","a café with wooden tables, chairs and a counter by the window"],
  ["beach","a sandy beach with breaking waves and the ocean horizon"],
  ["poolside","a tiled pool deck beside rippling blue water and lounge chairs"],
  ["forest","a forest with tree trunks, leafy branches and a woodland path"],
  ["garden","a garden with shrubs, flowers and a stone path"],
  ["office","an office with a desk, shelves and large windows"]
]);
const sceneTag=/^(?:natural light|window light|studio lighting|backlight|warm light|night scene|front view|side view|three-quarter view|low angle|high angle|eye-level|bright tones|warm tones|cool tones|dark moody tones)$/i;
export function referenceSetting({setting,pose,extra,mode}){
  const [location,...tags]=trimEnd(setting).split(/,\s*/);
  if(!tags.every(tag=>sceneTag.test(tag)))return setting;
  const name=location.toLowerCase().replace(/^(?:indoor|outdoor) /,"");
  let place=sceneDefaults.get(name);
  if(name==="park"&&!/^indoor /i.test(location)){
    const grass=pose.tags?.includes("地面")&&!extra?"green grass beneath her":"a green lawn";
    place="an outdoor park with "+grass+", leafy trees and a winding path in the background";
  }else if(name==="photo studio"){
    if(/^outdoor /i.test(location))place="an outdoor photo set with a paved terrace and leafy plants";
    else if(/木地板|木質地板/.test(pose.description))place="a furnished room with a wooden floor, wall paneling and a side table";
    else place="a furnished studio interior with a textured wall, tall windows and a low cabinet";
  }else if(name==="hotel room"&&mode!=="compact"){
    place="a hotel room with a made bed, bedside lamps and a curtained window";
  }
  return place?join([place,...tags]):setting;
}

function applyReferenceScene(options){
  const setting=referenceSetting(options),{pose,extra}=options;
  let prompt=pose.prompt;
  if(/\b(?:bedroom|bed|mattress|bedding|sheets)\b/i.test(setting))prompt=bedroomMotion(pose,extra);
  if(/\bwood(?:en)? floor\b/i.test(setting)&&!/\b(?:carpet|rug|mat)\b|地毯|墊/i.test(extra)){
    prompt=prompt.replace(/\bon the floor\b/i,"on the wooden floor");
  }
  if(/\bwood(?:en)? tabletop\b/i.test(setting)){
    prompt=prompt.replace(/\bon a broad flat surface\b/i,"on a broad wooden tabletop")
      .replace(/\bon the surface\b/gi,"on the tabletop");
  }
  return {...options,setting,pose:{...pose,prompt}};
}

// Allow a little context around a full figure. Respect a close-up, a user
// selected crop, a studio backdrop and a request to keep the original image.
function sceneContext({frame,setting,original}){
  if(original||!setting||!frame||/backdrop|seamless|filling the background/i.test(setting))return "";
  return frame.portrait?"keep the background visible around the shoulders":"leave room around the subject to show the surroundings";
}

function compactScene({original,hasTarget,frame,setting,poseScene,camera}){
  if(original){
    const place=frame?"original setting and lighting":"original setting, lighting and framing";
    return {place:hasTarget&&place,surface:""};
  }
  const place=trimEnd(setting);
  if(!poseScene)return {place,angle:camera.angle,surface:""};
  // Only embellish a generic hotel scene from the recognizer. Never replace
  // a specific backdrop, a custom scene, or the user's original surroundings.
  const tags=place.split(/,\s*/);
  const hotel=/^(?:indoor )?hotel room$/i.test(tags[0])&&
    tags.slice(1).every(tag=>/^(?:natural light|window light|eye-level|warm tones|bright tones)$/i.test(tag));
  const eye=tags.indexOf("eye-level");
  if(eye>=0)tags.splice(eye,1);
  if(hotel){
    tags[0]="an elegant hotel room with a made bed and bedside lamps";
    const sun=tags.indexOf("natural light");
    if(sun>=0)tags[sun]="soft natural window light";
  }
  return {place:join(tags),angle:eye>=0?"eye-level photography":"",surface:hotel?" on a soft carpet":""};
}

function expressionSentence(expression){
  return sentence(/^(?:looking|laughing|smiling|gazing)\b/i.test(expression)?"She is "+expression:expression);
}

function compactPrompt(options,lens){
  const {pose,look,hasTarget,clothes,cloth,extra,camera,frame,single,hero,nsfw}=options;
  const {style="photorealistic editorial portrait",texture,light,depth}=camera;
  const finish=style==="photorealistic editorial portrait"?"photorealistic":style.replace(/ portrait$/,"");
  const shot=[finish,frame?.shot,"photograph"].filter(Boolean).join(" ");
  const details=portraitDetails(look).replace(/^fair and luminous skin/,"fair luminous skin");
  const outfit=cloth?"the outfit in the clothing reference":clothes||(hasTarget&&"her original outfit");
  const single_=single?"single ":"";
  const subject=hero?shot+" of a "+single_+[hero.ageWord,hero.who,"woman"].filter(Boolean).join(" "):
    shot+" of a "+single_+"24-year-old Japanese woman with "+details;
  const {place,angle,surface}=compactScene(options);
  const heroine=[
    hero&&(hero.body||look)&&sentence("She has "+join([look&&portraitDetails(look),hero.body])),
    hero&&sentence("She has "+hero.hair),
    hero&&hero.makeup&&sentence("She wears "+hero.makeup)
  ].filter(Boolean).join(" ");
  const poseText=compactPose(pose.prompt,surface)+(hero?.expression?" "+expressionSentence(hero.expression):"")+
    (hero&&nsfw&&hero.priv.length?" "+sentence(join(hero.priv)):"");
  const wide=frame===frames.reclining;
  const sceneFirst=!options.original&&!!place;
  const composition=frame&&!wide&&join(["centered composition",frame.detail,!sceneFirst&&"unobstructed foreground"]);
  return [
    sentence(join([subject,outfit&&"wearing "+outfit])),
    heroine,
    sceneFirst&&sentence("The setting is "+place),
    sentence(sceneContext(options)),
    wide&&sentence(frame.detail),
    hasTarget&&!look&&(hero?"Her face matches the original photo.":"Her face and hairstyle match the original photo."),
    poseText,
    sentence(join([composition,!sceneFirst&&place,light,texture,angle,lens,depth])),
    nsfw&&NSFW_NOTE,
    extra
  ].filter(Boolean).join(" ");
}

function photoPrompt(options){
  const {mode,pose,look,hasTarget,clothes,cloth,original,setting,extra,camera,frame,single,hero,nsfw}=options;
  const {style,texture,light,angle,depth}=camera;
  const close=frame?frame.portrait:["半身","特寫"].includes(pose.category);
  const wide=frame===frames.reclining;
  const lens=camera.lens==="auto"?(wide?"35mm f/2.8":close?"85mm f/1.8":"50mm f/2.8"):camera.lens;
  if(mode==="compact")return compactPrompt(options,lens);
  const subject=hero?heroineSubject(hero,look):portraitSubject(look);
  const identity=hero?hasTarget&&!look&&"unchanged facial features from the source photo":
    hasTarget&&!look&&"unchanged facial features and hairstyle from the source photo";
  const heroTags=hero?[hero.hair,hero.makeup,...hero.figure,hero.skin].filter(Boolean):[];
  const priv=hero&&nsfw&&hero.priv.length?hero.priv:[];
  const outfit=cloth?"the outfit in the clothing reference":clothes||(hasTarget&&"the original outfit and accessories");
  const place=original?hasTarget&&(frame?"the original setting, background and lighting":
    "the original setting, background, lighting and framing"):trimEnd(setting);
  const sceneFirst=!original&&!!place;
  if(mode==="turbo"){
    return join([
      wide&&frame.intro,sceneFirst&&place,(wide||sceneFirst)&&frame?.tags,sceneContext(options),
      "photorealistic","ultra detailed",texture,"8k","(photorealistic:1.30)","(raw photo:1.20)",
      camera.pores&&"(skin pores:1.15)",!light&&"(natural lighting:1.10)",subject,single,
      identity,...heroTags,style==="photorealistic editorial portrait"?"":style,
      outfit&&"wearing "+outfit,priv.length&&join(priv),posePhrases(pose.prompt),hero?.expression,
      !sceneFirst&&place,light,!sceneFirst&&!wide&&frame?.tags,angle,lens,depth,nsfw&&NSFW_NOTE,extra
    ]);
  }

  const optics=[
    lens&&(lens.startsWith("85")?"an ":"a ")+lens+" lens",
    angle&&(angle.startsWith("eye")?"an ":"a ")+angle,
    depth
  ].filter(Boolean);
  const last=optics.pop();
  const scene=original&&hasTarget?(frame?"The background, lighting and viewpoint match the original photograph.":
    "The background, lighting, viewpoint and framing match the original photograph."):
    place?sentence("The setting is "+place):"";
  // Keep the requested tags verbatim, then describe the photograph in prose.
  return join([subject,single])+"\n\n"+[
    sceneFirst&&scene,
    sentence(sceneContext(options)),
    wide&&frame.direction,
    sentence("This is a "+(wide?style.replace(/ portrait$/," photograph"):style)),
    hero?(hasTarget&&!look?"Her facial features match the source photograph.":""):
      identity?"The face and hairstyle match the source photograph.":"",
    hero&&hero.figure.length&&sentence("Her figure is "+join(hero.figure)),
    hero&&hero.skin&&sentence("She has "+hero.skin),
    hero&&sentence("She has "+hero.hair),
    hero&&hero.makeup&&sentence("She wears "+hero.makeup),
    outfit&&sentence("They wear "+outfit),
    priv.length&&sentence("She has "+join(priv)),
    pose.prompt&&poseDescription(pose.prompt),
    hero?.expression&&expressionSentence(hero.expression),
    !sceneFirst&&scene,
    !wide&&frame?.direction,
    light?sentence(light+" falls across the subject"):"",
    texture?sentence("The photograph retains "+texture):"",
    last?sentence("The photograph uses "+(optics.length?join(optics)+" and ":"")+last):"",
    nsfw&&NSFW_NOTE,
    extra
  ].filter(Boolean).join(" ");
}

export function referenceInstruction({poseScene,poseOutfit},legacy=false){
  if(poseOutfit){
    const details=poseScene?"outfit and scene descriptions":"outfit description";
    return "Use image 2 for the pose and gesture. Follow the written "+details+".";
  }
  if(poseScene)return "Use image 2 for the pose and gesture. Follow the written scene description for the background.";
  return "Use image 2 only for the pose and gesture."+
    (legacy?" Do not copy the reference person's identity, outfit, or setting.":"");
}

function multiPrompt(options){
  const {pose,ref,look,clothes,cloth,original,setting,extra,frame,single,hero,nsfw}=options;
  const priv=hero&&nsfw&&hero.priv.length?hero.priv:[];
  return [
    "Create one realistic photograph of the adult in image 1. "+
      (hero?"Keep the face.":look?"Keep the face and body proportions.":
        "Preserve the face, hair and body proportions."),
    "Appearance: "+join([hero?heroineSubject(hero,look):portraitSubject(look),hero&&join([hero.hair,hero.makeup,...hero.figure,hero.skin])])+".",
    hero?.expression&&"Expression: "+hero.expression+".",
    single&&"Composition: "+single+".",
    original?"Keep the background, light, shadows and viewpoint of image 1. "+
      (frame?"":"Preserve its framing. ")+"Use existing furniture for support.":
      setting?"Place the subject in this setting: "+trimEnd(setting)+". Match its lighting and perspective.":"",
    ref&&referenceInstruction(options),
    frame===frames.reclining&&frame.direction,
    pose.prompt&&"Pose: "+pose.prompt,
    frame!==frames.reclining&&frame?.direction,
    cloth?"Use only the outfit from image "+(ref?3:2)+", matching its materials, colors and cut.":
      clothes?"Dress the subject in "+clothes+".":"Keep the outfit and accessories from image 1.",
    priv.length&&"Show: "+join(priv)+".",
    nsfw&&NSFW_NOTE,
    extra,
    "Retain the original aspect ratio, natural anatomy, realistic contact shadows and fabric folds."
  ].filter(Boolean).join("\n");
}

export function buildPrompt(options){
  const {pose,useLook,outfit,cloth,heroine}=options;
  const look=useLook?trimEnd(pose.subjectPrompt):"";
  const clothes=cloth?"":trimEnd(outfit).replace(/^wearing\s+/i,"");
  const raw=poseMotion(pose);
  if(!raw)return "";
  const paired=pairedFaceGesture(raw);
  const frame=resolveFrame(pose,options.camera?.frame,!!paired);
  const single=options.singleSubject===false?"":singleComposition;
  const action=subjectMotion(paired?gestureMotion(paired,frame,isFrontView(options,raw)):raw);
  let hero=heroine||null;
  if(hero&&frame?.handPortrait){
    // Keep full-length proportions out of a crop focused on the face and hands.
    const figure=frame===handCloseUp?[]:hero.upperFigure||[];
    hero={...hero,figure,body:join([...figure,hero.skin])};
  }
  const motion=frame===frames.reclining?recliningMotion(action,options.extra):action;
  const prompt=hero?.overridesPose?stripExpression(motion):motion;
  const input={...options,pose:{...pose,prompt},look,clothes,frame,single,hero};
  if(options.mode==="multi")return multiPrompt(input);
  return photoPrompt(options.poseScene&&!options.original?applyReferenceScene(input):input);
}
