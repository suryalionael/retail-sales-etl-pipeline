# Power BI

This is optional. The web dashboard does not need it, and no `.pbix` file is included.

1. Load the warehouse with `make db` and `make etl`.
2. In Power BI Desktop, connect to PostgreSQL at `localhost:5432`, database `retail_warehouse`.
3. Import the view `sales_lines`. For a star model, import `fact_sales`, `dim_date`, `dim_market`
   and `dim_product` instead.

In the view, use `net_sales` for product sales after returns. `fact_sales` also holds postage and
fees, so filter `dim_product.item_type` to `product` if you use it directly.

December 2011 stops on the 9th, so do not read it as a drop.
