import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";

export const runtime = "nodejs";

function config() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  const secret = process.env.MONEY_SYNC_SECRET;
  if (!url || !key || !secret) throw new Error("Synchronisation Supabase non configurée.");
  return { url: url.replace(/\/$/, ""), key, secret };
}

async function rpc(name: string, args: Record<string, unknown>) {
  const { url, key } = config();
  const response = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("La base de données n’a pas accepté la synchronisation.");
  return response.json().catch(() => null);
}

async function authorized(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  return !!token && await verifySession(token);
}

export async function GET(request: NextRequest) {
  if (!await authorized(request)) return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  try {
    const { secret } = config();
    const items = await rpc("money_combo_history_list", { p_secret: secret });
    return NextResponse.json({ items: Array.isArray(items) ? items : [] });
  } catch {
    return NextResponse.json({ error: "Historique distant indisponible." }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  if (!await authorized(request)) return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || !Array.isArray((body as { items?: unknown }).items)) {
      return NextResponse.json({ error: "Données invalides." }, { status: 400 });
    }
    const items = (body as { items: unknown[] }).items.slice(0, 300);
    const { secret } = config();
    for (const value of items) {
      if (!value || typeof value !== "object") continue;
      const item = value as { id?: unknown; title?: unknown; createdAt?: unknown };
      if (typeof item.id !== "string" || typeof item.title !== "string" || item.id.length > 120 || item.title.length > 120) continue;
      await rpc("money_combo_history_save", {
        p_secret: secret,
        p_id: item.id,
        p_title: item.title,
        p_combo: value,
        p_created_at: typeof item.createdAt === "string" ? item.createdAt : new Date().toISOString(),
      });
    }
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Impossible d’enregistrer les combinés." }, { status: 503 });
  }
}

export async function DELETE(request: NextRequest) {
  if (!await authorized(request)) return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  try {
    const body: unknown = await request.json();
    const id = body && typeof body === "object" ? (body as { id?: unknown }).id : null;
    if (typeof id !== "string" || id.length > 120) return NextResponse.json({ error: "Identifiant invalide." }, { status: 400 });
    const { secret } = config();
    await rpc("money_combo_history_delete", { p_secret: secret, p_id: id });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Impossible de supprimer ce combiné." }, { status: 503 });
  }
}
