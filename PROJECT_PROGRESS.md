
# Krikbuzz Live – Project Progress

## Overview

Krikbuzz Live is a live cricket match app where you can view the live score, see ball by ball updates, make predictions, chat with other fans and ask questions about the match.

Admins can create and manage matches, update the team squads and control the match simulator.

The bulk of the dev and test work has been done. It's working in the local environment, just needs to go out and be tested with real users and real external services.

## Technology

- React, TypeScript and Vite for the front end.

- Redux Toolkit and RTK Query for application data and API calls.

- Express and TypeScript for the backend.

- MongoDB and Mongoose for storing application data.

- Socket.IO and WebSockets for live match updates.

- Redis for caching and for communication between the backend servers.

- BullMQ for background jobs.

- OpenAI for the commentary, match questions and other AI features.

- Docker Compose to run MongoDB and Redis locally.

## Authentication and roles

The auth system is working for both fans and admins.

Users can create an account and log in via their email and password. The passwords are bcrypt hashed prior to being stored in the database. On login the server will then generate a JWT which will expire after a certain period of time.

New registrations will always create a fan account. Admin access is only granted via the server and all admin actions are checked by the backend.

The frontend will also retain the user's session when they refresh the page. They can log out at any time which will clear their session and their cached API data.

Login and authentication requests are also subject to rate limits in order to prevent excessive numbers of unwanted requests.

## Matches and scoring

Admins can create matches, update match details, manage team squads and control the simulator.

Each match will contain the following information: the two teams, the format, the venue, the scheduled start time and the current status.

The scoring system deals with normal runs, boundaries, wides, no-balls, byes, leg byes, wickets and changes of strike. It also records legal balls, overs, run rate and innings progress.

Every delivery is stored in MongoDB along with the updated score. Each ball has its own sequence number to maintain delivery order. A stable event ID prevents duplicate deliveries when a request is resubmitted.

The Match Centre shows the current score, the batting and bowling sides and the most recent delivery. The Matches page has separate tabs for live, upcoming and completed matches. Demo matches are not included in the regular match list.

## Shared Demo

The app has a separate 'Try Demo' option which launches the shared India vs Australia simulation.

All fans watch the same Demo match, they all have the same chat, the same predictions and the same leaderboard. Opening the Demo doesn't create a new simulator for each visitor.

The local server is currently set to DEMO_ALWAYS_RUNNING=true which means the demo will continue to run even if no-one is looking at it. If that setting is turned off then the demo will of course pause after the idle period that's been configured.

The backend has to be restarted after making this change.

The normal delivery interval is 2.8 seconds, although of course database problems or slow transactions can hold up a ball. MongoDB also checks simulator ownership to ensure that two workers don't end up scoring the same delivery.

## Real-time updates and recovery

Live scores and deliveries are pushed via WebSocket connections.

The frontend uses Socket.IO on `/ws-io`. The backend also supports the native JSON WebSocket connection at `/ws?matchId=<id>&since=<seq>`.

Whenever a ball is saved the server will send that update out to the fans watching that match. The client will have the last delivery it received so if the connection drops it can then request the missing deliveries once it has reconnected.

The system also deals with duplicate events and ensures deliveries are in the right order.

Redis is used to share the updates between the backend servers so that fans on different instances can watch the same match and not miss an update.

The scoreboard is updated via live socket events rather than making a further API call after each ball.

## Predictions and leaderboard

Fans can predict the total runs scored in an upcoming over by selecting one of three options:

- 0–5 runs.

- 6–10 runs.

- 11 or more runs.

Each fan can submit one prediction for an innings and over. The prediction window closes once the first delivery starts (including an extra delivery).

Points are calculated automatically after the over finishes:

- 10 points for an exact prediction.

- 3 points for a prediction in the adjacent range.

- 0 points for a prediction in a non-adjacent range.

A background worker deals with the scoring and updates the leaderboard. Any duplicate predictions or submissions after the over has started are rejected.

The leaderboard has the fan names, the ranks, the total points and the prediction results. Fans with the same score get the same rank.

## Fan chat

Fans can talk to each other as the game is being played.

Each match has its own conversation and the messages are stored in MongoDB prior to being sent out to the other connected users.

The sender is who their account is. You can't send a message as someone else.

To keep the chat under control each fan can send up to 5 messages in a 10 second period. Messages are also checked by the moderation service prior to being saved.

Flagged messages are rejected with an HTTP 422. If the moderation service is down the message isn't saved or broadcast.

Chat history can be reloaded upon a page refresh or following a connection loss.

## AI features

AI features are connected into the Match Centre to make following a match more interesting.

### Ball-by-ball commentary

Commentary is generated in the background using the saved delivery information. The scoring system therefore doesn't have to wait for the AI to respond before it can send out the live score updates.

The server validates the generated commentary prior to displaying it to the fans.

### Ask the Match

Fans can type in questions about the current game and get answers based on the data available for that game.

The server uses the saved scores, players and delivery info to build up the response. Stats and wording are all checked on the back end and any question that can't be answered with any degree of confidence will be rejected.

### Innings summaries

When an innings is complete a background job creates a short summary with three highlights.

The final summary is saved in MongoDB and then made available to the fans who are watching the match.

The AI features have been tested via controlled responses. Their actual response quality, usage caps and general behaviour with real OpenAI credentials will need to be checked post-deployment.

## PWA and offline access

Krikbuzz Live can also be installed as a Progressive Web App.

The production frontend consists of a web app manifest, application icons and a service worker. The service worker deals with application caching and provides an offline page when there's no network.

Recently viewed public scorecards can be saved to IndexedDB and reopened again offline.

Offline access is restricted to the viewing of saved match information. Chat, predictions and Ask the Match all require an internet connection. The app doesn't save any offline actions for later.

### Wicket notifications

Fans can turn on wicket notifications for individual matches. Browser permission is requested only when the fan chooses to subscribe.

The server stores each device's subscription and match preferences. A background worker handles notification delivery, retries and expired subscriptions.

Push notifications need HTTPS, Redis, valid VAPID credentials and browser permission.

### Voice controls

Fans can use browser speech recognition to ask questions without typing. They can review and edit the recognized text before sending it.

Speech playback is also available when requested. Leaving the page or cancelling stops active speech.

The application does not save audio recordings. Browser speech services may process audio remotely, and voice features depend on browser support.

## Local verification

The latest complete local test run passed:
- Backend: 99 tests passed.
- Frontend: 12 tests passed.
- No failures or skipped tests.
- Backend TypeScript check passed.
- Frontend TypeScript check passed.
- Both production builds completed successfully.
A later frontend run also passed 13 tests after adding extra coverage for keeping Demo matches out of the regular match listings.

Chrome was used to test both fan and admin accounts. The checks included login, match creation, live scores, predictions, leaderboard updates, chat, AI questions and navigation.

A fresh Chrome Incognito session was also used to check the main fan and admin journeys against an isolated local database.

The PWA and voice controls were tested using controlled browser inputs. Real microphone input, audible speech playback and actual external push notifications have not yet been tested.

The compiled backend also started successfully with production settings against a separate local database. Health checks, admin authentication, Docker Compose configuration, MongoDB and Redis were all checked.

## Performance tests

Some local performance tests were also carried out.

### WebSocket test

The test used 50 native WebSocket clients connected across two Redis-backed hubs running in one process.
- Seven deliveries were sent.
- All 350 expected deliveries reached the clients.
- No errors were recorded.
- Latency measurements from write start to receipt: 26 ms p50, 48 ms p95 and 48 ms maximum.

### Scoreboard API test

A separate test sent 60 requests with 20 requests running at the same time.
- 375 requests per second.
- Zero errors.
- 33 ms p50.
- 73 ms p95.
- 84 ms maximum.
Another test used two separate backend processes to check simulator recovery, server restarts and delivery replay.

These results are from the local development environment. The application has not yet been tested with 100,000 simultaneous users.

## Security and reliability

Several security checks and improvements have been added during development.

The backend checks authentication, user roles and incoming request data. JWT settings and production CORS origins are also checked when the server starts.

Login limits are shared through Redis when it is configured. When deploying behind a reverse proxy, the trusted proxy addresses must be set correctly.

VAPID values have been removed from the tracked environment example. Any keys that were previously committed should be replaced because they may still exist in Git history.

API keys, JWT secrets and admin passwords must remain private and should only be stored in the server environment.

The automated tests use separate databases and controlled responses from external providers. Additional checks prevent tests from running against production services accidentally.

## Deployment checklist

The planned deployment target is AWS. The application has been tested locally and has not yet been deployed to AWS. The hosting services and final infrastructure configuration are still to be selected.

Before making the application publicly available, the following work remains:

- Choose AWS hosting for the frontend, backend and background workers. Ensure the backend supports WebSocket connections.
- Configure network access, HTTPS, monitoring and private secret storage in AWS.
- Set up MongoDB as a replica set and configure persistent storage.
- Configure Redis and check live updates across multiple backend servers.
- Set a secure JWT secret and private admin login credentials.
- Configure frontend and backend URLs, CORS origins and trusted proxy addresses.
- Host the frontend over HTTPS with the correct SPA rewrite settings.
- Configure persistent storage for uploaded images.
- Add OpenAI credentials for AI features.
- Add VAPID keys for push notifications.
- Open the public website in a fresh Incognito session and test login, live scores, chat and Ask the Match.
- Test actual AI moderation, commentary, summaries, push notifications and voice features on the target browsers.
MongoDB and Redis are already configured for local use through Docker Compose. The repository does not currently include a Docker image for the application itself.
The main development work is complete, and the application has passed its latest recorded local tests.

The detailed development history, including earlier changes, test results and implementation details, is available in docs/PROJECT_PROGRESS_HISTORY.md.

The remaining work is mainly around deployment, testing real external services and checking how the application performs in a production environment.
