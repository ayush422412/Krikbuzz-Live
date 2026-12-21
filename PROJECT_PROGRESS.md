# Krikbuzz Live

Our goal is to build a real-time cricket match centre for following scores and individual deliveries.

**Current phase** — Phase 1 – Project Foundation

**Current task** — Prompts 4 and 5 – React Frontend and Redux Toolkit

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

## Pending tasks

- Update this file after each implementation prompt.

## Architecture decisions

Keep the React client and Node.js/Express server in one repository, with shared documentation in docs. MongoDB is the planned database.

`server.js` starts the HTTP server. `src/app.js` exports the Express app and registers middleware and routes. The existing status endpoint keeps its text response. Future API endpoints will return JSON.

## Known issues

None known.
