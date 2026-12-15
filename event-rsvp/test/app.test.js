// End-to-end tests against a real server on a random port with a temp data file.
// Run: npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rsvp-test-'));
process.env.DATA_FILE = path.join(dir, 'db.json'); // must be set before db.js is imported

let server, base, isValidDateTime;

before(async () => {
  const mod = await import('../src/server.js');
  isValidDateTime = mod.isValidDateTime;
  server = mod.default.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://localhost:${server.address().port}`;
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const post = (url, data) => fetch(base + url, {
  method: 'POST', redirect: 'manual',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(data),
});
const future = '2099-06-01T18:00';
async function createEvent(over = {}) {
  const res = await post('/events', { title: 'Meetup', date: future, location: 'Hall', capacity: '1', ...over });
  assert.equal(res.status, 302);
  return res.headers.get('location').split('?')[0]; // /events/<id>
}

test('create and view an event', async () => {
  const url = await createEvent({ title: 'Launch party' });
  const html = await (await fetch(base + url)).text();
  assert.match(html, /Launch party/);
  assert.match(html, /0 \/ 1 yes/);
});

test('capacity: second yes is blocked with "Event full", no is still accepted', async () => {
  const url = await createEvent();
  assert.equal((await post(url + '/rsvp', { name: 'A', email: 'a@x.io', status: 'yes' })).status, 302);
  const full = await post(url + '/rsvp', { name: 'B', email: 'b@x.io', status: 'yes' });
  assert.equal(full.status, 409);
  assert.match(await full.text(), /Event full/);
  assert.equal((await post(url + '/rsvp', { name: 'C', email: 'c@x.io', status: 'no' })).status, 302);
});

test('invalid email is rejected', async () => {
  const url = await createEvent({ capacity: '5' });
  const res = await post(url + '/rsvp', { name: 'A', email: 'not-an-email', status: 'yes' });
  assert.equal(res.status, 400);
  assert.match(await res.text(), /valid email/);
});

test('fix: malformed dates are rejected', async () => {
  for (const date of ['1', 'hello 2020', '2099-02-30T10:00', '2099-06-01']) {
    const res = await post('/events', { title: 'T', date, location: 'L', capacity: '3' });
    assert.equal(res.status, 400, `date ${date} should be rejected`);
  }
  assert.equal(isValidDateTime('2099-06-01T18:00'), true);
  assert.equal(isValidDateTime('2099-13-01T18:00'), false);
});

test('fix: new events cannot be in the past', async () => {
  const res = await post('/events', { title: 'T', date: '2001-01-01T10:00', location: 'L', capacity: '3' });
  assert.equal(res.status, 400);
  assert.match(await res.text(), /must be in the future/);
});

test('fix: past events are listed separately and closed for RSVP', async () => {
  // Write a past event straight into the store (the form no longer allows it).
  const file = process.env.DATA_FILE;
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  data.events.push({ id: 'past-1', title: 'Old gig', description: '', date: '2001-01-01T10:00', location: 'L', capacity: 5 });
  fs.writeFileSync(file, JSON.stringify(data));

  const home = await (await fetch(base + '/')).text();
  const upcoming = home.split('Past events')[0];
  assert.ok(!upcoming.includes('Old gig'), 'past event must not be under Upcoming');
  assert.match(home.split('Past events')[1], /Old gig/);

  const res = await post('/events/past-1/rsvp', { name: 'A', email: 'a@x.io', status: 'yes' });
  assert.equal(res.status, 400);
  assert.match(await res.text(), /RSVPs are closed/);
});

test('fix (re-prompt): an unreadable data file is never overwritten', async () => {
  const file = process.env.DATA_FILE;
  const good = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, good + '{"events": [');
  const corrupted = fs.readFileSync(file, 'utf8');
  const res = await post('/events', { title: 'T', date: future, location: 'L', capacity: '3' });
  assert.equal(res.status, 500);
  assert.equal(fs.readFileSync(file, 'utf8'), corrupted, 'file must be untouched');
  fs.writeFileSync(file, good); // restore for any later tests
});
