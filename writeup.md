Coding agent: Claude Code (I reviewed the changes).

# Week 9 Writeup: Generate & Critique (Event RSVP)

## Important note on the generator
The assignment asks for **bolt.new**. This run was done without a browser, and Bolt
needs an account and credits, so I could not use it. Instead, I gave the spec to a
**fresh Claude agent that had no other context** and asked it to act as an app
generator. It wrote the whole app in one shot, and I then reviewed and fixed its output.
The evaluation below is about that generated code. If the course requires Bolt itself,
the generation step has to be redone on bolt.new (see "What is left" at the end).

## Final prompt(s) and iterations
It took **2 prompts** to the generator, plus my own hand fixes.

**Prompt 1 (generation):** the full text of `starter/PROMPT.md` (copied as `PROMPT.md` in
this repo), plus these environment constraints in front of it:
> Generate a complete, runnable web app from the spec below. Write ALL files into
> event-rsvp/ ... The app must run locally with `npm install` then a single npm script,
> with no external services or accounts (no Supabase, no hosted DB). ... After writing
> the files, run `npm install` and start the app briefly to make sure it boots. Include a
> README.md (prereqs, install, run, env vars).

The result was Express with server-rendered HTML and a JSON file store, about 200 lines
in total. It booted, and the generator said it had checked create, capacity ("Event full"
with a 409) and email validation with curl. The commit is "Add generated Event RSVP app
(unmodified generator output)".

**Prompt 2 (bug report, re-prompt):**
> Bug report ... data loss when the JSON store is unreadable. Repro: create 3 events,
> then corrupt data/db.json ... Expected: never overwrite a store that exists but can't
> be parsed. Only a missing file (ENOENT) may start an empty db; any other read/parse
> error must stop the write and show a clear 500 error page ...

## What the generator got right
- It covered the whole scope: event CRUD, yes/no RSVP, capacity, counts, and validation.
- All output is HTML-escaped (`esc()`), so I couldn't inject a script through titles or
  names.
- The capacity check and the write happen in the same synchronous function, so two
  requests can't both take the last spot.
- It added extras I would have asked for anyway: the same email updates an existing RSVP,
  and capacity can't be edited below the current yes count.

## Issues found and how I fixed them
I tested the running app with curl, using a temp `DATA_FILE` on port 3119.

### Issue 1: Data loss on an unreadable data file (fixed by re-prompting)
`load()` was `try { JSON.parse(...) } catch { return { events: [], rsvps: [] } }`, so
**any** error looked like an empty store, and the next `save()` overwrote the file.
Reproduction:
```
3 events before
create after corrupt: 302
1 events after
```
One corrupted write (for example a crash halfway through a manual edit) silently
deleted all events and RSVPs. **Fix:** I sent Prompt 2 to the generator. Now only
`ENOENT` starts an empty store. Any other error throws `StoreError`, and a new error
middleware returns a 500 page saying "Data file is unreadable, nothing was changed."
I read the diff before accepting it. A test checks that the file is byte-for-byte
unchanged after a failed write.

### Issue 2: Date validation accepted junk (fixed by hand)
The check was `isNaN(new Date(v.date))`, and `new Date("1")` is a valid date (year 2001),
so `date=1` and `date=hello 2020` both created events (HTTP 302). The browser's
`datetime-local` input hides this, but any direct POST gets through. Because events are
sorted with `a.date.localeCompare(b.date)`, these values also broke the list order.
**Fix:** `isValidDateTime()` accepts only `YYYY-MM-DDTHH:MM` with a real calendar date, so
`2099-02-30T10:00` is rejected. New events must also be in the future.

### Issue 3: Past events shown as "Upcoming" and still open for RSVPs (fixed by hand)
An event dated 2001 appeared under the "Upcoming events" heading, and people could still
RSVP "yes" to it. **Fix:** the home page now has "Upcoming events" and a separate "Past
events" section. Past events show "RSVPs are closed", and the server rejects RSVP posts
to them with a 400, not only the UI.

### Also added: tests (by hand)
The generator wrote no tests. I added `event-rsvp/test/app.test.js` (Node's built-in
`node:test`, no new dependencies). It starts the real app on a random port with a temp
data file. To make that possible, `server.js` now exports `app` and only listens when run
directly. My first attempt used `node --test test/`, which Node 24 treated as a single
file and failed ("test at test:1:1 ✖"). I changed it to `node --test test/*.test.js`.
```
$ npm test
✔ create and view an event
✔ capacity: second yes is blocked with "Event full", no is still accepted
✔ invalid email is rejected
✔ fix: malformed dates are rejected
✔ fix: new events cannot be in the past
✔ fix: past events are listed separately and closed for RSVP
✔ fix (re-prompt): an unreadable data file is never overwritten
ℹ tests 7  ℹ pass 7  ℹ fail 0
```
`npm start` then `GET /` returned 200.

### Left as known limits (documented in the README, not fixed)
- There is no authentication, and delete is a plain POST, so anyone who can reach the app
  can delete events.
- The JSON store only works for one process.

## What I learned
Generating the app took about a minute. Finding what was wrong took longer, and it
needed a different kind of work: running it with bad inputs, not reading it. The code
looked clean, and two of the three bugs only showed up when I sent data the HTML form
would never send.

The data-loss bug is the kind a generator makes easily. "Catch any error, return a
default" looks fine in a demo, but it is dangerous with storage.

If this app had to improve itself with little human input, I think the first thing to
break would be data safety. An automated change to `db.js` or the data format could pass
a quick smoke test and still damage existing data. The guardrail I'd add: a test suite
the system is not allowed to edit, including a "corrupt or old data file must survive"
test, which runs on a copy of real data before any self-made change is merged.
