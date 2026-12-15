# Event RSVP

Small Event RSVP app: Node.js + Express, server-rendered HTML, data stored in a local JSON file (no external services).

## Prerequisites
Node.js 18+ (tested on Node 24) and npm.

## Install and run
```
npm install
npm start
```
Open http://localhost:3000.

## Environment variables
- `PORT` (default `3000`)
- `DATA_FILE` (default `data/db.json`) - path of the JSON store; created automatically.

## Features
Event CRUD, RSVP yes/no with name and email, capacity enforcement ("Event full"), live yes/capacity counts, validation with friendly errors. RSVPing again with the same email on an event updates the earlier RSVP. Capacity cannot be edited below the current yes count.
