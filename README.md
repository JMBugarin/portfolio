# Portfolio

**[jmbugarin.github.io/portfolio](https://jmbugarin.github.io/portfolio/)**

The front page is a small, pale bay that keeps moving. Its waves and tide follow the real ones in Monterey Bay, which a small Go service reads from a NOAA buoy and a tide gauge. My name floats in the swell as a row of boardwalk signs, in front of the Santa Cruz Boardwalk, a sailboat and Walton Lighthouse on its stone jetty. The letters come up out of the water together when the page opens. They send one long swell across the bay, and a few seconds later it rocks the sailboat drifting past. You can pull the boat along or tap it to hear its horn, and the keyboard can do both. The theme button and the lighthouse both send the sun down, and the signs, the rides and the lighthouse light up, with a green lamp like the real one.

It is a static Astro 7 site. The scene is plain WebGL2 with no 3D library, and Python scripts model everything in Blender. [How I made this](https://jmbugarin.github.io/portfolio/bay/) shows the wireframe under the picture.

## Run it

```sh
npm install
npm run dev
npm run build    # type check, then static build
npm run e2e      # Playwright against the built site in Chrome, Firefox and WebKit (npx playwright install firefox webkit)
```

## Where things are

| Path | What it holds |
| --- | --- |
| `src/content/projects/*.md` | One file per project. `src/content.config.ts` has the schema |
| `src/data/site.ts` | Name, links and toolbox |
| `src/data/projects.ts` | Puts the projects in order, newest first |
| `src/styles/site.css` | All the styles, with the colours at the top |
| `src/components/` | The scene, the navigation, my portrait, the project cards, the small diagrams and the contact footer |
| `src/scripts/coast.ts` | The scene: colours, shaders, waves and drawing |
| `src/scripts/motion.ts` | The letters' jump, the rings and the flicker. It needs no graphics, so the tests import it |
| `src/scripts/sea.ts` | Turns the readings into the scene's swell and tide, and into words |
| `src/scripts/shore.ts` | How far each spot of water is from the jetty at any tide, for the foam |
| `src/scripts/hands.ts` | Pulling the boat, its horn, and the lighthouse as a switch |
| `src/scripts/hero.ts` | Starts, pauses and resizes the scene, and asks for new readings |
| `src/scripts/site.ts` | The theme button and the slider for the time of day |
| `src/pages/bay.astro` | The page about how the scene was made |
| `src/layouts/Base.astro` | Page head, and the inline script that picks the theme before first paint |
| `public/media/<project>/` | Demo videos and screenshots |
| `art/` | Blender scripts, their data, and the scripts that make the pictures |
| `sea/` | The Go service that reads the buoy and the gauge |

## How the scene works

`art/coast.py` models the letters, the jetty with Walton Lighthouse, the boardwalk, the sailboat and a gull. It works out how much open sky each spot can see and packs everything into one gzipped mesh. `coast.ts` unpacks the mesh in the browser and draws it.

The jetty is a rubble core under a concrete walk, faced with quarry stone. From the harbour, where the camera is, you see mostly stone, so only a few small four-legged jacks sit in it. A pile of them runs down the sea end into the water. Most of the real ones are on the far side, where only a few tips show over the crest. A jack is dropped onto the stone below it until its legs touch, and any leg left hanging gets a stone under it, so none float. More stone goes on under the water, because the lowest tides uncover it. The lighthouse has the real proportions: a tapering white tower with a teal band under the gallery, a green lamp and a bronze cap. The boardwalk follows photographs of the real one: the Casino and its dome, the Giant Dipper with a train that goes round its track, the Ferris wheel, the Double Shot and the Logger's Revenge.

Every colour in the scene has three values: morning, sunset and night. One number moves all of them, so the theme button can play a short sunset on the way from day to night. The live scene stops anywhere on that way, by the height of the sun or by the slider under the water. The palette is built on the lighthouse's teal: an aqua sky, teal water and green-grey hills, with the coral signs as the one warm colour by day.

The water is a grid that six long waves push up and down. Twelve shorter waves only bend the light. The letters and the boat ride the same six waves, so they sit in the water. The first of the six is the swell, and it follows the buoy. The foam round the jetty comes from the shape of the stones at the height of the tide, so it moves when the tide does. For the reflections, the scene is first drawn upside down at half size.

Each letter is a damped spring that starts under water. They are let go 0.035 s apart from left to right, so the name comes up almost as one. Together they send a single swell over the water, shaped like a stadium round the whole name. It is one broad crest, about eight letter heights across, and it moves at 4.4 letter heights a second. Short ripples ride on it so that you can see it pass. The water shader draws it, and the boat reads the same formula on the CPU. The swell pushes the boat like a pendulum with a period of about four seconds, so it starts to rock about five seconds after the name comes up and settles over the next eight. All the while the boat drifts to the right, behind the jetty, out of the picture and back in on the left. At night, about every five seconds, one letter's bulbs dip a few times, like a loose bulb. The schedule comes from a hash of the time, so it needs no state and `motion.ts` can be tested without a browser.

The theme follows the sun over the real bay: light from sunrise to sunset at Walton Lighthouse, wherever the visitor is. `sunset` works out the sun's height from the date, so it needs no request and runs before first paint. The tests compare it with the US Naval Observatory's times. The light page is brightest at solar noon and fades to sunset colours as the sun goes down, while the bulbs slowly come on. In the morning it goes the other way. `--dim` carries that from 0 to 1, for the page and for the scene. At night nothing fades. An open page follows once a minute. The theme button and the slider override the sun, and that choice is saved in `localStorage`. Switching back to the theme that matches the sun clears it, so the page follows the sun again. A page that stays light by choice keeps its noon colours. The slider runs from noon over sunset to night and saves its hour the same way, and putting it back where the sun is clears it. Past sunset the page turns dark and the scene skips the part of dusk where no text colour is easy to read on the sky. `applyTheme` points every `prefers-color-scheme` query at the theme. Without JavaScript the system setting decides.

A still picture stands in for visitors who prefer reduced motion, have no WebGL2 or run no scripts. Nobody else downloads it. `site.css` sizes its frame so that the whole name fits in any window, and the live scene lines up with that frame. The scene stops when it is off screen or when you press pause. A slow device gets fewer pixels, and the still picture if that isn't enough.

## The real sea

`sea/` is a Go service with no dependencies. It reads the buoy about every ten minutes and the gauge about every six, keeps the last good answers in memory and serves both as one short JSON document. The page can't read the buoy by itself, because NOAA sends that file without a CORS header. If the buoy goes quiet, the answer says when its last reading was, and after a day it is left out. If the gauge goes quiet, the service works out the level from NOAA's predicted tides. [`sea/README.md`](sea/README.md) has the rest.

`sea.ts` puts the answer into the scene's units. The swell keeps its real direction, and its real period as long as that is between 5 and 22 seconds. Its length grows with the period and its height with the real height, at about a quarter of life size, and it may never get steep enough to tip a letter over. The tide moves the jetty instead of the water, so the name stays where it is in the window. A new reading takes eight seconds to arrive: the old swell lies down, the new one gets up, and the tide creeps over.

Without an answer, or with one that is out of date, the scene shows a calm day and says nothing about the bay. The tests answer in place of the service, so none of them depends on the weather.

To run the page against your own copy of the service:

```sh
(cd sea && go run .) &
PUBLIC_SEA_URL=http://localhost:8080/v1/sea npm run dev
```

## Change the art

You need Blender 4.5. The script uses Metal. On another GPU, change `compute_device_type` in `art/coast.py`.

```sh
blender -b --factory-startup -P art/coast.py
```

It also saves the model to `art/out/coast.blend`, so you can open it in Blender.

The stills and the link preview are screenshots of the live scene. Take them again after you change it:

```sh
npm run build
npm run preview        # leave this running
node art/poster.mjs    # in a second terminal
```

The homepage features Pacer first. Latest Work and the remaining cards use newest-first order by the `started` date in their front matter, which is the date of the first commit. The cards show it as a month.

`node art/cards.mjs` makes the pictures on the project cards. Four are crops of the screenshots in `public/media`. The Pacer chart and the Parity terminal are drawn from real output.

`art/terrain.py` downloads the elevation data again. You only need it to move the viewpoint.

## Deploy

A push to `main` builds the site and publishes it to GitHub Pages. The workflow sets `SITE` and `BASE`, and `href()` in `src/data/site.ts` adds the base path to every link. The service in `sea/` runs beside Classmap Transit on one small server and is [deployed by hand](sea/README.md#deploy).

## Data

The mountains come from USGS 3DEP elevation data through [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/). The waves come from [NOAA buoy 46236](https://www.ndbc.noaa.gov/station_page.php?station=46236), and the tide from [NOAA gauge 9413450](https://tidesandcurrents.noaa.gov/stationhome.html?id=9413450).
