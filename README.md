# Krikbuzz Live

Krikbuzz Live will be a real-time cricket match centre where fans can follow a match as it happens.

## Planned features

- Browse live, upcoming and completed matches.
- Follow the score, wickets and overs as they change.
- View batting and bowling scorecards and ball-by-ball updates.

## Planned stack

The server uses Node.js and Express. React and MongoDB are planned for the interface and match data.

## Development status

The backend has a basic status route. The client and cricket features are still pending.

## Run the backend

With Node.js 24 installed, run these commands from the project root.

```sh
npm --prefix server ci
npm run server
```

Open [localhost:5000](http://localhost:5000/) to check the server. It restarts when you edit the code. To change the port, copy `server/.env.example` to `server/.env`, edit `PORT` and restart the server.
