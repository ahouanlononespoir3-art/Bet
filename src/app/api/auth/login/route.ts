import { compare } from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import { createSession, SESSION_COOKIE, SESSION_DURATION_SECONDS } from "@/lib/auth";

export const runtime = "nodejs";
const attempts=new Map<string,{count:number;reset:number}>();
const WINDOW_MS=15*60*1000, MAX_ATTEMPTS=8;

export async function POST(request: NextRequest) {
  const client=request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const now=Date.now(), old=attempts.get(client);
  if(old && old.reset>now && old.count>=MAX_ATTEMPTS)
    return NextResponse.json({error:"Trop de tentatives. Réessaie dans quinze minutes."},{status:429});
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Identifiants invalides." }, { status: 400 });
    const { username, password } = body as { username?: unknown; password?: unknown };
    const expectedUsername = process.env.ADMIN_USERNAME;
    const passwordHash = process.env.ADMIN_PASSWORD_HASH;
    if (typeof username !== "string" || typeof password !== "string" || username.length>128 || password.length>200 || !expectedUsername || !passwordHash || !process.env.AUTH_SECRET) {
      return NextResponse.json({ error: "La connexion administrateur n'est pas encore configurée." }, { status: 503 });
    }
    const usernameMatches = username === expectedUsername;
    const passwordMatches = await compare(password, passwordHash).catch(() => false);
    if (!usernameMatches || !passwordMatches) {
      const current=attempts.get(client);
      if(attempts.size>1000) attempts.clear();
      attempts.set(client,{count:current && current.reset>now?current.count+1:1,reset:current && current.reset>now?current.reset:now+WINDOW_MS});
      return NextResponse.json({ error: "Identifiant ou mot de passe incorrect." }, { status: 401 });
    }
    attempts.delete(client);
    const token = await createSession(username);
    const response = NextResponse.json({ success: true });
    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict",
      path: "/", maxAge: SESSION_DURATION_SECONDS,
    });
    return response;
  } catch {
    return NextResponse.json({ error: "Impossible de traiter la connexion." }, { status: 400 });
  }
}
