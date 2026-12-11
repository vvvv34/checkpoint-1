// Fills page templates and converts route references into links to the corresponding HTML pages.
function renderHTML(markup, ...values) {
  // Callers escape untrusted values before inserting them into the markup.
  if (values.length > 0) {
    markup = markup.replace(/\{\{(\d+)\}\}/g, (_, index) => values[index]);
  }

  return markup.replace(/(\bhref=["'])(#\/[^"']*)/g, (_, prefix, route) => prefix + pageHref(route));
}
