CREATE TABLE IF NOT EXISTS dim_date (
    date_key INTEGER PRIMARY KEY,
    full_date DATE NOT NULL UNIQUE,
    year SMALLINT NOT NULL,
    quarter SMALLINT NOT NULL,
    month SMALLINT NOT NULL,
    month_name TEXT NOT NULL,
    day SMALLINT NOT NULL,
    day_of_week SMALLINT NOT NULL,
    day_name TEXT NOT NULL,
    iso_week SMALLINT NOT NULL
);

-- The source is one online shop, so its only place attribute is the customer's country.
CREATE TABLE IF NOT EXISTS dim_market (
    market_key INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    country TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS dim_product (
    product_key INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    stock_code TEXT NOT NULL UNIQUE,
    product_name TEXT NOT NULL,
    item_type TEXT NOT NULL
        CHECK (item_type IN ('product', 'postage', 'fee', 'adjustment', 'voucher')),
    category TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS fact_sales (
    line_id CHAR(32) PRIMARY KEY,
    invoice_no TEXT NOT NULL,
    line_type TEXT NOT NULL CHECK (line_type IN ('sale', 'cancellation')),
    invoice_ts TIMESTAMP NOT NULL,
    date_key INTEGER NOT NULL REFERENCES dim_date (date_key),
    market_key INTEGER NOT NULL REFERENCES dim_market (market_key),
    product_key INTEGER NOT NULL REFERENCES dim_product (product_key),
    customer_id TEXT,
    description TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    unit_price NUMERIC(12, 4) NOT NULL CHECK (unit_price > 0),
    sales_amount NUMERIC(16, 4) GENERATED ALWAYS AS (quantity * unit_price) STORED,
    loaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((line_type = 'sale') = (quantity > 0))
);

CREATE INDEX IF NOT EXISTS idx_fact_sales_invoice_ts ON fact_sales (invoice_ts);
CREATE INDEX IF NOT EXISTS idx_fact_sales_date_key ON fact_sales (date_key);
CREATE INDEX IF NOT EXISTS idx_fact_sales_market_key ON fact_sales (market_key);
CREATE INDEX IF NOT EXISTS idx_fact_sales_product_key ON fact_sales (product_key);

-- Every source row that did not reach fact_sales, with the reason. occurrence separates
-- identical copies of one line.
CREATE TABLE IF NOT EXISTS rejected_rows (
    line_id CHAR(32) NOT NULL,
    occurrence INTEGER NOT NULL,
    reject_reason TEXT NOT NULL,
    source_row INTEGER NOT NULL,
    invoice_no TEXT,
    stock_code TEXT,
    description TEXT,
    quantity INTEGER,
    invoice_ts TIMESTAMP,
    unit_price NUMERIC(12, 4),
    customer_id TEXT,
    country TEXT,
    PRIMARY KEY (line_id, occurrence)
);

CREATE TABLE IF NOT EXISTS etl_run (
    run_id UUID PRIMARY KEY,
    finished_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    manifest JSONB NOT NULL
);

-- One row per warehouse line with the measures kept apart:
-- gross_sales + returns = net_sales for merchandise; other_charges is everything else.
CREATE OR REPLACE VIEW sales_lines AS
SELECT
    f.line_id,
    f.invoice_no,
    f.line_type,
    f.invoice_ts,
    d.full_date,
    m.country,
    f.customer_id,
    p.stock_code,
    p.product_name,
    p.item_type,
    p.category,
    f.quantity,
    f.unit_price,
    CASE WHEN p.item_type = 'product' AND f.line_type = 'sale'
        THEN f.sales_amount ELSE 0 END AS gross_sales,
    CASE WHEN p.item_type = 'product' AND f.line_type = 'cancellation'
        THEN f.sales_amount ELSE 0 END AS returns,
    CASE WHEN p.item_type = 'product' THEN f.sales_amount ELSE 0 END AS net_sales,
    CASE WHEN p.item_type <> 'product' THEN f.sales_amount ELSE 0 END AS other_charges
FROM fact_sales f
JOIN dim_date d USING (date_key)
JOIN dim_market m USING (market_key)
JOIN dim_product p USING (product_key);
