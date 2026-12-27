# Krikbuzz Live – Project Progress

This report follows the recorded Git commit dates. The checks under each date reflect the application at that point in development.

## 21 December 2026 – Getting the project running

Started with separate client and server folders. The client uses React, Vite, Redux Toolkit and RTK Query. The server uses Express, with routes, controllers and services kept in separate folders.

- Added environment examples and root commands for starting the apps.
- Connected MongoDB through Mongoose and set up Redis. Docker Compose provides local services and persistent volumes.
- Added Helmet, CORS handling, logging and JSON error responses.
- Built the initial theme switch and checked that the client could make an API request.
- Moved the frontend and backend to TypeScript with separate compiler settings.
- Added the User model, validation and the registration endpoint.

The initial checks covered builds, container health, the health endpoint, security headers and invalid requests. Local port overrides were needed because other services used the default ports on the development machine.

## 22 December 2026 – Authentication and match data

### Accounts and access

Added login and JWT verification. Signup creates a fan account and hashes the password with bcrypt. The API rejects a role supplied during public signup. Admin accounts are provisioned on the server.

The protected profile endpoint returns public account details. Authorization reads the current role from MongoDB, so a role change takes effect on the next protected request. The client stores the session in the browser tab, restores it through the profile endpoint and clears it on logout.

Local checks covered duplicate email addresses, incorrect passwords, expired tokens, deleted accounts and fan access to admin routes. The login and registration pages were checked in Chrome.

### Matches and scoring

Created Match and Innings models, then added Delivery and Prediction records. Matches store teams, squads, format, venue, start time and status. Innings hold the score and batting state.

The scoring code handles runs, wides, no-balls, byes, leg-byes, wickets and strike changes. Only legal deliveries count toward overs. The engine also tracks the target, remaining balls, free hits and innings completion.

Delivery persistence uses a MongoDB transaction to save the ball and updated score together. A match-scoped event ID makes retries safe, and sequence numbers keep the history ordered. The history endpoint accepts a `since` cursor and returns later balls in order.

Added match creation and listing, status filters and pagination. Admins can create matches. The simulator generates weighted cricket outcomes and rotates bowlers by over. Its ownership checks keep competing workers from saving the same tick.

Tests covered scoring edge cases, concurrent writes, duplicate requests, rollback and a 521-ball replay. MongoDB needs a replica set for these transactions.

## 23 December 2026 – Live connections and the match centre

### WebSocket updates

Added Socket.IO authentication, match rooms and live delivery events. A client joins the room for the selected match. The server sends a ball after it has been saved, and other matches stay isolated.

Added reconnect replay using the last received sequence. The server reads missed balls from MongoDB and holds live events while replay catches up. The client removes duplicates. Redis forwards events between backend instances.

The socket work also added connection limits and handling for interrupted connections. Local tests exercised room isolation, replay and two backend instances. Later work added the native JSON WebSocket contract at `/ws`; the web client uses Socket.IO at `/ws-io`.

### Browser pages and admin controls

Built the shared navigation, home page, match list, scoreboard and ball feed. The match page shows the current score, overs, run rate, players and recent deliveries. Live updates move the score as balls arrive.

Added the admin dashboard for creating matches, editing details, managing squads and starting, pausing, resuming or stopping simulation where supported. Player names and batting order lock once play starts. The server checks admin permissions for changes.

Chrome checks covered navigation, match switching, live scores and admin controls at different screen widths. Leaving a match closes its socket.

## 24 December 2026 – Predictions and fan chat

### Predictions and rankings

Added the prediction endpoint with three buckets, `0-5`, `6-10` and `11+`. A unique index prevents a fan from submitting twice for the same match, innings and over. The first delivery locks the over, including a wide or no-ball.

When an over ends, the server records its total and a scoring worker settles pending predictions. Exact picks earn 10 points, adjacent buckets earn 3 and other picks earn 0. Retrying settlement does not award points twice.

Added a match leaderboard with pagination and shared ranks for tied scores. A short Redis cache reduces repeated leaderboard reads. The client shows a fan's prediction and refreshes rankings as results arrive.

Tests covered late submissions, concurrent picks, early innings endings and scoring recovery. Browser checks used the local API to verify submission, locking and updated rankings.

### Match chat

Added chat storage and HTTP endpoints. The server takes the sender from the signed-in account, validates the text and saves the message before broadcasting it to the match room.

Added OpenAI moderation and a rolling limit of five messages per fan in ten seconds. Flagged messages return HTTP 422. If moderation is unavailable, the message is not saved or broadcast. Redis shares the rate limit across instances when configured.

The client can load older messages and recover history after reconnecting. It keeps an unsent draft when a request fails. Tests covered concurrent sends, moderation failures, rate limits and switching between matches. Provider responses were controlled during testing.

## 25 December 2026 – AI, offline access and alerts

### Commentary and Ask Match

Added background commentary processing so a slow provider cannot hold up a live ball. Commentary is checked against the saved delivery before it is shown. If Gemini is unavailable or not configured, the app can use a short factual line from the ball data.

Ask Match builds a snapshot of recorded match facts. Common questions can be answered directly. For other questions, the server can use OpenAI to select a supported fact and returns the stored value. Unsupported questions are declined.

Added innings summaries with three highlights. The summary worker uses saved innings data and stores the result before notifying viewers. BullMQ and Redis manage the background work and retries.

Tests used controlled AI responses to check invalid output, retries, duplicate events, recovery and match isolation. Live provider quality and quotas still need testing with deployment credentials.

### PWA and offline scorecards

Added the web app manifest, icons and production service worker. The worker caches the app shell and versioned static assets. API requests, writes and socket traffic stay outside that cache.

The client saves up to ten recently viewed public scorecards in IndexedDB. Offline users can read the saved score and recent deliveries. Chat, predictions and Ask Match require a connection. Offline actions are not queued for later.

Chrome checks covered the cached shell, offline navigation, reconnect refresh and update notices. Clearing site storage removes saved scorecards.

### Wicket alerts and voice

Added per-match push subscriptions. Fans choose whether to enable alerts, and the server stores the device preference. A wicket creates an alert record. The worker checks the saved dismissal and subscriptions before sending, removes expired devices and retries explicit temporary failures.

The client can request browser speech recognition after a click. Fans can edit the transcript before sending it to Ask Match. Playback starts on request and stops when cancelled or when the user leaves the page.

Browser tests covered permission denial, subscription changes, voice controls and unsupported browsers using controlled inputs. Real push delivery, microphone input and audible playback were not tested.

## 26 December 2026 – Follow-up fixes

Recorded fixes for prediction and summary behavior after the earlier integrations. The commit history contains the individual changes. The latest full local verification results are recorded under 27 December.

## 27 December 2026 – Local testing and hardening

### Reliability and security

The final local audit checked authentication, match management, scoring, replay, predictions, chat, AI, offline access and push controls together.

- Added shared authentication rate limits and startup validation for JWT settings and production CORS origins.
- Added explicit trusted-proxy configuration. Correct proxy settings matter for identifying clients behind a load balancer.
- Removed VAPID values from the tracked environment example. Previously committed keys should be rotated because Git history may still contain them.
- Added safeguards so tests use isolated databases and do not connect to production services by default.
- Fixed live commentary display and prevented stale scoreboard responses from replacing newer scores.
- Kept the simulator's schedule anchored during normal operation and started a fresh interval after an outage.
- Split client routes into smaller bundles. The initial JavaScript bundle went from about 531 KB to 374 KB before compression.

### Test results

The backend suite passed 99 tests and the frontend suite passed 12, with no failures or skips. Both TypeScript checks and production builds passed. Chrome checks covered fan and admin journeys, live chat, score updates, PWA behavior and voice controls.

The compiled backend started with production settings against an isolated local database. Health and admin authentication checks passed. Docker Compose configuration and local MongoDB and Redis health checks also passed.

A later frontend run passed 13 tests after adding coverage for excluding Demo fixtures from the regular match lists. A fresh local Chrome Incognito session passed the main fan and admin journeys.

### Local load checks

The WebSocket test used 50 native clients across two Redis-backed hubs in one process. Seven balls produced 350 expected receipts. All arrived with zero errors. Write-start-to-receipt latency was 26 ms p50 and 48 ms p95.

A scoreboard test sent 60 requests at concurrency 20. It recorded 375 requests per second, 33 ms p50, 73 ms p95 and zero errors. A separate test started two backend processes to check simulator restart and replay. These results describe the local environment.

## 27 December 2026 – AWS deployment

### Deployment

Deployed Krikbuzz Live to a single AWS EC2 instance. The app is available at [krikbuzz--live.duckdns.org](https://krikbuzz--live.duckdns.org).

Docker Compose runs the frontend, API, socket hub, Redis, simulator and background workers in one container. Caddy serves the frontend and handles HTTPS. MongoDB Atlas stores the application data separately. The deployment configuration and setup steps are in [deploy/README.md](deploy/README.md).

During setup, the API initially returned 502 because the backend could not connect to Atlas. Adding the EC2 IP to the Atlas access list allowed the connection. Startup then exposed an admin email conflict with an existing fan account. A separate admin email resolved that conflict.

### Live checks

- The homepage returned HTTP 200 over HTTPS.
- The health endpoint returned HTTP 200 with `{"status":"ok"}`.
- Docker reported the container as healthy.
- The evaluator admin login returned an admin role and a token. The existing admin account also matched its configured password hash in MongoDB.
- Browser screenshots were captured from the live home page, match centre, predictions, leaderboard and admin dashboard. The temporary fan used for screenshots was removed.

### Remaining checks and limits

The live health check confirms that the app is reachable. It does not verify every external provider or establish production load capacity. Real-device push delivery, microphone input and sustained AI provider usage still need separate checks.

The deployment uses one EC2 instance and has no automatic failover. The simulator continues running without viewers, using the instance and database resources.

See [README.md](README.md) for setup and [ARCHITECTURE.md](ARCHITECTURE.md) for the deployed system design.
