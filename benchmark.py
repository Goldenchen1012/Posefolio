"""Run both models on the local library without using stored labels as input."""
import argparse
from contextlib import closing
from datetime import datetime
from html import escape
import json
from pathlib import Path
import sqlite3
from statistics import median
import time

from app import clean, picture, report_path
from fusion import combine
from recognize import ROOT, detect, describe
from local_vlm import analyze_visual, MODEL, VisionError, worker

REPORTS = ROOT / "data" / "reports"


def collect():
    REPORTS.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    out = REPORTS / f"run-{stamp}.jsonl"
    print(out, flush=True)
    source = (ROOT / "data" / "library.sqlite3").as_uri() + "?mode=ro"
    with closing(sqlite3.connect(source, uri=True)) as con, out.open("x",encoding="utf-8") as log:
        rows = con.execute("select id,fields,source,photo from poses order by seq desc").fetchall()
        for i,(ident,fields,origin,photo) in enumerate(rows,1):
            image = picture(photo)
            start = time.perf_counter()
            points = detect(image)
            joints = describe(points,image.size,image)
            split = time.perf_counter()
            error = ""
            try:
                visual, device = analyze_visual(image)
            except VisionError as exc:
                visual, device, error = None, None, str(exc)
            end = time.perf_counter()
            label = clean(json.loads(fields))
            row = dict(id=ident, name=label["name"], expected=label["category"], source=origin,
                       joints=joints, visual=visual, device=device, model=MODEL, error=error,
                       pose_s=round(split-start,3), vlm_s=round(end-split,3))
            log.write(json.dumps(row,ensure_ascii=False)+"\n")
            log.flush()
            print(i, label["name"], joints["category"], device, row["vlm_s"],
                  " ".join(visual.values()) if visual else error, flush=True)
    worker.close()
    return out


def report(source):
    rows = [json.loads(line) for line in source.read_text("utf-8").splitlines()]
    if not rows:
        raise ValueError("沒有測試結果")
    totals = [0,0,0]
    groups = {}
    checks = failed = 0
    body = []
    for i,r in enumerate(rows,1):
        j,v = r["joints"], r["visual"]
        if v:
            draft,trace = combine(j,v)
        else:
            draft,trace = j,dict(conflict=True,reason=r["error"])
            failed += 1
        values = [j["category"],v["category"] if v else "未完成",draft["category"]]
        hits = [t == r["expected"] for t in values]
        group = groups.setdefault(r.get("source","圖庫"), [0,0,0,0])
        group[0] += 1
        for k,hit in enumerate(hits,1):
            group[k] += int(hit)
        totals = [n+int(hit) for n,hit in zip(totals,hits)]
        review = trace["conflict"] or not hits[-1]
        checks += int(review)
        cells = ''.join(f'<td class="{"hit" if ok else "miss"}">{escape(label)}</td>'
                        for ok,label in zip(hits,values))
        details = [("關節推估", j["description"] or "資訊不足")]
        if v:
            details.append(("視覺原文",v.get("observation","")))
            details.append(("視覺欄位"," · ".join(v[k] for k in
                            ("limbs","hands","prop","gaze","expression","support","framing"))))
        details.extend([("比對說明",trace["reason"]),("雙模型草稿",draft["description"]),
                        ("動作提示詞",draft["prompt"])])
        note = "".join(f"<p><b>{key}</b>　{escape(text)}</p>" for key,text in details if text)
        body.append(f"""<tr class="{'check' if review else 'ok'}"><td><details>
            <summary>{i:02}　{escape(r['name'])}</summary><!--photo:{escape(r['id'])}-->{note}</details></td>
            <td>{escape(r['expected'])}</td>{cells}<td>{r['vlm_s']+r['pose_s']:.2f} s</td></tr>""")
    size=len(rows)
    cards = ""
    for k,name in enumerate(["RTMPose 關節推估","Qwen3-VL 視覺分類","雙模型整合"],1):
        num = totals[k-1]
        parts = "".join(f"<span>{escape(label)} {counts[k]}/{counts[0]}</span>" for label,counts in groups.items())
        cards += f'<section>{name}<strong>{num} / {size}</strong>{num/size:.1%}<div>{parts}</div></section>'
    times=[r["pose_s"]+r["vlm_s"] for r in rows]
    warm=median(times[1:]) if len(times)>1 else None
    speed=f"後續每張中位數 {warm:.2f} 秒" if warm is not None else ""
    devices="、".join(sorted({r["device"] for r in rows if r["device"]}))
    page=f"""<!doctype html><html lang="zh-Hant"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>Posefolio · 雙模型實測</title>
    <style>
    *{{box-sizing:border-box}}body{{font:15px/1.65 'Segoe UI','Microsoft JhengHei',sans-serif;background:#f7f8f5;color:#263a30;margin:0}}
    main{{max-width:1140px;margin:auto;padding:4vw 3vw}}header{{color:#245645;font:700 21px Georgia}}small{{font:13px 'Segoe UI',sans-serif;color:#677770}}
    h1{{font-size:clamp(22px,3vw,33px);margin:16px 0 0}}.cards{{display:flex;gap:12px;margin:22px 0}}
    section{{flex:1;background:white;border:1px solid #d9e1da;border-radius:14px;padding:16px 20px}}
    section:last-child{{background:#245645;color:white}}strong{{display:block;font-size:clamp(19px,3vw,31px)}}
    section div{{display:flex;flex-wrap:wrap;gap:0 14px;padding-top:10px;margin-top:10px;border-top:1px solid #b2c6ba;font-size:13px}}
    section span{{white-space:nowrap}}
    .table{{overflow:auto;border-radius:12px;border:1px solid #d9e1da;margin:12px 0 24px}}
    table{{width:100%;border-collapse:collapse;min-width:765px;font-size:14px;background:white}}
    th,td{{text-align:center;padding:12px 9px;border-bottom:1px solid #edf1ed;vertical-align:top}}
    th{{background:#edf2ed}}td:first-child,th:first-child{{text-align:left;width:43%;padding-left:18px}}
    .miss{{background:#fff2df;color:#914407;font-weight:700}}summary,label{{cursor:pointer;font-weight:600}}
    details p{{font-size:13px;color:#516158;margin:9px 0;overflow-wrap:anywhere}}
    details img{{max-width:100%;max-height:260px;margin-top:12px;border-radius:8px}}
    #filter:checked~.table .ok{{display:none}}input{{accent-color:#245645}}footer{{color:#50645b}}
    @media(max-width:590px){{
        main{{padding:20px 14px}}section{{padding:10px;font-size:12px;word-break:keep-all}}.cards{{gap:6px}}
        section strong{{font-size:17px}}section span{{font-size:12px}}
        table,tbody{{display:block;min-width:0}}thead{{display:none}}
        tbody tr{{display:grid;grid-template-columns:repeat(4,1fr);border-bottom:1px solid #d9e1da}}
        td{{padding:6px 3px;border:0}}td:first-child{{grid-column:1/-1;width:auto;padding:12px 12px 4px}}
        td:last-child{{grid-column:1/-1;font-size:12px;text-align:right;color:#677770;padding:0 12px 6px}}
        td:before{{display:block;color:#50645b;font-size:12px;font-weight:400}}
        td:nth-child(2):before{{content:"原標記"}}td:nth-child(3):before{{content:"RTMPose"}}
        td:nth-child(4):before{{content:"Qwen3-VL"}}td:nth-child(5):before{{content:"整合"}}
    }}
    </style><main><header>Posefolio　<small>v0.2.0 · {escape(source.stem)}</small></header>
    <h1>姿勢辨識對照　{size} 張</h1>
    <p>比對圖庫現有的主分類。照片單獨送入兩個本機模型，既有名稱與標籤僅供評估。示意圖和匯入照片分開統計。</p>
    <div class="cards">{cards}</div>
    <p>{escape(rows[0]['model'])}　·　{escape(devices)}　·　首次含載入 {times[0]:.2f} 秒　·　{speed}　·　合計 {sum(times):.1f} 秒</p>
    <input type="checkbox" id="filter"><label for="filter">只看需核對的 {checks} 張</label>
    <p>點照片名稱展開模型原文、整合理由和雙語草稿。橘色表示與圖庫標記不同。</p>
    <div class="table"><table><thead><tr><th>圖庫名稱</th><th>原標記</th><th>RTMPose</th><th>Qwen3-VL</th><th>整合</th><th>耗時</th></tr></thead>
    <tbody>{''.join(body)}</tbody></table></div>
    <footer>視覺辨識未完成 {failed} 張，這些照片保留關節草稿。核對範圍包含模型分歧、整合結果與原標記不同及待確認細節。
    圖庫含用於調整規則的舊照片，原標記也可能有誤。這些數字反映主分類符合率，不衡量道具、表情、手腳描述或新照片的準確率。測試不會改寫原圖庫。</footer></main></html>"""
    target=report_path()
    target.parent.mkdir(exist_ok=True,parents=True)
    tmp=target.with_suffix(".tmp")
    tmp.write_text(page,"utf-8")
    tmp.replace(target)
    print(target,totals,"of",size,"review",checks,"fallback",failed,"median",warm)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--replay", type=Path, help="rebuild the comparison from a saved inference run")
    args = parser.parse_args()
    report(args.replay or collect())
