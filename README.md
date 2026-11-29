# Portal Chess

Chess with one linked portal per side. Played in the browser: two players on one
screen, against a small built-in engine, or with a friend through a room link.

Live site: https://chesschamp65.github.io/portal-chess/

## What is in here

- `index.html`, `src/` – the app. Vite, TypeScript, chessground for the board.
- `src/game/moves.ts` – move generation, teleports through portals, black holes.
- `src/game/rules.ts` – turn flow, placement phase, check/checkmate, draws, SAN.
- `src/game/check.ts` – self-checks for the rules, served at `/#check`.
- `src/game/ai.ts` – small alpha-beta engine, runs in a Web Worker.
- `src/net/peer.ts` – room links over WebRTC (PeerJS).
- `assets/` – the two portal images.

## Rules as implemented

1. Before the first move each player places their portal on the fourth row of
   their own side (white rank 4, black rank 5).
2. A turn is one action: move a piece, or move your own portal. Never both.
3. A portal may move to any square that holds no portal. When it lands on a
   piece, that piece is carried to the other portal square, which must be free.
   The piece standing on the portal does not travel with it.
4. A piece that enters a portal comes out of the other portal in the same
   direction and keeps going, so a ray continues straight through. A portal is
   blocked while a piece stands on the other one.
5. Sliding attacks and checks pass through portals. A knight ignores them.
6. A pawn that steps into a portal comes out of the far one; a pawn can also
   promote when a portal puts it on the last rank.
7. Moving your portal onto the other portal makes a black hole: the portal
   square and its eight neighbours are cleared and both portals lock for the
   rest of the game.
8. Win by checkmate, or by destroying the other king with a black hole. Draws
   follow usual chess rules: stalemate, fifty moves, threefold, insufficient
   material.

Fine detail worth knowing: a ray may stop on the far portal square itself, and a
pawn standing exactly on a portal square comes out of the other portal in the
direction it moves.

## Run it

```
npm install
npm run dev       # local server
npm run build     # static site in dist/
npm run preview   # serve the built site
```

Open `/#check` after a build to run the rule self-checks in the browser.

## Deploy

`.github/workflows/pages.yml` builds the site and publishes it to GitHub Pages
on every push to `main`. In the repository settings, Pages must use
"GitHub Actions" as its source.

## Playing with a friend

One player presses "Create room link" and sends the link. The other player opens
it and joins as black. Moves travel directly between the two browsers, so no
server holds the game. Strict office networks can block the peer connection; in
that case use two players on one screen.
