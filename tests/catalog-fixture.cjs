const groceries = [
  [16, 'Apple', 1.99, 4, 'fruits'],
  [17, 'Beef Steak', 12.99, 10, 'meat'],
  [18, 'Cat Food', 8.99, 46, 'pet supplies'],
  [21, 'Cucumber', 1.49, 8, 'vegetables'],
  [23, 'Eggs', 2.99, 0, 'dairy'],
  [36, 'Protein Powder', 10, 80, 'health supplements', 20],
].map(([id, title, price, stock, tag, discountPercentage = 0]) => ({
  id, title, category: 'groceries', price, stock, tags: [tag], discountPercentage,
  images: [`https://cdn.dummyjson.com/product-images/groceries/${title.toLowerCase().replaceAll(' ', '-')}/1.webp`],
}));

const catalogURL = 'https://dummyjson.com/products/category/groceries?limit=0';
function catalogFetch(url, options) {
  if (url === catalogURL) return Promise.resolve(Response.json({ products: groceries }));
  const detail = /^https:\/\/dummyjson\.com\/products\/(\d+)$/.exec(url);
  if (detail) {
    const product = groceries.find((item) => item.id === Number(detail[1]));
    return Promise.resolve(product ? Response.json(product) : new Response(null, { status: 404 }));
  }
  return fetch(url, options);
}

module.exports = { groceries, catalogURL, catalogFetch };
