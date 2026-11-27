// pages/product-detail.js — FreshCart
function productPage(id, source = null, sourceError = '') {
  const p = state.products.find((p) => p.id === id);
  if (!p)
    return renderHTML(`<div class="shell">{{0}}{{1}}<a href="#/shop" class="primary-button">Back to groceries</a></div>`,
      breadcrumb('Product'),
      emptyState(
        'This shelf is empty',
        'This product may have been removed. Browse our other fresh finds.',
        '',
        '',
        'box',
      ),
    );
  const related = state.products
    .filter((r) => r.category === p.category && r.id !== id)
    .slice(0, 5);
  return renderHTML(`<div class="shell">{{0}}<div class="product-detail"><div class="detail-image">{{1}}</div><div class="detail-copy"><a class="eyebrow" href="{{2}}">{{3}}</a><h1>{{4}}</h1><p class="product-unit">{{5}}</p><div class="price-row"><span class="price">{{6}}</span>{{7}}</div><p class="description">{{8}}</p><p class="availability {{9}}">{{10}}</p><div data-add="{{11}}">{{12}}</div><div class="detail-note"><p>{{13}} Free delivery on orders $35+ · $3.99 otherwise</p><p>{{14}} Pay cash on delivery</p><p>{{15}} Choose your preferred delivery window at checkout</p></div></div></div>{{17}}{{16}}</div>`,
    breadcrumb(p.name),
    imageTag(p.image, p.name),
    shopLink(p.category),
    escapeHTML(p.category),
    escapeHTML(p.name),
    escapeHTML(p.unit),
    money(p.price_cents),
    p.old_price_cents > p.price_cents
      ? renderHTML(`<span class="old-price">{{0}}</span>`, money(p.old_price_cents))
      : '',
    escapeHTML(p.description || 'No product description has been supplied.'),
    p.stock ? '' : 'out',
    p.stock ? `${icon('check')}In stock · ${p.stock}available` : 'Currently out of stock',
    p.id,
    addControl(p),
    icon('truck'),
    icon('shield'),
    icon('leaf'),
    related.length
      ? renderHTML(`<section class="section-space"><div class="section-heading"><h2>More in this department</h2></div><div class="product-grid">{{0}}</div></section>`, related.map(card).join(''))
      : '',
    sourceProductPanel(p, source, sourceError),
  );
}

// Đọc theo luồng: ID cửa hàng -> source_id -> fetchProduct -> khung dữ liệu nguồn.
// Không ghi đè giá/stock cửa hàng: admin và đơn hàng demo đang quản lý các giá trị đó.
async function loadProductSource(id) {
  const product = state.products.find((item) => item.id === id);
  const match = /^dummyjson:([1-9]\d{0,7})$/.exec(product?.source_id || '');
  if (!match) return { source: null, error: '' };
  try {
    const source = await fetchProduct(match[1]);
    if (source.source_id !== product.source_id) throw new Error('The source returned a different product.');
    return { source, error: '' };
  } catch {
    return { source: null, error: 'Source information could not be refreshed. Store details above remain available.' };
  }
}

function sourceProductPanel(product, source, error) {
  if (!source && !error) return '';
  if (error) return renderHTML(`<section class="source-product-panel" aria-label="Source information"><p role="status">{{0}}</p><button class="text-button" data-action="refresh">Retry source information</button></section>`, escapeHTML(error));
  const sourceId = source.source_id.split(':')[1];
  return renderHTML(`<section class="source-product-panel"><div><span class="eyebrow">LIVE SOURCE DATA</span><h2>From DummyJSON</h2><p class="muted">Reference data from the public demo API. Store prices and availability above are managed separately.</p></div><div class="source-product-content">{{0}}<div><h3>{{1}}</h3><p>{{2}}</p><p><strong>Source price:</strong> {{3}} · <strong>Source stock:</strong> {{4}}</p><a class="text-button" href="{{5}}" target="_blank" rel="noopener noreferrer">View source JSON ↗</a></div></div></section>`,
    imageTag(source.image, source.name), escapeHTML(source.name), escapeHTML(source.description),
    money(source.price_cents), source.stock, `${GROCERY_API.baseURL}/${sourceId}`);
}
