import { NextResponse } from "next/server";
import { isAllowedPushEndpoint, isAllowedReminderMinutes, isValidPushKey } from "@/lib/money/web-push";

function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return Boolean(origin && origin === new URL(request.url).origin);
}

function configuration() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.hostname !== "localhost") return null;
    return { url: parsed.origin, key };
  } catch {
    return null;
  }
}

async function subscriptionRequest(request: Request, method: "POST" | "DELETE") {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Requête non autorisée." }, { status: 403 });
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > 8192) {
    return NextResponse.json({ error: "Requête trop volumineuse." }, { status: 413 });
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Abonnement invalide." }, { status: 400 });
  }

  const value = body as Record<string, unknown>;
  const subscription = value.subscription;
  if (!subscription || typeof subscription !== "object" || Array.isArray(subscription)) {
    return NextResponse.json({ error: "Abonnement invalide." }, { status: 400 });
  }
  const push = subscription as Record<string, unknown>;
  const keys = push.keys;
  if (!isAllowedPushEndpoint(push.endpoint) || !keys || typeof keys !== "object" || Array.isArray(keys)) {
    return NextResponse.json({ error: "Abonnement invalide." }, { status: 400 });
  }
  const pushKeys = keys as Record<string, unknown>;
  if (!isValidPushKey(pushKeys.p256dh, 40) || !isValidPushKey(pushKeys.auth, 16)) {
    return NextResponse.json({ error: "Clés d’abonnement invalides." }, { status: 400 });
  }

  const reminderMinutes = value.reminderMinutes;
  if (method === "POST" && !isAllowedReminderMinutes(reminderMinutes)) {
    return NextResponse.json({ error: "Délai de rappel invalide." }, { status: 400 });
  }

  const config = configuration();
  if (!config) return NextResponse.json({ error: "Stockage des notifications non configuré." }, { status: 503 });

  const url = new URL("/rest/v1/money_push_subscriptions", config.url);
  const headers = {
    apikey: config.key,
    authorization: `Bearer ${config.key}`,
    "content-type": "application/json",
    prefer: "return=minimal",
  };
  const response = method === "POST"
    ? await fetch(`${url}?on_conflict=endpoint`, {
        method: "POST",
        headers: { ...headers, prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({
          endpoint: push.endpoint,
          p256dh: pushKeys.p256dh,
          auth: pushKeys.auth,
          reminder_minutes: Number(reminderMinutes),
          enabled: true,
          updated_at: new Date().toISOString(),
        }),
        cache: "no-store",
      })
    : await fetch(`${url}?${new URLSearchParams({ endpoint: `eq.${push.endpoint}` })}`, {
        method: "DELETE",
        headers,
        cache: "no-store",
      });

  if (!response.ok) {
    console.error("Push subscription storage failed:", response.status);
    return NextResponse.json({ error: "Impossible d’enregistrer les notifications." }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}

export function POST(request: Request) {
  return subscriptionRequest(request, "POST");
}

export function DELETE(request: Request) {
  return subscriptionRequest(request, "DELETE");
}