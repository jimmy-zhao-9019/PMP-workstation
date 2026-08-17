#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
从题库 questions.json 的 27 个源文件抽取题目配图，按 (sub, 题号/题干) 锚定到 qid，
生成 public/quiz-images/qimg_NNN.ext 与 public/data/question-images.json 侧写。

DOCX 锚定：源文档多为 Word 自动编号列表（原文无题号、且双语）。对“文档段落”与
“题库 stem”都做 cjk_only（仅留汉字）清洗，用最长公共前缀把文档段落映射到 qid；
图片归属于它之前最近的一道题干段落。图片可能以 VML(v:imagedata) 或
DrawingML(w:drawing/a:blip) 两种形式存在，都兼容。

PDF 锚定：题号为显式文本，按“同页、图片上方最近的题号”定位 qid，并用 pdfplumber
把图片区域渲染成 PNG（视觉最可靠）。
"""
import json
import os
import re
import bisect
import zipfile

ROOT = "/Users/zyj/Downloads/PMP学习资料-陆续更新/PMP最新版学习资料（备考看这个）"
HERE = os.path.dirname(os.path.abspath(__file__))
PUB = os.path.join(HERE, "..", "public")
IMG_DIR = os.path.join(PUB, "quiz-images")
SIDECAR = os.path.join(PUB, "data", "question-images.json")
QBANK = os.path.join(PUB, "data", "questions.json")

VML = "{urn:schemas-microsoft-com:vml}"
REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"

bank = json.load(open(QBANK, encoding="utf-8"))
stem_by_id = {x["id"]: x["stem"] for x in bank}


def cjk_only(s: str) -> str:
    return re.sub(r"[^\u4e00-\u9fff]", "", s or "")


def locate(name: str):
    for dp, _, fs in os.walk(ROOT):
        if name in fs:
            return os.path.join(dp, name)
    return None


def common_prefix(a: str, b: str) -> int:
    n = min(len(a), len(b))
    i = 0
    while i < n and a[i] == b[i]:
        i += 1
    return i


def sniff_ext(blob: bytes) -> str:
    if blob[:8] == b"\x89PNG\r\n\x1a\n":
        return ".png"
    if blob[:2] == b"\xff\xd8":
        return ".jpg"
    if blob[:4] == b"GIF8":
        return ".gif"
    return ".png"


# ---------- DOCX ----------
def extract_docx(sub, path, counter, mapping, report):
    from docx import Document
    from docx.oxml.ns import qn

    def walker(doc):
        body = doc.element.body
        for ch in body.iterchildren():
            if ch.tag == qn("w:p"):
                yield ch
            elif ch.tag == qn("w:tbl"):
                for row in ch.iter(qn("w:tr")):
                    for cell in row.iter(qn("w:tc")):
                        for p in cell.iter(qn("w:p")):
                            yield p

    doc = Document(path)
    paras = list(walker(doc))
    cjk_list = [cjk_only(p.text or "") for p in paras]

    items = [
        (x["id"], cjk_only(x["stem"])) for x in bank if x["sub"] == sub
    ]
    best = {}
    for qid, stemc in items:
        if not stemc:
            continue
        bi, bov = -1, 0
        for idx, pc in enumerate(cjk_list):
            if len(pc) < 8:
                continue
            ov = common_prefix(stemc, pc)
            if ov > bov:
                bov, bi = ov, idx
        if bi >= 0 and bov >= 12:
            best[qid] = (bi, bov)

    para_to_qid = {}
    used = set()
    for qid, (idx, ov) in sorted(best.items(), key=lambda kv: -kv[1][1]):
        if idx in used:
            continue
        used.add(idx)
        para_to_qid[idx] = qid
    starts = sorted(para_to_qid.keys())

    def owner_of(para_idx):
        j = bisect.bisect_right(starts, para_idx) - 1
        return para_to_qid[starts[j]] if j >= 0 else None

    # 直接读 zip 解析媒体字节（兼容 VML / DrawingML）
    z = zipfile.ZipFile(path)
    rels_xml = z.read("word/_rels/document.xml.rels").decode("utf-8", "ignore")
    rid2target = dict(re.findall(r'Id="([^"]+)"[^>]*Target="([^"]*)"', rels_xml))

    def media_bytes(rid):
        tgt = rid2target.get(rid)
        if not tgt:
            return None
        try:
            return z.read(os.path.join("word", tgt))
        except Exception:
            return None

    saved = 0
    for idx, p in enumerate(paras):
        rids = set()
        for d in p.findall(".//" + qn("w:drawing")):
            blip = d.find(".//" + qn("a:blip"))
            if blip is not None:
                r = blip.get(qn("r:embed")) or blip.get(REL + "id")
                if r:
                    rids.add(r)
        for d in p.findall(".//" + VML + "imagedata"):
            r = d.get(REL + "id")
            if r:
                rids.add(r)
        if not rids:
            continue
        qid = owner_of(idx)
        for rid in rids:
            blob = media_bytes(rid)
            if not blob or len(blob) < 200:
                continue
            counter[0] += 1
            fn = f"qimg_{counter[0]:04d}{sniff_ext(blob)}"
            with open(os.path.join(IMG_DIR, fn), "wb") as f:
                f.write(blob)
            url = f"/quiz-images/{fn}"
            if qid:
                mapping.setdefault(qid, []).append(url)
                saved += 1
            report.append(
                {
                    "qid": qid,
                    "sub": sub,
                    "src": "docx",
                    "img": fn,
                    "bytes": len(blob),
                    "owner": qid is not None,
                }
            )
    return saved


# ---------- PDF ----------
def pdf_line_tops(page):
    """用 extract_words 按 top 分组得到每行文本与行高。"""
    words = page.extract_words()
    if not words:
        return []
    words = sorted(words, key=lambda w: (round(w["top"]), w["x0"]))
    lines = []
    cur = []
    curtop = None
    for w in words:
        t = round(w["top"])
        if cur and abs(t - curtop) > 4:
            lines.append((curtop, " ".join(cur)))
            cur, curtop = [], None
        cur.append(w["text"])
        curtop = t  # 占位，下面用真实 top
    if cur:
        lines.append((curtop, " ".join(cur)))
    # 重新用每个 word 的 top（取行首）
    lines2 = []
    cur = []
    curtop = None
    for w in words:
        t = round(w["top"])
        if cur and abs(t - curtop) > 4:
            lines2.append((curtop, " ".join(cur)))
            cur, curtop = [], None
        cur.append(w["text"])
        if curtop is None:
            curtop = t
    if cur:
        lines2.append((curtop, " ".join(cur)))
    return lines2


def extract_pdf(sub, path, counter, mapping, report):
    import pdfplumber

    qnre = re.compile(r"^\s*\(?(\d{1,3})\s*[.、)）]")
    sub_num_to_qid = {x["num"]: x["id"] for x in bank if x["sub"] == sub}
    saved = 0
    with pdfplumber.open(path) as pdf:
        # 第一遍：收集全文档题号锚点（跨页），用于“图片上方最近题号”
        all_anchors = []  # (page_idx, top, num)
        page_list = list(pdf.pages)
        for pi, page in enumerate(page_list):
            for top, txt in pdf_line_tops(page):
                m = qnre.match(txt.strip())
                if m:
                    all_anchors.append((pi, top, int(m.group(1))))
        all_anchors.sort()
        akeys = [(pi, top) for pi, top, _ in all_anchors]
        for pi, page in enumerate(page_list):
            for im in page.images:
                top = im.get("top")
                num = None
                if akeys and top is not None:
                    j = bisect.bisect_right(akeys, (pi, top)) - 1
                    if j >= 0:
                        num = all_anchors[j][2]
                qid = sub_num_to_qid.get(num) if num is not None else None
                try:
                    x0, y0, x1, y1 = (
                        im["x0"],
                        im["top"],
                        im["x1"],
                        im["bottom"],
                    )
                    crop = page.crop((x0 - 4, y0 - 4, x1 + 4, y1 + 4))
                    counter[0] += 1
                    fn = f"qimg_{counter[0]:04d}.png"
                    crop.to_image(resolution=140).save(
                        os.path.join(IMG_DIR, fn)
                    )
                    url = f"/quiz-images/{fn}"
                    if qid:
                        mapping.setdefault(qid, []).append(url)
                        saved += 1
                    report.append(
                        {
                            "qid": qid,
                            "sub": sub,
                            "src": "pdf",
                            "img": fn,
                            "num": num,
                            "owner": qid is not None,
                        }
                        if qid
                        else {
                            "qid": None,
                            "sub": sub,
                            "src": "pdf",
                            "img": fn,
                            "num": num,
                            "owner": False,
                        }
                    )
                except Exception as e:
                    report.append(
                        {"qid": None, "sub": sub, "src": "pdf", "error": str(e)[:80]}
                    )
    return saved


def main():
    # 清空旧图，避免残留
    if os.path.isdir(IMG_DIR):
        for f in os.listdir(IMG_DIR):
            try:
                os.remove(os.path.join(IMG_DIR, f))
            except Exception:
                pass
    os.makedirs(IMG_DIR, exist_ok=True)

    counter = [0]
    mapping = {}
    report = []
    subs = sorted({x["sub"] for x in bank})
    for sub in subs:
        path = locate(sub)
        if not path:
            print("未找到源文件:", sub)
            continue
        if path.lower().endswith(".pdf"):
            n = extract_pdf(sub, path, counter, mapping, report)
        else:
            n = extract_docx(sub, path, counter, mapping, report)
        if n:
            print(f"{sub}: 抽取 {n} 张")

    json.dump(
        mapping,
        open(SIDECAR, "w", encoding="utf-8"),
        ensure_ascii=False,
        indent=1,
    )
    print(f"\n共生成图片 {counter[0]} 张；命中题目的 {len(mapping)} 道。")
    print(f"侧写已写: {SIDECAR}")

    print("\n=== 命中明细（qid | sub | 图 | 题干前26字 | 含图提示） ===")
    for r in report:
        if not r.get("owner"):
            print("  [未锚定]", r)
            continue
        s = stem_by_id.get(r["qid"], "")
        hint = any(k in s for k in ("图", "下", "上", "网络", "曲线", "表", "示意"))
        print(f"  {r['qid']} | {r['sub']} | {r['img']} | {s[:26]} | {'*' if hint else ''}")


if __name__ == "__main__":
    main()
