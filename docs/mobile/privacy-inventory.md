# Islam Dunk for iPhone: privacy inventory (v9.37.0)

Everything the app keeps on the phone and everything it sends, for step 3 (the privacy policy and the App Store
privacy answers). A plain list, checked against the code at 9.37.0. No judgement here about what to declare.

## Stored on the phone

**Web storage** (the app's WebView, `capacitor://islamdunk`). Every key starts with `islamdunk.`:

| What | Keys |
|---|---|
| Career | `career.auto`, `career.slot1`, `careercard` (the career player's name, look and record), each with `.bak` (the previous good copy), `.at` (when it was written), and `.broken` when a value couldn't be read |
| Profile | `profile` (XP, the equipped title, ball and celebration, games and wins), `progress`, `unlocks`, `achievements`, `minis`, `tournament`, `league` |
| Your teams | `custom`: players and teams made in the creator, with the names typed for them |
| Settings | `view`, `res`, `touch`, `access`, `comfort`, `casual`, `vibration`, `sfxstyle`, `sfxpick`, `room`, `tomahawk`, `stepup`, `dribble`, `holdtap`, `teamctl`, `misswhy`, `netinfo`, `difficulty.chosen` |
| Online | `mynet` (what the player said their connection is), `lobby` (the last room code, host or guest, and when, to rejoin) |
| One-time notes | `welcomed`, `homeTip`, `persistNote`, `misswhy.note` |
| Logs and dev | `posslog` (the last possessions, only when a dev setting is on), `dev` |

**Files** in the app's Library folder. They're included in the phone's iCloud or computer backup, and not shown in the
Files app:

- `islamdunk/save.json` and `save.bak.json` (and `save.tmp.json` for a moment while writing). A copy of every
  `islamdunk.*` key above, so a career survives web storage being cleared (`mobile/ios-bridge.js`).
- `islamdunk/smoke.json` and `smoke-result.json`: only when the Simulator smoke script puts them there.

**Temporary files** in the app's Caches folder: `islamdunk-save-<date>.json` when the player exports a save. It's
written there for the share sheet, and iOS may clear it.

The app creates no keychain items, uses no iCloud documents or key-value store, and keeps no contacts, photos or
location.

## Sent over the network (only online play)

Nothing is sent to start the game or to play offline. The font and the Firebase code are inside the app.

**Firebase Realtime Database** (Google; project `islamdunk-39718`; rules in `database.rules.json`):
- **Sign-in:** anonymous, through Firebase Authentication, the first time a player hosts or joins a room. A random
  user id. The session is kept for that session only (`browserSessionPersistence`).
- **Path:** `rooms/<CODE>/peers/<user id>`, where `<CODE>` is the 4-letter room code. Each player writes only their
  own node. It's removed when they leave (`onDisconnect`) and only exists while they're in a room.
- **What's in the node:**

  | Field | What it holds |
  |---|---|
  | `role`, `code` / `join` | host or guest, and the room code |
  | `v` | the game version |
  | `rdy`, `vote`, `lph`, `go`, `bye`, `sa` | lobby state |
  | `lobby` | the host's game options, team picks, and the host's team. That can be one of the player's own created teams, with the names typed for its players. |
  | `in`, `rb`, `rbgo`, `rbend`, `rbstate`, `s` | game input and game state: stick, buttons, snapshots, rollback packets |
  | `ans` | trivia answers |
  | `taunt`, `tp` | taunts |
  | `pg` | ping timing |
  | `away` | whether the app is in the background |
  | `nq` | the network-quality note |
  | `lm` | rematch |

  WebRTC connection offers and candidates also pass through this node, and they contain IP addresses.
- No profile, career, or account name is sent. The player's name isn't sent unless it's the name of a created
  player on the host's team.

**Peer-to-peer (WebRTC)** between the two players' devices:
- Each player sees the other's public IP address.
- STUN servers find each side's public address: `stun.l.google.com`, `stun1.l.google.com`, `stun.cloudflare.com`.

**The relay credentials Worker** (`worker/ice`, Cloudflare): `GET /ice` when hosting or joining. It returns
short-lived TURN credentials. Cloudflare sees the IP address and the app's origin (`capacitor://islamdunk`). The
Worker keeps no log of its own, but its rate limit counts requests per IP for a minute.

**The TURN relay** (Cloudflare Realtime): used only when a direct link fails. It carries the game traffic and sees
both IP addresses.

**Links the player opens:** shared play links and invite links point at `https://halkotob.github.io/IslamDunk/`. If
the player shares one, whoever opens it loads the web game from GitHub Pages, which sees their IP.

**Logs:** none sent. The app writes nothing to a server. Errors go only to the device's console.

## Third-party code in the app

| Package | Version | Licence | What it does | Network |
|---|---|---|---|---|
| Capacitor (`@capacitor/ios`, `@capacitor/core`) | 9.1.1 | MIT | the app shell and the plugin bridge | none |
| `@capacitor/app` | 9.0.2 | MIT | background and foreground | none |
| `@capacitor/filesystem` (with `ion-ios-filesystem` 2.0.1) | 9.0.0 | MIT | the save file | none |
| `@capacitor/haptics` | 9.0.0 | MIT | vibration | none |
| `@capacitor/share` | 9.0.2 | MIT | the share sheet for Export save | none |
| `@capacitor/browser` | 9.0.2 | MIT | links that leave the app (SFSafariViewController) | whatever the player opens |
| `@capacitor-community/keep-awake` | 8.0.1 | MIT | screen on during matches | none |
| Firebase JS SDK (app, database, auth) | 10.12.2 | Apache-2.0 | online rooms | Firebase, only in a room |
| Lilita One font | (Fontsource 5.3.1) | OFL-1.1 | the display face | none |

- No analytics, advertising, crash-reporting or attribution SDK.
- Firebase Analytics isn't loaded. The config has a `measurementId`, but the game never imports `firebase-analytics`.

**Privacy manifest** (`ios/App/App/PrivacyInfo.xcprivacy`):
- Tracking: no.
- Required-reason API: file timestamps (C617.1), through the Filesystem plugin. Capacitor's own manifest declares
  none.
- Collected data types are left for step 3.
