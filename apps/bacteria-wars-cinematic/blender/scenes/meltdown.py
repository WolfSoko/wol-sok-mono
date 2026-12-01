"""Meltdown: the reactor's boss is born and throws its poison (204 frames, 24 fps, 1080p).

The boss reveal of level 16. The core is gone, its heat is left: a molten
middle between the reactor's rods, warning lamps blinking red. A few black
cells lie in the heat and drink it; veined and ringed by a green corona, the
eclipse colony swells to twice the orange colony's size, its heart beating
in the glow. Then it lobs a toxin bomb: the cloud lands on the orange
colony, which runs, and the cells caught in it wither.

    blender -b --factory-startup --python blender/scenes/meltdown.py -- <out.blend>

Timeline:
      1- 30  low over the reactor floor: orange in front, a black seed in the molten middle,
             the heart beating every 20 frames; lamps blink
     30- 84  the seed drinks the heat and swells to twice orange's size; the camera closes in
     66- 82  cut: close on the boss's veined skin as it swells
     84- 96  it turns on orange; the bomb leaves its middle (90) and arcs over
         104 the bomb lands: the cloud bursts over orange, which boosts away
    104-144  the orange cells caught in the cloud wither; the camera rises and pulls back over the
             boss; poster: 88
    110-124  cut: from where orange flees, its runners, the poisoned glowing in the cloud behind them
    144-204  the hold: the cloud thins away, the boss's heart slows; the camera drifts back onto it
"""
import math
import random
import sys
from pathlib import Path

import numpy as np
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from microbe_kit import anim, colonies, effects, environment, levels, materials, meshes, phages, stage, swarm  # noqa: E402

ACTION = 144  # the reveal itself; then the hold, to take in what was seen
END = 204
POSTER = 88
DISH = 12.0
FRAMES = list(range(1, END + 1))
BEAT = 20  # the boss's heart: 72 a minute

CORONA = (0.45, 1.0, 0.15)  # the reactor's poison green
TOXIN = (0.35, 1.0, 0.1)
HEAT = (1.0, 0.28, 0.03)

CORE = (1.6, 0.4)  # the molten middle
HEAT_RADIUS = 2.8
SEED_CELLS, BOSS_RESERVE = 40, 620  # it ends twice orange's size
BOSS_LOOKS = 1.3  # a boss cell is drawn this much bigger than it is simulated: one heavy mass
FEED = (30, 84)
ORANGE_CELLS = 320
ORANGE_HOME = (-6.6, -1.2)
ORANGE_FLEES_TO = (-8.6, 3.6)

THROW, LANDS = 90, 104
BOMB_HEIGHT = 5.5
CLOUD_RADIUS = 2.8
CLOUD_GONE = END - 6  # the cloud thins away during the hold
WITHER = 4.0  # frames the poison needs per scene unit outwards
SPARKS = 50
SWELLS = (66, 82)  # the cutaway onto the boss's skin as it swells
WITHERS = (110, 124)  # the cutaway from where orange flees: its runners, the poisoned glowing behind them

RODS = [  # the reactor's rods above and below the middle, as in the game's meltdown map
    swarm.Wall((CORE[0] - 1.5, CORE[1] + 3.4), (CORE[0] - 1.5, CORE[1] + 8.4), 0.3),
    swarm.Wall((CORE[0] + 1.5, CORE[1] + 3.4), (CORE[0] + 1.5, CORE[1] + 8.4), 0.3),
    swarm.Wall((CORE[0] - 1.5, CORE[1] - 3.4), (CORE[0] - 1.5, CORE[1] - 8.4), 0.3),
    swarm.Wall((CORE[0] + 1.5, CORE[1] - 3.4), (CORE[0] + 1.5, CORE[1] - 8.4), 0.3),
]


def play() -> tuple[swarm.Tracks, swarm.Strike]:
    """The seed eats the heat (food that is never drawn) and grows; the cloud kills orange's rear."""
    heat = [swarm.Food((CORE[0] + 0.5 * math.cos(a), CORE[1] + 0.5 * math.sin(a)), BOSS_RESERVE // 6,
                       radius=0.5, bite=0.5, start=FEED[0], most=2.0)
            for a in np.linspace(0, 2 * math.pi, 6, endpoint=False)]
    poison = swarm.Strike(ORANGE_HOME, CLOUD_RADIUS, LANDS, team=colonies.ORANGE_TEAM, delay=WITHER, fuse=6,
                          flash=0.04)
    tracks = swarm.simulate(
        [
            swarm.Colony(colonies.ORANGE_TEAM, ORANGE_CELLS, ORANGE_HOME,
                         [(1, ORANGE_HOME), (LANDS, ORANGE_HOME), (ACTION, ORANGE_FLEES_TO)],
                         boosts=((LANDS, ACTION),), speed=0.03),
            swarm.Colony(colonies.BOSS_TEAM, SEED_CELLS, CORE, [(1, CORE), (THROW, CORE), (ACTION, (0.6, 0.3))],
                         reserve=BOSS_RESERVE, speed=0.02, spread=0.6),
        ],
        END, seed=16, team_colors=colonies.TEAM_COLORS, arena=swarm.Arena(radius=DISH, walls=RODS), foods=heat,
        strikes=[poison], fight=swarm.Fight(start=END + 1), boost_factor=3.0,
    )
    boss = tracks.team[-1] == colonies.BOSS_TEAM
    tracks.radius[boss] *= BOSS_LOOKS
    return tracks, poison


def wither(tracks: swarm.Tracks, poison: swarm.Strike, collection) -> None:
    """The orange cells in the cloud go green and sick before they shrink away."""
    killed = np.nonzero((tracks.team[0] == colonies.ORANGE_TEAM) & (tracks.team[-1] < 0))[0]
    phages.scorch(tracks, killed, TOXIN, poison, swell=0.1)
    phages.sparks(tracks, killed, collection, random.Random(8), SPARKS, color=TOXIN)


def bomb(collection) -> None:
    """The toxin bomb: a glowing glob arcing from the boss onto orange, and the cloud it bursts into."""
    glob = bpy_object(collection, "Toxin bomb", meshes.sphere("Toxin bomb", 0.45, 24),
                      materials.emission("Toxin bomb", TOXIN, 25.0))
    start, end = Vector((*CORE, 1.2)), Vector((*ORANGE_HOME, 0.6))
    path = []
    for frame in range(THROW, LANDS + 1):
        t = (frame - THROW) / (LANDS - THROW)
        point = start.lerp(end, t)
        point.z += 4 * BOMB_HEIGHT * t * (1 - t)
        path.append((frame, point))
    anim.keys(glob, "location", path)
    anim.keys(glob, "scale", [(THROW - 4, (0.01,) * 3), (THROW, (1,) * 3), (LANDS, (1.2,) * 3)])
    anim.visible_between(glob, THROW - 4, LANDS + 1)
    glob.visible_shadow = False

    cloud = bpy_object(collection, "Toxin cloud", meshes.sphere("Toxin cloud", 1.0, 32),
                       materials.cloud("Toxin cloud", TOXIN, density=1.4, glow=3.0))
    cloud.location = (*ORANGE_HOME, 0.6)
    anim.keys(cloud, "scale", [(LANDS, (0.4, 0.4, 0.25)), (LANDS + 6, (CLOUD_RADIUS * 0.8, CLOUD_RADIUS * 0.8, 1.2)),
                               (END, (CLOUD_RADIUS * 1.25, CLOUD_RADIUS * 1.25, 1.8))])
    anim.keys(cloud, "location", [(LANDS, Vector((*ORANGE_HOME, 0.3))), (END, Vector((*ORANGE_HOME, 1.1)))])
    fade = next(n for n in cloud.data.materials[0].node_tree.nodes if n.name == "Cloud density")
    anim.keys(fade.inputs[1], "default_value", [(LANDS, 3.0), (LANDS + 10, 1.4), (CLOUD_GONE, 0.0)])
    anim.visible_between(cloud, LANDS)
    cloud.visible_shadow = False
    glow = environment.light("Toxin glow", "POINT", (*ORANGE_HOME, 1.2), 0, TOXIN, collection, size=1.5)
    glow.visible_camera = False
    anim.keys(glow.data, "energy", [(LANDS - 1, 0), (LANDS + 1, 4000), (LANDS + 12, 1200), (END, 500)])


def bpy_object(collection, name: str, mesh, material):
    import bpy

    mesh.materials.append(material)
    ob = bpy.data.objects.new(name, mesh)
    collection.objects.link(ob)
    return ob


def reactor(scene, dish, rig) -> None:
    """Dish, the rods, the molten middle, the blinking lamps and the boss's heartbeat in the heat."""
    environment.petri_dish(dish, DISH, glow_color=(1.0, 0.12, 0.02), glow=9.0)
    rod = materials.wall("Reactor rod", color=(0.32, 0.33, 0.36), edge_color=(1.0, 0.15, 0.03))
    rail = materials.emission("Rod warning", (1.0, 0.1, 0.02), 12.0)
    for n, wall in enumerate(RODS):
        levels.wall(dish, f"Rod {n + 1}", wall, 1.1, rod, rail)

    pool = bpy_object(dish, "Molten middle", meshes.lathe("Molten middle", [(0, 0.004), (HEAT_RADIUS, 0.004)],
                                                            segments=64), molten())
    pool.location = (*CORE, 0)
    pool.visible_shadow = False
    heart = environment.light("Heat", "POINT", (*CORE, 0.6), 900, HEAT, dish, size=2.0)
    heart.visible_camera = False
    anim.keys(heart.data, "energy", [(f, 900 + 1400 * pulse(f)) for f in range(1, END + 1, 2)])

    environment.bokeh_lights(dish, random.Random(16), 40, [HEAT, CORONA, (1.0, 0.05, 0.02)])
    environment.world(scene, (0.002, 0.0008, 0.0004))
    environment.light("Key", "AREA", (6, -12, 13), 2200, (1.0, 0.93, 0.85), rig, size=10)
    environment.light("Green rim", "AREA", (5, 14, 4.5), 1400, CORONA, rig, size=6)
    for n, (x, y) in enumerate([(-13, 6), (13, -6)]):
        lamp = environment.light(f"Warning lamp {n + 1}", "AREA", (x, y, 6), 0, (1.0, 0.05, 0.01), rig, size=3,
                                 target=(*CORE, 0))
        lamp.visible_camera = False
        anim.keys(lamp.data, "energy", [(f, 2600 if (f // 12 + n) % 2 else 150) for f in range(1, END + 1, 6)])
        for fc in anim.fcurves(lamp.data):
            for key in fc.keyframe_points:
                key.interpolation = "CONSTANT"


def pulse(frame: float) -> float:
    """The boss's heart in the heat: a hard thud and a smaller echo every BEAT frames."""
    phase = (frame % BEAT) / BEAT
    return math.exp(-(((phase - 0.08) / 0.06) ** 2)) + 0.5 * math.exp(-(((phase - 0.28) / 0.06) ** 2))


def molten():
    """The core's heat: a glowing pool of slow, churning noise."""
    m = materials.emission("Molten middle", HEAT, 4.0)
    nt = m.node_tree
    glow = next(n for n in nt.nodes if n.type == "EMISSION")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.name = "Churn"
    noise.noise_dimensions = "4D"
    noise.inputs["Scale"].default_value = 1.8
    noise.inputs["Detail"].default_value = 6
    w = next(i for i, s in enumerate(noise.inputs) if s.name == "W")
    anim.drive(nt, f'nodes["Churn"].inputs[{w}].default_value', "frame*0.02")
    ramp = nt.nodes.new("ShaderNodeMapRange")
    ramp.inputs["From Min"].default_value = 0.35
    ramp.inputs["From Max"].default_value = 0.75
    ramp.inputs["To Min"].default_value = 0.6
    ramp.inputs["To Max"].default_value = 9.0
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Value"])
    coords = nt.nodes.new("ShaderNodeTexCoord")
    reach = nt.nodes.new("ShaderNodeVectorMath")
    reach.operation = "LENGTH"
    nt.links.new(coords.outputs["Object"], reach.inputs[0])
    edge = nt.nodes.new("ShaderNodeMapRange")
    edge.inputs["From Min"].default_value = HEAT_RADIUS
    edge.inputs["From Max"].default_value = HEAT_RADIUS * 0.55
    nt.links.new(reach.outputs["Value"], edge.inputs["Value"])
    strength = nt.nodes.new("ShaderNodeMath")
    strength.operation = "MULTIPLY"
    nt.links.new(ramp.outputs[0], strength.inputs[0])
    nt.links.new(edge.outputs[0], strength.inputs[1])
    nt.links.new(strength.outputs[0], glow.inputs["Strength"])
    see = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader")
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    nt.links.new(edge.outputs[0], mix.inputs[0])
    nt.links.new(see.outputs[0], mix.inputs[1])
    nt.links.new(glow.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    return m


def shoot(scene, rig, tracks: swarm.Tracks) -> None:
    """Low behind orange onto the seed, closing in as it swells, then up and round behind the boss,
    which fills the foreground while orange withers in the cloud beyond it."""
    boss = np.array([tracks.center(colonies.BOSS_TEAM, f) for f in FRAMES], np.float32)
    look = boss.copy()
    look[:, 2] = 0.5
    frames = np.array(FRAMES, np.float32)
    rise = smooth((frames - 96) / (ACTION - 96))[:, None]
    settle = smooth((frames - ACTION) / (END - ACTION))[:, None]
    wide = np.array([-3.0, 0.2, 0.0], np.float32)  # past the boss onto orange
    target = look + (wide - look) * rise
    target = target + (look - target) * settle * 0.6  # the hold: back onto the boss, what is left of orange beyond
    focus = anim.empty(rig, "Focus", look[0])
    anim.bake(focus, "location", FRAMES, look + (np.array([*CORE, 0.6], np.float32) - look) * rise * 0.4)
    camera = environment.camera_rig(scene, rig, target=target[0], focus=focus, lens=30, fstop=1.2)
    anim.bake(camera.constraints[0].target, "location", FRAMES, target)
    anim.keys(camera, "location", [
        (1, Vector((-8.0, -6.9, 1.25))),
        (FEED[1], Vector((-5.4, -5.6, 1.5))),
        (96, Vector((-5.0, -6.2, 2.0))),
        (120, Vector((1.5, -9.5, 4.2))),
        (ACTION, Vector((7.0, -6.5, 5.6))),
        (END, Vector((9.0, -8.6, 6.6))),  # slowly further back and up
    ])
    anim.keys(camera.data.dof, "aperture_fstop", [(96, 1.2), (ACTION, 3.5), (END, 4.5)])

    # the cutaways: the boss's skin as it swells, then orange's cells withering in the cloud
    swell_from, swell_to = SWELLS
    side = (-5.4, -5.6, 0.8)
    near, far = (tracks.outside(colonies.BOSS_TEAM, f, side, 2.6, 1.3) for f in (swell_from, swell_to))
    skin = tracks.outside(colonies.BOSS_TEAM, swell_to, side, -0.8, 0.4)
    swelling = environment.close_up(rig, "Boss close-up", [(swell_from, Vector(near)), (swell_to, Vector(far))],
                                    [(swell_from, Vector(skin)), (swell_to, Vector(skin))], lens=40, fstop=2.0)
    sick_from, sick_to = WITHERS
    toward = (-10.0, 5.5, 1.5)  # the side orange flees to
    low = tracks.outside(colonies.ORANGE_TEAM, LANDS, toward, 3.0, 1.6)  # outside the cloud
    edge = tracks.outside(colonies.ORANGE_TEAM, LANDS, toward, -0.5, 0.3)
    withering = environment.close_up(rig, "Wither close-up",
                                     [(sick_from, Vector(low)), (sick_to, Vector(low) + Vector((0.6, -0.5, 0.4)))],
                                     [(sick_from, Vector(edge)), (sick_to, Vector(edge))], lens=38, fstop=2.8)
    stage.cuts(scene, [(1, camera), (swell_from, swelling), (swell_to, camera), (sick_from, withering),
                       (sick_to, camera)])


def smooth(t):
    """0 before, 1 after, eased in and out between: t from 0 to 1."""
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def build() -> None:
    scene = stage.reset(END)
    cells = stage.collection(scene, "Colonies")
    weapon = stage.collection(scene, "Toxin")
    dish = stage.collection(scene, "Reactor")
    rig = stage.collection(scene, "Camera and lights")

    tracks, poison = play()
    tracks.report([1, FEED[1], LANDS, ACTION, END])
    wither(tracks, poison, weapon)
    colonies.populate(tracks, cells, seed=16, material=materials.boss_cell(corona=CORONA, beat=BEAT,
                                                                          vein_strength=3.0, corona_strength=1.2))
    bomb(weapon)
    effects.crosshair(rig, "Orange crosshair", colonies.ORANGE, FRAMES, tracks.crosshair[:, 0], height=1.8)

    reactor(scene, dish, rig)
    shoot(scene, rig, tracks)
    environment.cycles(scene)
    environment.bloom(scene, 0.6)
    environment.motion_blur(scene, 0.3)
    stage.poster(scene, POSTER)
    scene.frame_set(1)


if __name__ == "__main__":
    stage.save_from_command_line("scenes/meltdown.py", build)
