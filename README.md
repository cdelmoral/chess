# Fog of War Chess

Two players share a private invitation. Each browser sees its own board. Capture the king to win. There is no check or checkmate.

## Run locally

Use Node 24 and npm. Run `npm ci`, then `npm run dev` and open http://localhost:8787 in two independent browser profiles. Local Wrangler runs the Worker and SQLite-backed Durable Objects. Use localhost for the Secure cookie in development. Remote play requires HTTPS. Rebuild with `npm run build` after editing the client.

1. Choose **Play with a friend**, White and 5 min. Copy the invitation into the second profile. Opening it previews the settings. **Join game** takes the guest seat. A third profile should see only that the game is full.
2. Both players choose **Ready**. Disconnect one during the countdown and confirm both must ready up again. After three seconds White's clock starts.
3. Move e2–e4. Black sees the turn change with e4 still in fog. Reload Black to restore the seat. Open the same link in a second White tab and use **Take control** in the first.
4. Play f7–f6, d1–h5, a7–a6, h5×e8. Check that both players see the full replay. Request and accept a rematch. The new link swaps colors and the previous link retains its replay.
5. In another game disconnect one player. The active clock keeps running. Rejoin before two minutes to clear the countdown or stay away to enable **Claim victory**.

## Verification

- `npm run check` runs strict TypeScript, rules and session tests, a forced Miniflare hibernation test, the browser build and Wrangler's deployment dry run. It does not publish anything.
- `npx playwright install chromium --only-shell` then `npm run e2e` runs isolated Chromium profiles and raw WebSocket clients. Leave port 8787 free for the test Worker.
- Session tests use explicit timestamps for countdown, disconnection, timeout, abandonment and replay expiry. Transport tests inspect both personal streams, race guest joins and moves, and retry old commands after an opponent reply.

## State and privacy

The Worker creates a random game ID and a separate Secure, HttpOnly browser cookie. Only the controlling socket for a seated browser can act. The invitation alone grants no access to a seated game. Clearing cookies loses access.

One Durable Object serializes each game. SQLite commits the current session, accepted command and new position together. An alarm wakes the object at the next deadline. Every entry checks server time, including when an alarm runs late. Snapshots include only the viewer's visible squares, legal destinations and observable movement. Finished games retain full board snapshots for replay for seven days.

This checkpoint runs locally. Real network latency, device sleep, physical phones, production limits and hosting costs still need verification.
