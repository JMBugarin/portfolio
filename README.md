# Portfolio

**[jmbugarin.github.io/portfolio](https://jmbugarin.github.io/portfolio/)**

The front page is a small black and white bay that keeps moving. My name floats in the swell, gulls circle a lighthouse, and a sailboat drifts past behind the letters. The theme button turns day into night and lights the lamp.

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
| `src/components/` | The front page scene, the navigation, and pictures with a light and a dark version |
| `src/scripts/coast.ts` | The scene: shaders, waves and drawing |
| `src/scripts/hero.ts` | Starts, pauses and resizes the scene |
| `src/scripts/site.ts` | The theme button |
| `src/layouts/Base.astro` | Page head, and the inline script that applies a saved theme before first paint |
| `public/media/<project>/` | Demo videos and screenshots |
| `art/` | Blender scripts, their data, and the scripts that pack the images |

## How the scene works

`art/coast.py` models the letters, the lighthouse, its jetty, the sailboat and a gull. It works out how much open sky each point can see and packs everything into one gzipped mesh. `coast.ts` unpacks the mesh in the browser and draws it in shades of grey.

The water is a grid that six long waves push up and down. Sixteen shorter waves only bend the light. The letters and the boat ride the same six waves, so they sit in the water. For the reflections, the scene is first drawn upside down at half size.

Day and night are the two ends of one number in the shaders, so the theme button can fade between them. The choice is saved in `localStorage`, and `applyTheme` points every `prefers-color-scheme` query at it. Without a saved choice the system setting decides, and the right pictures load even without JavaScript.

A still picture of the scene shows first. It stays for visitors who prefer reduced motion or have no WebGL2. `site.css` frames it so that the whole name fits in any window, and the live scene lines up with it. The scene stops when it is off screen or when you press pause, and a slow device gets fewer pixels.

## Change the art

You need Blender 4.5. The scripts use Metal. On another GPU, change `compute_device_type` in `art/coast.py` and `art/objects.py`.

```sh
blender -b --factory-startup -P art/coast.py             # the scene
blender -b --factory-startup -P art/objects.py -- pacer  # one project card, or all of them without a name
node art/encode.mjs                                      # packs the card renders
```

The first script also saves the model to `art/out/coast.blend`, so you can open it in Blender.

The stills and the link preview are screenshots of the live scene. Take them again after you change it:

```sh
npm run build
npm run preview        # leave this running
node art/poster.mjs    # in a second terminal
```

`art/terrain.py` downloads the elevation data again. You only need it to move the viewpoint.

## Deploy

A push to `main` builds the site and publishes it to GitHub Pages. The workflow sets `SITE` and `BASE`, and `href()` in `src/data/site.ts` adds the base path to every link.

## Data

The mountains, and the ground on the Classmap card, come from USGS 3DEP elevation data through [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/).
