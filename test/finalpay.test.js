"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const F = require("../assets/finalpay.js");

const RS = F.RS;
const M = (pesos) => BigInt(pesos) * 100n;   // pesos -> centavos
const D = (days) => BigInt(days) * RS;       // whole days -> day units
const P = (percent) => BigInt(percent) * RS; // percent -> rate units

// The worked example in the README: a monthly-paid employee on PHP 25,000,
// resigning on 15 March 2026 after being hired on 1 June 2019.
function base(over) {
  return Object.assign({
    cause: "resignation",
    dateHired: "2019-06-01",
    dateSeparated: "2026-03-15",
    coeRequested: "2026-03-16",
    today: "2026-03-20",
    payBasis: "monthly",
    monthlyRate: M(25000),
    dailyRate: 0n,
    dayDivisor: D(313),
    unpaidDays: D(10),
    otherEarnings: 0n,
    basicEarnedYTD: M(60000),
    thirteenthPaid: 0n,
    leaveDays: D(5),
    leaveExemptDays: D(12),
    sepFactorMonths: 0n,
    sepFloorMonths: 0n,
    sepPayOverride: null,
    sepTaxExempt: false,
    otherTaxable: 0n,
    otherExempt: 0n,
    deductions: [],
    priorGross: 0n,
    priorBenefits: 0n,
    contributions: 0n,
    taxWithheld: 0n,
    benefitCap: F.DEFAULTS.benefitCap,
    taxTable: F.TAX_TABLE_2023,
    releaseDays: 30,
    coeDays: 3
  }, over || {});
}

/* ---------------- parsing ---------------- */

test("parseMoney reads grouped and decimal pesos as whole centavos", () => {
  assert.equal(F.parseMoney("25,000"), 2500000n);
  assert.equal(F.parseMoney("₱ 1,234.56"), 123456n);
  assert.equal(F.parseMoney("0.07"), 7n);
  assert.equal(F.parseMoney(".5"), 50n);
  assert.equal(F.parseMoney(""), 0n);
  assert.equal(F.parseMoney("   "), 0n);
  assert.equal(F.parseMoney(null), 0n);
  assert.equal(F.parseMoney("-250"), -25000n);
});

test("parseMoney rounds a third decimal half away from zero", () => {
  assert.equal(F.parseMoney("12.344"), 1234n);
  assert.equal(F.parseMoney("12.345"), 1235n);
  assert.equal(F.parseMoney("12.346"), 1235n);
});

test("parseMoney rejects text and absurd amounts instead of returning zero", () => {
  assert.equal(F.parseMoney("oops"), null);
  assert.equal(F.parseMoney("1.2.3"), null);
  assert.equal(F.parseMoney("-"), null);
  assert.equal(F.parseMoney("99999999999999999"), null);
});

test("parseRate keeps three decimals and refuses negatives", () => {
  assert.equal(F.parseRate("12.5"), 12500n);
  assert.equal(F.parseRate("0.5"), 500n);
  assert.equal(F.parseRate("393.5"), 393500n);
  assert.equal(F.parseRate(""), 0n);
  assert.equal(F.parseRate("-1"), null);
  assert.equal(F.parseRate("abc"), null);
});

test("parseCount takes whole days only", () => {
  assert.equal(F.parseCount("30"), 30);
  assert.equal(F.parseCount("0"), 0);
  assert.equal(F.parseCount("3.5"), null);
  assert.equal(F.parseCount("-3"), null);
  assert.equal(F.parseCount(""), null);
});

test("formatMoney groups thousands and always shows two centavos", () => {
  assert.equal(F.formatMoney(2500000n), "₱25,000.00");
  assert.equal(F.formatMoney(7n), "₱0.07");
  assert.equal(F.formatMoney(123456789n), "₱1,234,567.89");
  assert.equal(F.formatMoney(-50000n), "-₱500.00");
});

test("divRound rounds half away from zero in both directions", () => {
  assert.equal(F.divRound(5n, 2n), 3n);
  assert.equal(F.divRound(-5n, 2n), -3n);
  assert.equal(F.divRound(4n, 2n), 2n);
  assert.equal(F.divRound(1n, 0n), 0n);
});

/* ---------------- dates and service ---------------- */

test("addDays and daysBetween work across month and year ends", () => {
  assert.equal(F.addDays("2026-03-15", 30), "2026-04-14");
  assert.equal(F.addDays("2026-12-20", 30), "2027-01-19");
  assert.equal(F.addDays("2024-02-28", 1), "2024-02-29"); // leap year
  assert.equal(F.daysBetween("2026-03-20", "2026-04-14"), 25);
  assert.equal(F.daysBetween("2026-04-20", "2026-04-14"), -6);
  assert.equal(F.addDays("not-a-date", 3), null);
});

test("parseDate rejects impossible calendar dates", () => {
  assert.equal(F.parseDate("2026-02-30"), null);
  assert.equal(F.parseDate("2026-13-01"), null);
  assert.equal(F.parseDate("15/03/2026"), null);
  assert.notEqual(F.parseDate("2026-02-28"), null);
});

test("serviceLength counts the last day as worked", () => {
  const s = F.serviceLength("2019-06-01", "2026-03-15");
  assert.deepEqual({ y: s.years, m: s.months, d: s.days }, { y: 6, m: 9, d: 15 });
  const exact = F.serviceLength("2020-01-01", "2020-12-31");
  assert.deepEqual({ y: exact.years, m: exact.months, d: exact.days }, { y: 1, m: 0, d: 0 });
  const oneDay = F.serviceLength("2026-03-15", "2026-03-15");
  assert.equal(oneDay.totalDays, 1);
  assert.equal(F.serviceLength("2026-03-15", "2026-03-14"), null);
});

test("a fraction of at least six months is credited as a whole year", () => {
  assert.equal(F.serviceLength("2020-01-01", "2025-06-30").credited, 6); // 5y 6m
  assert.equal(F.serviceLength("2020-01-01", "2025-05-31").credited, 5); // 5y 5m
  assert.equal(F.serviceLength("2025-01-01", "2025-07-31").credited, 1); // 0y 7m
});

/* ---------------- daily rate ---------------- */

test("the daily rate divides a monthly salary by the chosen factor", () => {
  assert.equal(F.dailyFromMonthly(M(25000), D(313)), 95847n);     // 958.47
  assert.equal(F.dailyFromMonthly(M(25000), D(261)), 114943n);    // 1,149.43
  assert.equal(F.dailyFromMonthly(M(20000), F.parseRate("393.5")), 60991n);
  assert.equal(F.dailyFromMonthly(M(25000), 0n), 0n);             // no divide by zero
});

test("forDays handles half days without floating point", () => {
  assert.equal(F.forDays(95847n, F.parseRate("2.5")), 239618n);
  assert.equal(F.forDays(95847n, 0n), 0n);
});

/* ---------------- tax table ---------------- */

test("taxOn matches the graduated table at and around each boundary", () => {
  assert.equal(F.taxOn(M(250000), F.TAX_TABLE_2023), 0n);
  assert.equal(F.taxOn(M(400000), F.TAX_TABLE_2023), M(22500));
  assert.equal(F.taxOn(M(500000), F.TAX_TABLE_2023), M(42500));
  assert.equal(F.taxOn(M(800000), F.TAX_TABLE_2023), M(102500));
  assert.equal(F.taxOn(M(2000000), F.TAX_TABLE_2023), M(402500));
  assert.equal(F.taxOn(M(8000000), F.TAX_TABLE_2023), M(2202500));
  assert.equal(F.taxOn(M(10000000), F.TAX_TABLE_2023), M(2902500));
  assert.equal(F.taxOn(0n, F.TAX_TABLE_2023), 0n);
  assert.equal(F.taxOn(-M(1000), F.TAX_TABLE_2023), 0n);
});

test("taxOn uses whatever table it is handed", () => {
  const flat = [{ over: 0n, base: 0n, rate: P(10) }];
  assert.equal(F.taxOn(M(100000), flat), M(10000));
});

/* ---------------- the final pay computation ---------------- */

test("a resignation adds up to gross, and nothing is withheld below the tax floor", () => {
  const r = F.compute(base());
  assert.equal(r.dailyRate, 95847n);
  assert.equal(F.formatMoney(r.earnings[0].amount), "₱9,584.70");   // 10 unpaid days
  assert.equal(F.formatMoney(r.earnings[2].amount), "₱5,000.00");   // 60,000 / 12
  assert.equal(F.formatMoney(r.leaveTotal), "₱4,792.35");           // 5 days
  assert.equal(r.leaveOverLimit, 0n);                                // within de minimis
  assert.equal(r.separationPay, 0n);
  assert.equal(F.formatMoney(r.gross), "₱19,377.05");
  assert.equal(r.gross, r.earnings.reduce((s, e) => s + e.amount, 0n));
  assert.equal(r.tax.taxableIncome, M(9584) + 70n);                 // only the wages
  assert.equal(r.tax.annualTaxDue, 0n);
  assert.equal(r.net, r.gross);
});

test("13th month pay is the year's basic salary over twelve, less what was paid", () => {
  const r = F.compute(base({ basicEarnedYTD: M(150000), thirteenthPaid: M(5000) }));
  assert.equal(r.thirteenthEarned, M(12500));
  assert.equal(r.earnings[2].amount, M(7500));
});

test("13th month pay already overpaid shows as a negative line, not a silent zero", () => {
  const r = F.compute(base({ basicEarnedYTD: M(60000), thirteenthPaid: M(8000) }));
  assert.equal(r.earnings[2].amount, -M(3000));
});

test("leave paid up to 31 December 2025 has 10 exempt days, from 1 January 2026 it has 12", () => {
  assert.deepEqual([F.leaveExemptLimit("2025-12-31").days, F.leaveExemptLimit("2025-12-31").rule], [10, "RR 11-2018"]);
  assert.deepEqual([F.leaveExemptLimit("2026-01-01").days, F.leaveExemptLimit("2026-01-01").rule], [12, "RR 29-2025"]);
  assert.equal(F.leaveExemptLimit("2026-01-06").days, 12);
  assert.equal(F.leaveExemptLimit("2019-05-31").days, 10);
});

test("with no payment date the newest leave limit applies, not the oldest", () => {
  assert.equal(F.leaveExemptLimit("").days, 12);
});

test("the printed sheet names the exempt days, the limit and the rule for the payment date", () => {
  assert.equal(F.leaveTaxNote(D(15), D(12), "2026-01-06"), "12 of them are counted as tax-exempt. The limit for leave paid on 6 January 2026 is 12 days of vacation leave a year (BIR RR 29-2025).");
  assert.match(F.leaveTaxNote(D(5), D(10), "2025-12-31"), /^5 of them .* is 10 days .*\(BIR RR 11-2018\)\.$/);
  // 11 typed for 2026, then the date is moved back to 2025.
  assert.match(F.leaveTaxNote(D(15), D(11), "2025-12-31"), /over the limit\.$/);
  assert.doesNotMatch(F.leaveTaxNote(D(5), D(11), "2025-12-31"), /over the limit/);
  assert.equal(F.leaveTaxNote(0n, D(12), "2026-01-06"), "");
});

test("the 365 factor pays rest days, so the form asks for them in the unpaid days", () => {
  const daily = F.dailyFromMonthly(M(25000), D(365));
  assert.equal(F.formatMoney(F.forDays(daily, D(15))), "₱12,328.80"); // 15 calendar days: half the month's pay
  assert.equal(F.formatMoney(F.forDays(daily, D(11))), "₱9,041.12");  // the 11 days worked in them: short
  const html = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "index.html"), "utf8");
  assert.match(html, /for="unpaidDays">[^\n]*with the 365 factor, rest days/);
});

test("leave above the day limit joins 13th month pay and is not taxed below the cap", () => {
  // 13th month pay 30,000 and 15 days at 1,000: 12,000 exempt, 33,000 counted against 90,000.
  const r = F.compute(base({ payBasis: "daily", dailyRate: M(1000), unpaidDays: 0n,
    basicEarnedYTD: M(360000), priorGross: M(360000), leaveDays: D(15), leaveExemptDays: D(12) }));
  assert.equal(r.leaveExempt, M(12000));
  assert.equal(r.leaveOverLimit, M(3000));
  assert.equal(r.tax.annualBenefits, M(33000));
  assert.equal(r.tax.benefitsOverCap, 0n);
  assert.equal(r.tax.taxableIncome, M(360000));
});

test("exempt leave does not use up the cap, and excess leave is taxed only above it", () => {
  const near = { payBasis: "daily", dailyRate: M(1000), unpaidDays: 0n,
    basicEarnedYTD: M(1056000), priorGross: M(1056000), leaveExemptDays: D(12) }; // 13th month 88,000
  const within = F.compute(base(Object.assign({}, near, { leaveDays: D(12) })));
  assert.equal(within.tax.annualBenefits, M(88000));
  assert.equal(within.tax.benefitsOverCap, 0n);
  const above = F.compute(base(Object.assign({}, near, { leaveDays: D(15) })));
  assert.equal(above.tax.benefitsOverCap, M(1000));
  assert.equal(above.tax.taxableIncome, M(1057000));
});

test("a minimum wage earner's wages and premiums are not taxed, other taxable pay is", () => {
  const pay = { unpaidDays: D(10), otherEarnings: M(5000), otherTaxable: M(300000) };
  const mwe = F.compute(base(Object.assign({ minimumWage: true }, pay)));
  const other = F.compute(base(pay));
  assert.equal(mwe.tax.taxableIncome, M(300000));
  assert.equal(other.tax.taxableIncome - mwe.tax.taxableIncome, M(14584) + 70n);
  assert.equal(mwe.gross, other.gross);
});

test("365 is the factor for unworked paid days, 393.5 for working every day", () => {
  assert.match(F.DAY_DIVISORS["365"], /paid but not worked/);
  assert.match(F.DAY_DIVISORS["393.5"], /works every day/);
});

test("the de minimis day count never exceeds the leave actually converted", () => {
  const r = F.compute(base({ leaveDays: D(3), leaveExemptDays: D(12) }));
  assert.equal(r.leaveExempt, r.leaveTotal);
  assert.equal(r.leaveOverLimit, 0n);
});

test("redundancy pays one month per credited year, above the one-month floor", () => {
  const r = F.compute(base({
    cause: "redundancy", sepFactorMonths: RS, sepFloorMonths: RS, sepTaxExempt: true
  }));
  assert.equal(r.service.credited, 7);
  assert.equal(r.separationPay, M(175000));          // 7 x 25,000
  assert.equal(r.separationRule.floor, M(25000));
  assert.equal(r.sepExempt, M(175000));
  assert.equal(r.tax.annualGross, 958470n);          // separation pay stays out of taxable pay
});

test("retrenchment pays half a month per year, but never less than one month", () => {
  const short = F.compute(base({
    dateHired: "2025-01-01", cause: "retrenchment",
    sepFactorMonths: 500n, sepFloorMonths: RS, sepTaxExempt: true
  }));
  assert.equal(short.service.credited, 1);
  assert.equal(short.separationRule.perYear, M(12500));
  assert.equal(short.separationPay, M(25000));       // the floor wins

  const long = F.compute(base({
    cause: "retrenchment", sepFactorMonths: 500n, sepFloorMonths: RS, sepTaxExempt: true
  }));
  assert.equal(long.separationPay, M(87500));        // 7 x 12,500
});

test("a separation pay override replaces the formula entirely", () => {
  const r = F.compute(base({
    cause: "retirement", sepFactorMonths: RS, sepFloorMonths: RS, sepPayOverride: M(40000)
  }));
  assert.equal(r.separationPay, M(40000));
  assert.equal(r.separationRule.overridden, true);
});

test("taxable separation pay is annualised while exempt separation pay is not", () => {
  const taxable = F.compute(base({ sepPayOverride: M(100000), sepTaxExempt: false }));
  const exempt = F.compute(base({ sepPayOverride: M(100000), sepTaxExempt: true }));
  assert.equal(taxable.tax.annualGross - exempt.tax.annualGross, M(100000));
  assert.equal(taxable.gross, exempt.gross);
});

test("benefits over the exempt cap are taxed, benefits under it are not", () => {
  const under = F.compute(base({ basicEarnedYTD: M(960000), priorGross: M(880000), leaveDays: 0n }));
  assert.equal(under.earnings[2].amount, M(80000));
  assert.equal(under.tax.benefitsOverCap, 0n);

  const over = F.compute(base({ basicEarnedYTD: M(1200000), priorGross: M(1100000), leaveDays: 0n }));
  assert.equal(over.earnings[2].amount, M(100000));
  assert.equal(over.tax.benefitsOverCap, M(10000));
});

test("the year-end adjustment refunds over-withheld tax and collects a shortfall", () => {
  const refund = F.compute(base({
    basicEarnedYTD: M(500000), priorGross: M(490415) + 30n, taxWithheld: M(60000)
  }));
  assert.equal(refund.tax.taxableIncome, M(500000));
  assert.equal(refund.tax.annualTaxDue, M(42500));
  assert.equal(refund.tax.adjustment, M(17500));
  assert.equal(refund.net, refund.gross + M(17500));

  const shortfall = F.compute(base({
    basicEarnedYTD: M(500000), priorGross: M(490415) + 30n, taxWithheld: M(30000)
  }));
  assert.equal(shortfall.tax.adjustment, -M(12500));
  assert.equal(shortfall.net, shortfall.gross - M(12500));
});

test("mandatory contributions reduce taxable income and cannot push it below zero", () => {
  const r = F.compute(base({ priorGross: M(300000), contributions: M(500000) }));
  assert.equal(r.tax.taxableIncome, 0n);
  assert.equal(r.tax.annualTaxDue, 0n);
});

test("deductions are listed, totalled and taken off the net", () => {
  const r = F.compute(base({
    deductions: [
      { label: "Cash advance", amount: M(3000) },
      { label: "Unreturned laptop", amount: 0n },
      { label: "SSS salary loan", amount: M(1200) }
    ]
  }));
  assert.equal(r.deductions.length, 2);               // zero lines are dropped
  assert.equal(r.deductionTotal, M(4200));
  assert.equal(r.net, r.gross - M(4200));
});

test("statutory windows run from the separation date and the COE request date", () => {
  const r = F.compute(base());
  assert.equal(r.deadlines.finalPayDue, "2026-04-14");
  assert.equal(r.deadlines.finalPayDaysLeft, 25);
  assert.equal(r.deadlines.coeDue, "2026-03-19");
  assert.equal(r.deadlines.coeDaysLeft, -1);          // already overdue on 20 March
});

test("a shorter company release period overrides the 30-day default", () => {
  const r = F.compute(base({ releaseDays: 15, coeDays: 1 }));
  assert.equal(r.deadlines.finalPayDue, "2026-03-30");
  assert.equal(r.deadlines.coeDue, "2026-03-17");
});

test("a daily-paid employee needs no divisor to get a daily rate", () => {
  const r = F.compute(base({ payBasis: "daily", dailyRate: M(610), monthlyRate: 0n }));
  assert.equal(r.dailyRate, M(610));
  assert.equal(r.earnings[0].amount, M(6100));
  assert.equal(r.monthlyRate, 1591083n);              // 610 x 313 / 12, for separation pay
});

/* ---------------- input validation ---------------- */

function rawBase(over) {
  return Object.assign({
    cause: "resignation", dateHired: "2019-06-01", dateSeparated: "2026-03-15",
    coeRequested: "", today: "2026-03-20", payBasis: "monthly",
    monthlyRate: "25,000", dailyRate: "", dayDivisor: "313", unpaidDays: "10",
    otherEarnings: "", basicEarnedYTD: "60,000", thirteenthPaid: "", leaveDays: "5",
    leaveExemptDays: "12", sepFactorMonths: "0", sepFloorMonths: "0", sepPayOverride: "",
    sepTaxExempt: false, otherTaxable: "", otherExempt: "", deductions: [],
    priorGross: "", priorBenefits: "", contributions: "", taxWithheld: "",
    benefitCap: "90,000", releaseDays: "30", coeDays: "3"
  }, over || {});
}

test("parseInputs turns the form into typed values", () => {
  const { value, errors } = F.parseInputs(rawBase());
  assert.deepEqual(errors, []);
  assert.equal(value.monthlyRate, M(25000));
  assert.equal(value.dayDivisor, D(313));
  assert.equal(value.benefitCap, M(90000));
  assert.equal(value.sepPayOverride, null);
  assert.equal(value.releaseDays, 30);
  assert.equal(F.compute(value).gross, F.compute(base()).gross);
});

test("parseInputs reports a typo instead of treating it as zero", () => {
  const { value, errors } = F.parseInputs(rawBase({ monthlyRate: "25,0OO" }));
  assert.equal(value, null);
  assert.match(errors[0], /Monthly basic salary/);
});

test("parseInputs refuses a separation date before the hire date", () => {
  const { errors } = F.parseInputs(rawBase({ dateSeparated: "2019-05-31" }));
  assert.equal(errors.length, 1);
  assert.match(errors[0], /cannot fall before/);
});

test("parseInputs requires the two dates the documents depend on", () => {
  const { errors } = F.parseInputs(rawBase({ dateHired: "", dateSeparated: "" }));
  assert.equal(errors.length, 2);
});

test("parseInputs rejects negative pay and a zero day divisor", () => {
  const neg = F.parseInputs(rawBase({ monthlyRate: "-25000" }));
  assert.match(neg.errors[0], /cannot be negative/);
  const zero = F.parseInputs(rawBase({ dayDivisor: "0" }));
  assert.match(zero.errors[0], /greater than zero/);
});

test("parseInputs falls back to the statutory windows when the fields are blank", () => {
  const { value } = F.parseInputs(rawBase({ releaseDays: "", coeDays: "" }));
  assert.equal(value.releaseDays, F.DEFAULTS.releaseDays);
  assert.equal(value.coeDays, F.DEFAULTS.coeDays);
});

test("an unknown cause falls back to resignation rather than crashing", () => {
  const { value } = F.parseInputs(rawBase({ cause: "nonsense" }));
  assert.equal(value.cause, "resignation");
});

test("every cause has a label and a note, and the paying ones have prefills", () => {
  Object.keys(F.CAUSES).forEach((k) => {
    const c = F.CAUSES[k];
    assert.ok(c.label && c.note, k + " needs a label and a note");
    if (c.pay) {
      assert.ok(F.parseRate(c.pay.factorMonths) !== null, k + " factor must parse");
      assert.ok(F.parseRate(c.pay.floorMonths) !== null, k + " floor must parse");
    }
  });
});

test("formatDate reads the way a Philippine certificate reads", () => {
  assert.equal(F.formatDate("2026-03-15"), "15 March 2026");
  assert.equal(F.formatDate(""), "");
  assert.equal(F.formatDate("nope"), "nope");
});

test("amountInWords spells a figure the way a quitclaim has to", () => {
  assert.equal(F.amountInWords(1937705n), "Nineteen Thousand Three Hundred Seventy-Seven Pesos and 05/100");
  assert.equal(F.amountInWords(0n), "Zero Pesos and 00/100");
  assert.equal(F.amountInWords(100n), "One Pesos and 00/100");
  assert.equal(F.amountInWords(2500000n), "Twenty-Five Thousand Pesos and 00/100");
  assert.equal(F.amountInWords(10000000000n), "One Hundred Million Pesos and 00/100");
  assert.equal(F.amountInWords(-50050n), "Minus Five Hundred Pesos and 50/100");
});
