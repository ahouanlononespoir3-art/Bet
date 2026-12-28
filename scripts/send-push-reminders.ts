import webpush from "web-push";
import { data } from "../src/lib/money/data";
import { isAllowedPushEndpoint } from "../src/lib/money/web-push";

type SubscriptionRow = {
  endpoint: string;
  p256dh: string;
  auth: string;
  reminder_minutes: number;
};

function requiredEnv(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required push setting: ${name}.`);
  return value;
}

const supabaseUrl = requiredEnv("SUPABASE_URL");
const serviceKey = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");
const vapidPublicKey = requiredEnv("VAPID_PUBLIC_KEY");
const vapidPrivateKey = requiredEnv("VAPID_PRIVATE_KEY");
const vapidSubject = requiredEnv("VAPID_SUBJECT");
const parsedSupabaseUrl = new URL(supabaseUrl);
if (parsedSupabaseUrl.protocol !== "https:" && parsedSupabaseUrl.hostname !== "localhost") {
  throw new Error("SUPABASE_URL must use HTTPS.");
}

webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

async function supabase(path: string, init?: RequestInit) {
  const response = await fetch(new URL(`/rest/v1/${path}`, parsedSupabaseUrl.origin), {
    ...init,
    headers: {
      apikey: serviceKey,
      authorization: `Bearer ${serviceKey}`,
      "content-type": "application/json",
      ...init?.headers,
    },
    cache: "no-store",
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    throw new Error(`Supabase request failed (${response.status}): ${detail}`);
  }
  return response;
}

async function subscriptions(): Promise<SubscriptionRow[]> {
  const rows: SubscriptionRow[] = [];
  for (let offset = 0; ; offset += 1000) {
    const query = new URLSearchParams({
      select: "endpoint,p256dh,auth,reminder_minutes",
      enabled: "eq.true",
      limit: "1000",
      offset: String(offset),
    });
    const response = await supabase(`money_push_subscriptions?${query}`);
    const batch = await response.json() as SubscriptionRow[];
    if (!Array.isArray(batch)) throw new Error("Supabase returned an invalid subscription list.");
    rows.push(...batch);
    if (batch.length < 1000) return rows;
  }
}

async function claimDelivery(endpoint: string, eventId: string) {
  const response = await supabase("money_push_deliveries?on_conflict=endpoint,event_id", {
    method: "POST",
    headers: { prefer: "resolution=ignore-duplicates,return=representation" },
    body: JSON.stringify({ endpoint, event_id: eventId }),
  });
  const inserted = await response.json() as unknown;
  return Array.isArray(inserted) && inserted.length > 0;
}

async function releaseDelivery(endpoint: string, eventId: string) {
  const query = new URLSearchParams({
    endpoint: `eq.${endpoint}`,
    event_id: `eq.${eventId}`,
  });
  await supabase(`money_push_deliveries?${query}`, { method: "DELETE" });
}

async function removeSubscription(endpoint: string) {
  const query = new URLSearchParams({ endpoint: `eq.${endpoint}` });
  await supabase(`money_push_subscriptions?${query}`, { method: "DELETE" });
}

async function main() {
  const oldDeliveries = new URLSearchParams({
    delivered_at: `lt.${new Date(Date.now() - 14 * 86400000).toISOString()}`,
  });
  await supabase(`money_push_deliveries?${oldDeliveries}`, { method: "DELETE" });
  const active = await subscriptions();
  const now = Date.now();
  let delivered = 0;
  let skipped = 0;
  let expired = 0;

  for (const event of data.events) {
    if (event.status !== "scheduled") continue;
    const startsAt = Date.parse(event.startsAt);
    const minutesUntilStart = (startsAt - now) / 60_000;
    if (!Number.isFinite(startsAt) || minutesUntilStart <= 0 || minutesUntilStart > 30) continue;

    for (const subscription of active) {
      if (minutesUntilStart > subscription.reminder_minutes || !isAllowedPushEndpoint(subscription.endpoint)) continue;
      const claimed = await claimDelivery(subscription.endpoint, event.id);
      if (!claimed) {
        skipped++;
        continue;
      }

      const payload = JSON.stringify({
        title: "Match bientôt",
        body: `${event.home} — ${event.away} · ${event.competitionName}`,
        url: `/matches/${encodeURIComponent(event.id)}`,
      });
      try {
        await webpush.sendNotification({
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        }, payload, { TTL: 7200, urgency: "normal" });
        delivered++;
      } catch (error) {
        const statusCode = typeof error === "object" && error !== null && "statusCode" in error
          ? Number((error as { statusCode: unknown }).statusCode)
          : 0;
        if (statusCode === 404 || statusCode === 410) {
          await removeSubscription(subscription.endpoint);
          expired++;
        } else {
          await releaseDelivery(subscription.endpoint, event.id);
          console.error("Push delivery failed:", statusCode || "network error");
        }
      }
    }
  }

  console.log(`Push reminders: ${delivered} delivered, ${skipped} already delivered, ${expired} expired subscriptions removed.`);
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : "Push reminder job failed.");
  process.exitCode = 1;
});