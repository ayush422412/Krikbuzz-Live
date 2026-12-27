# Krikbuzz Live

## Phase 11 – Application testing and hardening

Status: completed for local verification. Deployment checks remain for the target environment.

The local audit covers the API, scoring, shared Demo, sockets, predictions, chat, AI, offline access and browser journeys. The existing routes and delivery contracts remain in place.

### Verification

- Final backend suite passed 99 tests and the frontend suite passed 12 tests. Both had zero failures and zero skips. Backend duration was about 55.9 seconds.
- Both TypeScript checks and production builds passed.
- Chrome checks cover the fan and admin journeys, live chat, score updates without a request per ball, AI and voice controls at mobile and desktop widths, and the production PWA shell and offline scorecard.
- The compiled backend was started with production settings against an isolated local database. Health and admin authentication were checked. Docker Compose configuration and the local MongoDB and Redis health checks passed.
- The API journey uses a mocked moderation provider. The AI and push suites use controlled providers. Real provider quotas, actual push delivery, microphone input and audible playback still need verification in the deployed environment.

### Security and reliability changes

- Removed VAPID values from the tracked environment example. Any key previously committed should be rotated because old Git history may retain it.
- Added shared login and authentication request limits. Successful logins release the account failure slot. Configure trusted proxy addresses explicitly when deploying behind a reverse proxy.
- Startup validates JWT configuration and production CORS origins. Configured Redis is ready before the server accepts requests.
- Test runs reject production mode and remote database or Redis URLs without explicit disposable-service opt-in. Test databases use unique names and are removed after the run.
- Fixed live commentary display and kept scorecard updates on the socket path between reconnects and innings boundaries. Stale scoreboard responses cannot replace a newer score.
- Anchored simulator scheduling to the previous due time during normal operation. After an outage, the next interval starts fresh. A regression test covers both cases.

### Performance and load

- Route loading reduced the initial JavaScript bundle from approximately 531 KB to 374 KB before compression.
- Local fan-out used 50 native WebSocket clients across two Redis-backed hubs and seven live deliveries. All 350 deliveries arrived with no errors. The final run recorded 26 ms p50, 48 ms p95 and 48 ms maximum from write start to receipt.
- A bounded local scoreboard read test sent 60 requests at concurrency 20 in 160 ms. It recorded 375 requests per second, zero errors, 33 ms p50, 73 ms p95 and 84 ms maximum.
- A separate test starts two backend processes and checks simulation, restart and replay. The fan-out timing test uses two hubs in one process on the same machine.
- An earlier run with all test files concurrent exceeded the simulator timing assertion. The suite now runs two files concurrently, and the simulator keeps its normal cadence anchored to the scheduled time. The final run passed the unchanged timing assertion.

### Deployment limits

- No production deployment or public link was tested. No 100,000-client capacity test was run. At that scale, socket connection memory, network egress, Redis fan-out and database write contention need measurement on the intended infrastructure.
- Compose configures local MongoDB and Redis, and their startup was verified. There is no application Docker image configured in this repository.
- Demo pauses after the configured idle period by default. Set `DEMO_ALWAYS_RUNNING=true` if the deployment must keep generating balls without viewers.
- Production requires a replica set for MongoDB transactions, persistent storage, Redis, HTTPS for PWA and push, correct CORS and proxy settings, and private admin and JWT credentials.
- Rate limiting by client address depends on the configured proxy allowlist. A shared untrusted proxy will share one address limit until configured.

## Phase 10 – Installable app and offline access

**Prompts 4 and 5 – Wicket controls, voice and integration checks completed together**

- WicketAlerts checks the signed-in fan’s match preference and browser permission. Only the subscribe button requests permission. The server confirms changes before the UI shows success. Opting out leaves other matches alone. The worker tags alerts by match and sequence and focuses or opens the corresponding match on click.
- VoiceControls uses one-shot browser recognition after a click. Fans can edit the transcript before submitting through the existing Ask endpoint. Playback starts only on request. Cancelling or leaving stops active speech. The app stores no audio. Browser speech services may process audio remotely. Text input remains available without voice support.
- All five prompts are implemented. Backend and frontend type checks and production builds passed. All 86 backend and 10 frontend tests passed, including authentication, match management, live updates, predictions, rankings, chat, AI and offline checks. Separate Vite caches prevent Windows test lock conflicts.
- Four isolated Chrome sessions verified the same Demo wicket and distinct preferences. Two subscribed fans had one accepted send each through a controlled provider. The opted-out fan and the other-match subscriber had none. VAPID request construction, retries, expired devices and rollback were exercised. The tracked server template already contains blank VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT entries.
- Chrome checks at 360 and 1280 pixels covered simulated permission denial, failed and successful opt-in, opt-out, transcript editing, playback, cancellation, navigation and unsupported browsers. The production PWA check passed for shell caching, fallback, update detection, private API exclusion and offline Demo refresh. Worker tests simulated notification display and click routing.
- No external pushes, native OS installation, real microphone input or audible playback were tested. Push and speech depend on browser support and user permission. Production needs HTTPS and configured VAPID credentials.

**Prompt 3 – Wicket alert backend implemented**

- Configure REDIS_URL, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT (mailto contact or HTTPS URL) on the server. GET /api/push/config returns publicKey or null. Missing configuration disables sending and new subscriptions. The private key stays on the server.
- Fans POST { matchId, subscription } to /api/push/subscribe. The subscription contains endpoint and keys (p256dh and auth). POST /api/push/status accepts endpoint and matchId. DELETE /api/push/subscribe takes endpoint and optionally matchId to remove one preference or the device. PushSubscription has a unique endpoint, a server-verified owner and indexed match preferences. Only supported browser push hosts are accepted.
- A wicket saves a five-minute WicketAlert record in the delivery transaction. After commit the BullMQ worker uses match ID and sequence as its job ID. A recovery scan picks up missed enqueues. The worker checks persisted dismissal details and current fan preferences. It claims each device before sending, removes expired devices on 404/410 and retries explicit 429 or server rejections up to three total attempts. Ambiguous timeouts or crashes after a claim may lose an alert because the worker avoids resending it.
- Backend typecheck, build and 86 tests passed. tests/push.test.ts used isolated MongoDB, Redis, real VAPID request generation and controlled provider responses. It covered access, duplicate and invalid devices, opt-out, rollback, non-wickets, duplicate processing, retries, expiry, shutdown and missing configuration. No external push was sent.

**Prompt 2 – Offline scorecards implemented**

- Successful scoreboard reads save up to ten public scorecards in IndexedDB, keyed by public ID or MongoDB ID. Demo uses demo. The offline page reuses Scoreboard with the last successful timestamp, recent balls, teams and squads. Public uploaded WebP images get small local thumbnails when available. External logo URLs are excluded to avoid storing credentials or contacting third parties.
- Offline navigation opens the saved match or list from the cached shell. Only public data is available. Chat, Ask, predictions and all other mutations are unavailable and never queued. Reconnecting refreshes the selected match before leaving the stale view. Failed refreshes can be retried.
- Updated App, AppStatus, MatchCentre, the worker and RTK Query services. Added pages/Offline.tsx and services/scorecards.ts. TypeScript and production build passed. Nine frontend tests passed including blocked writes and unavailable storage. Chrome checked failed navigation, Demo and internal ID lookup, stale timestamps, refresh, private field exclusion, empty and corrupt records. The AI and Socket.IO fixture passed at 360 and 1280 pixels.
- Browser checks used controlled responses and network failures. Physical devices and image availability across external hosts were not tested. Clearing site storage removes saved scores.

**Prompt 1 – PWA setup implemented**

- The production Vite build generates sw.js from src/worker.ts. The root-scoped manifest opens / in standalone mode. Local PNG icons use the header’s cricket ball and green background.
- The worker caches only the shell, offline page, manifest, icons and versioned build assets. App navigations use the network first. Failed navigations show offline.html. API calls, authenticated requests, writes and Socket.IO traffic stay outside the cache.
- AppStatus shows connectivity, browser-supported installation and waiting updates. A user can activate an update and reload. The worker checks hourly while online and deletes only obsolete Krikbuzz shell caches.
- TypeScript, build and all seven frontend tests passed. With CHROME_PATH set, node tests/pwa.browser.ts verified the built manifest, icon sizes, registration, login route, cache, API bypass, simulated dismissal, offline fallback and update notice. The Socket.IO browser fixture passed at 360 and 1280 pixels.
- Deploy at the site root over HTTPS or localhost with SPA rewrites and real static files served directly. Installation depends on browser support. Native installation on physical devices remains unverified.

## Phase 9 – AI match features

**Prompt 5 – Integration verified. All five prompts implemented.**

- Extended server/tests/commentary.test.ts to use separate fan accounts on two Socket.IO servers. Both received the same six Demo balls and five valid calls. The deliberately failed call stayed out of history. Both fans retrieved the same score and summary. A different match received no Demo events.
- Backend and frontend type checks and builds passed. All 85 backend tests and seven frontend tests passed, covering authentication, scoring, match APIs, predictions, chat, replay, grounding, retries and worker recovery. The AI test files also passed a separate strict TypeScript check.
- Added client/tests/ai.browser.ts, ai.html and ai.fixture.tsx. With CHROME_PATH set, run node tests/ai.browser.ts from client. Headless Chrome passed at 360 and 1280 pixels with controlled HTTP responses and a local Socket.IO server. Checks covered delayed commentary, duplicates, summary refresh, Ask submission, keyboard focus, reconnect, match changes and horizontal overflow.
- OpenAI requests use server-side OPENAI_API_KEY. OPENAI_COMMENTARY_MODEL, OPENAI_ASK_MODEL and OPENAI_SUMMARY_MODEL are optional. The current Git snapshot and client bundle scan found no OpenAI key pattern. Tests used controlled provider responses. Live model quality, production credentials and physical devices remain unverified.

**Prompt 4 – Match centre AI integration implemented**

- MatchCentre and MatchAI show suggested questions, API answers and completed innings with three highlights. The RTK Query endpoints in aiApi.ts read match details, summaries and paginated commentary, and POST only the question to Ask.
- BallFeed matches commentary to the match ID and ball sequence. useLiveMatch uses the existing socket for commentary:update and innings:summary. Replay completion refreshes persisted commentary and unresolved summaries. Earlier commentary gaps are checked because workers can finish out of order.
- TypeScript, production build and seven frontend tests passed. tests/ai.test.ts covers match isolation, deduplication, paged recovery, targeted summary refresh, Ask requests, safe errors and rendered feed and summary markup using controlled responses. Browser interaction, viewport checks and live provider testing remain unverified.

**Prompt 3 – Innings summaries implemented**

- Delivery persistence writes a pending InningsSummary in the final ball transaction. A unique matchId and innings index prevents duplicates. The existing commentary worker recovers pending summaries on restart, uses a deterministic BullMQ job ID and retries up to three times.
- The innings summary service checks runs, wickets and legal balls against persisted deliveries. OpenAI chooses an overview and three distinct highlights from server-calculated facts. The model defaults to gpt-4.1-mini and can be changed with OPENAI_SUMMARY_MODEL.
- The summary controller and match router expose GET /api/matches/:id/innings/:innings/summary. Pending and failed records return their status. Completed records include summary and highlights. Socket.IO sends innings:summary with matchId, innings and completed status after saving.
- Backend typecheck, build and 85 tests passed. The commentary integration test covers incomplete innings, duplicate completion, worker restart, provider failure, duplicate highlight rejection, persisted results and two-server room isolation. Provider responses were controlled. Existing completed innings are not backfilled. Without Redis or OPENAI_API_KEY new jobs remain pending.

**Prompt 2 – Ask the Match implemented**

- Authenticated users can POST a question of up to 400 characters to `/api/matches/:id/ask`. The response contains only `answer`. The shared rate limiter allows 10 requests per user per minute across matches.
- The controller and match routes use `askMatch.ts` and `matchContext.ts`. The scoreboard service reads a MongoDB snapshot for scores, players, recent balls and chase figures. The delivery repository aggregates leading batters only for relevant questions.
- Commentary and Ask share `structuredAI.ts`. OpenAI selects one verified fact by key. The server supplies all wording and numbers. Missing or invalid claims get a refusal. Provider outages return 503. Set OPENAI_API_KEY on the server and optionally OPENAI_ASK_MODEL.
- Backend typecheck, build and all 85 tests passed, including ask and chat tests. AI responses were controlled in tests. Live provider accuracy remains unverified. Questions requiring several facts or unavailable statistics may be declined.

**Prompt 1 – Asynchronous ball commentary implemented**

- Each new delivery and its pending `Commentary` record commit together. The record references the delivery and has a unique index on matchId and deliverySeq. A rolled-back delivery creates no work. Older deliveries are not backfilled.
- `commentaryWorker.ts` uses BullMQ with the existing Redis client factory. After a committed ball, a background task queues the MongoDB record ID under a deterministic match-and-sequence job ID. A three-second scan recovers outstanding work, including failed enqueues after a 30-second claim expires. The worker makes up to three generation attempts with exponential backoff. Exhausted records stay failed without text.
- `commentaryGenerator.ts` uses OpenAI structured outputs. The model combines a lead and outcome from phrases allowed by the persisted delivery. The server validates both and fills in names locally. No chat, player names or later scores go into the prompt. Four or six runs alone do not prove a boundary.
- The worker publishes `commentary:update` to the existing match room only after the completed write. The payload contains matchId, innings, deliverySeq, text and timestamp. The ball contract is unchanged. Live updates can finish out of order. Read completed calls in ascending order with `GET /api/matches/:id/commentary?since=0&limit=25`. Pass nextSince as since for another page, up to 100 entries. Refresh earlier ranges to pick up late results.
- Set REDIS_URL and OPENAI_API_KEY in the server environment. OPENAI_COMMENTARY_MODEL defaults to gpt-4.1-mini. Missing configuration pauses the worker. Pending rows will be processed when configured and restarted, which can incur API charges.
- Backend type checking and build passed. All 84 backend tests passed. The expanded commentary test also passed with two Socket.IO servers and real Redis, BullMQ and MongoDB. It covered shared Demo updates, room isolation, delayed AI, unsupported claims, duplicate delivery retries, rollback, worker shutdown, restart, enqueue recovery, failed jobs and pagination. OpenAI responses were controlled in tests. Live generation is unverified because no runtime key was configured.

## Phase 8 – Fan chat

**Prompt 5 – Integration verified. All five implementation prompts are complete.**

- Extended `server/tests/sockets.test.ts` with a two-server Redis test. A fan signed up and logged in over HTTP, joined a match and exchanged messages with another authenticated fan. Both sockets received each saved message once, including concurrent sends. Database history matched the conversation. Spoofed identities, blocked messages, provider errors and excess sends produced no chat entries. Switching rooms kept the conversations separate.
- Extended `client/tests/chat.test.ts` to cover live messages arriving between reconnect pages. The merged list kept the reply, removed duplicates and ignored a late event from another match.
- All 83 backend tests and 5 frontend tests passed without skips. Both TypeScript checks and production builds passed. Headless Chrome verified login, match listing, scoreboard, ball replay, prediction locking and scoring, rankings, chat history after refresh, pagination, send errors, fan and admin controls and match switching. Layout checks covered 360, 768 and 1366 pixels.
- The tests used isolated MongoDB data, Redis and controlled OpenAI responses. Live classification remains unverified because the local server has no `OPENAI_API_KEY`. Without it, sending returns 503 and history remains readable.

**Prompt 4 – Fan chat interface completed**

- Added `MatchChat.tsx`, `chatApi.ts` and `chatHistory.ts`. Updated `MatchCentre.tsx` and `useLiveMatch.ts`. The match page shows names, local times, messages and older pages. Only fans see the composer. The POST sends only text. Failed sends preserve the draft and explain moderation, rate limits or service failures.
- The existing socket receives `chat:message` for the verified match. After the room is ready, RTK Query fetches history back to the last confirmed page. The list merges by message ID and orders by timestamp and ID. Switching matches clears the list and draft. Completed matches keep a chat connection too.
- Added `client/tests/chat.test.ts` and a client test script. All four tests, frontend type checking and the production build passed. Headless Chrome against the local backend verified sending, duplicate prevention, reconnect with a missed ball and chat message, history retry, 25 plus 3 older messages, scroll position, match isolation, admin viewing, keyboard controls and layout at 360, 768 and 1366 pixels.
- The browser checks used real Redis limits and controlled moderation responses for 422 and 503. The live provider still requires a server key.

**Prompt 3 – Chat moderation and rate limiting completed**

- Added `chatModeration.ts` and `chatRateLimit.ts`. Updated `chatService.ts`, `chatController.ts` and `server/.env.example`. The fan-only POST checks the match and normalized text, reserves a slot and moderates before saving. Only saved messages reach Socket.IO.
- The server sends just the model name and message text to [OpenAI Moderation](https://developers.openai.com/api/docs/guides/moderation) using `omni-moderation-latest`. Flagged messages return 422. Missing `OPENAI_API_KEY`, timeouts, invalid results and provider errors return 503. Responses and logs omit message contents, keys and provider details.
- Five sends per fan in a rolling 10 seconds across all matches, including Demo. Redis uses its own clock and an atomic sorted-set reservation. Excess sends return 429 with Retry-After in seconds. Failed moderation or storage releases the slot. If release fails, the reservation expires within ten seconds. A configured Redis outage returns 503. Without REDIS_URL, the limit is local to one process.
- Extended `chat.test.ts` and `sockets.test.ts` with `tests/fixtures/moderation.ts`. TypeScript, build and 82 backend tests passed, including concurrent sends, two independent Redis clients, window expiry, refunds, independent users and no rejected broadcasts. A standalone run passed four chat tests with the Redis-only test skipped. Provider responses were simulated because no local key was configured. Live classification remains unverified.

**Prompt 2 – Real-time match chat completed**

- Updated `chatController.ts`, `chatService.ts` and `sockets/index.ts`. Added `sockets/chatBroadcast.ts`. After MongoDB saves a message, the HTTP handler publishes the same message returned by the POST as `chat:message` with `id`, `matchId`, `text`, `createdAt` and `sender.name`. Clients cannot submit messages over Socket.IO.
- The existing authenticated `/ws` connection joins `match:<MongoDB ID>`. The public ID `demo` maps to the same room as its database ID. One room emit uses the existing Redis adapter when configured. No separate chat subscription or ball event changes.
- On reconnect, rejoin the match before fetching chat history. Follow `nextCursor` back to a known message and merge by message ID to avoid duplicates. Live delivery is best effort during outages. The test client verified recovery using the HTTP API. Browser integration follows in Prompt 4.
- Extended `server/tests/sockets.test.ts` for two fans, spoofed events, isolated rooms, failed inserts, missed history, overlapping messages, room departure and two Redis-connected servers. TypeScript, the backend build and all 79 backend tests passed with no skips, including authentication and ball replay.

**Prompt 1 – Chat model and HTTP APIs completed**

- Added `Chat.ts`, `chatValidator.ts`, `chatRepository.ts`, `chatService.ts` and `chatController.ts`. Registered both routes in `server/src/routes/matches.ts`. Demo and normal matches resolve to their MongoDB IDs.
- Fans send only `{ "text": "..." }` to `POST /api/matches/:id/chat`. The server normalizes plain text, rejects blank messages and limits length to 500. HTTP 201 returns `message` with id, matchId, text, createdAt and sender.name. Identity comes from authentication.
- Public `GET /api/matches/:id/chat` returns the newest page of `messages` in chronological order. Pass `nextCursor` as `before` for older messages. Default limit 25, maximum 50. The compound index covers matchId, createdAt and _id for stable ordering.
- Added `server/tests/chat.test.ts` for permissions, validation, privacy, match isolation and cursor ties. Backend type checking, build and all 76 tests passed. Broadcasting, moderation, rate limits and UI are pending. Keep this intermediate version local.

## Phase 7 – Predictions and leaderboard

**Prompt 5 – Integration verified. All five Phase 7 prompts are complete.**

- Added a shared Demo test in `server/tests/sockets.test.ts`. Two fans joined by `demo` and MongoDB ID. Both received the same seven deliveries and 13 runs. A first-ball wide locked submissions. Five legal balls left rankings empty. The sixth settled three fans' picks for 10, 3 and 0 points. Retrying preserved the rankings. Opening the match created no extra match or simulator. A separate match had its own leaderboard.
- Updated `client/src/components/MatchPredictions.tsx` to use RTK Query polling for pending results after an over ends. A fan's settled pick now triggers one ranking refresh instead of two. Viewers without a pick use a delayed refresh. Live pages retain the 30-second fallback.
- Both TypeScript checks and production builds passed. All 73 backend tests passed with no skips, including authorization, privacy, duplicate submissions, lock races, early innings endings, scoring recovery, Redis fallback and live replay.
- Headless Chrome used the real local API and an isolated database. Verified match listing, loading and empty states, retry after temporary 503 responses, submission, refresh, lock, updated scoreboard and feed, points, ranking and hidden admin controls. Checked horizontal fit at 375, 768 and 1366 pixels. Observed one socket on the match page and none after navigating back through the app.
- Fixed a socket left open during full-page navigation in `client/src/hooks/useLiveMatch.ts`. After the fix, Chrome had zero match sockets after leaving and one after going back. Delivery 7 arrived while away and appeared on return, followed by live delivery 8.
- The client has no automated test script. The browser checks were run separately in Chrome. Scoring remains asynchronous, so a completed over can briefly show as locked before the points arrive.

**Prompt 4 – Predictions and leaderboard UI completed**

- Updated `MatchCentre.tsx` and `matchApi.ts`. Added `MatchPredictions.tsx` and `predictionApi.ts`. Demo and regular matches share the same page. Fans can submit one bucket for the upcoming over and see their latest two started overs. The match leaderboard shows shared ranks, points, exact picks, scored picks and pagination.
- Added fan-only `GET /api/matches/:id/predictions/me?innings=1&over=2` in the match router, prediction controller, service, repository and validator. It returns the signed-in fan's pick or null. Extended `server/tests/predictions.test.ts` to verify access and privacy.
- The existing ball feed moves the window on the first delivery, including extras. There is no scoring-complete socket event. The page checks pending results after over completion and refreshes live rankings every 30 seconds as a fallback. Points come from the server.
- Both TypeScript checks and builds passed. All 72 backend tests passed. Headless Chrome against an isolated MongoDB database verified fan submission, refresh, locking, automatic scoring, rankings, one active socket and hidden admin prediction controls. Checked horizontal fit at 375, 768 and 1366 pixels. The client has no test script.

**Prompt 3 – Match leaderboard completed**

- Added `GET /api/matches/:id/leaderboard` to the match router and prediction controller, service, repository and validator. Public IDs and MongoDB IDs resolve to one match. The exact `demo` ID never includes other matches.
- MongoDB groups scored predictions by user and returns `leaderboard` entries with `rank`, `userId`, `name`, `points`, `exactPredictions` and `predictionsScored`. Only the display name is read from the user profile. Equal scores share competition ranks (1, 1, 3). User ID sorts ties before pagination. The `pagination` object reports page, limit, total and totalPages. Default page size is 20, maximum 100.
- Added a scored-only match/user/points index in `Prediction.ts`. The default first page uses a three-second Redis cache in `leaderboardCache.ts`. The scoring worker clears it after settlement. A conditional write prevents old requests from refilling invalidated pages. Other pages and Redis failures use MongoDB directly. If invalidation fails a cached page may lag by up to three seconds.
- Extended `server/tests/predictions.test.ts` for empty and tied rankings, pagination, public fields, pending picks, match isolation, invalid requests, cache invalidation and fallback. Backend type checking, production build and all 71 tests passed.

**Prompt 2 – Prediction locking and automatic scoring completed**

- The existing submission transaction and delivery allocation both write the same match. A competing transaction retries against current history. The first recorded delivery locks its one-based over, including a wide or no-ball.
- Added `server/src/models/OverResult.ts` and updated `services/deliveryService.ts`. The scoring engine closes an over on the sixth legal ball or when the innings ends early. The same transaction records a pending result, unique by match, innings and over. A rollback leaves no result.
- Updated `repositories/predictionRepository.ts` and added `services/predictionScoring.ts`. The worker sums persisted delivery totals, including extras once, and records the actual total and bucket. It sets 10 points for exact picks, 3 for adjacent buckets and 0 otherwise. Only pending picks change, so retries cannot add points twice.
- `server/server.ts` starts and stops the worker. It checks up to 32 outstanding overs on startup and every second, independently of ball broadcasts. Scoring can lag under load. Overs that never start have no result and their picks remain pending.
- Extended `server/tests/predictions.test.ts` for concurrent submission, illegal deliveries, extras, early finishes, rollback, competing workers and interrupted scoring. Backend type checking, build and all 68 tests passed.

**Prompt 1 – Fan prediction submission completed**

- Updated `server/src/models/Prediction.ts` to store points and pending/scored status. The unique user, match, innings and over index prevents duplicates across match aliases. Local MongoDB contained no legacy predictions. Other deployments with old pointsAwarded/isScored records need a data migration before scoring.
- Added the prediction validator, controller, service and repository under `server/src`. Updated `routes/matches.ts` and reused the identifier filter in `repositories/matchRepository.ts`. Authenticated fans post exactly `innings`, `over` and `bucket` to `POST /api/matches/:id/predictions`. Valid buckets are `0-5`, `6-10` and `11+`.
- Only unstarted overs in the current innings are eligible. Match version writes serialize submission with delivery allocation without incrementing the delivery sequence. An illegal delivery also closes the window. Duplicate or late requests return 409.
- Backend type checking and build passed. All 19 prediction, match and delivery tests passed, including the new `server/tests/predictions.test.ts` checks for roles, validation, aliases, concurrent duplicates, schema constraints and a first-ball wide.

## Admin dashboard and simulator controls

- The dashboard shows match totals, status filters, squads and a selected scoreboard. Admins can create upcoming matches, edit details and manage two squads of up to 11 players each. Player names and batting order lock after play starts. Images, captain and keeper designations and roles remain editable.
- Match teams now store optional player arrays and image references. Existing matches work without migration. The simulator fills unused slots with the existing lineup and prefers bowlers and all-rounders.
- The existing login and database role checks protect admin writes. Startup accepts `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Only `NODE_ENV=development` enables local defaults. Production requires explicit credentials. Bootstrap never promotes an existing fan or resets an existing password.
- Added admin-only `GET /api/matches/admin/overview`, `PATCH /api/matches/:id`, `GET /api/matches/:id/simulate` and `POST /api/images`. The existing simulation POST accepts start, pause, resume and stop. An empty body still starts a match. Pausing and stopping revoke the current worker generation and preserve scores, delivery history and free hits. Resume continues a paused match. Start can restart a stopped match. Completed matches stay closed.
- MongoDB stores simulator state and checks ownership on the final scoring transaction write. When Redis is available each tick also takes a short owner-specific lock, renews it before commit and releases it only if still owned. MongoDB fencing remains active during Redis outages.
- Upload JPEG, PNG or WebP up to 2 MiB and 16 megapixels. Sharp verifies and re-encodes images as WebP. Set `IMAGE_DIR` to persistent storage shared by all backend instances. The default is `uploads` under the server working directory. No storage credentials are needed. `GET /api/images/:name` serves only referenced images. Removed or abandoned files remain on disk for manual cleanup to avoid deleting shared images.
- Both TypeScript checks and production builds passed. All 59 backend tests passed, including authentication, authorization, image validation, squad edits, stale worker rejection, Redis lock contention, scoring, demo recovery, replay and distributed broadcasting.
- Chrome with isolated MongoDB verified fan denial, development admin login, two players per team, both logos, photo preview, replacement and removal, and widths of 320, 768 and 1280px. The delivery count held at 1 through pause and worker restart, advanced to 3 after resume, held at 3 while stopped and reached 5 after restart. No frontend test script is configured.

## Phase 6 – Frontend

**Prompt 8 – Phase 6 integration review complete**

- Reviewed the application shell (`eaa045b`), authentication (`98948bd`), listings (`e7ea7a6`), scoreboard (`9f6bbe5`), feed (`4c5711a`), live updates (`1ce0cc7`) and admin controls (`4ba7e13`). The leaderboard remains a placeholder.
- Updated `client/src/hooks/useLiveMatch.ts` and `services/matchApi.ts` to invalidate cached listings after synchronization and live deliveries. Updated `pages/MatchCentre.tsx` to retain the last scoreboard during temporary errors and stop subscriptions for missing matches.
- TypeScript and production build passed. Chrome against the local backend and an isolated MongoDB database verified signup, login, session restoration, logout, protected routes, admin creation of matches, simulator controls, 401/403 handling, pagination and navigation. Checked labels, keyboard focus, sign-in button colors, dark theme and layouts at 320, 768 and 1280px.
- Forced a disconnect after ball 2. Chrome replayed two missed deliveries and received ball 5 live. The ordered feed matched history after a repeated event. The scoreboard and list reflected the API score and the socket closed on navigation. Delayed 503 responses verified loading, error and retry states for listings, scoreboard and history.
- No frontend test script is configured. Browser checks used temporary test sessions in Chrome. Other browsers, physical devices, a full accessibility audit and a completed match in the browser remain unverified.

**Prompt 7 – Admin dashboard and simulator controls completed**

- Added the admin-only `/admin` route in `client/src/App.tsx` and navigation in `components/Header.tsx`. The existing backend still authorizes every write.
- Added `pages/Admin.tsx` and updated `components/MatchList.tsx` and `services/matchApi.ts` under `client/src`. Admins can create matches, start or resume simulations and see scheduling responses. The dashboard refreshes match status every 10 seconds. Completed matches have no simulator controls.
- Frontend type checking and production build passed. Chrome checks against Express and isolated MongoDB covered fan redirects, team validation, match creation, scheduling, repeat requests, live resume, revoked permissions (403), missing token (401) and widths of 320, 768 and 1280px.

**Prompt 6 – Live match updates and reconnection completed**

- Added Socket.IO Client in `client/package.json` and its lockfile. `client/src/hooks/useLiveMatch.ts` opens one authenticated connection per active match page on `/ws`. The match ID and last processed sequence tell the server which room to join and where to resume. Retries back off to 15 seconds.
- Updated `client/src/pages/MatchCentre.tsx` and `client/src/services/matchApi.ts` to show connection status, append ordered deliveries, ignore duplicates and refresh the scoreboard after replay and live balls. Leaving the match clears listeners and retries.
- Type checking and production build passed. Chrome connected at sequence 1, received ball 2, missed two balls during a forced outage and reconnected with `since=2`. The feed through ball 5 matched persisted history and the scoreboard matched the API. A repeated event added no row. The server had one active viewer and zero after navigation.

**Prompt 5 – Ball-by-ball feed completed**

- Added `client/src/components/BallFeed.tsx` and updated `pages/MatchCentre.tsx` and `services/matchApi.ts` under `client/src`. The feed reads `/balls?since=0`, removes repeated sequences and displays the latest 12 balls first. Older deliveries expand from the cached history. Refresh updates both the scoreboard and feed.
- Each row shows the over, ball, players, runs and applicable extras or dismissal. The feed resets when the match changes.
- Type checking and production build passed. Chrome checks compared 13 simulator deliveries with MongoDB-backed history. Verified order, player names, expanding older deliveries, refresh without duplicates, an empty upcoming match and layout widths of 320, 768 and 1280px.

**Prompt 4 – Match centre and scoreboard completed**

- Updated `client/src/services/matchApi.ts` and `pages/MatchCentre.tsx` to load the scoreboard by match ID. The scoreboard response includes match details, so the page needs only one request. Refresh is manual.
- Added `components/Scoreboard.tsx` and shared the status badge from `components/MatchCard.tsx`. The page shows the current innings, teams, score, overs, legal balls, balls remaining, run rate, extras, players and recent deliveries. Upcoming matches show their scheduled start.
- Frontend type checking and production build passed. Chrome checks against Express and isolated MongoDB compared the simulated live score, innings metrics, players, extras and recent delivery count with the API. Verified upcoming and missing matches and checked for horizontal overflow at 320, 768 and 1280px. A completed match was not browser-tested.

**Prompt 3 – Home page and match listing completed**

- Added cached list and detail requests in `client/src/services/matchApi.ts`. The home page highlights up to three live matches. The listing supports status filters, pagination and manual refresh.
- Added `components/MatchCard.tsx` and `components/MatchList.tsx` under `client/src`. Updated `App.tsx` and `pages/MatchCentre.tsx` to open a protected match summary with scores from the API.
- Frontend type checking and production build passed. Chrome checks against Express and an isolated MongoDB database covered the empty list, simulator score, refresh, status filter, card navigation, home page and missing match. Checked the mobile listing at 320px and desktop home at 1280px.

**Prompt 2 – Authentication and protected routes completed**

- Updated `client/src/App.tsx`, `routes/ProtectedRoute.tsx` and `pages/AuthPage.tsx` to allow fans and admins on shared pages and return users to their requested page after login or signup. The guard also accepts a single allowed role. The admin dashboard is scheduled for Prompt 7.
- Reused Redux session state, RTK Query Bearer headers and logout cache clearing. Added the server’s 72-byte password limit, clearer submission feedback and responsive input styling in `client/src/styles.css`.
- Type checking and the production build passed. Chrome checks at 320px and 1280px used the existing Express app and an isolated MongoDB database. Verified fan signup, password checks, duplicate email, invalid login, admin login, protected redirects, session restoration and logout.

**Prompt 1 – Application shell and responsive navigation completed**

- Added Tailwind CSS and its Vite plugin in `client/package.json`, `client/package-lock.json` and `client/vite.config.ts`. Updated `client/src/main.tsx` to load `styles.css` with the existing stylesheet in a lower-priority layer.
- `client/src/App.tsx`, `layouts/AppLayout.tsx` and `components/Header.tsx` share a protected layout, active navigation, theme switch and logout. Navigation moves to its own row on small screens.
- `client/src/pages/MatchCentre.tsx` and `client/src/assets/cricket.svg` provide the home screen and placeholders for Matches and Leaderboard. No sample match data was added.
- Frontend type checking and production build passed. Chrome checks of the built assets with a mocked session covered the three routes, active links and horizontal overflow at 320, 390, 640, 768, 1024 and 1366 pixels. Login redirect, theme switching and logout also passed.

## Phase 5 – Real-time communication

**Final integration review**

- Fixed a timing issue in `server/src/sockets/replay.ts`. If a JWT expires while MongoDB checks the replay request, the server now rejects the handshake before confirming the connection.
- Exposed the existing HTTP listener in `server/server.ts` so `server/tests/fixtures/backend.ts` can report its test port. The integration test in `server/tests/sockets.test.ts` runs two backend processes against shared Redis and an isolated MongoDB database.
- Verified simulator deliveries against ball history and scoreboard totals. Restarted one backend during play, recovered missed balls in order and checked that live delivery resumed without duplicates. The unrelated room stayed empty and both adapter subscriptions closed on shutdown.
- Backend type checking, production build and all 57 tests passed, including Redis subscription recovery and replay buffer overflow.

**WebSocket security and failure recovery**

- `server/src/services/authService.ts` and `server/src/sockets/authenticate.ts` use the same JWT checks for HTTP and sockets. Connections close when tokens expire. The server clears credentials from the handshake before other servers can inspect room members.
- `server/src/sockets/index.ts`, `limits.ts` and `matchRooms.ts` accept only join and leave requests. Each join checks the current MongoDB account and match. Each server allows 60 connection attempts per peer IP per minute. A socket can send 30 events per 10 seconds, queue 16 room requests and join eight matches. Incoming messages are limited to 8 KiB.
- `server/src/sockets/replay.ts` limits each history page query to five seconds. A socket with more than 256 queued packets or a stalled queue for 10 seconds is closed. A viewer can reconnect with the last sequence received.
- `server/server.ts`, `server/src/controllers/root.ts`, `server/src/routes/root.ts`, `server/src/services/ballDistribution.ts` and `server/src/sockets/redisAdapter.ts` report distributed service health at `GET /api/health/realtime`. It returns 503 when degraded and 200 when available. The existing process health response stays unchanged. Shutdown has a 20-second deadline.
- `server/tests/sockets.test.ts` covers JWT errors and expiry, account deletion, invalid events, size and rate limits, stalled clients, interrupted replay, shutdown and two-server Redis recovery without duplicate balls. Backend type checking, production build and all 55 tests passed.
- Limits are local to each server. Users sharing a proxy can share an IP limit. Account changes are checked at the next join or login, so deletion alone does not immediately remove an existing viewer. The new health check reports adapter state and publish failures, not delivery to individual viewers.

**Distributed Socket.IO rooms completed**

- Added `@socket.io/redis-adapter` in `server/package.json` and `server/package-lock.json`. Updated `server/server.ts`, `server/src/sockets/redisAdapter.ts` and `server/src/services/ballDistribution.ts`. The server waits for both Redis connections and adapter subscriptions before listening. Shutdown closes Socket.IO before releasing the two Redis clients.
- Updated `server/src/services/ballPublisher.ts`, `ballSubscriber.ts`, `server/src/sockets/index.ts` and `ballBroadcast.ts`. The adapter carries each committed ball to the other servers through one internal event. It replaces the separate ball channel. Each server sends to its own match room through the existing ordered feed, including during replay.
- `server/tests/sockets.test.ts` ran two HTTP and Socket.IO servers in one process with separate event buses and Redis connections. Tests covered room membership across servers, leaving and rejoining, simulator delivery, duplicate packets, unrelated rooms, reconnects, replay, startup failure and shutdown. All 48 backend tests, TypeScript checks and the production build passed.
- Without `REDIS_URL`, the server logs a warning and runs locally. With Redis configured, adapter startup fails after a 10-second timeout. A later outage can delay remote balls until recovery or the next MongoDB check. No fan capacity was measured.

**Replay-to-live synchronization and Redis Pub/Sub completed**

- `server/src/sockets/matchFeed.ts`, `replay.ts`, `matchRooms.ts`, `ballBroadcast.ts` and `index.ts` subscribe before reading the MongoDB watermark. Each socket tracks a cursor per match. Up to 128 live events wait during replay. Gaps and overflow use paged MongoDB reads. Leaving or disconnecting releases membership, and incomplete history interrupts the connection so clients can retry from their last received sequence.
- `server/server.ts`, `server/src/config/redis.ts` and `server/src/services/{ballDistribution,ballPublisher,ballSubscriber,deliveryTransaction}.ts` connect separate publisher and subscriber clients to a database-specific channel. Only committed local events publish. Validated remote packets and local packets share the same ordered delivery path.
- `server/tests/sockets.test.ts` paused replay and committed 132 additional balls, then verified sequences 1–133 exactly once. Two Socket.IO servers with isolated event buses and real Redis verified forwarding, duplicate suppression, subscriber reconnection, missing publications, reordered packets and room isolation. Type checks, production build and all 47 backend tests passed.
- Redis Pub/Sub is transient. A missing final notification may wait for subscriber recovery or the 15-second MongoDB check for active matches. Clients still need their last processed sequence after disconnection.

**Sequence synchronization and missed-ball replay completed**

- `server/src/sockets/replay.ts`, `authenticate.ts`, `index.ts` and `matchRooms.ts` support authenticated Socket.IO connections on `/ws?matchId=<id>&since=<seq>`. Either identifier works. Omitting since with a match starts at zero. Invalid, ambiguous or future cursors and unknown matches fail the handshake. Ordinary connections still support manual room joins.
- `server/src/repositories/deliveryRepository.ts`, `server/src/services/deliveryService.ts` and `deliveryTransaction.ts` reuse the persisted sequence, ordered history query and shared ball payload. Replay reads 128 rows at a time, reconstructs historical innings totals and waits for the transport buffer to drain between pages. HTTP history still returns only `{ "balls": [...] }`.
- Clients track the last contiguous sequence per match. Ignore older or equal sequences and request missing history on a gap. `replay:complete` reports the canonical matchId and final seq, including empty replays.
- `server/tests/sockets.test.ts` verified live payload parity, zero, partial and current cursors, invalid requests, empty matches, ordered multi-page replay across innings and continuity after socket server restart and MongoDB reconnect. All 45 backend tests passed, including concurrent writes, duplicate and out-of-order suppression. Type checking and production build passed.

**Real-time ball broadcasting completed**

- `server/src/services/deliveryService.ts`, `server/src/services/deliveryTransaction.ts` and `server/src/simulator/tick.ts` share the scoring transaction. Each attempt stages only newly saved balls. The winning attempt publishes after commit, including the simulator lease check. Local writes for each match run in sequence.
- `server/src/sockets/ballBroadcast.ts`, `index.ts` and `matchRooms.ts` send a typed `ball` event to the authenticated match room. It includes type, sequence, match and innings IDs, public delivery details and the resulting innings totals and status. Active rooms ignore repeated or older sequences.
- `server/tests/sockets.test.ts` verified two fans, room isolation, concurrent ordering, duplicate suppression, simulator rollback and successful commit. Backend type checking, production build and all 43 tests passed, including 11 socket tests and the existing history and scoreboard checks.

**Match room management completed**

- `server/src/sockets/index.ts` registers handlers from `server/src/sockets/matchRooms.ts` after authentication. Fans and admins can send `match:join` or `match:leave` with `{ matchId }` and an optional acknowledgement. Successful replies include the canonical match ID and joined state.
- The existing match validator and repository resolve public IDs and ObjectIds to one `match:<MongoDB ID>` room. Extra payload fields are rejected. Requests run in order per socket, repeated operations are idempotent and Socket.IO removes memberships on disconnect.
- `server/tests/sockets.test.ts` covers aliases, missing matches, invalid identifiers, forged fields, rapid requests, shared and separate rooms, independent leave, disconnect cleanup and unauthorized handshakes. Type checking, production build and all 41 backend tests passed, including nine socket tests.
- Membership stays local to each instance. Redis delivers events to the servers that manage those memberships.

**WebSocket authentication and authorization completed**

- `server/src/services/authService.ts` shares Bearer parsing, JWT verification and current account lookup with `server/src/middleware/authenticate.ts` and the Socket.IO middleware. HTTP authentication keeps its existing responses.
- `server/src/sockets/authenticate.ts` and `server/src/sockets/index.ts` accept either an Authorization Bearer header or Socket.IO `auth.token` (JWT or Bearer value). The server stores only the current MongoDB ID and fan/admin role in `socket.data.user`. Invalid credentials return a generic Unauthorized connection error.
- `server/tests/sockets.test.ts` covers both transports, changed roles, spoofed identity fields, missing or malformed credentials, invalid signatures, expired or incomplete claims, deleted accounts and connection lifecycle. Backend type checking, production build and all 38 tests passed, including six socket tests.

**Socket.IO server foundation completed**

- `server/server.ts` attaches Socket.IO at `/ws` on the existing Express listener. Shutdown closes active sockets and the shared HTTP listener while stopping the simulator.
- `server/src/sockets/index.ts` defines typed sockets and logs connections and disconnections. `server/src/app.ts` and Socket.IO share the origin list in `server/src/config/origins.ts`. Updated `server/package.json` and `server/package-lock.json` for Socket.IO.
- `server/tests/sockets.test.ts` verifies the WebSocket handshake, HTTP health on the same port, client disconnect, shutdown, custom path and origin rejection. Type checking and the production build passed. All 35 backend tests passed after starting local MongoDB and Redis.

## Phase 3 – Match data

**Live scoreboard and simulation controls completed**

- `GET /api/matches/:id/scoreboard` accepts either match identifier. A MongoDB snapshot supplies match details, current innings, teams, totals, extras, over progress, run rate, batters and up to six recent deliveries in sequence order. The bowler is the last recorded in this innings. Missing innings or player information returns null.
- Redis entries expire after three seconds by default (`SCOREBOARD_CACHE_TTL_SECONDS`, 1–60). Each request checks the indexed MongoDB match revision. Committing a delivery changes the sequence in the key, so old entries expire without being reused. Cache failures fall back to MongoDB.
- Admin-only `POST /api/matches/:id/simulate` schedules a durable job (202), acknowledges an existing job (200) or rejects completed matches (409). Workers claim due matches using the existing leases even after the demo ends. Requests queue work asynchronously. A busy worker may delay the next delivery.
- Backend type checks, production build and all 32 tests passed, including Redis hits, misses, invalidation, disconnected fallback, live and final scores, access control, duplicate scheduling, worker recovery and existing match and ball history routes.

**Continuous demo simulator completed**

- Backend startup starts or resumes the permanent `demo` T20 match. `server/src/simulator/` separates lifecycle, MongoDB coordination, generation, innings transitions and transactional delivery processing. A completed demo stays completed.
- Fixed playing XIs and weighted outcomes produce dot balls, running runs, boundaries, extras and dismissals. The generator uses match ID, innings ID and sequence for reproducible retries. It rotates bowlers by over, respects free hits and uses the scoring engine's persisted batter positions.
- A single work item per match stores the owner, generation, due time and expiry. Each tick renews the 2.6-second lease using MongoDB time. A conditional ownership check commits together with the delivery, sequence, score, chase target and any innings transition. Losing ownership rolls everything back. Shutdown waits for the active tick and releases only that worker's lease.
- Healthy workers schedule the next ball 1.8 seconds after a tick. Database outages or slow transactions can delay play. Retries resume committed state without replaying missed time. Redis reconnects independently. MongoDB transactions remain required. The demo uses fictional players and weighted outcomes, not historical player statistics.
- Strict backend type checks, production build and all 29 tests passed. `server/tests/simulator.test.ts` covers generation, cadence, competing workers, lease loss, shutdown, restart, scoring and completion. A compiled-server smoke test with Redis unavailable verified HTTP health, sequences 1–6 across two processes and shutdown release in an isolated database.

**Delivery persistence and ball history completed**

- The delivery service validates input, scores against the current innings and saves the ball, totals, batter positions and dismissed batters together. Call `persistDelivery(input, eventId)` with a stable match-scoped event ID. A retry returns the original receipt. Reusing the ID with different input fails.
- The repository increments a persistent Match counter with MongoDB `$inc` inside the same transaction. First use checks the highest existing sequence. Unique match/sequence and match/event indexes prevent duplicates. Writes require a transaction-capable deployment. Local Compose uses a single-node replica set with the existing volume.
- Public `GET /api/matches/:id/balls?since=0` accepts MongoDB and public IDs. It returns `{ "balls": [...] }` in ascending sequence order, strictly after the supplied non-negative integer. Omitting it returns all history. Invalid input returns 400 and unknown matches return 404.
- Backend type checks, production build and all 26 tests passed. Isolated MongoDB tests covered concurrency, duplicate retries, failure rollback, scoring consistency, both identifiers and a 521-ball replay. Three independent compiled service processes returned sequences 1, 1 (retry) and 2.

**Prompt 1 completed** – Match and innings models

- Added `server/src/models/Match.ts` with team details, format, status, venue, schedule, current innings and a compound status/start-time index.
- Added `server/src/models/Innings.ts` with a required Match ObjectId, team identifiers (`teamA` and `teamB`), totals, extras and status. The unique match/innings index also supports lookups by match. Both models use timestamps and innings numbers 1–4.
- Backend type checks and production compilation passed. Tests using the compiled models and an isolated MongoDB database verified defaults, timestamps, reference population, both indexes, multiple innings per match and 22 invalid cases. MongoDB rejected duplicate innings numbers within a match and accepted the same number across matches. The test database was removed.

**Prompt 2 completed** – Delivery and prediction models

- Added `server/src/models/Delivery.ts` and `Prediction.ts` as separate collections. Exported the existing extras schema from `Innings.ts` for reuse. Overs and ball positions start at 1. Wides and no-balls repeat the current ball position.
- MongoDB enforces unique delivery sequences per match and one prediction per user, match, innings and over. New document saves reject sequences below an existing higher number. Concurrent sequence allocation and ordered writes remain future scoring work.
- The backend type check and production build passed. Isolated MongoDB tests verified compiled imports, populated references, defaults, timestamps, totals, wickets, legality, 23 invalid documents, out-of-order inserts, both uniqueness constraints and all six compound indexes. The test database was removed.

**Prompt 5 completed** – Match management APIs

- Added the match repository, service, controller, Zod validators and router. New matches get a unique public ID, start as UPCOMING and use innings 1. Existing matches without public IDs remain accessible by MongoDB ID.
- Public `GET /api/matches` supports status, page and limit (20 by default, maximum 100). The repository joins innings after pagination. `GET /api/matches/:id` accepts either ID and includes ordered innings and the current score when available. `POST /api/matches` requires an authenticated admin.
- Internal `ensureDemoMatch` creates the reserved demo once without replacing existing data. Reads never seed a match. An unseeded database returns 404 for `/api/matches/demo`.
- Backend type checks and production build passed. Five Node test cases ran against a disposable MongoDB database, covering model validation, authentication, role checks, match creation, lookups, filtering, pagination, scores, demo uniqueness and the exact health response. Run `npm --prefix server test` with local MongoDB or set `TEST_MONGODB_URI`.
- This checkout had no Chat or Commentary models, prior test suite or seed script. Prompts 3 and 4 could not be verified here.

**Scoring engine foundation completed**

- Added `server/src/scoring/` with shared types, strict Zod input validation, delivery calculations, over positions and immutable innings updates. `models/Delivery.ts` reuses the dismissal list, total and legality rules.
- `applyDelivery` takes a score snapshot, MongoDB IDs, players, bat runs and optional extras and dismissal details. It returns the delivery, updated score and current run rate without database writes. Extras use named counts so a no-ball can include byes or leg-byes.
- Positions are one-based. Wides and no-balls repeat the current position. Run rate uses six balls per over and returns zero before the first legal ball.
- Backend type checks and production build passed. All 12 tests passed, including seven new cases in `server/tests/scoring.test.ts` covering runs, extras, wickets, over boundaries, run rate and invalid input. No API contracts changed.

**Delivery scoring rules completed**

- Extended `server/src/scoring/` to track batter positions, dismissals, bowler wicket credit, legal-ball overs, remaining balls, run rate and innings status. Automatic wide and no-ball awards and penalty runs do not rotate strike.
- For run-outs, enter only completed runs and use `crossedOnRunOut` for crossing during the unfinished run. Supply `newBatter` at dismissal or fill the vacant end on the next delivery. The returned innings snapshot carries the updated ends and dismissed batters.
- T20 and ODI default to 20 and 50 overs respectively. Supply `maxOvers` for a revised limit and `target` for a chase. Tests and unspecified formats have no automatic limit. Ten wickets, a reached target or the final legal ball close the innings.
- Backend type checks, the production build and all 21 tests passed, including 16 scoring tests in `server/tests/scoring.test.ts`. These changes affect in-memory calculations only. Existing API contracts and persisted schemas are unchanged.

## TypeScript migration completed

Both apps use strict TypeScript with separate compiler settings. Node.js 24 runs the backend source in development and compiled ES modules in production.

Both type checks and builds passed. Chrome verified the theme toggle and RTK Query middleware. The source and compiled servers connected to MongoDB and Redis and passed root, health, security header and error response checks. The User model and validation schemas also passed smoke tests.

## Phase 2 – Authentication completed

**Prompt 1 completed** – User model and authentication validation

- Added a Mongoose User model with timestamps, normalized email addresses and a default fan role.
- Verified imports, model validation and Zod signup and login rules. Signup requires at least eight password characters and rejects any supplied role.
- Confirmed MongoDB rejected a duplicate email in a temporary collection, then removed the collection.

**Prompt 2 completed** – Password hashing and registration

- Added `POST /api/auth/signup` in `app.ts`, `routes/auth.ts`, `controllers/authController.ts` and `services/authService.ts`. Registration hashes passwords with bcryptjs at cost 12 and creates only fans.
- Updated `validators/authValidator.ts` to reject passwords over 72 bytes and `middleware/errorHandler.ts` to return 409 for duplicate emails.
- Added `utils/jwt.ts`, updated the server package files and added `JWT_SECRET` to `server/.env.example`. Configure a private random secret of at least 32 bytes in `server/.env`. Tokens expire after one hour.
- Backend type checks and compilation passed. Isolated MongoDB tests verified HTTP 201, the signed token and public user fields, stored hashes, HTTP 400 for invalid input and supplied roles, and HTTP 409 for duplicate and concurrent requests. The test collection was removed.

**Prompt 3 completed** – Login API and JWT authentication

- Added `POST /api/auth/login` in `routes/auth.ts`, `controllers/authController.ts` and `services/authService.ts`. Signup and login share email normalization and the bcrypt input limit in `validators/authValidator.ts`. Both return only a token and public user fields.
- Updated `middleware/errorHandler.ts` to return the same 401 response for an unknown email or wrong password. Both paths perform a bcrypt comparison.
- Updated `utils/jwt.ts` and `server/.env.example`. Tokens carry the user ID in `sub`, the stored role, issue time and expiry. `JWT_EXPIRES_IN` defaults to `1h` and accepts positive durations such as `15m`.
- Both TypeScript checks and the backend build passed. Isolated MongoDB tests verified signup, login, normalized email, identical 401 responses, invalid input (400), public fields, JWT signatures, fan and admin claims, and a 15-minute expiry override.

**Prompt 4 completed** – Authentication middleware and protected profile

- Added `middleware/authenticate.ts` and extended `utils/jwt.ts` to verify HS256 Bearer tokens, expiry, user ID and role. The typed request uses the current MongoDB profile.
- Updated `services/authService.ts`, `controllers/authController.ts` and `routes/auth.ts`. Protected `GET /api/auth/me` returns only id, name, email and role. Signup and login remain public.
- Both TypeScript checks and the backend build passed. Isolated API tests verified public signup and login, current profile data, ignored identity overrides, and 401 responses for missing, malformed, incorrectly signed or expired tokens, invalid claims and deleted users.

**Prompt 5 completed** – Fan and admin authorization

- Added `middleware/authorize.ts` to check one or more allowed roles against the current MongoDB user loaded by authentication. Updated `routes/auth.ts` and `controllers/authController.ts` for admin-only `GET /api/auth/admin-test` and shared access to `GET /api/auth/me`.
- Verified that public signup rejects a role field and creates fans only. Admin provisioning remains a trusted server-side operation with no public endpoint.
- Both TypeScript checks and the backend build passed. Isolated API tests confirmed 401 without valid authentication, 403 for fans on the admin route, 200 for admins, and 200 for both roles on the profile route. Existing tokens reflected database promotions and demotions immediately on the next request.

**Prompt 6 completed** – Frontend authentication

- Added React Router in the client package files. Updated `App.tsx` and `index.css`, and replaced the empty page and route placeholders with `pages/AuthPage.tsx` and `routes/ProtectedRoute.tsx`. The home page requires sign-in. Route guards support optional roles, while the server enforces permissions.
- Added `features/auth/authApi.ts`, `authSlice.ts` and `session.ts`. Updated `app/store.ts` and `services/baseApi.ts` to send Bearer tokens from tab-scoped session storage. Redux holds the public profile and session status. Logout clears the token, profile and API cache.
- Client and server type checks and builds passed. Chrome tests against Express and isolated MongoDB covered mobile signup, confirmation mismatch, duplicate email, valid and invalid login, protected and public redirects, refresh via `/api/auth/me`, fan and admin state, invalid tokens and logout. The test collection was removed.

## Phase 1 – Project Foundation completed

The project aims to provide a real-time cricket match centre. The foundation is ready for feature development.

## Completed work

- Set up the repository, root scripts and separate client and server environment examples.
- Built a React landing page with Vite, Redux Toolkit and a theme switch. The shared RTK Query API supports future endpoint injection.
- Separated Express startup, routes and controllers. Added Helmet, an origin allowlist, Pino logging and JSON error handlers.
- Connected MongoDB through Mongoose and Redis through the official client before HTTP startup.
- Added local Docker Compose services with loopback ports, persistent volumes and health checks.

## Project structure

```text
client/
  public/
  src/
    app/ assets/ components/ features/ hooks/ layouts/
    pages/ routes/ services/ store/ utils/
    App.tsx main.tsx index.css
server/
  server.ts
  src/
    app.ts
    config/ controllers/ middleware/ models/ routes/ services/ utils/ validators/
docs/
docker-compose.yml
package.json
```

## Verification

- The React production build, Redux theme update and mocked RTK Query request passed.
- Compose validation passed. Both containers were healthy and responded to direct pings.
- The root response was unchanged. GET /api/health returned HTTP 200 with exactly `{"status":"ok"}`. This checks the application process only.
- Verified Helmet headers, allowed and disallowed origins, JSON 400 and 404 responses, and a simulated production 500. The test error's private marker was absent from the response and Pino output.
- Local environment files are ignored. Both examples are tracked.

## Local notes

No outstanding Phase 1 failures. Another project uses the default ports on the verification machine. Ignored local files select MongoDB 27018, Redis 6380 and HTTP 5001. Vite can use 5173 or 5174. The committed examples keep the standard defaults.
