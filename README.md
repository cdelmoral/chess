# Fog of War Chess

Two players share a private invitation. Each browser sees its own board. Capture the king to win. There is no check or checkmate.

## Run locally

Use Node 24 and npm. Run `npm ci`, then `npm run dev` and open http://localhost:8787 in two independent browser profiles. Local Wrangler runs the Worker and SQLite-backed Durable Objects. Use localhost for the Secure cookie in development. Remote play requires HTTPS. Rebuild with `npm run build` after editing the client.

1. Choose **Play with a friend**, White and 5 min. Copy the invitation into the second profile. Opening it previews the settings. **Join game** takes the guest seat. A third profile should see only that the game is full.
2. Both players choose **Ready**. Disconnect one during the countdown and confirm both must ready up again. After three seconds White's clock starts.
3. Move e2–e4. Black sees the turn change with e4 still in fog. Reload Black to restore the seat. Open the same link in a second White tab and use **Take control** in the first.
4. Play f7–f6, d1–h5, a7–a6, h5×e8. Check the result, then open **More options** → **Replay** on both phones. Step through the full board from move zero. Request and accept a rematch. The new link swaps colors and the previous link retains its replay.
5. In another game disconnect one player. The active clock keeps running. Rejoin before two minutes to clear the countdown or stay away to enable **Claim victory**.

## Two-phone beta

Use a trusted private network and an HTTPS certificate already trusted by both phones for the test machine’s LAN hostname. After `npm ci`, run the following with the machine’s LAN address and existing certificate paths. Keep private keys outside the repository. Stop the development server after testing.

```sh
npm run dev -- --ip "$LAN_IP" --port 8787 --local-protocol https --https-cert-path "$CERT_PATH" --https-key-path "$KEY_PATH"
```

Open the HTTPS hostname on port 8787 in Safari and share the invitation with Chrome on the second phone. Use the same browser for each return visit. Plain HTTP on the LAN cannot reserve a seat. Without trusted HTTPS, use the localhost instructions with two independent browser profiles for a practice run.

- Play a round without the move list first. Time it from White’s first turn to the result. Record each phone, browser, game length, first hesitation, mistaken taps and anything that seemed unfair or visible through fog. Keep invitation URLs private.
- Try Sound, How to play and reduced motion. Compare the two views after e2–e4. Briefly disconnect one phone and return, then finish the game and try a rematch. Check whose turn it is, the clocks and whether any move appeared twice.
- For a hidden approach, play e2–e4, g8–f6, a2–a3, f6×e4. White should see the knight land vertically on e4 before fog returns. With reduced motion, expect a still glimpse.
- Check a cold return to a live game on 4G when a reachable HTTPS host is available. Targets are under 3 seconds to play, at most 1 MB compressed, 60 fps during movement with a 30 fps minimum and tap feedback within 100 ms. Record any stalls or hard-to-read pieces.

### Artwork and sound

The project’s [mobile board](https://github.com/cdelmoral/chess/tree/prototype/mobile-boards) and [renderer study](https://github.com/cdelmoral/chess/tree/prototype/renderer-study/prototype) supply the original SVG silhouettes and mist design. The browser draws the wood grain, fog and stars and synthesizes the optional move tone. No third-party art, fonts or sound files are bundled.

## Verification

- `npm run check` runs strict TypeScript, rules and session tests, a forced Miniflare hibernation test, the browser build and Wrangler's deployment dry run. It does not publish anything.
- `npx playwright install chromium --only-shell` then `npm run e2e` runs isolated Chromium profiles and raw WebSocket clients. Leave port 8787 free for the test Worker.
- Session tests use explicit timestamps for countdown, disconnection, timeout, abandonment and replay expiry. Transport tests inspect both personal streams, race guest joins and moves, and retry old commands after an opponent reply.

## State and privacy

The Worker creates a random game ID and a separate Secure, HttpOnly browser cookie. Only the controlling socket for a seated browser can act. The invitation alone grants no access to a seated game. Clearing cookies loses access.

One Durable Object serializes each game. SQLite commits the current session, accepted command and new position together. An alarm wakes the object at the next deadline. Every entry checks server time, including when an alarm runs late. Snapshots include only the viewer's visible squares, legal destinations and observable movement. Finished games retain full board snapshots for replay for seven days.

## Production releases

Pull requests to `master` run the local checks and browser suite. After a push to `master` passes those checks, GitHub Actions deploys to https://fog-chess.queens-veil.workers.dev using the `production` environment. Restrict that environment to `master` and keep `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` in its secrets. Keep the account on Workers Free. Check usage and plan status in Cloudflare before considering any upgrade. Spending requires separate approval.

After publishing, Actions plays two live games with independent Chromium profiles. To repeat privately, run `PRODUCTION_SMOKE=1 npm run e2e`. This creates real invitations and checks personal views, seat recovery, a lost move acknowledgement, king capture, draw, replay and rematch. Keep failure output private. For physical phones, use the public address and the two-phone steps above.

A failed live check leaves the published version running. To roll back a game change, revert it through a reviewed PR to `master` and verify the next deployment. Keep the release workflow in place. A code rollback does not restore stored games and can interrupt active sessions.
