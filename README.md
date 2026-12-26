# Krikbuzz Live

Krikbuzz Live is a mobile friendly cricket match centre. Fans can follow deliveries, make over predictions, chat and ask questions about the score. The shared Demo match lets anyone with an account experience a live game without waiting for a real fixture.

## Tech stack

- React, TypeScript, Vite, Redux Toolkit and Tailwind CSS
- Express, MongoDB and Mongoose
- WebSocket and Socket.IO for live updates, Redis for coordination and broadcasting, and BullMQ for background work
- OpenAI for chat moderation and Ask Match, and Gemini for commentary and innings summaries when configured
- Service workers, IndexedDB and Web Push for offline scorecards and wicket alerts

## Run locally

Install Node.js 24 and Docker with Compose. From the project folder, install dependencies and copy the example environment files.

```powershell
npm --prefix server ci
npm --prefix client ci
Copy-Item server/.env.example server/.env
Copy-Item client/.env.example client/.env
docker compose up -d --wait
```

Set a private `JWT_SECRET` of at least 32 random bytes in `server/.env`. Add your provider keys there if you want the external AI features. Never put secrets in `client/.env`. For push alerts, configure a matching VAPID key pair and subject on the server.

```powershell
npm run server
```

In another terminal, run `npm run client` and open the Vite URL. The health endpoint is `http://localhost:5000/api/health`.

The example uses MongoDB on 27017 and Redis on 6379. If those ports are in use, set the Compose host ports and update `MONGODB_URI` and `REDIS_URL` accordingly. MongoDB needs the replica set provided by Compose for delivery transactions.

For deployment, set `CORS_ORIGINS` to the exact frontend origins. If the backend sits behind a reverse proxy, set `TRUST_PROXY` to the IPs or CIDR ranges of the proxies you control. Authentication rate limits use the client address resolved through that allowlist.

## Using the app

Sign up as a fan, open Demo and follow the live score. Predictions lock when an over starts. Chat and Ask Match use the current match context. Wicket alerts require browser permission and push configuration. Offline scorecards are read only and show the last saved data.

For local development, the default admin is `admin@krikbuzz.local` with password `Admin@12345` if no admin credentials are configured. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` to use your own account. Production requires explicit credentials.

Demo is one shared match. By default the simulator pauses after a minute without viewers and resumes when viewers return. Set `DEMO_ALWAYS_RUNNING=true` to keep it running continuously. Delivery generation and AI work run on the server.

## Checks

```powershell
npm --prefix server test
npm --prefix client test
npm run typecheck
npm run build
```

Run tests against disposable local MongoDB and Redis only. The server test runner rejects production mode and remote connections unless explicitly opted into a disposable remote service. Browser checks require Chrome and `CHROME_PATH`. From the client folder, run `node tests/ai.browser.ts` and `node tests/pwa.browser.ts` after building. The full browser journey also needs the local databases and server environment. Run `node --env-file-if-exists=../server/.env tests/journey.browser.ts`.

After building, you can also check the compiled server with `node --env-file-if-exists=.env tests/production.smoke.ts` from the server folder. It uses a temporary local database.

## API examples

```http
GET /api/health
GET /api/matches
GET /api/matches/demo/balls?since=0
POST /api/auth/login
Content-Type: application/json

{"email":"fan@example.com","password":"your-password"}
```

Use the returned bearer token for protected actions. The native WebSocket endpoint is `/ws?matchId=demo&since=0`. The web client uses Socket.IO at `/ws-io`. Both support delivery recovery using sequence numbers.

## Contributing

Report bugs with steps to reproduce them and the relevant error message. For a pull request, describe the change and run the checks above.

## License

No license has been specified yet. Ask the project owner before reusing or distributing the code.

See [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md) for implementation and verification notes.
