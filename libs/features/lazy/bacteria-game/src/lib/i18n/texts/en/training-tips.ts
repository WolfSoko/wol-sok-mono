/**
 * The training missions' tips on their briefing. The game's, not the
 * engine's: the engine builds no tip key, and the game fills them with the
 * keys in force (`trainingTipParams`, #3327): {steerLeft} "W A S D",
 * {steerRight} "the arrow keys", {boost} "Space" by default.
 */
export const trainingTips = {
  missions: {
    steer: 'Drag on the arena, or use {steerLeft}, {steerRight} or the stick.',
    feed: 'Steer onto the glowing pellets - a pellet goes to the colony that ate most of it.',
    boost: '{boost}, or the boost pad on a touchscreen.',
    attack: 'Steer right into it and boost as you hit it.',
    fight: 'Feed first, attack when bigger, boost to break through.',
  },
  /** The arrow keys within a tip, in place of their four signs. */
  arrows: 'the arrow keys',
};
