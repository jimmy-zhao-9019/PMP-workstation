# -*- coding: utf-8 -*-
"""把资料库中的 xmind / pdf / docx 抽成纯文本，落到 data/kb/corpus/ 供向量索引。
只抽知识型资料（教材、讲义、思维导图），不抽练习与模考（题目已在题库里）。
"""
import json, os, re, sys, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
CORPUS = os.path.join(ROOT, "data/kb/corpus")
os.makedirs(CORPUS, exist_ok=True)

MJ = json.load(open(os.path.join(ROOT, "public/data/materials.json"), encoding="utf-8"))
BASE = MJ["root"]
RES = MJ["resources"]

WANT_MODULES = {"textbook", "handout", "mindmap", "guide"}
# 英文原版会稀释中文语义检索质量，且学员只看中文，直接排除
SKIP_PAT = re.compile(r"英文版|英文|English")


def clean(s):
    s = re.sub(r"[ \t\x0b\f\r]+", " ", s)
    s = re.sub(r"\n{3,}", "\n\n", s)
    return s.strip()


def safe_name(s):
    return re.sub(r"[^\w\u4e00-\u9fff]+", "_", s)[:80]


def xmind_text(p):
    """xmind 是 zip，新版 content.json / 旧版 content.xml"""
    try:
        z = zipfile.ZipFile(p)
    except Exception as e:
        return None
    names = z.namelist()
    lines = []

    def walk_json(topic, depth=0):
        t = topic.get("title")
        if t:
            lines.append("  " * depth + "- " + str(t).strip())
        ch = topic.get("children") or {}
        for key in ("attached", "detached"):
            for c in ch.get(key, []) or []:
                walk_json(c, depth + 1)

    if "content.json" in names:
        try:
            data = json.loads(z.read("content.json").decode("utf-8"))
            for sheet in data:
                title = sheet.get("title") or ""
                lines.append(f"# {title}")
                root = sheet.get("rootTopic")
                if root:
                    walk_json(root, 0)
            return "\n".join(lines)
        except Exception:
            pass
    if "content.xml" in names:
        try:
            from xml.etree import ElementTree as ET
            raw = z.read("content.xml").decode("utf-8")
            # 1) 去掉命名空间声明 2) 去掉带前缀的属性(fo:xxx=) 3) 去掉元素名前缀
            raw = re.sub(r'\sxmlns(:[\w-]+)?="[^"]*"', "", raw)
            raw = re.sub(r'\s[\w-]+:[\w-]+="[^"]*"', "", raw)
            raw = re.sub(r"<(/?)[\w-]+:([\w-]+)", r"<\1\2", raw)
            root = ET.fromstring(raw)

            def walk_xml(node, depth=0):
                title = node.find("title")
                if title is not None and (title.text or "").strip():
                    lines.append("  " * depth + "- " + title.text.strip())
                for children in node.findall("children"):
                    for topics in children.findall("topics"):
                        for t in topics.findall("topic"):
                            walk_xml(t, depth + 1)

            for sheet in root.findall("sheet"):
                st = sheet.find("title")
                lines.append("# " + ((st.text or "").strip() if st is not None else ""))
                rt = sheet.find("topic")
                if rt is not None:
                    walk_xml(rt, 0)
            return "\n".join(lines)
        except Exception:
            return None
    return None


def pdf_text(p, max_pages=200):
    try:
        import pdfplumber
    except ImportError:
        return None
    out = []
    try:
        with pdfplumber.open(p) as pdf:
            for i, page in enumerate(pdf.pages[:max_pages]):
                t = page.extract_text() or ""
                if t.strip():
                    out.append(t)
    except Exception:
        return None
    return "\n".join(out)


def docx_text(p):
    try:
        import docx
    except ImportError:
        return None
    try:
        d = docx.Document(p)
        return "\n".join(x.text for x in d.paragraphs if x.text.strip())
    except Exception:
        return None


def main():
    todo = [
        r for r in RES
        if r["module"] in WANT_MODULES and not SKIP_PAT.search(r["name"])
    ]
    print("候选资料", len(todo), "（已排除英文原版）")
    ok = skip = 0
    for r in todo:
        p = os.path.join(BASE, r["relpath"])
        if not os.path.exists(p):
            print("  缺失", r["relpath"])
            skip += 1
            continue
        ext = os.path.splitext(p)[1].lower()
        dst = os.path.join(CORPUS, f"{safe_name(r['moduleName'])}_{safe_name(os.path.splitext(r['name'])[0])}.txt")
        if os.path.exists(dst) and os.path.getsize(dst) > 200:
            ok += 1
            continue
        text = None
        if ext == ".xmind":
            text = xmind_text(p)
        elif ext == ".pdf":
            text = pdf_text(p)
        elif ext in (".docx", ".doc"):
            text = docx_text(p)
        if not text or len(text.strip()) < 100:
            print("  抽取失败/过短", ext, r["name"][:40])
            skip += 1
            continue
        head = f"资料：{r['name']}\n模块：{r['moduleName']}\n来源目录：{r['folder']}\n\n"
        open(dst, "w", encoding="utf-8").write(head + clean(text))
        ok += 1
        print(f"  OK {len(text)//1000}k  {r['name'][:44]}")
    print("成功", ok, "跳过", skip)
    total = sum(os.path.getsize(os.path.join(CORPUS, f)) for f in os.listdir(CORPUS))
    print("语料总量", round(total / 1024 / 1024, 2), "MB", len(os.listdir(CORPUS)), "个文件")


if __name__ == "__main__":
    main()
