# commissions

**Comisiones claras** (sample 6 of 8): drop sales and returns, write (or load) the commission rules, and every salesperson gets
a monthly statement where each number is shown with its formula. It is a **sample** of what can be built, shown on the site with invented data;
each real project is built for its own case. It pays nothing and never changes the rules by itself.

## The calculation (`src/commission.js`)

Money is kept in whole cents and rates in basis points, so every figure is exact and can be redone with a calculator.

| Step | Rule |
|---|---|
| Net sales of a category | sales − returns |
| Commission of a category | net sales × the category's rate, rounded to the cent (half away from zero) |
| Tier extra | for each step, its extra rate × the part of the person's **total** net sales that falls inside the step (a step runs from its "desde" to the next step's "desde") |
| Bonus | the amount of the highest bonus whose "desde" the total net sales reach (only one is paid) |
| Total | commission + tier extra + bonus; never below zero when the rules say so (the statement says when it applied) |
| Returns | counted in the month they were made, or in the month of the sale they come from (the rules say which; needs the sale date in the returns file, otherwise they fall back to the return month and the page says so) |

Sale lines with no salesperson are never paid and never lost: the page shows how many there are and how much.

## Nothing is guessed

The rules (`data/reglas-ejemplo.json` is an example; the page saves and loads the same file) belong to the client and are signed off by them. A
category in the data without a written rate stops the run: no numbers appear until every category has its percentage. A rate outside 0 to 100 %
counts as missing. Every statement ends with the rules it was calculated with.

## Files

**Sales** (date, salesperson, category, amount) and optional **returns** (date, salesperson, category, amount, sale date). They can be dropped
together in any order (told apart by their headers and file name), columns can be matched by hand, and a rules file can come with them.

## Commands

```bash
npm test                # 17 tests: all 156 sample statements against an independent Python computation to the cent, reconciliation to total sales, rounding, tiers, bonus, returns in either month, the floor, missing rules, the rules file, 100 000 lines, no network
npm run browser-test    # 12 real-browser checks (Edge from WSL): every month and statement against the same computation, rules editing/saving, blocked run without rules, printing, files in any order, phone width, privacy
npm run serve           # http://127.0.0.1:4201/index.html  (add ?sample to skip the first screen; &tab=estados&who=<name> or &tab=reglas)
npm run shots           # phone and desktop screenshots into demo/screenshots/
npm run make-sample     # rebuild the sample sales, returns and rules in data/ from ../common (invented data)
python3 tools/expected-commissions.py   # rebuild tests/fixtures/expected.json (independent computation of every statement)
```

Stack: plain ES modules, shared `web-kit` copied into `kit/`, no build step, CSP that only allows the page's own files.
