"""Krea private uploads and multi-image editing. No key or user edit target is persisted here."""
import re
from urllib.parse import urlsplit

import requests


class KreaError(Exception):
    pass


BASE = "https://api.krea.ai"


def check(response):
    if response.status_code not in range(200, 300):
        hint = {401: "請確認 API 金鑰。", 402: "請確認 API 餘額。", 403: "請確認金鑰權限。",
                429: "請稍後再試。", 400: "請檢查輸入圖片、提示詞與模型權限。"}
        raise KreaError(f"Krea 回應 {response.status_code}。{hint.get(response.status_code, '請稍後到 Krea 檢查任務。')}")


def start(key, images, prompt):
    headers = {"Authorization": "Bearer " + key}
    refs = []
    for index, pic in enumerate(images, 1):
        r = requests.post(BASE + "/files", headers=headers,
                          files={"file": (f"input-{index}.jpg", pic, "image/jpeg")},
                          timeout=(10, 60), allow_redirects=False)
        check(r)
        info = r.json()
        ref = info.get("uri") or info.get("content_url")
        if not ref:
            raise KreaError("上傳後沒有收到檔案位置，請到 Krea 檢查。")
        refs.append(ref)
    r = requests.post(BASE + "/generate/image/bfl/flux-3.1-image", headers=headers,
                      json={"prompt": prompt, "image_urls": refs,
                            "aspect_ratio": "match_first_image", "resolution": "1MP"},
                      timeout=(10, 60), allow_redirects=False)
    check(r)
    job = r.json().get("job_id", "")
    if not re.fullmatch(r"[a-fA-F0-9-]{36}", job):
        raise KreaError("沒有收到有效的任務編號。請先到 Krea 確認，避免重複計費。")
    return job


def poll(key, job):
    if not re.fullmatch(r"[a-fA-F0-9-]{36}", job):
        raise KreaError("任務編號格式有誤。")
    headers = {"Authorization": "Bearer " + key}
    r = requests.get(BASE + "/jobs/" + job, headers=headers, timeout=(10, 30), allow_redirects=False)
    check(r)
    state = r.json()
    if state.get("status") in ("cancelled", "failed"):
        raise KreaError("任務已取消或生成失敗，請在 Krea 查看原因。")
    if state.get("status") != "completed":
        return None
    urls = (state.get("result") or {}).get("urls")
    if not urls:
        raise KreaError("Krea 未提供成品網址。")
    url = urls[0]
    origin = urlsplit(url)
    if origin.scheme != "https" or origin.username or not origin.hostname:
        raise KreaError("無法取得成品，請到 Krea 查看。")
    # Only the private Krea API host receives a credential. Public result URLs never do.
    auth = headers if origin.netloc == "api.krea.ai" else {}
    with requests.get(url, headers=auth, stream=True, timeout=(10, 60)) as r:
        check(r)
        data = bytearray()
        for chunk in r.iter_content(65536):
            data.extend(chunk)
            if len(data) > 32 * 1024**2:
                raise KreaError("成品過大，請直接到 Krea 下載。")
        return bytes(data)
