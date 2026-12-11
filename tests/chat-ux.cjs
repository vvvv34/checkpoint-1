// Checks keyboard, focus, and pending-message behavior for the grocery chat panel.
/* Isolated DOM checks: no real AI requests, credentials, or database writes. */
const fs = require('node:fs');
const vm = require('node:vm');
const { fetchGroceries } = require('./storefront-fixture.cjs');
const assert = require('node:assert/strict');
const { JSDOM } = require(process.env.FRESHCART_JSDOM_PATH || 'jsdom');
const html = fs.readFileSync('index.html', 'utf8');
const dom = new JSDOM(html.replace(/<script[^>]*src="[^"]+"[^>]*><\/script>/g, ''), {
  url: 'http://127.0.0.1:5051',
  runScripts: 'outside-only',
  pretendToBeVisual: true,
});
const w = dom.window;
w.scrollTo = () => {};
w.HTMLElement.prototype.scrollIntoView = () => {};
w.fetch = fetchGroceries;
let resolveReply;
const scripts = [...html.matchAll(/<script defer src="(\.\/js\/[^"]+)"/g)]
  .map((match) => match[1])
  .filter((path) => !path.endsWith('chart.umd.js'));
for (const path of scripts) vm.runInContext(fs.readFileSync(path, 'utf8'), dom.getInternalVMContext(), { filename: path });
// Use a controllable reply so the test can close the panel while a request is pending.
const localApi = w.api;
w.api = (path, ...args) =>
  path === '/api/chat'
    ? new Promise((resolve) => {
        resolveReply = () => resolve({ text: 'Try the apples.', products: [] });
      })
    : localApi(path, ...args);
const $ = (selector) => w.document.querySelector(selector);
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
(async () => {
  await tick();
  $('#chat-launcher').click();
  assert.equal(w.document.activeElement.id, 'chat-input');
  $('#chat-input').value = 'Breakfast';
  $('#chat-form').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  assert.equal($('#chat-form').getAttribute('aria-busy'), 'true');
  assert.equal($('[data-chat-prompt]').disabled, true);
  $('#chat-input').value = 'My next question';
  $('#chat-close').click();
  assert.equal(w.document.activeElement.id, 'chat-launcher');
  // Complete the reply and check that it preserves the typed draft and existing focus.
  resolveReply();
  await tick();
  await tick();
  assert.equal($('#grocery-chat').hidden, true);
  assert.equal(
    w.document.activeElement.id,
    'chat-launcher',
    'Background replies must not steal focus',
  );
  assert.equal($('#chat-input').value, 'My next question', 'Replies must not erase a draft');
  assert.equal($('#chat-form').hasAttribute('aria-busy'), false);
  assert.equal($('[data-chat-prompt]').disabled, false);
  assert.match($('#chat-messages').textContent, /Try the apples/);
  $('#chat-launcher').click();
  $('#chat-input').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal($('#grocery-chat').hidden, true);
  assert.equal(w.document.activeElement.id, 'chat-launcher');
  console.log(
    'PASS: chat open/close, Escape, pending state, disabled suggestions, reply focus, draft preservation',
  );
  w.close();
})().catch((error) => {
  console.error(error);
  w.close();
  process.exitCode = 1;
});
