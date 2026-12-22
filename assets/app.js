/* Final Pay & COE Generator (PH) — the browser interface.
   All arithmetic lives in FinalPay (assets/finalpay.js); this file only moves strings
   between the form, the result panel and the three printable documents.
   No network calls, no storage: reloading the page clears everything. */
(function () {
  "use strict";

  var F = window.FinalPay;
  var money = F.formatMoney;
  var basis = "monthly";

  function byId(id) { return document.getElementById(id); }
  function val(id) { var n = byId(id); return n ? n.value : ""; }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /* A document may only state what the user typed. Anything missing shows as a visible
     placeholder rather than an empty space or an invented fact. */
  function given(id, placeholder) {
    var t = String(val(id) || "").trim();
    return t ? { text: t, ok: true } : { text: "[" + placeholder + "]", ok: false };
  }
  function put(parent, piece) {
    if (piece.ok) parent.appendChild(document.createTextNode(piece.text));
    else parent.appendChild(el("span", "missing", piece.text));
  }
  // Builds a paragraph from strings and {text, ok} pieces.
  function para(parts, cls) {
    var p = el("p", cls);
    parts.forEach(function (x) {
      if (x == null) return;
      if (typeof x === "string") p.appendChild(document.createTextNode(x));
      else put(p, x);
    });
    return p;
  }

  /* ---------- the separation-cause dropdown ---------- */

  var causeSel = byId("cause");
  Object.keys(F.CAUSES).forEach(function (key) {
    var o = el("option", null, F.CAUSES[key].label);
    o.value = key;
    causeSel.appendChild(o);
  });

  // Picking a cause prefills the separation-pay fields and the tax-exemption box.
  function applyCause() {
    var c = F.CAUSES[causeSel.value] || F.CAUSES.resignation;
    byId("cause-note").textContent = c.note;
    byId("sepFactorMonths").value = c.pay ? c.pay.factorMonths : "0";
    byId("sepFloorMonths").value = c.pay ? c.pay.floorMonths : "0";
    byId("sepTaxExempt").checked = !!c.taxExemptSeparation;
    render();
  }
  causeSel.addEventListener("change", applyCause);

  /* ---------- day divisor ---------- */

  var divSel = byId("dayDivisor");
  Object.keys(F.DAY_DIVISORS).forEach(function (key) {
    var o = el("option", null, F.DAY_DIVISORS[key]);
    o.value = key;
    if (key === "313") o.selected = true;
    divSel.appendChild(o);
  });
  function divisorValue() {
    var custom = String(val("dayDivisorCustom")).trim();
    return custom === "" ? divSel.value : custom;
  }

  /* ---------- tax-exempt leave days ---------- */

  // The limit follows the date the pay is released, which is the date on the documents.
  // A number the user typed is left alone; the note always shows the limit for that date.
  var leaveFilled = null;
  function paidOn() { return F.parseDate(val("docDate")) === null ? val("today") : val("docDate"); }
  function fillLeaveLimit() {
    var paid = paidOn();
    var limit = F.leaveExemptLimit(paid);
    var box = byId("leaveExemptDays");
    if (leaveFilled === null || box.value === leaveFilled) box.value = leaveFilled = String(limit.days);
    var typed = F.parseDays(box.value);
    byId("leave-limit-note").textContent = (typed !== null && typed > BigInt(limit.days) * F.RS
      ? "You entered " + F.formatRate(typed) + " tax-exempt days, which is over the limit. " : "")
      + (paid ? "Paid on " + F.formatDate(paid) + " (the date on the documents, section 8)" : "No date on the documents (section 8)")
      + ": up to " + limit.days
      + " days of vacation leave a year are tax-exempt (BIR " + limit.rule + ")."
      + " Lower the number by days already paid out tax-free this year, and by any sick leave in the total."
      + (paid >= "2026-01-01" && paid < "2026-01-06"
        ? " RR 29-2025 took effect on 6 January 2026; this tool applies its yearly limit to all of 2026. Ask your BIR office about leave paid before that day." : "");
  }

  /* ---------- the editable tax table ---------- */

  var taxBody = byId("tax-rows");
  F.TAX_TABLE_2023.forEach(function (row, i) {
    var tr = el("tr");
    [["over", money(row.over)], ["base", money(row.base)], ["rate", F.formatRate(row.rate)]]
      .forEach(function (cell, c) {
        var td = el("td", c ? "num" : null);
        var inp = el("input");
        inp.type = "text";
        inp.inputMode = "decimal";
        inp.id = "tax-" + cell[0] + "-" + i;
        inp.value = cell[1].replace("₱", "");
        inp.setAttribute("aria-label", cell[0] + " for band " + (i + 1));
        inp.addEventListener("input", render);
        td.appendChild(inp);
        tr.appendChild(td);
      });
    taxBody.appendChild(tr);
  });

  // Reads the table back. Rows are sorted by their lower bound because taxOn walks
  // them in order; a row typed out of sequence would otherwise pick the wrong band.
  function readTaxTable(errors) {
    var rows = [];
    for (var i = 0; i < F.TAX_TABLE_2023.length; i++) {
      var over = F.parseMoney(val("tax-over-" + i));
      var base = F.parseMoney(val("tax-base-" + i));
      var rate = F.parseRate(val("tax-rate-" + i));
      if (over === null || base === null || rate === null || over < 0n || base < 0n) {
        errors.push("Income tax table, band " + (i + 1) + ": enter numbers.");
        return F.TAX_TABLE_2023;
      }
      rows.push({ over: over, base: base, rate: rate });
    }
    rows.sort(function (a, b) { return a.over < b.over ? -1 : a.over > b.over ? 1 : 0; });
    return rows;
  }

  /* ---------- pay basis toggle ---------- */

  var basisBtns = document.querySelectorAll("[data-basis]");
  function setBasis(next) {
    basis = next === "daily" ? "daily" : "monthly";
    for (var i = 0; i < basisBtns.length; i++) {
      basisBtns[i].setAttribute("aria-pressed",
        basisBtns[i].getAttribute("data-basis") === basis ? "true" : "false");
    }
    byId("f-monthly").hidden = basis !== "monthly";
    byId("f-daily").hidden = basis !== "daily";
    render();
  }
  for (var b = 0; b < basisBtns.length; b++) {
    basisBtns[b].addEventListener("click", (function (node) {
      return function () { setBasis(node.getAttribute("data-basis")); };
    })(basisBtns[b]));
  }

  /* ---------- reading the form ---------- */

  var MONEY_FIELDS = ["monthlyRate", "dailyRate", "otherEarnings", "basicEarnedYTD",
    "thirteenthPaid", "sepPayOverride", "otherTaxable", "otherExempt",
    "priorGross", "priorBenefits", "contributions", "taxWithheld", "benefitCap"];
  var OTHER_FIELDS = ["unpaidDays", "leaveDays", "leaveExemptDays", "sepFactorMonths",
    "sepFloorMonths", "releaseDays", "coeDays", "dayDivisorCustom",
    "ded1Amount", "ded2Amount", "ded3Amount"];
  var DOC_FIELDS = ["empName", "empPosition", "empId", "empAddress", "companyName",
    "companyAddress", "signatoryName", "signatoryPosition", "docPlace",
    "ded1Label", "ded2Label", "ded3Label"];
  var DATE_FIELDS = ["dateHired", "dateSeparated", "coeRequested", "today", "docDate"];

  function readForm(errors) {
    var raw = { payBasis: basis, taxTable: readTaxTable(errors) };
    MONEY_FIELDS.concat(OTHER_FIELDS).forEach(function (k) { raw[k] = val(k); });
    DATE_FIELDS.forEach(function (k) { raw[k] = val(k); });
    raw.cause = causeSel.value;
    raw.dayDivisor = divisorValue();
    raw.sepTaxExempt = byId("sepTaxExempt").checked;
    raw.minimumWage = byId("minimumWage").checked;
    raw.deductions = [1, 2, 3].map(function (i) {
      return { label: val("ded" + i + "Label"), amount: val("ded" + i + "Amount") };
    });
    return raw;
  }

  /* ---------- the result panel ---------- */

  function row(tbody, label, amount, cls) {
    var tr = el("tr", cls);
    tr.appendChild(el("td", null, label));
    var td = el("td", "num", typeof amount === "string" ? amount : money(amount));
    tr.appendChild(td);
    tbody.appendChild(tr);
    return tr;
  }

  function showErrors(list) {
    var box = byId("errors");
    box.textContent = "";
    if (!list.length) { box.className = "errors"; return; }
    box.className = "errors on";
    var ul = el("ul");
    list.forEach(function (m) { ul.appendChild(el("li", null, m)); });
    box.appendChild(ul);
  }

  function deadlineText(due, left) {
    if (!due) return "—";
    var when = F.formatDate(due);
    if (left === null) return when;
    if (left > 0) return when + " · " + left + (left === 1 ? " day left" : " days left");
    if (left === 0) return when + " · today";
    return when + " · " + (-left) + (left === -1 ? " day overdue" : " days overdue");
  }

  function render() {
    var errors = [];
    var raw = readForm(errors);
    var parsed = F.parseInputs(raw);
    errors = errors.concat(parsed.errors);
    showErrors(errors);

    var body = byId("result-rows");
    body.textContent = "";

    if (!parsed.value || errors.length) {
      byId("net-main").textContent = "—";
      byId("net-sub").textContent = "Fix the fields listed above.";
      byId("service").textContent = "—";
      byId("daily-readout").textContent = "—";
      byId("sep-readout").textContent = "—";
      byId("d-final").textContent = "—";
      byId("d-coe").textContent = "—";
      ["statement", "coe", "quitclaim"].forEach(function (k) {
        byId("doc-" + k).textContent = "";
      });
      return;
    }

    var v = parsed.value;
    var r = F.compute(v);

    r.earnings.forEach(function (e) {
      if (e.amount !== 0n) row(body, e.label, e.amount);
    });
    row(body, "Gross final pay", r.gross, "total");
    if (r.tax.adjustment !== 0n) {
      row(body, r.tax.adjustment > 0n ? "Tax over-withheld, refunded" : "Income tax still due",
        r.tax.adjustment);
    }
    r.deductions.forEach(function (d) { row(body, d.label, -d.amount); });
    row(body, "Net final pay", r.net, "total");

    byId("net-main").textContent = money(r.net);
    byId("net-sub").textContent = "Gross " + money(r.gross)
      + (r.deductionTotal ? " · deductions " + money(r.deductionTotal) : "")
      + (r.tax.adjustment ? " · tax " + money(r.tax.adjustment) : "");

    var s = r.service;
    byId("service").textContent = s
      ? s.years + (s.years === 1 ? " year " : " years ") + s.months
        + (s.months === 1 ? " month " : " months ") + s.days
        + (s.days === 1 ? " day" : " days") + " · " + s.credited
        + (s.credited === 1 ? " year" : " years") + " credited for separation pay"
      : "—";
    byId("daily-readout").textContent = money(r.dailyRate) + " a day"
      + (basis === "daily" ? " · " + money(r.monthlyRate) + " a month equivalent" : "");
    byId("sep-readout").textContent = r.separationRule.overridden
      ? money(r.separationPay) + " · entered directly"
      : money(r.separationPay) + " · per-year " + money(r.separationRule.perYear)
        + " vs minimum " + money(r.separationRule.floor);

    byId("d-final").textContent = deadlineText(r.deadlines.finalPayDue, r.deadlines.finalPayDaysLeft);
    byId("d-coe").textContent = v.coeRequested
      ? deadlineText(r.deadlines.coeDue, r.deadlines.coeDaysLeft)
      : "no request recorded";

    renderStatement(v, r);
    renderCOE(v, r);
    renderQuitclaim(v, r);
  }

  /* ---------- the printable documents ---------- */

  function docDate() {
    var d = String(val("docDate")).trim();
    return d ? F.formatDate(d) : F.formatDate(val("today"));
  }

  function renderStatement(v, r) {
    var box = byId("doc-statement");
    box.textContent = "";
    box.appendChild(el("h4", null, "Final pay computation"));
    box.appendChild(para(["Employee: ", given("empName", "employee's name"),
      String(val("empId")).trim() ? " (Employee No. " + String(val("empId")).trim() + ")" : "",
      " · Employer: ", given("companyName", "employer's registered name")]));
    box.appendChild(para(["Employed as ", given("empPosition", "position"), " from "
      + F.formatDate(v.dateHired) + " to " + F.formatDate(v.dateSeparated)
      + " — " + r.service.years + "y " + r.service.months + "m " + r.service.days + "d"
      + ". Reason for separation: " + F.CAUSES[v.cause].label + "."]));
    box.appendChild(para(["Basis: " + money(r.dailyRate) + " a day"
      + (v.payBasis === "monthly"
        ? " (" + money(v.monthlyRate) + " a month × 12 ÷ " + F.formatRate(v.dayDivisor) + " days)"
        : " as a daily-paid employee") + ". Computation dated " + docDate() + "."]));

    var t = el("table");
    var tb = el("tbody");
    t.appendChild(tb);
    r.earnings.forEach(function (e) { if (e.amount !== 0n) row(tb, e.label, e.amount); });
    row(tb, "Gross final pay", r.gross, "total");
    row(tb, "Income tax due for the year " + money(r.tax.annualTaxDue)
      + " against " + money(r.tax.withheld) + " withheld",
      r.tax.adjustment, r.tax.adjustment === 0n ? "muted" : null);
    r.deductions.forEach(function (d) { row(tb, d.label, -d.amount); });
    row(tb, "Net final pay", r.net, "total");
    box.appendChild(t);

    box.appendChild(para(["13th month pay is " + money(v.basicEarnedYTD)
      + " of basic salary earned this calendar year ÷ 12 = " + money(r.thirteenthEarned)
      + (v.thirteenthPaid ? ", less " + money(v.thirteenthPaid) + " already paid" : "")
      + " (Presidential Decree No. 851). Leave conversion is "
      + F.formatRate(v.leaveDays) + " days at the daily rate. " + F.leaveTaxNote(v.leaveDays, v.leaveExemptDays, paidOn())
      + (r.leaveOverLimit ? " " + money(r.leaveOverLimit) + " of it is above the tax-exempt leave days, so it counts with 13th month pay and other benefits towards the "
        + money(v.benefitCap) + " exemption." : "")
      + (v.minimumWage ? " Basic, overtime, holiday and night differential pay is not taxed, because the employee is paid the statutory minimum wage (BIR RR 11-2018)." : "")], "fine"));
    box.appendChild(para(["Final pay is due on " + F.formatDate(r.deadlines.finalPayDue)
      + ", within " + v.releaseDays + " days of separation (DOLE Labor Advisory No. 06-20)."], "fine"));

    var sig = el("div", "sigs");
    sig.appendChild(signature("Prepared by", given("signatoryName", "name"), val("signatoryPosition")));
    sig.appendChild(signature("Received by", given("empName", "employee's name"), "Employee"));
    box.appendChild(sig);
  }

  function signature(caption, namePiece, role) {
    var d = el("div", "sig");
    var line = el("div", "line");
    put(line, namePiece);
    d.appendChild(line);
    var r = String(role || "").trim();
    var sub = el("div", "fine", caption && r ? caption + " · " + r : (caption || r));
    d.appendChild(sub);
    return d;
  }

  /* The COE states only the facts the user entered: who, what work, and the dates.
     Nothing about conduct, performance or eligibility for rehire is added, and the
     salary rate and the reason for separation appear only when ticked. */
  function renderCOE(v, r) {
    var box = byId("doc-coe");
    box.textContent = "";
    box.appendChild(el("h4", null, "Certificate of Employment"));
    var head = el("p");
    put(head, given("companyName", "employer's registered name"));
    var addr = String(val("companyAddress")).trim();
    if (addr) { head.appendChild(el("br")); head.appendChild(document.createTextNode(addr)); }
    box.appendChild(head);
    box.appendChild(para([docDate()]));
    box.appendChild(para(["TO WHOM IT MAY CONCERN:"]));

    box.appendChild(para(["This is to certify that ", given("empName", "employee's name"),
      String(val("empId")).trim() ? ", Employee No. " + String(val("empId")).trim() + "," : "",
      " was employed by ", given("companyName", "employer's registered name"), " as ",
      given("empPosition", "position / type of work"),
      " from " + F.formatDate(v.dateHired) + " to " + F.formatDate(v.dateSeparated) + "."]));

    if (byId("coeIncludePay").checked) {
      box.appendChild(para(["The last basic salary rate was "
        + (v.payBasis === "monthly" ? money(v.monthlyRate) + " a month"
          : money(v.dailyRate) + " a day") + "."]));
    }
    if (byId("coeIncludeReason").checked) {
      box.appendChild(para(["The employment ended by reason of "
        + F.CAUSES[v.cause].label.toLowerCase() + "."]));
    }

    box.appendChild(para(["This certification is issued upon the request of the employee for whatever legal purpose it may serve."]));
    box.appendChild(signature("", given("signatoryName", "name of the signatory"),
      val("signatoryPosition")));
    box.appendChild(para(["Issued within " + v.coeDays
      + (v.coeDays === 1 ? " day" : " days") + " of the request"
      + (v.coeRequested ? " made on " + F.formatDate(v.coeRequested) : "")
      + ", under DOLE Labor Advisory No. 06-20."], "fine"));
  }

  /* The quitclaim records a payment. It states the amount, the parties and the dates
     the user entered, and nothing about the employee waiving anything they were not
     paid — the figures above are the whole of its content. */
  function renderQuitclaim(v, r) {
    var box = byId("doc-quitclaim");
    box.textContent = "";
    box.appendChild(el("h4", null, "Receipt, Release and Quitclaim"));

    var addr = String(val("empAddress")).trim();
    box.appendChild(para(["I, ", given("empName", "employee's name"), ", of legal age",
      addr ? ", a resident of " + addr : "", ", state that:"]));

    var ol = el("ol");
    function item(parts) { var li = el("li"); ol.appendChild(li); var p = para(parts); while (p.firstChild) li.appendChild(p.firstChild); return li; }

    item(["I was employed by ", given("companyName", "employer's registered name"), " as ",
      given("empPosition", "position"), " from " + F.formatDate(v.dateHired)
      + " to " + F.formatDate(v.dateSeparated) + ", when my employment ended by reason of "
      + F.CAUSES[v.cause].label.toLowerCase() + "."]);

    item(["I have received from ", given("companyName", "employer's registered name"),
      " the sum of " + money(r.net) + " (" + F.amountInWords(r.net)
      + "), being the net final pay set out in the final pay computation dated "
      + docDate() + ", a copy of which was given to me."]);

    item(["The amount covers the items listed in that computation: "
      + r.earnings.filter(function (e) { return e.amount !== 0n; })
        .map(function (e) { return e.label.toLowerCase() + " " + money(e.amount); })
        .join("; ") + "."
      + (r.deductionTotal ? " The deductions shown there, totalling " + money(r.deductionTotal)
        + ", were made with my knowledge." : "")]);

    item(["Having received that amount, I release "
      , given("companyName", "employer's registered name"),
      " from any further claim for the items covered by that computation."]);

    item(["I sign this freely, having read it and understood it."]);
    box.appendChild(ol);

    box.appendChild(para(["Signed at ", given("docPlace", "city or municipality"),
      " on " + docDate() + "."]));

    var sigs = el("div", "sigs");
    sigs.appendChild(signature("Employee", given("empName", "employee's name"), ""));
    sigs.appendChild(signature("For the employer", given("signatoryName", "name of the signatory"),
      val("signatoryPosition")));
    box.appendChild(sigs);
    box.appendChild(para(["A quitclaim covers only what was actually paid and listed above. It does not bar a claim for an amount that was due and not paid."], "fine"));
  }

  /* ---------- printing one document at a time ---------- */

  var printers = document.querySelectorAll("[data-print-doc]");
  for (var p = 0; p < printers.length; p++) {
    printers[p].addEventListener("click", (function (node) {
      return function () {
        document.body.setAttribute("data-print", node.getAttribute("data-print-doc"));
        window.print();
        document.body.removeAttribute("data-print");
      };
    })(printers[p]));
  }

  /* ---------- clear ---------- */

  byId("reset").addEventListener("click", function () {
    MONEY_FIELDS.concat(OTHER_FIELDS, DOC_FIELDS).forEach(function (k) {
      var n = byId(k);
      if (n) n.value = "";
    });
    ["dateHired", "dateSeparated", "coeRequested"].forEach(function (k) { byId(k).value = ""; });
    byId("sepTaxExempt").checked = false;
    byId("minimumWage").checked = false;
    byId("coeIncludePay").checked = false;
    byId("coeIncludeReason").checked = false;
    causeSel.value = "resignation";
    divSel.value = "313";
    byId("benefitCap").value = money(F.DEFAULTS.benefitCap).replace("₱", "");
    byId("releaseDays").value = String(F.DEFAULTS.releaseDays);
    byId("coeDays").value = String(F.DEFAULTS.coeDays);
    leaveFilled = null;
    fillLeaveLimit();
    applyCause();
  });

  /* ---------- start ---------- */

  var todayISO = new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString().slice(0, 10);
  byId("today").value = todayISO;
  byId("docDate").value = todayISO;
  byId("coeRequested").value = todayISO;

  // Before the render listeners below, so that one change of date gives one result.
  ["docDate", "today", "leaveExemptDays"].forEach(function (k) { byId(k).addEventListener("input", fillLeaveLimit); });
  fillLeaveLimit();

  MONEY_FIELDS.concat(OTHER_FIELDS, DOC_FIELDS, DATE_FIELDS).forEach(function (k) {
    var n = byId(k);
    if (n) n.addEventListener("input", render);
  });
  divSel.addEventListener("change", render);
  byId("sepTaxExempt").addEventListener("change", render);
  byId("minimumWage").addEventListener("change", render);
  byId("coeIncludePay").addEventListener("change", render);
  byId("coeIncludeReason").addEventListener("change", render);

  byId("cause-note").textContent = F.CAUSES[causeSel.value].note;
  render();
})();
