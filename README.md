# Final pay & Certificate of Employment generator (Philippines)

A free, single-page tool that computes a Philippine employee's **final pay** to the centavo —
unpaid wages, pro-rated 13th month pay, leave conversion, separation pay and the year-end tax
adjustment — tracks the **DOLE release windows**, and prints the **computation sheet**, the
**Certificate of Employment** and a **receipt, release and quitclaim**. Part of the
**Open MSME** family of free tools for micro and small businesses in India and the Philippines.

Everything runs in the browser. Nothing is uploaded, nothing is stored: reloading the page
clears the form.

## What it does

Enter what you already know from the payroll register and the tool builds the last pay the way
a Philippine payroll clerk does:

1. **Daily rate** — for a monthly-paid employee, monthly basic salary × 12 ÷ the days-in-a-year
   factor your payroll uses (261, 313, 365 or 393.5, or your own). 365 is for someone whose rest
   days and holidays are paid but not worked; 393.5 is for someone required to work every day of
   the year (393.8 in a year with four special days: type it). A daily-paid wage is entered
   straight.
2. **Unpaid wages** — daily rate × days not yet paid, plus any overtime, night differential or
   holiday premium. Count paid holidays as well as days worked and, with the 365 factor, rest days.
3. **13th month pay** — basic salary earned in the calendar year ÷ 12, less whatever was already
   paid, which is the pro-rated share a separated employee has earned (PD 851).
4. **Leave conversion** — unused leave days at the daily rate, split into the tax-exempt days and
   the rest. The tool fills in the yearly limit for the date on the documents: 12 days of vacation
   leave when paid in 2026 or later, 10 before. You can change it. The printed computation names
   the days, the limit and the rule used.
5. **Separation pay** — the higher of *months per year of service × credited years* and the
   statutory floor, prefilled per separation cause and fully editable, or an amount you enter
   directly for a retirement plan, CBA or settlement. A fraction of at least six months counts
   as one whole year.
6. **Year-end tax adjustment** — the year is annualised with this final pay included: taxable
   pay, plus 13th month pay, leave above the tax-exempt days and other benefits where together
   they pass the exempt cap, less the employee's mandatory SSS, PhilHealth and Pag-IBIG
   contributions. Tax actually due for the year against tax already withheld gives a **refund**
   added to the final pay or a shortfall deducted.
7. **Deductions** — three labelled lines, each taken off the net.

The result panel shows the net figure with a line-by-line breakdown, plus the two deadlines:
when the final pay is due and when the COE is due.

### Worked example

A monthly-paid employee on ₱25,000, hired 1 June 2019, last day 15 March 2026, resigning, with
10 unpaid days, 5 unused leave days, and ₱60,000 of basic salary earned so far this year:

| Line | Amount |
|---|---|
| Daily rate (25,000 × 12 ÷ 313) | ₱958.47 |
| Unpaid basic wages (10 days) | ₱9,584.70 |
| 13th month pay (60,000 ÷ 12) | ₱5,000.00 |
| Unused leave converted (5 days) | ₱4,792.35 |
| **Gross final pay** | **₱19,377.05** |

Length of service is 6 years 9 months 15 days — 7 years credited for separation pay, had the
cause been one that carries it. The final pay falls due 14 April 2026, thirty days after the
last day of employment.

## Who it's for

Philippine HR staff, bookkeepers and small-firm owners who have to clear a leaver properly:
get the computation right, release it inside the window, and hand over a certificate and a
quitclaim that say only what is true.

## The rules it implements

| Rule | What it governs here |
|---|---|
| **DOLE Labor Advisory No. 06-20** | Final pay released within **30 days** of separation; Certificate of Employment issued within **3 days** of the request. Both windows are editable, because a company policy, contract or CBA more favourable to the employee prevails. |
| **Presidential Decree No. 851** | 13th month pay = basic salary earned in the calendar year ÷ 12, pro-rated for a separated employee. |
| **Labor Code Art. 95** | Five days of service incentive leave a year, commutable to cash when unused. Not required of a business that regularly employs fewer than ten people, or for an employee who already has five days of paid vacation leave. |
| **Labor Code Art. 298** | Separation pay for redundancy and labour-saving devices (1 month per year of service) and for retrenchment and closure not due to serious losses (½ month per year), with a one-month floor. |
| **Labor Code Art. 299** | Separation pay on a health ground: 1 month or ½ month per year of service, whichever is greater. |
| **Labor Code Art. 113** | Deductions from wages need the employee's written authorisation or a basis in law — stated on the form, not enforced by it. |
| **NIRC Sec. 32(B)(6)(b)** | Separation benefits received for a cause beyond the employee's control are excluded from income tax. |
| **NIRC Sec. 32(B)(7)(e)**, as amended by RA 10963 | 13th month pay and other benefits exempt up to a cap — prefilled at ₱90,000 and editable. |
| **RR 2-98 Sec. 2.78.1(A)(3)(a)**, as amended by [RR 29-2025](https://bir-cdn.bir.gov.ph/BIR/pdf/RR%20No.%2029-2025.pdf) (published 22 December 2025, in force 6 January 2026) and, before it, [RR 11-2018](https://bir-cdn.bir.gov.ph/local/pdf/RR%20No.%2011-2018.pdf) | Vacation leave of a private employee paid in cash is exempt up to **12 days a year** when paid in 2026 or later and **10 days** when paid earlier. The limit is a yearly one, so the tool uses 12 for 1 to 5 January 2026 as well. |
| **Leave above that limit** ([Vialto Partners on RR 29-2025](https://vialtopartners.com/regional-alerts/philippines-payroll-and-compensation-small-perks-big-changes-updated-de-minimis-benefits-thresholds); [KPMG, 15 January 2026](https://kpmg.com/xx/en/our-insights/gms-flash-alert/2026/flash-alert-2026-014.html)) | Joins 13th month pay and other benefits under the ₱90,000 cap. Leave inside the limit does not use the cap. Taken from tax advisers' notes, not read in the regulation itself. |
| **RR 2-98 Sec. 2.78.1(B)(13)**, as amended by [RR 11-2018](https://bir-cdn.bir.gov.ph/local/pdf/RR%20No.%2011-2018.pdf) | Basic, overtime, holiday and night differential pay of a statutory minimum wage earner is exempt from income tax. Tick the box in section 6. |
| **Day factors** ([DOLE Bureau of Working Conditions slides, 2019](https://cda.gov.ph/wp-content/uploads/2019/07/coopsday-DOLE-BWC-FAQs-on-Labor-Standards.pdf)) | 365: rest days and holidays paid but not worked. 393.8 (393.5 with three special days): required to work every day. 313 and 261: not paid on one or two rest days a week. |
| **NIRC Sec. 24(A)**, as amended by RA 10963 | Graduated income tax on compensation — prefilled with the rates effective 1 January 2023 and fully editable, row by row. |

Labor Code articles are cited in the numbering introduced by **DOLE Department Advisory No. 01,
series of 2015**. Art. 298 and 299 were Art. 283 and 284 before the renumbering, and the old
numbers still appear in older decisions and templates.

**Every rate, cap, divisor and window on the page is an editable field.** The prefilled values
are the ones in force when this tool was written; fields labelled *"verify against the current
rules"* move often enough that you should expect them to have changed. Check each one against
the current DOLE and BIR issuances before you pay anybody.

## Install and run

It is a static page — no build step, no dependencies, no network calls. Serve the folder:

```sh
python3 -m http.server 8235
```

Then open <http://localhost:8235/>. Opening `index.html` directly works too.

Tests cover the arithmetic — parsing, rounding, dates, service length, the tax table and the
whole computation:

```sh
node --test
```

## Scope and accuracy

This is a computation and drafting aid, **not legal advice**, and not a payroll system of record.

- It computes compensation from **one employer** for **one calendar year**. It does not take in a
  previous employer's figures, fringe benefit tax, or any substituted-filing paperwork.
- It does **not** compute retirement pay under Labor Code Art. 302 or under a retirement plan,
  and it does not know your SSS, PhilHealth or Pag-IBIG contribution tables — enter those
  amounts from your own records.
- It does not decide whether a dismissal was valid, whether a cause is a just or an authorized
  one, or what a disputed separation is worth.
- The **Certificate of Employment states only what you typed**: the employee, the type of work
  and the dates of engagement and separation. The last salary rate and the reason for separation
  appear only if you tick them. Nothing about conduct, performance or eligibility for rehire is
  ever added.
- The **quitclaim records a payment**; it does not create one. Philippine labour tribunals set a
  quitclaim aside where it was not signed voluntarily and with a full understanding of what it
  gives up, or where the consideration is unconscionably low against what was actually due. Pay
  the correct amount first. Have counsel review the document before you use it.
- Money is held in **whole centavos** as integers throughout — no floating-point arithmetic
  touches a peso figure — and every derived amount is rounded half away from zero.

MIT licensed.
