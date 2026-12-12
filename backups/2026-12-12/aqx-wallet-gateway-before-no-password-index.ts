import { createClient } from "npm:@supabase/supabase-js@2.117.3";
import { argon2Verify } from "npm:hash-wasm@4.13.0";

const WALLET_URL = "https://mdruncdwyinpokevymgf.supabase.co";
const IDENTITY_URL = "https://fkiokwwztbyztleeuwks.supabase.co";
const IDENTITY_PUBLISHABLE_KEY = "sb_publishable_4DCXObCqPUoNnI8ANOo8dA_nRAg0y5_";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-aqx-session, x-aqx-wallet-session, x-aqx-service-session",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin",
};

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function isHash(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

function amountString(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const s = String(value);
  if (!/^\d{1,13}(?:\.\d{1,2})?$/.test(s)) return null;
  if (Number(s) <= 0 || Number(s) > 1000000000000) return null;
  return s;
}

function validArgonHash(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 512) return false;
  const m = value.match(/^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/);
  if (!m) return false;
  const memory = Number(m[1]), iterations = Number(m[2]), parallelism = Number(m[3]);
  return memory >= 19456 && memory <= 131072 && iterations >= 2 && iterations <= 5 && parallelism >= 1 && parallelism <= 4;
}

function getSecretKey(): string | null {
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    if (typeof keys.default === "string") return keys.default;
  } catch { /* use legacy fallback */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? null;
}

function isAllowedApiKey(req: Request): boolean {
  const supplied = req.headers.get("apikey");
  if (!supplied) return false;
  // The wallet UI uses the AQX Identity public key; accept it for gateway routing.
  // Wallet-project publishable keys remain accepted. User identity and wallet-session
  // checks below still protect every private or financial operation.
  if (supplied === IDENTITY_PUBLISHABLE_KEY) return true;
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}");
    return Object.values(keys).some((key) => typeof key === "string" && key === supplied);
  } catch {
    return supplied === Deno.env.get("SUPABASE_ANON_KEY");
  }
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function randomSessionToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function destinationKeyBytes(): Uint8Array | null {
  const hex = Deno.env.get("AQX_WALLET_DESTINATION_ENCRYPTION_KEY") ?? "";
  if (!/^[a-fA-F0-9]{64}$/.test(hex)) return null;
  return new Uint8Array(hex.match(/.{2}/g)!.map((part) => parseInt(part, 16)));
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function encryptDestination(ownerId: string, method: string, plaintext: string): Promise<string | null> {
  const rawKey = destinationKeyBytes();
  if (!rawKey) return null;
  const key = await crypto.subtle.importKey("raw", rawKey, { name: "AES-GCM" }, false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const additionalData = new TextEncoder().encode(ownerId + "|" + method + "|AQX-WALLET-PAYOUT-v1");
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData, tagLength: 128 },
    key,
    new TextEncoder().encode(plaintext),
  );
  return "AQXW-ENC:v1:" + base64Url(iv) + ":" + base64Url(new Uint8Array(encrypted));
}

async function destinationFingerprint(ownerId: string, method: string, plaintext: string): Promise<string | null> {
  const rawKey = destinationKeyBytes();
  if (!rawKey) return null;
  const key = await crypto.subtle.importKey("raw", rawKey, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const message = new TextEncoder().encode(ownerId + "|" + method + "|" + plaintext + "|AQX-WALLET-PAYOUT-FINGERPRINT-v1");
  const signature = await crypto.subtle.sign("HMAC", key, message);
  return Array.from(new Uint8Array(signature), (b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  const url = new URL(req.url);
  if (req.method === "GET" && url.pathname.endsWith("/health")) {
    return reply({ ok: true, service: "AQX Wallet Gateway", status: "operational", api_version: 3, capabilities: { identity_validation: true, argon2id_verification: true, destination_encryption: destinationKeyBytes() !== null } });
  }
  if (req.method !== "POST") return reply({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405);
  if (!isAllowedApiKey(req)) return reply({ ok: false, error: "INVALID_API_KEY" }, 401);

  let body: Record<string, unknown>;
  try {
    const length = Number(req.headers.get("content-length") ?? "0");
    if (length > 32768) return reply({ ok: false, error: "REQUEST_TOO_LARGE" }, 413);
    body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("bad body");
  } catch {
    return reply({ ok: false, error: "INVALID_JSON_BODY" }, 400);
  }

  const requestedAction = typeof body.action === "string" ? body.action : "";
  // Exchange quotes are public display data; do not require an identity session to render the deposit calculator.
  if (requestedAction === "deposit_fx_quote") {
    const serviceKey = getSecretKey();
    if (!serviceKey) return reply({ ok: false, error: "WALLET_SERVER_KEY_NOT_CONFIGURED" }, 503);
    const quoteWallet = createClient(WALLET_URL, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    let marketQuote: Record<string, unknown> = {};
    let sourceName = "AQX Market Data · Frankfurter Blended Global Reference Rates";
    let sourceUrl = "https://qxycgdtjzlebccrswwwc.supabase.co/functions/v1/aqx-market-fx-quote";
    try {
      const marketResponse = await fetch(sourceUrl, {
        method: "GET", headers: { "Accept": "application/json" }, cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      marketQuote = await marketResponse.json().catch(() => ({}));
      if (!marketResponse.ok || marketQuote?.ok !== true || !(Number(marketQuote.rate_egp_per_usd) > 0)) marketQuote = {};
    } catch { marketQuote = {}; }

    // Secondary live source: daily updated open exchange-rate feed (USD base).
    if (!(Number(marketQuote.rate_egp_per_usd) > 0)) {
      try {
        const fallbackUrl = "https://open.er-api.com/v6/latest/USD";
        const fallbackResponse = await fetch(fallbackUrl, { headers: { "Accept": "application/json" }, cache: "no-store", signal: AbortSignal.timeout(8000) });
        const fallback = await fallbackResponse.json().catch(() => ({}));
        const egp = Number(fallback?.rates?.EGP);
        if (fallbackResponse.ok && fallback?.result === "success" && egp > 0) {
          const stamp = Number(fallback.time_last_update_unix);
          marketQuote = {
            ok: true, rate_egp_per_usd: egp,
            observed_at: Number.isFinite(stamp) && stamp > 0 ? new Date(stamp * 1000).toISOString() : new Date().toISOString(),
          };
          sourceName = "AQX Wallet · Open Exchange Rates (ER-API daily reference)";
          sourceUrl = fallbackUrl;
        }
      } catch { /* fail closed below */ }
    }

    if (!(Number(marketQuote.rate_egp_per_usd) > 0)) {
      const { data: cached } = await quoteWallet.rpc("aqx_wallet_get_deposit_settings_public");
      const cachedAt = cached?.fx_observed_at ? Date.parse(cached.fx_observed_at) : NaN;
      if (!(Number(cached?.fx_rate_usd_per_egp) > 0) || !Number.isFinite(cachedAt) || Date.now() - cachedAt > 72 * 60 * 60 * 1000) {
        return reply({ ok: false, error: "MARKET_FX_RATE_UNAVAILABLE" }, 503);
      }
      marketQuote = { ok: true, rate_egp_per_usd: 1 / Number(cached.fx_rate_usd_per_egp), observed_at: cached.fx_observed_at };
      sourceName = cached.fx_source || "AQX Wallet · cached verified quote";
      sourceUrl = "https://open.er-api.com/v6/latest/USD";
    }

    const egpPerUsd = Number(marketQuote.rate_egp_per_usd);
    const usdPerEgp = 1 / egpPerUsd;
    const observedAt = typeof marketQuote.observed_at === "string" ? marketQuote.observed_at : new Date().toISOString();
    const rateDate = observedAt.slice(0, 10);
    const { data: saved, error: saveFxError } = await quoteWallet.rpc("aqx_wallet_save_deposit_fx_rate", {
      p_usd_per_egp: usdPerEgp, p_rate_date: rateDate, p_source_name: sourceName,
      p_source_url: sourceUrl, p_observed_at: observedAt,
    });
    if (saveFxError || saved?.saved !== true) {
      console.error("Wallet FX synchronization failed:", saveFxError?.message || "RPC rejected");
      return reply({ ok: false, error: "WALLET_FX_SYNC_FAILED" }, 503);
    }
    return reply({ ok: true, action: requestedAction, data: {
      rate: egpPerUsd, inverse_rate: usdPerEgp, source: sourceName,
      rate_date: rateDate, observed_at: observedAt, synchronized: true,
    } });
  }

  const authHeader = req.headers.get("authorization") ?? "";
  const tokenMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  const serviceSessionToken = req.headers.get("x-aqx-service-session") ?? "";
  if (!tokenMatch && !/^[A-Za-z0-9_-]{40,64}$/.test(serviceSessionToken)) {
    return reply({ ok: false, error: "AQX_IDENTITY_SERVICE_SESSION_REQUIRED" }, 401);
  }

  let ownerId = "";
  if (serviceSessionToken) {
    try {
      const identityResponse = await fetch(IDENTITY_URL + "/functions/v1/aqx-identity/v1/service/session/check", {
        method: "POST",
        headers: {
          "apikey": IDENTITY_PUBLISHABLE_KEY,
          "Content-Type": "application/json",
          "x-aqx-service-session": serviceSessionToken,
          "Origin": "https://wallet.alqurmanix.com",
        },
        body: "{}",
        cache: "no-store",
      });
      const identityState = await identityResponse.json().catch(() => ({}));
      if (!identityResponse.ok || identityState?.valid !== true ||
          typeof identityState.user_id !== "string" ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(identityState.user_id)) {
        return reply({ ok: false, error: "INVALID_OR_EXPIRED_AQX_SERVICE_SESSION" }, 401);
      }
      ownerId = identityState.user_id;
    } catch {
      return reply({ ok: false, error: "AQX_IDENTITY_SESSION_VALIDATION_UNAVAILABLE" }, 503);
    }
  } else {
    const identity = createClient(IDENTITY_URL, IDENTITY_PUBLISHABLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { data: identityData, error: identityError } = await identity.auth.getUser(tokenMatch![1]);
    if (identityError || !identityData.user?.id) {
      return reply({ ok: false, error: "INVALID_OR_EXPIRED_AQX_IDENTITY_SESSION" }, 401);
    }
    ownerId = identityData.user.id;
  }

  const serviceKey = getSecretKey();
  if (!serviceKey) return reply({ ok: false, error: "WALLET_SERVER_KEY_NOT_CONFIGURED" }, 503);
  const wallet = createClient(WALLET_URL, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });

  async function rpc(name: string, args: Record<string, unknown>) {
    return await wallet.rpc(name, args);
  }

  async function requireWalletSession(): Promise<{ tokenHash: string } | { error: Response }> {
    const rawToken = req.headers.get("x-aqx-wallet-session") ?? "";
    if (!/^[A-Za-z0-9_-]{40,64}$/.test(rawToken)) {
      return { error: reply({ ok: false, error: "WALLET_SESSION_REQUIRED" }, 401) };
    }
    const tokenHash = await sha256Hex(rawToken);
    const { data, error } = await rpc("aqx_wallet_touch_session_server", {
      p_owner_aqx_user_id: ownerId,
      p_token_hash: tokenHash,
    });
    if (error || data !== true) return { error: reply({ ok: false, error: "INVALID_OR_EXPIRED_WALLET_SESSION" }, 401) };
    return { tokenHash };
  }

  const action = typeof body.action === "string" ? body.action : "";

  if (action === "deposit_fx_quote") {
    let marketQuote: Record<string, unknown>;
    try {
      const marketResponse = await fetch("https://qxycgdtjzlebccrswwwc.supabase.co/functions/v1/aqx-market-fx-quote", {
        method: "GET",
        headers: { "Accept": "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      marketQuote = await marketResponse.json().catch(() => ({}));
      if (!marketResponse.ok || marketQuote?.ok !== true || !(Number(marketQuote.rate_egp_per_usd) > 0)) {
        const { data: cachedFx } = await wallet.schema("wallet_private").from("wallet_fx_rates")
          .select("rate,rate_date,observed_at,source_name")
          .eq("base_currency", "EGP").eq("quote_currency", "USD")
          .order("observed_at", { ascending: false }).limit(1).maybeSingle();
        const cachedAt = cachedFx?.observed_at ? Date.parse(cachedFx.observed_at) : NaN;
        if (!cachedFx || !(Number(cachedFx.rate) > 0) || !Number.isFinite(cachedAt) ||
            Date.now() - cachedAt > 72 * 60 * 60 * 1000) {
          return reply({ ok: false, error: "MARKET_FX_RATE_UNAVAILABLE" }, 503);
        }
        marketQuote = {
          ok: true,
          rate_egp_per_usd: 1 / Number(cachedFx.rate),
          observed_at: cachedFx.observed_at,
          source: cachedFx.source_name || "AQX Market Data cached quote",
        };
      }
    } catch {
      const { data: cachedFx } = await wallet.schema("wallet_private").from("wallet_fx_rates")
        .select("rate,rate_date,observed_at,source_name")
        .eq("base_currency", "EGP").eq("quote_currency", "USD")
        .order("observed_at", { ascending: false }).limit(1).maybeSingle();
      const cachedAt = cachedFx?.observed_at ? Date.parse(cachedFx.observed_at) : NaN;
      if (!cachedFx || !(Number(cachedFx.rate) > 0) || !Number.isFinite(cachedAt) ||
          Date.now() - cachedAt > 72 * 60 * 60 * 1000) {
        return reply({ ok: false, error: "MARKET_FX_SERVICE_UNAVAILABLE" }, 503);
      }
      marketQuote = {
        ok: true,
        rate_egp_per_usd: 1 / Number(cachedFx.rate),
        observed_at: cachedFx.observed_at,
        source: cachedFx.source_name || "AQX Market Data cached quote",
      };
    }
    const egpPerUsd = Number(marketQuote.rate_egp_per_usd);
    const usdPerEgp = 1 / egpPerUsd;
    const observedAt = typeof marketQuote.observed_at === "string" ? marketQuote.observed_at : new Date().toISOString();
    const rateDate = observedAt.slice(0, 10);
    const sourceName = "AQX Market Data · Frankfurter Blended Global Reference Rates";
    const { error: saveFxError } = await wallet.schema("wallet_private").from("wallet_fx_rates").upsert({
      base_currency: "EGP",
      quote_currency: "USD",
      rate: usdPerEgp,
      rate_date: rateDate,
      source_name: sourceName,
      source_url: "https://qxycgdtjzlebccrswwwc.supabase.co/functions/v1/aqx-market-fx-quote",
      observed_at: observedAt,
    }, { onConflict: "base_currency,quote_currency,rate_date,source_name" });
    if (saveFxError) {
      console.error("Wallet FX synchronization failed:", saveFxError.message);
      return reply({ ok: false, error: "WALLET_FX_SYNC_FAILED" }, 503);
    }
    return reply({
      ok: true,
      action,
      data: {
        rate: egpPerUsd,
        inverse_rate: usdPerEgp,
        source: sourceName,
        rate_date: rateDate,
        observed_at: observedAt,
        synchronized: true,
      },
    });
  }

  if (action === "vodafone_cash_deposit") {
    const session = await requireWalletSession();
    if ("error" in session) return session.error;
    if (!tokenMatch?.[1]) return reply({ ok: false, error: "IDENTITY_BEARER_REQUIRED_FOR_DEPOSIT_MATCH" }, 401);
    const senderPhone = typeof body.sender_phone === "string" ? body.sender_phone.replace(/\D/g, "") : "";
    let amountUsd = amountString(body.amount_usd);
    const amountEgp = amountString(body.amount_egp);
    if (!/^01[0125]\d{8}$/.test(senderPhone) || (!amountUsd && !amountEgp)) {
      return reply({ ok: false, error: "INVALID_VODAFONE_DEPOSIT_INPUT" }, 400);
    }
    let { data: fxSettings, error: fxError } = await wallet.rpc("aqx_wallet_get_deposit_settings_public");
    let fxRate = Number(fxSettings?.fx_rate_usd_per_egp);
    let fxObservedAt = fxSettings?.fx_observed_at ? Date.parse(fxSettings.fx_observed_at) : NaN;
    if (fxError || !(fxRate > 0) || !Number.isFinite(fxObservedAt) || Date.now() - fxObservedAt > 72 * 60 * 60 * 1000) {
      // FX lookup is performed server-side as part of deposit processing; it is never a UI prerequisite.
      let quote: Record<string, unknown> = {};
      let quoteSource = "AQX Market Data · Frankfurter";
      let quoteUrl = "https://qxycgdtjzlebccrswwwc.supabase.co/functions/v1/aqx-market-fx-quote";
      try {
        const response = await fetch(quoteUrl, { headers: { "Accept": "application/json" }, cache: "no-store", signal: AbortSignal.timeout(8000) });
        quote = await response.json().catch(() => ({}));
        if (!response.ok || quote?.ok !== true || !(Number(quote.rate_egp_per_usd) > 0)) quote = {};
      } catch { quote = {}; }
      if (!(Number(quote.rate_egp_per_usd) > 0)) {
        try {
          quoteUrl = "https://open.er-api.com/v6/latest/USD";
          const response = await fetch(quoteUrl, { headers: { "Accept": "application/json" }, cache: "no-store", signal: AbortSignal.timeout(8000) });
          const fallback = await response.json().catch(() => ({}));
          const egp = Number(fallback?.rates?.EGP);
          if (response.ok && fallback?.result === "success" && egp > 0) {
            quote = { ok: true, rate_egp_per_usd: egp, observed_at: new Date(Number(fallback.time_last_update_unix) * 1000).toISOString() };
            quoteSource = "AQX Wallet · Open ER-API daily reference";
          }
        } catch { /* use validated cache below */ }
      }
      if (Number(quote.rate_egp_per_usd) > 0) {
        fxRate = 1 / Number(quote.rate_egp_per_usd);
        const observed = typeof quote.observed_at === "string" ? quote.observed_at : new Date().toISOString();
        const saved = await wallet.rpc("aqx_wallet_save_deposit_fx_rate", {
          p_usd_per_egp: fxRate, p_rate_date: observed.slice(0,10), p_source_name: quoteSource,
          p_source_url: quoteUrl, p_observed_at: observed
        });
        if (saved.error) console.error("Deposit FX save failed:", saved.error.message);
      } else {
        return reply({ ok: false, error: "DEPOSIT_FX_RATE_UNAVAILABLE_SERVER_SIDE" }, 503);
      }
    }
    if (amountEgp && Number(amountEgp) < 20) return reply({ ok: false, error: "VODAFONE_DEPOSIT_MINIMUM_20_EGP" }, 400);
    if (amountEgp) amountUsd = (Number(amountEgp) * fxRate).toFixed(2);
    if (!amountUsd) return reply({ ok: false, error: "INVALID_VODAFONE_DEPOSIT_INPUT" }, 400);
    if (!amountEgp && Number(amountUsd) + 0.0000001 < 20 * fxRate) return reply({ ok: false, error: "VODAFONE_DEPOSIT_MINIMUM_20_EGP" }, 400);

    const identityHeaders = {
      "apikey": IDENTITY_PUBLISHABLE_KEY,
      "Authorization": "Bearer " + tokenMatch[1],
      "Content-Type": "application/json",
      "Origin": "https://wallet.alqurmanix.com"
    };
    let verifyResponse: Response;
    try {
      verifyResponse = await fetch(IDENTITY_URL + "/functions/v1/aqx-guardian-ingest", {
        method: "POST", headers: identityHeaders,
        body: JSON.stringify({ action: "verify_vodafone_cash_deposit", sender_phone: senderPhone, amount_usd: Number(amountUsd), fx_rate: fxRate }),
        cache: "no-store", signal: AbortSignal.timeout(12000)
      });
    } catch {
      return reply({ ok: false, error: "VODAFONE_EVENT_VERIFICATION_UNAVAILABLE" }, 503);
    }
    const verification = await verifyResponse.json().catch(() => ({}));
    if (!verifyResponse.ok || verification?.ok !== true || !verification?.event) {
      return reply({ ok: false, error: verification?.error || "VODAFONE_DEPOSIT_NOT_MATCHED" }, verifyResponse.status || 409);
    }
    const event = verification.event;
    const { data: credit, error: creditError } = await rpc("aqx_wallet_credit_vodafone_cash_deposit_server", {
      p_owner_aqx_user_id: ownerId,
      p_provider_event_id: event.id,
      p_transaction_reference: event.transaction_reference,
      p_raw_message_id: event.raw_message_id,
      p_sender_phone: event.sender_phone,
      p_receiver_phone: event.receiver_phone,
      p_source_amount_minor: event.amount_minor,
      p_event_occurred_at: event.occurred_at
    });
    if (creditError || credit?.ok !== true) {
      console.error("Vodafone Cash wallet credit rejected:", creditError?.message || "unknown");
      return reply({ ok: false, error: "VODAFONE_WALLET_CREDIT_FAILED" }, 503);
    }
    try {
      const marked = await fetch(IDENTITY_URL + "/functions/v1/aqx-guardian-ingest", {
        method: "POST", headers: identityHeaders,
        body: JSON.stringify({ action: "mark_vodafone_cash_deposit_posted", event_id: event.id, wallet_transaction_id: credit.transaction_id }),
        cache: "no-store", signal: AbortSignal.timeout(12000)
      });
      const markedData = await marked.json().catch(() => ({}));
      if (!marked.ok || markedData?.ok !== true) {
        return reply({ ok: false, error: "VODAFONE_DEPOSIT_CREDITED_AWAITING_EVENT_SYNC", data: credit }, 503);
      }
    } catch {
      return reply({ ok: false, error: "VODAFONE_DEPOSIT_CREDITED_AWAITING_EVENT_SYNC", data: credit }, 503);
    }
    return reply({ ok: true, action, data: credit });
  }

  if (action === "admin_status") {
    const { data: isAdmin, error: adminCheckError } = await rpc("aqx_wallet_is_admin_server", {
      p_identity_user_id: ownerId,
    });
    if (adminCheckError) return reply({ ok: false, error: "ADMIN_CHECK_UNAVAILABLE" }, 503);
    return reply({ ok: true, action, data: { is_admin: isAdmin === true } });
  }

  if (action === "admin_withdrawals" || action === "admin_resolve_withdrawal") {
    const { data: isAdmin, error: adminCheckError } = await rpc("aqx_wallet_is_admin_server", {
      p_identity_user_id: ownerId,
    });
    if (adminCheckError) return reply({ ok: false, error: "ADMIN_CHECK_UNAVAILABLE" }, 503);
    if (isAdmin !== true) return reply({ ok: false, error: "WALLET_ADMIN_REQUIRED" }, 403);

    if (action === "admin_withdrawals") {
      const allowedStatuses = ["requested", "under_review", "approved", "processing", "paid", "rejected", "cancelled"];
      const status = typeof body.status === "string" ? body.status : null;
      if (status && !allowedStatuses.includes(status)) return reply({ ok: false, error: "INVALID_WITHDRAWAL_STATUS" }, 400);
      const limit = body.limit === undefined ? 50 : Number(body.limit);
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) return reply({ ok: false, error: "INVALID_LIMIT" }, 400);
      let query = wallet.schema("wallet_private").from("wallet_withdrawal_requests")
        .select("id,wallet_id,amount,currency,payout_method,status,review_note,requested_at,processed_at,payout_proof_reference")
        .order("requested_at", { ascending: false })
        .limit(limit);
      if (status) query = query.eq("status", status);
      const { data, error } = await query;
      if (error) return reply({ ok: false, error: "ADMIN_WITHDRAWAL_LIST_FAILED" }, 503);
      return reply({ ok: true, action, data: data ?? [] });
    }

    const requestId = typeof body.request_id === "string" ? body.request_id : "";
    const decision = typeof body.decision === "string" ? body.decision : "";
    const idempotencyKey = typeof body.idempotency_key === "string" ? body.idempotency_key : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId) ||
        !["approve", "processing", "paid", "reject", "cancel"].includes(decision) ||
        idempotencyKey.trim().length < 8 || idempotencyKey.length > 180) {
      return reply({ ok: false, error: "INVALID_ADMIN_WITHDRAWAL_INPUT" }, 400);
    }
    const proof = typeof body.payout_proof_reference === "string" ? body.payout_proof_reference.trim() : null;
    if (decision === "paid" && (!proof || proof.length < 6 || proof.length > 200)) {
      return reply({ ok: false, error: "PAYOUT_PROOF_REFERENCE_REQUIRED" }, 400);
    }
    const { data, error } = await wallet.schema("wallet_private").rpc("resolve_withdrawal", {
      p_actor_aqx_user_id: ownerId,
      p_request_id: requestId,
      p_decision: decision,
      p_review_note: typeof body.review_note === "string" ? body.review_note.slice(0, 500) : null,
      p_idempotency_key: idempotencyKey,
      p_payout_proof_reference: proof,
    });
    if (error) {
      const code = typeof error.message === "string" && error.message.includes("WALLET_ADMIN_REQUIRED")
        ? "WALLET_ADMIN_REQUIRED"
        : (typeof error.code === "string" ? error.code : "WITHDRAWAL_RESOLUTION_REJECTED");
      return reply({ ok: false, error: code, message: "Withdrawal resolution was rejected." }, 400);
    }
    return reply({ ok: true, action, data });
  }


  if (action === "verify_password") {
    if (typeof body.password !== "string" || body.password.length < 1 || body.password.length > 256) {
      return reply({ ok: false, error: "INVALID_PASSWORD_INPUT" }, 400);
    }
    const { data: gate, error: gateError } = await rpc("aqx_wallet_login_check_server", { p_owner_aqx_user_id: ownerId });
    if (gateError) return reply({ ok: false, error: "LOGIN_CHECK_UNAVAILABLE" }, 503);
    if (gate?.allowed === false) return reply({ ok: false, error: "LOGIN_TEMPORARILY_LOCKED", retry_after_seconds: gate.retry_after_seconds }, 429);

    const { data: storedHash, error: hashError } = await rpc("aqx_wallet_password_hash_server", { p_owner_aqx_user_id: ownerId });
    if (hashError) return reply({ ok: false, error: "PASSWORD_LOOKUP_FAILED" }, 503);
    if (typeof storedHash !== "string" || !validArgonHash(storedHash)) {
      return reply({ ok: false, error: "WALLET_PASSWORD_NOT_CONFIGURED" }, 409);
    }

    let verified = false;
    try { verified = await argon2Verify({ password: body.password, hash: storedHash }); } catch { verified = false; }
    if (!verified) {
      await rpc("aqx_wallet_login_failure_server", { p_owner_aqx_user_id: ownerId });
      return reply({ ok: false, error: "INVALID_WALLET_PASSWORD" }, 401);
    }

    const { error: resetError } = await rpc("aqx_wallet_login_success_server", { p_owner_aqx_user_id: ownerId });
    if (resetError) return reply({ ok: false, error: "LOGIN_STATE_UPDATE_FAILED" }, 503);

    const sessionToken = randomSessionToken();
    const tokenHash = await sha256Hex(sessionToken);
    const { data: sessionId, error: sessionError } = await rpc("aqx_wallet_create_session_server", {
      p_owner_aqx_user_id: ownerId,
      p_token_hash: tokenHash,
      p_device_fingerprint_hash: isHash(body.device_fingerprint_hash) ? body.device_fingerprint_hash : null,
      p_ip_prefix: null,
    });
    if (sessionError || !sessionId) return reply({ ok: false, error: "WALLET_SESSION_CREATION_FAILED" }, 503);
    return reply({ ok: true, action, data: { session_id: sessionId, session_token: sessionToken, expires_in: 86400 } });
  }

  let rpcName = "";
  let rpcArgs: Record<string, unknown> = {};
  let sensitive = false;

  switch (action) {
    case "bootstrap":
      rpcName = "aqx_wallet_bootstrap_server";
      rpcArgs = { p_owner_aqx_user_id: ownerId };
      break;
    case "snapshot":
      rpcName = "aqx_wallet_snapshot_server";
      rpcArgs = { p_owner_aqx_user_id: ownerId };
      break;
    case "statement": {
      sensitive = true;
      const limit = body.limit === undefined ? 50 : Number(body.limit);
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) return reply({ ok: false, error: "INVALID_LIMIT" }, 400);
      let before: string | null = null;
      if (body.before !== undefined && body.before !== null) {
        if (typeof body.before !== "string" || !Number.isFinite(Date.parse(body.before))) return reply({ ok: false, error: "INVALID_CURSOR" }, 400);
        before = body.before;
      }
      rpcName = "aqx_wallet_statement_server";
      rpcArgs = { p_owner_aqx_user_id: ownerId, p_limit: limit, p_before: before };
      break;
    }
    case "transfer": {
      sensitive = true;
      const amount = amountString(body.amount);
      if (!amount || typeof body.recipient_wallet_code !== "string" || typeof body.idempotency_key !== "string") {
        return reply({ ok: false, error: "INVALID_TRANSFER_INPUT" }, 400);
      }
      rpcName = "aqx_wallet_transfer_server";
      rpcArgs = {
        p_owner_aqx_user_id: ownerId,
        p_recipient_wallet_code: body.recipient_wallet_code,
        p_amount: amount,
        p_idempotency_key: body.idempotency_key,
        p_note: typeof body.note === "string" ? body.note.slice(0, 240) : null,
      };
      break;
    }
    case "withdrawal_methods":
      rpcName = "aqx_wallet_withdrawal_methods_server";
      rpcArgs = {};
      break;
    case "request_withdrawal": {
      sensitive = true;
      const amount = amountString(body.amount);
      if (!amount || typeof body.idempotency_key !== "string" ||
          typeof body.payout_method !== "string" || typeof body.destination !== "string" ||
          body.destination.trim().length < 3 || body.destination.length > 1024) {
        return reply({ ok: false, error: "INVALID_WITHDRAWAL_INPUT" }, 400);
      }
      const encryptedDestination = await encryptDestination(ownerId, body.payout_method, body.destination);
      const fingerprint = await destinationFingerprint(ownerId, body.payout_method, body.destination);
      if (!encryptedDestination || !fingerprint) return reply({ ok: false, error: "PAYOUT_ENCRYPTION_NOT_CONFIGURED" }, 503);
      rpcName = "aqx_wallet_request_withdrawal_server";
      rpcArgs = {
        p_owner_aqx_user_id: ownerId,
        p_idempotency_key: body.idempotency_key,
        p_amount: amount,
        p_payout_method: body.payout_method,
        p_destination_ciphertext: encryptedDestination,
        p_destination_fingerprint: fingerprint,
      };
      break;
    }
    case "issue_challenge":
      if (!isHash(body.token_hash) || !isHash(body.answer_hash)) return reply({ ok: false, error: "INVALID_CHALLENGE_INPUT" }, 400);
      rpcName = "aqx_wallet_issue_challenge_server";
      rpcArgs = { p_owner_aqx_user_id: ownerId, p_token_hash: body.token_hash, p_answer_hash: body.answer_hash };
      break;
    case "consume_challenge":
      if (!isHash(body.token_hash) || !isHash(body.answer_hash)) return reply({ ok: false, error: "INVALID_CHALLENGE_INPUT" }, 400);
      rpcName = "aqx_wallet_consume_challenge_server";
      rpcArgs = { p_owner_aqx_user_id: ownerId, p_token_hash: body.token_hash, p_answer_hash: body.answer_hash };
      break;
    case "set_password":
        if (!validArgonHash(body.argon2id_hash)) return reply({ ok: false, error: "INVALID_ARGON2ID_HASH_PARAMETERS" }, 400);
      rpcName = "aqx_wallet_set_password_server";
      rpcArgs = { p_owner_aqx_user_id: ownerId, p_argon2id_hash: body.argon2id_hash };
      break;
    case "revoke_session": {
      const session = await requireWalletSession();
      if ("error" in session) return session.error;
      rpcName = "aqx_wallet_revoke_session_server";
      rpcArgs = { p_owner_aqx_user_id: ownerId, p_token_hash: session.tokenHash };
      break;
    }
    default:
      return reply({ ok: false, error: "UNKNOWN_ACTION" }, 400);
  }

  if (sensitive) {
    const session = await requireWalletSession();
    if ("error" in session) return session.error;
  }

  const { data, error } = await rpc(rpcName, rpcArgs);
  if (error) {
    const code = typeof error.code === "string" ? error.code : "WALLET_OPERATION_REJECTED";
    return reply({ ok: false, error: code, message: "Wallet operation was rejected." }, 400);
  }
  return reply({ ok: true, action, data });
});