---
title: TileLens
started: 2026-10-21
tint: ['#f7e8c8', '#534e47']
summary: Reads a word game from the screen. Finding the best plays took a median 1.98 ms on a midgame board.
description: Reads a word-game board off the screen, draws the best plays on top of it and lays the tiles of the one you click. Everything runs on the laptop, and it makes no network requests while you play.
result:
  value: 1.98 ms
  label: median search on a mid-game 13x13 board with a 204k-word list.
stack: [Python, OpenCV, NumPy, PySide6, PyObjC, pytest]
code: https://github.com/JMBugarin/tilelens
problem: Finding the best play in a tile game means searching every legal placement of a rack against a 200,000-word list, which is easy for a computer and hopeless to do by eye before the turn runs out. The hard part is the input. Tools that need the board typed in by hand are too slow, and a tool that reads pixels will sometimes misread a tile and suggest a play that doesn't exist.
solution: TileLens watches the screen, finds and reads the board, and waits until a position agrees across three frames before it trusts it. Tiles it can't read are flagged instead of guessed, and a directed word graph (DAWG) searches the rest in a separate process. A panel lists the best plays three at a time, up to 30. Point at one to see it as ghost tiles over the live game. Click it and TileLens moves the tiles from your rack to the board, looks at the screen after each one, and leaves the play button to you. Frames stay in memory unless you save a debug dump, and nothing goes over the network while you play.
results:
  - "1.98 ms median and 5.61 ms p95 to search a mid-game 13x13 board with a 204k-word list. With screen capture and three matching frames, the panel updated a median 252 ms after a test board settled."
  - "99.9 to 100% of squares read correctly on synthetic boards in eight themes after a calibration by hand, with no wrong letter that it didn't flag."
  - "On six uncalibrated rack captures at native size, four of them from one game, all 42 top letter guesses were correct, and one was marked as uncertain. It read 38 of the 42 point values, none of them wrong."
  - "When it has to ask about a tile, the right letter is its first suggestion 92.0% of the time and one of the letters it offers 99.7% of the time, up from 32.5% and 84.9%. That's from 1,175 questions, most of them on drawn boards I hadn't tuned it on."
  - "On a real Discord board as read from the screen, with two blanks in the rack, branch-and-bound pruning cut a search from 727 ms to 199 ms with the same plays in the same order."
  - "In one real Letter League game it laid 13 plays from my clicks. Over 300 plays in the app's own test game, a tile took a median 0.96 s."
  - "More than 3,700 tests pass in CI on both macOS and Ubuntu. The fast search is checked against a brute-force solver on 400 seeded positions per run, and against a frozen copy of the old search."
struggles:
  - issue: "It read things that weren't on the board. The chat sidebar, the letterbox bars and video tiles around Discord's activity share colors with the board, so stray squares were read as tiles and one bad read could ruin a search."
    fix: "I switched to color detection of the board itself. A square only counts if it matches an empty square's own color closely, since the background is almost the same. The board is the dense stretch of such squares, and a side only ends where the line beyond it is plain background. Anything outside that stretch, and outside the game's canvas, is never read."
  - issue: "It asked me about things that aren't tiles, and I couldn't always answer. With few tiles left, the game's bag icon was the biggest shape in the rack's color, so TileLens took it for a tile. It also offered only letters it had already learned, so the right one could be missing."
    fix: "The rack finder now drops shapes that aren't solid and square or don't match the size of the rack before. The panel ranks every letter by how well it fits the picture, has a button for the whole alphabet, and stops asking about a picture once you click Not a tile."
  - issue: "The board kept growing. Letter League adds columns and rows as words near an edge (a 27x19 board became 30x19), so a fixed layout cut the board short."
    fix: "The profile can repeat its pattern into extra room around the board, and TileLens re-measures the board's edges on the squares themselves every 0.7 s without searching for the board again. A panel covering the top rows leaves that side open instead of cutting the board short."
  - issue: "The spinning star on the start square blocked every suggestion at the start of a round, because it was read as an unreadable tile."
    fix: "A star on a square that still has its own color now counts as an empty square, and as a sign that no word has been played yet."
  - issue: "Scores came out wrong. Played tiles show the value they scored with premiums applied, and the game counts that number again when the tile is reused."
    fix: "TileLens reads a value per tile and falls back to the letter's own value when it can't. It matched the game's score on a real game (90 after three turns, and 11 for a play the plain values scored 8)."
  - issue: "Searches on real boards were slow. On the grown Discord board with two blanks in the rack, one search took about 700 ms, the slowest step in the live loop."
    fix: "I added branch and bound: for each row the search precomputes an overestimate of what the rest of a word could still score and skips branches that can't reach the current top three, plus a capped cache of cross-check letter sets. That board now takes about 200 ms. A frozen copy of the old search and the brute-force solver pin the exact placements, scores and tie order."
  - issue: "Laying the tiles means moving the player's mouse, and an old plan could drop a tile on the wrong square."
    fix: "TileLens plans again from a new look at the screen after every tile. It stops when you move the mouse, press Escape or the board moves, and it never presses the game's play button."
  - issue: "In the first real game it stopped halfway through a word. It had laid an L and then read it as an I, so it thought the wrong tile was on the square."
    fix: "A laid tile may now look like a part of its letter, but only if the rack shows that the right tile left it and no other missing tile could look the same. I still don't know why that L looked like an I."
next:
  - "Play more real games with the tile laying. The final check for misread tiles is stricter than the one I played with, and it has only run in the app's own test game."
  - "Look past this turn: rack-leave evaluation and opponent modeling, since it only maximizes the current turn's score today."
  - "Let it learn the game's real dictionary, so rejected words get blocked and missing valid words get allowed."
  - "Add more games through the profile format, instead of one game's colors and layout."
  - "Support Windows and Linux capture. Reading a live screen has only been tested on macOS with Apple silicon."
  - "Test on more machines and in Discord's own fullscreen, which live testing hasn't covered."
media:
  - kind: video
    group: demo
    src: media/tilelens/tilelens-discord-live.mp4
    poster: media/tilelens/discord-live-02-1600.webp
    alt: Recording of TileLens drawing suggested plays over a live Letter League game in Discord
    caption: A live Letter League game in Discord, recorded on November 11, 2026. About 50 seconds, real time. Player card blurred. This was before the panel could show more than three plays or lay the tiles.
    width: 1536
    height: 972
  - kind: image
    group: interface
    src: media/tilelens/discord-live-01-1600.webp
    alt: TileLens drawing a suggested play as ghost tiles over a Letter League board, with its panel listing the top three plays.
    caption: Ghost tiles for the top suggestion, and the panel with the three best plays and their scores.
    width: 1600
    height: 1012
  - kind: image
    group: interface
    src: media/tilelens/discord-live-04-1600.webp
    alt: TileLens panel in its aligning state with placeholder rows while it finds the board.
    caption: Aligning. Nothing is suggested until the board has been found and read.
    width: 1600
    height: 1012
  - kind: image
    group: interface
    src: media/tilelens/discord-live-03-1600.webp
    alt: TileLens in its frosted-glass panel suggesting MAVIN as ghost tiles below the AEROBIA word on the board.
    caption: A second suggestion, drawn as ghost tiles, with the glass panel listing the next best plays.
    width: 1600
    height: 1012
---
### Decisions

- **Correctness before coverage.** Unclear tiles are flagged and search works around them. A valid play can be missed until the doubt is resolved.
- **Never show stale results.** When the board moves the preview clears at once, so a suggestion can't drift off it.
- **One turn, done well.** Interrupted searches are labeled "best found so far".
- **The player takes the turn.** A click lays the tiles and stops there. Discord forbids automating a normal account and can ban it for this. The app says so, and a setting turns it off.
- **Local only.** The overlay is excluded from its own captures.

### Limits

- macOS on Apple silicon only, tested live on one machine.
- Discord forbids automating a normal account and can ban it for that. The README and the app say so.
- A side project for practice and learning. It is not meant for ranked play and is not affiliated with any game.
