# FreshCart

FreshCart is a static grocery store demo. It stores accounts, products, inventory, delivery slots, and orders in browser localStorage.

## Run locally

Serve this folder with VS Code Live Server, or use the included static file server:

```sh
npm start
```

With `npm start`, open http://127.0.0.1:5050. Use localhost or an HTTPS host so the browser can hash local demo passwords.

To try the admin screens, sign in with `admin@freshcart.local` and `FreshCart123!`.

Data stays in the current browser profile and site origin. Different browsers and ports start with their own demo catalog, and clearing site data resets the store. The old SQLite database remains in `instance/` as a backup, and its records are not imported automatically.

Use dummy account and delivery details. Browser storage and the demo admin role are editable on the device, so this setup is for demos rather than real customer orders. The grocery assistant uses local catalog suggestions when Groq is unavailable.

DummyJSON import requires an internet connection.



1. Startup
[index.html](/Users/tran/ss1/index.html) loads the scripts in order. [config.js](/Users/tran/ss1/js/config.js) creates the shared state object and loads the saved cart. [app.js](/Users/tran/ss1/js/app.js) then calls api('/api/session') and api('/api/products'), puts the results into state, and calls renderRoute().
2. Routing and rendering
renderRoute() reads the URL hash. For example, #/shop calls the product listing renderer, and #/orders loads the current user’s orders before calling the orders renderer. The functions in [pages](/Users/tran/ss1/js/pages) return HTML strings, which app.js inserts into the page.
3. User actions
app.js listens for clicks and form submissions. It uses attributes such as data-action to decide what to do. Adding an item updates the basket through [cart-store.js](/Users/tran/ss1/js/cart-store.js). Submitting checkout goes through [api.js](/Users/tran/ss1/js/api.js).
4. Saving data
Despite the /api/... names, api() is a browser function. For checkout, api('/api/orders', 'POST', data) loads the local store, checks stock and delivery capacity, creates the order, and saves the updated store to localStorage. Then app.js clears the basket and navigates to #/orders.

To trace one feature in the code: start at renderRoute() in app.js, find the page function it calls, then follow that page’s data-action or form ID back to its handler in app.js.
## Groq chat

Set `GROQ_API_KEY` in the private `.env` file and restart `npm start`. Optionally set `GROQ_MODEL` to choose a model. Open the Node server address and click **Ask FreshCart**. The server sends the chat messages and limited catalog details to Groq. Store data remains in browser localStorage.

## Open the website

Open `index.html` for Home. Open the full pages in `pages/`, for example `products.html`, `cart.html`, `checkout.html`, or `orders.html`. These are complete storefront pages, not HTML fragments.

There is no separate template directory or template download step. Page renderers in `js/pages/` contain their own HTML; `js/render.js` inserts escaped values and resolves links. CSS and images remain in `assets/`.

For consistent browser storage and Groq chat, run `npm start` and open http://127.0.0.1:5050. Live Server also serves the shopping demo; Groq chat requires the Node server.
