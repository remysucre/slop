const HN = 'https://hacker-news.firebaseio.com/v0';
const PER_PAGE = 30, PAGES = 3, CACHE_MS = 30_000;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const getJSON = async (path) => {
  const r = await fetch(`${HN}/${path}.json`, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`HN API ${path}: ${r.status}`);
  return r.json();
};

function ago(time) {
  const mins = Math.max(1, Math.floor((Date.now() / 1000 - time) / 60));
  const [n, unit] = mins < 60 ? [mins, 'minute'] : mins < 1440 ? [Math.floor(mins / 60), 'hour'] : [Math.floor(mins / 1440), 'day'];
  return `${n} ${unit}${n === 1 ? '' : 's'} ago`;
}

function row(it, rank, slop, mod) {
  const comments = `https://news.ycombinator.com/item?id=${it.id}`;
  const link = /^https?:\/\//.test(it.url) ? it.url : comments;
  const site = link === comments ? '' : ` <small>(${esc(new URL(link).hostname.replace(/^www\./, ''))})</small>`;
  const info = it.type === 'job' ? ago(it.time)
    : `${it.score} point${it.score === 1 ? '' : 's'} by ${esc(it.by)} ${ago(it.time)} | <a href="${comments}">${it.descendants ? `${it.descendants} comment${it.descendants === 1 ? '' : 's'}` : 'discuss'}</a>`;
  return `<li value="${rank}"><a class="title" href="${esc(link)}">${esc(it.title)}</a>${site}
<div>${info} | <a href="#" class="slop${mod ? ' mod' : ''}" data-id="${it.id}" data-n="${slop}">slop${slop ? ` (${slop})` : ''}</a></div></li>`;
}

const page = (rows, p) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sloppy News</title>
<style>
  body { max-width: 1100px; margin: 8px auto; background: #f6f6ef; color: #828282; font: 10pt Verdana, Geneva, sans-serif; }
  header { background: #ff6600; color: #000; padding: 5px 8px; }
  a { color: inherit; text-decoration: none; }
  a:hover { text-decoration: underline; }
  ol { margin: 8px 0; padding: 0 8px 0 40px; }
  li { margin-bottom: 8px; }
  li div, small { font-size: 8pt; }
  li div { margin-top: 2px; }
  .title { color: #000; }
  .title:visited { color: #828282; }
  .slop { padding: 4px 2px; }
  .done { font-weight: bold; }
  .mod { color: #d00000; }
  .more { margin-left: 40px; color: #000; }
  footer { border-top: 2px solid #ff6600; margin-top: 16px; padding: 10px; text-align: center; font-size: 8pt; }
  footer a { text-decoration: underline; }
  @media (max-width: 750px) { body { margin: 0; } }
</style></head><body>
<header><a href="/"><b>Sloppy News</b></a> &nbsp;hacker news with the missing slop button</header>
<ol>
${rows}
</ol>
${p < PAGES ? `<a class="more" href="/?p=${p + 1}">More</a>` : ''}
<footer>Unofficial mirror of <a href="https://news.ycombinator.com">Hacker News</a> ·
<a href="/slop.user.js">userscript</a> to get the button on HN itself</footer>
<script>
// Story id -> count when you voted, so your vote shows even if this page was cached before it.
const voted = JSON.parse(localStorage.getItem('slop-voted') || '{}');
const show = (a) => { a.textContent = 'slopped (' + Math.max(a.dataset.n, voted[a.dataset.id]) + ')'; a.classList.add('done'); };
for (const a of document.querySelectorAll('.slop')) {
  if (voted[a.dataset.id]) show(a);
  a.addEventListener('click', async (e) => {
    e.preventDefault();
    if (voted[a.dataset.id]) return;
    a.textContent = 'slopped';
    try {
      const r = await fetch('/slop/' + a.dataset.id, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const j = await r.json();
      if (!r.ok) { a.textContent = j.error; return; }
      voted[a.dataset.id] = j.slop;
      if (j.mod) a.classList.add('mod');
      show(a);
      localStorage.setItem('slop-voted', JSON.stringify(voted));
    } catch { a.textContent = 'error'; }
  });
}
</script>
</body></html>`;

const cache = new Map(); // page number -> { at, html }

export async function mirror(p, getScores) {
  p = Math.min(PAGES, Math.max(1, p || 1));
  const hit = cache.get(p);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.html;
  try {
    const start = (p - 1) * PER_PAGE;
    const ids = (await getJSON('topstories')).slice(start, start + PER_PAGE);
    const [slop, ...items] = await Promise.all([getScores(ids), ...ids.map((id) => getJSON(`item/${id}`).catch(() => null))]);
    if (!items.some(Boolean)) throw new Error('HN API returned no stories');
    const rows = items.map((it, i) => it && !it.dead && !it.deleted ? row(it, start + i + 1, slop[it.id] || 0, slop.mods.includes(it.id)) : '').join('\n');
    const html = page(rows, p);
    cache.set(p, { at: Date.now(), html });
    return html;
  } catch (e) {
    if (!hit) throw e;
    console.error('Refresh failed, serving the old page:', e);
    return hit.html;
  }
}
