import { NextRequest } from "next/server";
import fs from "fs";
import path from "path";
import { Readable } from "stream";

const ROOT =
  "/Users/zyj/Downloads/PMP学习资料-陆续更新/PMP最新版学习资料（备考看这个）";

function safePath(rel: string): string {
  const full = path.normalize(path.join(ROOT, rel));
  if (full !== ROOT && !full.startsWith(ROOT + path.sep)) {
    throw new Error("invalid path");
  }
  return full;
}

function contentType(ext: string): string {
  switch (ext) {
    case ".mp4":
      return "video/mp4";
    case ".pdf":
      return "application/pdf";
    case ".xmind":
      return "application/octet-stream";
    case ".docx":
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    default:
      return "application/octet-stream";
  }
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
  const stat = fs.statSync(full);
  const ext = path.extname(full).toLowerCase();
  const ct = contentType(ext);
  const range = req.headers.get("range");

  if (range && (ext === ".mp4" || ext === ".pdf")) {
    const m = /bytes=(\d+)-(\d*)/.exec(range);
    let start = m ? parseInt(m[1], 10) : 0;
    let end = m && m[2] ? parseInt(m[2], 10) : stat.size - 1;
    if (end > stat.size - 1) end = stat.size - 1;
    if (start > end) start = end;
    const chunk = end - start + 1;
    const nodeStream = fs.createReadStream(full, { start, end });
    const webStream = Readable.toWeb(nodeStream) as ReadableStream;
    return new Response(webStream, {
      status: 206,
      headers: {
        "Content-Range": `bytes ${start}-${end}/${stat.size}`,
        "Accept-Ranges": "bytes",
        "Content-Length": String(chunk),
        "Content-Type": ct,
        "Content-Disposition": "inline",
        "Cache-Control": "no-store",
      },
    });
  }

  const nodeStream = fs.createReadStream(full);
  const webStream = Readable.toWeb(nodeStream) as ReadableStream;
  return new Response(webStream, {
    status: 200,
    headers: {
      "Accept-Ranges": "bytes",
      "Content-Length": String(stat.size),
      "Content-Type": ct,
      "Content-Disposition": "inline",
      "Cache-Control": "no-store",
    },
  });
}
