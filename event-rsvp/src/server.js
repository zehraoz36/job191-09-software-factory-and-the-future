import express from 'express';
import { pathToFileURL } from 'node:url';
import * as db from './db.js';

const app = express();
app.use(express.urlencoded({ extended: false }));

const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// <input type="datetime-local"> sends "YYYY-MM-DDTHH:MM". Accept only that shape and a
// real calendar date (rejects "1", "hello 2020", "2026-02-30T10:00").
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
export function isValidDateTime(s) {
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const dt = new Date(y, mo - 1, d, h, mi);
  return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d && h < 24 && mi < 60;
}
const isPast = (ev) => new Date(ev.date).getTime() < Date.now();
const fmt = (d) => new Date(d).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

const css = `
*{box-sizing:border-box}body{font:16px/1.5 system-ui,sans-serif;margin:0;background:#f4f5f8;color:#1c1f2a}
header{background:#3b3fd8;color:#fff;padding:14px 24px;display:flex;justify-content:space-between;align-items:center}
header a{color:#fff;text-decoration:none;font-weight:600}main{max-width:760px;margin:24px auto;padding:0 16px}
.card{background:#fff;border-radius:10px;padding:18px 20px;margin-bottom:14px;box-shadow:0 1px 3px #0001}
.card h2,.card h3{margin:0 0 6px}.muted{color:#667}.btn,button{background:#3b3fd8;color:#fff;border:0;border-radius:6px;padding:8px 14px;font:inherit;cursor:pointer;text-decoration:none;display:inline-block}
.btn.secondary,button.secondary{background:#e3e5ef;color:#1c1f2a}.btn.danger,button.danger{background:#c62f3f}
label{display:block;font-weight:600;margin:12px 0 4px}input,textarea,select{width:100%;padding:8px;border:1px solid #c5c8d6;border-radius:6px;font:inherit}
.err{background:#fde8ea;color:#8a1624;padding:10px 14px;border-radius:6px;margin-bottom:14px}.err ul{margin:0;padding-left:18px}
.ok{background:#e4f6e9;color:#17602d;padding:10px 14px;border-radius:6px;margin-bottom:14px}
.badge{display:inline-block;padding:2px 10px;border-radius:99px;font-size:.85rem;font-weight:600;background:#e3e5ef}
.badge.full{background:#fde8ea;color:#8a1624}.bar{height:8px;background:#e3e5ef;border-radius:99px;overflow:hidden;margin:6px 0}
.bar>i{display:block;height:100%;background:#3b3fd8}.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
form.inline{display:inline}ul.plain{list-style:none;padding:0;margin:0}ul.plain li{padding:6px 0;border-bottom:1px solid #eee}
`;

function page(title, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} - Event RSVP</title><style>${css}</style></head><body>
<header><a href="/">Event RSVP</a><a href="/events/new">+ New event</a></header><main>${body}</main></body></html>`;
}
const errBox = (errors) => errors?.length ? `<div class="err"><ul>${errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>` : '';

function counter(ev, yes) {
  const full = yes >= ev.capacity;
  const pct = ev.capacity ? Math.min(100, (yes / ev.capacity) * 100) : 100;
  return `<div><span class="badge ${full ? 'full' : ''}">${yes} / ${ev.capacity} yes</span> ${full ? '<strong>Event full</strong>' : ''}<div class="bar"><i style="width:${pct}%"></i></div></div>`;
}

function validateEvent(b, { isNew = false } = {}) {
  const errors = [];
  const v = { title: (b.title || '').trim(), description: (b.description || '').trim(), date: (b.date || '').trim(), location: (b.location || '').trim(), capacity: (b.capacity || '').trim() };
  if (!v.title) errors.push('Title is required.');
  if (!isValidDateTime(v.date)) errors.push('A valid date and time is required (YYYY-MM-DDTHH:MM).');
  else if (isNew && new Date(v.date).getTime() < Date.now()) errors.push('The event date must be in the future.');
  if (!v.location) errors.push('Location is required.');
  if (!/^\d+$/.test(v.capacity) || Number(v.capacity) < 1) errors.push('Capacity must be a whole number of at least 1.');
  return { errors, v };
}

function eventForm(action, v = {}, errors = [], submit = 'Save') {
  return `${errBox(errors)}<form class="card" method="post" action="${action}">
<label>Title *</label><input name="title" value="${esc(v.title)}" required>
<label>Description</label><textarea name="description" rows="4">${esc(v.description)}</textarea>
<label>Date &amp; time *</label><input type="datetime-local" name="date" value="${esc(v.date)}" required>
<label>Location *</label><input name="location" value="${esc(v.location)}" required>
<label>Capacity *</label><input type="number" name="capacity" min="1" step="1" value="${esc(v.capacity)}" required>
<p class="row"><button>${submit}</button><a class="btn secondary" href="/">Cancel</a></p></form>`;
}

app.get('/', (req, res) => {
  const events = db.listEvents(); const counts = db.yesCounts();
  const card = (e) => `<div class="card"><h2><a href="/events/${e.id}">${esc(e.title)}</a></h2>
<div class="muted">${esc(fmt(e.date))} &middot; ${esc(e.location)}</div>${counter(e, counts[e.id] || 0)}</div>`;
  const upcoming = events.filter((e) => !isPast(e)).map(card).join('');
  const past = events.filter(isPast).reverse().map(card).join('');
  res.send(page('Events', `<h1>Upcoming events</h1>${upcoming || '<div class="card muted">No upcoming events. <a href="/events/new">Create one</a>.</div>'}
${past ? `<h2 class="muted">Past events</h2>${past}` : ''}`));
});

app.get('/events/new', (req, res) => res.send(page('New event', `<h1>Create event</h1>${eventForm('/events', {}, [], 'Create event')}`)));

app.post('/events', (req, res) => {
  const { errors, v } = validateEvent(req.body, { isNew: true });
  if (errors.length) return res.status(400).send(page('New event', `<h1>Create event</h1>${eventForm('/events', v, errors, 'Create event')}`));
  const ev = db.createEvent({ ...v, capacity: Number(v.capacity) });
  res.redirect(`/events/${ev.id}?msg=Event+created`);
});

function detail(ev, { errors = [], msg = '', values = {} } = {}) {
  const rsvps = db.listRsvps(ev.id);
  const yes = rsvps.filter((r) => r.status === 'yes');
  const no = rsvps.filter((r) => r.status === 'no');
  const full = yes.length >= ev.capacity;
  const names = (a) => a.length ? `<ul class="plain">${a.map((r) => `<li>${esc(r.name)}</li>`).join('')}</ul>` : '<p class="muted">Nobody yet.</p>';
  return page(ev.title, `${msg ? `<div class="ok">${esc(msg)}</div>` : ''}
<div class="card"><h1 style="margin-top:0">${esc(ev.title)}</h1>
<div class="muted">${esc(fmt(ev.date))} &middot; ${esc(ev.location)}</div>
<p style="white-space:pre-wrap">${esc(ev.description)}</p>${counter(ev, yes.length)}
<div class="row"><a class="btn secondary" href="/events/${ev.id}/edit">Edit</a>
<form class="inline" method="post" action="/events/${ev.id}/delete" onsubmit="return confirm('Delete this event and all its RSVPs?')"><button class="danger">Delete</button></form></div></div>
${isPast(ev) ? '<div class="card"><h3>RSVP</h3><div class="err">This event has already happened. RSVPs are closed.</div></div>' : `<div class="card"><h3>RSVP</h3>${errBox(errors)}
${full ? '<div class="err"><strong>Event full.</strong> New "yes" RSVPs are closed, but you can still RSVP "no".</div>' : ''}
<form method="post" action="/events/${ev.id}/rsvp">
<label>Name *</label><input name="name" value="${esc(values.name)}" required>
<label>Email *</label><input type="email" name="email" value="${esc(values.email)}" required>
<label>Will you attend?</label><select name="status"><option value="yes" ${values.status !== 'no' ? 'selected' : ''} ${full ? 'disabled' : ''}>Yes${full ? ' (full)' : ''}</option><option value="no" ${values.status === 'no' || full ? 'selected' : ''}>No</option></select>
<p class="muted">RSVPing again with the same email updates your previous answer.</p><button>Submit RSVP</button></form></div>`}
<div class="card"><h3>Attending (${yes.length})</h3>${names(yes)}<h3 style="margin-top:16px">Not attending (${no.length})</h3>${names(no)}</div>`);
}

app.get('/events/:id', (req, res) => {
  const ev = db.getEvent(req.params.id);
  if (!ev) return res.status(404).send(page('Not found', '<div class="card"><h2>Event not found</h2><a href="/">Back to events</a></div>'));
  res.send(detail(ev, { msg: req.query.msg }));
});

app.post('/events/:id/rsvp', (req, res) => {
  const ev = db.getEvent(req.params.id);
  if (!ev) return res.status(404).send(page('Not found', '<div class="card"><h2>Event not found</h2></div>'));
  const values = { name: (req.body.name || '').trim(), email: (req.body.email || '').trim().toLowerCase(), status: req.body.status };
  const errors = [];
  if (!values.name) errors.push('Name is required.');
  if (!values.email) errors.push('Email is required.');
  else if (!EMAIL.test(values.email)) errors.push('Please enter a valid email address.');
  if (!['yes', 'no'].includes(values.status)) errors.push('Please choose yes or no.');
  if (isPast(ev)) errors.push('This event has already happened. RSVPs are closed.');
  if (errors.length) return res.status(400).send(detail(ev, { errors, values }));
  const r = db.upsertRsvp(ev.id, values);
  if (r.full) return res.status(409).send(detail(ev, { errors: ['Event full. Sorry, there are no spots left for a "yes" RSVP.'], values }));
  if (r.error) return res.status(404).send(page('Not found', `<div class="card">${esc(r.error)}</div>`));
  res.redirect(`/events/${ev.id}?msg=${encodeURIComponent(r.updated ? 'Your RSVP was updated.' : 'Thanks, your RSVP was recorded.')}`);
});

app.get('/events/:id/edit', (req, res) => {
  const ev = db.getEvent(req.params.id);
  if (!ev) return res.status(404).send(page('Not found', '<div class="card"><h2>Event not found</h2></div>'));
  res.send(page('Edit event', `<h1>Edit event</h1>${eventForm(`/events/${ev.id}/edit`, { ...ev, capacity: String(ev.capacity) })}`));
});

app.post('/events/:id/edit', (req, res) => {
  const ev = db.getEvent(req.params.id);
  if (!ev) return res.status(404).send(page('Not found', '<div class="card"><h2>Event not found</h2></div>'));
  const { errors, v } = validateEvent(req.body);
  const yes = db.yesCount(ev.id);
  if (!errors.length && Number(v.capacity) < yes) errors.push(`Capacity cannot be lower than the current number of yes RSVPs (${yes}).`);
  if (errors.length) return res.status(400).send(page('Edit event', `<h1>Edit event</h1>${eventForm(`/events/${ev.id}/edit`, v, errors)}`));
  db.updateEvent(ev.id, { ...v, capacity: Number(v.capacity) });
  res.redirect(`/events/${ev.id}?msg=Event+updated`);
});

app.post('/events/:id/delete', (req, res) => { db.deleteEvent(req.params.id); res.redirect('/'); });

app.use((err, req, res, next) => {
  if (err instanceof db.StoreError) {
    console.error(err.message);
    return res.status(500).send(page('Error', '<div class="err"><strong>Data file is unreadable, nothing was changed.</strong><br>Please fix or restore the data file and try again.</div>'));
  }
  console.error(err);
  res.status(500).send(page('Error', '<div class="err">Something went wrong.</div>'));
});

export default app;

// Start the server only when run directly (`npm start`), not when imported by tests.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`Event RSVP running at http://localhost:${port}`));
}
