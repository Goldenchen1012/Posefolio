"""Isolated HTTP server for the local Playwright smoke test. Never calls Krea."""
import logging
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app
import looks


def fake_start(key, images, prompt):
    assert key == "local-browser-test"
    if "a teal cotton jacket" in prompt:
        assert len(images) == 1 and "image 2" not in prompt and "greenhouse" in prompt
    else:
        assert len(images) == 3 and "image 3" in prompt
        assert "sandy beach" in prompt and "Keep the exact setting" not in prompt
    return "12345678-1234-1234-1234-123456789abc"


if __name__ == "__main__":
    from werkzeug.serving import make_server
    logging.getLogger("werkzeug").setLevel(logging.ERROR)
    with tempfile.TemporaryDirectory() as d:
        app.app.config["DATABASE"] = Path(d) / "test.sqlite3"
        app.setup()
        app.local_vlm.installed = lambda: True
        app.local_vlm.analyze_visual = lambda image: (dict(
            category="坐姿", name="坐姿＋直視鏡頭", observation="坐在椅子上，手拿噴霧瓶。", framing="半身", support="椅凳",
            limbs="不明", hands="持物", prop="噴霧瓶", gaze="直視鏡頭", expression="不明",
            **looks.build({"hair":"長髮"})), "測試")
        app.krea.start = fake_start
        app.krea.poll = lambda *args: (app.ROOT / "assets/2.jpg").read_bytes()
        server = make_server("127.0.0.1", 0, app.app, threaded=True)
        print(server.server_port, flush=True)
        server.serve_forever()
