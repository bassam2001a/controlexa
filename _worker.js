// Controlexa site worker: small API + media store on Cloudflare KV.
const enc = new TextEncoder();
const COOKIE = 'cx_session';
const MAX_IMG = 6 * 1024 * 1024;

const json = (obj, status = 200, extra = {}) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra },
  });

const b64url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s) => {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
};
const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
const unhex = (s) => Uint8Array.from(s.match(/.{2}/g).map((h) => parseInt(h, 16)));

async function pbkdf2(password, saltHex) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: unhex(saltHex), iterations: 100000, hash: 'SHA-256' },
    key,
    256
  );
  return hex(bits);
}

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

async function secretOf(env) {
  let s = await env.CX.get('secret');
  if (!s) {
    s = hex(crypto.getRandomValues(new Uint8Array(32)));
    await env.CX.put('secret', s);
  }
  return s;
}

async function makeSession(env, email) {
  const payload = b64url(enc.encode(JSON.stringify({ email, exp: Date.now() + 7 * 864e5 })));
  const sig = b64url(await hmac(await secretOf(env), payload));
  return payload + '.' + sig;
}

function readCookie(request, name) {
  const raw = request.headers.get('cookie') || '';
  const m = raw.match(new RegExp('(?:^|; )' + name + '=([^;]+)'));
  return m ? m[1] : null;
}

async function authed(request, env) {
  const c = readCookie(request, COOKIE);
  if (!c || c.indexOf('.') < 0) return null;
  const [payload, sig] = c.split('.');
  const expect = b64url(await hmac(await secretOf(env), payload));
  if (sig !== expect) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(unb64url(payload)));
    if (!data.exp || data.exp < Date.now()) return null;
    return data;
  } catch (e) {
    return null;
  }
}

const sessionCookie = (value, maxAge) =>
  `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;

const clean = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const strList = (v, fields, limit) =>
  Array.isArray(v)
    ? v.slice(0, limit).map((o) => {
        const out = {};
        for (const [k, n] of Object.entries(fields)) out[k] = clean(o && o[k], n);
        return out;
      })
    : [];

const clampStars = (v) => {
  const n = parseInt(v, 10);
  return !n || n < 1 ? 5 : n > 5 ? 5 : n;
};

function sanitize(body) {
  return {
    phones: strList(body.phones, { label: 60, value: 40 }, 8).filter((p) => p.value),
    links: strList(body.links, { label: 60, url: 400 }, 20).filter((l) => /^https?:\/\//.test(l.url)),
    works: strList(body.works, { id: 60, title: 120, desc: 600, img: 300, date: 40 }, 60).filter((w) => w.img || w.title),
    reviews: Array.isArray(body.reviews)
      ? body.reviews
          .slice(0, 24)
          .map((r) => ({
            id: clean(r && r.id, 60) || 'r_' + Math.random().toString(36).slice(2, 10),
            name: clean(r && r.name, 80),
            role: clean(r && r.role, 80),
            text: clean(r && r.text, 600),
            stars: clampStars(r && r.stars),
          }))
          .filter((r) => r.name && r.text)
      : [],
    updated: new Date().toISOString(),
  };
}

async function handleApi(request, env, url) {
  const path = url.pathname;
  const method = request.method;

  if (path === '/api/data' && method === 'GET') {
    const d = (await env.CX.get('data', 'json')) || { phones: [], links: [], works: [], reviews: [] };
    return json({
      phones: d.phones || [],
      links: d.links || [],
      works: d.works || [],
      reviews: d.reviews || [],
    });
  }

  if (path === '/api/session' && method === 'GET') {
    const auth = await env.CX.get('auth', 'json');
    const me = await authed(request, env);
    return json({ setup: !auth, authed: !!me, email: me ? me.email : auth ? auth.email : '' });
  }

  if (path === '/api/setup' && method === 'POST') {
    const existing = await env.CX.get('auth');
    if (existing) return json({ error: 'already_setup' }, 409);
    const b = await request.json().catch(() => ({}));
    const email = clean(b.email, 120).trim().toLowerCase();
    const password = typeof b.password === 'string' ? b.password : '';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'bad_email' }, 400);
    if (password.length < 6) return json({ error: 'short_password' }, 400);
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    const hash = await pbkdf2(password, salt);
    await env.CX.put('auth', JSON.stringify({ email, salt, hash }));
    return json({ ok: true }, 200, { 'set-cookie': sessionCookie(await makeSession(env, email), 604800) });
  }

  if (path === '/api/login' && method === 'POST') {
    const ip = request.headers.get('cf-connecting-ip') || 'x';
    const fails = parseInt((await env.CX.get('fail:' + ip)) || '0', 10);
    if (fails >= 10) return json({ error: 'too_many' }, 429);
    const b = await request.json().catch(() => ({}));
    const auth = await env.CX.get('auth', 'json');
    if (!auth) return json({ error: 'no_setup' }, 409);
    const email = clean(b.email, 120).trim().toLowerCase();
    const password = typeof b.password === 'string' ? b.password : '';
    const ok = email === auth.email && (await pbkdf2(password, auth.salt)) === auth.hash;
    if (!ok) {
      await env.CX.put('fail:' + ip, String(fails + 1), { expirationTtl: 900 });
      return json({ error: 'bad_login' }, 401);
    }
    await env.CX.delete('fail:' + ip);
    return json({ ok: true }, 200, { 'set-cookie': sessionCookie(await makeSession(env, email), 604800) });
  }

  if (path === '/api/logout' && method === 'POST') {
    return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0) });
  }

  if (path === '/api/password' && method === 'POST') {
    const me = await authed(request, env);
    if (!me) return json({ error: 'unauthorized' }, 401);
    const auth = await env.CX.get('auth', 'json');
    const b = await request.json().catch(() => ({}));
    const current = typeof b.current === 'string' ? b.current : '';
    const next = typeof b.next === 'string' ? b.next : '';
    if ((await pbkdf2(current, auth.salt)) !== auth.hash) return json({ error: 'bad_login' }, 401);
    if (next.length < 6) return json({ error: 'short_password' }, 400);
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    await env.CX.put('auth', JSON.stringify({ email: auth.email, salt, hash: await pbkdf2(next, salt) }));
    return json({ ok: true });
  }

  if (path === '/api/save' && method === 'POST') {
    const me = await authed(request, env);
    if (!me) return json({ error: 'unauthorized' }, 401);
    const b = await request.json().catch(() => null);
    if (!b) return json({ error: 'bad_body' }, 400);
    const data = sanitize(b);
    await env.CX.put('data', JSON.stringify(data));
    return json({ ok: true, data });
  }

  if (path === '/api/upload' && method === 'POST') {
    const me = await authed(request, env);
    if (!me) return json({ error: 'unauthorized' }, 401);
    const type = request.headers.get('content-type') || '';
    if (!/^image\/(jpeg|png|webp)$/.test(type)) return json({ error: 'bad_type' }, 400);
    const buf = await request.arrayBuffer();
    if (!buf.byteLength || buf.byteLength > MAX_IMG) return json({ error: 'bad_size' }, 400);
    const id = 'img_' + crypto.randomUUID().replace(/-/g, '').slice(0, 20);
    await env.CX.put('media:' + id, buf, { metadata: { type } });
    return json({ ok: true, id, url: '/media/' + id });
  }

  if (path === '/api/media' && method === 'DELETE') {
    const me = await authed(request, env);
    if (!me) return json({ error: 'unauthorized' }, 401);
    const id = clean(url.searchParams.get('id') || '', 60);
    if (id) await env.CX.delete('media:' + id);
    return json({ ok: true });
  }

  return json({ error: 'not_found' }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApi(request, env, url);
      } catch (e) {
        return json({ error: 'server_error', detail: String((e && e.message) || e).slice(0, 160) }, 500);
      }
    }
    if (url.pathname.startsWith('/media/')) {
      const id = url.pathname.slice(7);
      if (!/^img_[a-z0-9]{1,40}$/.test(id)) return new Response('not found', { status: 404 });
      const obj = await env.CX.getWithMetadata('media:' + id, 'arrayBuffer');
      if (!obj || !obj.value) return new Response('not found', { status: 404 });
      return new Response(obj.value, {
        headers: {
          'content-type': (obj.metadata && obj.metadata.type) || 'image/jpeg',
          'cache-control': 'public, max-age=31536000, immutable',
        },
      });
    }
    return env.ASSETS.fetch(request);
  },
};
