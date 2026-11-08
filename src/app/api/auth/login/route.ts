import { compare } from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import { createSession, SESSION_COOKIE, SESSION_DURATION_SECONDS } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Identifiants invalides." }, { status: 400 });
    const { username, password } = body as { username?: unknown; password?: unknown };
    const expectedUsername = process.env.ADMIN_USERNAME;
    const passwordHash = process.env.ADMIN_PASSWORD_HASH;
    if (typeof username !== "string" || typeof password !== "string" || !expectedUsername || !passwordHash || !process.env.AUTH_SECRET) {
      return NextResponse.json({ error: "La connexion administrateur n'est pas encore configurée." }, { status: 503 });
    }
    const usernameMatches = username === expectedUsername;
    const passwordMatches = await compare(password, passwordHash).catch(() => false);
    if (!usernameMatches || !passwordMatches) return NextResponse.json({ error: "Identifiant ou mot de passe incorrect." }, { status: 401 });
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
