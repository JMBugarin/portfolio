# Portfolio

**[jmbugarin.github.io/portfolio](https://jmbugarin.github.io/portfolio/)**

The page is a sheet of paper with my name cut out of it. Behind the letters is Santa Cruz in layered paper. Six of the letters open a project, and the O turns the lights off.

It is a static Astro 7 site with one small script. I modelled and rendered the paper in Blender, from the Python scripts in `art/`.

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
| `src/data/art.ts` | Looks up artwork, and turns letter outlines into SVG paths and CSS clip paths |
| `src/components/Hero.astro` | The name: scene layers, paper cover and letter links |
| `src/scripts/site.ts` | Lights switch, letter hints, parallax and the opening cut |
| `src/layouts/Base.astro` | Page head, and the inline script that applies a saved lights choice before first paint |
| `public/media/<project>/` | Demo videos and screenshots |
| `art/` | Blender scripts, their data and the encoder |

## How the name works

The scene is a set of images with an SVG cover on top. The cover is filled with the page colour and has a hole for each letter. Blender writes the outlines to `src/data/outlines.json` from the same geometry it renders, so the holes, the links and the focus rings all match the picture.

Day and night are two renders of one scene. `<source>` elements choose between them with `prefers-color-scheme`, so the right one loads without JavaScript. The lights switch stores a choice in `localStorage`, and `applyLights` points those media queries at it.

Phones get a different cut of the name, four rows instead of two, from their own renders.

## Change the art

You need Blender 4.5. The scripts render on Metal. On another GPU, change the device in `art/paper.py`.

```sh
blender -b --factory-startup -P art/scenes.py -- 100 pacer tall-day
node art/encode.mjs pacer tall-day-flat
```

The first number is the render size in percent. Each project window is a function in `art/scenes.py`, and `wide-day`, `wide-lit`, `tall-day` and `tall-lit` are the four versions of the name. If you change a letter shape, run the `outlines` scene too.

The campus terrain, the walking route and the bus routes come from a [Classmap](https://github.com/JMBugarin/ucsc-campus-router-v2) checkout:

```sh
python3 art/prep.py ../ucsc-campus-router-v2 art/data
```

## Deploy

A push to `main` builds the site and publishes it to GitHub Pages. The workflow sets `SITE` and `BASE`, and `href()` in `src/data/site.ts` adds the base path to every link.

## Data

Campus paths © OpenStreetMap contributors (ODbL). Elevation from USGS 3DEP. Bus routes from Santa Cruz METRO (CC BY 4.0).
