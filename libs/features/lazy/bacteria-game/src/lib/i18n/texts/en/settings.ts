/** The settings screen. */
export const settings = {
  title: 'Settings',
  /** One line under each page's name on the settings' overview. */
  overview: {
    display: 'Resolutions, vaporizing, the fronts',
    sound: 'Sound, music, effects, vibration',
    controls: "Both players' keys and mouse buttons",
    screen: 'Frame rate, simulation, fullscreen',
    matches: 'Recording and keeping matches',
    privacy: 'Usage statistics',
    language: "The game's language",
    account: 'Deleting your account',
  },
  display: {
    title: 'Display',
    simResolution: 'Simulation resolution',
    simResolutions: {
      low: 'Low',
      normal: 'Normal',
      high: 'High',
      ultra: 'Ultra',
    },
    cells: '{width} × {height} cells',
    vaporize: 'Vaporize effect',
    vaporizeQualities: {
      off: 'Off',
      low: 'Low',
      medium: 'Medium',
      full: 'Full',
    },
    vaporizeDuration: 'Vaporize duration',
    vaporizeDurations: {
      short: 'Short',
      normal: 'Normal',
      long: 'Long',
    },
    frontLook: 'Who is winning at the fronts',
    frontLooks: {
      surge: 'Surging fight',
      glow: 'Glow and chevrons',
      chevrons: 'Chevrons only',
      sharp: 'Sharp chevrons',
    },
    ambience: 'Bubbles and mist in the dish',
    adaptiveQuality: 'Adapt the sharpness to the device',
    adaptiveQualityNote:
      'Where the frames come too slowly, the arena is drawn with fewer pixels.',
    introFilm: 'Open the game with its intro film',
    screenResolution: 'Screen resolution',
    locked:
      'Pick the colours and resolutions before a match - they stay as they are while one is on.',
  },
  sound: {
    title: 'Sound',
    sound: 'Sound',
    music: 'Music',
    musicVolume: 'Music volume',
    effects: 'Sound effects',
    effectsVolume: 'Effects volume',
    vibration: 'Vibration',
    vibrationNote:
      'A buzz for a boost, a thud for a gate, a flourish for a medallion.',
  },
  controls: {
    title: 'Controls',
    note: 'Pick an action, then press its new key. Boost and weapon also take the middle, right, back or forward mouse button. Escape cancels.',
    spare: "Playing alone, both players' controls are yours.",
    actions: {
      up: 'Up',
      down: 'Down',
      left: 'Left',
      right: 'Right',
      boost: 'Boost',
      weapon: 'Weapon',
    },
    /** The binding button's name for screen readers. */
    change: '{action} of {seat}: {input}. Change',
    listening: 'Press a key…',
    bound: '{input}: {action} of {seat}.',
    swapped:
      '{input}: {action} of {seat}. {otherAction} of {otherSeat} took {oldInput}.',
    reserved: '{input} stays with pause, fullscreen and the menus.',
    mouseSteering: 'Mouse buttons boost and fire, they cannot steer.',
    mouseSwap:
      '{input} steers already, and its action cannot take this mouse button.',
    invalid: 'That key cannot be bound.',
    reset: 'Reset to defaults',
    resetDone: 'The controls are back to their defaults.',
  },
  screen: {
    title: 'Screen',
    showFps: 'Show the frame rate',
    glDebug: 'GL diagnostic',
    glDebugNote:
      'For the owner: the renderer, GL errors and a button that saves the layers in the HUD. Slows the GPU down; nothing leaves this device.',
    fullscreen: 'Browser fullscreen',
  },
  matches: {
    title: 'Matches',
    recordLocal: 'Record matches against the computer',
    recordLocalNote:
      'With "Save my matches" they are kept in My matches: in the cloud for 30 days, or on this device without it.',
    saveMatches: 'Save my matches',
    saveMatchesNote: 'Online matches are always kept.',
  },
  privacy: {
    title: 'Privacy',
    stats: 'Usage statistics',
    statsNote:
      'Counts with Google Analytics which modes, levels and screens get played, to make the game better. Nothing that names you, no ads. The privacy policy says what exactly.',
  },
  account: {
    title: 'Account',
    dangerZone: 'Danger zone',
    deleteNote:
      'Deleting your account removes it for good, with your progress, profile, friends and board entries. Your replays stay, without your name, until they expire. A new guest plays on, from the start.',
    guestNote:
      'A guest account also deletes itself after {days} days without a visit.',
    delete: 'Delete account',
    confirm: 'Delete your account for good? This cannot be undone.',
    deleteForGood: 'Delete for good',
    outcome: {
      deleted:
        'Your account is deleted. Its data is erased within the next minutes.',
      pending:
        'The deletion was sent, but its answer did not arrive. It finishes on our side; you play on as a new guest.',
      offline:
        'You are offline: nothing was deleted. Try again once you are online.',
      clock:
        'Nothing was deleted: the clock of your device is off. Set its date and time automatically and try again.',
      cancelled: 'Nothing was deleted.',
      wrongAccount:
        'Nothing was deleted: pick the Google account you are signed in with.',
      signInAgain:
        'Google could not confirm your sign-in in time. Try once more, or have the account deleted by email instead, giving your name from the profile:',
      deletionPage: 'How to delete your account',
      failed: 'The account could not be deleted. Try again later.',
    },
  },
  simulation: {
    choice: 'Simulation',
    auto: 'Auto',
    gpu: 'GPU',
    cpuChoice: 'CPU',
    gpuInt: 'Matches run on the GPU, alike on every device.',
    cpu: 'Matches run on the CPU.',
    forced: 'Chosen for this device - Auto lets the game decide again.',
    passed: 'GPU self-test passed on {renderer}.',
    software:
      'GPU self-test passed on {renderer}, which draws on the CPU - too slow for matches on the GPU.',
    failedAt: 'GPU self-test failed at tick {tick} on {renderer}.',
    error: 'GPU self-test could not run on {renderer}: {error}',
    pending: 'GPU self-test not run yet.',
  },
  language: {
    title: 'Language',
    automatic: 'Automatic',
    note: "Automatic follows the browser's language.",
  },
};
