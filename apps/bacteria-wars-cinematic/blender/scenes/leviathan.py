"""Leviathan: something huge lives down in the abyss (204 frames, 24 fps, 1080p).

The boss reveal of level 24, the campaign's finale. Deep, dark water, marine
snow drifting past; the orange colony floats in it as a ball. Far below,
something glows. The leviathan rises out of the dark, four times orange's
size, black, veined and ringed by an icy corona, and breathes its cryo
pulse: a wave of frost sweeps through orange, and the cells it reaches hang
frozen where they were, while the rest flees upwards.

    blender -b --factory-startup --python blender/scenes/leviathan.py -- <out.blend>

The colonies are simulated afloat in the plane the camera looks at (x to the
right, y up) and turned upright by a pivot: the cells, the crosshair and the
frost are its children.

Timeline:
      1- 40  sinking through the dark beside orange; a cyan glow far below
     40- 96  the leviathan rises into the frame, filling it; the camera backs off and down
     56- 72  cut: close over its back, veins and icy corona rising out of the dark
         100 the cryo pulse: a frost shell bursts out of it
    100-124  the frost sweeps through orange: the cells it reaches freeze, white-blue
    114-130  cut: close on orange, its cells freezing one after another
    104-144  the rest of orange flees upwards; the leviathan hangs beneath it; poster: 112
    144-204  the hold: the frozen cells hang in the dark; the camera drifts further back
"""
import math
import random
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from microbe_kit import anim, colonies, effects, environment, materials, meshes, retouch, stage, swarm  # noqa: E402

ACTION = 144  # the reveal itself; then the hold, to take in what was seen
END = 204
POSTER = 112
FRAMES = list(range(1, END + 1))
BEAT = 26  # a slow, huge heart

CORONA = (0.25, 0.85, 1.0)  # the cold of the deep
ICE = (0.62, 0.86, 1.0)
WATER = (0.03, 0.16, 0.22)

ORANGE_CELLS, LEVIATHAN_CELLS = 380, 1500  # four times orange's size
BOSS_LOOKS = 1.3
GROWN = 2.0  # the leviathan is drawn this much bigger round its middle than it is simulated: a colossus
ORANGE_PATH = [(1, (-2.6, 2.4)), (60, (-2.2, 3.2)), (100, (-2.6, 3.6)), (ACTION, (-4.6, 7.2))]
RISES = [(1, (2.0, -19.0)), (40, (2.0, -16.5)), (90, (1.3, -1.6)), (ACTION, (1.0, -1.2))]  # it lags a few units behind

PULSE = 100
FROST_SPEED = 0.22  # scene units the frost travels per frame
FROST_REACH = 4.5  # how far past the leviathan's skin it freezes cells: most of orange, not all
RISING = (56, 72)  # the cutaway onto the leviathan's back and corona as it rises
FREEZING = (114, 130)  # the cutaway onto orange's cells freezing


def play() -> swarm.Tracks:
    """Orange hangs in the water, the leviathan rises at it; the frost freezes what it reaches."""
    tracks = swarm.simulate(
        [
            swarm.Colony(colonies.ORANGE_TEAM, ORANGE_CELLS, ORANGE_PATH[0][1], ORANGE_PATH, speed=0.07),
            swarm.Colony(colonies.BOSS_TEAM, LEVIATHAN_CELLS, RISES[0][1], RISES, speed=0.3),
        ],
        END, seed=24, team_colors=colonies.TEAM_COLORS, afloat=True, fight=swarm.Fight(start=END + 1),
    )
    boss = tracks.team[0] == colonies.BOSS_TEAM
    middle = tracks.position[:, boss].mean(axis=1, keepdims=True)
    tracks.position[:, boss] = middle + (tracks.position[:, boss] - middle) * GROWN
    tracks.radius[boss] *= BOSS_LOOKS * GROWN

    center, radius = frost_front(tracks)
    orange = np.nonzero(tracks.team[PULSE - 1] == colonies.ORANGE_TEAM)[0]
    caught, reached = [], []
    for cell in orange:  # frozen on the first frame the shell's front gets to where the cell is then
        inside = np.linalg.norm(tracks.position[PULSE - 1:, cell] - center, axis=1) <= radius[PULSE - 1:]
        if inside.any():
            caught.append(cell)
            reached.append(PULSE + int(np.argmax(inside)))
    retouch.freeze(tracks, np.array(caught, int), np.array(reached), ICE)
    print(f"    the frost freezes {len(caught)} of {len(orange)} orange cells, skin {radius[PULSE - 1]:.1f}")
    return tracks


def frost_front(tracks: swarm.Tracks) -> tuple[np.ndarray, np.ndarray]:
    """Where the cryo pulse bursts out (the leviathan's middle at the pulse) and the radius of its
    front per frame (index 0 is frame 1): from the leviathan's skin outwards at FROST_SPEED, for
    FROST_REACH. Both the shell that shows it and the freezing go by it."""
    boss = tracks.team[PULSE - 1] == colonies.BOSS_TEAM
    center = tracks.center(colonies.BOSS_TEAM, PULSE)
    skin = np.percentile(np.linalg.norm(tracks.position[PULSE - 1][boss] - center, axis=1), 90)
    frames = np.arange(1, tracks.frames + 1)
    radius = skin + np.clip((frames - PULSE) * FROST_SPEED, 0, FROST_REACH)
    radius[frames < PULSE] = 0
    return center, radius


def frost(pivot, tracks: swarm.Tracks) -> None:
    """The cryo pulse: an icy shell bursting out of the leviathan, and its cold flash."""
    center, radius = frost_front(tracks)
    look = materials.shockwave("Frost", ICE)
    shell = bpy.data.objects.new("Frost shell", meshes.sphere("Frost shell", 1.0, 48))
    shell.data.materials.append(look.material)
    for c in pivot.users_collection:
        c.objects.link(shell)
    shell.parent = pivot
    shell.location = center
    shell.visible_shadow = False
    anim.keys(shell, "scale", [(f, (r, r, r)) for f, r in enumerate(radius, 1) if f >= PULSE])
    full = PULSE + int(math.ceil(FROST_REACH / FROST_SPEED))
    anim.keys(look.glow.inputs["Strength"], "default_value", [(PULSE, 2.5), (full, 0.8), (END, 0.0)])
    anim.visible_between(shell, PULSE, END + 1)
    flash = environment.light("Frost flash", "POINT", (0, 0, 0), 0, ICE, pivot.users_collection[0], size=2.5)
    flash.parent, flash.location = pivot, center
    anim.keys(flash.data, "energy", [(PULSE - 1, 0), (PULSE + 2, 9000), (PULSE + 20, 1500), (END, 400)])


def abyss(scene, water, rig) -> None:
    """Dark water: fog, marine snow, faint bokeh, a cold light from far above and the glow below."""
    environment.fog_box(water, (0, 10, 0), (60, 60, 60), WATER, 0.035)
    environment.plankton(water, random.Random(24), 500, END, color=(0.55, 0.75, 0.85), drift_scale=-1.5)
    environment.bokeh_lights(water, random.Random(25), 30, [CORONA, (0.2, 0.4, 0.9)], strength=3.0)
    environment.world(scene, (0.0005, 0.002, 0.004))
    environment.light("Surface", "AREA", (0, 4, 18), 2600, (0.55, 0.8, 1.0), rig, size=20)
    environment.light("Orange key", "AREA", (-9, -8, 6), 900, (1.0, 0.85, 0.7), rig, size=6, target=(-2.5, 0, 3))
    glow = environment.light("Deep glow", "POINT", (1.5, 0, -14), 0, CORONA, rig, size=3.0)
    anim.keys(glow.data, "energy", [(1, 2500), (40, 9000), (96, 6000), (END, 4000)])
    anim.keys(glow, "location", [(1, Vector((2.0, 0, -15))), (96, Vector((1.4, 0, -4.5))), (END, Vector((1.0, 0, -4)))])


def shoot(scene, rig, tracks: swarm.Tracks) -> None:
    """Beside orange, sinking and looking down into the glow, then backing off as the leviathan rises,
    to frame both: it beneath, orange fleeing above."""
    focus = anim.empty(rig, "Focus", (-2.4, 0, 2.6))
    anim.keys(focus, "location", [(1, Vector((-2.4, 0, 2.6))), (70, Vector((0.6, 0, -3.0))),
                                  (PULSE, Vector((-0.6, 0, 0.6))), (ACTION, Vector((-1.0, 0, 1.4)))])
    camera = environment.camera_rig(scene, rig, target=(-2.4, 0, 2.6), focus=focus, lens=24, fstop=2.0)
    anim.keys(camera.constraints[0].target, "location", [
        (1, Vector((-2.0, 0, 2.0))), (40, Vector((-0.8, 0, 0.0))), (80, Vector((0.0, 0, -1.6))),
        (PULSE, Vector((-0.4, 0, -1.2))), (ACTION, Vector((-0.8, 0, -0.6))), (END, Vector((-0.6, 0, -0.2))),
    ])
    anim.keys(camera, "location", [
        (1, Vector((-0.5, -8.5, 3.8))), (40, Vector((0.0, -10.5, 2.6))), (96, Vector((0.6, -15.5, 0.2))),
        (ACTION, Vector((0.2, -16.0, 0.6))), (END, Vector((-0.2, -18.6, 1.4))),  # the hold: slowly further back
    ])
    anim.keys(camera.data.dof, "aperture_fstop", [(1, 2.0), (96, 3.2), (END, 4.0)])

    # the cutaways: the leviathan's back and corona as it rises, then orange's cells freezing
    rise_from, rise_to = RISING
    rise_at = []
    rise_look = []
    for frame in (rise_from, rise_to):
        middle = tracks.center(colonies.BOSS_TEAM, frame)
        above = middle + np.array([0.0, 6.0, 5.0], np.float32)  # above it and towards the camera's side
        rise_at.append((frame, upright_point(tracks.outside(colonies.BOSS_TEAM, frame, above, 6.5))))
        rise_look.append((frame, upright_point(tracks.outside(colonies.BOSS_TEAM, frame, above, -1.0))))
    rising = environment.close_up(rig, "Rising close-up", rise_at, rise_look, lens=32, fstop=2.8)
    ice_from, ice_to = FREEZING
    middle = tracks.center(colonies.ORANGE_TEAM, ice_from)
    front = middle + np.array([-1.5, -2.0, 6.0], np.float32)  # in front of orange, a little below
    near = upright_point(tracks.outside(colonies.ORANGE_TEAM, ice_from, front, 3.6))
    skin = upright_point(tracks.outside(colonies.ORANGE_TEAM, ice_from, front, -0.6))
    freezing = environment.close_up(rig, "Freezing close-up",
                                    [(ice_from, near), (ice_to, near + Vector((0.6, 0.5, 0.3)))],
                                    [(ice_from, skin), (ice_to, skin)], lens=40, fstop=2.8)
    stage.cuts(scene, [(1, camera), (rise_from, rising), (rise_to, camera), (ice_from, freezing),
                       (ice_to, camera)])


def upright_point(p) -> Vector:
    """A point of the simulation where the Upright pivot puts it: its y up, its z towards the camera."""
    return Vector((float(p[0]), -float(p[2]), float(p[1])))


def upright(collection) -> bpy.types.Object:
    """The pivot that stands the simulation's plane up: its y becomes up, its z points away from the camera."""
    pivot = bpy.data.objects.new("Upright", None)
    collection.objects.link(pivot)
    pivot.rotation_euler = (math.pi / 2, 0, 0)
    return pivot


def build() -> None:
    scene = stage.reset(END)
    swarms = stage.collection(scene, "Colonies")
    water = stage.collection(scene, "Abyss")
    rig = stage.collection(scene, "Camera and lights")

    tracks = play()
    tracks.report([1, 60, PULSE, ACTION, END])
    pivot = upright(swarms)
    cells = colonies.populate(tracks, swarms, seed=24,
                              material=materials.boss_cell(corona=CORONA, beat=BEAT, vein_strength=2.2,
                                                           corona_strength=1.8))
    for cell in cells:
        cell.parent = pivot
    crosshair = effects.crosshair(swarms, "Orange crosshair", colonies.ORANGE, FRAMES, tracks.crosshair[:, 0],
                                  height=2.6)
    crosshair.parent = pivot
    frost(pivot, tracks)

    abyss(scene, water, rig)
    shoot(scene, rig, tracks)
    environment.cycles(scene)
    environment.bloom(scene, 0.6)
    environment.motion_blur(scene, 0.3)
    stage.poster(scene, POSTER)
    scene.frame_set(1)


if __name__ == "__main__":
    stage.save_from_command_line("scenes/leviathan.py", build)
