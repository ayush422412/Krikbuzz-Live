# Krikbuzz Live

Krikbuzz Live will be a real-time cricket match centre where fans can follow a match as it happens.

## Planned features

- Browse live, upcoming and completed matches.
- Follow the score, wickets and overs as they change.
- View batting and bowling scorecards and ball-by-ball updates.

## Technology stack

The client uses React, Vite and Redux Toolkit. The Node.js and Express server connects to MongoDB through Mongoose and to Redis through the official Redis client.

## Development status

The landing page and backend status route run independently. Cricket features are still pending.

## Run the frontend

Copy `client/.env.example` to `client/.env`. If you change the backend port, update `VITE_API_BASE_URL` to match and restart Vite. Values prefixed with `VITE_` are public, so keep secrets out of them.

With Node.js 24 installed, run these commands from the project root and open the local URL printed by Vite.

```sh
npm --prefix client ci
npm run client
```

## Run the backend

Copy `server/.env.example` to `server/.env`. Start MongoDB and Redis locally or set `MONGODB_URI` and `REDIS_URL` to your service URLs. Both connections must succeed before Express starts listening.

With Node.js 24 installed, run these commands from the project root.

```sh
npm --prefix server ci
npm run server
```

Open [localhost:5000](http://localhost:5000/) to check the server. It restarts when you edit the code. To change the port, edit `PORT` in `server/.env` and restart the server.
