# Krikbuzz Live Architecture

## Overview

Krikbuzz Live has a React frontend and an Express backend. MongoDB stores the accounts, matches and deliveries. Redis helps backend instances share live updates and also handles queues, rate limits and short-lived caches. The backend runs the simulator and background workers too.

## System diagram

```mermaid
flowchart TD
  Fan[Fan or admin browser] -->|HTTP /api| API[Express API]
  Fan <-->|Socket.IO /ws-io| Hub[Socket hub]
  Native[Native WebSocket client] <-->|/ws with matchId and since| Hub
  subgraph Backend[Backend instance]
    API
    Hub
    Sim[Shared simulator]
    Scoring[Prediction scoring worker]
    Jobs[BullMQ AI and push workers]
  end
  API --> DB[(MongoDB replica set)]
  Sim -->|Transaction: ball and score| DB
  Sim -->|Committed ball| Hub
  Hub <-->|Room updates and pub/sub| Redis[(Redis)]
  API <-->|Cache and rate limits| Redis
  Jobs <-->|BullMQ jobs| Redis
  Jobs <-->|Read and save results| DB
  Scoring <-->|Read pending overs and save points| DB
  Jobs -->|Commentary and summaries| Gemini[Gemini API]
  API -->|Moderation and Ask Match| OpenAI[OpenAI API]
  Jobs -->|Wicket push| Push[Browser push service]
  Other[Other backend instances] <-->|Pub/sub| Redis
  Other <-->|HTTP and replay reads| DB
```

The diagram shows one backend instance. If we run more instances, they run the same application. Workers start with the backend process. The prediction worker checks MongoDB for overs that need scoring. Commentary, summaries and push notifications use BullMQ and Redis. Some internal calls are left out of the diagram, such as how the API sends saved chat messages to the socket hub.

## Data model

Documents in MongoDB are linked using object IDs. Matches also have a public ID. For Demo, the public ID is `demo`. The API can look up a match using either its public ID or its MongoDB ID.

| Collection / model | Main data and relationships |
| --- | --- |
| User | Email, name, password hash and role. Passwords are never returned in public profiles. |
| Match | Public ID, teams and embedded squads, format, venue, status, current innings and delivery sequence counter. |
| Innings | Match reference, innings number, batting side, totals, extras, batter positions and status. Unique per match and innings number. |
| Delivery | Match and innings references, sequence, batter, bowler, runs, extras and dismissal details. Unique match/sequence and match/event ID indexes prevent duplicate records. |
| Prediction | User and match references, innings, over, bucket, points and status. Unique per user, match, innings and over. |
| OverResult | Match and innings references, over, actual runs and bucket. Used to settle predictions once an over ends. |
| Chat | Match and user references, text and timestamps. Indexed by match and creation time. |
| Commentary | Match and delivery references, delivery sequence, text and processing status. One record per match and sequence. |
| InningsSummary | Match and innings number, summary, highlights and processing status. Unique per match and innings. |
| PushSubscription | User reference, browser subscription and per-match preferences. |
| WicketAlert | Match and delivery sequence, expiry and processing state for push delivery. |

The `match_simulations` collection records which worker owns a simulation. That ownership expires unless it is renewed. Before saving a ball, the worker checks that it still owns the simulation, which helps prevent two workers from saving the same tick.

```mermaid
erDiagram
  MATCH ||--o{ INNINGS : contains
  MATCH ||--o{ DELIVERY : records
  INNINGS ||--o{ DELIVERY : contains
  USER ||--o{ PREDICTION : submits
  MATCH ||--o{ PREDICTION : receives
  MATCH ||--o{ OVER_RESULT : settles
  USER ||--o{ CHAT : sends
  MATCH ||--o{ CHAT : contains
  DELIVERY ||--o| COMMENTARY : describes
  MATCH ||--o{ INNINGS_SUMMARY : has
  USER ||--o{ PUSH_SUBSCRIPTION : owns
  MATCH ||--o{ WICKET_ALERT : triggers
```

## Delivery and reconnect flow

1. The simulator or another authorized delivery producer submits a ball.
2. A MongoDB transaction assigns the next sequence number and saves the delivery and score together. If the same event is retried with its original ID, the server returns the existing result.
3. After commit, the server publishes the update to the match room. Redis forwards updates to other backend instances.
4. When a client reconnects, it sends the last sequence number it received. The server sends the missing balls in order and then resumes live updates. The client ignores duplicates.
5. Background processing handles prediction settlement, commentary, innings summaries and wicket alerts without making the live score wait for an AI response.

The web app uses Socket.IO at `/ws-io`. Native clients can use `/ws?matchId=<id>&since=<seq>`. Delivery history is also available through `GET /api/matches/:id/balls?since=<seq>`.

## Shared Demo

The `demo` public ID opens the current India vs Australia simulation. Everyone watching shares the same score, chat and predictions. By default, the simulator pauses after a period with no viewers. Set `DEMO_ALWAYS_RUNNING=true` to keep it running. When a Demo match finishes, `demo` points to the next match. Only a limited number of completed rounds are kept.

## Design trade-offs

| Decision | Benefit | Cost or limit |
| --- | --- | --- |
| MongoDB transactions | Score and delivery stay consistent during concurrent writes. | Requires a replica set and adds write contention on a busy match. |
| Redis pub/sub | Multiple backend instances can fan out to the same match. | Pub/sub is not durable. Persisted deliveries and replay repair gaps after interruptions. |
| Socket.IO plus native WebSockets | The UI gets room and reconnect support while the native endpoint supports the JSON contract. | Two transports need separate compatibility and reliability tests. |
| Background jobs | Slow AI and push providers do not block live scoring. | Results can arrive later or fail. Provider quotas and retries need monitoring. |
| Shared simulator with leases | Multiple instances can safely coordinate one match. | Database interruptions can delay ticks. Continuous simulation consumes storage and compute even without viewers. |
| Browser offline cache | Previously viewed public scorecards remain available without a connection. | Live data may be stale. Chat and predictions require a connection. |
| Grounded AI answers | The server selects verified facts and checks commentary against stored data. | Unsupported questions may be declined. AI quality and availability depend on providers. |

## Security boundaries

The API verifies JWTs and checks the user's current role in MongoDB. New signups get a fan account, and the server checks admin permissions before allowing changes. The API also validates input, limits requests and sets CORS and security headers. Provider keys, JWT secrets and push private keys stay on the server. If we deploy behind a load balancer, we need to configure which proxies we trust.

## Deployment and scaling

We plan to deploy on AWS. The hosting services and final setup are still undecided. For local development, Docker Compose starts MongoDB and Redis. The deployed app will need persistent storage, MongoDB transactions, Redis, HTTPS and WebSocket support. Secrets, allowed origins and trusted proxies will also need to be configured.

A local test delivered seven balls to 50 WebSocket clients across two Redis-backed hubs in one process with zero errors and 48 ms p95 latency. Separate tests exercised two backend processes.

See [README.md](README.md) for local setup and [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md) for verification results and remaining deployment checks.
