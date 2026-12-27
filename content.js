(() => {
  'use strict';

  const translatedElements = new WeakSet();
  const queue = [];
  let busy = false;

  // These tokens carry market meaning or point to another destination. Keep them
  // verbatim and visibly mark them in the Russian text.
  const KEEP = /(?:\$[A-Za-z][A-Za-z0-9._-]{0,19}|@[A-Za-z0-9_]{1,30}|https?:\/\/[^\s]+|\b(?:BTC|ETH|SOL|USDC|USDT)\b)/gi;

  function candidateElements(root) {
    const selector = '[data-testid*="tweetText"], [data-testid*="tweet-text"], [class*="tweetText"], [class*="tweet-text"], article p, [role="article"] p';
    const found = [];
    if (root.nodeType === Node.ELEMENT_NODE && root.matches?.(selector)) found.push(root);
    if (root.querySelectorAll) found.push(...root.querySelectorAll(selector));
    return found;
  }

  function sourceText(element) {
    return (element.innerText || element.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function encodeProtectedTerms(text) {
    const terms = [];
    const marked = text.replace(KEEP, value => {
      const key = `ZXQKEEP${terms.length}QXZ`;
      terms.push(value);
      return key;
    });
    return { marked, terms };
  }

  async function translate(text) {
    const { marked, terms } = encodeProtectedTerms(text);
    const url = new URL('https://translate.googleapis.com/translate_a/single');
    url.search = new URLSearchParams({ client: 'gtx', sl: 'auto', tl: 'ru', dt: 't', q: marked });
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Translation request failed (${response.status})`);
    const payload = await response.json();
    let result = (payload[0] || []).map(part => part[0] || '').join('');
    terms.forEach((term, index) => {
      const token = `ZXQKEEP${index}QXZ`;
      result = result.replace(new RegExp(token, 'gi'), `\u0000${index}\u0000`);
    });
    return { result, terms };
  }

  function render(element, result, terms) {
    const fragment = document.createDocumentFragment();
    const parts = result.split(/\u0000(\d+)\u0000/g);
    for (let index = 0; index < parts.length; index++) {
      if (index % 2) {
        const mark = document.createElement('span');
        mark.className = 'j7tr-kept-term';
        mark.textContent = terms[Number(parts[index])] || '';
        fragment.append(mark);
      } else if (parts[index]) {
        fragment.append(document.createTextNode(parts[index]));
      }
    }
    element.replaceChildren(fragment);
    element.dataset.j7trTranslated = 'true';
  }

  async function process(element) {
    const original = sourceText(element);
    if (original.length < 12 || original.length > 5000 || translatedElements.has(element)) return;
    translatedElements.add(element);
    element.dataset.j7trOriginal = original;
    element.classList.add('j7tr-pending');
    try {
      const { result, terms } = await translate(original);
      if (result && element.isConnected) render(element, result, terms);
    } catch (error) {
      console.warn('[J7Tracker RU] Translation failed:', error);
    } finally {
      element.classList.remove('j7tr-pending');
    }
  }

  function scan(root = document) {
    for (const element of candidateElements(root)) {
      if (!translatedElements.has(element)) queue.push(element);
    }
    runQueue();
  }

  async function runQueue() {
    if (busy) return;
    busy = true;
    while (queue.length) await process(queue.shift());
    busy = false;
  }

  scan();
  new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.addedNodes) scan(node);
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
