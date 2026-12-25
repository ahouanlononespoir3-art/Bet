import { createClient } from "npm:@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const supabase = supabaseUrl && serviceRoleKey
  ? createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  : null;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

function validRequestKey(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  // Supabase's gateway validates the JWT; this additional check restricts this
  // internal endpoint to the project's service-role credential (e.g. Cron).
  const authorization = request.headers.get("authorization") ?? "";
  if (!serviceRoleKey || authorization !== `Bearer ${serviceRoleKey}`) {
    return json({ error: "forbidden" }, 403);
  }
  if (!supabase) return json({ error: "service_unavailable" }, 503);

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ error: "invalid_body" }, 400);
  }

  try {
    if (body.action === "reserve") {
      const host = typeof body.apiHost === "string" ? body.apiHost.trim().toLowerCase() : "";
      const limit = body.dailyLimit === undefined ? 90 : Number(body.dailyLimit);
      if (!host || host.length > 255 || !Number.isInteger(limit) || limit < 1 || limit > 95) {
        return json({ error: "invalid_quota_parameters" }, 400);
      }
      const { data, error } = await supabase.rpc("money_reserve_api_sports_request", {
        p_api_host: host,
        p_daily_limit: limit,
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      return json({ action: "reserve", result: row ?? null });
    }

    if (body.action === "cache_get") {
      if (!validRequestKey(body.requestKey)) return json({ error: "invalid_request_key" }, 400);
      const { data, error } = await supabase.rpc("money_get_api_sports_cached_response", {
        p_request_key: body.requestKey,
      });
      if (error) throw error;
      return json({ action: "cache_get", hit: data !== null, response: data ?? null });
    }

    if (body.action === "cache_put") {
      if (!validRequestKey(body.requestKey) || !body.response ||
          typeof body.response !== "object" || Array.isArray(body.response)) {
        return json({ error: "invalid_cache_payload" }, 400);
      }
      const serialized = JSON.stringify(body.response);
      if (new TextEncoder().encode(serialized).byteLength > 1_000_000) {
        return json({ error: "cache_payload_too_large" }, 413);
      }
      const { error } = await supabase.rpc("money_save_api_sports_cached_response", {
        p_request_key: body.requestKey,
        p_response: body.response,
      });
      if (error) throw error;
      return json({ action: "cache_put", saved: true });
    }

    return json({ error: "unsupported_action" }, 400);
  } catch (error) {
    // Do not return provider payloads, credentials, or database connection details.
    console.error("money-api-sports-quota request failed", error instanceof Error ? error.name : "unknown");
    return json({ error: "internal_error" }, 500);
  }
});
