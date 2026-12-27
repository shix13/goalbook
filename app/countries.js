"use strict";
/* What money is called where you live. Only names that stay the same for years: no rates, limits or tax rules.
 * To add or correct a country, edit its line. Each one is:
 *   code: [name, currency, how numbers are written, time zones,
 *     everyday accounts, quick savings, investments, extra pay, what the employer already puts aside]
 * Numbers: "en" 1,234.56  "eu" 1.234,56  "sp" 1 234,56  "ch" 1’234.56  "in" 1,23,456.78 */
(root => {
  const LIST = {
    AE: ["United Arab Emirates", "AED", "en", "Asia/Dubai", "bank accounts and cash", "a savings account", "stocks, funds, gold, National Bonds", "any bonus, housing or flight allowance", "your end-of-service benefit"],
    AR: ["Argentina", "ARS", "eu", "America/Argentina", "bank accounts, Mercado Pago, cash", "a savings account or money market fund", "CEDEARs, bonds, funds (FCI), dollars you keep", "aguinaldo (SAC) or side income", "retirement contributions from your pay"],
    AT: ["Austria", "EUR", "eu", "Europe/Vienna", "Girokonto and cash", "Tagesgeld or a savings account", "ETFs, funds, Bausparen", "13th and 14th salary", "your Abfertigung or company pension"],
    AU: ["Australia", "AUD", "en", "Australia/", "everyday accounts and cash", "a high-interest saver or offset account", "super, shares, ETFs", "any bonus, tax refund or side income", "super your employer pays"],
    BD: ["Bangladesh", "BDT", "in", "Asia/Dhaka", "bank accounts, bKash, Nagad, cash", "a savings account or short FDR", "Sanchayapatra, DPS, stocks, gold", "festival (Eid) bonus or side income", "your provident fund"],
    BE: ["Belgium", "EUR", "eu", "Europe/Brussels", "current accounts and cash", "a regulated savings account", "ETFs, funds, pension savings", "13th month or holiday pay", "your group insurance"],
    BH: ["Bahrain", "BHD", "en", "Asia/Bahrain", "bank accounts, BenefitPay, cash", "a savings account", "stocks, funds, sukuk", "any bonus or allowance", "your end-of-service benefit"],
    BR: ["Brazil", "BRL", "eu", "America/Sao_Paulo America/Bahia America/Fortaleza America/Recife America/Manaus America/Belem America/Cuiaba", "bank accounts, Nubank, Mercado Pago, cash", "Tesouro Selic or a CDB with daily liquidity", "Tesouro Direto, CDBs, funds, stocks, previdência", "13º salário, férias or side income", "FGTS"],
    CA: ["Canada", "CAD", "en", "America/Toronto America/Vancouver America/Montreal America/Edmonton America/Winnipeg America/Halifax America/Regina America/St_Johns", "chequing accounts and cash", "a high-interest savings account", "TFSA, RRSP, FHSA, ETFs", "any bonus, tax refund or side income", "the pension or group RRSP from your paycheque"],
    CH: ["Switzerland", "CHF", "ch", "Europe/Zurich", "bank accounts, TWINT, cash", "a savings account", "Pillar 3a, ETFs, funds", "13th salary or bonus", "your pension fund (Pillar 2)"],
    CL: ["Chile", "CLP", "eu", "America/Santiago", "Cuenta RUT, bank accounts, cash", "a savings account or money market fund", "APV, mutual funds, term deposits", "aguinaldo or gratificación", "your AFP"],
    CN: ["China", "CNY", "en", "Asia/Shanghai Asia/Urumqi", "bank accounts, Alipay, WeChat Pay", "Yu'e Bao or a demand deposit", "funds, stocks, gold, personal pension account", "year-end bonus or side income", "your housing provident fund"],
    CO: ["Colombia", "COP", "eu", "America/Bogota", "bank accounts, Nequi, Daviplata, cash", "a high-yield savings account", "CDTs, funds, voluntary pension", "prima or side income", "your pension and cesantías"],
    CZ: ["Czechia", "CZK", "sp", "Europe/Prague", "current accounts and cash", "a savings account (spořicí účet)", "ETFs, funds, pension savings, DIP", "13th salary or bonus", "what your employer adds to your pension savings"],
    DE: ["Germany", "EUR", "eu", "Europe/Berlin", "Girokonto, PayPal, cash", "Tagesgeld", "ETF-Sparplan, Depot, Riester", "Weihnachtsgeld or Urlaubsgeld", "your company pension (bAV)"],
    DK: ["Denmark", "DKK", "eu", "Europe/Copenhagen", "bank accounts and MobilePay", "an opsparingskonto", "aktiesparekonto, funds, own pension savings", "holiday pay or bonus", "your workplace pension"],
    EG: ["Egypt", "EGP", "en", "Africa/Cairo", "bank accounts, InstaPay, wallets, cash", "a savings account", "bank certificates, gold, funds, stocks", "any bonus or side income", "social insurance from your pay"],
    ES: ["Spain", "EUR", "eu", "Europe/Madrid Atlantic/Canary", "current accounts, Bizum, cash", "a cuenta remunerada", "index funds, stocks, plan de pensiones", "pagas extra", "your company pension plan"],
    FI: ["Finland", "EUR", "sp", "Europe/Helsinki", "bank accounts and MobilePay", "a savings account", "osakesäästötili, funds, stocks", "holiday pay (lomaraha)", "TyEL pension from your pay"],
    FR: ["France", "EUR", "sp", "Europe/Paris", "current accounts and cash", "Livret A or LDDS", "PEA, assurance-vie, PER", "13e mois or prime", "PEE or PER collectif from your employer"],
    GB: ["United Kingdom", "GBP", "en", "Europe/London", "current accounts and cash", "an easy-access account, cash ISA or Premium Bonds", "stocks and shares ISA, LISA, SIPP", "any bonus or side income", "your workplace pension"],
    GH: ["Ghana", "GHS", "en", "Africa/Accra", "bank accounts, MoMo, cash", "a savings account or money market fund", "treasury bills, mutual funds, stocks", "13th month or side income", "SSNIT and your Tier 2 pension"],
    GR: ["Greece", "EUR", "eu", "Europe/Athens", "bank accounts and cash", "a savings account", "funds, stocks, government bonds", "Christmas, Easter and holiday pay", "EFKA from your pay"],
    HK: ["Hong Kong", "HKD", "en", "Asia/Hong_Kong", "bank accounts, FPS, PayMe, Octopus", "a savings account", "stocks, ETFs, bonds, voluntary MPF", "double pay or bonus", "your mandatory MPF"],
    HU: ["Hungary", "HUF", "sp", "Europe/Budapest", "bank accounts and cash", "a savings account or money market fund", "government bonds, funds, TBSZ", "13th month, bonus or cafeteria", "employer pension fund payments"],
    ID: ["Indonesia", "IDR", "eu", "Asia/Jakarta Asia/Makassar Asia/Jayapura Asia/Pontianak", "bank accounts, GoPay, OVO, DANA, cash", "a savings account or money market fund", "reksa dana, SBN, stocks, gold", "THR, bonus or side income", "BPJS Ketenagakerjaan (JHT)"],
    IE: ["Ireland", "EUR", "en", "Europe/Dublin", "current accounts, Revolut, cash", "a demand deposit or credit union savings", "PRSA, funds, stocks, State Savings", "any bonus, tax refund or side income", "your workplace pension"],
    IL: ["Israel", "ILS", "en", "Asia/Jerusalem", "bank accounts, Bit, cash", "a savings deposit you can break", "kupat gemel, funds, stocks", "any bonus or holiday gift", "your pension and keren hishtalmut"],
    IN: ["India", "INR", "in", "Asia/Kolkata Asia/Calcutta", "bank accounts, UPI wallets, cash", "a savings account, sweep-in FD or liquid fund", "mutual funds (SIP), stocks, PPF, NPS, gold", "Diwali bonus, variable pay or side income", "EPF"],
    IT: ["Italy", "EUR", "eu", "Europe/Rome", "current accounts, Satispay, cash", "a conto deposito", "PAC, ETFs, BTPs, pension fund", "tredicesima or quattordicesima", "TFR"],
    JP: ["Japan", "JPY", "en", "Asia/Tokyo", "bank accounts, PayPay, Suica, cash", "an ordinary savings account", "NISA, iDeCo, funds", "summer and winter bonuses", "your company pension (DC)"],
    KE: ["Kenya", "KES", "en", "Africa/Nairobi", "bank accounts, M-Pesa, cash", "a money market fund", "SACCO shares, treasury bills and bonds, stocks", "any bonus or side income", "NSSF and your employer's pension"],
    KR: ["South Korea", "KRW", "en", "Asia/Seoul", "bank accounts, KakaoPay, Naver Pay", "a parking account or CMA", "ISA, pension savings, IRP, stocks", "holiday or performance bonus", "National Pension and severance pay"],
    KW: ["Kuwait", "KWD", "en", "Asia/Kuwait", "bank accounts, cash", "a savings account", "stocks, funds, gold", "any bonus or allowance", "your end-of-service benefit"],
    LK: ["Sri Lanka", "LKR", "en", "Asia/Colombo", "bank accounts and cash", "a savings account", "unit trusts, treasury bills, fixed deposits, gold", "festival bonus or side income", "EPF and ETF from your employer"],
    MX: ["Mexico", "MXN", "en", "America/Mexico_City America/Monterrey America/Tijuana America/Cancun America/Merida", "bank accounts, Mercado Pago, cash", "a savings account or BONDDIA", "CETES, funds, stocks, own AFORE savings", "aguinaldo, PTU or side income", "AFORE and INFONAVIT"],
    MY: ["Malaysia", "MYR", "en", "Asia/Kuala_Lumpur Asia/Kuching", "bank accounts, Touch 'n Go eWallet, cash", "a savings account or money market fund", "ASB, unit trusts, stocks, PRS, own EPF top-ups", "year-end or festive bonus", "EPF (KWSP)"],
    NG: ["Nigeria", "NGN", "en", "Africa/Lagos", "bank accounts, OPay, PalmPay, cash", "a savings account or money market fund", "treasury bills, mutual funds, stocks, dollar funds", "13th month or side income", "your pension (RSA)"],
    NL: ["Netherlands", "EUR", "eu", "Europe/Amsterdam", "current accounts and cash", "a spaarrekening", "ETFs, funds, own pension savings", "vakantiegeld or 13th month", "your employer's pension"],
    NO: ["Norway", "NOK", "sp", "Europe/Oslo", "bank accounts and Vipps", "a savings account", "aksjesparekonto, funds, IPS, BSU", "feriepenger or bonus", "your workplace pension (OTP)"],
    NZ: ["New Zealand", "NZD", "en", "Pacific/Auckland", "everyday accounts and cash", "an on-call savings account", "KiwiSaver, shares, ETFs", "any bonus, tax refund or side income", "KiwiSaver from your pay"],
    OM: ["Oman", "OMR", "en", "Asia/Muscat", "bank accounts and cash", "a savings account", "stocks, funds, sukuk, gold", "any bonus or allowance", "your end-of-service benefit"],
    PE: ["Peru", "PEN", "en", "America/Lima", "bank accounts, Yape, Plin, cash", "a high-yield savings account", "term deposits, mutual funds, voluntary AFP", "gratificaciones or side income", "your AFP or ONP, and CTS"],
    PH: ["Philippines", "PHP", "en", "Asia/Manila", "banks, GCash, Maya, wallet", "a savings account or digital bank", "stocks, ETFs, MP2, UITFs", "13th month or side income", "SSS, Pag-IBIG or MP2 from your payslip"],
    PK: ["Pakistan", "PKR", "en", "Asia/Karachi", "bank accounts, JazzCash, Easypaisa, cash", "a savings account or money market fund", "mutual funds, National Savings, stocks, gold", "Eid bonus or side income", "your provident fund and EOBI"],
    PL: ["Poland", "PLN", "sp", "Europe/Warsaw", "bank accounts and cash", "a savings account", "IKE, IKZE, treasury bonds, ETFs", "13th salary or bonus", "PPK from your pay"],
    PT: ["Portugal", "EUR", "eu", "Europe/Lisbon Atlantic/Azores Atlantic/Madeira", "bank accounts, MB WAY, cash", "a savings account or Certificados de Aforro", "PPR, ETFs, funds", "holiday and Christmas allowance", "your company pension plan"],
    QA: ["Qatar", "QAR", "en", "Asia/Qatar", "bank accounts and cash", "a savings account", "stocks, funds, gold", "any bonus or allowance", "your end-of-service benefit"],
    RO: ["Romania", "RON", "eu", "Europe/Bucharest", "bank accounts, Revolut, cash", "a savings account", "Tezaur and Fidelis bonds, ETFs, Pillar 3", "13th salary, holiday vouchers or bonus", "your Pillar 2 pension"],
    SA: ["Saudi Arabia", "SAR", "en", "Asia/Riyadh", "bank accounts, stc pay, cash", "a savings account", "Tadawul stocks, funds, sukuk", "any bonus or allowance", "GOSI and your end-of-service benefit"],
    SE: ["Sweden", "SEK", "sp", "Europe/Stockholm", "bank accounts and Swish", "a savings account", "ISK, funds, stocks", "holiday supplement or bonus", "your tjänstepension"],
    SG: ["Singapore", "SGD", "en", "Asia/Singapore", "bank accounts, PayNow, cash", "a high-interest savings account or Singapore Savings Bonds", "stocks, ETFs, SRS, own CPF top-ups", "13th month (AWS) or bonus", "CPF"],
    TH: ["Thailand", "THB", "en", "Asia/Bangkok", "bank accounts, TrueMoney, cash", "a savings account or money market fund", "RMF, mutual funds, stocks, gold", "year-end bonus or side income", "your provident fund and social security"],
    TR: ["Türkiye", "TRY", "eu", "Europe/Istanbul", "bank accounts and cash", "a time deposit or money market fund", "funds, gold, BES, stocks", "bonus (ikramiye) or side income", "auto-enrolled BES from your pay"],
    TW: ["Taiwan", "TWD", "en", "Asia/Taipei", "bank accounts, LINE Pay, cash", "a savings account", "ETFs, stocks, funds, own labour pension top-ups", "year-end bonus or side income", "the labour pension your employer pays"],
    US: ["United States", "USD", "en", "America/ Pacific/Honolulu", "checking accounts, Venmo, cash", "a high-yield savings or money market account", "401(k), IRA, brokerage account", "any bonus, tax refund or side income", "the 401(k) taken from your paycheck"],
    VN: ["Vietnam", "VND", "eu", "Asia/Ho_Chi_Minh Asia/Saigon", "bank accounts, MoMo, ZaloPay, cash", "a short savings deposit", "gold, stocks, fund certificates, savings deposits", "Tết bonus (13th month)", "social insurance from your pay"],
    ZA: ["South Africa", "ZAR", "en", "Africa/Johannesburg", "bank accounts and cash", "a money market or 32-day notice account", "TFSA, retirement annuity, unit trusts, ETFs", "13th cheque, bonus or tax refund", "your pension or provident fund"],
    ZZ: ["Another country", "", "en", "", "bank accounts, wallets and cash", "a savings account", "stocks, funds, retirement savings", "any bonus or side income", "retirement savings already taken from your pay"]
  };
  const SEPARATORS = {en: {}, in: {indian: true}, eu: {group: ".", point: ","}, sp: {group: " ", point: ","}, ch: {group: "’"}};

  /* The chosen country, or the one a plan from before 2.10 must be in, going by its currency. */
  function code(settings) {
    if (Object.hasOwn(LIST, settings?.country || "")) return settings.country;
    const currency = settings?.currency || "PHP", matches = Object.keys(LIST).filter(key => LIST[key][1] === currency);
    return matches.length === 1 ? matches[0] : "ZZ";
  }
  function get(settings) {
    const key = code(settings), [name, currency, numbers, , everyday, savings, invest, extra, payslip] = LIST[key];
    // Several countries share the euro and only some write 1,234.56, so 1.500 can't safely mean one and a half.
    return {key, name, currency, everyday, savings, invest, extra, payslip, numbers: {...SEPARATORS[numbers], loose: key === "ZZ" && settings?.currency === "EUR"}};
  }

  /* Best guess for someone new: the computer's time zone says where it is better than its language does. */
  function guess(zone = "", language = "") {
    const keys = Object.keys(LIST).filter(key => LIST[key][3]);
    const exact = keys.find(key => LIST[key][3].split(" ").some(z => z === zone || (z.endsWith("/") ? key !== "US" && zone.startsWith(z) : zone.startsWith(`${z}/`))));
    if (exact) return exact;
    const region = (language.split("-").pop() || "").toUpperCase();
    if (/^[A-Z]{2}$/.test(region) && language.includes("-") && Object.hasOwn(LIST, region)) return region;
    return /^America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Detroit|Anchorage|Boise|Indiana|Kentucky)/.test(zone) || zone === "Pacific/Honolulu" ? "US" : "ZZ";
  }
  const all = () => Object.entries(LIST).map(([key, [name, currency]]) => ({key, name, currency})).sort((a, b) => (a.key === "ZZ") - (b.key === "ZZ") || a.name.localeCompare(b.name));
  const currencies = () => [...new Set(Object.values(LIST).map(x => x[1]).filter(Boolean))].sort();

  root.Countries = {LIST, code, get, guess, all, currencies};
})(globalThis);
