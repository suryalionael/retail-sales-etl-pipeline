import type { Check, Meta } from "../data";
import { count, countWord, percent, poundsExact } from "../format";

const REASONS: Record<string, string> = {
  exact_duplicate: "Exact duplicate",
  missing_description: "No description",
  zero_price: "Zero price",
  stock_write_off: "Stock written off",
  accounting_entry: "Bad-debt entry",
  sign_mismatch: "Sign mismatch",
  missing_key_field: "Missing key field",
};
const STAGES: Record<Check["stage"], string> = {
  source: "Source file",
  split: "Accept or reject",
  warehouse: "Warehouse, before commit",
};
const CHARGES: Record<string, string> = {
  postage: "Postage and carriage",
  fee: "Marketplace, bank and commission fees",
  adjustment: "Manual adjustments, discounts and samples",
  voucher: "Gift vouchers",
};

export function Pipeline({ meta }: { meta: Meta }) {
  const { manifest: run, reconciliation: sums } = meta;
  const reasons = [...run.rejected.by_reason].sort((a, b) => b.rows - a.rows);
  const most = reasons[0].rows;
  const passed = run.checks.filter((check) => check.passed).length;
  const warnings = run.checks.filter((check) => !check.blocking).length;
  const rate = run.rejected.rows / run.source.rows;

  return (
    <section id="pipeline" class="pipeline" aria-labelledby="pipeline-title">
      <div class="wrap">
        <h2 id="pipeline-title">Every source row is loaded or rejected for a reason</h2>
        <p class="intro">
          The run on {new Date(run.finished_at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}{" "}
          read {count(run.source.rows)} rows and passed {passed} of {run.checks.length} checks. This
          section covers the whole run. The filters above do not change it.
        </p>

        <div class="countoff">
          <div class="strip" role="img" aria-label={`${count(run.accepted.rows)} rows loaded and ${count(run.rejected.rows)} rejected, drawn to scale`}>
            <i class="fill-sales" style={{ flexGrow: run.accepted.rows }} />
            <i class="torn fill-returns" style={{ flexGrow: run.rejected.rows }} />
          </div>
          <div class="strip-labels">
            <p>
              <strong>{count(run.accepted.rows)}</strong> rows loaded
            </p>
            <p>
              <strong>{count(run.rejected.rows)}</strong> rejected ({percent(rate)})
            </p>
          </div>
        </div>

        <div class="pipeline-grid">
          <section class="pink-copy">
            <h3>Rejected rows</h3>
            <p>Each one is kept in the warehouse table rejected_rows with its reason.</p>
            <table>
              <thead>
                <tr>
                  <th scope="col">Reason</th>
                  <th scope="col" class="num">Rows</th>
                  <th scope="col" class="num">Value</th>
                </tr>
              </thead>
              <tbody>
                {reasons.map((item) => (
                  <tr key={item.reason}>
                    <th scope="row">
                      {REASONS[item.reason] ?? item.reason}
                      <small>{item.description}</small>
                      <i class="mini fill-returns" style={{ width: `${(item.rows / most) * 100}%` }} />
                    </th>
                    <td class="num strong">{count(item.rows)}</td>
                    <td class="num">{poundsExact(item.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section class="panel">
            <h3>The money adds up to the source</h3>
            <p>Product sales on this page exclude the other lines, which are kept in the warehouse.</p>
            <table class="ledger">
              <tbody>
                <Line label="Gross product sales" amount={sums.gross_sales} />
                <Line label="Returned products" amount={sums.returns} />
                <Line label="Net product sales" amount={sums.net_sales} total />
                {sums.charges.map((charge) => (
                  <Line key={charge.item_type} label={CHARGES[charge.item_type] ?? charge.item_type} amount={charge.amount} />
                ))}
                <Line label="Rejected rows" amount={run.rejected.amount} />
                <Line label="Total" amount={sums.net_sales + sums.other_charges + run.rejected.amount} total />
                <Line label="Sum of the source file" amount={run.source.amount} />
              </tbody>
            </table>
          </section>
        </div>

        <section class="panel">
          <h3>Checks in this run</h3>
          <p>
            A failed check stops the run and rolls back the load, so the warehouse keeps its last good
            state. {countWord(warnings)} of these checks only warn.
          </p>
          <details open={passed < run.checks.length}>
            <summary>
              {passed} of {run.checks.length} passed. See each check
            </summary>
            <div class="scroll" tabIndex={0} role="region" aria-label="Checks">
              <table class="checks">
                <thead>
                  <tr>
                    <th scope="col">Check</th>
                    <th scope="col" class="wide-only">Stage</th>
                    <th scope="col" class="num">Found</th>
                    <th scope="col" class="num wide-only">Allowed</th>
                    <th scope="col">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {run.checks.map((check) => (
                    <tr key={check.name}>
                      <th scope="row">
                        {check.description}
                        {!check.blocking && <small> Warns only.</small>}
                        <small class="narrow-only">Allowed: {limit(check)}</small>
                      </th>
                      <td class="wide-only">{STAGES[check.stage]}</td>
                      <td class="num">{observed(check)}</td>
                      <td class="num wide-only">{limit(check)}</td>
                      <td>
                        <span class={check.passed ? "result ok" : "result bad"}>
                          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                            <path d={check.passed ? "M2 7.5 5.5 11 12 3.5" : "M3 3l8 8M11 3l-8 8"} />
                          </svg>
                          {check.passed ? "Passed" : check.blocking ? "Failed" : "Warning"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </section>

        <dl class="run-facts">
          <div><dt>Load</dt><dd>{run.load.mode === "full" ? "Full" : "Incremental"}, {count(run.load.inserted)} new rows</dd></div>
          <div><dt>Warehouse</dt><dd>{count(run.warehouse.products)} products, {run.warehouse.markets} markets, {run.warehouse.days} days</dd></div>
          <div><dt>Source file SHA-256</dt><dd class="hash">{run.source.sha256}</dd></div>
        </dl>
      </div>
    </section>
  );
}

function Line({ label, amount, total }: { label: string; amount: number; total?: boolean }) {
  return (
    <tr class={total ? "total" : undefined}>
      <th scope="row">{label}</th>
      <td class="num">{poundsExact(amount)}</td>
    </tr>
  );
}

const isShare = (check: Check) => check.name.endsWith("_rate");
const observed = (check: Check) => (isShare(check) ? percent(check.observed) : count(check.observed));

function limit(check: Check): string {
  const [sign, value] = check.limit.split(" ");
  const number = isShare(check) ? `${Number(value) * 100}%` : value;
  return sign === "<=" ? `up to ${number}` : sign === ">" ? `more than ${number}` : number;
}
