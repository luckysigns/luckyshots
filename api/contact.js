// Lucky Shots contact form -> email, sent with Resend.
//
// Needs RESEND_API_KEY on the Vercel project "luckyshots" (Production), then a redeploy.
// Optional: CONTACT_TO (where enquiries go) and MAIL_FROM (must be on a domain verified in Resend).
// Replying to the email replies straight to the person who filled in the form.

const TO = process.env.CONTACT_TO || 'contact@revisualmedia.com';
const FROM = process.env.MAIL_FROM || 'Lucky Shots <hello@send.stellarastro.app>';
const NEEDS = ['Photo', 'Video', 'Real estate', 'Event', 'Something else'];
const ORIGINS = /^(https:\/\/(www\.)?luckyshots\.pro|https:\/\/luckyshots[\w-]*\.vercel\.app|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/;

const text = (v, max) => String(v == null ? '' : v).replace(/\r/g, '').trim().slice(0, max);
const line = (v, max) => text(v, max).replace(/\s+/g, ' ');
const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Use POST' });
  }
  const origin = req.headers.origin;
  if (origin && !ORIGINS.test(origin)) return res.status(403).json({ ok: false, error: 'Not allowed' });

  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = null; } }
  if (!b || typeof b !== 'object') return res.status(400).json({ ok: false, error: 'Something was missing. Please try again.' });

  // Bots: the hidden "company" box gets filled in, or the form is sent faster than a person can type.
  // Answer "ok" so they move on, but send nothing.
  if (b.company || (Number.isFinite(Number(b.t)) && Number(b.t) < 2500)) return res.status(200).json({ ok: true });

  const name = line(b.name, 120);
  const email = line(b.email, 200);
  const phone = line(b.phone, 40);
  const when = line(b.when, 120);
  const message = text(b.message, 5000);
  const needs = (Array.isArray(b.needs) ? b.needs : []).filter(n => NEEDS.includes(n));

  if (!name) return res.status(400).json({ ok: false, error: 'Please add your name.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return res.status(400).json({ ok: false, error: 'That email address doesn’t look right.' });
  if (!message) return res.status(400).json({ ok: false, error: 'Please tell me a little about the project.' });

  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.error('contact: RESEND_API_KEY is not set on this deployment');
    return res.status(503).json({ ok: false, error: 'not_configured' });
  }

  const rows = [['Name', name], ['Email', email], ['Phone', phone], ['Date or deadline', when], ['Looking for', needs.join(', ')]]
    .filter(r => r[1]);
  const subject = `Lucky Shots: ${needs.join(', ') || 'new enquiry'} from ${name}`;
  const plain = rows.map(([k, v]) => `${k}: ${v}`).join('\n') + '\n\n' + message + '\n\nSent from the form on luckyshots.pro. Reply to answer ' + name + '.';
  const html =
    '<div style="font:15px/1.55 -apple-system,Helvetica,Arial,sans-serif;color:#121212;max-width:560px">' +
    '<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%">' +
    rows.map(([k, v]) => `<tr><td style="padding:6px 16px 6px 0;color:#6d6c67;white-space:nowrap;vertical-align:top">${esc(k)}</td><td style="padding:6px 0">${esc(v)}</td></tr>`).join('') +
    '</table>' +
    `<p style="margin:18px 0 0;white-space:pre-wrap">${esc(message)}</p>` +
    `<p style="margin:24px 0 0;color:#a3a19a;font-size:13px">Sent from the form on luckyshots.pro. Reply to answer ${esc(name)}.</p></div>`;

  const headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  // the same form press never sends twice, even if the visitor's connection retries
  if (/^[\w-]{8,64}$/.test(String(b.id || ''))) headers['Idempotency-Key'] = 'luckyshots-contact-' + b.id;

  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers,
      body: JSON.stringify({ from: FROM, to: [TO], reply_to: email, subject, text: plain, html }),
    });
    if (!r.ok) {
      console.error('contact: Resend said', r.status, (await r.text()).slice(0, 300));
      return res.status(502).json({ ok: false, error: 'send_failed' });
    }
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('contact: could not reach Resend', err && err.message);
    return res.status(502).json({ ok: false, error: 'send_failed' });
  }
};
