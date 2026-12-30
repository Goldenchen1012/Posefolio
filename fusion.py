"""Combine independent image observations and RTMPose geometry without saved labels."""
import re

from looks import FIELDS as LOOK_FIELDS

POSTURE = {
    "站姿": ("站立", "stand upright"),
    "坐姿": ("坐在支撐面上", "sit on a stable surface"),
    "跪姿": ("屈膝跪下", "kneel on the surface"),
    "蹲姿": ("屈膝下蹲", "bend the knees and squat"),
    "彎腰": ("站立並從髖部向前俯身", "bend forward from the hips while standing"),
    "斜倚": ("上身向一側斜倚", "lean sideways against a support"),
    "倚牆": ("側身倚靠牆面", "lean against a wall"),
    "躺姿": ("身體躺下", "lie down on the surface"),
}
STYLES = {"躺姿": {"俯臥":"lie prone", "側躺":"lie on one side", "仰躺":"lie on the back"},
          "坐姿": {"盤腿坐":"sit cross-legged", "椅坐":"sit on a chair", "蜷坐":"sit with knees drawn in"}}
EXTRA = {
    "直視鏡頭": ("目光望向鏡頭", "look at the camera"),
    "側望": ("視線望向側方", "gaze to the side"),
    "垂眸": ("目光向下", "look down"),
    "仰望": ("抬眼向上望", "look up"),
    "閉眼": ("雙眼輕閉", "eyes gently closed"),
    "微笑": ("面帶微笑", "smile softly"),
    "大笑": ("開懷大笑", "laugh openly"),
    "平靜": ("神情平靜", "keep a calm expression"),
    "嘟嘴": ("微微嘟嘴", "purse the lips slightly"),
    "驚訝": ("露出驚訝表情", "look surprised"),
    "托腮": ("屈臂托住下巴", "rest the chin on one hand"),
    "撥髮": ("用手輕撥頭髮", "brush the hair aside with one hand"),
    "手靠臉側": ("一手靠近臉側", "bring a hand close to the face"),
    "叉腰": ("手扶腰側", "rest a hand on the waist"),
    "拉開布料": ("用手拉開布料", "draw the fabric aside"),
    "晾衣": ("抬手晾掛衣物", "reach up to hang a garment"),
    "掀簾": ("用手拉開布簾", "draw the curtain aside"),
    "扶簾": ("用手輕扶布簾", "touch the curtain gently"),
}
PROPS = dict(zip(
    "布料 窗簾 衣物 衣架 毛巾 杯子 湯匙 瓶子 噴霧瓶 籃子 細棒 飲料 手機 書本 花 帽子 包包 眼鏡".split(),
    ["a piece of fabric","a curtain","a garment","a clothes hanger","a towel","a cup","a spoon",
     "a bottle","a spray bottle","a basket","a thin stick","a drink","a phone","a book","a flower",
     "a hat","a bag","a pair of glasses"], strict=True))
OBJECT_WORDS = {
    "籃子":"籃|篮", "布料":"布料|布巾|布簾|布条|布條|織物|一塊布", "窗簾":"窗簾|布簾",
    "湯匙":"匙|勺", "杯子":"杯", "噴霧瓶":"噴霧|噴瓶|噴劑", "瓶子":"瓶", "衣物":"衣服|衣物|上衣",
    "細棒":"細棒|小棒|木棒|棒狀", "書本":"書", "帽子":"帽", "包包":"提包|皮包|手袋|背包|包包",
}
STYLE_WORDS = {"仰躺":"仰躺|仰臥|面朝上", "側躺":"側躺|側臥|側身躺", "俯臥":"趴|俯臥|俯躺",
               "椅坐":"坐[^，。]{0,8}[椅凳]", "盤腿坐":"盤腿|盤坐", "蜷坐":"抱膝|蜷坐|膝蓋靠近胸"}
GESTURES = {
    "晾衣": "晾衣|晾曬|曬衣|晾掛", "掀簾": "(?:掀|拉|撥)[^，。]{0,6}簾",
    "扶簾": "(?:抓|扶|捏|握|撫)[^，。]{0,6}簾",
    "托腮":"托[^，。]{0,3}(?:臉|腮|下巴)", "撥髮":"撥[^，。]{0,4}髮", "叉腰":"叉腰|手扶腰",
    "拉開布料":"拉開[^，。]{0,4}布", "手靠臉側":"手[^，。]{0,4}臉側",
}


def held(prop, text):
    word = OBJECT_WORDS.get(prop, prop)
    return re.search(r"(?:拿|持|握|提|捧|扶|拉|抓|舉|拎|端|捏|夾|把)[^，。；、,]{0,8}(?:" + word + ")", text)


def choose_category(joints, visual):
    j, v = joints["category"], visual["category"]
    text = visual["observation"]
    if (j == "半身" and v in ("半身","站姿") and "軀幹直立" in joints["description"]
            and re.search("站立|站在|站著|站於|站姿|立姿", text)):
        return "站姿", "關節顯示軀幹直立，視覺描述提及站立。請核對未入鏡的下肢。"
    if j == v:
        return j, "兩個模型的主分類一致。"
    if j == "半身" and v in POSTURE:
        if visual["framing"] in ("全身","膝上") or (v == "斜倚" and "屈肘支撐" in joints["tags"]):
            return v, "關節不足以判定完整體位，暫採視覺分類。"
        return j, "畫面無法確認下肢支撐，保留半身動作。"
    if j == "站姿" and v == "坐姿" and visual["limbs"] in STYLES["坐姿"] and visual["support"] != "不明":
        return v, "視覺模型同時辨識出坐法與支撐面，請確認重心。"
    if j == "站姿" and v == "倚牆" and visual["support"] == "牆面" and visual["hands"] == "扶牆":
        return v, "視覺模型同時辨識出牆面和扶牆動作，請確認接觸點。"
    return j, "保留關節推估的體位，請核對支撐位置。"


def visual_choices(visual):
    """Editable titles from the visual model alone, including a portrait crop when applicable."""
    category = visual["category"]
    title = visual.get("name")
    title = title.strip() if isinstance(title, str) else ""
    title = title.replace("+", "＋")
    # Keep the model's action but never attach a contradictory category to it.
    _, sep, action = title.partition("＋")
    if not sep:
        action = title.removeprefix(category)
    action = re.sub(r"^(?:站立|站姿|坐姿|半身|特寫|跪姿|蹲姿|躺姿)", "", action).strip(" 、，。＋")
    if not action or len(action) > 24 or any(c in action for c in "\r\n"):
        action = next((visual[k] for k in ("hands", "gaze", "expression")
                       if visual.get(k) not in (None, "", "不明", "平靜")), "")

    def choice(cat):
        return {"category": cat, "name": cat + ("＋" + action if action else "")}

    options = [choice(category)]
    framing = visual["framing"]
    if framing in ("半身", "特寫") and framing != category:
        options.append(choice(framing))
    return options


def combine(joints, visual):
    """Return an editable bilingual draft and a trace of which evidence was used."""
    category, reason = choose_category(joints, visual)
    conflict = category != visual["category"] or category != joints["category"]
    base = dict(joints)
    # Keep appearance separate from the action, even when the pose needs manual review.
    base.update({key: visual[key] for key in LOOK_FIELDS if visual.get(key)})
    if category == "站姿" and joints["category"] == "半身":
        base.update(category=category, name=base["name"].replace("半身","站姿"),
                    description="站立，"+base["description"], prompt="stand upright, "+base["prompt"])
    elif category != joints["category"]:
        zh, en = POSTURE[category]
        base.update(category=category, name=category, description=zh+"。", prompt=en, tags=[])
    if not base.get("name"):
        return base, dict(conflict=True, reason="關節資訊不足，請手動核對。")
    tags = list(base["tags"])
    extra_names = []
    zh, en = [base["description"].rstrip("。")], [base["prompt"]]

    def append(tag, chinese, english, title=False):
        if tag not in tags:
            tags.append(tag)
            zh.append(chinese)
            en.append(english)
            if title:
                extra_names.append(tag)

    text = visual["observation"]
    style = visual["limbs"]
    choices = STYLES.get(category, {})
    known = next((t for t in tags if t in choices), None)
    if style in choices:
        if known and known != style:
            conflict = True
            reason += " 細分類不同，請核對腿部或躺臥方向。"
        elif not known and category == visual["category"] and re.search(STYLE_WORDS[style],text):
            append(style, style, choices[style])
            base["name"] = style + "".join(base["name"].partition("＋")[1:])
    elif (style in STYLES["躺姿"] or style in STYLES["坐姿"]
          or style == "下蹲" and category != "蹲姿"
          or style == "雙膝跪地" and category != "跪姿"
          or style == "雙腿交叉" and (category in ("蹲姿","彎腰","跪姿") or known == "蜷坐")):
        conflict = True
        reason += " 腿部欄位與體位不符，未採用。"
    prop = visual["prop"]
    braced = any(t in tags for t in ("枕臂","前臂支撐","手掌支撐","屈肘支撐","前臂貼牆","托腮"))
    gesture = next((tag for tag,pattern in GESTURES.items() if re.search(pattern,text)),None)
    if gesture and not braced:
        if gesture in ("晾衣","掀簾","扶簾","拉開布料") or not {"雙手下探","舉手","展臂"}.intersection(tags):
            append(gesture, *EXTRA[gesture], title=True)
    if prop in PROPS and not (gesture in ("晾衣","掀簾","扶簾","拉開布料") and prop in ("衣物","布料","窗簾")):
        if braced or not held(prop, text):
            conflict = True
            reason += " 無法確認手持道具，未加入草稿。"
        else:
            tag = {"籃子":"持籃","湯匙":"持勺","杯子":"持杯","噴霧瓶":"持噴霧瓶"}.get(prop, "手持"+prop)
            append(tag, "手持"+prop, "hold "+PROPS[prop], title=True)
    gaze = visual["gaze"]
    if re.search("閉眼|閉著眼|閉上雙眼|眼(?:睛)?(?:緊|微)?閉",text):
        gaze = "閉眼"
    elif re.search("向下看|低頭看|低頭望|垂眸|(?:目光|視線|望|看)向下",text):
        gaze = "垂眸"
    elif re.search("(望|看)向[左右側]",text):
        gaze = "側望"
    if gaze != visual["gaze"] and visual["gaze"] != "不明":
        conflict = True
        reason += " 視線欄位與描述不同，暫採文字描述。"
    if gaze in EXTRA:
        append(gaze, *EXTRA[gaze], title=True)
    expression = visual["expression"]
    # The small model tends to default to a smile in the constrained field.
    if expression in EXTRA and (expression not in ("微笑","大笑") or re.search("笑|愉悅|嘴角[輕上]揚",text)):
        append(expression, *EXTRA[expression], title=expression!="平靜")
    support = visual["support"]
    if support != "不明" and category == visual["category"] and support[0] in text:
        tags.append(support)
    title = base["name"].removesuffix("動作")
    if extra_names and "＋" not in title:
        title += "＋" + extra_names[0]
    base.update(name=title, tags=list(dict.fromkeys(tags))[:16],
                description="，".join(zh)+"。", prompt=", ".join(en))
    return base, dict(conflict=conflict, reason=reason)
