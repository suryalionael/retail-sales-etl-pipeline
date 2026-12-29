import { useCallback, useEffect, useMemo, useState } from "preact/hooks";
import { loadCore, loadProducts, type Meta, type Orders, type Products } from "./data";
import { defaults, readFilters, sameFilters, writeFilters } from "./filters";
import { sliceOrders, type Filters } from "./model";
import { Arrivals } from "./components/Arrivals";
import { Customers } from "./components/Customers";
import { FilterBar } from "./components/FilterBar";
import { Headline, subject } from "./components/Headline";
import { MoneyBars } from "./components/MoneyBars";
import { Months } from "./components/Months";
import { Pipeline } from "./components/Pipeline";
import { ProductTable } from "./components/ProductTable";
import { Returns } from "./components/Returns";
import { TooltipLayer } from "./components/Tooltip";

const REPO = "https://github.com/suryalionael/retail-sales-etl-pipeline";

export function App() {
  const [core, setCore] = useState<[Meta, Orders] | null>(null);
  const [products, setProducts] = useState<Products | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const [productFailure, setProductFailure] = useState<string | null>(null);

  const getCore = useCallback(() => {
    setFailure(null);
    loadCore().then(setCore, (error: Error) => setFailure(error.message));
  }, []);
  const getProducts = useCallback(() => {
    setProductFailure(null);
    loadProducts().then(setProducts, (error: Error) => setProductFailure(error.message));
  }, []);
  useEffect(getCore, [getCore]);
  useEffect(getProducts, [getProducts]);

  return (
    <>
      <a class="skip" href="#main">
        Skip to the dashboard
      </a>
      <header class="top">
        <div class="wrap top-row">
          <h1>Online Retail: a year of sales and returns</h1>
          <nav aria-label="Page sections">
            <a href="#sales">Sales</a>
            <a href="#pipeline">Pipeline checks</a>
            <a href={REPO}>Code</a>
          </nav>
        </div>
      </header>
      <main id="main">
        {failure ? (
          <div class="wrap notice" role="alert">
            <h2>The sales data did not load</h2>
            <p>{failure}</p>
            <button type="button" class="button" onClick={getCore}>
              Load the data again
            </button>
          </div>
        ) : core ? (
          <Dashboard meta={core[0]} orders={core[1]} products={products} productFailure={productFailure} onRetryProducts={getProducts} />
        ) : (
          <Loading />
        )}
      </main>
      <TooltipLayer />
    </>
  );
}

function Loading() {
  return (
    <div role="status">
      <div class="filters" />
      <div class="wrap lead">
        <p>Loading 13 months of orders…</p>
        <div class="placeholder" />
      </div>
    </div>
  );
}

interface DashboardProps {
  meta: Meta;
  orders: Orders;
  products: Products | null;
  productFailure: string | null;
  onRetryProducts: () => void;
}

function Dashboard({ meta, orders, products, productFailure, onRetryProducts }: DashboardProps) {
  const [filters, setFilters] = useState(() => readFilters(meta, location.search));

  const change = useCallback(
    (patch: Partial<Filters>) => {
      const next = { ...filters, ...patch };
      if (sameFilters(filters, next)) return;
      const query = writeFilters(meta, next);
      history.pushState(null, "", `${location.pathname}${query && `?${query}`}${location.hash}`);
      setFilters(next);
    },
    [filters, meta],
  );

  useEffect(() => {
    const onBack = () => setFilters(readFilters(meta, location.search));
    addEventListener("popstate", onBack);
    return () => removeEventListener("popstate", onBack);
  }, [meta]);

  // Links to #pipeline arrive before the section exists, so scroll once it does.
  useEffect(() => {
    document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, []);

  const slice = useMemo(() => sliceOrders(meta, orders, filters), [meta, orders, filters]);
  const isDefault = sameFilters(filters, defaults(meta));

  return (
    <>
      <section id="sales" aria-label="Sales">
        <FilterBar
          meta={meta}
          filters={filters}
          onChange={change}
          onReset={isDefault ? null : () => change(defaults(meta))}
        />
        {!isDefault && (
          <div class="active-filters">
            <p>{subject(meta, filters)}</p>
            <a href="#sales">Change</a>
          </div>
        )}
        <div class="wrap">
          <div class="lead">
            <Headline meta={meta} slice={slice} filters={filters} />
            <Months meta={meta} slice={slice} filters={filters} onChange={change} />
          </div>
          <div class="pair">
            <MoneyBars dimension="market" meta={meta} slice={slice} filters={filters} onChange={change} />
            <MoneyBars dimension="category" meta={meta} slice={slice} filters={filters} onChange={change} />
          </div>
          <ProductTable
            meta={meta}
            products={products}
            failure={productFailure}
            onRetry={onRetryProducts}
            filters={filters}
          />
          <div class="pair">
            <Customers slice={slice} />
            <Arrivals slice={slice} />
          </div>
          <Returns meta={meta} slice={slice} isDefault={isDefault} />
        </div>
      </section>
      <Pipeline meta={meta} />
      <footer class="wrap foot">
        <p>
          Data: <a href={meta.manifest.source.page}>UCI Online Retail</a> by Daqing Chen, licensed{" "}
          <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Categories were added
          by this project. <a href={REPO}>See the code and tests</a>.
        </p>
      </footer>
    </>
  );
}
