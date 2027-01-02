"""Posefolio runs on loopback. The library lives in one local SQLite file."""
import argparse
import hashlib
import io
import json
import logging
import os
import re
import sqlite3
import tempfile
import threading
import time
import uuid
import webbrowser
import zipfile
from contextlib import closing
from pathlib import Path

import requests
from flask import Flask, abort, g, jsonify, request, send_file
from PIL import Image, ImageOps, UnidentifiedImageError
from werkzeug.exceptions import HTTPException

import krea
import local_vlm
from fusion import combine, visual_choices
from recognize import CATEGORIES, ROOT, describe, detailed, detect

app = Flask(__name__)
MB = 1024**2
app.config.update(DATABASE=ROOT / "data/library.sqlite3", MAX_CONTENT_LENGTH=512 * MB,
                  TRUSTED_HOSTS=["127.0.0.1", "localhost"])
app.json.ensure_ascii = False
Image.MAX_IMAGE_PIXELS = 45_000_000


def picture(raw, limit=2048):
    if not raw or len(raw) > 25 * MB:
        raise ValueError("單張圖片不可為空或超過 25 MB。")
    try:
        with Image.open(io.BytesIO(raw), formats=("JPEG", "PNG", "WEBP")) as im:
            if im.width * im.height > 45_000_000 or min(im.size) < 32:
                raise ValueError("請使用短邊至少 32 像素、總像素不超過 4500 萬的照片。")
            im = ImageOps.exif_transpose(im)
            im.thumbnail((limit, limit), Image.Resampling.LANCZOS)
            if im.mode in ("RGBA", "LA") or "transparency" in im.info:
                rgba = im.convert("RGBA")
                im = Image.new("RGB", rgba.size, "white")
                im.paste(rgba, mask=rgba.getchannel("A"))
            return im.convert("RGB")
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, SyntaxError) as e:
        raise ValueError("無法讀取圖片，請使用有效的 JPG、PNG 或 WebP。") from e


def jpeg(im, limit=2048):
    buf = io.BytesIO()
    im = im.copy()
    im.thumbnail((limit, limit), Image.Resampling.LANCZOS)
    im.save(buf, "JPEG", quality=93 if limit > 500 else 87, optimize=True)
    return buf.getvalue()


def uploaded(key="photo"):
    f = request.files.get(key)
    if not f:
        raise ValueError("請先選擇照片。")
    return picture(f.read(25 * MB + 1))


def clean(obj, stored=False):
    """stored=True reads rows already in the database or a backup: hand and leg
    options that no longer exist are dropped instead of failing the page."""
    if not isinstance(obj, dict):
        raise ValueError("姿勢資料格式有誤。")
    row = {}
    for key, n in (("name", 80), ("category", 12), ("description", 1600), ("prompt", 3000)):
        s = obj.get(key)
        if not isinstance(s, str) or not s.strip() or len(s) > n:
            raise ValueError("請填妥名稱、分類、中文描述及動作提示詞，並確認長度。")
        row[key] = s.strip()
    if row["category"] == "臥姿":  # earlier databases and ZIP exports
        row["category"] = "躺姿"
    if row["category"] == "全部" or not row["category"].isprintable():
        raise ValueError("請輸入有效的分類名稱。「全部」保留給圖庫篩選使用。")
    tags = obj.get("tags", [])
    if not isinstance(tags, list) or len(tags) > 16 or any(not isinstance(t, str) or len(t) > 32 for t in tags):
        raise ValueError("標籤限 16 組，每組最多 32 字。")
    row["tags"] = list(dict.fromkeys(t.strip() for t in tags if t.strip()))
    # Optional photo attributes (appearance, outfit, scene). Older records simply lack them.
    for key, n in (("subject", 300), ("subjectPrompt", 600), ("outfit", 300),
                   ("outfitPrompt", 600), ("sceneNote", 300), ("scenePrompt", 600)):
        s = obj.get(key, "")
        if s is None:
            s = ""
        if not isinstance(s, str) or len(s.strip()) > n:
            raise ValueError("外貌、服裝或場景欄位格式或長度有誤。")
        if s.strip():
            row[key] = s.strip()
    limbs = safe_limbs(obj.get("limbs")) if stored else clean_limbs(obj.get("limbs"), row["category"])
    if limbs:
        row["limbs"] = limbs
    row["favorite"] = obj.get("favorite") is True
    # Store a copy, so a pose also works after its source preset is edited or deleted.
    character = obj.get("character")
    if character is not None:
        if not isinstance(character, dict) or character.get("scope", "all") not in ("all", "look"):
            raise ValueError("姿勢的女主角設定格式有誤。")
        row["character"] = dict(name=clean_name(character.get("name")),
                                settings=clean_character(character.get("settings")),
                                scope=character.get("scope", "all"))
    return row


# Heroine presets share the library database with poses but live in their own table.
# assets/characters.json is the single source of options for the server and the page.
CHARACTER_FILE = "characters.json"
CUSTOM_PREFIX = "custom:"
PRESET_ID = "preset_default"
_catalog = None


def catalog():
    global _catalog
    if _catalog is None:
        data = json.loads((ROOT / "assets" / CHARACTER_FILE).read_text("utf-8"))
        if data.get("version") != 1:
            raise RuntimeError("女主角選項版本不支援。")
        groups = [*data["groups"], *data["body"]]
        keys = [g["key"] for g in groups]
        if len(set(keys)) != len(keys):
            raise RuntimeError("女主角選項有重複的欄位。")
        for g in groups:
            ids = [o["id"] for o in g["options"]]
            if len(set(ids)) != len(ids) or g["default"] not in ids:
                raise RuntimeError("女主角選項「" + g["name"] + "」格式有誤。")
        _catalog = (data, groups)
    return _catalog


def character_defaults():
    return {g["key"]: g["default"] for g in catalog()[1]}


def character_option(key, value):
    for g in catalog()[1]:
        if g["key"] == key:
            return g, next((o for o in g["options"] if o["id"] == value), None)
    return None, None


def clean_character(obj):
    if not isinstance(obj, dict):
        raise ValueError("女主角設定格式有誤。")
    row = {}
    for g in catalog()[1]:
        value = obj.get(g["key"], g["default"])
        if not isinstance(value, str) or len(value) > 200:
            raise ValueError("女主角設定格式有誤。")
        if value.startswith(CUSTOM_PREFIX):
            text = value[len(CUSTOM_PREFIX):].strip()
            if not g.get("custom") or not 0 < len(text) <= 80 or any(not c.isprintable() for c in text):
                raise ValueError("「" + g["name"] + "」的自訂描述需為 1 到 80 字。")
            value = CUSTOM_PREFIX + text
        elif not any(o["id"] == value for o in g["options"]):
            raise ValueError("「" + g["name"] + "」不是有效的選項。")
        row[g["key"]] = value
    return row


def clean_name(name):
    if not isinstance(name, str) or not name.strip() or len(name.strip()) > 80 or not name.strip().isprintable():
        raise ValueError("請輸入 1 到 80 字的女主角名稱。")
    return name.strip()


def safe_character(obj):
    """Stored settings may predate an option rename; fall back to defaults instead of failing the page."""
    try:
        return clean_character(obj)
    except ValueError:
        obj = obj if isinstance(obj, dict) else {}
        row = character_defaults()
        for key in row:
            try:
                row[key] = clean_character({key: obj.get(key)})[key]
            except ValueError:
                pass
        return row


# assets/limbs.json lists the hand and leg options shared with the pose editor.
LIMB_FILE = "limbs.json"
LIMB_SIDES = ("left", "right")
_limbs = None


def limb_catalog():
    global _limbs
    if _limbs is None:
        data = json.loads((ROOT / "assets" / LIMB_FILE).read_text("utf-8"))
        if data.get("version") != 1 or [g.get("key") for g in data.get("groups", [])] != ["hands", "legs"]:
            raise RuntimeError("手部與腿部動作選項版本不支援。")
        for g in data["groups"]:
            ids = [o.get("id") for o in g["options"]]
            if len(set(ids)) != len(ids) or not all(isinstance(i, str) and i for i in ids):
                raise RuntimeError("手部與腿部動作選項「" + g["name"] + "」格式有誤。")
            for o in g["options"]:
                if not o.get("sides") or not set(o["sides"]) <= {"left", "right", "both"}:
                    raise RuntimeError("手部與腿部動作選項「" + o.get("name", "") + "」格式有誤。")
                if "both" in o["sides"] and not (o.get("zh2") and o.get("en2")):
                    raise RuntimeError("手部與腿部動作選項「" + o.get("name", "") + "」缺少雙側描述。")
        _limbs = {g["key"]: g for g in data["groups"]}
    return _limbs


def clean_limbs(obj, category=""):
    """Optional structured hand/leg overrides. Missing or empty means the original pose."""
    if obj in (None, {}):
        return None
    if not isinstance(obj, dict):
        raise ValueError("手部與腿部動作格式有誤。")
    catalog = limb_catalog()
    row = {}
    for key, g in catalog.items():
        sides = obj.get(key) or {}
        if not isinstance(sides, dict):
            raise ValueError("手部與腿部動作格式有誤。")
        row[key] = {"left": None, "right": None}
        if category in g.get("hideCats", []):
            if any(sides.get(side) for side in LIMB_SIDES):
                raise ValueError("「" + category + "」拍不到腿部，請勿設定腿部動作。")
            continue
        raw = {side: sides.get(side) or None for side in LIMB_SIDES}
        pair = raw["left"] if raw["left"] and raw["left"] == raw["right"] else None
        for side in LIMB_SIDES:
            value = raw[side]
            if value is None:
                row[key][side] = None
                continue
            if not isinstance(value, str) or len(value) > 64:
                raise ValueError("「" + g["name"] + "」的動作選項格式有誤。")
            opt = next((o for o in g["options"] if o["id"] == value), None)
            # A "both" option is stored on both sides at once.
            if not opt or (side not in opt["sides"] and not (value == pair and "both" in opt["sides"])):
                raise ValueError("「" + g["name"] + "」的「" + side + "」不是有效的動作選項。")
            row[key][side] = value
        left, right = row[key]["left"], row[key]["right"]
        if left and left == right:
            opt = next(o for o in g["options"] if o["id"] == left)
            # Order-specific actions such as crossed ankles keep one side only.
            if "both" not in opt["sides"] and opt.get("pair") == "one":
                row[key]["right"] = None
    if not any(row[k][s] for k in row for s in LIMB_SIDES):
        return None
    original = obj.get("original")
    if not isinstance(original, dict):
        raise ValueError("手部與腿部動作缺少原圖描述。")
    text = {}
    for key, limit in (("description", 1600), ("prompt", 3000)):
        value = original.get(key)
        if not isinstance(value, str) or len(value.strip()) > limit or (key == "prompt" and not value.strip()):
            raise ValueError("手部與腿部動作的原圖描述格式或長度有誤。")
        text[key] = value.strip()
    row["original"] = text
    return row


def safe_limbs(obj):
    """Stored overrides may name an option that was later renamed; drop just those sides."""
    if not isinstance(obj, dict):
        return None
    catalog = limb_catalog()
    row = {key: {} for key in catalog}
    for key, g in catalog.items():
        raw = obj.get(key) if isinstance(obj.get(key), dict) else {}
        pair = raw.get("left") if raw.get("left") and raw.get("left") == raw.get("right") else None
        for side in LIMB_SIDES:
            value = raw.get(side) or None
            opt = next((o for o in g["options"] if o["id"] == value), None)
            ok = opt and (side in opt["sides"] or (value == pair and "both" in opt["sides"]))
            row[key][side] = value if ok else None
    if not any(row[k][s] for k in row for s in LIMB_SIDES):
        return None
    original = obj.get("original")
    if not isinstance(original, dict) or not all(isinstance(original.get(k), str) for k in ("description", "prompt")):
        return None
    try:
        return clean_limbs({**row, "original": original})
    except ValueError:
        return None


def character_rows(con):
    return [dict(id=r["id"], name=r["name"], builtin=bool(r["builtin"]), created=r["created"],
                 updated=r["updated"], settings=safe_character(json.loads(r["settings"])))
            for r in con.execute("SELECT id,name,settings,builtin,created,updated FROM characters"
                                 " ORDER BY builtin DESC, seq")]


def character_items(con):
    return dict(type="characters", version=1,
                characters=[dict(name=r["name"], builtin=r["builtin"], settings=json.loads(r["settings"]))
                            for r in con.execute("SELECT name,builtin,settings FROM characters ORDER BY seq")])


def character_export(data):
    if not isinstance(data, dict) or data.get("type") != "characters" or data.get("version") != 1 \
            or not isinstance(data.get("characters"), list) or len(data["characters"]) > 500:
        raise ValueError("不支援的女主角庫檔案。")
    items = []
    for item in data["characters"]:
        if not isinstance(item, dict):
            raise ValueError("女主角庫內容有誤。")
        items.append((clean_name(item.get("name")), clean_character(item.get("settings"))))
    return items


def upsert_characters(con, items, overwrite):
    added = changed = skipped = 0
    now = time.strftime("%Y-%m-%d %H:%M:%S")
    for name, settings in items:
        row = con.execute("SELECT id FROM characters WHERE name=?", (name,)).fetchone()
        if row:
            if overwrite:
                con.execute("UPDATE characters SET settings=?,updated=? WHERE id=?", (pack(settings), now, row["id"]))
                changed += 1
            else:
                skipped += 1
            continue
        con.execute("INSERT INTO characters(id,name,settings,builtin,created,updated) VALUES(?,?,?,0,?,?)",
                    (uuid.uuid4().hex, name, pack(settings), now, now))
        added += 1
    return dict(added=added, changed=changed, skipped=skipped)


def db():
    if "db" not in g:
        g.db = sqlite3.connect(app.config["DATABASE"], timeout=30)
        g.db.row_factory = sqlite3.Row
    return g.db


@app.teardown_appcontext
def close_db(_):
    if con := g.pop("db", None):
        con.close()


def pack(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


def add_record(con, raw, im, fields, source, points=None):
    ident = hashlib.sha256(raw).hexdigest()
    points = points if points is not None else detect(im)
    cursor = con.execute(
        "INSERT OR IGNORE INTO poses(id,fields,source,points,photo,thumb) VALUES(?,?,?,?,?,?)",
        (ident, pack(clean(fields)), source, pack(points), raw, jpeg(im, 470)))
    return ident, cursor.rowcount


def setup():
    path = Path(app.config["DATABASE"])
    path.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(path, timeout=30)) as con, con:
        con.execute("CREATE TABLE IF NOT EXISTS poses(seq INTEGER PRIMARY KEY AUTOINCREMENT,"
                    "id TEXT UNIQUE NOT NULL, fields TEXT, source TEXT, points TEXT, photo BLOB, thumb BLOB)")
        con.execute("CREATE TABLE IF NOT EXISTS info(k TEXT PRIMARY KEY)")
        con.execute("CREATE TABLE IF NOT EXISTS characters(seq INTEGER PRIMARY KEY AUTOINCREMENT,"
                    "id TEXT UNIQUE NOT NULL, name TEXT UNIQUE NOT NULL, settings TEXT NOT NULL,"
                    "builtin INTEGER NOT NULL DEFAULT 0, created TEXT, updated TEXT)")
        if not con.execute("SELECT 1 FROM info WHERE k='characters_seeded'").fetchone():
            now = time.strftime("%Y-%m-%d %H:%M:%S")
            con.execute("INSERT OR IGNORE INTO characters(id,name,settings,builtin,created,updated)"
                        " VALUES(?,?,?,1,?,?)",
                        (PRESET_ID, "預設：日系清新", pack(character_defaults()), now, now))
            con.execute("INSERT OR REPLACE INTO info(k) VALUES('characters_seeded')")
        if con.execute("SELECT 1 FROM info WHERE k='seeded'").fetchone():
            return
        rows = json.loads((ROOT / "assets/poses.json").read_text("utf-8"))
        for i, row in reversed(list(enumerate(rows, 1))):
            im = picture((ROOT / f"assets/{i}.jpg").read_bytes())
            add_record(con, jpeg(im), im, dict(zip(("name", "category", "tags", "description", "prompt"), row)), "示意")
        con.execute("INSERT INTO info VALUES('seeded')")


@app.before_request
def local_only():
    if request.headers.get("Sec-Fetch-Site") == "cross-site":
        abort(403)
    if request.method not in ("GET", "HEAD"):
        if request.headers.get("X-Posefolio") != "1" or request.headers.get("Origin", request.host_url[:-1]) != request.host_url[:-1]:
            abort(403)
        if request.path != "/api/restore" and (request.content_length or 0) > 55 * MB:
            abort(413)


@app.after_request
def protect(r):
    r.headers["Cache-Control"] = "no-store" if request.path.startswith("/api") or request.path == "/report" else "no-cache"
    r.headers["X-Content-Type-Options"] = "nosniff"
    r.headers["Content-Security-Policy"] = ("default-src 'self'; img-src 'self' blob: data:; "
                                            "style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; "
                                            "object-src 'none'; base-uri 'none'; form-action 'self'")
    r.headers["Referrer-Policy"] = "no-referrer"
    return r


@app.errorhandler(Exception)
def fail(e):
    if isinstance(e, HTTPException):
        return jsonify(error={404: "找不到這筆資料，請重新整理。", 413: "檔案過大。", 403: "請從本機程式操作。"}.get(e.code, "請檢查請求格式。")), e.code
    if isinstance(e, requests.RequestException):
        return jsonify(error="無法連線至 Krea。若已送出，請先檢查任務，避免重複計費。"), 502
    if isinstance(e, (json.JSONDecodeError, zipfile.BadZipFile, UnicodeError)):
        return jsonify(error="檔案格式有誤或已損毀。"), 400
    if isinstance(e, (ValueError, krea.KreaError)):
        return jsonify(error=str(e)), 400
    app.logger.error("Unexpected error: %s", type(e).__name__)
    return jsonify(error="處理失敗，請檢查本機檔案、模型與可用空間。"), 500


@app.get("/")
def home():
    return app.send_static_file("index.html")


def report_path():
    return Path(app.config["DATABASE"]).parent / "reports" / "Posefolio-v0.2.0.html"


@app.get("/report")
def report():
    path = report_path()
    if not path.is_file():
        abort(404)
    # The offline report contains no image data. Show current thumbnails only on loopback.
    ids = {row[0] for row in db().execute("SELECT id FROM poses")}
    def thumbnail(match):
        ident = match[1]
        if ident not in ids:
            return ""
        return (f'<a href="/api/poses/{ident}/photo" target="_blank" rel="noopener">'
                f'<img src="/api/poses/{ident}/thumb" loading="lazy" alt="查看圖庫照片"></a>')
    return re.sub(r"<!--photo:([a-f0-9]{64})-->", thumbnail, path.read_text("utf-8"))


@app.get("/api/library")
def library():
    rows = [dict(clean(json.loads(row["fields"]), stored=True), id=row["id"], source=row["source"])
            for row in db().execute("SELECT id,fields,source FROM poses ORDER BY seq DESC")]
    # Discover saved custom categories from the records, including restored ZIP backups.
    categories = list(dict.fromkeys([*CATEGORIES, *(row["category"] for row in rows)]))
    return jsonify(poses=rows, categories=categories, hasKey=bool(os.getenv("KREA_API_KEY")),
                   version="0.2.0", dualReady=local_vlm.installed(), hasReport=report_path().is_file(),
                   limbs=[limb_catalog()[key] for key in ("hands", "legs")])


def lookup(ident, cols):
    row = db().execute("SELECT " + cols + " FROM poses WHERE id=?", (ident,)).fetchone()
    if not row:
        abort(404)
    return row


@app.get("/api/poses/<ident>/<kind>")
def media(ident, kind):
    if kind == "points":
        return jsonify(json.loads(lookup(ident, "points")[0]))
    if kind not in ("photo", "thumb"):
        abort(404)
    return send_file(io.BytesIO(lookup(ident, kind)[0]), mimetype="image/jpeg", download_name="pose.jpg")


@app.post("/api/translate")
def translate():
    if (request.content_length or 0) > 24 * 1024:
        abort(413)
    body = request.get_json()
    if not isinstance(body, dict):
        raise ValueError("請提供要翻譯的欄位與文字。")
    try:
        return jsonify(english=local_vlm.translate(body.get("field"), body.get("text")))
    except local_vlm.VisionError as exc:
        return jsonify(error=str(exc)), 503


@app.post("/api/analyze")
@app.post("/api/poses/<ident>/analyze")
def analyze(ident=None):
    if ident is None:
        im = uploaded()
        ident = hashlib.sha256(jpeg(im)).hexdigest()
    else:
        im = picture(lookup(ident, "photo")[0])
    start = time.monotonic()
    points = detect(im)
    draft = describe(points, im.size, image=im)
    model = request.form.get("model", "").strip()
    evidence = None
    if model == "@dual":
        evidence = dict(jointName=draft["name"], jointCategory=draft["category"],
                        model=local_vlm.MODEL, conflict=True, fallback=True)
        try:
            visual, device = local_vlm.analyze_visual(im)
            result, trace = combine(draft, visual)
            if result["name"]:
                result = dict(clean(result), note="請對照原圖核對道具、表情與遮擋部位。")
            draft = result
            evidence.update(trace, visual=visual, choices=visual_choices(visual), device=device, fallback=False)
        except local_vlm.VisionError as exc:
            evidence.update(reason=str(exc))
            draft["note"] = "本次只採用 RTMPose，未使用視覺模型的推估。"
        evidence["seconds"] = round(time.monotonic()-start, 1)
    elif model:
        try:
            draft = dict(clean(detailed(im, model)), note="已透過 Ollama 描述，請核對手腳與道具。")
        except (requests.RequestException, KeyError, ValueError, TypeError):
            draft["note"] = "Ollama 未回傳有效結果，已改用關節推估。請核對後再儲存。"
    exists = bool(db().execute("SELECT 1 FROM poses WHERE id=?", (ident,)).fetchone())
    return jsonify(draft=draft, points=points, exists=exists, id=ident, evidence=evidence)


@app.post("/api/poses")
def create():
    im = uploaded()
    fields = clean(json.loads(request.form.get("fields", "")))
    with db() as con:
        ident, count = add_record(con, jpeg(im), im, fields, "匯入")
    return jsonify(id=ident, added=bool(count))


@app.put("/api/poses/<ident>")
def update(ident):
    data = request.get_json()
    # An editor opened before the fix may have stripped the whole caption
    # from its undo snapshot. Recover only the missing text from this pose.
    limbs = data.get("limbs") if isinstance(data, dict) else None
    original = limbs.get("original") if isinstance(limbs, dict) else None
    if isinstance(original, dict) and original.get("prompt") == "":
        saved = json.loads(lookup(ident, "fields")[0])
        prior = safe_limbs(saved.get("limbs"))
        source = prior["original"] if prior else saved
        for key in ("description", "prompt"):
            if original.get(key) == "":
                original[key] = source[key]
    fields = clean(data)
    points = None
    if data.get("refreshPoints") is True:
        points = pack(detect(picture(lookup(ident, "photo")[0])))
    with db() as con:
        if not con.execute("UPDATE poses SET fields=?,points=COALESCE(?,points) WHERE id=?",
                           (pack(fields), points, ident)).rowcount:
            abort(404)
    return jsonify(ok=True)


@app.delete("/api/poses/<ident>")
def delete(ident):
    with db() as con:
        if not con.execute("DELETE FROM poses WHERE id=?", (ident,)).rowcount:
            abort(404)
    return jsonify(ok=True)


@app.get("/api/characters")
def characters():
    return jsonify(characters=character_rows(db()), options=catalog()[0], defaults=character_defaults())


@app.post("/api/characters")
def save_character():
    body = request.get_json()
    if not isinstance(body, dict):
        raise ValueError("女主角資料格式有誤。")
    name, settings = clean_name(body.get("name")), clean_character(body.get("settings"))
    with db() as con:
        row = con.execute("SELECT id,builtin FROM characters WHERE name=?", (name,)).fetchone()
        if row and body.get("overwrite") is not True:
            return jsonify(exists=True, id=row["id"])
        now = time.strftime("%Y-%m-%d %H:%M:%S")
        if row:
            con.execute("UPDATE characters SET settings=?,updated=? WHERE id=?", (pack(settings), now, row["id"]))
            return jsonify(exists=True, overwrote=True, id=row["id"])
        ident = uuid.uuid4().hex
        con.execute("INSERT INTO characters(id,name,settings,builtin,created,updated) VALUES(?,?,?,0,?,?)",
                    (ident, name, pack(settings), now, now))
    return jsonify(exists=False, overwrote=False, id=ident)


@app.put("/api/characters/<ident>")
def update_character(ident):
    body = request.get_json()
    if not isinstance(body, dict):
        raise ValueError("女主角資料格式有誤。")
    settings = clean_character(body.get("settings"))
    with db() as con:
        row = con.execute("SELECT builtin FROM characters WHERE id=?", (ident,)).fetchone()
        if not row:
            abort(404)
        name = con.execute("SELECT name FROM characters WHERE id=?", (ident,)).fetchone()["name"]
        if not row["builtin"]:
            name = clean_name(body.get("name"))
            if con.execute("SELECT 1 FROM characters WHERE name=? AND id<>?", (name, ident)).fetchone():
                raise ValueError("已有同名女主角，請換一個名稱。")
        con.execute("UPDATE characters SET name=?,settings=?,updated=? WHERE id=?",
                    (name, pack(settings), time.strftime("%Y-%m-%d %H:%M:%S"), ident))
    return jsonify(ok=True, id=ident)


@app.delete("/api/characters/<ident>")
def delete_character(ident):
    with db() as con:
        row = con.execute("SELECT builtin FROM characters WHERE id=?", (ident,)).fetchone()
        if not row:
            abort(404)
        if row["builtin"]:
            raise ValueError("內建的預設女主角不可刪除，可修改後按「更新」儲存。")
        con.execute("DELETE FROM characters WHERE id=?", (ident,))
    return jsonify(ok=True)


@app.get("/api/characters/export")
def export_characters():
    text = json.dumps(character_items(db()), ensure_ascii=False, indent=2)
    return send_file(io.BytesIO(text.encode("utf-8")), mimetype="application/json", as_attachment=True,
                     download_name="Posefolio-characters.json")


@app.post("/api/characters/import")
def import_characters():
    f = request.files.get("file")
    if not f:
        raise ValueError("請選擇女主角庫 JSON 檔。")
    raw = f.read(4 * MB + 1)
    if len(raw) > 4 * MB:
        raise ValueError("女主角庫檔案請小於 4 MB。")
    items = character_export(json.loads(raw.decode("utf-8-sig")))
    with db() as con:
        counts = upsert_characters(con, items, request.form.get("overwrite") == "1")
    return jsonify(counts)


@app.get("/api/backup")
def backup():
    buf = tempfile.SpooledTemporaryFile(max_size=20 * MB)
    items = []
    with zipfile.ZipFile(buf, "w") as z:
        for row in db().execute("SELECT id,fields,source,photo FROM poses ORDER BY seq"):
            z.writestr(row["id"] + ".jpg", row["photo"])
            items.append(dict(clean(json.loads(row["fields"]), stored=True), id=row["id"], source=row["source"]))
        z.writestr("library.json", pack(dict(version=1, poses=items)))
        z.writestr(CHARACTER_FILE, pack(character_items(db())))
    buf.seek(0)
    return send_file(buf, mimetype="application/zip", as_attachment=True, download_name="Posefolio.zip")


@app.post("/api/restore")
def restore():
    f = request.files.get("backup")
    if not f:
        raise ValueError("請選擇備份檔。")
    count = changed = 0
    # Python 3.10's SpooledTemporaryFile supports seek() but lacks seekable().
    if isinstance(f.stream, tempfile.SpooledTemporaryFile) and not hasattr(f.stream, "seekable"):
        f.stream.seekable = lambda: True
    with zipfile.ZipFile(f.stream) as z, db() as con:
        names = set(z.namelist())
        if sum(o.file_size for o in z.infolist()) > 512 * MB or "library.json" not in names or z.getinfo("library.json").file_size > 24 * MB:
            raise ValueError("請選擇 512 MB 以內的 Posefolio 備份。")
        data = json.loads(z.read("library.json"))
        if not isinstance(data, dict) or data.get("version") != 1 or not isinstance(data.get("poses"), list):
            raise ValueError("不支援的資料庫版本。")
        heroes = None
        if CHARACTER_FILE in names:  # Older backups simply lack the heroine library.
            if z.getinfo(CHARACTER_FILE).file_size > 4 * MB:
                raise ValueError("備份內的女主角庫有誤。")
            heroes = character_export(json.loads(z.read(CHARACTER_FILE)))
        seen = set()
        for item in data["poses"]:
            fields = clean(item, stored=True)
            ident = item.get("id", "")
            if not isinstance(ident, str) or not re.fullmatch("[a-f0-9]{64}", ident) or ident in seen:
                raise ValueError("備份識別碼有誤。")
            seen.add(ident)
            fn = ident + ".jpg"
            if fn not in names or z.getinfo(fn).file_size > 25 * MB:
                raise ValueError("備份內的照片有誤。")
            raw = z.read(fn)
            if hashlib.sha256(raw).hexdigest() != ident or not raw.startswith(b"\xff\xd8"):
                raise ValueError("備份照片與識別碼不符。")
            if con.execute("SELECT 1 FROM poses WHERE id=?", (ident,)).fetchone():
                if request.form.get("overwrite") == "1":
                    con.execute("UPDATE poses SET fields=? WHERE id=?", (pack(fields), ident))
                    changed += 1
                continue
            im = picture(raw)
            _, added = add_record(con, raw, im, fields, "示意" if item.get("source") == "示意" else "匯入")
            count += added
        heroes = upsert_characters(con, heroes, True) if heroes else dict(added=0, changed=0, skipped=0)
    return jsonify(added=count, changed=changed, skipped=len(seen)-count-changed, characters=heroes)


def api_key():
    key = (request.headers.get("X-Krea-Key") or os.getenv("KREA_API_KEY", "")).strip()
    if not key or not re.fullmatch(r"[!-~]{1,1024}", key):
        raise ValueError("請先在設定填入有效的 Krea API 金鑰。")
    return key


@app.post("/api/<any(bundle,generate):action>")
def compose(action):
    prompt = request.form.get("prompt", "").strip()
    if not prompt or len(prompt) > 9000:
        raise ValueError("提示詞長度需在 1 到 9000 字之間。")
    imgs = [("person", jpeg(uploaded()))]
    if pose_id := request.form.get("reference"):
        imgs.append(("pose", lookup(pose_id, "photo")[0]))
    if "outfit" in request.files:
        imgs.append(("outfit", jpeg(uploaded("outfit"))))
    if action == "bundle":
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            for i, (name, img) in enumerate(imgs, 1):
                z.writestr(f"{i}-{name}.jpg", img)
            z.writestr("prompt.txt", prompt)
        buf.seek(0)
        return send_file(buf, mimetype="application/zip", as_attachment=True, download_name="pose-kit.zip")
    if request.form.get("consent") != "yes":
        raise ValueError("請先確認要送交 Krea 的照片。")
    return jsonify(job=krea.start(api_key(), [pic for _, pic in imgs], prompt))


@app.post("/api/jobs/<job>")
def check(job):
    data = krea.poll(api_key(), job)
    if data is None:
        return jsonify(pending=True)
    im = picture(data, limit=4096)
    buf = io.BytesIO()
    im.save(buf, "PNG")
    buf.seek(0)
    return send_file(buf, mimetype="image/png", download_name="result.png")


if __name__ == "__main__":
    from werkzeug.serving import make_server
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--open", action="store_true")
    args = parser.parse_args()
    url = f"http://127.0.0.1:{args.port}/"
    if args.open:
        try:
            categories = requests.get(url + "api/library", timeout=2).json().get("categories", [])
            if categories[:len(CATEGORIES)] == list(CATEGORIES):
                webbrowser.open(url)
                raise SystemExit
        except (requests.RequestException, AttributeError):
            pass
    setup()
    logging.getLogger("werkzeug").setLevel(logging.ERROR)
    server = make_server("127.0.0.1", args.port, app, threaded=True)
    print("Posefolio  " + url + "   (Ctrl+C to stop)", flush=True)
    if args.open:
        threading.Timer(.4, webbrowser.open, args=(url,)).start()
    server.serve_forever()
