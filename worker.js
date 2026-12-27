import script from './slop.user.js';
import { mirror } from './mirror.js';

// An IPv4 address, or the /64 of an IPv6 address (usually one connection).
function network(ip) {
  if (!ip.includes(':')) return ip;
  const [head, tail] = new URL(`http://[${ip}]`).hostname.slice(1, -1).split('::');
  const a = head ? head.split(':') : [], b = tail ? tail.split(':') : [];
  return [...a, ...Array(8 - a.length - b.length).fill('0'), ...b].slice(0, 4).join(':');
}

async function hash(text, secret) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(text))).toHex();
}

// Returns { [id]: count, mods: [ids flagged by a mod] }.
async function scores(db, ids) {
  const { results } = await db.prepare(
    `SELECT item_id, COUNT(*) AS n, MAX(voter IN (SELECT voter FROM mods)) AS modded FROM votes WHERE item_id IN (${ids.map(() => '?')}) GROUP BY item_id`,
  ).bind(...ids).all();
  const out = Object.fromEntries(results.map((r) => [r.item_id, r.n]));
  out.mods = results.filter((r) => r.modded).map((r) => r.item_id);
  return out;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);

    if (req.method === 'GET' && url.pathname === '/') {
      const html = await mirror(parseInt(url.searchParams.get('p'), 10), (ids) => scores(env.DB, ids));
      return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }

    if (req.method === 'GET' && url.pathname === '/slop.user.js') {
      const body = script.replaceAll('__SLOP_SERVER__', url.origin).replaceAll('__SLOP_HOST__', url.hostname);
      return new Response(body, { headers: { 'Content-Type': 'text/javascript; charset=utf-8' } });
    }

    if (req.method === 'GET' && url.pathname === '/scores') {
      const ids = (url.searchParams.get('ids') || '').split(',').filter((s) => /^\d{1,12}$/.test(s)).slice(0, 100).map(Number);
      return Response.json(ids.length ? await scores(env.DB, ids) : { mods: [] });
    }

    const id = Number(url.pathname.match(/^\/slop\/(\d{1,12})$/)?.[1]);
    if (req.method === 'POST' && id) {
      // Requiring JSON stops other sites from submitting votes with a plain form.
      if (!req.headers.get('Content-Type')?.startsWith('application/json')) {
        return Response.json({ error: 'expected application/json' }, { status: 415 });
      }
      if (!env.IP_KEY) throw new Error('IP_KEY secret is not set');
      const voter = await hash(network(req.headers.get('CF-Connecting-IP')), env.IP_KEY);
      const { success } = await env.LIMITER.limit({ key: voter });
      if (!success) return Response.json({ error: 'slow down' }, { status: 429 });
      await env.DB.prepare('INSERT OR IGNORE INTO votes (item_id, voter) VALUES (?, ?)').bind(id, voter).run();
      const s = await scores(env.DB, [id]);
      return Response.json({ slop: s[id], mod: s.mods.includes(id) });
    }

    return Response.json({ error: 'not found' }, { status: 404 });
  },
};
