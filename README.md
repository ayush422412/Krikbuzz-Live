# Krikbuzz Live

Krikbuzz Live will be a real-time cricket match centre where fans can follow a match as it happens.

## Planned features

- Browse live, upcoming and completed matches.
- Follow the score, wickets and overs as they change.
- View batting and bowling scorecards and ball-by-ball updates.

## Technology stack

The client uses React, Vite and Redux Toolkit. The server uses Node.js and Express. MongoDB is planned for match data.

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

With Node.js 24 installed, run these commands from the project root.

```sh
npm --prefix server ci
npm run server
```

Open [localhost:5000](http://localhost:5000/) to check the server. It restarts when you edit the code. To change the port, copy `server/.env.example` to `server/.env`, edit `PORT` and restart the server.
