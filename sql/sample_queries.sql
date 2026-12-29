-- All of these read sales_lines, which keeps gross, returns and other charges apart.

-- Net product sales by month
SELECT date_trunc('month', full_date)::date AS month,
       sum(gross_sales) AS gross, sum(returns) AS returns, sum(net_sales) AS net
FROM sales_lines
GROUP BY 1
ORDER BY 1;

-- Net product sales by category
SELECT category, sum(net_sales) AS net
FROM sales_lines
WHERE item_type = 'product'
GROUP BY 1
ORDER BY 2 DESC;

-- Top products after returns
SELECT stock_code, product_name, sum(quantity) AS units, sum(net_sales) AS net
FROM sales_lines
WHERE item_type = 'product'
GROUP BY 1, 2
ORDER BY 4 DESC
LIMIT 20;

-- Why rows were rejected
SELECT reject_reason, count(*) AS rows, sum(quantity * unit_price) AS value
FROM rejected_rows
GROUP BY 1
ORDER BY 2 DESC;

-- Recent runs
SELECT finished_at, manifest #>> '{load,mode}' AS mode, manifest #>> '{load,inserted}' AS inserted
FROM etl_run
ORDER BY 1 DESC
LIMIT 10;
