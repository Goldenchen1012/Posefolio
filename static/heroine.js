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
  const identity = join([age.option?.age ? `${age.option.age}-year-old ${who} woman` : who, age.option?.tag]);
  const colorWord = color.custom ? color.custom + " hair" : color.option.adj;
  const hairPhrase = hair.custom ? join([colorWord, hair.custom]) : `${colorWord} ${hair.option.style}`;
  const expression = tagOf(group("expression"), settings);
  const figure = full ? ["height", "waist", "hips", "bust", "muscle"].map(k=>tagOf(group(k), settings)).filter(Boolean) : [];
  const skin = full ? tagOf(group("skin"), settings) : "";
  const priv = ["nipple", "pubic", "genital", "wetness"].map(k=>tagOf(group(k), settings)).filter(Boolean);
  const blocks = {
    scope, who, ageWord:age.option?.age ? `${age.option.age}-year-old` : "",
    identity, hair:hairPhrase, makeup:tagOf(group("makeup"), settings), expression,
    overridesPose:!!expression, figure, skin, priv
  };
  blocks.body = join([...figure, skin]);
  blocks.line = join([blocks.hair, blocks.makeup, ...figure, skin]);
  return blocks;
}

// Remove gaze and expression clauses from a pose description so the heroine's
// expression is the only one. Head turns and every other movement stay.
export function stripExpression(text=""){
  return String(text)
    .replace(/(?:,\s*|\s+)(?:and\s+)?to\s+(?:look|gaze|stare|smile|laugh)\s+(?:directly\s+)?(?:into|at|toward|towards)\s+the\s+camera/gi, "")
    .replace(/,\s*head\s+(?:lifted|raised|turned|angled|tilted)\s+(?:slightly\s+)?(?:toward|towards|at)\s+the\s+camera/gi, "")
    .replace(/(?:,\s*|;\s*)(?:and\s+)?(?:she\s+)?(?:looking|looks?|gazing|staring|glancing|smiling|smiles?|laughing|laughs|winking|peering)\b[^,.;]*(?=[.;]|$)/gi, "")
    .replace(/(^|[.。!]\s+)(?:look|gaze|stare)\s+(?:straight\s+|directly\s+)?(?:into|at|toward)\s+the\s+(?:camera|lens|viewer)[^.;]*\.?\s*/gi, "$1")
    .replace(/(^|[.。!]\s+)(?:smile|laugh)\s+(?:softly|warmly|gently|openly|brightly|at the camera)[^.;]*\.?\s*/gi, "$1")
    .replace(/\s+(?:with|keeping|in|showing)\s+(?:a|an|her)?\s*(?:(?:soft|gentle|calm|warm|sweet|surprised|shy|playful|pensive|relaxed|alluring|flirty|focused|serious|dreamy|radiant|thoughtful|seductive|neutral)\s+)*(?:smile|expression|gaze|look)\b[^,.;]*/gi, "")
    .replace(/,\s*(?:gaze|expression|eyes)\s+[^,.;]*(?=[.;]|$)/gi, "")
    .replace(/\s{2,}/g, " ").replace(/\s+([.,;])/g, "$1").trim();
}

// The private phrases are only written for NSFW outfits, and then the default
// negative "exposed genitals" has to go so the two do not fight.
export function privateRequested(blocks, nsfw){
  return !!(nsfw && blocks && blocks.priv.length);
}
