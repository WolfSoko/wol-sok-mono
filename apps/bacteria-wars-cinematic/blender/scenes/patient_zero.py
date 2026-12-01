"""Patient Zero: where it all began (144 frames, 24 fps, 1080p).

The boss reveal of level 17. A quarantine ward: rows of beds in cold light,
and in the aisle between them one black cell, its crimson veins beating.
Patient zero. It divides and divides until it is half again the orange
colony's size, and as orange comes up the aisle it fires its weapon: phages
rain onto the orange front and every cell they strike turns black and joins
the boss.

    blender -b --factory-startup --python blender/scenes/patient_zero.py -- <out.blend>

Timeline:
      1- 34  macro on the one black cell in the aisle, its heart beating every 20 frames
     34- 80  it divides: a black colony spills between the beds; the camera backs off
     50- 90  orange comes up the aisle from the left
     84-100  the phages fall onto orange's front and land (crimson); poster: 100
    100-124  the strike: the cells under them flash and turn black, one after the other
    104-144  the camera rises over the ward: the boss, grown by what it took, and what is left of orange
"""
import math
import random
import sys
from pathlib import Path

import numpy as np
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from microbe_kit import anim, colonies, effects, environment, levels, materials, phages, stage, swarm  # noqa: E402

END = 144
POSTER = 100
DISH = 12.0
FRAMES = list(range(1, END + 1))
BEAT = 20

CORONA = (1.0, 0.05, 0.12)  # patient zero's crimson
WARD_LIGHT = (0.75, 0.9, 1.0)

ZERO = (0.6, -0.3)  # where patient zero lies: in the aisle
ZERO_RESERVE = 480  # it ends half again orange's size, before it takes orange's cells
BOSS_LOOKS = 1.25
DIVIDE = (34, 80)
ORANGE_CELLS = 330
ORANGE_HOME = (-8.4, 0.6)
ORANGE_FRONT = (-3.6, 0.2)  # where orange's crosshair leads it, up the aisle
STOPS = 94  # orange's crosshair stops when the phages are down

STRIKE_AT = (-4.1, 0.3)  # on orange's front
STRIKE_RADIUS = 2.4
STRIKE_FRAME = 100
WAVE = 5.0
PHAGES = 9
PHAGE_SIZE = 0.45
PHAGE_SPACING = 0.95
EARLY = 3
FALL = phages.Fall(height=8.0, frames=26, brake=1.3, sway=0.3)
LAMP_WATTS = 8.0

BEDS = [  # rows of beds across the middle, the aisles between them (the game's ward map, point-symmetric)
    swarm.Wall((x, y - 0.95), (x, y + 0.95), 0.5)
    for x, ys in [(-1.6, (-6.4, -2.6, 4.2)), (2.6, (-4.2, 2.6, 6.4))] for y in ys
]


def play() -> tuple[swarm.Tracks, swarm.Strike]:
    """Patient zero feeds (food that is never drawn) and divides; orange comes up the aisle; the
    phages' strike turns orange's front into the boss's cells."""
    feast = [swarm.Food((ZERO[0] + 0.35 * math.cos(a), ZERO[1] + 0.35 * math.sin(a)), ZERO_RESERVE // 4,
                        radius=0.35, bite=0.45) for a in np.linspace(0, 2 * math.pi, 4, endpoint=False)]
    strike = swarm.Strike(STRIKE_AT, STRIKE_RADIUS, STRIKE_FRAME, team=colonies.ORANGE_TEAM, delay=WAVE, fuse=4,
                          flash=0.12, convert_to=colonies.BOSS_TEAM)
    tracks = swarm.simulate(
        [
            swarm.Colony(colonies.ORANGE_TEAM, ORANGE_CELLS, ORANGE_HOME,
                         [(1, ORANGE_HOME), (50, ORANGE_HOME), (STOPS, ORANGE_FRONT), (END, ORANGE_FRONT)],
                         speed=0.06),
            swarm.Colony(colonies.BOSS_TEAM, 1, ZERO, [(1, ZERO), (DIVIDE[1], ZERO), (END, (-0.6, 0.0))],
                         reserve=ZERO_RESERVE, speed=0.02, spread=0.01),
        ],
        END, seed=17, team_colors=colonies.TEAM_COLORS, arena=swarm.Arena(radius=DISH, walls=BEDS), foods=feast,
        strikes=[strike], fight=swarm.Fight(start=END + 1),
    )
    boss = (tracks.team[-1] == colonies.BOSS_TEAM) & (tracks.team[0] != colonies.ORANGE_TEAM)
    tracks.radius[boss] *= BOSS_LOOKS
    zero = int(np.nonzero(tracks.team[0] == colonies.BOSS_TEAM)[0][0])
    tracks.radius[zero] *= 1.6  # the first one: big enough to fill the opening shot
    return tracks, strike


def rain(tracks: swarm.Tracks, strike: swarm.Strike, collection) -> None:
    """The phages: crimson, each on an orange cell of the front, landing as the strike reaches it."""
    sites = phages.landing_sites(tracks, colonies.ORANGE_TEAM, STRIKE_AT, STRIKE_RADIUS - 0.3, STRIKE_FRAME,
                                 PHAGES, PHAGE_SPACING)
    parts = phages.PhageParts()
    rng = random.Random(9)
    for n, cell in enumerate(sites):
        phage = phages.build(f"Phage {n + 1}", parts, collection, PHAGE_SIZE, tint=CORONA)
        fires = phages.struck_at(tracks, cell, strike) - phages.INJECTED
        touch = fires - rng.randint(0, EARLY)
        phages.land(phage, FRAMES, phages.cell_top(tracks, cell), touch, rng, FALL, wait=fires - touch,
                    lamp_watts=LAMP_WATTS)


def ward(scene, floor, rig) -> None:
    """The dish as a ward: white beds with a cold strip light, cold light from above."""
    environment.petri_dish(floor, DISH, glow_color=WARD_LIGHT, glow=6.0)
    bed = materials.wall("Bed", color=(0.8, 0.82, 0.86), edge_color=WARD_LIGHT)
    strip = materials.emission("Bed light", WARD_LIGHT, 6.0)
    for n, wall in enumerate(BEDS):
        levels.wall(floor, f"Bed {n + 1}", wall, 0.7, bed, strip)
    environment.bokeh_lights(floor, random.Random(17), 36, [WARD_LIGHT, (0.5, 0.7, 1.0), CORONA])
    environment.world(scene, (0.002, 0.003, 0.005))
    environment.light("Ward light", "AREA", (0, 0, 15), 3800, WARD_LIGHT, rig, size=14)
    environment.light("Key", "AREA", (9, -11, 9), 1300, (1.0, 0.95, 0.9), rig, size=8)
    environment.light("Crimson rim", "AREA", (8, 12, 3.5), 1200, CORONA, rig, size=6)
    heart = environment.light("Patient zero", "POINT", (*ZERO, 1.0), 0, CORONA, rig, size=0.3)
    anim.keys(heart.data, "energy", [(f, 60 + 180 * pulse(f)) for f in range(1, DIVIDE[1] + 1, 2)]
              + [(DIVIDE[1] + 20, 0)])


def pulse(frame: float) -> float:
    phase = (frame % BEAT) / BEAT
    return math.exp(-(((phase - 0.08) / 0.06) ** 2)) + 0.5 * math.exp(-(((phase - 0.28) / 0.06) ** 2))


def shoot(scene, rig, tracks: swarm.Tracks) -> None:
    """Macro on patient zero, backing off as it divides, round to orange's front for the phages,
    then high over the ward."""
    zero = np.array([*ZERO, 0.42], np.float32)
    front = np.array([*STRIKE_AT, 0.4], np.float32)
    wide = np.array([-1.6, 0.2, 0.0], np.float32)
    f = np.array(FRAMES, np.float32)

    def ease(a: float, b: float) -> np.ndarray:
        t = np.clip((f - a) / (b - a), 0, 1)
        return (t * t * (3 - 2 * t))[:, None]

    look = zero + (front - zero) * ease(70, 96)
    look = look + (wide - look) * ease(108, END)
    focus = anim.empty(rig, "Focus", look[0])
    anim.bake(focus, "location", FRAMES, look)
    camera = environment.camera_rig(scene, rig, target=look[0], focus=focus, lens=45, fstop=0.9)
    anim.bake(camera.constraints[0].target, "location", FRAMES, look)
    anim.keys(camera, "location", [
        (1, Vector((ZERO[0] + 1.0, ZERO[1] - 2.4, 0.95))),
        (34, Vector((ZERO[0] + 1.3, ZERO[1] - 2.8, 1.0))),
        (DIVIDE[1], Vector((ZERO[0] + 1.5, ZERO[1] - 6.5, 2.6))),
        (100, Vector((STRIKE_AT[0] + 2.0, STRIKE_AT[1] - 5.6, 2.4))),
        (END, Vector((1.0, -11.0, 10.5))),
    ])
    anim.keys(camera.data.dof, "aperture_fstop", [(1, 0.9), (DIVIDE[1], 1.6), (100, 1.8), (END, 4.0)])


def build() -> None:
    scene = stage.reset(END)
    cells = stage.collection(scene, "Colonies")
    weapon = stage.collection(scene, "Phages")
    floor = stage.collection(scene, "Ward")
    rig = stage.collection(scene, "Camera and lights")

    tracks, strike = play()
    tracks.report([1, DIVIDE[1], STRIKE_FRAME, END])
    rain(tracks, strike, weapon)
    colonies.populate(tracks, cells, seed=17, material=materials.boss_cell(corona=CORONA, beat=BEAT,
                                                                          vein_strength=3.0, corona_strength=1.2))
    effects.crosshair(rig, "Orange crosshair", colonies.ORANGE, FRAMES, tracks.crosshair[:, 0], height=1.8)

    ward(scene, floor, rig)
    shoot(scene, rig, tracks)
    environment.cycles(scene)
    environment.bloom(scene, 0.55)
    environment.motion_blur(scene, 0.3)
    stage.poster(scene, POSTER)
    scene.frame_set(1)


if __name__ == "__main__":
    stage.save_from_command_line("scenes/patient_zero.py", build)
