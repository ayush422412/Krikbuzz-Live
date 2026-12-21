# Krikbuzz Live

Our goal is to build a real-time cricket match centre for following scores and individual deliveries.

**Current phase** — Phase 1 – Project Foundation

**Current task** — Prompts 7 and 8 – MongoDB and Redis Connections

## Completed tasks

- Checked the existing Git repository, branch and remote.
- Created client, server and docs directories with empty .gitkeep files.
- Wrote and reviewed the README.
- Tested the ignore rules and confirmed that .env.example remains trackable.
- Added root scripts for the server and future client.
- Set up Express with ES modules, JSON parsing, optional environment loading and nodemon.
- Verified that the development server returns HTTP 200 at `GET /` and documented setup.
- Moved the status route and controller into separate modules. Verified that direct startup and `npm run server` both preserve the original response.
- Set up React with Vite and verified the production build.
- Connected Redux Toolkit through React Redux. Tested the example theme switch in both directions at mobile and desktop widths with no browser errors.

- Registered the shared RTK Query reducer and middleware. Verified the theme state, production build and API base URL with a mocked request.
- Confirmed that the client example matches the server default of port 5000 and Git ignores local environment files.

- Verified local MongoDB and Redis pings, connection reuse and HTTP 200 from the status route.
- Confirmed startup stops when either service is unreachable or its URL is missing.

## Pending tasks

- Update this file after each implementation prompt.

## Architecture decisions

Feature modules can add endpoints to `baseApi` with `injectEndpoints`. RTK Query will manage cached server data.

The server shares one Mongoose connection and one Redis client. Express waits for both before listening.

`server.js` starts the HTTP server. `src/app.js` exports the Express app and registers middleware and routes. The existing status endpoint keeps its text response. Future API endpoints will return JSON.

## Known issues

None known.
