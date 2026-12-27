# Krikbuzz Live Architecture

## Overview

Krikbuzz Live has a React frontend and an Express backend. MongoDB stores the accounts, matches and deliveries. Redis helps backend instances share live updates and also handles queues, rate limits and short-lived caches. The backend runs the simulator and background workers too.

## Application diagram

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

This diagram shows the application components and the Redis scaling path. The live EC2 deployment currently runs one backend. Workers start with the backend process. The prediction worker checks MongoDB for overs that need scoring. Commentary, summaries and push notifications use BullMQ and Redis. Some internal calls, such as chat broadcasting, are left out of the diagram.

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

The `demo` public ID opens the current India vs Australia simulation. Everyone watching shares the same score, chat and predictions. The example local configuration allows the simulator to pause after a period with no viewers. The EC2 configuration sets `DEMO_ALWAYS_RUNNING=true`. When a Demo match finishes, `demo` points to the next match. Only a limited number of completed rounds are kept.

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

The API verifies JWTs and checks the user's current role in MongoDB. New signups get a fan account, and the server checks admin permissions before allowing changes. The API also validates input, limits requests and sets CORS and security headers. Provider keys, JWT secrets and push private keys stay on the server. The EC2 container trusts its local Caddy proxy. If a load balancer is added, the trusted proxy configuration must be reviewed.

## Live deployment on AWS

The live app is available at [krikbuzz--live.duckdns.org](https://krikbuzz--live.duckdns.org). It runs on one EC2 instance using Docker Compose. MongoDB is hosted separately in Atlas.

```mermaid
flowchart TD
  Browser[Fan or admin browser] -->|Hostname lookup| DNS[DuckDNS]
  Browser -->|HTTPS / WebSocket| Caddy
  DNS -.->|Resolves to public IP| Caddy
  subgraph EC2[AWS EC2 instance]
    subgraph Container[Docker container]
      Caddy[Caddy on ports 80 and 443]
      Static[Built React files]
      API[Node.js / Express API and socket hub]
      Workers[Simulator and background workers]
      Redis[(Local Redis)]
      Caddy --> Static
      Caddy -->|/api, /ws, /ws-io| API
      API <--> Workers
      API <--> Redis
      Workers <--> Redis
    end
    Data[(Docker volumes)]
    Redis --> Data
    Caddy -->|Certificates| Data
    API -->|Uploaded images| Data
  end
  API <--> Atlas[(MongoDB Atlas)]
  Workers <--> Atlas
  Workers --> AI[AI provider APIs]
  Workers --> Push[Browser push services]
  API --> AI
```

### How a request reaches the app

1. DuckDNS resolves the hostname to the EC2 public IP.
2. Caddy handles HTTPS and serves the built React app. It forwards API and socket traffic to Node.js on port 5000 inside the container.
3. The backend reads and writes match data in Atlas. Redis runs on the container's loopback interface for live distribution, caching and job queues.
4. The simulator saves deliveries before publishing updates. Background workers handle commentary, summaries and push notifications.

Compose exposes ports 80 and 443. SSH access should be restricted to the operator's IP. The API port, Redis and MongoDB do not need public inbound rules on EC2.

### Storage and configuration

The `app-data` volume holds Redis data, uploads and Caddy's certificate data. The `caddy-config` volume holds Caddy configuration state. Match records and accounts remain in Atlas when the container is rebuilt.

The server reads its settings from `deploy/.env`. Keep this file outside Git. It contains the Atlas connection string, JWT secret, admin settings and any AI or push credentials. Atlas must allow the EC2 outbound IP. If the EC2 public IP changes, update DNS and the Atlas access list.

See [deploy/README.md](deploy/README.md) for setup and rebuild commands. The container has a health check, and the public API can be checked at [/api/health](https://krikbuzz--live.duckdns.org/api/health).

### Scaling and limitations

The current deployment has one EC2 instance and one container. A host failure interrupts the app until it is restored. Redis and the workers share the instance's CPU and memory with the API.

The Redis adapter supports fan-out between backend instances. Scaling out would require a load balancer with WebSocket support, multiple app instances, shared Redis and shared storage for uploads. Simulator ownership is coordinated through MongoDB leases. Workers or Redis can move to separate services if measurements show resource pressure.

A local test delivered seven balls to 50 WebSocket clients across two Redis-backed hubs in one process with zero errors and 48 ms p95 latency. Separate tests exercised two backend processes. These results describe the local test environment.

See [README.md](README.md) for local setup and [PROJECT_PROGRESS.md](PROJECT_PROGRESS.md) for verification results.
