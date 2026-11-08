import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, verifySession } from "./src/lib/auth";

export async function middleware(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const authenticated = token ? await verifySession(token) : false;
  const path = request.nextUrl.pathname;
  const isLoginPage = path === "/login";
  if (path.startsWith("/api/auth/")) return NextResponse.next();

  if (!authenticated && !isLoginPage) {
    if (path.startsWith("/api/")) return NextResponse.json({ error: "Authentification requise." }, { status: 401 });
    const url = new URL("/login", request.url);
    url.searchParams.set("next", path);
    return NextResponse.redirect(url);
  }
  if (authenticated && isLoginPage) return NextResponse.redirect(new URL("/", request.url));
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
