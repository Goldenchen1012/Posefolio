"""Install pinned public model files in this project's ignored data folder."""
from pathlib import Path
import hashlib
import time
import zipfile
import requests

ROOT = Path(__file__).resolve().parent
DEST = ROOT / "data" / "vision"
RELEASE = "b13759"
ENGINE = DEST / RELEASE
ARCHIVES = {
    f"llama-{RELEASE}-bin-win-vulkan-x64.zip": (31213082, "fd87831806e9cfb0287c46d0d923fd31fc040abbc57b0e3c72177a800963d8b8"),
}
# SHA-256 of the ordered file names and checksums extracted from the pinned release.
ENGINE_DIGEST = "c923a94c2d3abe2c354d730be7ff8f21d4d9ef6803d8034f70b269799eabc29c"
HF = ("https://huggingface.co/Qwen/Qwen3-VL-2B-Instruct-GGUF/resolve/"
      "52d6c8ffea26cc873ac5ad116f8631268d7eb503/")
FILES = {
    "Qwen3VL-2B-Instruct-Q4_K_M.gguf": (1107409952, "089d75c52f4b7ffc56ba998ffc50aae89fcafc755f9e7208aacca281dca6c2ae"),
    "mmproj-Qwen3VL-2B-Instruct-Q8_0.gguf": (445053216, "f9a68fabba69c3b81e153367b2c7521030b0fa8bb0de400c9599c8e6725f9c82"),
}


def digest(file):
    sha = hashlib.sha256()
    with file.open("rb") as f:
        for chunk in iter(lambda: f.read(1024**2), b""):
            sha.update(chunk)
    return sha.hexdigest()


def fetch(url, name, size, expected, folder=DEST):
    target = folder / name
    if target.exists():
        print("Checking", name, flush=True)
        if digest(target) == expected:
            print("Verified", name, flush=True)
            return target
        raise ValueError(f"Check existing file {name}: unexpected checksum")
    tmp = target.with_suffix(".part")
    for attempt in range(5):
        pos = tmp.stat().st_size if tmp.exists() else 0
        if pos >= size:
            if pos == size and digest(tmp) == expected:
                break
            # Only reset the incomplete transfer, never overwrite an installed file.
            pos = 0
        print(f"{name}: {pos}/{size}", flush=True)
        try:
            headers = {"Range": f"bytes={pos}-"} if pos else {}
            with requests.get(url, stream=True, timeout=(20, 60), headers=headers) as r:
                r.raise_for_status()
                if r.status_code == 206 and not r.headers.get("Content-Range", "").startswith(f"bytes {pos}-"):
                    raise ValueError("Unexpected download range")
                with tmp.open("ab" if pos and r.status_code == 206 else "wb") as out:
                    for chunk in r.iter_content(1024**2):
                        out.write(chunk)
                        if out.tell() % (32*1024**2) == 0:
                            print(name, f"{out.tell()/size:.0%}", flush=True)
                if tmp.stat().st_size == size:
                    break
        except requests.RequestException as exc:
            print(type(exc).__name__, getattr(exc.response, 'status_code', ''), flush=True)
            time.sleep(2 + attempt)
    if not tmp.exists() or tmp.stat().st_size != size or digest(tmp) != expected:
        raise ValueError(f"Download incomplete or checksum mismatch: {name}")
    tmp.replace(target)
    print("Verified", name, flush=True)
    return target


def install_engine():
    ENGINE.mkdir(exist_ok=True)
    if engine_ready():
        print("Verified llama.cpp", RELEASE, flush=True)
        return
    for name,(size,sha) in ARCHIVES.items():
        archive = fetch(f"https://github.com/ggml-org/llama.cpp/releases/download/{RELEASE}/{name}",
                        name, size, sha)
        extract(archive)
    if not engine_ready():
        raise ValueError("Check llama.cpp runtime files in data/vision/" + RELEASE)


def engine_ready():
    files = {f.name: digest(f) for f in ENGINE.iterdir()
             if f.is_file() and (f.suffix == ".dll" or f.name == "llama-server.exe" or f.name.startswith("LICENSE"))}
    manifest = "".join(f"{name}:{files[name]}\n" for name in sorted(files))
    return hashlib.sha256(manifest.encode("utf-8")).hexdigest() == ENGINE_DIGEST


def extract(archive):
    with zipfile.ZipFile(archive) as z:
        for path in z.namelist():
            name = Path(path).name
            if name.endswith(".dll") or name == "llama-server.exe" or name.startswith("LICENSE"):
                content = z.read(path)
                dest = ENGINE / name
                if not dest.exists() or dest.read_bytes() != content:
                    dest.write_bytes(content)


if __name__ == "__main__":
    DEST.mkdir(exist_ok=True, parents=True)
    models = ROOT / "models"
    models.mkdir(exist_ok=True)
    fetch("https://download.openmmlab.com/mmpose/v1/projects/rtmposev1/onnx_sdk/"
          "rtmpose-s_simcc-body7_pt-body7_420e-256x192-acd4a1ef_20230504.zip",
          "pose.zip", 20496303,
          "7673922e531014906ca4f0f239b7e233b740146a10b632deaa2a28d45470d802", models)
    install_engine()
    for name, (size, expected) in FILES.items():
        fetch(HF + name, name, size, expected)
