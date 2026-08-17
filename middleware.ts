import { NextRequest, NextResponse } from "next/server";

// 公网访问的轻量鉴权：Basic Auth。
// - 仅当环境变量 SITE_PASSWORD 已设置时才启用（开发模式不设 → 直接放行）。
// - 用户名任意，只校验密码。浏览器会弹登录框，登录后自动带上 Authorization 头。
// - 保护所有页面与 /api，排除 Next 内部静态资源与图标。
const REALM = "PMP 学习工作站";

export function middleware(req: NextRequest) {
  const pw = process.env.SITE_PASSWORD;
  if (!pw) return NextResponse.next();

  const header = req.headers.get("authorization") || "";
  const [scheme, encoded] = header.split(" ");
  if (scheme === "Basic" && encoded) {
    try {
      const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
      const decoded = new TextDecoder().decode(bytes);
      const pass = decoded.includes(":")
        ? decoded.slice(decoded.indexOf(":") + 1)
        : decoded;
      if (pass === pw) return NextResponse.next();
    } catch {
      // 解码失败 → 落入 401
    }
  }

  return new NextResponse("需要访问密码", {
    status: 401,
    headers: {
      "WWW-Authenticate": `Basic realm="${REALM}"`,
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
