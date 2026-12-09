"use strict";
window.AQX_WALLET_LIVE = true;

(() => {
  const API = "https://mdruncdwyinpokevymgf.supabase.co/functions/v1/aqx-wallet-gateway";
  const WALLET_KEY = "sb_publishable_8oPh-5oMzpRl3EL-mHqrHQ_BhBvN2mM";
  const DASHBOARD = "https://id.alqurmanix.com/dashboard-aqx.html";
  const SERVICE_KEY = "aqx_wallet_service_session";
  const $ = (selector) => document.querySelector(selector);
  let serviceToken = sessionStorage.getItem(SERVICE_KEY) || "";
  let walletToken = sessionStorage.getItem("aqx_wallet_session_token") || "";
  let challenge = null;
  let walletProfile = null;
  let walletSummary = null;
  let walletHistory = [];
  let providerRoutes = [];
  let walletChart = [];
  let walletHistoryUnavailable = false;
  let walletChartUnavailable = false;
  let expiryTimer = 0;
  // The central dashboard redirects here with a one-time fragment handoff.
  // Consume it immediately and remove it from the address bar.
  try {
    const incomingServiceToken = new URLSearchParams(window.location.hash.slice(1)).get("aqx_service_session") || "";
    if (/^[A-Za-z0-9_-]{40,64}$/.test(incomingServiceToken)) {
      serviceToken = incomingServiceToken;
      sessionStorage.setItem(SERVICE_KEY, serviceToken);
      window.history.replaceState(null, document.title, window.location.pathname + window.location.search);
    }
  } catch { /* invalid or unavailable fragment; normal session checks will explain */ }


  const labels = {
    dep: ["إيداع أموال", "⬇️"],
    wd: ["سحب أموال", "⬆️"],
    rw: ["مكافأة", "⭐"],
    tr: ["تحويل أموال", "🔁"]
  };

  function showScreen(id) {
    ["gate", "create", "login", "app"].forEach((name) => {
      const node = document.getElementById(name);
      if (node) node.classList.toggle("hide", name !== id);
    });
    window.scrollTo(0, 0);
  }

  function showMessage(selector, text) {
    const node = $(selector);
    if (node) node.textContent = text;
  }

  function goDashboard() {
    sessionStorage.removeItem(SERVICE_KEY);
    sessionStorage.removeItem("aqx_wallet_session_token");
    walletToken = "";
    window.location.replace(DASHBOARD);
  }

  async function closeWalletSession() {
    try { await api("logout"); } catch {}
    sessionStorage.removeItem(SERVICE_KEY);
    window.location.replace(DASHBOARD);
  }

  let identityHandoffResolve;
  const identityHandoffReady = new Promise(resolve => { identityHandoffResolve = resolve; });
  window.addEventListener("message", event => {
    if (event.origin !== "https://id.alqurmanix.com" || event.source !== window.opener) return;
    const data = event.data;
    if (!data || data.type !== "AQX_WALLET_IDENTITY_HANDOFF" ||
        typeof data.access_token !== "string" || data.access_token.split(".").length !== 3 ||
        typeof data.aqx_session_token !== "string" || data.aqx_session_token.length < 20) return;
    sessionStorage.setItem("aqx_identity_access_token", data.access_token);
    sessionStorage.setItem("aqx_session_token", data.aqx_session_token);
    if (typeof data.aqx_session_id === "string") sessionStorage.setItem("aqx_session_id", data.aqx_session_id);
    identityHandoffResolve(true);
    window.opener.postMessage({ type: "AQX_WALLET_HANDOFF_ACK", nonce: data.nonce }, "https://id.alqurmanix.com");
  });
  if (window.opener) window.opener.postMessage({ type: "AQX_WALLET_READY" }, "https://id.alqurmanix.com");

  function identityJwt() {
    const token = sessionStorage.getItem("aqx_identity_access_token") || "";
    return token.split(".").length === 3 ? token : "";
  }

  let argon2ModulePromise;
  async function createArgon2idHash(password) {
    argon2ModulePromise ||= import("https://esm.sh/hash-wasm@4.13.0");
    const { argon2id } = await argon2ModulePromise;
    const salt = crypto.getRandomValues(new Uint8Array(16));
    return await argon2id({
      password, salt, parallelism: 1, iterations: 3,
      memorySize: 19456, hashLength: 32, outputType: "encoded"
    });
  }

  async function api(action, extra = {}) {
    if (action === "challenge") {
      const a = crypto.getRandomValues(new Uint8Array(1))[0] % 8 + 2;
      const b = crypto.getRandomValues(new Uint8Array(1))[0] % 8 + 2;
      const answer = String(a + b);
      const token = crypto.randomUUID();
      challenge = { token, answer, issued: Date.now() };
      return { ok: true, question: a + " + " + b + " = ؟", token, answer };
    }

    let jwt = identityJwt();
    let identitySession = sessionStorage.getItem("aqx_session_token") || "";
    if ((!jwt || !identitySession) && window.opener) {
      await Promise.race([identityHandoffReady, new Promise(resolve => setTimeout(resolve, 8000))]);
      jwt = identityJwt();
      identitySession = sessionStorage.getItem("aqx_session_token") || "";
    }
    if (!serviceToken && (!jwt || !identitySession)) {
      const error = new Error("aqx_identity_session_required");
      error.status = 401;
      throw error;
    }

    let gatewayAction = action;
    let payload = { ...extra };
    if (action === "profile") gatewayAction = "bootstrap";
    else if (action === "summary") gatewayAction = "snapshot";
    else if (action === "history") {
      gatewayAction = "statement";
      payload = { limit: Number(extra.limit || 50) };
    } else if (action === "routes") gatewayAction = "withdrawal_methods";
    else if (action === "fx_quote" || action === "chart") {
      return { ok: true, data: action === "chart" ? { points: [] } : { rate: 0 } };
    } else if (action === "login") {
      gatewayAction = "verify_password";
      payload = { password: extra.password, captcha_token: extra.captcha_token, device_fingerprint_hash: extra.device_fingerprint_hash };
    } else if (action === "set_password") {
      gatewayAction = "set_password";
      payload = { argon2id_hash: await createArgon2idHash(extra.password || ""), captcha_token: extra.captcha_token };
    } else if (action === "transfer") {
      gatewayAction = "transfer";
      payload = {
        recipient_wallet_code: extra.recipient_wallet_number,
        amount: extra.amount,
        idempotency_key: extra.idempotency_key,
        note: extra.note || null
      };
    } else if (action === "logout") {
      gatewayAction = "revoke_session";
      payload = {};
    }

    const response = await fetch(API, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": WALLET_KEY,
        ...(serviceToken ? { "x-aqx-service-session": serviceToken } : {
          "Authorization": "Bearer " + jwt,
          "x-aqx-session": identitySession
        }),
        ...(walletToken ? { "x-aqx-wallet-session": walletToken } : {})
      },
      body: JSON.stringify({ action: gatewayAction, ...payload }),
      cache: "no-store",
      credentials: "omit"
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.ok !== true) {
      const error = new Error(result.error || "wallet_service_unavailable");
      error.status = response.status;
      throw error;
    }

    if (action === "profile") {
      const s = result.data || {};
      return {
        ok: true, wallet_exists: !!s.wallet_id,
        wallet_status: s.status || "unavailable",
        password_set: s.has_password === true,
        wallet_number: s.wallet_code || "",
        wallet_currency: s.currency || "USD"
      };
    }
    if (action === "set_password" || action === "login") {
      if (action === "set_password") {
        return { password_created: true };
      }
      const session = result.data || {};
      walletToken = session.session_token || "";
      if (!walletToken) throw new Error("wallet_session_creation_failed");
      sessionStorage.setItem("aqx_wallet_session_token", walletToken);
      return { wallet_session_token: walletToken };
    }
    if (action === "summary") {
      const s = result.data || {};
      return {
        ok: true,
        data: {
          wallet_number: s.wallet_code || "",
          status: s.status || "unavailable",
          accounts: [{
            currency: s.currency || "USD",
            scope: "central",
            status: s.status,
            balance: s.available_balance == null ? null : Number(s.available_balance)
          }],
          metrics: { transactions: null, pending: null, deposits: null, withdrawals: null }
        }
      };
    }
    if (action === "history") {
      const rows = Array.isArray(result.data) ? result.data : [];
      return { ok: true, data: rows.map(row => ({
        transaction_id: row.transaction_id,
        transaction_type: row.transaction_type,
        direction: row.direction,
        entry_type: row.direction === "debit" ? "debit" : "credit",
        amount: row.amount,
        currency: row.currency,
        status: row.status,
        created_at: row.created_at,
        source_entity: row.description || ""
      })) };
    }
    if (action === "routes") {
      const methods = Array.isArray(result.data) ? result.data : [];
      return { ok: true, data: [{ provider_code: "aqx_internal", enabled: true }, ...methods.map(m => ({ provider_code: m.method, enabled: m.enabled === true }))] };
    }
    if (action === "transfer") return { ok: true, data: result.data || {} };
    if (action === "logout") {
      walletToken = "";
      sessionStorage.removeItem("aqx_wallet_session_token");
      return { ok: true, data: result.data || {} };
    }
    return result;
  }

  function explain(error) {
    const map = {
      aqx_identity_session_invalid: "جلسة AQX غير صالحة أو انتهت. ارجع إلى لوحة التحكم وافتح المحفظة من بند محفظتي.",
      aqx_identity_session_required: "افتح المحفظة من لوحة AQX بعد تسجيل الدخول.",
      INVALID_OR_EXPIRED_AQX_IDENTITY_SESSION: "انتهت جلسة حساب AQX. سجّل الدخول من جديد.",
      WALLET_PASSWORD_NOT_CONFIGURED: "لم يتم إنشاء كلمة مرور المحفظة بعد.",
      INVALID_WALLET_PASSWORD: "كلمة مرور المحفظة غير صحيحة.",
      LOGIN_TEMPORARILY_LOCKED: "تم إيقاف محاولات الدخول مؤقتًا لحماية المحفظة.",
      WALLET_SESSION_REQUIRED: "انتهت جلسة المحفظة. سجّل الدخول مجددًا.",
      INVALID_OR_EXPIRED_WALLET_SESSION: "انتهت جلسة المحفظة. سجّل الدخول مجددًا.",
      PAYOUT_ENCRYPTION_NOT_CONFIGURED: "السحب متوقف مؤقتًا حتى إعداد تشفير بيانات الاستلام.",
      wallet_not_found: "لم يتم العثور على المحفظة المرتبطة بحسابك. تواصل مع دعم AQX.",
      wallet_unavailable: "المحفظة غير متاحة حاليًا.",
      wallet_password_already_set: "تم إنشاء كلمة مرور المحفظة من قبل.",
      wallet_password_not_set: "لم يتم إنشاء كلمة مرور المحفظة بعد.",
      invalid_password: "كلمة مرور المحفظة غير صحيحة.",
      temporarily_locked: "تم إيقاف محاولات الدخول مؤقتًا بعد تكرار كلمات مرور غير صحيحة. حاول بعد 15 دقيقة.",
      wallet_session_expired: "انتهت جلسة المحفظة بعد 10 دقائق من عدم النشاط. سجّل الدخول مجددًا.",
      wallet_session_creation_failed: "تعذر إنشاء جلسة المحفظة الآمنة. حاول مرة أخرى.",
      password_policy_or_confirmation_failed: "كلمة المرور يجب أن تكون 8 أحرف على الأقل، وتحتوي على حرف كبير وصغير ورقم ورمز، دون مسافات، مع تطابق التأكيد.",
      bot_check_failed: "تعذر إكمال التحقق الأمني. حاول مرة أخرى.",
      CAPTCHA_PROVIDER_UNAVAILABLE: "تعذر تشغيل الحماية الأمنية الآن. لم يتم السماح بالدخول دون التحقق.",
      CAPTCHA_PROVIDER_TIMEOUT: "انتهت مهلة التحقق الأمني. حاول مرة أخرى.",
      CAPTCHA_TOKEN_EXPIRED: "انتهت صلاحية التحقق الأمني. حاول مرة أخرى.",
      insufficient_wallet_balance: "الرصيد غير كافٍ لإتمام التحويل.",
      invalid_recipient_wallet: "رقم محفظة المستلم غير صحيح. الصيغة المطلوبة AQXW- متبوعة بـ16 حرفًا أو رقمًا.",
      recipient_wallet_unavailable: "محفظة المستلم غير متاحة.",
      self_transfer_not_allowed: "لا يمكن التحويل إلى محفظتك نفسها.",
      wallet_unavailable: "محفظتك غير مفعّلة أو غير متاحة للتحويل.",
      invalid_transfer_amount: "المبلغ يجب أن يكون بالدولار وبحد أقصى منزلتين عشريتين.",
      idempotency_conflict: "رقم العملية مستخدم مسبقًا بمبلغ مختلف. لم يتم تكرار التحويل.",
      transfer_requires_manual_review: "العملية السابقة تحتاج مراجعة آمنة. لا تعاود إرسالها الآن.",
      invalid_idempotency_key: "تعذر تأكيد رقم العملية. أعد المحاولة."
    };
    return map[error.message] || "تعذر إتمام العملية حاليًا. حاول مرة أخرى من لوحة التحكم.";
  }

  let captchaWidgetId = null;
  let captchaReady = false;
  let captchaPending = null;
  let captchaScriptPromise = null;

  async function ensureInvisibleCaptcha() {
    if (captchaReady && captchaWidgetId !== null) return;
    if (!window.turnstile) {
      captchaScriptPromise ||= new Promise((resolve, reject) => {
        const existing = document.querySelector('script[src*="challenges.cloudflare.com/turnstile"]');
        if (existing) {
          existing.addEventListener("load", resolve, { once: true });
          existing.addEventListener("error", () => reject(new Error("CAPTCHA_PROVIDER_UNAVAILABLE")), { once: true });
          if (window.turnstile) resolve();
          return;
        }
        const script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&hl=ar";
        script.async = true; script.defer = true;
        script.onload = resolve;
        script.onerror = () => reject(new Error("CAPTCHA_PROVIDER_UNAVAILABLE"));
        document.head.appendChild(script);
      });
      await captchaScriptPromise;
    }
    if (!window.turnstile) throw new Error("CAPTCHA_PROVIDER_UNAVAILABLE");
    let host = document.getElementById("aqx-invisible-security-check");
    if (!host) {
      host = document.createElement("div");
      host.id = "aqx-invisible-security-check";
      host.setAttribute("aria-hidden", "true");
      host.style.cssText = "position:fixed;left:-10000px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none";
      document.body.appendChild(host);
    }
    captchaWidgetId = window.turnstile.render(host, {
      sitekey: "0x4AAAAAAF3T0LhduY-AjZNc", size: "invisible", appearance: "interaction-only",
      callback: (token) => { const p = captchaPending; captchaPending = null; if (p) p.resolve({ captcha_token: token }); },
      "expired-callback": () => { const p = captchaPending; captchaPending = null; if (p) p.reject(new Error("CAPTCHA_TOKEN_EXPIRED")); },
      "error-callback": () => { const p = captchaPending; captchaPending = null; if (p) p.reject(new Error("CAPTCHA_PROVIDER_UNAVAILABLE")); }
    });
    captchaReady = true;
    ["p1","p2"].forEach(id => $("#" + id)?.addEventListener("input", updateCreateButton));
    $("#lp")?.addEventListener("input", updateLoginButton);
    updateCreateButton(); updateLoginButton();
  }

  async function getCaptchaProof() {
    await ensureInvisibleCaptcha();
    if (captchaPending) throw new Error("CAPTCHA_CHECK_ALREADY_RUNNING");
    try { window.turnstile.reset(captchaWidgetId); } catch {}
    return await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => { if (!captchaPending) return; captchaPending = null; reject(new Error("CAPTCHA_PROVIDER_TIMEOUT")); }, 20000);
      captchaPending = {
        resolve: (proof) => { clearTimeout(timeout); resolve(proof); },
        reject: (error) => { clearTimeout(timeout); reject(error); }
      };
      try { window.turnstile.execute(captchaWidgetId); }
      catch { clearTimeout(timeout); captchaPending = null; reject(new Error("CAPTCHA_PROVIDER_UNAVAILABLE")); }
    });
  }

  function updateCreateButton() {
    const button = $("#mk"), password = $("#p1")?.value || "", confirm = $("#p2")?.value || "";
    const strong = password.length >= 8 && /[a-z]/.test(password) && /[A-Z]/.test(password) && /[0-9]/.test(password) && /[^A-Za-z0-9]/.test(password) && !/\s/.test(password);
    if (button) button.disabled = !(captchaReady && strong && password === confirm);
  }

  function updateLoginButton() {
    const button = $("#go"), password = $("#lp")?.value || "";
    if (button) button.disabled = !(captchaReady && password.length >= 8);
  }

  async function loadProfile() {
    const data = await api("profile");
    walletProfile = data;
    if (!data.wallet_exists || data.wallet_status !== "active") {
      showScreen("gate");
      showMessage("#gP", "المحفظة غير موجودة أو غير مفعلة لهذا الحساب. إنشاء المحفظة يتم تلقائيًا مع إنشاء حساب AQX.");
      return;
    }
    if (data.password_set) {
      showScreen("login");
      try { await ensureInvisibleCaptcha(); }
      catch { showMessage("#e2", "تعذر تشغيل الحماية الأمنية. حاول مرة أخرى لاحقًا."); }
      return;
    }
    showScreen("create");
    try { await ensureInvisibleCaptcha(); }
    catch { showMessage("#e1", "تعذر تشغيل الحماية الأمنية. حاول مرة أخرى لاحقًا."); }
  }

  async function createPassword() {
    const button = $("#mk");
    try {
      const proof = await getCaptchaProof();
      const password = $("#p1")?.value || "";
      const confirm = $("#p2")?.value || "";
      if (password.length < 8 || password !== confirm || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password) || /\s/.test(password)) throw new Error("password_policy_or_confirmation_failed");
      if (button) button.disabled = true;
      const result = await api("set_password", {
        ...proof,
        password,
        confirm_password: confirm,
        captcha_token: proof.captcha_token,
        honeypot: $("#hp1")?.value || ""
      });
      if (result.password_created !== true) throw new Error("password_creation_failed");
      if ($("#p1")) $("#p1").value = "";
      if ($("#p2")) $("#p2").value = "";
      showScreen("login");
      showMessage("#e2", "تم إنشاء كلمة المرور. يمكنك تسجيل الدخول الآن.");
      return;
    } catch (error) {
      showMessage("#e1", explain(error));
      try { window.turnstile?.reset(captchaWidgetId); } catch {}
      updateCreateButton();
    }
  }

  async function loginWallet() {
    const button = $("#go");
    try {
      const proof = await getCaptchaProof();
      const password = $("#lp")?.value || "";
      if (password.length < 8) throw new Error("invalid_password");
      if (button) button.disabled = true;
      const result = await api("login", {
        ...proof,
        password,
        captcha_token: proof.captcha_token,
        honeypot: $("#hp2")?.value || ""
      });
      if (typeof result.wallet_session_token !== "string") throw new Error("wallet_session_creation_failed");
      walletToken = result.wallet_session_token;
      sessionStorage.setItem("aqx_wallet_session_token", walletToken);
      if ($("#lp")) $("#lp").value = "";
      await fetchWalletData();
      showApp();
    } catch (error) {
      showMessage("#e2", explain(error));
      if ($("#lp")) $("#lp").value = "";
      try { window.turnstile?.reset(captchaWidgetId); } catch {}
      updateLoginButton();
    }
  }

  function mapHistory(rows) {
    return (Array.isArray(rows) ? rows : []).map((row) => {
      const direction = String(row.direction || "").toLowerCase();
      const source = String(row.source_entity || "").toLowerCase();
      const amount = Math.abs(Number(row.amount || 0));
      const entryType = String(row.entry_type || "").toLowerCase();
      let kind = "tr";
      let signed = ["debit", "hold"].includes(entryType) ? -amount :
        ["credit", "release"].includes(entryType) ? amount :
        ["debit", "transfer_out", "withdrawal"].includes(direction) ? -amount : amount;
      if (source.includes("reward") || direction.includes("reward")) kind = "rw";
      else if (direction.includes("withdraw")) kind = "wd";
      else if (direction.includes("deposit")) kind = "dep";
      else if (direction.includes("transfer") || row.provider === "aqx_internal") kind = "tr";
      const date = new Date(row.created_at);
      const stamp = Number.isNaN(date.getTime()) ? "" :
        date.toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" });
      return { kind, amount: signed, stamp, status: row.status || "posted", source: row.source_entity || "", createdAt: row.created_at, provider: row.provider || "" };
    });
  }

  async function fetchWalletData() {
    const results = await Promise.allSettled([
      api("summary"),
      api("history", { limit: 50 }),
      api("routes"),
      api("fx_quote", { quote_currency: "EGP" }),
      api("chart", { period: "weekly" })
    ]);
    if (results[0].status !== "fulfilled") throw results[0].reason;
    const [sum, history, routes, fx, chart] = results.map((item) =>
      item.status === "fulfilled" ? item.value : null
    );
    walletSummary = sum.data || {};
    walletHistoryUnavailable = !history;
    walletHistory = mapHistory(history?.data || []);
    providerRoutes = Array.isArray(routes?.data) ? routes.data : [];
    walletSummary.display_rate = Number(fx?.data?.rate || 0);
    walletChartUnavailable = !chart;
    walletChart = Array.isArray(chart?.data?.points) ? chart.data.points : [];
  }

  function renderWallet() {
    const accounts = Array.isArray(walletSummary?.accounts) ? walletSummary.accounts : [];
    const account = accounts.find((item) => item.currency === "USD" && item.scope === "central") || accounts[0];
    const balance = account?.balance == null ? null : Number(account.balance);
    if ($("#bal")) $("#bal").textContent = balance == null || !Number.isFinite(balance)
      ? "—" : new Intl.NumberFormat("en-US", {
        style: "currency", currency: "USD"
      }).format(balance);
    if ($("#loc")) {
      const rate = Number(walletSummary?.display_rate || 0);
      $("#loc").textContent = rate > 0 && balance != null && Number.isFinite(balance)
        ? "≈ " + new Intl.NumberFormat("ar-EG", { maximumFractionDigits: 2 }).format(balance * rate) + " EGP"
        : "≈ —";
    }
    if ($("#ntx")) $("#ntx").textContent = walletSummary?.metrics?.transactions == null
      ? "—" : String(walletSummary.metrics.transactions);

    const tbody = $("#txs");
    if (tbody) {
      tbody.replaceChildren();
      walletHistory.slice(0, 6).forEach((item) => {
        const row = document.createElement("tr");
        const date = document.createElement("td");
        const type = document.createElement("td");
        const amount = document.createElement("td");
        const status = document.createElement("td");
        date.textContent = item.stamp;
        type.textContent = (labels[item.kind] || labels.tr).join(" ");
        amount.textContent = (item.amount >= 0 ? "+" : "−") +
          " " + new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Math.abs(item.amount));
        const badge = document.createElement("span");
        badge.className = "ok2";
        badge.textContent = item.status === "posted" ? "مكتمل" : item.status;
        status.append(badge);
        row.append(date, type, amount, status);
        tbody.append(row);
      });
    }

    const statCells = document.querySelectorAll(".r4 .st");
    if (statCells[0]?.querySelector(".pill")) {
      statCells[0].querySelector(".pill").textContent = walletSummary.status === "active" ? "مفعلة" : "موقوفة";
    }
    const metrics = walletSummary?.metrics || {};
    const rewardTotal = walletHistory.filter((item) => item.kind === "rw" && item.amount > 0)
      .reduce((total, item) => total + item.amount, 0);
    if (statCells[1]) {
      if (statCells[1].querySelector("b")) statCells[1].querySelector("b").textContent =
        new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(rewardTotal);
    }
    if (statCells[2]?.querySelector("b")) statCells[2].querySelector("b").textContent =
      metrics.transactions == null ? "—" : String(metrics.transactions);
    if (statCells[3]?.querySelector("b")) statCells[3].querySelector("b").textContent =
      metrics.pending == null ? "—" :
      new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(metrics.pending));
    renderWalletChart();
    const title = $(".un b");
    if (title && walletSummary.wallet_number) title.textContent = "محفظة AQX · " + walletSummary.wallet_number;
    if ($("#uname")) $("#uname").textContent = walletSummary.wallet_name || "محفظتك";
  }

  function renderWalletChart() {
    let panel = document.getElementById("aqx-wallet-live-chart");
    if (!panel) {
      panel = document.createElement("section");
      panel.id = "aqx-wallet-live-chart";
      panel.style.cssText = "margin:18px 0;padding:20px;border:1px solid rgba(211,177,93,.35);border-radius:20px;background:linear-gradient(145deg,#101e49,#091638);color:#f7f2e5;box-shadow:0 18px 45px rgba(7,20,55,.18)";
      const heading = document.createElement("div");
      heading.style.cssText = "display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px";
      const title = document.createElement("strong"); title.textContent = "حركة رصيد المحفظة";
      title.style.cssText = "font-size:16px;color:#f0d58c";
      const period = document.createElement("span"); period.textContent = "آخر 7 أيام · USD";
      period.style.cssText = "font-size:11px;color:#c4cce0";
      heading.append(title, period);
      const graph = document.createElement("div"); graph.id = "aqx-wallet-chart-plot";
      graph.style.cssText = "height:150px;position:relative;width:100%";
      const footer = document.createElement("div");
      footer.textContent = "البيانات مستمدة من دفتر الأستاذ المالي للمحفظة.";
      footer.style.cssText = "margin-top:10px;font-size:11px;color:#aeb9d2";
      panel.append(heading, graph, footer);
      const anchor = document.querySelector("#adTop") || document.querySelector(".r4");
      if (anchor?.parentNode) anchor.parentNode.insertBefore(panel, anchor.nextSibling);
      else document.querySelector("#app main")?.prepend(panel);
    }
    const plot = document.getElementById("aqx-wallet-chart-plot");
    if (!plot) return;
    plot.replaceChildren();
    const points = Array.isArray(walletChart) ? walletChart : [];
    if (!points.length) {
      const empty = document.createElement("div");
      empty.textContent = walletChartUnavailable
        ? "تعذر تحميل بيانات الرسم البياني الآن."
        : "لا توجد حركة مالية مسجلة خلال الفترة المحددة.";
      empty.style.cssText = "height:100%;display:grid;place-items:center;color:#c4cce0;font-size:13px";
      plot.append(empty); return;
    }
    const values = points.map((point) => Number(point.amount || 0));
    const min = Math.min(0, ...values), max = Math.max(1, ...values);
    const width = Math.max(plot.clientWidth || 280, 280), height = 142, pad = 12;
    const coords = values.map((value, index) => [
      pad + (points.length < 2 ? 0 : index * (width - pad * 2) / (points.length - 1)),
      height - pad - ((value - min) / (max - min || 1)) * (height - pad * 2)
    ]);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 " + width + " " + height);
    svg.setAttribute("preserveAspectRatio", "none");
    svg.style.cssText = "width:100%;height:142px;overflow:visible";
    const poly = document.createElementNS(svg.namespaceURI, "polyline");
    poly.setAttribute("points", coords.map((p) => p.join(",")).join(" "));
    poly.setAttribute("fill", "none"); poly.setAttribute("stroke", "#e2c477");
    poly.setAttribute("stroke-width", "3"); poly.setAttribute("stroke-linecap", "round");
    poly.setAttribute("stroke-linejoin", "round"); svg.append(poly);
    coords.forEach(([x,y]) => {
      const dot = document.createElementNS(svg.namespaceURI, "circle");
      dot.setAttribute("cx", x); dot.setAttribute("cy", y); dot.setAttribute("r", "3.5");
      dot.setAttribute("fill", "#f5d98d"); svg.append(dot);
    });
    plot.append(svg);
  }

  function showApp() {
    showScreen("app");
    renderWallet();
    resetWalletIdleTimer();
  }

  function resetWalletIdleTimer() {
    clearTimeout(expiryTimer);
    expiryTimer = setTimeout(() => closeWalletSession(), 10 * 60 * 1000);
  }

  let lastWalletTouch = 0;
  let walletTouchBusy = false;
  async function touchWalletSession() {
    resetWalletIdleTimer();
    if (!walletToken) return;
    if (walletTouchBusy || Date.now() - lastWalletTouch < 4 * 60 * 1000) return;
    walletTouchBusy = true;
    try {
      await api("history", { limit: 1 });
      lastWalletTouch = Date.now();
    } catch (error) {
      if (["WALLET_SESSION_REQUIRED", "INVALID_OR_EXPIRED_WALLET_SESSION"].includes(error.message)) {
        await closeWalletSession();
      }
    } finally {
      walletTouchBusy = false;
    }
  }

  ["pointerdown", "keydown", "touchstart", "scroll"].forEach(name => {
    document.addEventListener(name, touchWalletSession, { passive: true });
  });

  function makeModal(title, bodyText) {
    if (!document.getElementById("aqx-vault-modal-style")) {
      const style = document.createElement("style");
      style.id = "aqx-vault-modal-style";
      style.textContent = `
        .mv.aqx-vault-modal{background:rgba(5,12,36,.76);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);padding:20px;z-index:500;animation:aqxVaultFade .22s ease}
        .mb.aqx-vault-panel{position:relative;isolation:isolate;overflow:auto;text-align:right;direction:rtl;width:min(100%,480px);max-height:min(88dvh,760px);padding:30px 26px 24px;border:1px solid rgba(211,177,93,.65);border-radius:26px;background:radial-gradient(ellipse at 100% 0,rgba(211,177,93,.13),transparent 42%),linear-gradient(155deg,#101e49 0%,#091638 58%,#101b3d 100%);box-shadow:0 34px 100px rgba(0,0,0,.48),inset 0 1px 0 rgba(255,255,255,.12);color:#f7f2e5;animation:aqxVaultRise .3s cubic-bezier(.2,.8,.2,1)}
        .aqx-vault-panel:before{content:"";position:absolute;z-index:-1;inset:8px;border:1px solid rgba(211,177,93,.18);border-radius:19px;pointer-events:none}
        .aqx-vault-head{display:flex;align-items:center;gap:13px;margin:0 0 20px;padding:0 0 17px;border-bottom:1px solid rgba(211,177,93,.22)}
        .aqx-vault-mark{flex:0 0 46px;width:46px;height:46px;display:grid;place-items:center;border-radius:15px;background:linear-gradient(145deg,#f0d58c,#b98732);color:#101b3d;font:900 17px Arial;box-shadow:0 8px 24px rgba(194,151,58,.22)}
        .aqx-vault-heading{min-width:0;flex:1}
        .aqx-vault-kicker{display:block;margin-bottom:3px;color:#d6b96e;font:700 10px/1.5 Arial,sans-serif;letter-spacing:2px;text-transform:uppercase}
        .aqx-vault-panel h2{margin:0;color:#fff8e8;font-size:19px;font-weight:900;line-height:1.5}
        .aqx-vault-panel p.s{margin:0 0 20px;color:#c4cce0;font-size:13px;line-height:2}
        .aqx-vault-panel .fm{display:grid;gap:8px;margin:16px 0}
        .aqx-vault-panel label{display:block;margin-top:8px;color:#e4d5ae;font-size:12px;font-weight:800}
        .aqx-vault-panel input,.aqx-vault-panel textarea,.aqx-vault-panel select{width:100%;min-height:48px;padding:12px 14px;border:1px solid rgba(211,177,93,.3);border-radius:13px;background:rgba(255,255,255,.07);color:#fff;outline:none;font:600 14px Cairo,Tahoma,sans-serif}
        .aqx-vault-panel input::placeholder,.aqx-vault-panel textarea::placeholder{color:#9ca8c4}
        .aqx-vault-panel input:focus,.aqx-vault-panel textarea:focus,.aqx-vault-panel select:focus{border-color:#d8b96c;box-shadow:0 0 0 3px rgba(216,185,108,.13)}
        .aqx-vault-panel .btn{width:100%;min-height:48px;margin-top:10px;border:1px solid rgba(255,231,175,.35);border-radius:13px;background:linear-gradient(115deg,#d7b66b,#a77b2d);box-shadow:0 10px 25px rgba(0,0,0,.22);color:#101b3d;font-size:14px;font-weight:900}
        .aqx-vault-panel .btn.gl{background:rgba(255,255,255,.06);border:1px solid rgba(211,177,93,.32);box-shadow:none;color:#e9d7a7}
        .aqx-vault-panel .btn:disabled{opacity:.45}
        .aqx-vault-panel .err{margin:10px 0;color:#ff9ca9;font-size:12px;line-height:1.8}
        .aqx-vault-panel table{width:100%;border-collapse:collapse;color:#f7f2e5;font-size:12px}
        .aqx-vault-panel td,.aqx-vault-panel th{padding:11px 7px;border-bottom:1px solid rgba(255,255,255,.1);text-align:right}
        .aqx-vault-panel ul.fl{padding:0 20px 0 0;color:#d3d9e8;line-height:2.2;font-size:13px}
        .aqx-vault-close{position:absolute;top:17px;left:17px;width:32px;height:32px;border:1px solid rgba(211,177,93,.3);border-radius:50%;background:rgba(255,255,255,.06);color:#e8d5a2;font-size:19px;line-height:1}
        @keyframes aqxVaultFade{from{opacity:0}to{opacity:1}}
        @keyframes aqxVaultRise{from{opacity:0;transform:translateY(14px) scale(.985)}to{opacity:1;transform:translateY(0) scale(1)}}
        @media(max-width:520px){.mb.aqx-vault-panel{padding:25px 19px 19px;border-radius:22px}.aqx-vault-panel h2{font-size:17px}}
      `;
      document.head.append(style);
    }
    const root = $("#mroot") || document.body;
    const overlay = document.createElement("div");
    overlay.className = "mv aqx-vault-modal";
    overlay.setAttribute("role", "presentation");
    const panel = document.createElement("section");
    panel.className = "mb aqx-vault-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-label", title);
    const close = document.createElement("button");
    close.className = "aqx-vault-close";
    close.type = "button";
    close.setAttribute("aria-label", "إغلاق");
    close.textContent = "×";
    close.dataset.x = "";
    const head = document.createElement("header");
    head.className = "aqx-vault-head";
    const mark = document.createElement("div");
    mark.className = "aqx-vault-mark";
    mark.textContent = "AQX";
    const headingWrap = document.createElement("div");
    headingWrap.className = "aqx-vault-heading";
    const kicker = document.createElement("small");
    kicker.className = "aqx-vault-kicker";
    kicker.textContent = "AURUM VAULT";
    const heading = document.createElement("h2");
    heading.textContent = title;
    headingWrap.append(kicker, heading);
    head.append(mark, headingWrap);
    panel.append(close, head);
    if (bodyText) {
      const paragraph = document.createElement("p");
      paragraph.className = "s";
      paragraph.textContent = bodyText;
      panel.append(paragraph);
    }
    overlay.append(panel);
    root.append(overlay);
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay || event.target.closest("[data-x]")) overlay.remove();
    });
    const esc = (event) => {
      if (event.key === "Escape" && overlay.isConnected) {
        overlay.remove();
        document.removeEventListener("keydown", esc);
      }
    };
    document.addEventListener("keydown", esc);
    return { overlay, panel };
  }

  function unavailable(title) {
    const modal = makeModal(title, "هذه العملية غير مفعّلة في محرك المحفظة حاليًا. لن يتم تسجيل معاملة تجريبية أو خصم أي مبلغ.");
    const button = document.createElement("button");
    button.className = "btn";
    button.textContent = "حسنًا";
    button.dataset.x = "";
    modal.panel.append(button);
  }

  function transferDialog() {
    const modal = makeModal("تحويل داخلي بالدولار", "");
    const form = document.createElement("div");
    form.className = "fm";
    const field = (labelText, id, type, placeholder) => {
      const label = document.createElement("label");
      label.textContent = labelText;
      const input = document.createElement("input");
      input.id = id;
      input.type = type;
      input.placeholder = placeholder;
      input.autocomplete = "off";
      if (type === "number") { input.min = "0.01"; input.step = "0.01"; }
      form.append(label, input);
      return input;
    };
    field("رقم محفظة المستلم", "aqx-recipient", "text", "AQXW-XXXXXXXXXXXXXXXX");
    field("المبلغ بالدولار", "aqx-amount", "number", "0.00");
    const note = field("ملاحظة اختيارية", "aqx-note", "text", "ملاحظة التحويل");
    note.maxLength = 240;
    const error = document.createElement("div");
    error.className = "err";
    const confirm = document.createElement("button");
    confirm.className = "btn";
    confirm.textContent = "تأكيد التحويل";
    const cancel = document.createElement("button");
    cancel.className = "btn gl";
    cancel.textContent = "إلغاء";
    cancel.dataset.x = "";
    modal.panel.append(form, error, confirm, cancel);
    const idempotencyKey = crypto.randomUUID();
    confirm.addEventListener("click", async () => {
      const recipient = $("#aqx-recipient").value.trim().toUpperCase();
      const amount = Number($("#aqx-amount").value);
      if (!/^AQXW-[A-Z0-9]{16}$/.test(recipient)) {
        error.textContent = "أدخل رقم محفظة صحيحًا بصيغة AQXW- متبوعًا بـ16 حرفًا أو رقمًا.";
        return;
      }
      if (!Number.isFinite(amount) || amount <= 0) {
        error.textContent = "أدخل مبلغًا صحيحًا أكبر من صفر.";
        return;
      }
      confirm.disabled = true;
      try {
        await api("transfer", {
          recipient_wallet_number: recipient,
          amount,
          currency_code: "USD",
          idempotency_key: idempotencyKey,
          note: note.value.trim()
        });
        await fetchWalletData();
        renderWallet();
        modal.overlay.remove();
        const done = makeModal("تم تنفيذ التحويل الداخلي", "تم تسجيل التحويل بالدولار وتحديث الرصيد والسجل من قاعدة البيانات.");
        const close = document.createElement("button");
        close.className = "btn";
        close.textContent = "حسنًا";
        close.dataset.x = "";
        done.panel.append(close);
      } catch (failure) {
        error.textContent = explain(failure);
        confirm.disabled = false;
      }
    });
  }

  function installPasswordControls() {
    document.querySelectorAll("[data-eye]").forEach((eye) => eye.addEventListener("click", () => {
      const input = $("#" + eye.dataset.eye);
      if (!input) return;
      input.type = input.type === "password" ? "text" : "password";
      eye.textContent = input.type === "password" ? "👁️" : "🙈";
      eye.setAttribute("aria-label", input.type === "password" ? "إظهار كلمة المرور" : "إخفاء كلمة المرور");
    }));
    $("#p1")?.addEventListener("input", () => {
      const value = $("#p1").value;
      const checks = { len:value.length>=8, up:/[A-Z]/.test(value), lo:/[a-z]/.test(value), nu:/[0-9]/.test(value), sy:/[^A-Za-z0-9]/.test(value), ns:!/\s/.test(value) };
      Object.entries(checks).forEach(([key,ok]) => {
        const item = document.querySelector('[data-r="' + key + '"]');
        if (item) item.classList.toggle("ok", ok);
      });
      const score = Object.values(checks).filter(Boolean).length, bar = $("#sbar");
      if (bar) { bar.style.width=(score/6*100)+"%"; bar.style.background=score===6?"var(--neon)":"var(--r)"; bar.style.boxShadow=score===6?"0 0 12px var(--neon)":"none"; }
      updateCreateButton();
    });
  }

  function installActions() {
    document.addEventListener("click", (event) => {
      const action = event.target.closest("[data-tx]");
      if (!action) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (action.dataset.tx === "tr") {
        const route = providerRoutes.find((item) => item.provider_code === "aqx_internal");
        if (route?.enabled) transferDialog();
        else unavailable("التحويل الداخلي غير متاح حاليًا");
      } else {
        unavailable(action.dataset.tx === "dep" ? "الإيداع غير متاح بعد" : "السحب غير متاح بعد");
      }
    }, true);

    if ($("#all")) $("#all").onclick = (event) => {
      event.preventDefault();
      const modal = makeModal("سجل المعاملات", "");
      const table = document.createElement("table");
      const body = document.createElement("tbody");
      if (walletHistoryUnavailable) {
        const row = document.createElement("tr");
        const cell = document.createElement("td");
        cell.colSpan = 3;
        cell.textContent = "تعذر تحميل سجل المعاملات الآن.";
        row.append(cell);
        body.append(row);
      }
      walletHistory.forEach((item) => {
        const row = document.createElement("tr");
        const date = document.createElement("td");
        const kind = document.createElement("td");
        const amount = document.createElement("td");
        date.textContent = item.stamp;
        kind.textContent = (labels[item.kind] || labels.tr).join(" ");
        amount.textContent = (item.amount >= 0 ? "+" : "−") +
          new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Math.abs(item.amount));
        row.append(date, kind, amount);
        body.append(row);
      });
      table.append(body);
      modal.panel.append(table);
      const close = document.createElement("button");
      close.className = "btn";
      close.textContent = "إغلاق";
      close.dataset.x = "";
      modal.panel.append(close);
    };

    if ($("#more")) $("#more").onclick = (event) => {
      event.preventDefault();
      const modal = makeModal("تفاصيل المحفظة", "");
      const list = document.createElement("ul");
      list.className = "fl";
      [
        "العملة الأساسية: USD",
        "رقم المحفظة: " + (walletSummary?.wallet_number || "—"),
        "حالة المحفظة: " + (walletSummary?.status || "—"),
        "عدد المعاملات: " + String(walletSummary?.metrics?.transactions ?? walletHistory.length),
        "الإيداع والسحب الخارجيان غير متاحين حتى اكتمال ربط مزودي الدفع."
      ].forEach((value) => {
        const item = document.createElement("li");
        item.textContent = value;
        list.append(item);
      });
      modal.panel.append(list);
      const close = document.createElement("button");
      close.className = "btn";
      close.textContent = "إغلاق";
      close.dataset.x = "";
      modal.panel.append(close);
    };

    ["bell", "mail"].forEach((id) => {
      $("#" + id)?.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
        unavailable("هذه الخدمة لم تُربط بمحرك المحفظة بعد");
      }, true);
    });

    if ($("#lo")) $("#lo").onclick = async (event) => {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      await closeWalletSession();
    };
  }

  async function start() {
    const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const received = fragment.get("aqx_service_session");
    if (received && received.length >= 40 && received.length <= 200) {
      serviceToken = received;
      sessionStorage.setItem(SERVICE_KEY, serviceToken);
      history.replaceState(null, "", window.location.pathname + window.location.search);
    } else {
      serviceToken = sessionStorage.getItem(SERVICE_KEY) || "";
    }

    // A popup opened by the AQX dashboard receives its identity session
    // through the authenticated postMessage handoff. Wait for that handoff
    // before deciding that the visitor has no valid session.
    if (window.opener && (!identityJwt() || !sessionStorage.getItem("aqx_session_token"))) {
      await Promise.race([
        identityHandoffReady,
        new Promise(resolve => setTimeout(resolve, 8000))
      ]);
    }

    if (serviceToken.length < 40 && !identityJwt()) {
      goDashboard();
      return;
    }

    installActions();
    installPasswordControls();
    try {
      await loadProfile();
      if ($("#mk")) $("#mk").onclick = createPassword;
      if ($("#go")) $("#go").onclick = loginWallet;
    } catch (error) {
      if (["aqx_identity_session_required", "aqx_identity_session_invalid", "INVALID_OR_EXPIRED_AQX_IDENTITY_SESSION", "INVALID_OR_EXPIRED_AQX_SERVICE_SESSION"].includes(error.message)) {
        goDashboard();
        return;
      }
      showScreen("gate");
      showMessage("#gP", explain(error));
    }
  }

  start().catch((error) => {
    if (["aqx_identity_session_required", "aqx_identity_session_invalid", "INVALID_OR_EXPIRED_AQX_IDENTITY_SESSION", "INVALID_OR_EXPIRED_AQX_SERVICE_SESSION"].includes(error.message)) {
      goDashboard();
      return;
    }
    showScreen("gate");
    showMessage("#gP", explain(error));
  });
})();
