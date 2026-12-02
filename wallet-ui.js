(async()=>{const $=s=>document.querySelector(s);const body=document.body;body.style.visibility="hidden";
const AQX_WALLET_API="https://fkiokwwztbyztleeuwks.supabase.co/functions/v1/aqx-wallet-security";
const AQX_WALLET_ANON="sb_publishable_4DCXObCqPUoNnI8ANOo8dA_nRAg0y5_";
function aqxWalletIdentityJwt(){
 const handed=sessionStorage.getItem("aqx_identity_access_token")||"";
 if(handed&&handed.split(".").length===3)return handed;
 return "";
}
async function aqxRequireWallet(){
 const walletToken=sessionStorage.getItem("aqx_wallet_access_token");
 const jwt=aqxWalletIdentityJwt();
 const aqxSessionToken=sessionStorage.getItem("aqx_session_token")||"";
 if(!walletToken||!jwt||!aqxSessionToken){location.replace("login.html");throw new Error("wallet_auth_required");}
 const validation=await fetch(AQX_WALLET_API,{method:"POST",headers:{apikey:AQX_WALLET_ANON,Authorization:"Bearer "+jwt,"Content-Type":"application/json","x-aqx-session":aqxSessionToken},body:JSON.stringify({action:"validate_session",wallet_token:walletToken}),cache:"no-store"});
 const verified=await validation.json().catch(()=>({}));
 if(!validation.ok||verified.ok!==true){sessionStorage.removeItem("aqx_wallet_access_token");location.replace("login.html");throw new Error("wallet_session_invalid");}
 const response=await fetch("https://fkiokwwztbyztleeuwks.supabase.co/rest/v1/rpc/aqx_wallet_my_summary",{method:"POST",headers:{apikey:AQX_WALLET_ANON,Authorization:"Bearer "+jwt,"Content-Type":"application/json","x-aqx-session":aqxSessionToken},body:"{}",cache:"no-store"});
 if(!response.ok)throw new Error("wallet_summary_unavailable");
 const summary=await response.json();
 const historyResponse=await fetch("https://fkiokwwztbyztleeuwks.supabase.co/rest/v1/rpc/aqx_wallet_my_history",{method:"POST",headers:{apikey:AQX_WALLET_ANON,Authorization:"Bearer "+jwt,"Content-Type":"application/json","x-aqx-session":aqxSessionToken},body:JSON.stringify({p_limit:50}),cache:"no-store"});
 summary.history=historyResponse.ok?await historyResponse.json():[];
 return summary;
}
const walletSummary=await aqxRequireWallet();const lang=navigator.language||"ar";const localeMatch=lang.match(/(?:-|_)([A-Za-z]{2})(?:$|-)/);let timeZone="UTC";try{timeZone=Intl.DateTimeFormat().resolvedOptions().timeZone||"UTC";}catch(e){}const zoneRegion={"Africa/Cairo":"EG","Asia/Riyadh":"SA","Asia/Dubai":"AE","Asia/Kuwait":"KW","Asia/Qatar":"QA","Asia/Bahrain":"BH","Asia/Muscat":"OM","Europe/London":"GB","America/New_York":"US","America/Chicago":"US","America/Denver":"US","America/Los_Angeles":"US","America/Toronto":"CA","Australia/Sydney":"AU","Europe/Berlin":"DE","Europe/Paris":"FR","Europe/Rome":"IT","Europe/Madrid":"ES","Europe/Amsterdam":"NL","Europe/Istanbul":"TR","Asia/Karachi":"PK","Asia/Kolkata":"IN"};const region=zoneRegion[timeZone]||(localeMatch?localeMatch[1].toUpperCase():"");const currencyMap={EG:"EGP",US:"USD",GB:"GBP",SA:"SAR",AE:"AED",KW:"KWD",QA:"QAR",BH:"BHD",OM:"OMR",JO:"JOD",MA:"MAD",DZ:"DZD",TN:"TND",TR:"TRY",DE:"EUR",FR:"EUR",IT:"EUR",ES:"EUR",NL:"EUR",CA:"CAD",AU:"AUD",IN:"INR",PK:"PKR"};const currency=currencyMap[region]||"USD";const countryFallback={EG:"مصر",US:"الولايات المتحدة",GB:"المملكة المتحدة",SA:"السعودية",AE:"الإمارات",KW:"الكويت",QA:"قطر",BH:"البحرين",OM:"عُمان",JO:"الأردن",MA:"المغرب",DZ:"الجزائر",TN:"تونس",TR:"تركيا",DE:"ألمانيا",FR:"فرنسا",IT:"إيطاليا",ES:"إسبانيا",NL:"هولندا",CA:"كندا",AU:"أستراليا",IN:"الهند",PK:"باكستان"};let country=countryFallback[region]||(region||"غير محدد");try{if(typeof Intl.DisplayNames==="function")country=new Intl.DisplayNames([lang],{type:"region"}).of(region)||country;}catch(e){}const nav=[["الرئيسية",[["نظرة عامة","wallet.html","⌂"],["إضافة أموال","add-funds.html","＋"],["إرسال الأموال","send.html","⇧"],["سحب الأموال","withdraw.html","⇩"],["استلام الأموال","receive.html","↙"]]],["الحساب والمعاملات",[["سجل العمليات","transactions.html","⇄"],["تحويل العملات","exchange.html","⇆"],["المستفيدون","beneficiaries.html","♙"],["وسائل الدفع","payment-methods.html","▤"],["كشوف الحساب","statements.html","▧"]]],["إدارة المحفظة",[["حدود ورسوم الاستخدام","limits.html","◎"],["الملف الشخصي","profile.html","♙"],["الإعدادات","settings.html","⚙"],["المساعدة والدعم","support.html","?"]]],["السياسات والاتفاقيات",[["مركز السياسات","policies.html","§"]]]];const page=document.body.dataset.page||"wallet";const titles={"wallet":"نظرة عامة","add-funds":"إضافة أموال","send":"إرسال الأموال","withdraw":"سحب الأموال","receive":"استلام الأموال","transactions":"سجل العمليات","exchange":"تحويل العملات","beneficiaries":"المستفيدون","payment-methods":"وسائل الدفع","statements":"كشوف الحساب","limits":"حدود ورسوم الاستخدام","profile":"الملف الشخصي","settings":"الإعدادات","support":"المساعدة والدعم"};const content={"add-funds":'<div class="pagegrid"><section class="formcard"><h3>إضافة أموال إلى المحفظة</h3><div class="field"><label>مبلغ الإيداع (USD)</label><input type="number" min="0" placeholder="0.00"></div><div class="field"><label>وسيلة الإيداع</label><select><option>اختر وسيلة الدفع</option><option>Vodafone Cash</option><option>بطاقة بنكية</option><option>تحويل بنكي</option></select></div><button class="primary" type="button">متابعة</button></section><section class="formcard"><h3>تفاصيل الإيداع</h3><p class="muted">تظهر تفاصيل وسيلة الدفع والمبلغ النهائي قبل تأكيد أي عملية.</p></section></div>',"send":'<div class="pagegrid"><section class="formcard"><h3>بيانات التحويل</h3><div class="field"><label>رقم محفظة المستلم</label><input placeholder="أدخل رقم المحفظة"></div><div class="field"><label>المبلغ (USD)</label><input type="number" placeholder="0.00"></div><div class="field"><label>ملاحظة</label><input placeholder="اختياري"></div><button class="primary" type="button">مراجعة التحويل</button></section><section class="formcard"><h3>قبل التحويل</h3><p class="muted">راجع رقم المستلم والمبلغ والرسوم قبل اعتماد التحويل.</p></section></div>',"withdraw":'<div class="pagegrid"><section class="formcard"><h3>طلب سحب</h3><div class="field"><label>مبلغ السحب (USD)</label><input type="number" placeholder="0.00"></div><div class="field"><label>وسيلة الاستلام</label><select><option>اختر وسيلة الاستلام</option><option>محفظة إلكترونية</option><option>حساب بنكي</option></select></div><div class="field"><label>بيانات الاستلام</label><input placeholder="أدخل بيانات الاستلام"></div><button class="primary" type="button">مراجعة طلب السحب</button></section><section class="formcard"><h3>ملخص السحب</h3><p class="muted">يُعرض صافي المبلغ والرسوم قبل التأكيد.</p></section></div>',"receive":'<div class="pagegrid"><section class="formcard"><h3>بيانات استقبال الأموال</h3><div class="field"><label>رقم المحفظة</label><input value="•••• •••• ••••" readonly></div><button class="secondary" type="button" id="copyWallet">نسخ رقم المحفظة</button></section><section class="formcard"><h3>استقبال التحويلات</h3><p class="muted">استخدم بيانات محفظتك لاستقبال التحويلات من مستخدمي AQX.</p></section></div>',"transactions":'<section class="panel"><h3>سجل العمليات المالية</h3><div class="tablewrap"><table class="tx"><thead><tr><th>التاريخ</th><th>نوع العملية</th><th>المرجع</th><th>المبلغ</th><th>الحالة</th></tr></thead><tbody><tr><td colspan="5"><div class="empty"><b>لا توجد عمليات مسجلة</b>ستظهر هنا تفاصيل معاملات محفظتك عند توفرها.</div></td></tr></tbody></table></div></section>',"exchange":'<div class="pagegrid"><section class="formcard"><h3>تحويل العملات</h3><div class="field"><label>من</label><select><option>USD — الدولار الأمريكي</option></select></div><div class="field"><label>إلى</label><select><option>'+currency+' — '+country+'</option></select></div><div class="field"><label>المبلغ</label><input type="number" placeholder="0.00"></div><button class="primary" type="button">احتساب التحويل</button></section><section class="formcard"><h3>سعر الصرف</h3><p class="muted">يُعرض السعر المعتمد ومصدره وتوقيت تحديثه قبل تنفيذ أي تحويل.</p></section></div>',"beneficiaries":'<section class="panel"><h3>المستفيدون المحفوظون</h3><div class="empty"><b>لا يوجد مستفيدون محفوظون</b>يمكن إدارة قائمة المستفيدين من هذه الصفحة.</div><button class="primary" type="button">إضافة مستفيد</button></section>',"payment-methods":'<section class="panel"><h3>وسائل الدفع المرتبطة</h3><div class="empty"><b>لا توجد وسائل دفع مرتبطة</b>ستتم إدارة وسائل الإيداع والسحب من هذه الصفحة.</div><button class="primary" type="button">إضافة وسيلة دفع</button></section>',"statements":'<section class="formcard"><h3>كشوف الحساب</h3><div class="field"><label>الفترة</label><select><option>الشهر الحالي</option><option>الشهر السابق</option><option>آخر 90 يومًا</option></select></div><button class="primary" type="button">عرض كشف الحساب</button></section>',"limits":'<section class="pagegrid"><div class="panel"><h3>حدود الاستخدام</h3><div class="empty"><b>حدود الإيداع والسحب والتحويل</b>تُعرض الحدود المعتمدة حسب مستوى التحقق ونوع العملية.</div></div><div class="panel"><h3>الرسوم</h3><div class="empty"><b>رسوم المحفظة</b>تظهر الرسوم بوضوح قبل تنفيذ كل عملية.</div></div></section>',"profile":'<section class="formcard"><h3>بيانات صاحب المحفظة</h3><div class="field"><label>الاسم</label><input placeholder="الاسم المسجل"></div><div class="field"><label>البريد الإلكتروني</label><input type="email" placeholder="البريد الإلكتروني"></div><div class="field"><label>رقم الهاتف</label><input type="tel" placeholder="رقم الهاتف"></div><button class="primary" type="button">حفظ التغييرات</button></section>',"settings":'<section class="pagegrid"><div class="formcard"><h3>تفضيلات العرض</h3><div class="field"><label>اللغة</label><select><option>العربية</option><option>English</option></select></div><div class="field"><label>العملة المحلية</label><input value="'+currency+' — '+country+'" readonly></div></div><div class="formcard"><h3>إعدادات الحساب</h3><p class="muted">إدارة تفضيلات الإشعارات وبيانات الحساب.</p></div></section>',"support":'<section class="formcard"><h3>مركز المساعدة</h3><div class="field"><label>موضوع الطلب</label><select><option>استفسار عن المحفظة</option><option>مشكلة في معاملة</option><option>مشكلة في الحساب</option></select></div><div class="field"><label>تفاصيل الطلب</label><textarea rows="5" placeholder="اكتب تفاصيل طلبك"></textarea></div><button class="primary" type="button">إرسال الطلب</button></section>'};const sidebar='<div class="sidebarveil" id="veil"></div><aside class="sidebar" id="sidebar"><div class="sidehead"><b>القائمة الرئيسية</b><button class="close" id="close" aria-label="إغلاق">×</button></div><div class="visitor"><strong id="sideDate">—</strong><small id="sideTime">—</small><small>'+country+' · '+timeZone+'</small><div class="walletid"><span>رقم المحفظة</span><b>•••• •••• ••••</b></div></div>'+nav.map(g=>'<div class="navgroup"><h4>'+g[0]+'</h4>'+g[1].map(n=>'<a class="navlink '+(n[1]===location.pathname.split("/").pop()?'active':'')+'" href="'+n[1]+'"><span class="navico">'+n[2]+'</span>'+n[0]+'</a>').join("")+'</div>').join("")+'</aside>';document.body.insertAdjacentHTML("beforeend",sidebar);const title=titles[page]||"نظرة عامة";const main=$(".maincontent");if(main){if(page==="wallet"){main.innerHTML='<section class="hero"><div class="herohead"><span>إجمالي الرصيد</span><strong>AQX UNIVERSAL WALLET</strong></div><div class="amount"><label>الرصيد المتاح</label><strong>— USD</strong><small>— '+currency+' · '+country+'</small></div><div class="herofoot"><span>رقم المحفظة</span><span class="number" id="walletNumber">•••• •••• •••• <button class="eye" id="toggleNumber" aria-label="إظهار أو إخفاء رقم المحفظة">◉</button></span></div></section><section class="stats"><article class="stat"><label>الرصيد المعلّق</label><strong>— USD</strong></article><article class="stat"><label>إجمالي الإيداعات</label><strong>— USD</strong></article><article class="stat"><label>إجمالي السحوبات</label><strong>— USD</strong></article></section><section class="panel wallet-chart-panel" style="margin:18px 0;padding:18px;border-radius:18px;background:var(--panel);border:1px solid var(--line)"><div class="sectiontitle"><h2>النشاط المالي</h2><div class="wallet-periods" style="display:flex;gap:6px;flex-wrap:wrap"><button type="button" data-wallet-period="daily" class="primary">يومي</button><button type="button" data-wallet-period="weekly" class="secondary">أسبوعي</button><button type="button" data-wallet-period="monthly" class="secondary">شهري</button><button type="button" data-wallet-period="yearly" class="secondary">سنوي</button></div></div><div id="walletChartBars" style="height:160px;display:flex;align-items:end;gap:7px;padding:12px 4px;border-bottom:1px solid var(--line)"><i style="display:block;flex:1;height:5%;min-height:4px;border-radius:6px 6px 0 0;background:linear-gradient(180deg,var(--gold),var(--sky,#3b86d6));opacity:.9"></i><i style="display:block;flex:1;height:5%;min-height:4px;border-radius:6px 6px 0 0;background:linear-gradient(180deg,var(--gold),var(--sky,#3b86d6));opacity:.9"></i><i style="display:block;flex:1;height:5%;min-height:4px;border-radius:6px 6px 0 0;background:linear-gradient(180deg,var(--gold),var(--sky,#3b86d6));opacity:.9"></i><i style="display:block;flex:1;height:5%;min-height:4px;border-radius:6px 6px 0 0;background:linear-gradient(180deg,var(--gold),var(--sky,#3b86d6));opacity:.9"></i><i style="display:block;flex:1;height:5%;min-height:4px;border-radius:6px 6px 0 0;background:linear-gradient(180deg,var(--gold),var(--sky,#3b86d6));opacity:.9"></i><i style="display:block;flex:1;height:5%;min-height:4px;border-radius:6px 6px 0 0;background:linear-gradient(180deg,var(--gold),var(--sky,#3b86d6));opacity:.9"></i><i style="display:block;flex:1;height:5%;min-height:4px;border-radius:6px 6px 0 0;background:linear-gradient(180deg,var(--gold),var(--sky,#3b86d6));opacity:.9"></i><i style="display:block;flex:1;height:5%;min-height:4px;border-radius:6px 6px 0 0;background:linear-gradient(180deg,var(--gold),var(--sky,#3b86d6));opacity:.9"></i><i style="display:block;flex:1;height:5%;min-height:4px;border-radius:6px 6px 0 0;background:linear-gradient(180deg,var(--gold),var(--sky,#3b86d6));opacity:.9"></i><i style="display:block;flex:1;height:5%;min-height:4px;border-radius:6px 6px 0 0;background:linear-gradient(180deg,var(--gold),var(--sky,#3b86d6));opacity:.9"></i><i style="display:block;flex:1;height:5%;min-height:4px;border-radius:6px 6px 0 0;background:linear-gradient(180deg,var(--gold),var(--sky,#3b86d6));opacity:.9"></i><i style="display:block;flex:1;height:5%;min-height:4px;border-radius:6px 6px 0 0;background:linear-gradient(180deg,var(--gold),var(--sky,#3b86d6));opacity:.9"></i></div><p id="walletChartCaption" class="muted" style="margin-top:10px">جارٍ تحميل النشاط المالي…</p></section><div class="wallet-ad-wrap" style="display:flex;justify-content:center;margin:18px 0"><div style="width:300px;height:250px;max-width:100%;border:1px dashed var(--gold);border-radius:14px;display:grid;place-content:center;text-align:center;color:var(--muted);background:var(--panel2,#15243a)">مساحة إعلانية<small>300 × 250</small></div></div><div class="sectiontitle"><h2>الخدمات المالية</h2></div><section class="actions">'+[['＋','إضافة أموال','add-funds.html','إيداع رصيد في المحفظة'],['⇧','إرسال الأموال','send.html','تحويل إلى محفظة أخرى'],['⇩','سحب الأموال','withdraw.html','سحب إلى وسيلة دفع'],['↙','استلام الأموال','receive.html','استقبال التحويلات']].map(a=>'<a class="action" href="'+a[2]+'"><i>'+a[0]+'</i><b>'+a[1]+'</b><small>'+a[3]+'</small></a>').join("")+'</section><div class="sectiontitle"><h2>حركة الحساب</h2><a class="muted" href="transactions.html">عرض السجل</a></div><section class="grid2"><article class="panel"><h3>آخر العمليات</h3><div class="empty"><b>لا توجد عمليات مالية حتى الآن</b>سيظهر سجل معاملاتك هنا.</div></article><article class="panel"><h3>ملخص الحساب</h3><div class="securityline">عملة العرض الأساسية<small>الدولار الأمريكي (USD)</small></div><div class="securityline">العملة المحلية<small>'+currency+' · '+country+'</small></div></article></section>';}else{main.innerHTML='<div class="sectiontitle"><h2>'+title+'</h2></div>'+(content[page]||"");}}if(page==="transactions"){
 const tbody=main?.querySelector(".tx tbody");
 const rows=Array.isArray(walletSummary.history)?walletSummary.history.filter(item=>item.currency==="USD"):[];
 if(tbody){
  tbody.innerHTML="";
  if(!rows.length){
   const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=5;td.textContent="لا توجد معاملات مسجلة في السجل المتاح.";tr.appendChild(td);tbody.appendChild(tr);
  }else{
   const directions={credit:"إيداع",debit:"خصم",transfer_in:"تحويل وارد",transfer_out:"تحويل صادر",hold:"حجز",release:"تحرير"};
   const statuses={posted:"مكتملة",pending:"قيد المعالجة",failed:"فشلت",reversed:"معكوسة",held:"معلّقة"};
   rows.forEach(item=>{
    const tr=document.createElement("tr");
    const values=[item.created_at?new Date(item.created_at).toLocaleString(lang):"",directions[item.direction]||item.direction||"عملية",item.transaction_id||"",fmtAmount(item.amount,item.currency||"USD"),statuses[item.status]||item.status||"غير محدد"];
    values.forEach(value=>{const td=document.createElement("td");td.textContent=String(value);tr.appendChild(td);});
    tbody.appendChild(tr);
   });
  }
 }
}
if(page==="receive"){
 const input=main?.querySelector('input[readonly]');
 if(input&&walletSummary.wallet_number)input.value=walletSummary.wallet_number;
}
if(main){
 const readiness=document.createElement("div");
 readiness.className="panel wallet-engine-status";
 readiness.style.cssText="margin:0 0 16px;padding:12px 16px;border:1px solid #b78b43;border-radius:12px;background:#3a2c1722;color:inherit;line-height:1.8";
 readiness.textContent="حالة المحرك المالي: رصيد USD ودفتر الأستاذ متصلان بقاعدة AQX. التحويلات داخل AQX متاحة؛ سحب Vodafone Cash يتطلب توثيق وسيلة السحب ومراجعة يدوية؛ الإيداع الخارجي غير مفعّل.";
 main.prepend(readiness);
 if(["add-funds","exchange","beneficiaries","statements","limits","profile","support"].includes(page)){
  main.querySelectorAll("button.primary").forEach(button=>{
   button.disabled=true;
   button.textContent="غير متاح حاليًا";
   button.style.opacity=".55";
   button.style.cursor="not-allowed";
  });
 }
}

async function aqxWalletService(action, extra={}){
 const token=sessionStorage.getItem("aqx_wallet_access_token")||"";
 const jwt=aqxWalletIdentityJwt();
 const aqxSession=sessionStorage.getItem("aqx_session_token")||"";
 const response=await fetch("https://fkiokwwztbyztleeuwks.supabase.co/functions/v1/aqx-wallet-service",{
  method:"POST",
  headers:{apikey:AQX_WALLET_ANON,Authorization:"Bearer "+jwt,"Content-Type":"application/json","x-aqx-session":aqxSession},
  body:JSON.stringify({action,wallet_token:token,...extra}),
  cache:"no-store"
 });
 const result=await response.json().catch(()=>({}));
 if(!response.ok||result.ok!==true)throw new Error(result.error||"wallet_service_unavailable");
 return result.data??result;
}
function aqxWalletNode(tag,cls,text){
 const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;
}
function aqxWalletField(parent,labelText,type,placeholder){
 const wrap=aqxWalletNode("div","field");wrap.append(aqxWalletNode("label","",labelText));
 const input=aqxWalletNode("input");input.type=type;input.placeholder=placeholder||"";
 if(type==="number"){input.min="0.01";input.step="0.01";}
 wrap.append(input);parent.append(wrap);return input;
}
async function renderWalletPaymentMethods(){
 main.replaceChildren();
 const panel=aqxWalletNode("section","formcard");
 panel.append(aqxWalletNode("h3","","وسيلة السحب المحفوظة"));
 panel.append(aqxWalletNode("p","muted","أدخل رقم Vodafone Cash الخاص بك. يُحفظ الرقم مشفرًا، ولا يظهر كاملًا بعد الحفظ."));
 const phone=aqxWalletField(panel,"رقم Vodafone Cash","tel","01xxxxxxxxx");
 const save=aqxWalletNode("button","primary","حفظ رقم السحب");save.type="button";panel.append(save);
 const status=aqxWalletNode("p","muted","");status.setAttribute("role","status");panel.append(status);
 const list=aqxWalletNode("div","tx-list");panel.append(list);main.append(panel);
 async function refresh(){
  const data=await aqxWalletService("withdrawal_destination_list");
  list.replaceChildren();
  const rows=Array.isArray(data)?data:[];
  if(!rows.length){list.append(aqxWalletNode("p","muted","لا توجد وسيلة سحب محفوظة."));return rows;}
  rows.forEach(row=>{
   const line=aqxWalletNode("div","securityline");
   line.append(aqxWalletNode("b","",row.destination_type==="vodafone_cash"?"Vodafone Cash":row.destination_type));
   line.append(aqxWalletNode("small","",(row.masked_destination||"")+" · "+(row.verification_status==="verified"?"تم التحقق":row.verification_status==="pending_verification"?"بانتظار التحقق":"غير متاح")));
   list.append(line);
  });
  return rows;
 }
 save.addEventListener("click",async()=>{
  const value=phone.value.trim();
  if(!/^01[0125][0-9]{8}$/.test(value)){status.textContent="أدخل رقم Vodafone Cash مصريًا صحيحًا.";return;}
  save.disabled=true;status.textContent="جارٍ حفظ الرقم بشكل مشفر…";
  try{
   const result=await aqxWalletService("withdrawal_destination_save",{destination_type:"vodafone_cash",destination_value:value});
   phone.value="";status.textContent="تم حفظ الرقم. حالة الوسيلة: بانتظار التحقق قبل إتاحة السحب.";
   await refresh();
  }catch(error){status.textContent="تعذر حفظ الرقم: "+error.message;}
  finally{save.disabled=false;}
 });
 try{await refresh();}catch(error){status.textContent="تعذر تحميل وسائل السحب: "+error.message;}
}
async function renderWalletWithdraw(){
 main.replaceChildren();
 const panel=aqxWalletNode("section","formcard");
 panel.append(aqxWalletNode("h3","","طلب سحب عبر Vodafone Cash"));
 panel.append(aqxWalletNode("p","muted","يُسجل طلب السحب بالدولار الأمريكي، ويُحسب المقابل بالجنيه المصري وفق سعر الصرف النشط. تتم مراجعة التحويل يدويًا."));
 const amount=aqxWalletField(panel,"مبلغ السحب (USD)","number","0.00");
 const quote=aqxWalletNode("p","muted","");panel.append(quote);
 const submit=aqxWalletNode("button","primary","إرسال طلب السحب");submit.type="button";panel.append(submit);
 const status=aqxWalletNode("p","muted","");status.setAttribute("role","status");panel.append(status);
 const destination=aqxWalletNode("div","securityline");panel.append(destination);
 const history=aqxWalletNode("section","formcard");history.append(aqxWalletNode("h3","","طلبات السحب السابقة"));main.append(panel,history);
 let verified=false;
 try{
  const rows=await aqxWalletService("withdrawal_destination_list");
  const list=Array.isArray(rows)?rows:[];
  const target=list.find(x=>x.destination_type==="vodafone_cash"&&x.verification_status==="verified");
  verified=!!target;
  destination.textContent=target?"وسيلة السحب المعتمدة: "+target.masked_destination:"لا توجد وسيلة Vodafone Cash مؤكدة. احفظ رقمك من صفحة وسائل الدفع وانتظر التحقق.";
  submit.disabled=!verified;
  submit.style.opacity=verified?"1":".55";
  const requests=await aqxWalletService("withdrawal_history");
  const records=Array.isArray(requests)?requests:[];
  if(!records.length)history.append(aqxWalletNode("p","muted","لا توجد طلبات سحب سابقة."));
  records.forEach(r=>{
   const line=aqxWalletNode("div","securityline");
   line.append(aqxWalletNode("b","",r.request_no||"طلب سحب"));
   line.append(aqxWalletNode("small","",Number(r.amount_usd).toFixed(2)+" USD · "+Number(r.amount_egp).toFixed(2)+" EGP · "+r.status+" · "+new Date(r.created_at).toLocaleString(lang)));
   history.append(line);
  });
 }catch(error){status.textContent="تعذر تحميل بيانات السحب: "+error.message;submit.disabled=true;}
 submit.addEventListener("click",async()=>{
  const value=Number(amount.value);
  if(!verified){status.textContent="يجب التحقق من وسيلة السحب أولًا.";return;}
  if(!Number.isFinite(value)||value<=0){status.textContent="أدخل مبلغًا صحيحًا أكبر من صفر.";return;}
  submit.disabled=true;status.textContent="جارٍ تسجيل طلب السحب وحجز المبلغ…";
  try{
   const result=await aqxWalletService("vodafone_withdrawal_request",{amount_usd:value,idempotency_key:crypto.randomUUID()});
   status.textContent="تم تسجيل طلبك "+result.request_no+" بمبلغ "+Number(result.amount_usd).toFixed(2)+" USD (ما يعادل "+Number(result.amount_egp).toFixed(2)+" EGP).";
   amount.value="";
   setTimeout(()=>location.reload(),800);
  }catch(error){status.textContent="تعذر تسجيل طلب السحب: "+error.message;submit.disabled=false;}
 });
}
async function renderWalletSend(){
 main.replaceChildren();
 const panel=aqxWalletNode("section","formcard");
 panel.append(aqxWalletNode("h3","","تحويل داخلي بين محافظ AQX"));
 panel.append(aqxWalletNode("p","muted","التحويل بالدولار الأمريكي فقط. تأكد من رقم محفظة المستلم قبل التأكيد."));
 const recipient=aqxWalletField(panel,"رقم محفظة المستلم","text","AQW-XXXXXXXXXXXXXXXX");
 const amount=aqxWalletField(panel,"المبلغ (USD)","number","0.00");
 const note=aqxWalletField(panel,"ملاحظة اختيارية","text","ملاحظة التحويل");
 const submit=aqxWalletNode("button","primary","مراجعة التحويل");submit.type="button";panel.append(submit);
 const status=aqxWalletNode("p","muted","");status.setAttribute("role","status");panel.append(status);
 main.append(panel);
 submit.addEventListener("click",async()=>{
  const wallet=recipient.value.trim().toUpperCase(),value=Number(amount.value),memo=note.value.trim();
  if(!/^AQW-[A-Z0-9]{16}$/.test(wallet)){status.textContent="رقم المحفظة غير صحيح.";return;}
  if(!Number.isFinite(value)||value<=0){status.textContent="أدخل مبلغًا صحيحًا أكبر من صفر.";return;}
  if(!window.confirm("تأكيد تحويل "+value.toFixed(2)+" USD إلى المحفظة "+wallet+"؟"))return;
  submit.disabled=true;status.textContent="جارٍ تنفيذ التحويل…";
  try{
   const result=await aqxWalletService("transfer",{recipient_wallet_number:wallet,amount:value,currency_code:"USD",idempotency_key:crypto.randomUUID(),note:memo});
   status.textContent="تم التحويل بنجاح. رقم العملية: "+(result.sender_transaction_id||"تم التسجيل");
   recipient.value="";amount.value="";note.value="";
   setTimeout(()=>location.reload(),900);
  }catch(error){status.textContent=error.message==="insufficient_wallet_balance"?"الرصيد غير كافٍ.":"تعذر تنفيذ التحويل: "+error.message;submit.disabled=false;}
 });
}
if(page==="send")await renderWalletSend();
if(page==="payment-methods")await renderWalletPaymentMethods();
if(page==="withdraw")await renderWalletWithdraw();
const centralAccounts=(Array.isArray(walletSummary.accounts)?walletSummary.accounts:[]).filter(a=>a.scope==="central"&&a.status==="active");
const walletAccount=centralAccounts.find(a=>a.currency==="USD")||null;
const walletBalance=walletAccount?Number(walletAccount.balance||0):0;
const walletCurrency=walletAccount?.currency||"غير محدد";
const fmtAmount=(n,c)=>new Intl.NumberFormat(lang,{minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(n||0))+" "+c;
const balanceNode=main?.querySelector(".amount strong");
if(balanceNode)balanceNode.textContent=fmtAmount(walletBalance,walletCurrency);
const localEquivalent=main?.querySelector(".amount small");
if(localEquivalent){
 localEquivalent.hidden=false;
 if(walletCurrency==="USD"&&currency){
  try{
   const fxResponse=await fetch("https://fkiokwwztbyztleeuwks.supabase.co/rest/v1/rpc/aqx_wallet_my_fx_quote",{method:"POST",headers:{apikey:AQX_WALLET_ANON,Authorization:"Bearer "+aqxWalletIdentityJwt(),"Content-Type":"application/json","x-aqx-session":sessionStorage.getItem("aqx_session_token")||""},body:JSON.stringify({p_quote_currency:currency}),cache:"no-store"});
   const fx=fxResponse.ok?await fxResponse.json():null;
   if(fx?.ok&&Number(fx.rate)>0)localEquivalent.textContent=fmtAmount(walletBalance*Number(fx.rate),currency)+" · "+country+" (سعر الصرف المعتمد)";
   else localEquivalent.textContent="سعر التحويل إلى "+currency+" غير متاح حاليًا";
  }catch(e){localEquivalent.textContent="تعذر تحميل سعر العملة المحلية"}
 }else{
  localEquivalent.textContent="العملة المسجلة للحساب: "+walletCurrency+" — لا يوجد سعر تحويل معتمد لهذه العملة إلى "+currency;
 }
}
async function renderWalletChart(period){
 const headers={apikey:AQX_WALLET_ANON,Authorization:"Bearer "+aqxWalletIdentityJwt(),"Content-Type":"application/json","x-aqx-session":sessionStorage.getItem("aqx_session_token")||""};
 const response=await fetch("https://fkiokwwztbyztleeuwks.supabase.co/rest/v1/rpc/aqx_wallet_my_chart",{method:"POST",headers,body:JSON.stringify({p_period:period}),cache:"no-store"});
 if(!response.ok)throw new Error("wallet_chart_unavailable");
 const data=await response.json(),points=Array.isArray(data.points)?data.points:[];
 const bars=Array.from(document.querySelectorAll("#walletChartBars i"));
 const values=points.map(p=>Math.abs(Number(p.amount)||0)),max=Math.max(0,...values);
 bars.forEach((bar,index)=>{const pi=bars.length<=1?0:Math.round(index*(points.length-1)/(bars.length-1));const value=values[pi]||0;bar.style.height=(max?Math.max(5,value/max*100):5)+"%";bar.title=points[pi]?fmtAmount(points[pi].amount,"USD"):"0 USD"});
 document.querySelectorAll("[data-wallet-period]").forEach(button=>{const active=button.dataset.walletPeriod===period;button.classList.toggle("primary",active);button.classList.toggle("secondary",!active)});
 const total=values.reduce((a,b)=>a+b,0);
 const caption=period==="daily"?"آخر 24 ساعة":period==="weekly"?"آخر 7 أيام":period==="monthly"?"آخر 30 يومًا":"آخر 12 شهرًا";
 $("walletChartCaption").textContent=points.length?"النشاط خلال "+caption+" · صافي الحركة: "+fmtAmount(total,"USD"):"لا توجد بيانات نشاط لهذه الفترة.";
}
document.querySelectorAll("[data-wallet-period]").forEach(button=>button.addEventListener("click",()=>renderWalletChart(button.dataset.walletPeriod).catch(error=>{$("walletChartCaption").textContent="تعذر تحميل الرسم البياني حاليًا."})));
renderWalletChart("daily").catch(error=>{$("walletChartCaption").textContent="تعذر تحميل الرسم البياني حاليًا."});
const walletNumber=String(walletSummary.wallet_number||"");
const numberNode=$("#walletNumber");
if(numberNode){numberNode.dataset.full=walletNumber;numberNode.childNodes[0].textContent=walletNumber?"•••• •••• "+walletNumber.slice(-4)+" ":"غير متاح ";}
const stats=main?.querySelectorAll(".stats .stat");
if(stats?.length>=3){
 const metrics=walletSummary.metrics||{};
 const vals=[fmtAmount(metrics.pending||0,"USD"),fmtAmount(metrics.deposits||0,"USD"),fmtAmount(metrics.withdrawals||0,"USD")];
 const labels=["الرصيد المعلّق","إجمالي الإيداعات","إجمالي السحوبات"];
 stats.forEach((node,i)=>{const label=node.querySelector("label"),value=node.querySelector("strong");if(label)label.textContent=labels[i];if(value)value.textContent=String(vals[i]);});
}
const historyRows=Array.isArray(walletSummary.history)?walletSummary.history:[];
const recentBox=main?.querySelector(".grid2 .panel .empty");
if(recentBox){
 if(!historyRows.length){recentBox.innerHTML="<b>لا توجد معاملات مسجلة في السجل المتاح.</b>لم يتم إنشاء أي معاملات تجريبية.";}
 else{
  const esc=v=>String(v??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  const dir={credit:"إيداع",debit:"خصم",transfer_in:"تحويل وارد",transfer_out:"تحويل صادر",hold:"مبلغ معلّق",release:"تحرير مبلغ"};
  const stat={posted:"مكتملة",pending:"قيد المعالجة",failed:"فشلت",reversed:"معكوسة",held:"معلّقة"};
  recentBox.outerHTML='<div class="tx-list">'+historyRows.slice(0,5).map(x=>'<div class="securityline"><b>'+esc(dir[x.direction]||x.direction||"عملية")+'</b><small>'+esc(fmtAmount(x.amount,x.currency||walletCurrency))+' · '+esc(stat[x.status]||x.status||"غير محدد")+'<br>'+esc(x.created_at?new Date(x.created_at).toLocaleString(lang):"")+'</small></div>').join("")+'</div>';
 }
}
let lastWalletValidation=Date.now(),walletValidationBusy=false;
async function refreshWalletSession(){
 if(walletValidationBusy||Date.now()-lastWalletValidation<240000)return;
 walletValidationBusy=true;
 try{
  const jwt=aqxWalletIdentityJwt(),walletToken=sessionStorage.getItem("aqx_wallet_access_token")||"",aqxSession=sessionStorage.getItem("aqx_session_token")||"";
  const response=await fetch(AQX_WALLET_API,{method:"POST",headers:{apikey:AQX_WALLET_ANON,Authorization:"Bearer "+jwt,"Content-Type":"application/json","x-aqx-session":aqxSession},body:JSON.stringify({action:"validate_session",wallet_token:walletToken}),cache:"no-store"});
  const result=await response.json().catch(()=>({}));
  if(!response.ok||result.ok!==true){sessionStorage.removeItem("aqx_wallet_access_token");location.replace("login.html");return;}
  lastWalletValidation=Date.now();
 }catch(e){console.warn("AQX wallet session refresh failed",e);}
 finally{walletValidationBusy=false;}
}
["pointerdown","keydown","touchstart","scroll"].forEach(name=>document.addEventListener(name,refreshWalletSession,{passive:true}));
const updateClock=()=>{const now=new Date();const d=new Intl.DateTimeFormat(navigator.language,{weekday:"long",year:"numeric",month:"long",day:"numeric",timeZone}).format(now);const t=new Intl.DateTimeFormat(navigator.language,{hour:"2-digit",minute:"2-digit",second:"2-digit",timeZone}).format(now);$("#sideDate").textContent=d;$("#sideTime").textContent=t;};updateClock();setInterval(updateClock,1000);const open=()=>body.classList.add("menuopen"),close=()=>body.classList.remove("menuopen");$("#openMenu").addEventListener("click",open);$("#close").addEventListener("click",close);$("#veil").addEventListener("click",close);document.addEventListener("keydown",e=>{if(e.key==="Escape")close()});const toggle=$("#toggleNumber");if(toggle)toggle.addEventListener("click",()=>{const n=$("#walletNumber");const visible=n.dataset.visible==="1";n.dataset.visible=visible?"0":"1";n.childNodes[0].textContent=visible?"•••• •••• "+String(n.dataset.full||"").slice(-4)+" ":String(n.dataset.full||"")+" ";});const copy=$("#copyWallet");if(copy)copy.addEventListener("click",()=>{if(walletSummary.wallet_number)navigator.clipboard?.writeText(walletSummary.wallet_number);});body.style.visibility="visible";})().catch(error=>{console.error("AQX wallet access:",error);sessionStorage.removeItem("aqx_wallet_access_token");location.replace("login.html");});