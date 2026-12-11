# Steam store page: text draft (for the owner to edit and approve)

Plan: `docs/plans/steam.md` step 6. Everything here is a draft. Each claim matches what the game has today (checked
11 Dec against the game's menus and data); if a feature changes, change it here too, because Valve's build review
checks that every feature the page claims works in the build. Pasted into Steamworks > Store Page.

## Name

Islam Dunk

## Short description (Steam's limit: 300 characters)

> Fast 2-on-2 arcade basketball in the masjid league. Dunk, block and pass your way through a story career at Masjid
> Al-Amanah, run the Barakah Run, play a friend on the couch or online, and answer Islamic trivia for power-ups.

(225 characters.)

## About This Game

> **Islam Dunk** is arcade basketball with heart: two on two, big dunks, quick steals, and a story about a young
> player, a masjid and the brothers who play for it.
>
> **Your career at Masjid Al-Amanah.** Start as the new kid, make the team, and take Al-Amanah from the masjid league
> to the state league and the national tournament. Train in the gym, keep up your salah, help build up the masjid,
> and grow with the brothers around you.
>
> **Pick up and play.** Quick games against the CPU, a knockout tournament of 4 or 8 teams, or a full league with a
> final. Eight masjid teams, each with its own players and style.
>
> **The Barakah Run.** One run of games against tougher and tougher teams, with power-ups won by answering Islamic
> trivia right. How far can your team go?
>
> **Play together.** Co-op or versus with a friend on the same screen, head to head 1 on 1, or online with a join
> code. Online play is for players who own the game.
>
> **Mini games.** Lightning, HORSE and King of the Court. Plus a daily scenario and a daily hot spot challenge.
>
> **Made to be played your way.** Full controller support (Steam Deck included), keyboard and mouse, 50
> achievements, Steam Cloud saves, and settings for difficulty, controls, accessibility, sound and display.
>
> **Early Access:** the game is playable from start to finish of what's there now, and it keeps growing. See below.

## Early Access questions (Steamworks asks these)

**Why Early Access?**
> Islam Dunk is fully playable today, and we want players in it while we keep building: more story, more teams and
> modes, and tuning the feel of every dunk and block from what players tell us.

**Approximately how long will this game be in Early Access?**
> About a year. *(Owner: set your own estimate.)*

**How is the full version planned to differ from the Early Access version?**
> More career chapters, more teams and venues, more mini games, 3 on 3 out of beta, and more trivia. Online play
> with players who bought the game on other official stores.

**What is the current state of the Early Access version?**
> Complete career chapters 0 to 4 *(owner: check which are complete before submitting)*, quick play, tournaments,
> leagues, the Barakah Run, three mini games, daily challenges, local and online two-player, 50 achievements and
> Steam Cloud saves.

**Will the game be priced differently during and after Early Access?**
> *(Owner's decision. A common answer: "The price may rise as the game grows; anyone who buys during Early Access
> keeps everything that's added.")*

**How are you planning on involving the Community in your development process?**
> Steam discussions and reviews, and the feedback players send from the game. We read them and patch often.

## Tags (Steam allows up to 20; the first few matter most)

Sports, Basketball, Arcade, Casual, Local Multiplayer, Local Co-Op, Online PvP, Co-op, Controller, 2D, Singleplayer,
Family Friendly, Story Rich, Early Access, Cute, Colorful, Fast-Paced, Indie, Character Customization, Score Attack.
*(Owner: drop any that don't fit. Steam players' own tags take over after launch.)*

## Features to tick (Store Page > Basic Info)

Valve's build review checks each one, so tick only what works in the uploaded build:
- [x] Single-player
- [x] Online PvP, Online Co-op (join code; owners only once the pass is switched on: `worker/ice/README.md`)
- [x] Shared/Split Screen PvP, Shared/Split Screen Co-op (two players on one screen)
- [x] Full controller support
- [x] Steam Achievements (once they're set up: `steam/README.md`, step 7)
- [x] Steam Cloud (once it's set up: `steam/README.md`, step 8)
- [ ] Remote Play Together: it should work (it streams the shared-screen modes), but tick it only after testing it
- [ ] Cross-Platform Multiplayer: when another store's build plays online with the Steam build
- [ ] Steam Trading Cards, Workshop, Leaderboards, In-App Purchases: not in the game

## Languages

English (interface, full audio: none; the game has no voice-over, only sound effects made by code).

## System requirements

| | Minimum | Recommended |
|---|---|---|
| OS | Windows 10 (64-bit); Ubuntu 22.04 or newer, SteamOS | Windows 11; SteamOS (Steam Deck) |
| Processor | 2 cores, 2 GHz | 4 cores |
| Memory | 4 GB RAM | 8 GB RAM |
| Graphics | Any GPU with up-to-date drivers | |
| Storage | 400 MB | 400 MB |
| Network | Broadband for online play | |

(The game runs on Electron 45. Its folders are about 330 MB on Windows and 290 MB on Linux.)

## Content survey and AI disclosure

`docs/steam/content-survey.md`.

## Still to come in the kit

The capsules and library art (after the owner picks look A or B), 5+ screenshots at 1920×1080 (`npm run
steam:shots` once the art direction is set; the samples are in `release/steam/art/`), and a trailer.
