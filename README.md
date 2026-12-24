# Raja Bakery – Dempster's order sheet (web version)

A static page that copies the Odoo module `bakery_dempsters_order`: start from the last
order, change only what differs, download the PDF. No server, no login, no prices.

## Put it online with GitHub Pages
1. Create a new repository (a separate one from the Odoo repo is fine, e.g. `raja-orders`).
   Note: a free GitHub Pages site is public, so the page is visible to anyone with the link.
   It holds only product codes and names, never prices, and orders stay in the browser.
2. Upload everything in this folder (`index.html`, `app.js`, `products.js`, `vendor/`, `.nojekyll`).
3. Settings > Pages > Deploy from a branch > `main` / root > Save.
4. Open the link it gives you on the phone and "Add to Home Screen".

## How it works
- **New Order** opens the next pick-up day (Mon/Tue/Thu/Fri). "Today" is always Toronto's date,
  so it is right even when opened in India.
- All 17 usual items are listed with last order's quantities filled in. Changed quantities are
  bold; 0 means crossed out and is not printed. **Add other items** adds anything else (70 products).
- **Download PDF** makes the sheet in the same layout as the Odoo report. The order itself is
  saved inside the PDF (invisible), so saved PDFs are a backup.
- Orders are stored in the browser on that device. **Import** rebuilds the list from PDFs made by
  this page, or from the "Download backup file".

## Later: moving to Odoo
Every PDF carries `RAJAORDER1:` + base64 JSON in its Keywords field:
`{"v":1,"d":"YYYY-MM-DD","l":[[itemCode, qty, previousQty, sequence], ...],"n":"note"}`.
An import wizard in `bakery_dempsters_order` can read that and create the orders, matching
products by `dempsters_item_code`.

## Updating products
`products.js` is generated from `odoo/addons/bakery_dempsters_order/data/products.xml`.
