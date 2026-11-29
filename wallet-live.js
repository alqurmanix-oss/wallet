"use strict";

(() => {
  const API = "https://fkiokwwztbyztleeuwks.supabase.co/functions/v1/aqx-wallet-service";
  const ID_LOGIN = "https://id.alqurmanix.com/login.html";
  const SERVICE_KEY = "aqx_wallet_service_session";
  const WALLET_KEY = "aqx_wallet_access_token";
  const $ = (selector) => document.querySelector(selector);
  let serviceToken = "";
  let walletToken = "";
  let challenge = null;
  let profile = null;
  let walletSummary = null;
  let walletHistory = [];
  let providerRoutes = [];
  let expiryTimer = 0;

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

  function showApp() {
    showScreen("app");
    sessionStorage.setItem("aqx_in", "1");
    const name = walletSummary?.wallet_name || "محفظتك";
    if ($("#uname")) $("#uname").textContent = name;
    renderWallet();
    clearTimeout(expiryTimer);
    expiryTimer = setTimeout(
      () => logout("انتهت جلسة المحفظة لحماية حسابك. سجّل الدخول مرة أخرى."),
      9 * 60 * 1000
    );
  }

  function identityLogin() {
    const target = "https://wallet.alqurmanix.com/wallet.html";
    const url = new URL(ID_LOGIN);
    url.searchParams.set("return_to", target);
    window.location.replace(url.toString());
  }

  async function api(action, extra = {}) {
    const protectedActions = ["validate_session", "logout", "summary", "history", "chart", "fx_quote", "routes", "transfer"];
    const payload = {
      action,
      ...(protectedActions.includes(action) && walletToken ? { wallet_token: walletToken } : {}),
      ...extra
    };
    const response = await fetch(API, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": "sb_publishable_4DCXObCqPUoNnI8ANOo8dA_nRAg0y5_",
        "x-aqx-service-session": serviceToken
      },
      body: JSON.stringify(payload),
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

  function setError(selector, error) {
    const node = $(selector);
    if (node) node.textContent = explain(error);
  }

  async function requestChallenge(formId, buttonId) {
    const data = await api("challenge");
    challenge = { token: data.token, issued: Date.now(), formId };
    const host = document.querySelector("#" + formId + " [data-bot]");
    if (!host) throw new Error("challenge_view_missing");
    host.classList.remove("ok");
    host.replaceChildren();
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

    const update = () => {
      const ready = input.value.trim().length > 0 && Date.now() - challenge.issued >= 1200;
      host.classList.toggle("ok", ready);
      if (formId === "login") {
        if (button) button.disabled = !(ready && ($("#lp")?.value || "").length > 0);
      } else {
        updateCreateButton();
      }
    };
    input.addEventListener("input", update);
    if (formId === "create") {
      ["p1", "p2"].forEach((id) => $("#" + id)?.addEventListener("input", updateCreateButton));
    } else {
      $("#lp")?.addEventListener("input", update);
    }
    return input;
  }

  function updateCreateButton() {
    const button = $("#mk");
    const host = $("#create [data-bot]");
    const password = $("#p1")?.value || "";
    const confirm = $("#p2")?.value || "";
    const strong = password.length >= 12 &&
      /[a-z]/.test(password) &&
      /[A-Z]/.test(password) &&
      /[0-9]/.test(password) &&
      /[^A-Za-z0-9]/.test(password) &&
      !/\s/.test(password);
    if (button) button.disabled = !(strong && password === confirm && host?.classList.contains("ok"));
  }

  function readChallenge(formId) {
    const host = document.querySelector("#" + formId + " [data-bot]");
    const input = host?.querySelector("input");
    if (!challenge || challenge.formId !== formId || !input ||
        !host.classList.contains("ok") || Date.now() - challenge.issued < 1200) {
      throw new Error("bot_check_failed");
    }
    return { challenge_token: challenge.token, challenge_answer: input.value.trim() };
  }

  async function loadProfile() {
    const data = await api("profile");
    profile = data;
    if (!data.wallet_exists || data.wallet_status !== "active") {
      showScreen("login");
      setError("#e2", new Error("wallet_not_found"));
      return;
    }
    if (data.password_set) {
      showScreen("login");
      await requestChallenge("login", "go");
    } else {
      showScreen("create");
      await requestChallenge("create", "mk");
    }
  }

  async function createPassword() {
    const button = $("#mk");
    try {
      const proof = readChallenge("create");
      const password = $("#p1")?.value || "";
      const confirm = $("#p2")?.value || "";
      if (password.length < 12 || password !== confirm) {
        throw new Error("password_policy_or_confirmation_failed");
      }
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
      if ($("#e1")) $("#e1").textContent = "تم إنشاء كلمة مرور المحفظة. سجّل الدخول الآن.";
      showScreen("login");
      await requestChallenge("login", "go");
    } catch (error) {
      setError("#e1", error);
      if (button) button.disabled = false;
      try { await requestChallenge("create", "mk"); } catch {}
    }
  }

  function mapHistory(rows) {
    return (Array.isArray(rows) ? rows : []).map((row) => {
      const direction = String(row.direction || "").toLowerCase();
      const source = String(row.source_entity || "").toLowerCase();
      const entry = row.entry_type;
      const amount = Math.abs(Number(row.amount || 0));
      let kind = "tr";
      let signed = entry === "debit" ? -amount : amount;
      if (source.includes("reward") || direction.includes("reward")) kind = "rw";
      else if (direction.includes("withdraw")) kind = "wd";
      else if (direction.includes("deposit")) kind = "dep";
      else if (direction.includes("transfer") || row.provider === "aqx_internal") kind = "tr";
      const date = new Date(row.created_at);
      const stamp = Number.isNaN(date.getTime())
        ? ""
        : date.toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" });
      return { kind, amount: signed, date, stamp, status: row.status || "posted" };
    });
  }

  async function fetchWalletData() {
    const [sum, history, routes, fx] = await Promise.all([
      api("summary"),
      api("history", { limit: 50 }),
      api("routes"),
      api("fx_quote", { quote_currency: "EGP" })
    ]);
    walletSummary = sum.data || {};
    walletHistory = mapHistory(history.data || []);
    providerRoutes = Array.isArray(routes.data) ? routes.data : [];
    walletSummary.display_rate = Number(fx.data?.rate || 0);
    return walletSummary;
  }

  function renderWallet() {
    const accounts = Array.isArray(walletSummary?.accounts) ? walletSummary.accounts : [];
    const account = accounts.find((item) => item.currency === "USD" && item.scope === "central") || accounts[0];
    const balance = Number(account?.balance || 0);
    if ($("#bal")) $("#bal").textContent = new Intl.NumberFormat("en-US", {
      style: "currency", currency: "USD"
    }).format(balance);
    if ($("#loc")) {
      const rate = Number(walletSummary?.display_rate || 0);
      $("#loc").textContent = rate > 0
        ? "≈ " + new Intl.NumberFormat("ar-EG", { maximumFractionDigits: 2 }).format(balance * rate) + " EGP"
        : "≈ —";
    }
    if ($("#ntx")) $("#ntx").textContent = String(walletSummary?.metrics?.transactions ?? walletHistory.length);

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
        amount.textContent = (item.amount >= 0 ? "+" : "−") + " " +
          new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Math.abs(item.amount));
        const badge = document.createElement("span");
        badge.className = "ok2";
        badge.textContent = item.status === "posted" ? "مكتمل" : item.status;
        status.append(badge);
        row.append(date, type, amount, status);
        tbody.append(row);
      });
    }

    const statCells = document.querySelectorAll(".r4 .st");
    if (statCells[0]) {
      const pill = statCells[0].querySelector(".pill");
      if (pill) pill.textContent = walletSummary.status === "active" ? "مفعلة" : "موقوفة";
    }
    if (statCells[1]) {
      const value = statCells[1].querySelector("b");
      if (value) value.textContent = "—";
    }
    if (statCells[3]) {
      const value = statCells[3].querySelector("b");
      if (value) value.textContent = "—";
    }
    const infoRows = document.querySelectorAll(".cl .ln");
    if (infoRows[1]?.querySelector("b")) infoRows[1].querySelector("b").textContent = "غير مفعّل";
    if (infoRows[2]?.querySelector("b")) infoRows[2].querySelector("b").textContent = "غير مفعّل";
    const title = $(".un b");
    if (title && walletSummary.wallet_number) title.textContent = "محفظة AQX · " + walletSummary.wallet_number;
  }

  function makeModal(title, bodyText) {
    const root = $("#mroot") || document.body;
    const overlay = document.createElement("div");
    overlay.className = "mv";
    const panel = document.createElement("div");
    panel.className = "mb";
    const heading = document.createElement("h2");
    heading.textContent = title;
    panel.append(heading);
    if (bodyText) {
      const paragraph = document.createElement("p");
      paragraph.className = "s";
      paragraph.style.margin = "12px 0";
      paragraph.textContent = bodyText;
      panel.append(paragraph);
    }
    overlay.append(panel);
    root.append(overlay);
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay || event.target.closest("[data-x]")) overlay.remove();
    });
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

  async function reloadData() {
    await api("validate_session", { wallet_token: walletToken });
    await fetchWalletData();
    renderWallet();
  }

  function transferDialog() {
    const modal = makeModal("تحويل داخلي بالدولار", "");
    const form = document.createElement("div");
    form.className = "fm";
    const makeField = (labelText, id, type, placeholder) => {
      const label = document.createElement("label");
      label.textContent = labelText;
      const input = document.createElement("input");
      input.id = id;
      input.type = type;
      input.placeholder = placeholder;
      input.autocomplete = "off";
      if (type === "number") {
        input.min = "0.01";
        input.step = "0.01";
      }
      form.append(label, input);
      return input;
    };
    makeField("رقم محفظة المستلم", "aqx-recipient", "text", "AQW-XXXXXXXXXXXXXXXX");
    makeField("المبلغ بالدولار", "aqx-amount", "number", "0.00");
    const note = makeField("ملاحظة اختيارية", "aqx-note", "text", "ملاحظة التحويل");
    note.maxLength = 240;
    const error = document.createElement("div");
    error.className = "err";
    const idempotencyKey = crypto.randomUUID();
    const confirm = document.createElement("button");
    confirm.className = "btn";
    confirm.textContent = "تأكيد التحويل";
    const cancel = document.createElement("button");
    cancel.className = "btn gl";
    cancel.textContent = "إلغاء";
    cancel.dataset.x = "";
    modal.panel.append(form, error, confirm, cancel);
    confirm.addEventListener("click", async () => {
      const recipient = $("#aqx-recipient").value.trim().toUpperCase();
      const amount = Number($("#aqx-amount").value);
      if (!/^AQW-[A-Z0-9]{16}$/.test(recipient)) {
        error.textContent = "أدخل رقم محفظة صحيحًا بصيغة AQW- متبوعًا بـ16 حرفًا أو رقمًا.";
        return;
      }
      if (!Number.isFinite(amount) || amount <= 0) {
        error.textContent = "أدخل مبلغًا صحيحًا أكبر من صفر.";
        return;
      }
      confirm.disabled = true;
      try {
        await api("transfer", {
          wallet_token: walletToken,
          recipient_wallet_number: recipient,
          amount,
          currency_code: "USD",
          idempotency_key: idempotencyKey,
          note: note.value.trim()
        });
        await reloadData();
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

  async function loginWallet() {
    const button = $("#go");
    try {
      const proof = readChallenge("login");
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
      await fetchWalletData();
      showApp();
    } catch (error) {
      setError("#e2", error);
      if (button) button.disabled = false;
      try { await requestChallenge("login", "go"); } catch {}
    }
  }

  async function logout(reason) {
    clearTimeout(expiryTimer);
    try {
      if (walletToken) await api("logout", { wallet_token: walletToken });
    } catch {}
    walletToken = "";
    sessionStorage.removeItem(WALLET_KEY);
    sessionStorage.removeItem("aqx_in");
    if (reason) {
      showScreen("login");
      setError("#e2", new Error("wallet_session_expired"));
      if ($("#e2")) $("#e2").textContent = reason;
      try { await requestChallenge("login", "go"); } catch {}
    } else {
      serviceToken = "";
      sessionStorage.removeItem(SERVICE_KEY);
      identityLogin();
    }
  }

  function installActions() {
    document.addEventListener("click", (event) => {
      const action = event.target.closest("[data-tx]");
      if (action) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (action.dataset.tx === "tr") {
          const route = providerRoutes.find((item) => item.provider_code === "aqx_internal");
          if (route?.enabled) transferDialog();
          else unavailable("التحويل الداخلي غير متاح حاليًا");
        } else {
          unavailable(action.dataset.tx === "dep" ? "الإيداع غير متاح بعد" : "السحب غير متاح بعد");
        }
      }
    }, true);

    if ($("#all")) $("#all").onclick = (event) => {
      event.preventDefault();
      const modal = makeModal("سجل المعاملات", "");
      const table = document.createElement("table");
      const body = document.createElement("tbody");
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

    if ($("#lo")) $("#lo").onclick = (event) => {
      event.preventDefault();
      logout();
    };
  }

  async function start() {
    const app = $("#app");
    if (app) app.classList.add("hide");
    await new Promise((resolve) => setTimeout(resolve, 3600));
    const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const received = fragment.get("aqx_service_session");
    if (received) {
      serviceToken = received;
      sessionStorage.setItem(SERVICE_KEY, serviceToken);
      history.replaceState(null, "", window.location.pathname + window.location.search);
    } else {
      serviceToken = sessionStorage.getItem(SERVICE_KEY) || "";
    }

    if (serviceToken.length < 40) {
      identityLogin();
      return;
    }

    installActions();
    try {
      const savedWalletToken = sessionStorage.getItem(WALLET_KEY) || "";
      if (savedWalletToken.length >= 30) {
        walletToken = savedWalletToken;
        try {
          await api("validate_session", { wallet_token: walletToken });
          await fetchWalletData();
          showApp();
          return;
        } catch {
          sessionStorage.removeItem(WALLET_KEY);
          walletToken = "";
        }
      }
      await loadProfile();
      if ($("#mk")) $("#mk").onclick = createPassword;
      if ($("#go")) $("#go").onclick = loginWallet;
    } catch (error) {
      if (error.status === 401 || error.message === "aqx_identity_session_invalid") {
        sessionStorage.removeItem(SERVICE_KEY);
        identityLogin();
        return;
      }
      showScreen("login");
      setError("#e2", error);
    }
  }

  start().catch((error) => {
    showScreen("login");
    setError("#e2", error);
  });
})();
