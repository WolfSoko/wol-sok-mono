"""Leviathan: something huge lives down in the abyss (144 frames, 24 fps, 1080p).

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
         100 the cryo pulse: a frost shell bursts out of it
    100-124  the frost sweeps through orange: the cells it reaches freeze, white-blue
    104-144  the rest of orange flees upwards; the leviathan hangs beneath it; poster: 112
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

END = 144
POSTER = 112
FRAMES = list(range(1, END + 1))
BEAT = 26  # a slow, huge heart

CORONA = (0.25, 0.85, 1.0)  # the cold of the deep
ICE = (0.62, 0.86, 1.0)
WATER = (0.03, 0.16, 0.22)

ORANGE_CELLS, LEVIATHAN_CELLS = 380, 1500  # four times orange's size
BOSS_LOOKS = 1.3
GROWN = 2.0  # the leviathan is drawn this much bigger round its middle than it is simulated: a colossus
ORANGE_PATH = [(1, (-2.6, 2.4)), (60, (-2.2, 3.2)), (100, (-2.6, 3.6)), (END, (-4.6, 7.2))]
RISES = [(1, (2.0, -19.0)), (40, (2.0, -16.5)), (90, (1.3, -1.6)), (END, (1.0, -1.2))]  # it lags a few units behind

PULSE = 100
FROST_SPEED = 0.22  # scene units the frost travels per frame
FROST_REACH = 5.8  # how far past the leviathan's skin it freezes cells: most of orange, not all
FROST_SHELL = 11.0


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

    center = tracks.center(colonies.BOSS_TEAM, PULSE)
    skin = np.percentile(np.linalg.norm(tracks.position[PULSE - 1][boss] - center, axis=1), 90)
    orange = np.nonzero(tracks.team[PULSE - 1] == colonies.ORANGE_TEAM)[0]
    beyond = np.linalg.norm(tracks.position[PULSE - 1][orange] - center, axis=1) - skin
    caught = orange[beyond <= FROST_REACH]
    reached = PULSE + np.ceil(np.maximum(beyond[beyond <= FROST_REACH], 0) / FROST_SPEED)
    retouch.freeze(tracks, caught, reached, ICE)
    print(f"    the frost freezes {len(caught)} of {len(orange)} orange cells, skin {skin:.1f}")
    return tracks


def frost(pivot, tracks: swarm.Tracks) -> None:
    """The cryo pulse: an icy shell bursting out of the leviathan, and its cold flash."""
    center = tracks.center(colonies.BOSS_TEAM, PULSE)
    look = materials.shockwave("Frost", ICE)
    shell = bpy.data.objects.new("Frost shell", meshes.sphere("Frost shell", 1.0, 48))
    shell.data.materials.append(look.material)
    for c in pivot.users_collection:
        c.objects.link(shell)
    shell.parent = pivot
    shell.location = center
    shell.visible_shadow = False
    grow = FROST_SHELL / FROST_SPEED
    for f, s, e in [(PULSE, 4.0, 2.5), (PULSE + grow * 0.4, FROST_SHELL * 0.6, 0.8),
                    (PULSE + grow, FROST_SHELL, 0.0)]:
        anim.keys(shell, "scale", [(int(f), (s, s, s))])
        anim.keys(look.glow.inputs["Strength"], "default_value", [(int(f), e)])
    anim.visible_between(shell, PULSE, int(PULSE + grow) + 1)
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


def shoot(scene, rig) -> None:
    """Beside orange, sinking and looking down into the glow, then backing off as the leviathan rises,
    to frame both: it beneath, orange fleeing above."""
    focus = anim.empty(rig, "Focus", (-2.4, 0, 2.6))
    anim.keys(focus, "location", [(1, Vector((-2.4, 0, 2.6))), (70, Vector((0.6, 0, -3.0))),
                                  (PULSE, Vector((-0.6, 0, 0.6))), (END, Vector((-1.0, 0, 1.4)))])
    camera = environment.camera_rig(scene, rig, target=(-2.4, 0, 2.6), focus=focus, lens=24, fstop=2.0)
    anim.keys(camera.constraints[0].target, "location", [
        (1, Vector((-2.0, 0, 2.0))), (40, Vector((-0.8, 0, 0.0))), (80, Vector((0.0, 0, -1.6))),
        (PULSE, Vector((-0.4, 0, -1.2))), (END, Vector((-0.8, 0, -0.6))),
    ])
    anim.keys(camera, "location", [
        (1, Vector((-0.5, -8.5, 3.8))), (40, Vector((0.0, -10.5, 2.6))), (96, Vector((0.6, -15.5, 0.2))),
        (END, Vector((0.2, -16.0, 0.6))),
    ])
    anim.keys(camera.data.dof, "aperture_fstop", [(1, 2.0), (96, 3.2)])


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
    tracks.report([1, 60, PULSE, END])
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
    shoot(scene, rig)
    environment.cycles(scene)
    environment.bloom(scene, 0.6)
    environment.motion_blur(scene, 0.3)
    stage.poster(scene, POSTER)
    scene.frame_set(1)


if __name__ == "__main__":
    stage.save_from_command_line("scenes/leviathan.py", build)
