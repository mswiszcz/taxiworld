# Taxiworld

Multiplayer arcade taxi game in the browser, inspired by Crazy Taxi, set in real cities generated from OpenStreetMap. First city: central London.

- three.js client (`client/`), Node + Fastify + WebSocket authoritative server (`server/`), shared rules and physics (`shared/`), OSM city generator (`tools/mapgen/`).
- Accounts with registration and login, a leaderboard, 3 cars and 3 drivers, shared customers that every player in the room competes for.

Quick start: `npm install`, copy `.env.example` to `.env`, `npm run dev`, open http://localhost:5173. Details in `docs/architecture/Local Setup.md`; design in `docs/gdd/`.

Map data © OpenStreetMap contributors, ODbL.
