# 🏏 Krikbuzz Live

**A real-time, full-stack cricket platform with live scoring, fan engagement and AI-powered match insights.**

🔗 **Live application:** [krikbuzz--live.duckdns.org](https://krikbuzz--live.duckdns.org/)

---

## 📑 Contents

1. [Overview](#overview)
2. [Evaluator Quick Start](#evaluator-quick-start)
3. [Key Features](#key-features)
4. [Screenshots](#screenshots)
5. [Tech Stack](#tech-stack)
6. [Local Setup](#local-setup)
7. [Configuration](#configuration)
8. [Testing](#testing)
9. [Deployment](#deployment)
10. [Feature Status](#feature-status)
11. [AI Usage](#ai-usage)
12. [Contributing and License](#contributing-and-license)

---

<a id="overview"></a>
## 📌 Overview

Krikbuzz Live brings match-day activity into one mobile-first cricket centre. Fans can follow deliveries as they happen, predict over totals, discuss the match and ask questions grounded in the scorecard.

- Live scoreboards and ball-by-ball commentary
- Real-time updates over WebSockets with replay after reconnecting
- A shared cricket simulator that loops through demo matches
- Over predictions, fan chat and leaderboard rankings
- AI-assisted commentary, match questions and moderation
- Installable web app with cached scorecards for offline viewing

---

<a id="evaluator-quick-start"></a>
## 🚀 Evaluator Quick Start

### 1. Register as a fan

1. Open the [registration page](https://krikbuzz--live.duckdns.org/signup).
2. Create a fan account with your name, email and password.

### 2. Log in

1. Open the [login page](https://krikbuzz--live.duckdns.org/login).
2. Sign in with your registered email and password.

### 3. Try the demo

1. Select **Try demo** on the home page.
2. Follow the simulated India vs Australia match. A delivery is generated roughly every 3 seconds.
3. Try over predictions, match chat and **Ask the match**.
4. Open the leaderboard to see fan rankings.

> Demo viewers share the same live match, chat, predictions and leaderboard. Demo is separate from the regular match lists.

### Admin access

Sign in on the [live application's login page](https://krikbuzz--live.duckdns.org/login).

| Field | Value |
| --- | --- |
| Email | `admin@krikbuzz.example` |
| Password | `Cricket!River82Mango` |

The admin dashboard manages matches, teams, players and the simulator.

---

<a id="key-features"></a>
## ✨ Key Features

### Live match centre

- Live scoreboard, delivery feed and individual batting and bowling figures
- WebSocket updates with sequence-based replay after reconnecting
- Ball commentary and innings summaries
- Shared demo simulation with a new delivery approximately every 2.8 seconds

### Fan engagement

- Next-over run predictions with points and leaderboard rankings
- Match-specific fan chat with moderation
- **Ask the match** for questions about recorded match facts
- Voice questions and spoken answers in supported browsers

### Progressive Web App

- Install Krikbuzz on supported browsers
- Wicket push notifications with permission and configuration
- Offline viewing of previously cached scorecards

### Administration

- Authentication and role-based access
- Match, team and player management
- Admin-only simulator controls

### API and real-time endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Service health |
| POST | `/api/auth/signup` | Create a fan account |
| POST | `/api/auth/login` | Sign in and receive a bearer token |
| GET | `/api/matches` | List matches |
| GET | `/api/matches/:id/balls?since=<seq>` | Read deliveries after a sequence |
| WebSocket | `/ws?matchId=<id>&since=<seq>` | Replay and receive live balls |
| POST | `/api/matches/:id/predictions` | Submit an over prediction |
| GET | `/api/matches/:id/leaderboard` | Read match rankings |
| POST | `/api/matches/:id/chat` | Send a moderated chat message |
| POST | `/api/matches/:id/ask` | Ask a match question |
| POST | `/api/matches/:id/simulate` | Control simulation as an admin |

The demo public ID is `demo`. Predictions accept `innings`, `over` and a `bucket` of `0-5`, `6-10` or `11+`. Chat accepts `text`, and Ask the match accepts `question`.

---

<a id="screenshots"></a>
## 📸 Screenshots

### Home

![Krikbuzz Live home page](screenshots/home.png)

### Live Match Centre

![Live scoreboard, player figures and ball feed](screenshots/live-match.png)

### Over Predictions

![Next-over prediction form](screenshots/predictions.png)

### Fan Leaderboard

![All-time fan rankings](screenshots/leaderboard.png)

### Admin Dashboard

![Admin match management dashboard](screenshots/admin.png)

---

<a id="tech-stack"></a>
## 🛠 Tech Stack

| Layer | Technologies |
| --- | --- |
| Frontend | React, TypeScript, Vite, Redux Toolkit, RTK Query, Tailwind CSS |
| Backend | Node.js, Express, TypeScript, Mongoose |
| Data | MongoDB, Redis |
| Real-time | Socket.IO, native WebSockets |
| Background jobs | BullMQ |
| AI services | OpenAI, Gemini |
| Deployment | Docker Compose, Caddy, AWS EC2, MongoDB Atlas |

---

<a id="local-setup"></a>
## 💻 Local Setup

### Prerequisites

- Node.js 24 and npm
- Docker with Compose

### 1. Install dependencies and start services

Run from the project folder in PowerShell.

```powershell
npm --prefix server ci
npm --prefix client ci
Copy-Item server/.env.example server/.env
Copy-Item client/.env.example client/.env
docker compose up -d --wait
```

Copy the environment files only on a fresh setup. Keep existing files when already configured. Compose starts a local MongoDB replica set and Redis.

### 2. Configure `server/.env`

Generate a JWT secret and set `JWT_SECRET` to the result.

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

For the default Compose ports, use these values in `server/.env`.

```env
MONGODB_URI=mongodb://localhost:27017/krikbuzz_live?directConnection=true
REDIS_URL=redis://localhost:6379
CORS_ORIGINS=http://localhost:5173
```

Set `VITE_API_BASE_URL=http://localhost:5000/api` in `client/.env`. Set `DEMO_ALWAYS_RUNNING=true` on the server for continuous local simulation.

### 3. Run the application

Start the backend in one terminal.

```powershell
npm run server
```

Start the frontend in another terminal.

```powershell
npm run client
```

- **Frontend** — Open the address printed by Vite, usually [http://localhost:5173](http://localhost:5173).
- **API health** — [http://localhost:5000/api/health](http://localhost:5000/api/health)

---

<a id="configuration"></a>
## ⚙ Configuration

| Setting | Purpose |
| --- | --- |
| `MONGODB_URI` | Database connection string |
| `REDIS_URL` | Live updates, queues and caching |
| `JWT_SECRET` | Private random signing secret |
| `CORS_ORIGINS` | Allowed frontend origins |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Admin credentials configured at startup |
| `DEMO_ALWAYS_RUNNING` | Keep the shared simulator running without viewers |
| `DEMO_DELIVERY_INTERVAL_MS` | Delay between simulated deliveries |
| `OPENAI_API_KEY` | Chat moderation and Ask the match |
| `GEMINI_API_KEY` | AI commentary and innings summaries |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web push configuration |

- Use `server/.env` locally or `deploy/.env` on EC2. Both are ignored by Git.
- Keep private keys on the server. Frontend settings use `client/.env`.
- Changing the environment file does not reset an admin password already stored in MongoDB.
- Without `DEMO_ALWAYS_RUNNING=true`, the simulator can pause when no viewers are active.

---

<a id="testing"></a>
## 🧪 Testing

```powershell
npm --prefix server test
npm --prefix client test
npm run typecheck
npm run build
```

Run tests against disposable local MongoDB and Redis instances. See [Project Progress](PROJECT_PROGRESS.md) for verification history and limitations.

---

<a id="deployment"></a>
## ☁ Deployment

- Hosted on a single AWS EC2 instance
- Docker runs the frontend, API, Redis and background workers
- MongoDB is hosted on Atlas
- Caddy handles HTTPS

After configuring `deploy/.env`, build and check the deployment from the project directory.

```bash
sudo docker compose -f deploy/compose.yml up -d --build
sudo docker compose -f deploy/compose.yml ps
curl https://YOUR_DOMAIN/api/health
```

**Further reading**

- [Deployment guide](deploy/README.md) — environment settings, DNS and Atlas access
- [Architecture guide](ARCHITECTURE.md) — diagrams, data model and trade-offs

---

<a id="feature-status"></a>
## ✅ Feature Status

| Feature | Status | Notes |
| --- | --- | --- |
| Authentication and roles | ✅ Implemented | Fan and admin access |
| Live scoring and reconnect replay | ✅ Implemented | Persisted deliveries |
| Predictions and leaderboard | ✅ Implemented | Match and global rankings |
| Chat and moderation | ✅ Implemented | AI moderation requires provider access |
| Commentary, Ask the match, summaries | ✅ Implemented | AI output depends on provider availability |
| PWA and offline scorecard | ✅ Implemented | Previously cached scorecards |
| Wicket push and voice questions | ✅ Implemented | Require browser permissions and configuration |
| AWS deployment | ✅ Live | Single EC2 instance |
| Redis fan-out | ✅ Implemented | Single EC2 deployment has no server failover |

---

<a id="ai-usage"></a>
## 🤖 AI Usage

### During development

| Tool | Used for |
| --- | --- |
| ChatGPT / Codex | Architecture, code changes, debugging and tests |
| Claude | Backend design and code review discussions |
| Gemini | Cricket scoring scenarios, simulator ideas and UI suggestions |

### At runtime

- Questions, commentary and summaries use saved match data.
- Commentary has a factual fallback when Gemini is unavailable.
- Provider keys stay on the server.

---

<a id="contributing-and-license"></a>
## 🤝 Contributing and License

- **Bug reports** — Include reproduction steps and the error message.
- **Pull requests** — Describe the change and run the relevant tests.
- **License** — No license has been specified. Ask the project owner before reusing or distributing the code.
