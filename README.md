# Krikbuzz Live

Krikbuzz Live is a real-time cricket match centre. Fans can follow the score ball by ball, predict runs for an over, chat with other fans and ask questions about the match. There is also an admin dashboard for managing matches and the simulator.

## Tech stack

- React, TypeScript, Vite, Redux Toolkit and RTK Query
- Express, MongoDB and Mongoose
- Socket.IO and native WebSockets for live updates
- Redis and BullMQ for shared updates and background jobs
- OpenAI and Gemini for AI features
- Docker Compose for local MongoDB and Redis

## Run locally

You need Node.js 24, npm and Docker with Compose.

From the project folder, install the dependencies and copy the environment examples. These copy commands are for a first setup. Keep your existing `.env` files if you already have them.

```powershell
npm --prefix server ci
npm --prefix client ci
Copy-Item server/.env.example server/.env
Copy-Item client/.env.example client/.env
docker compose up -d --wait
```

Generate a random JWT secret with the command below and put the result in `server/.env` as `JWT_SECRET`.

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Start the backend in one terminal.

```powershell
npm run server
```

Start the frontend in another terminal.

```powershell
npm run client
```

Open the URL printed by Vite, usually `http://localhost:5173`. The default API health check is `http://localhost:5000/api/health`.

## Environment files

The examples are in `server/.env.example` and `client/.env.example`. Put your local values in the matching `.env` files. These files are ignored by Git.

| Server setting | What it does |
| --- | --- |
| `MONGODB_URI` | MongoDB connection. Transactions need a replica set, which Compose sets up locally. |
| `REDIS_URL` | Redis connection for shared updates and jobs. |
| `JWT_SECRET` | Private random secret, at least 32 bytes. |
| `CORS_ORIGINS` | Allowed frontend origins. Update this if Vite uses a different port. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Optional local admin credentials. Both are required in production. |
| `DEMO_ALWAYS_RUNNING` | Set to `true` to run Demo even when no fans are watching. Defaults to `false`. |
| `OPENAI_API_KEY` | Used for chat moderation and Ask Match. |
| `GEMINI_API_KEY` | Used for AI commentary and innings summaries. Commentary has a factual fallback without a key. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Needed for browser push notifications. Keep the private key on the server. |

The client uses `VITE_API_BASE_URL` to reach the API. Never put passwords or provider keys in client environment variables.

If the default ports are busy, set `MONGO_HOST_PORT` and `REDIS_HOST_PORT` in the root `.env` used by Compose. Update the server connection URLs to match. If you change the API port, also update `VITE_API_BASE_URL`.

## Local test logins

For development, the server creates this admin account if no custom admin credentials are set.

- Email `admin@krikbuzz.local`
- Password `Admin@12345`

Use the login page to sign in as admin. If you set `ADMIN_EMAIL` and `ADMIN_PASSWORD`, use those values instead. Existing admin passwords are not reset on startup. Never use the default credentials in production.

For a fan account, choose Create Account on the registration page. There is no default fan login. You can use a local test email such as `fan@example.com` and a password of your choice.

## Try the app

1. Register as a fan and select **Try Demo** from Home.
2. Watch the shared India vs Australia score and ball feed.
3. Make a prediction before the over starts, open Chat or use Ask Match.
4. Check the match leaderboard after an over is scored.
5. Log in as admin to create a match, manage squads and control the simulator.

Demo is separate from the regular Matches lists. All viewers share the same simulation. By default it pauses after the configured idle period. Restart the backend after changing `DEMO_ALWAYS_RUNNING`.

## Feature status

| Feature | Status |
| --- | --- |
| Fan and admin login | Implemented and tested locally |
| Live scoreboard and delivery replay | Implemented and tested locally |
| Predictions and leaderboard | Implemented and tested locally |
| Fan chat and moderation | Implemented, provider responses tested with controlled inputs |
| AI commentary, Ask Match and innings summaries | Implemented, live provider quality and quotas still need checking |
| Offline scorecards and PWA | Implemented, local browser checks passed |
| Wicket push alerts and voice | Implemented, real device delivery and microphone input still need checking |
| Redis updates across servers | Tested locally, production capacity still needs measurement |
| AWS deployment | Planned |

## Tests

```powershell
npm --prefix server test
npm --prefix client test
npm run typecheck
npm run build
```

Use disposable local MongoDB and Redis instances for tests. The server test runner has safeguards against production and unapproved remote services. More details on browser checks and local load results are in [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md).

## AI usage log

AI tools helped with planning, debugging and reviewing implementation ideas during development.

| Tool | How it was used |
| --- | --- |
| ChatGPT / Codex | Architecture discussions, debugging, testing and code changes |
| Claude | Backend design and code review discussions |
| Gemini | Cricket scoring scenarios, simulator ideas and UI suggestions |

The application also uses AI at runtime for moderation, match questions, commentary and summaries. Provider keys stay on the backend. The generated output is checked against saved match data where applicable.

## Contributing

If you find a bug, include the steps to reproduce it and the error you saw. For a pull request, explain the change and run the checks above.

## License

No license has been specified yet. Ask the project owner before reusing or distributing the code.
