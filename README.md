# Family Kitchen

Co-op kitchen party game for 2–8 players in the browser (designed for **landscape**). Pass ingredients left and right, stack ticket orders on your plate, and fill the shared stamina bar before it collapses.

Inspired by the gameplay of *Family Style: Co-Op Kitchen*. Networking uses [Trystero](https://trystero.dev/) MQTT peer connections (same pattern as Homeworlds / battle-standard) — not the App Store app’s stack.

## Play locally

```bash
npm install
npm run dev
```

## Online / LAN

**Host kitchen** creates a room (`FK-······`). Use **Copy join link** in the waiting room (or type the code on the other device).

For phone + PC on the same Wi‑Fi:

```bash
npm run dev:host
```

1. On **every** device open the Vite **Network** URL that starts with `https://` (example: `https://10.0.0.197:5173/family-kitchen/`).
2. Accept the self-signed certificate warning on the phone.
3. Host on one device, join with the code / join link on the others.

Trystero needs a **secure context** (`localhost` or HTTPS). Plain `http://10.x.x.x` on a phone will **not** connect — that is why `npm run dev:host:http` fails for multiplayer.

**iPhone Add to Home Screen icon only:** self-signed HTTPS often blocks icons. Use the deployed GitHub Pages URL, or `npm run dev:host:http` solely for icon testing (not for joining rooms).

## Deploy (GitHub Pages)

1. Push to `main`.
2. Enable **Pages** → Source: **GitHub Actions**.
3. Build uses `base: /family-kitchen/` → `https://<user>.github.io/family-kitchen/`.

## Orientation

Built for landscape. The PWA manifest requests `orientation: landscape`, and phones in portrait show a rotate prompt. Hold devices sideways so left/right fling edges have room.

## How to play

- Drag and rotate ingredients and plates on your table (local only).
- Fling past the **left/right** edges to pass to the previous/next seat (entry Y is preserved).
- Stack the ticket ingredients on your plate, then fling the plate **up** to serve.
- Serving grows the bottom bar; the bar shrinks from both ends over time. Fill it to win the round; let it collapse to fail.
- From round 3, some seats get cookware. Drag a raw ingredient onto it and tap repeatedly to prep it before plating.

## Scripts

- `npm run dev` — local Vite server
- `npm run dev:host` — LAN HTTPS
- `npm run dev:host:http` — LAN HTTP (iOS icon testing)
- `npm run build` — production build + PWA icons
