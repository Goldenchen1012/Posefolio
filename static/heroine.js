// Turns the heroine settings into English prompt fragments. The catalog in
// assets/characters.json is the single source of the wording: every option carries a
// "tag" (a phrase that fits after a comma), plus "adj" / "age" / "style" where needed.
const CUSTOM = "custom:";
const join = parts => parts.filter(Boolean).join(", ");
export const GENITAL_TERM = "exposed genitals";

function pick(group, settings){
  const raw = String(settings?.[group.key] ?? group.default ?? "");
  if(raw.startsWith(CUSTOM))return {custom:raw.slice(CUSTOM.length).trim(), option:null};
  return {custom:"", option:group.options.find(o=>o.id === raw) || group.options[0]};
}
const tagOf = (group, settings)=>pick(group, settings).custom || pick(group, settings).option?.tag || "";

// scope: "all" (look, skin and figure) | "look" (hair, colour, makeup, expression) | "off"
export function heroineBlocks(settings, catalog, scope="all"){
  if(!settings || !catalog || scope === "off")return null;
  const group = key=>[...catalog.groups, ...catalog.body].find(g=>g.key === key);
  const full = scope !== "look";
  const ethnicity = pick(group("ethnicity"), settings), age = pick(group("age"), settings);
  const hair = pick(group("hair"), settings), color = pick(group("hairColor"), settings);
  const who = ethnicity.custom || ethnicity.option.adj || "Japanese";
  // The tag formats already introduce "1 adult woman". Add attributes only.
  const identity = join([age.option?.age && age.option.age+" years old", who, age.option?.tag]);
  const colorWord = color.custom ? color.custom.replace(/\s+hair$/i,"") : color.option.adj;
  const hairPhrase = hair.custom ? join([colorWord+" hair", hair.custom]) : `${colorWord} ${hair.option.style}`;
  const expression = tagOf(group("expression"), settings);
  const figureTags = keys=>full ? keys.map(k=>tagOf(group(k),settings)).filter(Boolean) : [];
  const figure = figureTags(["height","waist","hips","bust","muscle"]);
  const upperFigure = figureTags(["waist","bust","muscle"]);
  const skin = full ? tagOf(group("skin"), settings) : "";
  const priv = ["nipple", "pubic", "genital", "wetness"].map(k=>tagOf(group(k), settings)).filter(Boolean);
  const blocks = {
    scope, who, ageWord:age.option?.age ? `${age.option.age}-year-old` : "",
    identity, hair:hairPhrase, makeup:tagOf(group("makeup"), settings), expression,
    overridesPose:!!expression, figure, upperFigure, skin, priv
  };
  blocks.body = join([...figure, skin]);
  blocks.line = join([blocks.hair, blocks.makeup, ...figure, skin]);
  return blocks;
}

// Expressions can occur between two movements, or at the beginning of a
// sentence. Drop just those clauses, retaining head turns, gestures and props.
const faceClause = /^(?:as\s+)?(?:(?:she|the (?:subject|woman|model))\s+(?:is\s+)?)?(?:looking|looks?|gazes?|gazing|stares?|staring|glancing|smiling|smiles?|laughing|laughs?|winking|peering|(?:her |the )?(?:gaze|expression|eyes)|(?:keep|keeping) (?:a |an )?\w+ expression)\b/i;
const smileClause = /^(?:with |showing )?(?:a |an |her )?(?:[\w-]+ ){0,3}(?:smile|expression|gaze)(?: on her face)?$/i;
export function stripExpression(text=""){
  const clean = String(text)
    .replace(/\b(bright|soft|gentle|calm),\s+(?=(?:slightly )?[\w-]+ (?:smile|expression)\b)/gi,"$1 ")
    .replace(/\s+with (?:direct )?eye contact\b/gi,"")
    .replace(/(?:,\s*|\s+)(?:and\s+)?to\s+(?:look|gaze|stare|smile|laugh)\s+(?:directly\s+)?(?:into|at|toward|towards)\s+the\s+camera/gi,"")
    .replace(/\s+(?:with|keeping|showing|in)\s+(?:(?:a|an|her)\s+)?(?:(?:soft|gentle|faint|slight|candid|calm|warm|sweet|surprised|shy|playful|pensive|relaxed|alluring|flirty|focused|serious|dreamy|radiant|thoughtful|seductive|neutral)\s+)*(?:smile|expression|gaze|look)\b(?: on her face)?/gi,"");
  return clean.replace(/[^.!?。！？]+[.!?。！？]?/g,sentence=>{
    const end=sentence.match(/[.!?。！？]$/)?.[0] || "";
    const parts=sentence.slice(0,sentence.length-end.length).trim().split(/(\s*[,;]\s*(?:(?:and|while)\s+)?|\s+(?:and|while)\s+)/i);
    let kept="";
    for(let i=0;i<parts.length;i+=2){
      const part=parts[i];
      if(!part || faceClause.test(part) || smileClause.test(part))continue;
      kept+=(kept?parts[i-1]:"")+part;
    }
    return kept ? sentence.match(/^\s*/)[0]+kept+end : "";
  }).trim();
}

// The private phrases are only written for NSFW outfits, and then the default
// negative "exposed genitals" has to go so the two do not fight.
export function privateRequested(blocks, nsfw){
  return !!(nsfw && blocks && blocks.priv.length);
}
