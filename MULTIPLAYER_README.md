# Voice Tank Arena — Online multiplayer prototype

## Run

```bash
npm install
npm run dev
```

Open `http://localhost:5173/tank/online` (or the port Vite prints). Player 1 creates a room, shares the six-character code, Player 2 joins from a different browser/device. Both click READY; Player 1 starts. Each player can open VOICE SETUP, record three samples of each Mongolian command, and start STREAMING VOICE CONTROL. Keyboard fallback: W forward 600ms, D auto spin, Space shoot.

## Firebase requirements

The existing project uses **Cloud Firestore** (`src/firebase/firebase.js`), not Realtime Database. The new `tankArenaRooms` collection requires Firestore rules permitting room creation, joining, readiness, command updates and host state updates. **Do not publish with blanket `allow read, write: if true` rules.** This prototype uses a browser session ID, not verified Firebase Authentication; before any public deployment, add Firebase Authentication (anonymous auth is fine), per-player authorization, rate limiting and server-side validation. If you see `Missing or insufficient permissions`, your current Firestore rules do not allow the new collection.

## Technical scope / limitations

- The host (Player 1) simulates tank movement, bullets, hit detection and the winner; the guest renders host snapshots.
- Cloud Firestore snapshots are sent roughly six times per second. This is **not** a low-latency authoritative multiplayer server. Each match may incur many document writes; keep testing sessions short and monitor Firestore quotas/costs.
- Player commands are sent as a last-command field with a sequence number. Rapid commands can overwrite earlier commands before the host receives them. A production version should use a durable ordered event channel or an authoritative WebSocket server.
- Host disconnect, reconnect, host migration, presence detection, anti-cheat, reliable command delivery and latency compensation are not implemented. Do not present them as implemented.
- Local voice templates stay in the player's browser. Voice audio is not uploaded to Firebase by this feature.
- The on-screen 'Network write' measures Firestore write acknowledgement time, **not** one-way network latency nor total speech recognition latency.
- `npm run build` could not be verified in this environment because package installation did not complete and Vite was unavailable. Run it locally after `npm install`.
