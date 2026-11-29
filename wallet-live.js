"use strict";

(() => {
  const API = "https://fkiokwwztbyztleeuwks.supabase.co/functions/v1/aqx-wallet-service";
  const ID_LOGIN = "https://id.alqurmanix.com/login.html";
  const SERVICE_KEY = "aqx_wallet_service_session";
  const WALLET_KEY = "aqx_wallet_access_token";
  const $ = (s) => document.querySelector(s);
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  let serviceToken = "";
  let walletToken = "";
  let challenge = null;
  let profile = null;
  let summary = null;
  let routes = [];
  let expiryTimer = 0;

  function message(target, text) {
    const node = $(target);
    if (node) node.textContent = text;
  }

  function showScreen(id) {
    if (typeof window.show === "function") window.show(id);
    else {
      ["gate", "create", "login", "app"].forEach((name) => {
        const node = document.getElementById(name);
        if (node) node.classList.toggle("hide", name !== id);
      });
    }
  }

  function goToIdentity() {
    const target = "https://wallet.alqurmanix.com/wallet.html";
    const url = new URL(ID_LOGIN);
    url.searchParams.set("return_to", target);
    window.location.replace(url.toString());
  }

  async function api(action, extra = {}) {
    const response = await fetch(API, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-aqx-service-session": serviceToken
      },
      body: JSON.stringify({ action, ...extra }),
      cache: "no-store",
      credentials: "omit"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok !== true) {
      const error = new Error(data.error || "wallet_service_unavailable");
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function explain(error) {
    const map = {
      aqx_identity_session_invalid: "انتهت جلسة هوية AQX. سجّل الدخول مرة أخرى.",
      wallet_not_found: "لا توجد محفظة مرتبطة بهذا الحساب حتى الآن.",
      wallet_unavailable: "المحفظة غير متاحة حاليًا.",
      wallet_password_already_set: "كلمة مرور المحفظة مُعدة بالفعل. سجّل الدخول.",
      wallet_password_not_set: "أنشئ كلمة مرور مستقلة للمحفظة أولًا.",
      password_policy_or_confirmation_failed: "كلمة المرور يجب أن تكون 12 حرفًا على الأقل، وتحتوي على حرف كبير وصغير ورقم ورمز، مع تطابق التأكيد.",
      bot_check_failed: "إجابة اختبار الحماية غير صحيحة أو انتهت صلاحيتها.",
      invalid_password: "كلمة مرور المحفظة غير صحيحة.",
      temporarily_locked: "تم إيقاف المحاولات مؤقتًا لحماية المحفظة.",
      wallet_session_expired: "انتهت جلسة المحفظة. سجّل الدخول مرة أخرى.",
      insufficient_wallet_balance: "الرصيد غير كافٍ لإتمام التحويل.",
      invalid_recipient_wallet: "رقم محفظة المستلم غير صحيح. الصيغة المطلوبة AQW- متبوعة بـ16 حرفًا أو رقمًا.",
      recipient_wallet_unavailable: "محفظة المستلم غير متاحة.",
      self_transfer_not_allowed: "لا يمكن التحويل إلى محفظتك نفسها."
    };
    return map[error.message] || "تعذر إتمام العملية حاليًا. حاول مرة أخرى.";
  }

  function setChallenge(formId, buttonId) {
    return api("challenge").then((data) => {
      challenge = { token: data.token, issued: Date.now(), formId };
      const host = document.querySelector("#" + formId + " [data-bot]");
      if (!host) throw new Error("challenge_view_missing");
      host.classList.remove("ok");
      host.innerHTML = "";
      const label = document.createElement("span");
      label.textContent = data.question;
      const input = document.createElement("input");
      input.type = "text";
      input.inputMode = "numeric";
      input.maxLength = 2;
      input.autocomplete = "off";
      input.setAttribute("aria-label", "إجابة اختبار الحماية");
      host.append(label, input);
      const button = $("#" + buttonId);
      if (button) button.disabled = true;
      input.addEventListener("input", () => {
        const expected = Number(input.value) > 0 && input.value.trim().length > 0;
        host.classList.toggle("ok", expected && Date.now() - challenge.issued >= 1200);
        if (typeof window.chk === "function") window.chk();
        if (button && formId === "login") button.disabled = !host.classList.contains("ok");
        if (button && formId === "create") {
          const p1 = $("#p1")?.value || "";
          const p2 = $("#p2")?.value || "";
          button.disabled = !(p1.length >= 12 && p1 === p2 && host.classList.contains("ok"));
        }
      });
      return input;
    });
  }

  function challengeAnswer(formId) {
    const host = document.querySelector("#" + formId + " [data-bot]");
    const input = host?.querySelector("input");
    if (!challenge || challenge.formId !== formId || !input || !host.classList.contains("ok")) {
      throw new Error("bot_check_failed");
    }
    if (Date.now() - challenge.issued < 1200) throw new Error("bot_check_failed");
    return { challenge_token: challenge.token, challenge_answer: input.value.trim() };
  }

  async function loadProfile() {
    const data = await api("profile");
    profile = data;
    if (!data.wallet_exists || data.wallet_status !== "active") {
      showScreen("login");
      message("#e2", explain(new Error("wallet_not_found")));
      return;
    }
    if (data.password_set) {
      showScreen("login");
      await setChallenge("login", "go");
    } else {
      showScreen("create");
      await setChallenge("create", "mk");
    }
  }

  async function createWalletPassword() {
    const button = $("#mk");
    const errorBox = $("#e1");
    const password = $("#p1")?.value || "";
    const confirm = $("#p2")?.value || "";
    try {
      if (password.length < 12 || password !== confirm) {
        throw new Error("password_policy_or_confirmation_failed");
      }
      const proof = challengeAnswer("create");
      button.disabled = true;
      const result = await api("set_password", {
        ...proof,
        password,
        confirm_password: confirm,
        honeypot: $("#hp1")?.value || ""
      });
      if (result.password_created !== true) throw new Error("password_creation_failed");
      $("#p1").value = "";
      $("#p2").value = "";
      message("#e1", "تم إنشاء كلمة مرور المحفظة. سجّل الدخول الآن.");
      showScreen("login");
      await setChallenge("login", "go");
    } catch (error) {
      message("#e1", explain(error));
      if (button) button.disabled = false;
      try { await setChallenge("create", "mk"); } catch {}
    }
  }

  function transactionRows(rows) {
    const dateText = (value) => {
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" });
    };
    return (Array.isArray(rows) ? rows : []).map((row) => {
      const entry = row.entry_type;
      const direction = String(row.direction || "").toLowerCase();
      const source = String(row.source_entity || "").toLowerCase();
      const amount = Number(row.amount || 0);
      let kind = "tr";
      let signed = entry === "debit" ? -Math.abs(amount) : Math.abs(amount);
      if (source.includes("reward") || direction.includes("reward")) kind = "rw";
      else if (direction.includes("withdraw")) kind = "wd";
      else if (direction.includes("deposit")) kind = "dep";
      else if (direction.includes("transfer") || row.provider === "aqx_internal") kind = "tr";
      return [kind, signed, dateText(row.created_at)];
    });
  }

  async function loadWalletData() {
    const [sum, hist, routeData, fx] = await Promise.all([
      api("summary"),
      api("history", { limit: 50 }),
      api("routes"),
      api("fx_quote", { quote_currency: "EGP" })
    ]);
    summary = sum.data || {};
    routes = Array.isArray(routeData.data) ? routeData.data : [];
    const accounts = Array.isArray(summary.accounts) ? summary.accounts : [];
    const usdAccount = accounts.find((item) => item.currency === "USD" && item.scope === "central") || accounts[0];
    const balance = Number(usdAccount?.balance || 0);
    const history = transactionRows(hist.data || []);
    localStorage.setItem("aqx_bal", String(balance));
    if (summary.wallet_number) localStorage.setItem("aqx_wid", summary.wallet_number);
    if (summary.wallet_name) localStorage.setItem("aqx_name", summary.wallet_name);
    window.bal = balance;
    window.TX = history;
    window.ntx = Number(summary.metrics?.transactions || history.length);
    if (typeof window.enter === "function") window.enter(true);
    window.bal = balance;
    window.TX = history;
    window.ntx = Number(summary.metrics?.transactions || history.length);
    if (typeof window.renderBal === "function") window.renderBal();
    if (typeof window.renderTx === "function") window.renderTx();
    const statCells = document.querySelectorAll(".r4 .st");
    if (statCells[0]) statCells[0].querySelector(".pill")?.replaceChildren(document.createTextNode(summary.status === "active" ? "مفعلة" : "موقوفة"));
    if (statCells[2]) statCells[2].querySelector("b")?.replaceChildren(document.createTextNode(String(window.ntx)));
    const fxRate = fx.data?.rate;
    if (fxRate && Number.isFinite(Number(fxRate))) {
      const loc = $("#loc");
      if (loc && !loc.textContent.includes("••••")) {
        loc.textContent = "≈ " + new Intl.NumberFormat("ar-EG", { maximumFractionDigits: 2 }).format(balance * Number(fxRate)) + " EGP";
      }
    }
    const walletNumber = summary.wallet_number || "";
    const header = document.querySelector(".un b");
    if (header && walletNumber) header.textContent = "محفظة AQX · " + walletNumber;
    return { balance, history };
  }

  async function loginWallet() {
    const button = $("#go");
    try {
      const proof = challengeAnswer("login");
      button.disabled = true;
      const result = await api("login", {
        ...proof,
        password: $("#lp")?.value || "",
        honeypot: $("#hp2")?.value || ""
      });
      if (!result.wallet_token) throw new Error("wallet_session_expired");
      walletToken = result.wallet_token;
      sessionStorage.setItem(WALLET_KEY, walletToken);
      $("#lp").value = "";
      const loaded = await loadWalletData();
      showScreen("app");
      const expires = Date.parse(result.expires_at);
      const remaining = Number.isFinite(expires) ? Math.max(1000, expires - Date.now()) : 9 * 60 * 1000;
      clearTimeout(expiryTimer);
      expiryTimer = setTimeout(() => logout("انتهت جلسة المحفظة لحماية حسابك. سجّل الدخول مرة أخرى."), Math.min(remaining, 9 * 60 * 1000));
    } catch (error) {
      message("#e2", explain(error));
      if (button) button.disabled = false;
      try { await setChallenge("login", "go"); } catch {}
    }
  }

  async function reloadData() {
    if (!walletToken) throw new Error("wallet_session_expired");
    await api("validate_session", { wallet_token: walletToken });
    return loadWalletData();
  }

  async function logout(text) {
    clearTimeout(expiryTimer);
    try {
      if (walletToken) await api("logout", { wallet_token: walletToken });
    } catch {}
    walletToken = "";
    serviceToken = "";
    sessionStorage.removeItem(WALLET_KEY);
    sessionStorage.removeItem(SERVICE_KEY);
    sessionStorage.removeItem("aqx_in");
    if (text) {
      showScreen("login");
      message("#e2", text);
      try { await setChallenge("login", "go"); } catch {}
    } else {
      goToIdentity();
    }
  }

  function showUnavailable(label) {
    const m = window.modal(
      '<div class="crown">🛡️</div><h2>' + label + '</h2><p class="s" style="margin:12px 0">هذه العملية غير مفعّلة في محرك المحفظة حاليًا. لن يتم تسجيل معاملة تجريبية أو خصم أي مبلغ.</p><button class="btn" data-x>حسنًا</button>',
      1
    );
    return m;
  }

  function transferDialog() {
    const m = window.modal(
      '<div class="crown">🔁</div><h2>تحويل داخلي بالدولار</h2><div class="fm"><label>رقم محفظة المستلم</label><input id="aqx-recipient" placeholder="AQW-XXXXXXXXXXXXXXXX" style="direction:ltr" autocomplete="off"><label>المبلغ بالدولار</label><input id="aqx-amount" type="number" min="0.01" step="0.01" placeholder="0.00" inputmode="decimal"><label>ملاحظة اختيارية</label><input id="aqx-note" maxlength="240" placeholder="ملاحظة التحويل"></div><div class="err" id="aqx-transfer-error"></div><button class="btn" id="aqx-transfer-confirm">تأكيد التحويل</button><button class="btn gl" data-x style="margin-top:8px">إلغاء</button>',
      1
    );
    $("#aqx-transfer-confirm").onclick = async () => {
      const recipient = $("#aqx-recipient").value.trim().toUpperCase();
      const amount = Number($("#aqx-amount").value);
      const err = $("#aqx-transfer-error");
      if (!/^AQW-[A-Z0-9]{16}$/.test(recipient)) {
        err.textContent = "أدخل رقم محفظة صحيحًا بصيغة AQW- متبوعًا بـ16 حرفًا أو رقمًا.";
        return;
      }
      if (!Number.isFinite(amount) || amount <= 0) {
        err.textContent = "أدخل مبلغًا صحيحًا أكبر من صفر.";
        return;
      }
      const confirm = $("#aqx-transfer-confirm");
      confirm.disabled = true;
      try {
        const result = await api("transfer", {
          wallet_token: walletToken,
          recipient_wallet_number: recipient,
          amount,
          currency_code: "USD",
          idempotency_key: crypto.randomUUID(),
          note: $("#aqx-note").value.trim()
        });
        await reloadData();
        m.remove();
        window.modal(
          '<div class="tick">✓</div><h2>تم تنفيذ التحويل الداخلي</h2><p class="s" style="margin:10px 0">المبلغ: ' + new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount) + '</p><button class="btn" data-x>حسنًا</button>',
          1
        );
      } catch (error) {
        err.textContent = explain(error);
        confirm.disabled = false;
      }
    };
    return m;
  }

  function installGuards() {
    document.addEventListener("click", (event) => {
      const action = event.target.closest("[data-tx]");
      if (action) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (action.dataset.tx === "tr") transferDialog();
        else showUnavailable(action.dataset.tx === "dep" ? "الإيداع غير متاح بعد" : "السحب غير متاح بعد");
        return;
      }
      if (event.target.closest("#bell,#mail")) {
        event.preventDefault();
        event.stopImmediatePropagation();
        showUnavailable("الإشعارات والرسائل غير مرتبطة بعد");
      }
    }, true);

    const logoutButton = $("#lo");
    if (logoutButton) logoutButton.onclick = (event) => {
      event.preventDefault();
      logout();
    };

    window.addEventListener("pagehide", () => {
      clearTimeout(expiryTimer);
    });
  }

  async function start() {
    await wait(3600);
    const fromHash = new URLSearchParams(window.location.hash.replace(/^#/, "")).get("aqx_service_session");
    if (fromHash) {
      serviceToken = fromHash;
      sessionStorage.setItem(SERVICE_KEY, serviceToken);
      history.replaceState(null, "", window.location.pathname + window.location.search);
    } else {
      serviceToken = sessionStorage.getItem(SERVICE_KEY) || "";
    }
    if (serviceToken.length < 40) {
      goToIdentity();
      return;
    }
    installGuards();
    try {
      await loadProfile();
    } catch (error) {
      if (error.status === 401 || error.message === "aqx_identity_session_invalid") {
        sessionStorage.removeItem(SERVICE_KEY);
        goToIdentity();
        return;
      }
      showScreen("login");
      message("#e2", explain(error));
    }
    if ($("#mk")) $("#mk").onclick = createWalletPassword;
    if ($("#go")) $("#go").onclick = loginWallet;
  }

  start().catch((error) => {
    showScreen("login");
    message("#e2", explain(error));
  });
})();
