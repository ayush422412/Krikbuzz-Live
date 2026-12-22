# Krikbuzz Live

Krikbuzz Live is a cricket match centre in development. Phase 1 includes a React landing page, a theme switch and an Express server with a health check. Live scores, fixtures and scorecards are planned.

## Local setup

Both the React frontend and the Express backend use strict TypeScript. Vite serves the client and Node.js 24 runs the server's TypeScript directly in watch mode during development.

Use Node.js 24 and Docker Compose. On a fresh checkout, copy each folder's `.env.example` to `.env` in both `server` and `client`. Keep credentials out of the client.

From the project root, install dependencies and start MongoDB and Redis.

```sh
npm --prefix server ci
npm --prefix client ci
docker compose up -d --wait
npm run server
```

Run `npm run client` in another terminal and open the URL printed by Vite. Check `GET /api/health` on the backend (default [localhost:5000](http://localhost:5000/api/health)). It returns `{"status":"ok"}` when Express is running.

## Type checking and builds

Run `npm run typecheck` from the root to check both apps. Run `npm run build` to produce `client/dist` and `server/dist`. Set `NODE_ENV=production` in the server environment and run `npm start` to launch the compiled backend. Serve the client build separately.

## Local ports

Compose uses MongoDB on 27017 and Redis on 6379. To avoid conflicts, set `MONGO_HOST_PORT` and `REDIS_HOST_PORT` in a root `.env` and match those ports in `server/.env` using `MONGODB_URI` and `REDIS_URL`.

Delivery writes require MongoDB transactions. Compose initializes a single-node replica set for development. Keep `?directConnection=true` on the local MongoDB URL, especially when using a custom host port. For an existing checkout, update the URL and run `docker compose up -d --wait mongo` before restarting the backend.

Keep the backend `PORT` in sync with `VITE_API_BASE_URL` in `client/.env`. Set `CORS_ORIGINS` in `server/.env` to the allowed frontend origins, separated by commas. Vite defaults to http://localhost:5173.

Run `docker compose stop` to stop the databases and keep their volumes.
