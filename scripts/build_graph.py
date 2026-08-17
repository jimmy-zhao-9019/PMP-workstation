# -*- coding: utf-8 -*-
"""组装 PMP 知识图谱：节点 + 边 + 与题库的关键词关联。
输出 public/data/pmp-graph.json"""
import json, os, sys, re

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)

from kb_part1 import P1
from kb_part2 import P2
from kb_part3 import C

PROCESSES = P1 + P2

DOMAINS = [
    ("d-people", "人 People", 42,
     "领导与管理团队：冲突处理、团队建设、赋能、辅导、虚拟团队、相关方沟通与谈判。约占考试 42%。",
     "资源管理|沟通管理|相关方管理"),
    ("d-process", "过程 Process", 50,
     "技术性项目管理：范围/进度/成本/质量/风险/采购/整合管理、方法论选择与度量计算。约占考试 50%。",
     "整合管理|范围管理|进度管理|成本管理|质量管理|风险管理|采购管理"),
    ("d-business", "商业环境 Business Environment", 8,
     "合规、价值交付、组织战略与外部环境变化对项目的影响。约占考试 8%。",
     "商业环境|职业道德|合规"),
]

GROUPS = [
    ("g-init", "启动", "授权项目或阶段启动，定义初步范围与相关方。产出项目章程与相关方登记册。"),
    ("g-plan", "规划", "建立工作范围、优化目标、制定行动方案。产出项目管理计划与三大基准，过程数量最多（24 个）。"),
    ("g-exec", "执行", "完成项目管理计划中确定的工作以满足要求。消耗资源与预算最多。"),
    ("g-mon", "监控", "跟踪、审查和调整项目进展与绩效，识别计划变更并启动变更。贯穿项目全程。"),
    ("g-close", "收尾", "正式完成或结束项目、阶段或合同。仅 1 个过程。"),
]

AREAS = [
    ("整合管理", "协调各知识领域与过程，含章程、计划整合、变更控制与收尾，共 7 个过程。"),
    ("范围管理", "确保项目做且只做所需工作，含需求收集、WBS 与范围确认，共 6 个过程。"),
    ("进度管理", "管理项目按时完成，含活动定义排序、工期估算、关键路径，共 6 个过程。"),
    ("成本管理", "在批准预算内完成项目，含估算、预算与挣值控制，共 4 个过程。"),
    ("质量管理", "满足质量要求与相关方期望，含规划质量、管理质量、控制质量，共 3 个过程。"),
    ("资源管理", "识别获取管理团队与实物资源，含团队建设与冲突管理，共 6 个过程。"),
    ("沟通管理", "确保信息及时恰当地生成、收集、发布与存储，共 3 个过程。"),
    ("风险管理", "识别分析应对与监督风险，提高机会降低威胁，共 7 个过程。"),
    ("采购管理", "从项目外部采购或获取产品服务，含合同类型与索赔，共 3 个过程。"),
    ("相关方管理", "识别相关方、分析期望并促进其合理参与，共 4 个过程。"),
]

AREA_DOMAIN = {
    "整合管理": "d-process", "范围管理": "d-process", "进度管理": "d-process",
    "成本管理": "d-process", "质量管理": "d-process", "风险管理": "d-process",
    "采购管理": "d-process", "资源管理": "d-people", "沟通管理": "d-people",
    "相关方管理": "d-people",
}
GROUP_ID = {"启动": "g-init", "规划": "g-plan", "执行": "g-exec", "监控": "g-mon", "收尾": "g-close"}

CONCEPT_DOMAIN = {
    "敏捷基础": "d-process", "Scrum": "d-people", "敏捷实践": "d-process",
    "敏捷度量": "d-process", "精益看板": "d-process", "XP": "d-process",
    "敏捷领导": "d-people", "敏捷团队": "d-people", "混合": "d-process",
    "通用计算": "d-process", "通用流程": "d-process", "风险": "d-process",
    "人际关系": "d-people", "考试结构": "d-process", "商业环境": "d-business",
    "职业道德": "d-business", "通用文件": "d-process",
}


def slug(s):
    return re.sub(r"[^\w\u4e00-\u9fff]+", "-", s).strip("-")


def main():
    nodes, edges = [], []

    for nid, name, weight, summary, kws in DOMAINS:
        nodes.append({
            "id": nid, "type": "domain", "name": name, "label": name.split()[0],
            "weight": weight, "summary": summary,
            "keywords": kws.split("|"), "domain": nid,
        })

    for gid, name, summary in GROUPS:
        nodes.append({
            "id": gid, "type": "group", "name": name + "过程组", "label": name,
            "summary": summary, "keywords": [name], "domain": "d-process",
        })

    for name, summary in AREAS:
        aid = "a-" + slug(name)
        nodes.append({
            "id": aid, "type": "area", "name": name, "label": name.replace("管理", ""),
            "summary": summary, "keywords": [name],
            "domain": AREA_DOMAIN.get(name, "d-process"),
        })
        edges.append({"source": AREA_DOMAIN.get(name, "d-process"), "target": aid, "rel": "包含"})

    for code, name, area, group, summary, outputs, exam, kws in PROCESSES:
        pid = "p-" + code
        nodes.append({
            "id": pid, "type": "process", "name": name, "label": name,
            "code": code, "area": area, "group": group,
            "summary": summary, "outputs": outputs, "exam": exam,
            "keywords": [name] + kws.split("|"),
            "domain": AREA_DOMAIN.get(area, "d-process"),
        })
        edges.append({"source": "a-" + slug(area), "target": pid, "rel": "过程"})
        edges.append({"source": GROUP_ID[group], "target": pid, "rel": "阶段"})

    for name, cat, summary, exam, kws in C:
        cid = "c-" + slug(name)
        nodes.append({
            "id": cid, "type": "concept", "name": name, "label": name,
            "cat": cat, "summary": summary, "exam": exam,
            "keywords": [name] + kws.split("|"),
            "domain": CONCEPT_DOMAIN.get(cat, "d-process"),
        })
        edges.append({
            "source": CONCEPT_DOMAIN.get(cat, "d-process"), "target": cid,
            "rel": cat,
        })

    # ---- 关联题库：关键词命中题干/选项 ----
    bank_path = os.path.join(ROOT, "public/data/questions.json")
    bank = json.load(open(bank_path, encoding="utf-8"))
    valid = [q for q in bank if q.get("stem") and len(q["stem"]) >= 4 and len(q.get("options") or []) >= 2]

    # 只用长度>=3 的关键词，避免 "人" "过程" 之类过度命中
    for n in nodes:
        kws = [k for k in {k.strip() for k in n["keywords"]} if len(k) >= 3]
        if n["type"] in ("process", "concept"):
            kws.append(n["name"]) if len(n["name"]) >= 3 else None
        hits = []
        if kws:
            for q in valid:
                text = q["stem"] + " " + " ".join(q["options"])
                for k in kws:
                    if k in text:
                        hits.append(q["id"])
                        break
        n["qids"] = hits[:80]
        n["qcount"] = len(hits)

    out = {
        "version": 1,
        "generatedAt": __import__("datetime").datetime.now().isoformat(timespec="seconds"),
        "nodes": nodes,
        "edges": edges,
        "stats": {
            "domains": len(DOMAINS), "groups": len(GROUPS), "areas": len(AREAS),
            "processes": len(PROCESSES), "concepts": len(C),
            "nodes": len(nodes), "edges": len(edges), "questions": len(valid),
        },
    }
    dst = os.path.join(ROOT, "public/data/pmp-graph.json")
    json.dump(out, open(dst, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("节点", len(nodes), "边", len(edges), "→", dst)
    print("过程数", len(PROCESSES), "概念数", len(C))
    linked = sum(1 for n in nodes if n["qcount"] > 0)
    print("有关联题目的节点", linked, "/", len(nodes))
    top = sorted(nodes, key=lambda x: -x["qcount"])[:8]
    for t in top:
        print("  ", t["name"], t["qcount"])


if __name__ == "__main__":
    main()
