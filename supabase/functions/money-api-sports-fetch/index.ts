import { createClient } from "npm:@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const apiSportsKey = Deno.env.get("API_FOOTBALL_KEY") ?? "";
const supabase = supabaseUrl && serviceRoleKey
  ? createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  : null;

const ALLOWED_HOSTS = new Set([
  "v3.football.api-sports.io",
  "v1.mma.api-sports.io",
  "v2.nba.api-sports.io",
  "v1.basketball.api-sports.io",
  "v1.baseball.api-sports.io",
  "v1.hockey.api-sports.io",
  "v1.afl.api-sports.io",
  "v1.rugby.api-sports.io",
  "v1.american-football.api-sports.io",
  "v1.handball.api-sports.io",
  "v1.volleyball.api-sports.io",
  "v1.formula-1.api-sports.io",
]);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function validRequestKey(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const authorization = request.headers.get("authorization") ?? "";
  if (!serviceRoleKey || authorization !== `Bearer ${serviceRoleKey}`) {
    return json({ error: "forbidden" }, 403);
  }
  if (!supabase) return json({ error: "service_unavailable" }, 503);
  if (!apiSportsKey) return json({ error: "api_sports_secret_not_configured" }, 503);

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body) || typeof body.url !== "string") {
    return json({ error: "invalid_body" }, 400);
  }

  let target: URL;
  try {
    target = new URL(body.url);
  } catch {
    return json({ error: "invalid_url" }, 400);
  }
  if (target.protocol !== "https:" || !ALLOWED_HOSTS.has(target.hostname.toLowerCase()) ||
      target.username || target.password || target.hash ||
      [...target.searchParams.keys()].some((key) => /key|token|auth|secret|password/i.test(key))) {
    return json({ error: "url_not_allowed" }, 400);
  }

  try {
    const requestKey = await sha256(target.toString());
    const { data: cached, error: cacheReadError } = await supabase.rpc(
      "money_get_api_sports_cached_response",
      { p_request_key: requestKey },
    );
    if (cacheReadError) throw cacheReadError;
    if (cached !== null) return json({ cached: true, response: cached });

    const dailyLimit = body.dailyLimit === undefined ? 90 : Number(body.dailyLimit);
    if (!Number.isInteger(dailyLimit) || dailyLimit < 1 || dailyLimit > 95) {
      return json({ error: "invalid_daily_limit" }, 400);
    }
    const { data: quotaData, error: quotaError } = await supabase.rpc(
      "money_reserve_api_sports_request",
      { p_api_host: target.hostname.toLowerCase(), p_daily_limit: dailyLimit },
    );
    if (quotaError) throw quotaError;
    const quota = Array.isArray(quotaData) ? quotaData[0] : quotaData;
    if (!quota?.allowed) {
      return json({ error: "daily_quota_reached", quota: quota ?? null }, 429);
    }

    let payload: Record<string, unknown>;
    let upstreamStatus = 200;
    try {
      const upstream = await fetch(target.toString(), {
        method: "GET",
        headers: { "x-apisports-key": apiSportsKey, "accept": "application/json" },
        signal: AbortSignal.timeout(12_000),
      });
      upstreamStatus = upstream.status;
      const raw = await upstream.text();
      if (new TextEncoder().encode(raw).byteLength > 1_000_000) {
        return json({ error: "api_response_too_large", quota }, 502);
      }
      try {
        const parsed: unknown = JSON.parse(raw);
        payload = parsed && typeof parsed === "object" && !Array.isArray(parsed)
          ? parsed as Record<string, unknown>
          : { errors: { invalid_response: "API-Sports returned a non-object JSON response." } };
      } catch {
        payload = { errors: { invalid_json: "API-Sports returned invalid JSON." } };
      }
    } catch (error) {
      payload = {
        errors: {
          network: error instanceof DOMException && error.name === "TimeoutError"
            ? "timeout"
            : "network_error",
        },
      };
      upstreamStatus = 502;
    }

    const { error: cacheWriteError } = await supabase.rpc(
      "money_save_api_sports_cached_response",
      { p_request_key: requestKey, p_response: payload },
    );
    if (cacheWriteError) {
      // The quota reservation remains consumed; a second network request is not made.
      return json({ error: "response_cache_write_failed", quota }, 503);
    }
    return json({ cached: false, upstreamStatus, quota, response: payload });
  } catch (error) {
    console.error("money-api-sports-fetch failed", error instanceof Error ? error.name : "unknown");
    return json({ error: "internal_error" }, 500);
  }
});
