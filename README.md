# Portfolio

**[jmbugarin.github.io/portfolio](https://jmbugarin.github.io/portfolio/)**

The front page is a small, pale bay that keeps moving. My name floats in the swell as a row of boardwalk signs, in front of the Santa Cruz Boardwalk, a sailboat and Walton Lighthouse on its stone jetty. The letters come up out of the water together when the page opens. They send one long swell across the bay, and a few seconds later it rocks the sailboat drifting past. Every few seconds the bulbs of one letter flicker. The theme button sends the sun down, and the signs, the rides and the lighthouse light up, with a green lamp like the real one.

It is a static Astro 7 site. The scene is plain WebGL2 with no 3D library, and Python scripts model everything in Blender.

## Run it

```sh
npm install
npm run dev
npm run build    # type check, then static build
npm run e2e      # Playwright against the built site, needs Chrome
```

## Where things are

| Path | What it holds |
| --- | --- |
| `src/content/projects/*.md` | One file per project. `src/content.config.ts` has the schema |
| `src/data/site.ts` | Name, links and toolbox |
| `src/data/projects.ts` | Puts the projects in order, newest first |
| `src/styles/site.css` | All the styles, with the colours at the top |
| `src/components/` | The front page scene, the navigation, my portrait, the project cards and the contact footer |
| `src/scripts/coast.ts` | The scene: colours, shaders, waves and drawing |
| `src/scripts/motion.ts` | The letters' jump, the rings and the flicker. It needs no graphics, so the tests import it |
| `src/scripts/hero.ts` | Starts, pauses and resizes the scene |
| `src/scripts/site.ts` | The theme button |
| `src/layouts/Base.astro` | Page head, and the inline script that applies a saved theme before first paint |
| `public/media/<project>/` | Demo videos and screenshots |
| `art/` | Blender scripts, their data, and the scripts that make the pictures |

## How the scene works

`art/coast.py` models the letters, the jetty with Walton Lighthouse, the boardwalk, the sailboat and a gull. It works out how much open sky each spot can see and packs everything into one gzipped mesh. `coast.ts` unpacks the mesh in the browser and draws it.

The jetty is a rubble core under a concrete walk, faced with quarry stone. From the harbour, where the camera is, you see mostly stone, so only a few small four-legged jacks sit in it. A pile of them runs down the sea end into the water. Most of the real ones are on the far side, where only a few tips show over the crest. A jack is dropped onto the stone below it until its legs touch, and any leg left hanging gets a stone under it, so none float. The lighthouse has the real proportions: a tapering white tower with a teal band under the gallery, a green lamp and a bronze cap. The boardwalk follows photographs of the real one: the Casino and its dome, the Giant Dipper with a train that goes round its track, the Ferris wheel, the Double Shot and the Logger's Revenge.

Every colour in the scene has three values: morning, sunset and night. One number moves all of them, so the theme button can play a short sunset on the way from day to night. The palette is built on the lighthouse's teal: an aqua sky, teal water and green-grey hills, with the coral signs as the one warm colour by day.

The water is a grid that six long waves push up and down. Twelve shorter waves only bend the light. The letters and the boat ride the same six waves, so they sit in the water. For the reflections, the scene is first drawn upside down at half size.

Each letter is a damped spring that starts under water. They are let go 0.035 s apart from left to right, so the name comes up almost as one. Together they send a single swell over the water, shaped like a stadium round the whole row. It is one broad crest, about eight letter heights across, and it moves at 4.4 letter heights a second. Short ripples ride on it so that you can see it pass. The water shader draws it, and the boat reads the same formula on the CPU. The swell pushes the boat like a pendulum with a period of about four seconds, so it starts to rock about five seconds after the name comes up and settles over the next eight. All the while the boat drifts to the right, behind the jetty, out of the picture and back in on the left. About every five seconds one letter's bulbs dip a few times, like a loose bulb. The schedule comes from a hash of the time, so it needs no state and `motion.ts` can be tested without a browser.

The theme choice is saved in `localStorage`, and `applyTheme` points every `prefers-color-scheme` query at it. Without a saved choice the system setting decides, even without JavaScript.

A still picture stands in for visitors who prefer reduced motion, have no WebGL2 or run no scripts. Nobody else downloads it. `site.css` sizes its frame so that the whole name fits in any window, and the live scene lines up with that frame. The scene stops when it is off screen or when you press pause, and a slow device gets fewer pixels.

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

Projects are listed newest first by the `started` date in their front matter, which is the date of the first commit. The cards show it as a month.

`node art/cards.mjs` makes the pictures on the project cards. Four are crops of the screenshots in `public/media`. The Pacer chart and the Parity terminal are drawn from real output.

`art/terrain.py` downloads the elevation data again. You only need it to move the viewpoint.

## Deploy

A push to `main` builds the site and publishes it to GitHub Pages. The workflow sets `SITE` and `BASE`, and `href()` in `src/data/site.ts` adds the base path to every link.

## Data

The mountains come from USGS 3DEP elevation data through [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/).
