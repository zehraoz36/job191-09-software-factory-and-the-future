// Tiny synchronous JSON-file store. Synchronous ops keep capacity checks race-free
// within the single Node process.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const FILE = path.resolve(process.env.DATA_FILE || 'data/db.json');
fs.mkdirSync(path.dirname(FILE), { recursive: true });

export class StoreError extends Error {}

function load() {
  let raw;
  try { raw = fs.readFileSync(FILE, 'utf8'); }
  catch (e) {
    if (e.code === 'ENOENT') return { events: [], rsvps: [] };
    throw new StoreError('Data file is unreadable: ' + e.message);
  }
  try {
    const d = JSON.parse(raw);
    if (!d || !Array.isArray(d.events) || !Array.isArray(d.rsvps)) throw new Error('unexpected structure');
    return d;
  } catch (e) {
    throw new StoreError('Data file is unreadable: ' + e.message);
  }
}
function save(db) {
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, FILE);
}
const id = () => crypto.randomUUID();

export const listEvents = () =>
  load().events.sort((a, b) => a.date.localeCompare(b.date));
export const getEvent = (eid) => load().events.find((e) => e.id === eid);
export const createEvent = (data) => {
  const db = load(); const ev = { id: id(), ...data };
  db.events.push(ev); save(db); return ev;
};
export const updateEvent = (eid, data) => {
  const db = load(); const ev = db.events.find((e) => e.id === eid);
  if (!ev) return null; Object.assign(ev, data); save(db); return ev;
};
export const deleteEvent = (eid) => {
  const db = load();
  db.events = db.events.filter((e) => e.id !== eid);
  db.rsvps = db.rsvps.filter((r) => r.eventId !== eid);
  save(db);
};
export const listRsvps = (eid) =>
  load().rsvps.filter((r) => r.eventId === eid);
export const yesCount = (eid) =>
  load().rsvps.filter((r) => r.eventId === eid && r.status === 'yes').length;
export const yesCounts = () => {
  const m = {};
  for (const r of load().rsvps) if (r.status === 'yes') m[r.eventId] = (m[r.eventId] || 0) + 1;
  return m;
};

// Create or update (same email per event) an RSVP, enforcing capacity atomically.
export function upsertRsvp(eid, { name, email, status }) {
  const db = load();
  const ev = db.events.find((e) => e.id === eid);
  if (!ev) return { error: 'Event not found.' };
  const existing = db.rsvps.find((r) => r.eventId === eid && r.email === email);
  if (status === 'yes' && existing?.status !== 'yes') {
    const yes = db.rsvps.filter((r) => r.eventId === eid && r.status === 'yes').length;
    if (yes >= ev.capacity) return { full: true };
  }
  if (existing) Object.assign(existing, { name, status });
  else db.rsvps.push({ id: id(), eventId: eid, name, email, status, createdAt: new Date().toISOString() });
  save(db);
  return { ok: true, updated: !!existing };
}
