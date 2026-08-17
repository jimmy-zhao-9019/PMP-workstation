import { NextRequest } from "next/server";
import fs from "fs";
import path from "path";
import JSZip from "jszip";
import { XMLParser } from "fast-xml-parser";

const ROOT =
  "/Users/zyj/Downloads/PMP学习资料-陆续更新/PMP最新版学习资料（备考看这个）";

function safePath(rel: string): string {
  const full = path.normalize(path.join(ROOT, rel));
  if (full !== ROOT && !full.startsWith(ROOT + path.sep)) {
    throw new Error("invalid path");
  }
  return full;
}

type Node = { title: string; children: Node[] };

function textOf(v: unknown): string {
  if (typeof v === "string") return v;
  if (v && typeof v === "object" && "#text" in (v as any)) {
    const t = (v as any)["#text"];
    return typeof t === "string" ? t : String(t ?? "");
  }
  return "";
}

function toTree(topic: any): Node {
  const rawTitle = topic?.title;
  const title = textOf(rawTitle) || "(未命名)";
  let children: Node[] = [];
  const topics = topic?.children?.topics?.topic;
  if (topics) {
    const arr = Array.isArray(topics) ? topics : [topics];
    children = arr.map(toTree);
  }
  return { title, children };
}

export async function GET(req: NextRequest) {
  const rel = req.nextUrl.searchParams.get("path") || "";
  if (!rel) return new Response("missing path", { status: 400 });
  let full: string;
  try {
    full = safePath(rel);
  } catch {
    return new Response("invalid path", { status: 400 });
  }
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
    return new Response("not found", { status: 404 });
  }
  try {
    const buf = fs.readFileSync(full);
    const zip = await JSZip.loadAsync(buf);
    const entry =
      zip.file("content.xml") ||
      zip.file("content.json") ||
      Object.values(zip.files).find(
        (f: any) => /content\.(xml|json)$/.test(f.name),
      );
    if (!entry) return new Response("no content", { status: 404 });
    const data = await entry.async("string");

    let root: any = null;
    if (entry.name.endsWith(".json")) {
      const json = JSON.parse(data);
      root = json?.rootTopic || json?.sheet?.rootTopic || json?.sheet?.topic;
    } else {
      const parser = new XMLParser({
        ignoreAttributes: false,
        attributeNamePrefix: "",
        textNodeName: "#text",
      });
      const xml = parser.parse(data);
      const sheet = xml?.["xmap-content"]?.sheet || xml?.sheet;
      root = sheet?.topic;
    }
    if (!root) return new Response("empty", { status: 404 });
    const tree = toTree(root);
    return Response.json(tree);
  } catch (e) {
    return new Response("parse error: " + String(e), { status: 500 });
  }
}
