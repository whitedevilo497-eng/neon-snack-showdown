# Neon Snack Showdown Online

A real-time, server-authoritative 1v1 HTML5 arcade game with public matchmaking.

## Run locally
1. Install Node.js 18 or newer.
2. Extract this ZIP.
3. Open a terminal in this folder.
4. Run `npm install`
5. Run `npm start`
6. Open http://localhost:3000 in your browser.

To test two players locally, open the URL in two separate browser windows/devices on the same network (use your computer's LAN IP for the second device).

## Deploy online
Deploy this folder to a Node.js hosting provider that supports persistent WebSocket connections. Set the start command to `npm start`. The host should provide the `PORT` environment variable. Once deployed, share the public HTTPS URL with players.

## Notes
- Public matchmaking pairs the first two players waiting in the queue.
- The server controls movement, falling items, collisions, scores, lives, and match time.
- This is a starter release: it has no account system, persistent global leaderboard, moderation, or anti-cheat beyond server-authoritative scoring.
- The server stores active matches in memory; restarting the server clears queues and matches.
