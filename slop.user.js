// ==UserScript==
// @name         Slop HN
// @namespace    __SLOP_SERVER__
// @version      1.3
// @description  Adds a "slop" button to Hacker News and shows how many readers pressed it.
// @match        https://news.ycombinator.com/*
// @grant        GM_xmlhttpRequest
// @connect      __SLOP_HOST__
// @downloadURL  __SLOP_SERVER__/slop.user.js
// @updateURL    __SLOP_SERVER__/slop.user.js
// ==/UserScript==

(function () {
  'use strict';
  const SERVER = '__SLOP_SERVER__';

  const voted = JSON.parse(localStorage.getItem('slop-voted') || '{}');

  const req = (method, path) => new Promise((resolve, reject) => GM_xmlhttpRequest({
    method, url: SERVER + path, anonymous: true,
    headers: { 'Content-Type': 'application/json' },
    data: method === 'POST' ? '{}' : undefined,
    onload: (r) => { try { resolve({ status: r.status, body: JSON.parse(r.responseText) }); } catch (e) { reject(e); } },
    onerror: reject,
  }));

  // Collect stories on this page.
  const stories = [...document.querySelectorAll('tr.athing')].map((row) => {
    const sub = row.nextElementSibling?.querySelector('td.subtext');
    return { id: row.id, sub, count: document.createElement('span') };
  }).filter((s) => s.sub);
  if (!stories.length) return;

  const showCount = (s, slop) => { s.count.textContent = ` (${slop})`; };

  for (const s of stories) {
    const a = document.createElement('a');
    a.href = '#';
    a.textContent = voted[s.id] ? 'slopped' : 'slop';
    if (voted[s.id]) a.style.fontWeight = 'bold';
    a.addEventListener('click', async (e) => {
      e.preventDefault();
      if (voted[s.id]) return;
      a.textContent = 'slopped'; a.style.fontWeight = 'bold';
      try {
        const r = await req('POST', '/slop/' + s.id);
        if (r.status !== 200) { a.textContent = r.body.error || 'error'; return; }
        showCount(s, r.body.slop);
        voted[s.id] = 1; localStorage.setItem('slop-voted', JSON.stringify(voted));
      } catch { a.textContent = 'error'; }
    });
    const target = s.sub.querySelector('.subline') || s.sub;
    target.append(' | ', a, s.count);
  }

  req('GET', '/scores?ids=' + stories.map((s) => s.id).join(','))
    .then((r) => { for (const s of stories) if (r.body[s.id]) showCount(s, r.body[s.id]); })
    .catch(() => {});
})();
