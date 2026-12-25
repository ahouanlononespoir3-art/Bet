import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const MAX_BODY_BYTES = 8 * 1024 * 1024;
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

function validSnapshot(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const snapshot = value as Record<string, unknown>;
  if (typeof snapshot.updatedAt !== "string" || !Number.isFinite(Date.parse(snapshot.updatedAt))) return false;
  if (!Array.isArray(snapshot.events) || snapshot.events.length === 0) return false;
  if (!Array.isArray(snapshot.forecasts) || !Array.isArray(snapshot.providers) || snapshot.providers.length === 0) return false;
  for (const item of snapshot.events) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    const event = item as Record<string, unknown>;
    if (typeof event.id !== "string" || !event.id ||
      typeof event.sport !== "string" || typeof event.home !== "string" ||
      typeof event.away !== "string" || event.home === event.away ||
      typeof event.startsAt !== "string" || !Number.isFinite(Date.parse(event.startsAt)) ||
      !["scheduled", "live", "finished", "postponed"].includes(String(event.status)) ||
      !Array.isArray(event.sources)) return false;
  }
  return true;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return json({ error: "server_configuration_missing" }, 500);

  const authorization = req.headers.get("authorization") ?? "";
  if (authorization !== `Bearer ${serviceKey}`) return json({ error: "unauthorized" }, 401);

  const declaredLength = Number(req.headers.get("content-length") ?? "0");
  if (declaredLength > MAX_BODY_BYTES) return json({ error: "payload_too_large" }, 413);

  let body: unknown;
  try {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return json({ error: "payload_too_large" }, 413);
    body = JSON.parse(raw);
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  if (!body || typeof body !== "object" || !("snapshot" in body) || !validSnapshot((body as {snapshot: unknown}).snapshot)) {
    return json({ error: "invalid_snapshot_contract" }, 422);
  }

  const snapshot = (body as {snapshot: Record<string, unknown>}).snapshot;
  const response = await fetch(
    `${supabaseUrl.replace(/\/$/, "")}/rest/v1/money_snapshot_state?on_conflict=singleton`,
    {
      method: "POST",
      headers: {
        apikey: serviceKey,
        authorization: `Bearer ${serviceKey}`,
        "content-type": "application/json",
        prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify({
        singleton: 1,
        schema_version: 1,
        payload: snapshot,
        generated_at: snapshot.updatedAt,
        updated_at: new Date().toISOString(),
      }),
    },
  );

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 1000);
    console.error("snapshot persistence failed", response.status, detail);
    return json({ error: "snapshot_persistence_failed", status: response.status }, 502);
  }

  return json({
    ok: true,
    generatedAt: snapshot.updatedAt,
    eventCount: (snapshot.events as unknown[]).length,
    forecastCount: (snapshot.forecasts as unknown[]).length,
  });
});
