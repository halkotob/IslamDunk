# Arcade pitch: store art round 2 and a soundtrack direction (17 Dec)

The owner asked for art and music that are more fun and arcade, compared with arcade sports games. The page shown to
the owner is a claude.ai artifact (private); this is the record. Nothing here is in the game yet.

## Art: three new looks (`tools/steam-art-arcade.mjs`, into `release/steam/art-arcade/`)

Drawn from the same seeded dunk as looks A and B (`tools/steam-art.mjs`). Capsules carry only the logo.
- **C Slam Burst:** a sunburst and comic halftone behind the dunk in a tilted, ink-outlined panel; the ball on fire;
  the logo with a dark ink shadow. The loudest at thumbnail size.
- **D Neon Night:** an arcade cabinet at night: a neon grid floor, scanlines and a night tint on the court, the logo
  glowing pink.
- **E Face-Off:** the two teams' colours split by a lightning seam, the play between them.
`--font` serves Lilita One (the game's display face, from Google Fonts on the web) from a local file where Google Fonts
can't be reached; without it the capsules use the fallback face. Same option on `tools/steam-trailer.mjs`.

## Music: drums and voices first (`tools/steam-music.mjs`, into `release/steam/music/`; follow-up AU1)

Made by code, rendered offline (OfflineAudioContext), each mix levelled to about -18 LUFS. Percussion and crowd only by
default (many Muslim players avoid instruments): daf, darbuka (maqsum), claps, snaps, stomps, shakers, "HEY!"/"HO!"
crowd shouts. An arcade synth layer (bass and lead) is rendered on its own, to compare, never mixed in by default.
- **Tip-Off** (menus, 100 BPM), **Fast Break** (games, 128 BPM, three stems that share one gain: bed, drive, hype;
  each runs the whole loop for the game to fade in), **On Fire** (last minute, 150 BPM).
- Suggested settings: Music Off / Voices and drums / Full (with the synth layer).
- `tools/steam-trailer.mjs --music a.mp3,b.mp3` lays a soundtrack under the trailer (Fast Break into On Fire).

## Comparisons (energy and feel only; no names, logos, characters, art, music or announcer lines are taken)

| Game | What it does | Ours |
|---|---|---|
| NBA Jam | 2-on-2, the "on fire" heat-up, oversized dunks, an attract mode | ON FIRE and named dunks exist; the art adds fire on the ball and loud type |
| NBA Street | street style, trick moves, a soundtrack with swagger | named moves, crowd chants; swagger through drums and voices |
| Windjammers | neon 90s arcade sport, bright and readable | look D's night-arcade colours, on our own court and logo |
| Mario Strikers / Hoops | cartoon power-ups that change a game for a moment | Hikmah challenges and their power-ups |
| Taiko and drumline games | percussion alone can carry the hype | the music direction |

## Waiting on the owner

The look (A to E, or a mix), the sound (drums and voices only, or with the synth layer as an option), and where the
cues play. Then: the full kit at every size, and the music in the game (a Music bus with its own slider, the three
settings, the stems faded by the score and the clock: `audio-design` skill).
