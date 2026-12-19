import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, verifySession } from "./lib/auth";
export async function middleware(request:NextRequest) {
  const path=request.nextUrl.pathname;
  if(!path.startsWith("/admin")) return NextResponse.next();
  const token=request.cookies.get(SESSION_COOKIE)?.value;
  if(token && await verifySession(token)) return NextResponse.next();
  return NextResponse.redirect(new URL("/login",request.url));
}
export const config={matcher:["/admin/:path*"]};
