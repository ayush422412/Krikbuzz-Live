# Krikbuzz Live

**Every Ball. Every Roar. Live.**

Krikbuzz Live is a real-time, full-stack cricket platform that brings fans closer to the game. Follow live scoreboards, explore ball-by-ball commentary, make over predictions, chat with fellow fans, and discover AI-powered match insights.

With WebSocket-powered updates, a continuously running match simulator, and a mobile-first interface, Krikbuzz Live delivers an immersive cricket experience from anywhere.

**Live app:** [krikbuzz--live.duckdns.org](https://krikbuzz--live.duckdns.org)

## Admin login

Use the [live app](https://krikbuzz--live.duckdns.org) login page.

| Field | Value |
| --- | --- |
| Email | `admin@krikbuzz.example` |
| Password | `Cricket!River82Mango` |

## Screenshots

### Home

![Krikbuzz Live home page](screenshots/home.png)

### Live match centre

![India vs Australia live scoreboard, player figures and ball feed](screenshots/live-match.png)

### Over predictions

![The next-over prediction form](screenshots/predictions.png)

### Fan leaderboard

![All-time fan rankings](screenshots/leaderboard.png)

### Admin dashboard

![Admin match management dashboard](screenshots/admin.png)

## What you can do

- Follow the scoreboard, ball feed and individual batting and bowling figures.
- Predict the next over's runs and see points update on the leaderboard.
- Chat with other fans in the same match and ask questions using **Ask the match**.
- Read short ball commentary and innings summaries.
- Enable wicket notifications, use voice questions and view cached scorecards offline.
- Use the admin dashboard to manage matches, teams, players and the simulator.

### Try Demo

Select **Try Demo** on the home page to open the shared India vs Australia simulation. The simulator generates deliveries at roughly three-second intervals. Everyone viewing Demo follows the same match, with its own chat, predictions and leaderboard. Demo is kept separate from the regular match lists.

## Built with

| Part | Tools |
| --- | --- |
| Frontend | React, TypeScript, Vite, Redux Toolkit, RTK Query, Tailwind CSS |
| Backend | Node.js, Express, TypeScript, Mongoose |
| Data | MongoDB and Redis |
| Live updates | Socket.IO and WebSockets |
| Background jobs | BullMQ |
| AI services | OpenAI and Gemini |
| Deployment | Docker Compose, Caddy, AWS EC2 and MongoDB Atlas |

## Run locally

Install Node.js 24, npm and Docker with Compose first. Run the following from the project folder.

```powershell
npm --prefix server ci
npm --prefix client ci
Copy-Item server/.env.example server/.env
Copy-Item client/.env.example client/.env
docker compose up -d --wait
```

The copy commands are for a fresh setup. Keep your existing environment files if you already have them.

Generate a JWT secret and put the result in `server/.env` as `JWT_SECRET`.

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

For the default Compose ports, set `MONGODB_URI=mongodb://localhost:27017/krikbuzz_live?directConnection=true` and `REDIS_URL=redis://localhost:6379` in `server/.env`. Check that `CORS_ORIGINS` includes the frontend address. The Compose file starts a local MongoDB replica set and Redis.

Start the backend in one terminal.

```powershell
npm run server
```

Start the frontend in another terminal.

```powershell
npm run client
```

Open the address printed by Vite, usually [http://localhost:5173](http://localhost:5173). The API health endpoint is [http://localhost:5000/api/health](http://localhost:5000/api/health).

## Configuration

Keep server secrets in `server/.env` locally or `deploy/.env` on EC2. These files are ignored by Git.

| Setting | Purpose |
| --- | --- |
| `MONGODB_URI` | Database connection string |
| `REDIS_URL` | Redis connection for live updates and jobs |
| `JWT_SECRET` | Private random signing secret |
| `CORS_ORIGINS` | Allowed frontend origins |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Credentials for the configured admin at startup |
| `DEMO_ALWAYS_RUNNING` | Keeps the shared simulator running when enabled |
| `OPENAI_API_KEY` | Enables AI chat moderation and Ask Match |
| `GEMINI_API_KEY` | Enables AI commentary and innings summaries |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web push configuration |

The frontend uses `VITE_API_BASE_URL` from `client/.env`. Never put private keys in frontend variables. Admin passwords already stored in MongoDB do not change when the environment file changes.

## Testing

```powershell
npm --prefix server test
npm --prefix client test
npm run typecheck
npm run build
```

Run tests against disposable local MongoDB and Redis instances. See [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md) for the testing history and known limitations.

## Deployment

The live app runs on one EC2 instance. Docker runs the frontend, API, Redis and background workers together. MongoDB is hosted in Atlas, and Caddy handles HTTPS.

The [deployment guide](deploy/README.md) covers the environment file, DNS, Atlas network access and container commands. The [architecture guide](ARCHITECTURE.md) explains the data model and trade-offs.

## Feature status

| Feature | Status |
| --- | --- |
| Authentication and roles | Implemented; live admin login verified |
| Live scoring and reconnect replay | Implemented |
| Predictions and leaderboard | Implemented |
| Chat and moderation | Implemented; AI moderation depends on provider access |
| Commentary, Ask Match and summaries | Implemented; AI output depends on provider availability |
| PWA and offline scorecard | Implemented |
| Wicket push and voice questions | Implemented; require browser permissions and configuration |
| AWS deployment | Live on EC2; homepage and health endpoint verified |
| Redis fan-out | Implemented; single EC2 deployment has no server failover |

## AI usage

AI tools helped during development with planning, debugging and reviewing code.

| Tool | Use |
| --- | --- |
| ChatGPT / Codex | Architecture, code changes, debugging and tests |
| Claude | Backend design and code review discussions |
| Gemini | Cricket scoring scenarios, simulator ideas and UI suggestions |

At runtime, the app uses saved match data for questions, commentary and summaries. Commentary has a factual fallback when Gemini is unavailable. Provider keys stay on the server.

## Contributing

For a bug report, include the steps to reproduce it and the error message. For a pull request, describe the change and run the relevant tests.

## License

No license has been specified. Ask the project owner before reusing or distributing the code.
