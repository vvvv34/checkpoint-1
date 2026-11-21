// Insert escaped page data into the HTML defined alongside each page function.
function renderHTML(markup, ...values) {
  return markup
    .replace(/\{\{(\d+)\}\}/g, (_, index) => `${values[index]}`)
    .replace(/(\bhref=["'])(#\/[^"']*)/g, (_, prefix, route) => prefix + pageHref(route));
}
