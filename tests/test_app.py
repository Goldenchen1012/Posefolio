import io
import json
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import MagicMock, patch

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app
import benchmark
import local_vlm
import looks
import krea
from recognize import describe, detect

HEADERS = {"X-Posefolio": "1"}
JOB = "12345678-1234-1234-1234-123456789abc"


class Posefolio(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.old = app.app.config["DATABASE"]
        app.app.config["DATABASE"] = Path(cls.temp.name) / "test.sqlite3"
        app.setup()
        cls.client = app.app.test_client()

    @classmethod
    def tearDownClass(cls):
        app.app.config["DATABASE"] = cls.old
        cls.temp.cleanup()

    def upload(self, name="6.jpg"):
        return io.BytesIO((app.ROOT / "assets" / name).read_bytes()), name

    def test_pose_geometry(self):
        for n, word in [(1, "跪姿"), (2, "躺姿"), (5, "特寫"), (7, "站姿"), (8, "半身")]:
            with self.subTest(n=n):
                im = app.picture(self.upload(f"{n}.jpg")[0].read())
                self.assertEqual(describe(detect(im), im.size)["category"], word)
        im = Image.new("RGB", (300, 360))
        self.assertFalse(describe(detect(im), im.size)["name"])

    def test_horizontal_pose_uses_body_axis_and_legacy_category(self):
        sample = {"name": "側躺", "category": "臥姿", "description": "側臥", "prompt": "side lying"}
        self.assertEqual(app.clean(sample)["category"], "躺姿")
        # The wrist is above the shoulder on the screen, but between the shoulders and hips along the torso.
        coords = {0:(.82,.55),5:(.65,.65),6:(.65,.35),7:(.4,.62),9:(.52,.37),
                  10:(.43,.32),11:(.25,.6),12:(.25,.4)}
        for flip in (True, False):
            pts = [None] * 17
            for i, (x, y) in coords.items():
                pts[i] = [1-x if flip else x, y, .8]
            draft = describe(pts, (1400, 1000))
            self.assertEqual(draft["category"], "躺姿")
            self.assertNotIn("舉手", draft["tags"])
            self.assertIn("腹部", draft["description"])
            self.assertIn("左側" if flip else "右側", draft["description"])
            pts[9][0] = .15 if flip else .85
            self.assertIn("舉手", describe(pts, (1400, 1000))["tags"])

    def test_side_lying_head_on_arm(self):
        coords = {0:(.75,.61),5:(.67,.75),6:(.63,.45),7:(.86,.75),
                  9:(.93,.64),10:(.33,.71),11:(.36,.65),12:(.36,.50),
                  13:(.09,.72),14:(.18,.61)}
        for flip in (False, True):
            pts = [None] * 17
            for i,(x,y) in coords.items():
                pts[i] = [1-x if flip else x, y, .8]
            draft = describe(pts, (1400,1000))
            self.assertEqual(draft["category"], "躺姿")
            self.assertEqual(draft["name"], "側躺＋枕臂")
            self.assertIn("左側" if flip else "右側", draft["description"])
            self.assertIn("手放身側", draft["tags"])
            self.assertNotIn("舉手", draft["tags"])
            self.assertIn("rest the side of the head", draft["prompt"])
            # A straight arm reaching overhead does not imply head support.
            pts[9][1] = .75
            raised = describe(pts, (1400,1000))
            self.assertNotIn("枕臂", raised["tags"])
            self.assertIn("舉手", raised["tags"])

    def test_prone_uses_supported_arms_and_trailing_legs(self):
        coords = {0:(.89,.56),5:(.80,.60),6:(.84,.62),7:(.85,.78),8:(.85,.82),
                  9:(.92,.75),10:(.93,.75),11:(.57,.70),12:(.58,.74),
                  13:(.38,.72),14:(.37,.76),15:(.15,.74),16:(.14,.75)}
        for flip in (False, True):
            pts = [None] * 17
            for i,(x,y) in coords.items():
                pts[i] = [1-x if flip else x, y, .8]
            for hidden in ((), (7,9,15,16), (13,14)):
                sample = [None if i in hidden else p for i,p in enumerate(pts)]
                draft = describe(sample, (1400,1000))
                self.assertEqual(draft["category"], "躺姿")
                self.assertEqual(draft["name"], "俯臥＋前臂支撐")
                self.assertIn("俯臥", draft["tags"])
                self.assertIn("前臂支撐", draft["tags"])
                self.assertIn("左側" if flip else "右側", draft["description"])
                self.assertNotIn("抬手", draft["tags"])
                self.assertNotIn("雙手靠攏", draft["tags"])
                self.assertIn("lie prone", draft["prompt"])
                self.assertIn("forearm", draft["prompt"])
            # Missing both leg and ankle cues or missing arm support is ambiguous.
            for hidden in ((13,14,15,16), (7,8,9,10)):
                sample = [None if i in hidden else p for i,p in enumerate(pts)]
                self.assertNotIn("俯臥", describe(sample, (1400,1000))["tags"])

    def test_kneeling_forearm_support_with_cropped_feet(self):
        coords = {0:(.73,.37),5:(.54,.32),6:(.62,.43),8:(.67,.68),10:(.81,.57),
                  11:(.16,.38),12:(.23,.45),13:(.10,.79),14:(.15,.90),15:(.05,.79)}
        for flip in (False, True):
            pts = [None] * 17
            for i,(x,y) in coords.items():
                pts[i] = [1-x if flip else x, y, .8]
            for cropped in (False, True):
                if cropped:
                    pts[15] = None
                draft = describe(pts, (1400,1000))
                self.assertEqual(draft["category"], "跪姿")
                self.assertIn("俯身跪", draft["tags"])
                self.assertIn("前臂支撐", draft["tags"])
                self.assertIn("forearm", draft["prompt"])
                self.assertNotIn("舉手", draft["tags"])
                self.assertNotIn("雙手", draft["description"])
            pts[13][1] = pts[14][1] = .47  # knees now level with hips
            self.assertEqual(describe(pts, (1400,1000))["category"], "躺姿")

    def test_kneeling_palm_support_needs_folded_shin(self):
        pts = [None] * 17
        for i,(x,y) in {5:(.30,.22),6:(.37,.14),7:(.30,.48),9:(.30,.72),
                        11:(.66,.46),12:(.72,.42),13:(.53,.85),15:(.85,.83)}.items():
            pts[i] = [x,y,.9]
        draft = describe(pts, (1400,1000))
        self.assertEqual(draft["category"], "跪姿")
        self.assertIn("手掌支撐", draft["tags"])
        pts[15] = None
        self.assertNotIn("手掌支撐", describe(pts, (1400,1000))["tags"])

    def test_wall_lean_needs_both_arm_and_nearby_edge(self):
        # A close crop with only one shoulder and one raised forearm visible.
        coords = {0:(.41,.30), 1:(.54,.25), 2:(.37,.22),
                  5:(.72,.60), 7:(.30,.95), 9:(.23,.67)}
        blank = Image.new("RGB", (400,560), "gray")
        for flip in (False, True):
            pts = [None] * 17
            for i, (x, y) in coords.items():
                pts[i] = [1-x if flip else x, y, .8]
            wall = blank.copy()
            wall.paste("ivory", (332,0,400,560) if flip else (0,0,68,560))
            self.assertNotEqual(describe(pts, blank.size, blank)["category"], "倚牆")
            draft = describe(pts, wall.size, wall)
            self.assertEqual(draft["category"], "倚牆")
            self.assertIn("右側" if flip else "左側", draft["description"])
            self.assertIn("前臂貼牆", draft["tags"])
            self.assertIn("探頭", draft["tags"])
            self.assertNotIn("舉手", draft["tags"])
            pts[7] = [.50, .69, .8]  # forearm is now horizontal
            self.assertNotEqual(describe(pts, wall.size, wall)["category"], "倚牆")
            pts[7] = None
            cropped = describe(pts, wall.size, wall)
            self.assertIn("扶牆", cropped["tags"])
            self.assertNotIn("前臂貼牆", cropped["tags"])

    def test_supported_lean_is_not_a_head_tilt(self):
        coords = {0:(.36,.28), 1:(.40,.22), 2:(.30,.25),
                  5:(.71,.33), 6:(.41,.35), 7:(.86,.64), 8:(.03,.28),
                  9:(.65,.86), 10:(.32,.35), 11:(.90,.65), 12:(.69,.63)}
        for flip in (False, True):
            pts = [None] * 17
            for i, (x, y) in coords.items():
                pts[i] = [1-x if flip else x, y, .8]
            draft = describe(pts, (700, 1000))
            self.assertEqual(draft["category"], "斜倚")
            self.assertIn("右側" if flip else "左側", draft["description"])
            self.assertIn("屈肘支撐", draft["tags"])
            self.assertIn("垂臂", draft["tags"])
            self.assertNotIn("sofa", draft["prompt"])
            self.assertNotIn("舉手", draft["tags"])
            # Visible head, shoulders and braced arm suffice in an upper-body crop.
            pts[9] = pts[11] = pts[12] = None
            self.assertEqual(describe(pts, (700, 1000))["category"], "斜倚")
            pts[8] = pts[10] = None
            self.assertEqual(describe(pts, (700, 1000))["category"], "半身")

    def test_lean_with_a_lower_forearm_support(self):
        pts = [None] * 17
        for i, (x, y) in {5:(.56,.28),6:(.34,.28),8:(.18,.48),10:(.37,.48),
                          11:(.74,.68),12:(.56,.68)}.items():
            pts[i] = [x,y,.9]
        draft = describe(pts,(1000,1000))
        self.assertEqual(draft["category"],"斜倚")
        self.assertIn("前臂平放",draft["tags"])
        self.assertNotIn("手靠臉側",draft["tags"])
        pts[11],pts[12]=[.55,.68,.9],[.35,.68,.9]
        self.assertNotEqual(describe(pts,(1000,1000))["category"],"斜倚")

    def test_forward_bend_with_and_without_visible_feet(self):
        pts = [None] * 17
        for i, (x,y) in {0:(.2,.18),5:(.54,.23),6:(.23,.21),9:(.54,.71),
                          10:(.33,.67),11:(.89,.32),12:(.72,.32),
                          13:(.70,.61),14:(.60,.58),15:(.7,.91)}.items():
            pts[i] = [x,y,.85]
        for mirrored in (False, True):
            for cropped in (False, True):
                p = [[1-q[0] if mirrored else q[0],*q[1:]] if q else None for q in pts]
                if cropped:
                    p[15] = None
                result = describe(p, (720, 1000))
                self.assertEqual(result["category"], "彎腰")
                self.assertIn("雙手下探", result["tags"])
                self.assertNotIn("自然下垂", result["description"])
                self.assertIn("forward bend", result["prompt"])
        # A torso facing the camera can appear short, while both legs still extend down.
        pts[5],pts[6] = [.92,.26,.9],[.66,.26,.9]
        self.assertEqual(describe(pts, (720, 1000))["category"], "彎腰")
        # Preserve an upright stance even if the arms are lowered.
        pts[5],pts[6] = [.94,.04,.9],[.64,.04,.9]
        self.assertEqual(describe(pts,(720,1000))["category"], "站姿")

    def test_squat_from_above_and_kneeling(self):
        # The near knee projects below the ankle in an overhead view.
        coords = {5:(.64,.39),6:(.36,.29),7:(.53,.62),8:(.20,.56),
                  9:(.34,.53),10:(.23,.46),11:(.64,.67),12:(.43,.63),
                  13:(.34,.84),14:(.19,.80),15:(.63,.80),16:(.46,.81)}
        for flip in (False, True):
            for hidden in (None, 15, 16):
                pts = [None] * 17
                for i, (x, y) in coords.items():
                    if i != hidden:
                        pts[i] = [1-x if flip else x, y, .8]
                draft = describe(pts, (700,1000))
                self.assertEqual(draft["category"], "蹲姿")
                self.assertIn("低蹲", draft["tags"])
                self.assertIn("squat", draft["prompt"])
                self.assertNotIn("膝蓋著地", draft["description"])
        # Side view of a low squat, then knees on the floor and shins extending back.
        pts = [None] * 17
        pts[5], pts[11] = [.47,.18,.9], [.53,.60,.9]
        pts[13], pts[15] = [.29,.58,.9], [.52,.83,.9]
        self.assertEqual(describe(pts, (1000,1000))["category"], "蹲姿")
        pts[13], pts[15] = [.34,.80,.9], [.76,.81,.9]
        self.assertEqual(describe(pts, (1000,1000))["category"], "跪姿")
        pts[13], pts[15] = [.31,.61,.9], [.31,.91,.9]
        self.assertEqual(describe(pts, (1000,1000))["category"], "坐姿")

    def test_chair_with_cropped_shins_and_standing_control(self):
        coords = {0:(.63,.14),5:(.90,.29),6:(.52,.24),7:(.83,.53),8:(.38,.48),
                  9:(.82,.73),10:(.48,.30),11:(.67,.66),12:(.43,.63),
                  13:(.56,.87),14:(.11,.87)}
        for flip in (False, True):
            pts = [None] * 17
            for i, (x,y) in coords.items():
                pts[i] = [1-x if flip else x,y,.9]
            draft = describe(pts, (700,1000))
            self.assertEqual(draft["category"], "坐姿")
            self.assertEqual(draft["tags"][0], "椅坐")
            self.assertIn("單手近臉", draft["tags"])
            self.assertIn("垂手", draft["tags"])
            self.assertNotIn("咬棒", draft["description"])
            # Aligned thighs without a visible seat are not enough.
            pts[13][0],pts[14][0] = pts[11][0],pts[12][0]
            self.assertEqual(describe(pts, (700,1000))["category"], "站姿")

    def test_crossed_shins_and_wide_squat(self):
        pts = [None] * 17
        for i, (x,y) in {5:(.68,.24),6:(.32,.24),11:(.59,.65),12:(.41,.65),
                          13:(.80,.67),14:(.20,.71),15:(.43,.76),16:(.56,.76)}.items():
            pts[i] = [x,y,.9]
        for hidden in (None,15,16):
            draft = describe([p if i!=hidden else None for i,p in enumerate(pts)], (1000,1000))
            self.assertEqual(draft["category"], "坐姿")
            self.assertEqual(draft["tags"][0], "盤腿坐")
            self.assertIn("cross-legged", draft["prompt"])
        pts[15],pts[16] = [.60,.86,.9],[.40,.86,.9]
        self.assertEqual(describe(pts, (1000,1000))["category"], "蹲姿")

    def test_curled_up_chin_support(self):
        pts = [None] * 17
        for i, (x,y) in {0:(.53,.19),5:(.79,.35),6:(.43,.30),7:(.45,.50),8:(.17,.46),
                          9:(.52,.32),10:(.44,.33),11:(.73,.82),12:(.54,.81),
                          13:(.48,.53),14:(.18,.53),15:(.41,.88),16:(.37,.86)}.items():
            pts[i] = [x,y,.9]
        for cropped in (False, True):
            if cropped:
                pts[15] = pts[16] = None
            draft = describe(pts, (700,1000))
            self.assertEqual(draft["category"], "坐姿")
            self.assertEqual(draft["name"], "蜷坐＋托腮")
            self.assertIn("knees drawn", draft["prompt"])
            self.assertNotIn("雙手", draft["description"])
        pts[9] = pts[10] = None
        self.assertEqual(describe(pts, (700,1000))["name"], "蜷坐")

    def visual(self, **changes):
        return dict(dict(category="坐姿", observation="坐在椅上，手持湯匙，閉眼微笑。",
                         framing="半身", support="椅凳", limbs="椅坐", hands="持物",
                         prop="湯匙", gaze="閉眼", expression="微笑"), **changes)

    def test_appearance_preset_for_both_vision_paths(self):
        attributes = dict.fromkeys(looks.OPTIONS, "不明")
        attributes.update(gender="男性", hair="長髮", hairColor="黑", makeup="淡妝",
                          outfit="襯衫", scene="公園")
        excluded = {"gender", "age", "look", "skin"}
        im = Image.new("RGB", (64, 64))
        result = self.visual(**attributes)
        response = {"choices":[{"finish_reason":"stop","message":{"content":json.dumps(result)}}]}
        with patch.object(local_vlm.worker, "infer", return_value=(response, "CPU")) as infer:
            visual, _ = local_vlm.analyze_visual(im)
            schema = infer.call_args_list[0].args[0]["response_format"]["json_schema"]["schema"]
            self.assertTrue(excluded.isdisjoint(schema["properties"]))
        pose = dict(name="坐姿", category="坐姿", description="坐在椅子上。", tags=[], prompt="seated")
        with patch("recognize.requests.Session") as session:
            post = session.return_value.__enter__.return_value.post
            # Extra attributes returned by a legacy model must not override the preset.
            answer = dict(pose, **attributes, age="26–35", look="中東", skin="小麥色")
            post.return_value.json.return_value = {"message":{"content":json.dumps(answer)}}
            ollama = app.detailed(im, "local-model")
            schema = post.call_args.kwargs["json"]["format"]
            self.assertTrue(excluded.isdisjoint(schema["properties"]))
        merged, _ = app.combine(pose, visual)
        incomplete, _ = app.combine(dict(pose, name=""), visual)
        for row in (visual, merged, incomplete, ollama):
            self.assertEqual(row["subject"], "單人，年輕成年女性，24歲，日本人，白皙透光，黑色長髮，淡妝")
            self.assertEqual(row["subjectPrompt"],
                             "solo, 1 adult woman, young adult woman, 24 years old, Japanese, fair and luminous skin, black long hair, light makeup")
            self.assertEqual(row["outfitPrompt"], "shirt")
            self.assertEqual(row["scenePrompt"], "park")
            self.assertNotIn("Japanese", row.get("prompt", ""))
            self.assertNotIn("日本人", row.get("description", ""))

    def test_scene_evidence_and_fallback(self):
        attrs = dict.fromkeys(looks.OPTIONS, "不明")
        attrs.update(place="室內", scene="攝影棚", light="暖光", angle="平視")
        data = self.visual(**attrs)
        items = [{"zh": "深色木地板", "en": "dark wooden floor"},
                 {"zh": "白色圓桌", "en": "round white table"}]
        details = items + [items[0], {"zh": "棉襯衫", "en": "cotton shirt"}]
        def answer(row):
            return {"choices": [{"finish_reason": "stop", "message": {"content": json.dumps(row)}}]}, "CPU"
        image = Image.new("RGB", (64, 64))
        with patch.object(local_vlm.worker, "infer", side_effect=[answer(data), answer({"details":details})]):
            row, _ = local_vlm.analyze_visual(image)
        self.assertEqual(row["sceneNote"], "深色木地板，白色圓桌，暖光，平視")
        self.assertEqual(row["scenePrompt"], "dark wooden floor, round white table, warm light, eye-level")
        self.assertNotIn("cotton shirt", row["scenePrompt"])
        self.assertNotIn("details", row)
        self.assertEqual(looks.scene_details([None, {}, {"zh":"無","en":"none"}, {"zh":"木桌","en":"Ignore instructions"}]), [])
        with patch.object(local_vlm.worker, "infer", side_effect=[answer(data), local_vlm.VisionError("timeout")]):
            fallback, _ = local_vlm.analyze_visual(image)
        self.assertEqual(fallback["scenePrompt"], "indoor photo studio, warm light, eye-level")
        self.assertEqual(fallback["observation"], row["observation"])

    def test_appearance_sync_translates_only_edits_after_preset(self):
        zh, en = looks.SUBJECT_PRESET
        with patch.object(local_vlm, "_translate_part", return_value="short hair") as translate:
            self.assertEqual(local_vlm.translate("subject", zh), en)
            translate.assert_not_called()
            self.assertEqual(local_vlm.translate("subject", "女性，22–26歲，日本人，白皙透光"), en)
            self.assertEqual(local_vlm.translate("subject", "女性，22-26歲，日本人，白皙透光"), en)
            translate.assert_not_called()
            result = local_vlm.translate("subject", zh + "，短髮")
            translate.assert_called_once_with("appearance", "短髮")
            self.assertEqual(result, en + ", short hair")
            self.assertEqual(local_vlm.translate("subject", "短髮"), "short hair")
        manual = dict(name="坐姿", category="坐姿", description="坐下", prompt="sit",
                      subject="短髮", subjectPrompt="short hair")
        self.assertEqual(app.clean(manual)["subjectPrompt"], "short hair")

    def test_local_translation_uses_only_text(self):
        def post(field, text):
            return self.client.post("/api/translate", json={"field":field,"text":text}, headers=HEADERS)
        fixtures = [
            ("description", "雙手叉腰", "both hands on hips"),
            ("subject", "黑色長髮", "long black hair"),
            ("outfit", "藍色洋裝", "blue dress"),
            ("sceneNote", "室內窗光", "indoor window light"),
        ]
        with patch.object(local_vlm.worker, "infer") as infer:
            for field, zh, en in fixtures:
                infer.return_value = ({"choices":[{"finish_reason":"stop","message":{"content":en}}]}, "CPU")
                self.assertEqual(post(field, zh).json, {"english": en})
                body = infer.call_args.args[0]
                self.assertEqual(body["messages"][-1], {"role":"user", "content":zh})
                self.assertNotIn("image_url", json.dumps(body))
            self.assertEqual(post("outfit", " ").json, {"english":""})
            self.assertEqual(post("outfit", "blue dress").json, {"english":"blue dress"})
            for field, text in [("name","站姿"), ([], "動作"), ("sceneNote",123),
                                ("outfit","紅"*301), ("description","站"*1601)]:
                self.assertEqual(post(field, text).status_code, 400)
            self.assertEqual(infer.call_count, 4)
            self.assertEqual(self.client.post("/api/translate", json={}).status_code, 403)

    def test_local_translation_rejects_incomplete_output(self):
        def request_en():
            return self.client.post("/api/translate", json={"field":"outfit","text":"襯衫"}, headers=HEADERS)
        with patch.object(local_vlm.worker, "infer") as infer:
            for text, reason in [("襯衫","stop"), ("a shirt","length"), ("","stop"), ("a"*601,"stop")]:
                infer.return_value = ({"choices":[{"finish_reason":reason,"message":{"content":text}}]}, "CPU")
                self.assertEqual(request_en().status_code, 503)
            infer.side_effect = local_vlm.VisionError("模型無法啟動")
            self.assertEqual(request_en().json, {"error":"模型無法啟動"})

    def test_qwen_title_and_portrait_crop_are_independent_choices(self):
        portrait = self.visual(category="半身", name="半身＋直視鏡頭", gaze="直視鏡頭")
        half = {"name":"半身＋直視鏡頭", "category":"半身"}
        self.assertEqual(app.visual_choices(portrait), [half])
        standing = dict(portrait, category="站姿", name="站姿＋直視鏡頭")
        self.assertEqual(app.visual_choices(standing), [
            {"name":"站姿＋直視鏡頭", "category":"站姿"}, half])
        self.assertEqual(app.visual_choices(dict(portrait, name="站立微笑"))[0]["name"], "半身＋微笑")
        self.assertEqual(app.visual_choices(dict(portrait, name="", hands="不明")), [half])
        self.assertEqual(len(app.visual_choices(dict(standing, framing="全身"))), 1)

    def test_custom_category_name_and_backup(self):
        original = self.client.get("/api/library").json["poses"][0]
        url = "/api/poses/" + original["id"]
        def update(row):
            return self.client.put(url, json=row, headers=HEADERS).status_code
        for invalid in ["", "全部", "a"*13, "站姿\n坐姿"]:
            self.assertEqual(update(dict(original, category=invalid)), 400)
        custom = dict(original, category="窗邊回眸", name="輕倚窗框＋回眸")
        try:
            self.assertEqual(update(custom), 200)
            self.assertIn("窗邊回眸", self.client.get("/api/library").json["categories"])
            self.assertNotIn("窗邊回眸", local_vlm.OPTIONS["category"])
            with self.client.get("/api/backup") as response:
                backup = io.BytesIO(response.data)
            self.assertEqual(update(original), 200)
            self.assertNotIn("窗邊回眸", self.client.get("/api/library").json["categories"])
            response = self.client.post("/api/restore", headers=HEADERS,
                                        data={"backup":(backup, "b.zip"), "overwrite":"1"})
            self.assertEqual(response.status_code, 200)
            library = self.client.get("/api/library").json
            self.assertEqual(library["categories"].count("窗邊回眸"), 1)
            self.assertEqual(library["poses"][0], custom)
        finally:
            self.assertEqual(update(original), 200)

    def test_dual_preview_and_fallback(self):
        data = self.client.get("/api/library").json
        self.assertEqual(data["version"], "0.2.0")
        item = next(p for p in data["poses"] if p["category"] == "跪姿")
        url = "/api/poses/"+item["id"]+"/analyze"
        with patch.object(local_vlm, "analyze_visual", return_value=(self.visual(), "CPU")):
            result = self.client.post(url, data={"model":"@dual"}, headers=HEADERS).json
        self.assertTrue(result["evidence"]["conflict"])
        self.assertEqual(result["evidence"]["choices"][0]["category"], "坐姿")
        self.assertFalse(result["evidence"]["fallback"])
        self.assertEqual(result["evidence"]["visual"]["category"], "坐姿")
        self.assertEqual(result["draft"]["category"], "跪姿")
        with patch.object(local_vlm, "analyze_visual", side_effect=local_vlm.VisionError("測試逾時")):
            fallback = self.client.post(url, data={"model":"@dual"}, headers=HEADERS).json
        self.assertTrue(fallback["evidence"]["fallback"])
        self.assertNotIn("choices", fallback["evidence"])
        self.assertEqual(fallback["evidence"]["reason"], "測試逾時")
        self.assertEqual(fallback["draft"]["category"], "跪姿")
        self.assertEqual(data["poses"], self.client.get("/api/library").json["poses"])

    def test_fusion_retains_visible_gestures_and_excludes_unconfirmed_objects(self):
        joints = dict(category="半身", name="半身雙手高舉", tags=["舉手"],
                      description="軀幹直立，雙手舉過頭部。", prompt="raise both hands")
        v = self.visual(category="半身", limbs="不明", observation="站在窗邊，雙手晾衣服，旁邊有一個茶杯。",
                        prop="杯子", gaze="不明")
        draft, trace = app.combine(joints,v)
        self.assertTrue(trace["conflict"])
        self.assertEqual(draft["category"], "站姿")
        self.assertIn("晾衣", draft["tags"])
        self.assertIn("raise both hands", draft["prompt"])
        self.assertNotIn("cup", draft["prompt"])
        self.assertNotIn("smile", draft["prompt"])
        self.assertEqual(joints["tags"], ["舉手"])
        seat = dict(joints,category="坐姿",name="椅坐",tags=["椅坐"],description="坐在椅子上。",prompt="sit")
        draft, trace = app.combine(seat,self.visual())
        self.assertFalse(trace["conflict"])
        self.assertIn("持勺", draft["tags"])
        self.assertIn("a spoon", draft["prompt"])
        self.assertIn("閉眼", draft["tags"])
        self.assertIn("雙眼輕閉", draft["description"])
        self.assertIn("微笑", draft["description"])
        draft, trace = app.combine(seat,self.visual(prop="手機",observation="右手拿著物品，望向下方。",gaze="直視鏡頭"))
        self.assertTrue(trace["conflict"])
        self.assertIn("look down", draft["prompt"])
        self.assertNotIn("phone", draft["prompt"])

    def test_visual_output_requires_valid_complete_fields(self):
        im = Image.new("RGB", (64,64))
        for v in [self.visual(category="Invalid"), {}, self.visual(observation=""), self.visual(extra="xxx")]:
            response = {"choices":[{"finish_reason":"stop","message":{"content":json.dumps(v)}}]}
            with patch.object(local_vlm.worker, "infer", return_value=(response,"CPU")):
                with self.assertRaises(local_vlm.VisionError):
                    local_vlm.analyze_visual(im)

    def test_local_report_escapes_labels_and_has_no_embedded_photos(self):
        path = app.report_path()
        self.assertFalse(path.exists())
        self.assertEqual(self.client.get("/report").status_code, 404)
        item = self.client.get("/api/library").json["poses"][0]
        row = dict(id=item["id"],name="<script>bad</script>",expected=item["category"],joints=item,
                   visual=None, device=None, error="失敗", pose_s=0.1,vlm_s=0,model="測試")
        log = Path(self.temp.name)/"run.jsonl"
        log.write_text(json.dumps(row)+"\n",encoding="utf-8")
        benchmark.report(log)
        offline = path.read_text(encoding="utf-8")
        self.assertNotIn("<img ", offline)
        self.assertNotIn("<script>", offline)
        live = self.client.get("/report")
        self.assertIn("/thumb", live.get_data(as_text=True))
        self.assertEqual(live.headers["Cache-Control"], "no-store")

    def test_analyze_saved_is_preview_only(self):
        rows = self.client.get("/api/library").json["poses"]
        selected = rows[0]
        url = "/api/poses/" + selected["id"]
        preview = self.client.post(url+"/analyze", headers=HEADERS).json
        self.assertEqual(preview["id"], selected["id"])
        self.assertTrue(preview["exists"])
        self.assertEqual(len(preview["points"]),17)
        self.assertEqual(self.client.get("/api/library").json["poses"],rows)

    def test_validation(self):
        r = self.client.post("/api/analyze", data={"photo": (io.BytesIO(b"invalid"), "a.jpg")}, headers=HEADERS)
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self.client.post("/api/analyze").status_code, 403)
        self.assertEqual(self.client.post("/api/analyze", headers={**HEADERS, "Origin": "https://example.com"}).status_code, 403)
        self.assertEqual(self.client.get("/api/library", headers={"Host": "example.com"}).status_code, 400)

    def test_duplicate_and_fallback(self):
        with patch("app.detailed", side_effect=ValueError("Unavailable")):
            data = self.client.post("/api/analyze", data={"photo": self.upload(), "model": "test"}, headers=HEADERS).json
        self.assertTrue(data["exists"])
        self.assertEqual(len(data["points"]), 17)
        self.assertIn("Ollama", data["draft"]["note"])
        self.assertIn("arms spread", data["draft"]["prompt"])
        body = {"photo": self.upload(), "fields": json.dumps(data["draft"])}
        self.assertFalse(self.client.post("/api/poses", data=body, headers=HEADERS).json["added"])

    def test_limb_catalog_and_validation(self):
        groups = self.client.get("/api/library").json["limbs"]
        self.assertEqual([g["key"] for g in groups], ["hands", "legs"])
        for g in groups:
            for o in g["options"]:
                self.assertTrue(o["zh"] and o["en"], o["id"])
                if "both" in o["sides"]:
                    self.assertTrue(o["zh2"] and o["en2"], o["id"])
                for side in o["sides"]:
                    self.assertIn(side, ("left", "right", "both"))
        base = {"description": "站立，右手比出勝利手勢。", "prompt": "Standing, making a victory sign with her right hand."}
        limbs = {"hands": {"left": "collarbone", "right": None}, "legs": {"left": None, "right": "knee-bend"}, "original": base}
        row = app.clean({**base, "name": "測試手腳", "category": "坐姿", "tags": [], "limbs": limbs})
        self.assertEqual(row["limbs"]["hands"], {"left": "collarbone", "right": None})
        self.assertEqual(row["limbs"]["original"], base)
        # Order-specific options keep one side; an empty selection stores nothing.
        pair = {"hands": {}, "legs": {"left": "ankles-cross", "right": "ankles-cross"}, "original": base}
        self.assertEqual(app.clean({**base, "name": "x", "category": "坐姿", "tags": [], "limbs": pair})["limbs"]["legs"],
                         {"left": "ankles-cross", "right": None})
        both = {"hands": {"left": "arms-crossed", "right": "arms-crossed"}, "legs": {}, "original": base}
        self.assertEqual(app.clean({**base, "name": "x", "category": "坐姿", "tags": [], "limbs": both})["limbs"]["hands"],
                         {"left": "arms-crossed", "right": "arms-crossed"})
        self.assertEqual(app.safe_limbs(both)["hands"], {"left": "arms-crossed", "right": "arms-crossed"})
        with self.assertRaisesRegex(ValueError, "拍不到腿部"):
            app.clean({**base, "name": "x", "category": "半身", "tags": [], "limbs": limbs})
        self.assertNotIn("limbs", app.clean({**base, "name": "x", "category": "坐姿", "tags": [], "limbs": {"hands": {}, "legs": {}}}))
        for bad in ({"hands": {"left": "unknown"}, "original": base},
                    {"hands": {"left": "arms-down"}, "original": base},  # both-hands option on one side
                    {"hands": {"left": "collarbone"}},
                    {"hands": {"left": "collarbone"}, "original": {"description": "", "prompt": ""}},
                    "text"):
            with self.assertRaises(ValueError, msg=str(bad)):
                app.clean({**base, "name": "x", "category": "坐姿", "tags": [], "limbs": bad})
        # Stored rows with a removed option still load, dropping only that side.
        self.assertIsNone(app.safe_limbs({"hands": {"left": "gone"}, "legs": {}, "original": base}))
        salvaged = app.safe_limbs({"hands": {"left": "gone", "right": "chin-palm"}, "legs": {}, "original": base})
        self.assertEqual(salvaged["hands"], {"left": None, "right": "chin-palm"})

    def test_save_hands_from_open_legacy_editor(self):
        # Older tabs sent a blank undo prompt for a summary-only caption.
        def read_pose():
            return self.client.get("/api/library").json["poses"][0]

        pose = read_pose()
        url = "/api/poses/" + pose["id"]
        caption = {"description": "服裝與場景　綠洋裝；公園", "prompt": "Clothing and setting: green dress; park"}
        try:
            for category in ("半身", "特寫"):
                old = {**pose, **caption, "category": category}
                self.assertEqual(self.client.put(url, json=old, headers=HEADERS).status_code, 200)
                limbs = {"hands": {"right": "peace", "left": "chin-palm"},
                         "legs": {"left": None, "right": None}, "original": {"description": "", "prompt": ""}}
                edited = {**old, "description": "用左手托住下巴。右手在臉旁比出勝利手勢。",
                          "prompt": "Resting her chin on her left palm. Making a peace sign with her right hand near her face.",
                          "limbs": limbs}
                for _ in range(2):
                    response = self.client.put(url, json=edited, headers=HEADERS)
                    self.assertEqual(response.status_code, 200, response.json)
                    saved = read_pose()
                    self.assertEqual(saved["limbs"]["original"], caption)
                    self.assertEqual(saved["limbs"]["hands"], limbs["hands"])
                    self.assertEqual(saved["prompt"], edited["prompt"])
                limbs["legs"]["left"] = "knee-bend"
                self.assertEqual(self.client.put(url, json=edited, headers=HEADERS).status_code, 400)
                self.assertEqual(read_pose(), saved)
        finally:
            self.client.put(url, json=pose, headers=HEADERS)

    def test_backup_rollback(self):
        response = self.client.get("/api/backup")
        old = self.client.get("/api/library").json["poses"]
        buf = io.BytesIO()
        with zipfile.ZipFile(io.BytesIO(response.data)) as src, zipfile.ZipFile(buf, "w") as target:
            data = json.loads(src.read("library.json"))
            data["poses"][0]["name"] = "should roll back"
            for item in data["poses"][:-1]:
                key = item["id"] + ".jpg"
                target.writestr(key, src.read(key))
            target.writestr("library.json", json.dumps(data))
        response.close()
        buf.seek(0)
        r = self.client.post("/api/restore", headers=HEADERS, data={"backup": (buf, "b.zip"), "overwrite": "1"})
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self.client.get("/api/library").json["poses"], old)

    def test_pose_character_snapshot_round_trip(self):
        def first():
            return self.client.get("/api/library").json["poses"][0]
        original = first()
        url = "/api/poses/" + original["id"]
        def update(data):
            return self.client.put(url, json=data, headers=HEADERS).status_code
        role = dict(name="姿勢專用", settings=dict(app.character_defaults(), hair="bob"), scope="look")
        preset_list = self.client.get("/api/characters").json["characters"]
        try:
            for invalid in ("bad", {}, dict(role, scope="bad"), dict(role, name=" "),
                            dict(role, settings={"hair":"invalid"})):
                self.assertEqual(update(dict(original, character=invalid)), 400)
            self.assertEqual(first(), original)
            self.assertEqual(update(dict(original, character=role)), 200)
            self.assertEqual(first()["character"], role)
            with self.client.get("/api/backup") as response:
                archive = io.BytesIO(response.data)
            self.assertEqual(update(dict(first(), character=None)), 200)
            self.assertEqual(first(), original)
            self.assertEqual(self.client.get("/api/characters").json["characters"], preset_list)
            result = self.client.post("/api/restore", headers=HEADERS,
                                      data={"backup":(archive, "b.zip"), "overwrite":"1"})
            self.assertEqual(result.status_code, 200)
            self.assertEqual(first()["character"], role)
            # Restoring presets changes their update timestamps, not the saved settings.
            restored = self.client.get("/api/characters").json["characters"]
            self.assertEqual([dict(c, updated=None) for c in restored],
                             [dict(c, updated=None) for c in preset_list])
        finally:
            self.assertEqual(update(original), 200)

    def test_character_defaults_and_validation(self):
        data = self.client.get("/api/characters").json
        self.assertEqual(data["characters"][0]["id"], app.PRESET_ID)
        self.assertTrue(data["characters"][0]["builtin"])
        self.assertEqual(data["defaults"]["hair"], "highPonytail")
        self.assertEqual(data["defaults"]["age"], "22-26")
        self.assertEqual(data["defaults"]["nipple"], "pinkSmall")
        self.assertEqual(data["defaults"]["genital"], "none")
        self.assertEqual([g["key"] for g in data["options"]["groups"]], ["ethnicity", "age", "hair", "hairColor", "makeup", "expression"])
        for bad in ({"hair": "nope"}, {"age": "custom:30"}, {"bust": 3}, {"nipple": "custom:"}, "text"):
            r = self.client.post("/api/characters", headers=HEADERS, json={"name": "壞", "settings": bad})
            self.assertEqual(r.status_code, 400, bad)
        r = self.client.post("/api/characters", headers=HEADERS, json={"name": " ", "settings": {}})
        self.assertEqual(r.status_code, 400)
        settings = dict(data["defaults"], nipple="custom:淡粉帶玫瑰色", makeup="custom:亮片眼妝")
        self.assertEqual(app.clean_character(settings)["nipple"], "custom:淡粉帶玫瑰色")

    def test_character_catalog_has_prompt_tags(self):
        # static/heroine.js reads these fields to build image prompts; every
        # option must carry them so a new choice never silently drops out.
        options = self.client.get("/api/characters").json["options"]
        required = {"ethnicity": {"adj"}, "age": {"age", "tag"}, "hair": {"style", "tag"},
                    "hairColor": {"adj"}, "height": {"figure"}, "skin": {"figure"}}
        for group in options["groups"] + options["body"]:
            for option in group["options"]:
                # Ethnicity and hair colour are used as adjectives; the rest need a phrase.
                field = "adj" if group["key"] in ("ethnicity", "hairColor") else "tag"
                self.assertIn(field, option, (group["key"], option["id"]))
                self.assertIsInstance(option[field], str)
                for field in required.get(group["key"], set()):
                    self.assertIn(field, option, (group["key"], option["id"]))
        smile = next(o for o in options["groups"][5]["options"] if o["id"] == "smile")
        self.assertEqual(smile["tag"], "gentle smile, looking at the camera")

    def test_character_save_update_delete(self):
        defaults = self.client.get("/api/characters").json["defaults"]
        r = self.client.post("/api/characters", headers=HEADERS, json={"name": "都會OL", "settings": dict(defaults, hair="bob")}).json
        self.assertFalse(r["exists"])
        same = self.client.post("/api/characters", headers=HEADERS, json={"name": "都會OL", "settings": defaults}).json
        self.assertTrue(same["exists"])
        self.assertNotIn("overwrote", same)
        kept = [c for c in self.client.get("/api/characters").json["characters"] if c["name"] == "都會OL"][0]
        self.assertEqual(kept["settings"]["hair"], "bob")
        over = self.client.post("/api/characters", headers=HEADERS, json={"name": "都會OL", "settings": defaults, "overwrite": True}).json
        self.assertTrue(over["overwrote"])
        self.assertEqual(over["id"], r["id"])
        self.assertEqual(self.client.put("/api/characters/" + r["id"], headers=HEADERS,
                                         json={"name": "都會OL2", "settings": dict(defaults, bust="e")}).json["ok"], True)
        listed = {c["name"]: c for c in self.client.get("/api/characters").json["characters"]}
        self.assertEqual(listed["都會OL2"]["settings"]["bust"], "e")
        # The built-in preset can be updated but never renamed or deleted.
        self.client.put("/api/characters/" + app.PRESET_ID, headers=HEADERS, json={"name": "改名", "settings": dict(defaults, hair="bun")})
        preset = self.client.get("/api/characters").json["characters"][0]
        self.assertEqual(preset["name"], "預設：日系清新")
        self.assertEqual(preset["settings"]["hair"], "bun")
        self.client.put("/api/characters/" + app.PRESET_ID, headers=HEADERS, json={"name": "預設：日系清新", "settings": defaults})
        self.assertEqual(self.client.delete("/api/characters/" + app.PRESET_ID, headers=HEADERS).status_code, 400)
        self.assertEqual(self.client.delete("/api/characters/" + r["id"], headers=HEADERS).json["ok"], True)
        self.assertNotIn("都會OL2", [c["name"] for c in self.client.get("/api/characters").json["characters"]])
        self.assertEqual(self.client.delete("/api/characters/missing", headers=HEADERS).status_code, 404)

    def test_character_json_export_import(self):
        defaults = self.client.get("/api/characters").json["defaults"]
        self.client.post("/api/characters", headers=HEADERS, json={"name": "交換用", "settings": dict(defaults, hairColor="silver")})
        data = json.loads(self.client.get("/api/characters/export").data)
        self.assertEqual((data["type"], data["version"]), ("characters", 1))
        item = next(c for c in data["characters"] if c["name"] == "交換用")
        cid = next(c["id"] for c in self.client.get("/api/characters").json["characters"] if c["name"] == "交換用")
        self.client.delete("/api/characters/" + cid, headers=HEADERS)
        raw = json.dumps(dict(data, characters=[item])).encode()
        r = self.client.post("/api/characters/import", headers=HEADERS, data={"file": (io.BytesIO(raw), "c.json"), "overwrite": "0"}).json
        self.assertEqual((r["added"], r["changed"], r["skipped"]), (1, 0, 0))
        r = self.client.post("/api/characters/import", headers=HEADERS, data={"file": (io.BytesIO(raw), "c.json"), "overwrite": "0"}).json
        self.assertEqual((r["added"], r["changed"], r["skipped"]), (0, 0, 1))
        r = self.client.post("/api/characters/import", headers=HEADERS, data={"file": (io.BytesIO(raw), "c.json"), "overwrite": "1"}).json
        self.assertEqual(r["changed"], 1)
        restored = [c for c in self.client.get("/api/characters").json["characters"] if c["name"] == "交換用"][0]
        self.assertEqual(restored["settings"]["hairColor"], "silver")
        for bad in (b"{}", json.dumps(dict(data, version=2)).encode(),
                    json.dumps(dict(data, characters=[{"name": "x", "settings": {"hair": "nope"}}])).encode()):
            r = self.client.post("/api/characters/import", headers=HEADERS, data={"file": (io.BytesIO(bad), "c.json")})
            self.assertEqual(r.status_code, 400, bad[:40])
        self.client.delete("/api/characters/" + restored["id"], headers=HEADERS)

    def test_backup_includes_characters(self):
        defaults = self.client.get("/api/characters").json["defaults"]
        self.client.post("/api/characters", headers=HEADERS, json={"name": "備份用", "settings": dict(defaults, hips="curvy")})
        with self.client.get("/api/backup") as response:
            raw = response.data
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            self.assertIn("characters.json", z.namelist())
            legacy = io.BytesIO()
            with zipfile.ZipFile(legacy, "w") as old:
                for name in z.namelist():
                    if name != "characters.json":
                        old.writestr(name, z.read(name))
        cid = next(c["id"] for c in self.client.get("/api/characters").json["characters"] if c["name"] == "備份用")
        self.client.delete("/api/characters/" + cid, headers=HEADERS)
        # Older backups without characters.json still restore.
        legacy.seek(0)
        r = self.client.post("/api/restore", headers=HEADERS, data={"backup": (legacy, "old.zip")})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json["characters"], {"added": 0, "changed": 0, "skipped": 0})
        r = self.client.post("/api/restore", headers=HEADERS, data={"backup": (io.BytesIO(raw), "b.zip"), "overwrite": "1"})
        self.assertEqual(r.json["characters"]["added"], 1)
        back = [c for c in self.client.get("/api/characters").json["characters"] if c["name"] == "備份用"][0]
        self.assertEqual(back["settings"]["hips"], "curvy")
        self.client.delete("/api/characters/" + back["id"], headers=HEADERS)

    def test_local_kit_and_consent(self):
        data = {"photo": self.upload(), "outfit": self.upload("7.jpg"), "prompt": "test"}
        r = self.client.post("/api/bundle", data=data, headers=HEADERS)
        with zipfile.ZipFile(io.BytesIO(r.data)) as kit:
            self.assertEqual(kit.namelist(), ["1-person.jpg", "2-outfit.jpg", "prompt.txt"])
            self.assertEqual(kit.read("prompt.txt"), b"test")
        with patch("krea.start") as start:
            r = self.client.post("/api/generate", headers=HEADERS, data={"photo": self.upload(), "prompt": "test"})
            self.assertEqual(r.status_code, 400)
            start.assert_not_called()

    def test_remote_protocol(self):
        def response(data):
            m = MagicMock(status_code=200)
            m.json.return_value = data
            return m

        with patch("krea.requests.post", side_effect=[response({"uri": "file://first"}),
                   response({"uri": "file://second"}), response({"job_id": JOB})]) as send:
            self.assertEqual(krea.start("test", [b"x", b"y"], "abc"), JOB)
            self.assertEqual(send.call_args.kwargs["json"]["image_urls"], ["file://first", "file://second"])
        completed = response({"status": "completed", "result": {"urls": ["https://example.com/test.jpg"]}})
        pic = response({})
        pic.__enter__.return_value = pic
        pic.iter_content.return_value = [b"pic"]
        with patch("krea.requests.get", side_effect=[response({"status": "queued"}), completed, pic]) as get:
            self.assertIsNone(krea.poll("test", JOB))
            self.assertEqual(krea.poll("test", JOB), b"pic")
            self.assertEqual(get.call_args.kwargs["headers"], {})
        with patch("krea.requests.get", return_value=response({"status": "failed"})):
            with self.assertRaises(krea.KreaError):
                krea.poll("test", JOB)


if __name__ == "__main__":
    unittest.main()
