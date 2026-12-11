# FreshCart

This file covers setup, the request flow, and project files that are documented outside their source.

FreshCart is a static grocery store demo. The grocery catalog comes directly from DummyJSON. Browser storage holds demo accounts, baskets, saved items, delivery slot settings, and orders.

## Run locally

Serve this folder with VS Code Live Server, or use the included static file server:

```sh
npm start
```

With `npm start`, open http://127.0.0.1:5050. Use localhost or an HTTPS host so the browser can hash local demo passwords.

To try the admin screens, sign in with `admin@freshcart.local` and `FreshCart123!`.

Data stays in the current browser profile and site origin. Different browsers and ports have separate baskets and demo orders. Clearing site data resets that browser’s demo activity.

Use dummy account and delivery details. Browser storage and the demo admin role are editable on the device, so this setup is for demos rather than real customer orders. When Groq is unavailable, the grocery assistant suggests products from the loaded DummyJSON catalog.

The grocery catalog requires an internet connection. If DummyJSON is unavailable, the storefront shows an error with a retry button. The admin catalog is read-only.



1. Startup
[index.html](./index.html) loads the scripts in order. [config.js](./js/config.js) creates the shared state object and loads the saved cart. [app.js](./js/app.js) then loads the browser session and fetches DummyJSON groceries through api('/api/products') before calling renderRoute().
2. Routing and rendering
renderRoute() reads the URL hash. For example, #/shop calls the product listing renderer, and #/orders loads the current user’s orders before calling the orders renderer. The functions in [pages](./js/pages) return HTML strings, which app.js inserts into the page.
3. User actions
app.js listens for clicks and form submissions. It uses attributes such as data-action to decide what to do. Adding an item updates the basket through [cart-store.js](./js/cart-store.js). The checkout form calls `submitCheckout()` in [checkout.js](./js/pages/checkout.js), which sends the basket and delivery details to [api.js](./js/api.js).
4. Saving data
Despite the /api/... names, api() is a browser function. For checkout, api('/api/orders', 'POST', data) checks current DummyJSON prices and stock, checks delivery capacity, and saves the demo order to localStorage. DummyJSON stock stays controlled by the API. Then app.js clears the basket and navigates to #/orders.

To trace one feature in the code: start at renderRoute() in app.js, find the page function it calls, then follow that page’s data-action or form ID back to its handler in app.js.
## Groq chat

Set `GROQ_API_KEY` in the private `.env` file and restart `npm start`. Optionally set `GROQ_MODEL` to choose a model. Open the Node server address and click **Ask FreshCart**. The server sends the chat messages and limited catalog details to Groq. Store data remains in browser localStorage.

## Open the website

Open `index.html` for Home. Open the full pages in `pages/`, for example `products.html`, `cart.html`, `checkout.html`, or `orders.html`. These are complete storefront pages, not HTML fragments.

There is no separate template directory or template download step. Page renderers in `js/pages/` contain their own HTML; `js/render.js` inserts escaped values and resolves links. CSS and images remain in `assets/`.

For consistent browser storage and Groq chat, run `npm start` and open http://127.0.0.1:5050. Live Server also serves the shopping demo; Groq chat requires the Node server.

## Configuration and bundled dependencies

| File | Purpose |
| --- | --- |
| [package.json](./package.json) | Defines the npm package and its Node.js requirement. `type` enables ES modules on the server. `scripts.start` starts the server and `scripts.dev` restarts it when files change. |
| [.vscode/settings.json](./.vscode/settings.json) | Records the VS Code Python extension’s project, environment manager, and package manager preferences. FreshCart itself runs on Node.js. |
| [assets/css/bootstrap.min.css](./assets/css/bootstrap.min.css) | Bundled Bootstrap CSS. The license header identifies the upstream version. FreshCart-specific rules load after it. |
| [js/chart.umd.js](./js/chart.umd.js) | Bundled Chart.js. Its browser build exposes `Chart`, which the admin dashboard uses to draw recent order totals. |
