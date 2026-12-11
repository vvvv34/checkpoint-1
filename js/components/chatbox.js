// Runs the grocery chat panel and suggests live catalog items when the chat server is unavailable.
function recommendGroceries(message, products) {
  const text = message.toLowerCase();
  // Read a shopper’s budget in dollars and convert it to cents for comparison.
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
  // Choose a short list from the scored results without spending more than the budget.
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
    const launcher = document.createElement('button');
    launcher.className = 'chat-launcher';
    launcher.type = 'button';
    launcher.id = 'chat-launcher';
    launcher.setAttribute('aria-expanded', 'false');
    launcher.setAttribute('aria-controls', 'grocery-chat');
    launcher.innerHTML = renderHTML(`<span aria-hidden="true">✦</span> Ask FreshCart`);
    const panel = document.createElement('section');
    panel.id = 'grocery-chat';
    panel.className = 'grocery-chat';
    panel.hidden = true;
    panel.setAttribute('aria-labelledby', 'chat-heading');
    panel.innerHTML = renderHTML(`<header class="chat-header"><div><span class="chat-avatar" aria-hidden="true">✦</span><div><h2 id="chat-heading">Grocery assistant</h2><p>Product suggestions from the current catalog</p></div></div><button type="button" id="chat-close" aria-label="Close grocery chat">{{0}}</button></header><div class="chat-messages" id="chat-messages" role="log" aria-live="polite" aria-relevant="additions"><div class="chat-message helper">Hi! What are you shopping for? Tell me a meal idea, a product, or your budget.</div></div><div class="chat-suggestions"><button type="button" data-chat-prompt="Breakfast under $10">Breakfast under $10</button><button type="button" data-chat-prompt="Salad ideas">Salad ideas</button><button type="button" data-chat-prompt="Recommend cheap snacks">Budget snacks</button></div><form id="chat-form"><label class="sr-only" for="chat-input">Ask for grocery recommendations</label><input id="chat-input" placeholder="Try “snacks under $8”…" autocomplete="off" maxlength="300" required><button type="submit" aria-label="Send message">{{1}}</button></form><p class="chat-footnote">Messages may be sent to Groq · Prices exclude delivery</p>`, icon('x'), icon('arrow-right'));
    document.body.append(launcher, panel);
    const input = panel.querySelector('#chat-input'),
      log = panel.querySelector('#chat-messages');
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
    // Track a pending message so the form cannot send two requests at once.
    async function send(message) {
      if (busy) return;
      const text = message.trim();
      if (!text) return;
      const user = document.createElement('div');
      user.className = 'chat-message shopper';
      user.textContent = text;
      log.append(user);
      const onlyBudget = /^(?:under|below|budget|less than|up to|max|\$)/i.test(text);
      const query = onlyBudget && lastTopic ? lastTopic + ' ' + text : text;
      if (!onlyBudget)
        lastTopic = text.replace(
          /(?:under|below|budget|less than|up to|max)\s*\$?\s*\d+(?:\.\d+)?/gi,
          '',
        );
      busy = true;
      const submit = panel.querySelector('#chat-form button');
      submit.disabled = true;
      panel.querySelector('#chat-form').setAttribute('aria-busy', 'true');
      panel.querySelectorAll('[data-chat-prompt]').forEach((button) => (button.disabled = true));
      const pending = document.createElement('div');
      pending.className = 'chat-message helper';
      pending.textContent = 'Checking the catalog…';
      log.append(pending);
      input.value = '';
      log.scrollTop = log.scrollHeight;
      let reply;
      let needsChatServer = false;
      try {
        const result = await api('/api/chat', 'POST', {
          message: text,
          history: history.slice(-8),
        });
        reply = {
          text: result.text,
          products: result.products,
        };
      } catch (error) {
        needsChatServer = error.code === 'CHAT_SERVER_REQUIRED';
        // Use the same in-memory grocery catalog for suggestions if the chat request fails.
        reply = recommendGroceries(query, state.products);
        reply.text =
          (error.message || 'AI chat is unavailable.') +
          ' Using catalog suggestions for now. ' +
          reply.text;
      } finally {
        pending.remove();
        busy = false;
        submit.disabled = false;
        panel.querySelector('#chat-form').removeAttribute('aria-busy');
        panel.querySelectorAll('[data-chat-prompt]').forEach((button) => (button.disabled = false));
      }
      history.push(
        { role: 'user', content: text },
        { role: 'assistant', content: reply.text.slice(0, 1500) },
      );
      if (history.length > 8) history.splice(0, history.length - 8);
      const answer = document.createElement('div');
      answer.className = 'chat-message helper';
      const copy = document.createElement('p');
      copy.textContent = reply.text;
      answer.append(copy);
      if (
        needsChatServer &&
        ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname) &&
        location.port !== '5050'
      ) {
        const link = document.createElement('a');
        link.href = 'http://127.0.0.1:5050' + location.pathname + location.search + location.hash;
        link.textContent = 'Open FreshCart with Groq chat';
        answer.append(link);
      }
      if (reply.products.length) {
        const list = document.createElement('div');
        list.className = 'chat-picks';
        list.innerHTML = reply.products
          .map((p) =>
            renderHTML(`<article class="chat-pick">{{0}}<div><a href="#/product/{{1}}" data-chat-product>{{2}}</a><small>{{3}} · {{4}}</small><div data-add="{{5}}">{{6}}</div></div></article>`,
              imageTag(p.image, p.name),
              p.id,
              escapeHTML(p.name),
              money(p.price_cents),
              escapeHTML(p.unit),
              p.id,
              addControl(p),
            ),
          )
          .join('');
        answer.append(list);
      }
      log.append(answer);
      while (log.children.length > 21) log.firstElementChild.remove();
      log.scrollTop = log.scrollHeight;
      if (!panel.hidden && panel.contains(document.activeElement)) input.focus();
    }
    panel.querySelector('#chat-form').addEventListener('submit', (event) => {
      event.preventDefault();
      send(input.value);
    });
    panel.addEventListener('click', (event) => {
      const prompt = event.target.closest('[data-chat-prompt]');
      if (prompt) send(prompt.dataset.chatPrompt);
      if (event.target.closest('[data-chat-product]')) close();
    });
})();
