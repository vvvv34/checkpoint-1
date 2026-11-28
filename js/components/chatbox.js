function recommendGroceries(message, products) {
  const text = message.toLowerCase();
  const budgetMatch =
    text.match(
      /(?:under|below|budget(?:\s+of)?|less than|up to|max)\s*\$?\s*(\d+(?:\.\d{1,2})?)/,
    ) || text.match(/\$(\d+(?:\.\d{1,2})?)/);
  const budget = budgetMatch ? Math.round(Number(budgetMatch[1]) * 100) : Infinity;
  const themes = [
    [/breakfast|morning/, /oat|egg|milk|bread|banana|yogurt|coffee|juice|honey/],
    [/snack/, /fruit|apple|banana|berry|berries|almond|nut|snack/],
    [/salad/, /lettuce|tomato|cucumber|carrot|pepper|avocado|onion/],
    [/dinner|lunch|meal/, /rice|chicken|fish|salmon|beef|potato|broccoli|vegetable|oil/],
    [/fruit/, /fruit|apple|banana|berry|berries|kiwi|lemon|mulberry/],
    [/vegetable|veggies/, /vegetable|broccoli|lettuce|tomato|carrot|pepper|cucumber|onion|potato/],
    [/drink|beverage/, /drink|juice|water|coffee|milk/],
  ];
  if (/allerg|gluten|diabet|vegan|vegetarian|dairy.free|nut.free/.test(text))
    return {
      text: 'I can help you find products, but I cannot verify dietary or allergy suitability from this catalog. Please check the ingredient labels. Try a product name or meal idea, such as “salad under $10”.',
      products: [],
    };
  const theme = themes.find(([pattern]) => pattern.test(text));
  const words = text
    .replace(/[^a-z ]/g, ' ')
    .split(/\s+/)
    .filter(
      (word) =>
        word.length > 2 &&
        ![
          'recommend',
          'recommendations',
          'suggest',
          'something',
          'some',
          'please',
          'want',
          'need',
          'under',
          'below',
          'budget',
          'with',
          'for',
          'the',
          'and',
          'can',
          'you',
          'give',
          'show',
          'groceries',
          'cheap',
          'cheapest',
          'affordable',
          'things',
          'buy',
          'less',
          'than',
          'dollars',
        ].includes(word),
    );
  let candidates = products
    .filter((p) => p.stock > 0)
    .map((p) => {
      const name = (p.name + ' ' + p.category).toLowerCase();
      const score = theme
        ? theme[1].test(name)
          ? 10
          : 0
        : words.reduce((sum, word) => sum + (name.includes(word) ? 1 : 0), 0);
      return {
        product: p,
        score,
      };
    });
  if (theme || words.length) candidates = candidates.filter((item) => item.score > 0);
  candidates.sort((a, b) => b.score - a.score || a.product.price_cents - b.product.price_cents);
  let remaining = budget;
  const picks = [];
  for (const { product } of candidates)
    if (picks.length < 3 && product.price_cents <= remaining) {
      picks.push(product);
      remaining -= product.price_cents;
    }
  if (!products.length)
    return {
      text: 'The catalog is not ready yet. Please try again once the store has loaded its groceries.',
      products: [],
    };
  if (!picks.length)
    return {
      text:
        'I couldn’t find in-stock matches' +
        (budgetMatch ? ' within that budget' : '') +
        '. Try another product, “breakfast”, “salad”, or a larger budget.',
      products: [],
    };
  const total = picks.reduce((sum, p) => sum + p.price_cents, 0);
  return {
    text: `Here are ${picks.length} in-stock picks${theme ? ' for ' + theme[0].source.split('|')[0] : ''}. One of each totals ${money(total)}${budgetMatch ? ' within your ' + money(budget) + ' budget' : ''}, before delivery.`,
    products: picks,
  };
}
(() => {
    const launcher = $('#chat-launcher');
    const panel = $('#grocery-chat');
    const input = $('#chat-input');
    const log = $('#chat-messages');
    const form = $('#chat-form');
    const isGitHubPages = location.hostname.endsWith('.github.io');
    const turns = [];
    const turnSlots = $$('[data-chat-turn]', log);
    function showTurns() {
      fillSlots(turnSlots, turns, (slot, turn) => {
        setText(slot, '[data-chat-question]', turn.question);
        setText(slot, '[data-chat-reply]', turn.reply?.text || 'Checking the catalog…');
        const link = $('[data-chat-server]', slot);
        link.hidden = !turn.serverLink;
        if (turn.serverLink) link.href = turn.serverLink;
        fillSlots($$('.chat-pick', slot), turn.reply?.products || [], (card, product) => {
          const current = state.products.find((item) => item.id === product.id) || product;
          fillImage($('img', card), current);
          setText(card, '[data-chat-product]', current.name).href = pageHref('/product/' + current.id);
          setText(card, '[data-chat-price]', `${money(current.price_cents)} · ${current.unit}`);
          fillAddControl($('[data-add]', card), current);
        });
      });
      log.scrollTop = log.scrollHeight;
    }
    function close() {
      panel.hidden = true;
      launcher.setAttribute('aria-expanded', 'false');
      launcher.focus();
    }
    launcher.addEventListener('click', () => {
      if (!panel.hidden) {
        close();
        return;
      }
      panel.hidden = false;
      launcher.setAttribute('aria-expanded', 'true');
      input.focus();
    });
    panel.querySelector('#chat-close').addEventListener('click', close);
    panel.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        close();
      }
    });
    let lastTopic = '';
    let busy = false;
    const history = [];
    async function send(message) {
      if (busy) return;
      const text = message.trim();
      if (!text) return;
      const turn = { question: text };
      turns.push(turn);
      if (turns.length > turnSlots.length) turns.shift();
      showTurns();
      const onlyBudget = /^(?:under|below|budget|less than|up to|max|\$)/i.test(text);
      const query = onlyBudget && lastTopic ? lastTopic + ' ' + text : text;
      if (!onlyBudget)
        lastTopic = text.replace(
          /(?:under|below|budget|less than|up to|max)\s*\$?\s*\d+(?:\.\d+)?/gi,
          '',
        );
      busy = true;
      const submit = $('button[type="submit"]', form);
      const suggestions = $$('[data-chat-prompt]', panel);
      submit.disabled = true;
      form.setAttribute('aria-busy', 'true');
      suggestions.forEach((button) => { button.disabled = true; });
      input.value = '';
      let reply;
      let needsChatServer = false;
      try {
        if (isGitHubPages) {
          reply = recommendGroceries(query, state.products);
          reply.text = 'Catalog suggestions. ' + reply.text;
        } else {
          reply = await api('/api/chat', 'POST', {
            message: text,
            history: history.slice(-8),
          });
        }
      } catch (error) {
        needsChatServer = error.code === 'CHAT_SERVER_REQUIRED';
        reply = recommendGroceries(query, state.products);
        reply.text =
          (error.message || 'AI chat is unavailable.') +
          ' Using catalog suggestions for now. ' +
          reply.text;
      } finally {
        busy = false;
        submit.disabled = false;
        form.removeAttribute('aria-busy');
        suggestions.forEach((button) => { button.disabled = false; });
      }
      history.push(
        { role: 'user', content: text },
        { role: 'assistant', content: reply.text.slice(0, 1500) },
      );
      if (history.length > 8) history.splice(0, history.length - 8);
      turn.reply = reply;
      if (needsChatServer && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname) && location.port !== '5050')
        turn.serverLink = 'http://127.0.0.1:5050' + location.pathname + location.search + location.hash;
      showTurns();
      if (!panel.hidden && panel.contains(document.activeElement)) input.focus();
    }
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      send(input.value);
    });
    panel.addEventListener('click', (event) => {
      const prompt = event.target.closest('[data-chat-prompt]');
      if (prompt) send(prompt.dataset.chatPrompt);
      if (event.target.closest('[data-chat-product]')) close();
    });
})();
