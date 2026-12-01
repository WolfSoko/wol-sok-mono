# Bacteria Wars cinematic

Blender scenes of microbes, built from Python, and the films and stills
rendered from them: footage for the game's intro and its advertising.

## The films

**The feature shots** show what the game is about, one feature each, with the
game's orange and blue colonies: hundreds of cells that flow after a
crosshair. Each is 5 seconds (120 frames, 24 fps, 1080p), without text, so it
can be captioned in any language, and comes with a poster still (its best
frame, 3840 x 2160).

| Shot                                     | Still                                          | Scene script      | Shows                                                   |
| ---------------------------------------- | ---------------------------------------------- | ----------------- | ------------------------------------------------------- |
| [Dish duel](renders/dish-duel.mp4)       | [`dish-duel.jpg`](renders/dish-duel.jpg)       | `dish_duel.py`    | two colonies, one petri dish, fighting cell by cell     |
| [Feeding](renders/feeding.mp4)           | [`feeding.jpg`](renders/feeding.jpg)           | `feeding.py`      | eat the food, grow                                      |
| [Gate boost](renders/gate-boost.mp4)     | [`gate-boost.jpg`](renders/gate-boost.jpg)     | `gate_boost.py`   | walls, a sliding gate and the boost                     |
| [Phage strike](renders/phage-strike.mp4) | [`phage-strike.jpg`](renders/phage-strike.jpg) | `phage_strike.py` | a weapon bought with DNA, fired at the crosshair        |
| [Heartbeat](renders/heartbeat.mp4)       | [`heartbeat.jpg`](renders/heartbeat.jpg)       | `heartbeat.py`    | the body chapter: a blood vessel, pushed by the pulse   |
| [Title dish](renders/title-dish.mp4)     | [`title-dish.jpg`](renders/title-dish.jpg)     | `title_dish.py`   | the app icon in 3D, with room for a title: the end card |

[`renders/bacteria-wars-reel.mp4`](renders/bacteria-wars-reel.mp4) is all six
in that order (`reel` in `shots.json`), each fading into the next: the
footage without any text, 27.5 seconds.

**The boss reveals** carry the campaign: each shows the boss of a chapter's
finale before the player first fights it, in the game's eclipse look (a
glossy black body, veins pulsing in the boss's color, a corona along its rim:
`materials.boss_cell()`), and how its weapon strikes. Each is 8.5 seconds
(204 frames): 6 of action (`ACTION = 144`), cut with close-ups of what
matters (`environment.close_up()`, switched by `stage.cuts()`), then a hold
of 2.5 to take it in. Each has its own music (D minor, under the boss's
heart, dying away in the hold; `sound/films/boss.ts`) and a poster still.

| Film                                     | Still                                          | Scene script      | Level             | Shows                                                                                       |
| ---------------------------------------- | ---------------------------------------------- | ----------------- | ----------------- | ------------------------------------------------------------------------------------------- |
| [Meltdown](renders/meltdown.mp4)         | [`meltdown.jpg`](renders/meltdown.jpg)         | `meltdown.py`     | 16 · Meltdown     | a black seed drinks the reactor's molten middle, swells, and lobs a toxin bomb at orange    |
| [Patient zero](renders/patient-zero.mp4) | [`patient-zero.jpg`](renders/patient-zero.jpg) | `patient_zero.py` | 17 · Patient Zero | one black cell in a ward divides into a colony; its phages turn orange's front into its own |
| [Leviathan](renders/leviathan.mp4)       | [`leviathan.jpg`](renders/leviathan.jpg)       | `leviathan.py`    | 24 · Leviathan    | something four times orange's size rises out of the abyss; its cryo pulse freezes orange    |

The game plays each before the first match on its level and lists it under
"How to play" once the level is reached on the ladder
(`libs/features/lazy/bacteria-game/src/lib/films/boss-film.ts`).

**The trailer**, [`renders/bacteria-wars-trailer.mp4`](renders/bacteria-wars-trailer.mp4)
(36 seconds), is a cut of its own, made from those films by a tool and
described as data (`trailer` in `shots.json`):

| From   | Is                                                                                                    | Comes in                             |
| ------ | ----------------------------------------------------------------------------------------------------- | ------------------------------------ |
| 0:00   | the first five feature shots, as in the reel: dish duel, feeding, gate boost, phage strike, heartbeat | each fading into the next            |
| 0:22.5 | the boss montage, two bars of the music: a snippet of each boss reveal (`bosses`, with its frames)    | cut hard, each cut on a beat         |
| 0:27   | the end card: the title dish, held on four seconds after its last frame (`endCard`)                   | cut hard, on the bar line            |
| 0:31.5 | the game's name over it, in the free space right of the dish, written as the game's intro writes it   | fading in, the camera standing still |
| 0:35.5 | the end                                                                                               | half a second to black               |

Each boss snippet is the most striking second or so of its film, chosen by
looking at the frames; `shows` says what they are. A snippet starts and ends
on one of the film's own cuts (`stage.cuts()` in its scene script) or well
inside a take of one camera, never a frame or two beside a cut, which would
leave a stray flash of the other camera. The hold does not freeze the
picture: from the frame where the title dish's camera stands still
(`stillFrom`) its last second plays back and forth, so the cells keep
jostling under the title. The name is the trailer's only text
(`tools/bacteria-game/cinematic/title-card.html`, drawn by a browser with the
game's face), so it is the same film in every language.

**The first cinematic**, [`renders/bacteria-fight.mp4`](renders/bacteria-fight.mp4)
(320 frames): three rod bacteria stab a coccus with poison needles inside a
blood vessel until it bursts. The Bacteria Wars Short
(`tools/bacteria-game/promo-video/short/source.mp4`) is cut from it.

**Every film has sound**, and none of it comes from a file: each film's
soundtrack is synthesised in code and seeded, so every run writes the same
sound (`tools/bacteria-game/cinematic/sound/`, on the promo videos'
synthesiser). A film has effects on its own events, at the frames its scene
script gives (the fronts meeting in the dish duel, a gulp per pellet, the
gate, the boost, each phage landing, every heartbeat), over a bed of music.
The feature shots share that music's key (A minor) and tempo (two bars per
4.5 seconds, the time from one shot's start to the next in the reel), and
each plays one chord of a progression by its place in `shots.json`: Am, F, C,
G, Em and Am again on the end card. So the reel's soundtrack is not the six
faded into each other but one piece: every shot's sound laid where the shot
starts. The trailer's is such a piece too: the five shots on their chords,
then two bars in the bosses' D minor (the fourth degree of A minor, so it
leads from the heartbeat's Em home to Am: `sound/films/boss-montage.ts`)
with the reveals' stinger on the first cut, a hit on the beat of each other
one and each boss's own sound where its snippet shows it (the toxin bomb's
whistle, patient zero's division, the cryo pulse), and on the end card the
title dish's bells, ringing through the hold, with a low note and one more
bell where the name appears. A scene script that moves an event moves its
cue in `sound/films/<name>.ts` too; a new scene needs a soundtrack there
before it renders.

## Layout

```
blender/
  microbe_kit/            reusable building blocks (Python package for Blender)
    stage.py              what a scene script starts and ends with: empty scene, collections,
                          poster frame, saving the .blend
    anim.py               keyframes, baked tracks, simple-expression drivers, visibility, fcurves
    swarm.py              colonies: cells that chase a crosshair, pile up, squeeze past walls,
                          eat, are born, fight and change sides, are struck by weapons (killed,
                          or converted: `Strike.convert_to`); simulated at build time, baked to
                          keyframes
    colonies.py           the game's team colors and the cells a colony is made of
    retouch.py            changing simulated tracks before baking: another clock, slimmer cells,
                          a lit front line, frozen cells (the cryo pulse)
    food.py               food pellets that shrink as they are eaten and light the cells round them
    levels.py             what a level is built from: walls, sliding gate leaves, gate posts with
                          a signal lamp, floor markings
    phages.py             bacteriophages (T4): meshes, materials, landing on a cell, the strike
    meshes.py             rod, sphere, needle, red blood cell, flagellum, shell fragments,
                          lathe (dishes, rings), wall bar, crosshair
    materials.py          rim-lit cells, colony cells (color and glow per cell), boss cells (the
                          eclipse look, for colonies.BOSS), toxic coccus, cytoplasm, glass, agar,
                          wall, vessel wall, blood, fog, glowing clouds, shockwave, dissolving membrane
    organisms.py          rod bacteria (needles, flagella, pili), cocci, bring_to_life()
    environment.py        petri dish, bokeh lights, blood vessel, red blood cells, colony,
                          plankton, fog, lights, camera, Cycles, bloom and motion blur
    effects.py            crosshair, heartbeat, leaking droplets, burst: flash, shockwave,
                          splash, membrane shreds
    collide.py            capsules; pushing objects apart over an animation
  scenes/                 one script per film: puts the kit together along a timeline
  build_asset_library.py  writes assets/microbe-kit.blend from the kit
  render/farm_settings.py render settings for the Flamenco farm (film or 4K still)
  render/preview.py       quick stills of a built scene on this machine
assets/
  microbe-kit.blend       asset library (Git LFS)
  blender_assets.cats.txt its catalogs
renders/                  the films (.mp4) and poster stills (.jpg), Git LFS
shots.json                the shots of the reel, in order (`reel`), the films the game
                          plays (`game`) and the trailer's cut (`trailer`)
```

## Making a shot

A scene script builds its scene from the kit and saves a .blend. Blender 5.3
(`BLENDER`, or `blender` on the PATH):

```bash
npx nx run bacteria-wars-cinematic:scene -- --scene dish_duel   # dist/bacteria-wars-cinematic/dish-duel/dish-duel.blend
npx nx run bacteria-wars-cinematic:scene -- --all               # every shot of the reel
npx nx run bacteria-wars-cinematic:preview -- --scene dish_duel --frames 1,60,120
npx nx run bacteria-wars-cinematic:asset-library                # assets/microbe-kit.blend
```

`preview` renders stills on this machine, small and with few samples, into
`dist/bacteria-wars-cinematic/<name>/previews`: look at a few frames, change
the script, look again, and only send the shot to the farm when it is right.
Without `--frames` it renders the poster frame, the one the script named with
`stage.poster()`. A .blend is rebuilt when a Python file of the project is
newer.

Scenes are random but seeded: every build gives the same scene. The first
cinematic's committed film came from earlier, stage-by-stage versions of its
script, so a build differs from it in details such as where the background
bacteria drift.

### Colonies

`swarm.simulate()` plays the game's idea in small while the scene is built:
each `Colony` has a crosshair path, its cells head for it, push each other
apart and pile up a few layers high; an `Arena` holds them with the dish's
rim, walls (a `Wall` can slide: a gate) and pillars; `Food` is eaten and
turns into newborn cells; where two colonies meet, the outnumbered cells
change sides (or die); a `Strike` kills the cells in a circle; `afloat`
colonies hang in a fluid as balls with no floor under them. The result,
`Tracks`, is plain numpy arrays per frame, which a scene may change before
`colonies.populate()` bakes them into keyframed cells (`retouch.py`, or the
pulse `scenes/heartbeat.py` lays over them). `tracks.report(frames)` prints
who has how many cells when.

```python
import sys
from pathlib import Path

sys.path.insert(0, "<repo>/apps/bacteria-wars-cinematic/blender")
from microbe_kit import colonies, environment, stage, swarm

scene = stage.reset(end=120)
cells = stage.collection(scene, "Colonies")
tracks = swarm.simulate(
    [swarm.Colony(colonies.ORANGE_TEAM, 400, (-5, 0), [(1, (-5, 0)), (120, (3, 0))]),
     swarm.Colony(colonies.BLUE_TEAM, 300, (5, 0), [(1, (5, 0)), (120, (2, 0))])],
    end=120, seed=1, team_colors=colonies.TEAM_COLORS, arena=swarm.Arena(radius=10))
colonies.populate(tracks, cells, seed=1)
environment.petri_dish(stage.collection(scene, "Dish"), 10)
```

`scenes/dish_duel.py` is the shortest complete shot to start a new one from.

### Reusing the microbes by hand

Preferences → File Paths → Asset Libraries → add
`apps/bacteria-wars-cinematic/assets`. The Asset Browser then shows the
catalogs _Microbes/Bacteria_ (a living rod bacterium, a still one, a toxic
coccus), _Microbes/Blood_ (red blood cell, blood vessel), _Microbes/Dish_
(petri dish, colony cells, food pellet, crosshair, bacteriophage),
_Microbes/Effects_ (membrane shreds that tear and dissolve) and
_Microbes/Materials_. Drag a
collection into a scene; its drivers run on the frame.

The kit keeps to keyframes and simple driver expressions, so a .blend renders
on the farm, whose Blender runs without Python auto-execution.

## Rendering

Rendering runs on the Flamenco farm inside the tailnet, never in CI: the
Manager and its shared storage are only reachable from a machine on the
tailnet.

```bash
export FLAMENCO_MANAGER=https://<manager>.<tailnet>.ts.net:8445
export FLAMENCO_STORAGE='\\<manager>\flamenco'
npx nx run bacteria-wars-cinematic:render -- --scene dish_duel           # the film
npx nx run bacteria-wars-cinematic:render -- --scene dish_duel --still   # its poster still
npx nx run bacteria-wars-cinematic:render -- --scene dish_duel --frames 61-120   # a part again
npx nx run bacteria-wars-cinematic:render -- --scene dish_duel --encode  # encode again from the frames in dist
npx nx run bacteria-wars-cinematic:render -- --scene bacteria_fight --dub   # new sound onto the film as it is
npx nx run bacteria-wars-cinematic:reel                                  # cut the reel from the films
npx nx run bacteria-wars-cinematic:trailer                               # cut the trailer from the films
```

`tools/bacteria-game/cinematic/render.ts` builds the scene, writes the farm's
settings into a copy, puts it on the shared storage, submits a
simple-blender-render job and waits. The frames gather in
`dist/bacteria-wars-cinematic/<name>/frames`; once all are there it encodes
`renders/<name>.mp4` with the scene's soundtrack (AAC, loudness-normalised to
-14 LUFS; the WAV is kept as `dist/bacteria-wars-cinematic/<name>/<name>.wav`).
A scene without a soundtrack is refused before anything is rendered. With
`--still` it renders the poster frame alone at
3840 x 2160 with twice the samples: `renders/<name>.jpg`, and lossless in
`dist/bacteria-wars-cinematic/<name>/still`. Without `--scene` it renders the
first cinematic. Commit the films and stills; the frames stay out of git.
The tool waits for the farm; if the wait is cut off, the job goes on, and
`--collect <run>` (the run is printed when the job is submitted) later takes
its frames from the storage without rendering again.

Two options need neither the farm, its storage nor Blender, only ffmpeg
(`FFMPEG`, or `ffmpeg` on the PATH):

- `--encode` encodes `renders/<name>.mp4` again from the frames already in
  `dist/bacteria-wars-cinematic/<name>/frames`, with the scene's sound: after
  a change to the soundtrack, or for a film encoded before it had one.
- `--dub` lays the scene's sound onto `renders/<name>.mp4` as it is, for a
  film whose frames are gone (the first cinematic): the video stream is
  copied, not encoded again, and sound the film already had is replaced.

`reel` cuts the films of `shots.json` from `renders/` and lays the reel's own
soundtrack under them; `-- --films <folder>` takes the films from another
folder, `--out <file>` writes the reel elsewhere.

`trailer` cuts `renders/bacteria-wars-trailer.mp4` the same way, with the
same two options, from the clips `trailer` in `shots.json` names
(`tools/bacteria-game/cinematic/trailer.ts`; the cut's arithmetic is
`trailer-cut.ts` and `reel-cut.ts`, the ffmpeg work `cutClips` in `film.ts`).
Besides ffmpeg it needs Playwright's Chromium, which draws the title. It is
no render: nothing of it comes from Blender or the farm. **Cut it again
whenever a film it takes from is rendered anew** (the five feature shots,
the three boss reveals, the title dish), then export it for YouTube (below)
and commit both files. To change the cut, change `shots.json`: look at the
boss film frame by frame first, and keep the montage at two bars (108
frames) with its cuts on beats (13.5 frames each), which
`tools/bacteria-game/cinematic/cinematic.test.mjs` checks.

`FLAMENCO_STORAGE` is the storage as this machine sees it (`{storage}` of the
farm). On Windows run it from PowerShell or cmd: Git Bash rewrites `\\host\share`
paths.

## Into the game and to YouTube

The renders stay here. What is shown elsewhere is a lighter copy, exported
from them and committed where it is used:

| Copy                                                                               | From                                | Export                                               | Is                                                                  |
| ---------------------------------------------------------------------------------- | ----------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------- |
| `apps/bacteria-game-remote/src/videos/<name>.mp4` and `.jpg`                       | the films of `game` in `shots.json` | `npx nx run bacteria-wars-cinematic:web-films`       | 1280 x 720 at 1.45 Mbit/s, and the film's first frame as its poster |
| `apps/bacteria-wars-android/store/promo-video/bacteria-wars-trailer-landscape.mp4` | `renders/bacteria-wars-trailer.mp4` | `npx nx run bacteria-wars-cinematic:youtube-trailer` | 1920 x 1080 at 2.8 Mbit/s                                           |

Both need only ffmpeg (`FFMPEG`, or `ffmpeg` on the PATH) and the renders:
run the export again and commit its files whenever a film it copies is
rendered or cut anew. A render that is missing, or is the pointer a checkout
without LFS has in its place, is refused.

The trailer has a master in `renders/` like every other film (CRF 18, Git
LFS), and its copy is exported from that, not cut straight into the store's
folder: the copy is then made by the one export every copy goes through
(`copyFilm`), the master is there to upload by hand or to export at another
size without cutting again, and the export needs no browser.

**The game** plays the title dish, the feeding shot, the first cinematic and the boss reveals
(`game` in `shots.json`; a film added there needs a place in the game too,
`libs/features/lazy/bacteria-game/src/lib/films`). Its site serves the
folder as `/videos/`: `/videos/title-dish.mp4` and, beside it, the poster a
player shows until the film starts, `/videos/title-dish.jpg`. A 5 second
film is about 1 MB, the first cinematic 2.8 MB, a poster about 60 kB.

**YouTube** gets the trailer alone, as one video: its only text is the
game's name, so the same file serves every language, and its name carries
none. It is in `videos.json` of the Android app's `store/promo-video/` as an
unlisted video that belongs to no Play listing; the Android deploy uploads
it with the promo videos (`apps/bacteria-wars-android/README.md`). The
deploy knows a video by its file's hash: a trailer cut anew is uploaded as a
new video, and the one before it stays on the channel until its owner
deletes it there. The trailer's 36 seconds weigh 13.3 MB.

What a copy keeps and what it changes (`copyFilm` in
`tools/bacteria-game/cinematic/film.ts`):

- **Sound**: copied bit for bit. It is normalised to -14 LUFS when the film
  is encoded, and encoding it again would only lose.
- **Picture**: H.264 High profile, level 4.0, `yuv420p`, two passes to the
  bit rate, the index first in the file (`+faststart`), so every browser
  plays it and starts before all of it has loaded.
- **Colours**: the films encoded from frames hold BT.601 without saying so
  (what ffmpeg writes when no matrix is named), and a player takes BT.709
  for a picture of that size, which shifts their colours a little. A copy is
  converted to BT.709 and says so; a poster is BT.601 over the full range,
  as a JPEG is by its standard. So a poster and its film's first frame are
  the same picture.
- **Dark gradients**: scaled down and at a fraction of the bits, the render's
  grain is gone, and a slow gradient near black shows bands. A copy gets a
  fine noise in its dark places only (`DITHER_*` in `film.ts`), which keeps
  them smooth and costs the bright ones nothing.

**Plain files, not Git LFS.** CI and the deploys check out without LFS, and
a build would ship the 130-byte pointer in place of a film (and the Android
deploy upload one to YouTube). So the copies are ordinary files of a size
git can hold, under paths `.gitattributes` gives no LFS filter.
`tools/bacteria-game/cinematic/web-films.test.mjs` (`npx nx test tools`)
fails when a film of `game` or its poster is missing, is a pointer, is no
H.264 film with its index first or weighs more than 3 MB (a poster: 100 kB),
when the folder holds a film `game` no longer lists, when the trailer for
YouTube is missing, weighs more than 14 MB, has a Play listing or is not
unlisted, and when a video of `videos.json` is not the file itself.

**Online only.** The game is a PWA and plays offline, the films do not: its
service worker caches none of them (`apps/bacteria-game-remote/ngsw-config.json`
has no group that matches `/videos/`, which `service-worker.spec.ts` there
keeps). A player asks for a film in parts (Range requests), Angular's
service worker answers a part from its cache with the whole file and a
plain 200, and Safari then refuses to play; prefetching would also make
every install download megabytes. A request no group matches goes to the
network as it is. Firebase Hosting caches the films for a week, as the
fonts (`firebase.bacteria-game-remote.json`): their names carry no hash, so
a film exported anew reaches every player within that week.

## Git LFS

`.blend` files and the films and stills under `renders/` go through Git LFS
(`.gitattributes`). Install git-lfs once (`git lfs install --skip-repo`); the
Husky hooks of the repository call it on checkout, commit, merge and push.
CI checks out without LFS and never needs these files: what the game and
YouTube show are the plain copies above.
