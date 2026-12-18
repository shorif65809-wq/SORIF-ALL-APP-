const URL_ = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const KEY = 'sorif_apps';

async function redis(cmd) {
  const r = await fetch(URL_, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd),
  });
  const d = await r.json();
  if (d.error) throw new Error(d.error);
  return d.result;
}

async function getApps() {
  const raw = await redis(['GET', KEY]);
  try { return raw ? JSON.parse(raw) : []; } catch { return []; }
}

const saveApps = (apps) => redis(['SET', KEY, JSON.stringify(apps)]);

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!URL_ || !TOKEN) return res.status(500).json({ error: 'Database is not connected (missing env variables)' });

    if (req.method === 'GET') return res.status(200).json(await getApps());

    const pass = process.env.ADMIN_PASSWORD;
    if (!pass) return res.status(500).json({ error: 'ADMIN_PASSWORD is not set on the server' });
    if (req.headers['x-admin'] !== pass) return res.status(401).json({ error: 'Wrong password' });

    if (req.method === 'POST' && req.query.login) return res.status(200).json({ ok: true });

    const apps = await getApps();

    if (req.method === 'POST') {
      const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
      const name = String(b.name || '').trim().slice(0, 80);
      const link = String(b.link || '').trim();
      const desc = String(b.desc || '').trim().slice(0, 300);
      if (!name) return res.status(400).json({ error: 'App name is required' });
      if (!/^https?:\/\//i.test(link)) return res.status(400).json({ error: 'Link must start with http:// or https://' });
      if (apps.length >= 200) return res.status(400).json({ error: 'App limit reached' });
      apps.unshift({
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        name, link, desc,
        date: new Date().toISOString().slice(0, 10),
      });
      await saveApps(apps);
      return res.status(200).json(apps);
    }

    if (req.method === 'DELETE') {
      const next = apps.filter((a) => a.id !== req.query.id);
      await saveApps(next);
      return res.status(200).json(next);
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    return res.status(500).json({ error: e.message || 'Server error' });
  }
};
