/* Final Pay & COE Generator (PH) — pure logic. No DOM, no network, no storage.
   Money is BigInt centavos. Percentages are BigInt with 3 decimal places
   (RS units per 1%), so 20% is 20000n and 100% is HUNDRED. Every peso figure is
   rounded half away from zero to a whole centavo.
   Works as a browser global (window.FinalPay) and a CommonJS module. */
(function (root) {
  "use strict";

  var RS = 1000n;              // rate units per 1%
  var HUNDRED = 100n * RS;     // 100%
  var MAX_MONEY = 10n ** 13n;  // 100 billion pesos in centavos: far beyond any payroll run

  /* Separation causes. `pay` prefills the two separation-pay fields — months of pay
     per credited year of service, and the statutory floor in months — both editable.
     Authorized-cause rates are from the Labor Code as renumbered by DOLE Department
     Advisory No. 01, series of 2015. */
  var CAUSES = {
    resignation: {
      label: "Resignation", pay: null, taxExemptSeparation: false,
      note: "Resignation carries no statutory separation pay. Enter an amount only if a company policy, contract or CBA grants one."
    },
    endOfContract: {
      label: "End of contract / project completion", pay: null, taxExemptSeparation: false,
      note: "Completion of a fixed term or project ends employment without statutory separation pay unless a policy or contract grants one."
    },
    redundancy: {
      label: "Redundancy or installation of labour-saving devices", pay: { factorMonths: "1", floorMonths: "1" },
      taxExemptSeparation: true,
      note: "Labor Code Art. 298: one (1) month pay, or one (1) month pay per year of service, whichever is higher."
    },
    retrenchment: {
      label: "Retrenchment or closure not due to serious losses", pay: { factorMonths: "0.5", floorMonths: "1" },
      taxExemptSeparation: true,
      note: "Labor Code Art. 298: one (1) month pay, or one-half (1/2) month pay per year of service, whichever is higher."
    },
    disease: {
      label: "Disease / health ground", pay: { factorMonths: "0.5", floorMonths: "1" },
      taxExemptSeparation: true,
      note: "Labor Code Art. 299: one (1) month salary, or one-half (1/2) month salary per year of service, whichever is greater."
    },
    justCause: {
      label: "Dismissal for just cause", pay: null, taxExemptSeparation: false,
      note: "Dismissal for a just cause under Labor Code Art. 297 carries no separation pay. Earned wages, leave conversion and 13th month pay are still due."
    },
    retirement: {
      label: "Retirement", pay: null, taxExemptSeparation: true,
      note: "Retirement pay depends on the retirement plan, or on Labor Code Art. 302 where no plan applies. Enter the amount your plan or the law gives — this tool does not compute it."
    },
    death: {
      label: "Death of the employee", pay: null, taxExemptSeparation: true,
      note: "Amounts are paid to the heirs. Separation benefits received because of death are excluded from income tax (NIRC Sec. 32(B)(6)(b))."
    }
  };

  /* Default BIR graduated income tax table for compensation income, effective
     1 January 2023 onwards (NIRC Sec. 24(A) as amended by RA 10963 "TRAIN").
     Every row is editable in the page and labelled "verify against the current rules".
     over = lower bound of the band (centavos), base = tax on that bound, rate = % on the excess. */
  var TAX_TABLE_2023 = [
    { over: 0n, base: 0n, rate: 0n },
    { over: 25000000n, base: 0n, rate: 15n * RS },
    { over: 40000000n, base: 2250000n, rate: 20n * RS },
    { over: 80000000n, base: 10250000n, rate: 25n * RS },
    { over: 200000000n, base: 40250000n, rate: 30n * RS },
    { over: 800000000n, base: 220250000n, rate: 35n * RS }
  ];

  /* Day-divisors from the DOLE Handbook on Workers' Statutory Monetary Benefits.
     Editable in the page; these are the commonly used factors, not a ruling.
     365 against 393.5: DOLE Bureau of Working Conditions slides, 2019 (README, rules table).
     The last factor is 393.8 in a year with four special days; the user types that one. */
  var DAY_DIVISORS = {
    "261": "261 — 5 rest days a week (Mon–Fri)",
    "313": "313 — 1 rest day a week (Mon–Sat)",
    "365": "365 — rest days and holidays paid but not worked",
    "393.5": "393.5 — works every day, rest days and holidays included"
  };

  /* Statutory windows and caps, all editable in the page. */
  var DEFAULTS = {
    releaseDays: 30,   // DOLE Labor Advisory No. 06-20: final pay within 30 days of separation
    coeDays: 3,        // DOLE Labor Advisory No. 06-20: COE within 3 days of the request
    benefitCap: 9000000n   // NIRC Sec. 32(B)(7)(e): PHP 90,000 exclusion for 13th month and other benefits
  };

  /* Monetised unused VACATION leave of a private employee that is exempt as a de minimis
     benefit, in days per calendar year, by the date the leave is paid. Latest last.
     RR 29-2025 is in force from 6 January 2026, but the limit is a yearly one and is
     applied to the whole of 2026. Sources: README, rules table. */
  var LEAVE_EXEMPT_LIMITS = [
    { from: "", days: 10, rule: "RR 11-2018" },
    { from: "2026-01-01", days: 12, rule: "RR 29-2025" }
  ];

  // With no date the newest limit applies, never the oldest.
  function leaveExemptLimit(paidISO) {
    return LEAVE_EXEMPT_LIMITS.filter(function (l) { return !paidISO || paidISO >= l.from; }).pop();
  }

  // For the printed sheet: how many leave days were left untaxed, and under which rule.
  function leaveTaxNote(leaveDays, exemptDays, paidISO) {
    if (leaveDays === 0n) return "";
    var limit = leaveExemptLimit(paidISO);
    var used = exemptDays > leaveDays ? leaveDays : exemptDays;
    return formatRate(used) + " of them " + (used === RS ? "is" : "are") + " counted as tax-exempt. The limit"
      + (paidISO ? " for leave paid on " + formatDate(paidISO) : "") + " is " + limit.days
      + " days of vacation leave a year (BIR " + limit.rule + ")"
      + (used > BigInt(limit.days) * RS ? ", so the number used here is over the limit" : "") + ".";
  }

  /* ---------------- parsing and formatting ---------------- */

  // "1,234.56" -> 123456n. Blank -> 0n. A third decimal rounds half away from zero.
  // Returns null when the text is not a number, so callers can report it.
  function parseMoney(s) {
    if (s == null) return 0n;
    var t = String(s).trim().replace(/[,\s₱]/g, "");
    if (t === "") return 0n;
    if (!/^-?\d*(\.\d*)?$/.test(t) || t === "-" || t === "." || t === "-.") return null;
    var neg = t.charAt(0) === "-";
    if (neg) t = t.slice(1);
    var parts = t.split(".");
    var whole = parts[0] === "" ? "0" : parts[0];
    var frac = (parts[1] || "") + "000";
    var cent = BigInt(whole) * 100n + BigInt(frac.slice(0, 2));
    if (Number(frac.charAt(2)) >= 5) cent += 1n;
    if (cent > MAX_MONEY) return null;
    return neg ? -cent : cent;
  }

  // "12.5" -> 12500n rate units. Blank -> 0n. Rejects negatives.
  function parseRate(s) {
    if (s == null) return 0n;
    var t = String(s).trim().replace(/[,\s%]/g, "");
    if (t === "") return 0n;
    if (!/^\d*(\.\d*)?$/.test(t) || t === ".") return null;
    var parts = t.split(".");
    var whole = parts[0] === "" ? "0" : parts[0];
    var frac = ((parts[1] || "") + "0000").slice(0, 4);
    var units = BigInt(whole) * RS + BigInt(frac.slice(0, 3));
    if (Number(frac.charAt(3)) >= 5) units += 1n;
    return units;
  }

  // Days worked / leave days, to 3 decimals, as rate units (so 0.5 day = 500n).
  function parseDays(s) { return parseRate(s); }

  // Whole non-negative count (calendar days in a window).
  function parseCount(s) {
    if (s == null || String(s).trim() === "") return null;
    var t = String(s).trim();
    if (!/^\d+$/.test(t)) return null;
    var n = Number(t);
    return n > 3650 ? null : n;
  }

  // Divide and round half away from zero.
  function divRound(a, b) {
    if (b === 0n) return 0n;
    var neg = (a < 0n) !== (b < 0n);
    var x = a < 0n ? -a : a;
    var y = b < 0n ? -b : b;
    var q = (2n * x + y) / (2n * y);
    return neg ? -q : q;
  }

  // amount × rate%, rounded to the centavo.
  function pct(amount, rate) { return divRound(amount * rate, HUNDRED); }

  function formatMoney(cent) {
    var neg = cent < 0n;
    var v = neg ? -cent : cent;
    var whole = (v / 100n).toString();
    var frac = (v % 100n).toString().padStart(2, "0");
    var grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return (neg ? "-₱" : "₱") + grouped + "." + frac;
  }

  var ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
    "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  var TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  var SCALE = [[1000000000n, "Billion"], [1000000n, "Million"], [1000n, "Thousand"]];

  function under1000(n) {
    var out = [];
    if (n >= 100n) { out.push(ONES[Number(n / 100n)], "Hundred"); n = n % 100n; }
    if (n >= 20n) {
      out.push(TENS[Number(n / 10n)] + (n % 10n ? "-" + ONES[Number(n % 10n)] : ""));
    } else if (n > 0n) {
      out.push(ONES[Number(n)]);
    }
    return out.join(" ");
  }

  /* Amount in words for the quitclaim, so the figure cannot be altered after signing.
     "Nineteen Thousand Three Hundred Seventy-Seven Pesos and 05/100". */
  function amountInWords(cent) {
    var neg = cent < 0n;
    var v = neg ? -cent : cent;
    var pesos = v / 100n;
    var centavos = (v % 100n).toString().padStart(2, "0");
    var parts = [];
    for (var i = 0; i < SCALE.length; i++) {
      var unit = SCALE[i][0];
      if (pesos >= unit) {
        parts.push(under1000(pesos / unit), SCALE[i][1]);
        pesos = pesos % unit;
      }
    }
    if (pesos > 0n) parts.push(under1000(pesos));
    var text = parts.join(" ").trim() || "Zero";
    return (neg ? "Minus " : "") + text + " Pesos and " + centavos + "/100";
  }

  // 12500n -> "12.5"; trims trailing zeros so whole numbers read cleanly.
  function formatRate(units) {
    var whole = units / RS;
    var frac = (units % RS).toString().padStart(3, "0").replace(/0+$/, "");
    return whole.toString() + (frac ? "." + frac : "");
  }

  /* ---------------- dates ---------------- */

  var ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

  function parseDate(s) {
    var m = ISO.exec(String(s || "").trim());
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    var t = Date.UTC(y, mo - 1, d);
    var back = new Date(t);
    if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
    return t;
  }

  function toISO(t) { return new Date(t).toISOString().slice(0, 10); }

  function addDays(iso, n) {
    var t = parseDate(iso);
    if (t === null) return null;
    return toISO(t + n * 86400000);
  }

  function daysBetween(fromISO, toISOStr) {
    var a = parseDate(fromISO), b = parseDate(toISOStr);
    if (a === null || b === null) return null;
    return Math.round((b - a) / 86400000);
  }

  var MONTHS = ["January", "February", "March", "April", "May", "June", "July",
    "August", "September", "October", "November", "December"];

  // "2026-03-07" -> "7 March 2026". Unparseable text comes back unchanged.
  function formatDate(iso) {
    var t = parseDate(iso);
    if (t === null) return String(iso || "");
    var d = new Date(t);
    return d.getUTCDate() + " " + MONTHS[d.getUTCMonth()] + " " + d.getUTCFullYear();
  }

  /* Length of service in completed years, months and days, plus the years credited
     for separation pay: a fraction of at least six months counts as one whole year.
     The separation date is the last day of employment, so it is counted as worked. */
  function serviceLength(hiredISO, sepISO) {
    var a = parseDate(hiredISO), b = parseDate(sepISO);
    if (a === null || b === null || b < a) return null;
    var da = new Date(a), db = new Date(b + 86400000); // exclusive end = last day inclusive
    var years = db.getUTCFullYear() - da.getUTCFullYear();
    var months = db.getUTCMonth() - da.getUTCMonth();
    var days = db.getUTCDate() - da.getUTCDate();
    if (days < 0) {
      months -= 1;
      days += new Date(Date.UTC(db.getUTCFullYear(), db.getUTCMonth(), 0)).getUTCDate();
    }
    if (months < 0) { years -= 1; months += 12; }
    var credited = years + (months >= 6 ? 1 : 0);
    return { years: years, months: months, days: days, credited: credited, totalDays: daysBetween(hiredISO, sepISO) + 1 };
  }

  /* ---------------- money building blocks ---------------- */

  // Equivalent daily rate for a monthly-paid employee: monthly × 12 ÷ divisor.
  // divisor is in rate units (393.5 days -> 393500n) so the fractional factors work.
  function dailyFromMonthly(monthlyCent, divisorUnits) {
    if (divisorUnits <= 0n) return 0n;
    return divRound(monthlyCent * 12n * RS, divisorUnits);
  }

  // rate × days, where days carries 3 decimals.
  function forDays(rateCent, dayUnits) { return divRound(rateCent * dayUnits, RS); }

  /* Graduated income tax on an annual taxable income. Rows must be sorted by `over`. */
  function taxOn(taxableCent, table) {
    if (taxableCent <= 0n) return 0n;
    var row = table[0];
    for (var i = 0; i < table.length; i++) {
      if (taxableCent > table[i].over) row = table[i]; else break;
    }
    var tax = row.base + pct(taxableCent - row.over, row.rate);
    return tax < 0n ? 0n : tax;
  }

  /* ---------------- the computation ---------------- */

  /* input (all money in BigInt centavos, all day counts in rate units):
     cause, dateHired, dateSeparated, coeRequested, today,
     payBasis "monthly"|"daily", monthlyRate, dailyRate, dayDivisor,
     unpaidDays, otherEarnings, basicEarnedYTD, thirteenthPaid,
     leaveDays, leaveExemptDays, sepFactorMonths (rate units of a month per credited year),
     sepFloorMonths (rate units), sepPayOverride (null or centavos), sepTaxExempt,
     otherTaxable, otherExempt, deductions [{label, amount}],
     priorGross, priorBenefits, contributions, taxWithheld,
     minimumWage (true: basic wages and the premiums are exempt), benefitCap, taxTable,
     releaseDays, coeDays  */
  function compute(x) {
    var service = serviceLength(x.dateHired, x.dateSeparated);

    var daily = x.payBasis === "daily" ? x.dailyRate : dailyFromMonthly(x.monthlyRate, x.dayDivisor);
    var monthly = x.payBasis === "daily" ? divRound(x.dailyRate * x.dayDivisor, 12n * RS) : x.monthlyRate;

    var unpaidWages = forDays(daily, x.unpaidDays);

    // PD 851: total basic salary earned in the calendar year ÷ 12, less what is already paid.
    var thirteenthEarned = divRound(x.basicEarnedYTD, 12n);
    var thirteenthDue = thirteenthEarned - x.thirteenthPaid;

    // Labor Code Art. 95 service incentive leave is commutable to cash; company leave
    // on top of it follows the company's own policy. Both are converted at the daily rate.
    var leaveTotal = forDays(daily, x.leaveDays);
    var exemptDays = x.leaveExemptDays > x.leaveDays ? x.leaveDays : x.leaveExemptDays;
    var leaveExempt = forDays(daily, exemptDays);
    var leaveOverLimit = leaveTotal - leaveExempt;

    // Separation pay: statutory floor vs per-year rate, whichever is higher, unless overridden.
    var sepRule = null;
    if (x.sepPayOverride !== null && x.sepPayOverride !== undefined) {
      sepRule = { perYear: 0n, floor: 0n, overridden: true };
    } else {
      var perYear = divRound(monthly * x.sepFactorMonths * BigInt(service ? service.credited : 0), RS);
      var floor = divRound(monthly * x.sepFloorMonths, RS);
      sepRule = { perYear: perYear, floor: floor, overridden: false };
    }
    var separationPay = sepRule.overridden ? x.sepPayOverride
      : (sepRule.perYear > sepRule.floor ? sepRule.perYear : sepRule.floor);

    // Which side of the tax line each amount falls on.
    var sepExempt = x.sepTaxExempt ? separationPay : 0n;
    var sepTaxable = x.sepTaxExempt ? 0n : separationPay;

    // RR 11-2018, s. 2.78.1(B)(13): a minimum wage earner's basic, overtime, holiday and
    // night differential pay is exempt. Everything else is taxed as for anyone.
    var wagesTaxable = x.minimumWage ? 0n : unpaidWages + x.otherEarnings;

    // Leave inside the day limit is exempt on its own and never uses up the benefit cap.
    // Leave above it joins 13th month pay and is taxed only where the total passes the cap.
    var taxableThisRun = wagesTaxable + x.otherTaxable + sepTaxable;
    var benefitsThisRun = thirteenthDue + leaveOverLimit;

    var annualGross = x.priorGross + taxableThisRun;
    var annualBenefits = x.priorBenefits + benefitsThisRun;
    var benefitsOverCap = annualBenefits - x.benefitCap;
    if (benefitsOverCap < 0n) benefitsOverCap = 0n;

    var taxableIncome = annualGross + benefitsOverCap - x.contributions;
    if (taxableIncome < 0n) taxableIncome = 0n;
    var annualTaxDue = taxOn(taxableIncome, x.taxTable);
    var taxAdjustment = x.taxWithheld - annualTaxDue; // > 0 = refund to the employee

    var deductions = (x.deductions || []).filter(function (d) { return d.amount !== 0n; });
    var deductionTotal = deductions.reduce(function (s, d) { return s + d.amount; }, 0n);

    var gross = unpaidWages + x.otherEarnings + thirteenthDue + leaveTotal + separationPay
      + x.otherTaxable + x.otherExempt;
    var net = gross + taxAdjustment - deductionTotal;

    return {
      service: service,
      dailyRate: daily,
      monthlyRate: monthly,
      earnings: [
        { key: "unpaidWages", label: "Unpaid basic wages", amount: unpaidWages },
        { key: "otherEarnings", label: "Overtime, night differential, holiday premium", amount: x.otherEarnings },
        { key: "thirteenth", label: "13th month pay (pro-rated)", amount: thirteenthDue },
        { key: "leave", label: "Unused leave converted to cash", amount: leaveTotal },
        { key: "separation", label: "Separation pay", amount: separationPay },
        { key: "otherTaxable", label: "Other taxable pay", amount: x.otherTaxable },
        { key: "otherExempt", label: "Other non-taxable pay", amount: x.otherExempt }
      ],
      gross: gross,
      thirteenthEarned: thirteenthEarned,
      leaveTotal: leaveTotal,
      leaveExempt: leaveExempt,
      leaveOverLimit: leaveOverLimit,
      separationPay: separationPay,
      separationRule: sepRule,
      sepExempt: sepExempt,
      tax: {
        annualGross: annualGross,
        annualBenefits: annualBenefits,
        benefitsOverCap: benefitsOverCap,
        contributions: x.contributions,
        taxableIncome: taxableIncome,
        annualTaxDue: annualTaxDue,
        withheld: x.taxWithheld,
        adjustment: taxAdjustment
      },
      deductions: deductions,
      deductionTotal: deductionTotal,
      net: net,
      deadlines: deadlines(x)
    };
  }

  /* Statutory windows. Both day counts come from the form so a company policy or CBA
     that is more favourable than DOLE Labor Advisory No. 06-20 can be used instead. */
  function deadlines(x) {
    var finalDue = x.dateSeparated ? addDays(x.dateSeparated, x.releaseDays) : null;
    var coeDue = x.coeRequested ? addDays(x.coeRequested, x.coeDays) : null;
    return {
      finalPayDue: finalDue,
      finalPayDaysLeft: finalDue && x.today ? daysBetween(x.today, finalDue) : null,
      coeDue: coeDue,
      coeDaysLeft: coeDue && x.today ? daysBetween(x.today, coeDue) : null
    };
  }

  /* ---------------- input validation ---------------- */

  /* Turns the raw strings from the form into the typed input `compute` wants.
     Returns { value, errors }: value is null when anything failed to parse, so a
     typo never silently becomes a zero in somebody's final pay. */
  function parseInputs(raw) {
    var errors = [];
    function moneyOf(s, label) {
      var v = parseMoney(s);
      if (v === null) { errors.push(label + ": enter an amount in pesos."); return 0n; }
      if (v < 0n) { errors.push(label + " cannot be negative."); return 0n; }
      return v;
    }
    function money(key, label) { return moneyOf(raw[key], label); }
    function rate(key, label) {
      var v = parseRate(raw[key]);
      if (v === null) { errors.push(label + ": enter a number."); return 0n; }
      return v;
    }
    function count(key, label, dflt) {
      if (raw[key] == null || String(raw[key]).trim() === "") return dflt;
      var v = parseCount(raw[key]);
      if (v === null) { errors.push(label + ": enter a whole number of days."); return dflt; }
      return v;
    }
    function date(key, label, required) {
      var t = String(raw[key] || "").trim();
      if (t === "") { if (required) errors.push(label + " is required."); return ""; }
      if (parseDate(t) === null) { errors.push(label + ": use a valid date."); return ""; }
      return t;
    }

    var cause = CAUSES[raw.cause] ? raw.cause : "resignation";
    var hired = date("dateHired", "Date hired", true);
    var sep = date("dateSeparated", "Last day of employment", true);
    if (hired && sep && parseDate(sep) < parseDate(hired)) {
      errors.push("The last day of employment cannot fall before the date hired.");
    }

    var table = Array.isArray(raw.taxTable) && raw.taxTable.length ? raw.taxTable : TAX_TABLE_2023;

    var value = {
      cause: cause,
      dateHired: hired,
      dateSeparated: sep,
      coeRequested: date("coeRequested", "COE requested on", false),
      today: raw.today || "",
      payBasis: raw.payBasis === "daily" ? "daily" : "monthly",
      monthlyRate: money("monthlyRate", "Monthly basic salary"),
      dailyRate: money("dailyRate", "Daily basic wage"),
      dayDivisor: rate("dayDivisor", "Days in a year"),
      unpaidDays: rate("unpaidDays", "Unpaid days worked"),
      otherEarnings: money("otherEarnings", "Overtime, night differential, holiday premium"),
      basicEarnedYTD: money("basicEarnedYTD", "Basic salary earned this calendar year"),
      thirteenthPaid: money("thirteenthPaid", "13th month pay already paid"),
      leaveDays: rate("leaveDays", "Unused leave days"),
      leaveExemptDays: rate("leaveExemptDays", "Leave days treated as de minimis"),
      sepFactorMonths: rate("sepFactorMonths", "Months of pay per year of service"),
      sepFloorMonths: rate("sepFloorMonths", "Minimum separation pay in months"),
      sepPayOverride: String(raw.sepPayOverride || "").trim() === "" ? null
        : money("sepPayOverride", "Separation pay override"),
      sepTaxExempt: !!raw.sepTaxExempt,
      minimumWage: !!raw.minimumWage,
      otherTaxable: money("otherTaxable", "Other taxable pay"),
      otherExempt: money("otherExempt", "Other non-taxable pay"),
      deductions: (raw.deductions || []).map(function (d, i) {
        return { label: String(d.label || "").trim() || ("Deduction " + (i + 1)), amount: moneyOf(d.amount, "Deduction " + (i + 1)) };
      }),
      priorGross: money("priorGross", "Taxable pay already received this year"),
      priorBenefits: money("priorBenefits", "13th month and other benefits already received"),
      contributions: money("contributions", "SSS, PhilHealth and Pag-IBIG withheld this year"),
      taxWithheld: money("taxWithheld", "Income tax withheld this year"),
      benefitCap: money("benefitCap", "Tax-exempt benefit cap"),
      taxTable: table,
      releaseDays: count("releaseDays", "Final pay release period", DEFAULTS.releaseDays),
      coeDays: count("coeDays", "COE issuance period", DEFAULTS.coeDays)
    };

    if (value.dayDivisor <= 0n) errors.push("Days in a year must be greater than zero.");

    return { value: errors.length ? null : value, errors: errors };
  }

  var api = {
    RS: RS, HUNDRED: HUNDRED, CAUSES: CAUSES, DEFAULTS: DEFAULTS,
    TAX_TABLE_2023: TAX_TABLE_2023, DAY_DIVISORS: DAY_DIVISORS,
    LEAVE_EXEMPT_LIMITS: LEAVE_EXEMPT_LIMITS, leaveExemptLimit: leaveExemptLimit, leaveTaxNote: leaveTaxNote,
    parseMoney: parseMoney, parseRate: parseRate, parseDays: parseDays, parseCount: parseCount,
    divRound: divRound, pct: pct, formatMoney: formatMoney, formatRate: formatRate, amountInWords: amountInWords,
    parseDate: parseDate, addDays: addDays, daysBetween: daysBetween, formatDate: formatDate,
    serviceLength: serviceLength, dailyFromMonthly: dailyFromMonthly, forDays: forDays,
    taxOn: taxOn, deadlines: deadlines, compute: compute, parseInputs: parseInputs
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.FinalPay = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
