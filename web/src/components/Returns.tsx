import type { Meta } from "../data";
import { count, countWord, marketName, money, percent, poundsWhole, productName } from "../format";
import { quickReversals, returnRate, type Slice } from "../model";
import { dayAndMonth } from "./Headline";

interface Props {
  meta: Meta;
  slice: Slice;
  isDefault: boolean;
}

const minutes = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 60_000;

function gap(from: string | null, to: string): string {
  if (!from) return "No matching sale found";
  const wait = minutes(from, to);
  if (wait < 60) return `${wait} minutes`;
  if (wait < 1440) return `${Math.round(wait / 60)} hours`;
  return `${Math.round(wait / 1440)} days`;
}

export function Returns({ meta, slice, isDefault }: Props) {
  const mistakes = quickReversals(meta);
  const mistaken = mistakes.reduce((sum, item) => sum + item.amount, 0);
  const { gross_sales: gross, returns } = meta.reconciliation;

  return (
    <section class="panel came-back">
      <div>
        <h3>What came back</h3>
        <p class="takeaway">
          {countWord(mistakes.length)} large orders cancelled within {Math.max(...mistakes.map((item) => item.wait))}{" "}
          minutes make up {percent(mistaken / -returns)} of all returned value.
        </p>
        <p>
          They were probably entered by mistake. Over the whole file{" "}
          {percent(-returns / gross)} of gross sales came back. Without those orders it is{" "}
          {percent((-returns - mistaken) / (gross - mistaken))}.
        </p>
        {!isDefault && (
          <p>
            With your filters, {percent(returnRate(slice.total))} came back: {money(-slice.total.returns)}.
          </p>
        )}
      </div>
      <div class="scroll" tabIndex={0} role="region" aria-label="Largest cancellations">
        <table>
          <caption>Largest cancelled lines in the whole file</caption>
          <thead>
            <tr>
              <th scope="col">Product</th>
              <th scope="col" class="num wide-only">Units</th>
              <th scope="col" class="num">Value</th>
              <th scope="col" class="wide-only">Cancelled</th>
              <th scope="col">Time since sale</th>
            </tr>
          </thead>
          <tbody>
            {meta.cancelled_orders.map((item) => (
              <tr key={item.invoice_no + item.stock_code}>
                <th scope="row">
                  {productName(item.product_name)} <small>{marketName(item.country)}</small>
                </th>
                <td class="num wide-only">{count(item.units)}</td>
                <td class="num strong">{poundsWhole(item.amount * 100)}</td>
                <td class="wide-only">{dayAndMonth(item.cancelled_at)}</td>
                <td>{gap(item.sold_at, item.cancelled_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
