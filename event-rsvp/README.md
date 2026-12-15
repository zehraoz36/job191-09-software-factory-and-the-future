# Event RSVP

A small Event RSVP web app built with Node.js and Express. Pages are rendered on the
server, and data is stored in a local JSON file, so no external services are needed.

## Features
- Create, view, edit and delete events (title, description, date/time, location, capacity).
- Visitors RSVP yes or no with their name and email. RSVPing again with the same email
  updates the earlier answer.
- Capacity is enforced: once the event is full, new "yes" RSVPs are blocked and the page
  shows **Event full**. A "no" RSVP is still accepted.
- Each event shows its yes count against capacity, both in the list and on the event page.
- Validation with friendly messages:
  - required fields
  - a valid email
  - a real date and time in the future
  - capacity of at least 1, and not lower than the current yes count
- Past events are listed separately, and their RSVPs are closed.
- If the data file can't be read, the app shows an error and does **not** overwrite it.

## Prerequisites
- Node.js 18 or newer (tested on Node 24)
- npm

## Install
```bash
cd event-rsvp
npm install
```

## Run
```bash
npm start
```
Open http://localhost:3000.

## Test
```bash
npm test
```
The tests start the app on a random port with a temporary data file. They check event
creation, capacity, email validation, date validation, past events, and the
unreadable-data-file case.

## Environment variables
| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `DATA_FILE` | `data/db.json` | Path of the JSON store. The folder is created automatically. |

No secrets are needed.

## Known limits
- There is no login, so anyone who can reach the app can edit or delete events. Run it
  only locally or behind something that adds authentication.
- The JSON store is for a single process only. Don't run two instances on the same file.
- Times are shown in the server's timezone.
