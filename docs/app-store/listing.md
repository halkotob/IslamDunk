# App Store listing: DRAFT for the owner to check

Everything App Store Connect asks for on the app's page, drafted from the game as it is. Nothing here is submitted:
read every line, change what you'd say differently, then paste it in. Character limits are Apple's; counted on 18 Dec:
promotional text 165/170, description 1158/4000, keywords 100/100, review notes 952/4000. (docs/plans/app-store.md, step 9.)

## App information

- **Name** (30): Islam Dunk
- **Subtitle** (30): Masjid League Arcade Hoops
- **Primary category:** Games → Sports. **Secondary:** Games → Arcade.
- **Bundle ID:** com.masaajidgames.islamdunk · **SKU:** islamdunk-ios
- **Content rights:** the game contains no third-party content that needs rights (the art is drawn by the game's code,
  the sounds are made by code, the font is Lilita One under the SIL Open Font License).

## Version page

**Promotional text** (170, can change any time without a review):

> Play the Masjid League: 2-on-2 arcade basketball with dunks, career story chapters, mini games and online games
> with a friend. Free to start; unlock everything once.

**Description** (4000):

> Islam Dunk is fast 2-on-2 arcade basketball set in the Masjid League. Pick your masjid, run the floor with a
> teammate, and finish at the rim with tomahawks, windmills and 360s.
>
> PLAY YOUR WAY
> • Quick Play against the CPU, with touch controls made for the phone, or a game controller
> • Career: create your player and play through the story, from the gym after Isha to the World Ummah Cup
> • Tournaments, leagues and 3 on 3
> • Mini games: HORSE, Lightning, Barakah Run, and daily and weekly challenges
> • Online: play a friend on another device with a 4-letter room code
> • Dunk Lab, custom teams and players, and your best plays saved to watch again
>
> MADE WITH CARE
> • Masjid teams, brotherhood and good character at the heart of the story
> • Hikmah challenges: answer a question about Islam for a power-up
> • Nothing to buy beyond the one unlock, no ads, no loot boxes
>
> FREE TO START
> The free game has the tutorial, Quick Play against the CPU with four teams, the start of the career story and
> Lightning. One in-app purchase unlocks everything else, forever, on all your devices (Family Sharing on). Your
> progress carries over.
>
> 50 Game Center achievements to earn.

**Keywords** (100, commas, no spaces needed):

> basketball,arcade,2v2,dunk,masjid,muslim,islamic,hoops,sports,career,story,ummah,halal,family,street

**Support URL:** a page that says how to get help (an email address is enough). _Owner: which URL?_
**Marketing URL** (optional): https://halkotob.github.io/IslamDunk/ _(only if the web version should be linked:
App Review may ask why the same game is free in a browser; leaving it out is simpler)._
**Copyright:** 2026 Masaajid Games

## In-app purchase

- **Type:** Non-Consumable · **Product ID:** com.masaajidgames.islamdunk.fullgame · **Reference name:** Full Game
- **Price:** $4.99 (owner to confirm) · **Family Sharing:** on
- **Display name** (35): Full Game
- **Description** (55): Unlock every mode, the whole story and online play
- **Review screenshot:** the unlock card (`release/appstore/iap-review.png`, made by `npm run ios:shots`)
- **Review notes:** "Unlocks the rest of the game: 2-player, 3 on 3, tournaments, leagues, Barakah Run, daily
  challenges, online play, custom teams, all teams, and the career past Chapter 0. Tap any locked mode (for example
  Tournament) to see the offer; Settings → Account → Restore purchases restores it."

## App Review information

**Sign-in required:** no (no accounts; online play signs in anonymously by itself).

**Notes** (4000):

> Islam Dunk is a free download with one non-consumable in-app purchase (Full Game) that unlocks the rest of the
> game. The free part is a complete game on its own: the tutorial, Quick Play against the CPU with four teams, the
> first chapter of the career story and the Lightning mini game.
>
> To see the purchase: from the title screen, open any mode tagged "full game" (for example Online, or Quick Play →
> 2 players) and tap "Unlock for $4.99". Restore purchases is in Settings → Account.
>
> Online play needs the full game on two devices: one taps Online → "Host: head to head" and reads out the 4-letter
> code, the other taps Online → "Join with a code" and enters it. Players can't send each other any text or voice,
> and see no names: the lobby shows only "You", "Host" and "Friend".
>
> Game Center achievements are reported when earned. Haptics can be turned off in Settings → Vibration.
>
> The game uses no tracking, no ads and no third-party analytics.

**Contact:** _owner's name, phone, email_ · **Demo account:** not needed.

## Age rating (Apple's questionnaire)

Draft answers, all "None" / "No" unless listed:
- Violence (cartoon or realistic), sexual content, profanity, horror, drugs, alcohol, tobacco, gambling, simulated
  gambling, contests, medical: **None**
- Mature or suggestive themes: **None**
- Unrestricted web access: **No** · User-generated content: **No** (team and player share codes are made from the
  game's own options) · Messaging and chat: **No** (online players see no text, names or voice from each other)
- Advertising: **No** · In-app purchases: **Yes** · Parental controls / age assurance: **No**

Expected result: 4+.

## App Privacy ("nutrition label")

Matches `ios/App/App/PrivacyInfo.xcprivacy`. **Tracking: No.** Data collected:

| Data type | Used for | Linked to the user? | Tracking? |
|---|---|---|---|
| Identifiers → User ID (Firebase's anonymous id, made when an online room opens) | App Functionality | No | No |
| Gameplay Content (the online match: positions, buttons and the score, passed between the two players through the room) | App Functionality | No | No |

Not collected: contact info, location, health, financial info, contacts, browsing or search history, purchases (Apple
handles the purchase; the game only checks it), diagnostics, usage data. Saves stay on the device (and in the
device's own backups). _Check: the anonymous id is kept only while a room is open; the Realtime Database removes a
player's entry when they leave (`onDisconnect`)._

**Privacy policy URL** (required): https://halkotob.github.io/IslamDunk/privacy.html once `privacy.html` (a draft:
fill in the date and contact email, check every line) is on `main`.

## AI disclosure

The App Store has no AI questionnaire like Steam's. If asked, or for the description, the same honest words as the
Steam content survey (`docs/steam/content-survey.md`): our ideas and design; the code, the drawn art and the text
made with AI tools and reviewed by us; sounds made by code; nothing generated while the game runs.
