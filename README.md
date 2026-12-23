# Portfolio

**[jmbugarin.github.io/portfolio](https://jmbugarin.github.io/portfolio/)**

The front page is a small, pale bay that keeps moving. My name floats in the swell as a row of boardwalk signs, in front of the Santa Cruz Boardwalk, a sailboat and a lighthouse on a sandstone point. The theme button sends the sun down, and the signs, the rides and the lighthouse light up.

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
| `src/styles/site.css` | All the styles, with the colours at the top |
| `src/components/` | The front page scene, the navigation, the project cards and the contact footer |
| `src/scripts/coast.ts` | The scene: colours, shaders, waves and drawing |
| `src/scripts/hero.ts` | Starts, pauses and resizes the scene, and brings the projects into focus |
| `src/scripts/site.ts` | The theme button |
| `src/layouts/Base.astro` | Page head, and the inline script that applies a saved theme before first paint |
| `public/media/<project>/` | Demo videos and screenshots |
| `art/` | Blender scripts, their data, and the scripts that make the pictures |

## How the scene works

`art/coast.py` models the letters, the point with its lighthouse, the boardwalk, the sailboat and a gull. It works out how much open sky each spot can see and packs everything into one gzipped mesh. `coast.ts` unpacks the mesh in the browser and draws it.

Every colour in the scene has three values: morning, sunset and night. One number moves all of them, so the theme button can play a short sunset on the way from day to night.

The water is a grid that six long waves push up and down. Twelve shorter waves only bend the light. The letters and the boat ride the same six waves, so they sit in the water. For the reflections, the scene is first drawn upside down at half size.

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

`node art/cards.mjs` makes the pictures on the project cards. Four are crops of the screenshots in `public/media`. The Pacer chart and the Parity terminal are drawn from real output.

`art/terrain.py` downloads the elevation data again. You only need it to move the viewpoint.

## Deploy

A push to `main` builds the site and publishes it to GitHub Pages. The workflow sets `SITE` and `BASE`, and `href()` in `src/data/site.ts` adds the base path to every link.

## Data

The mountains come from USGS 3DEP elevation data through [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/).
