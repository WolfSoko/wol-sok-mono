import type { Translation } from '@wolsok/feat-shared-bacteria-engine';
import type { settings as en } from '../en/settings';

export const settings: Translation<typeof en> = {
  title: 'Einstellungen',
  overview: {
    display: 'Auflösungen, Verdampfen, die Fronten',
    sound: 'Ton, Musik, Effekte, Vibration',
    controls: 'Tasten und Maustasten beider Spieler',
    screen: 'Bildrate, Simulation, Vollbild',
    matches: 'Matches aufzeichnen und aufbewahren',
    privacy: 'Nutzungsstatistik',
    language: 'Die Sprache des Spiels',
    account: 'Dein Konto löschen',
  },
  display: {
    title: 'Darstellung',
    simResolution: 'Simulationsauflösung',
    simResolutions: {
      low: 'Niedrig',
      normal: 'Normal',
      high: 'Hoch',
      ultra: 'Ultra',
    },
    cells: '{width} × {height} Zellen',
    vaporize: 'Verdampfen',
    vaporizeQualities: {
      off: 'Aus',
      low: 'Niedrig',
      medium: 'Mittel',
      full: 'Voll',
    },
    vaporizeDuration: 'Dauer des Verdampfens',
    vaporizeDurations: {
      short: 'Kurz',
      normal: 'Normal',
      long: 'Lang',
    },
    frontLook: 'Wer an den Fronten gewinnt',
    frontLooks: {
      surge: 'Wogender Kampf',
      glow: 'Leuchten und Pfeile',
      chevrons: 'Nur Pfeile',
      sharp: 'Scharfe Pfeile',
    },
    ambience: 'Blasen und Nebel in der Schale',
    adaptiveQuality: 'Schärfe ans Gerät anpassen',
    adaptiveQualityNote:
      'Kommen die Bilder zu langsam, wird die Arena mit weniger Pixeln gezeichnet.',
    introFilm: 'Das Spiel mit dem Intro-Film eröffnen',
    screenResolution: 'Bildschirmauflösung',
    locked:
      'Farben und Auflösungen wählst du vor einem Match – solange eines läuft, bleiben sie, wie sie sind.',
  },
  sound: {
    title: 'Ton',
    sound: 'Ton',
    music: 'Musik',
    musicVolume: 'Musiklautstärke',
    effects: 'Soundeffekte',
    effectsVolume: 'Effektlautstärke',
    vibration: 'Vibration',
    vibrationNote:
      'Ein Summen für einen Boost, ein Rums für ein Tor, ein Tusch für eine Medaille.',
  },
  controls: {
    title: 'Steuerung',
    note: 'Wähle eine Aktion und drücke dann ihre neue Taste. Boost und Waffe nehmen auch die mittlere, rechte, Zurück- oder Vor-Maustaste. Escape bricht ab.',
    spare: 'Spielst du allein, gehört dir die Steuerung beider Spieler.',
    actions: {
      up: 'Hoch',
      down: 'Runter',
      left: 'Links',
      right: 'Rechts',
      boost: 'Boost',
      weapon: 'Waffe',
    },
    change: '{action} für {seat}: {input}. Ändern',
    listening: 'Taste drücken …',
    bound: '{input}: {action} für {seat}.',
    swapped:
      '{input}: {action} für {seat}. {otherAction} für {otherSeat} hat jetzt {oldInput}.',
    reserved: '{input} bleibt bei Pause, Vollbild und den Menüs.',
    mouseSteering: 'Maustasten boosten und feuern, steuern können sie nicht.',
    mouseSwap:
      '{input} steuert schon, und diese Aktion kann die Maustaste nicht übernehmen.',
    invalid: 'Diese Taste lässt sich nicht belegen.',
    reset: 'Auf Standard zurücksetzen',
    resetDone: 'Die Steuerung ist wieder auf Standard.',
  },
  screen: {
    title: 'Bildschirm',
    showFps: 'Bildrate anzeigen',
    glDebug: 'GL-Diagnose',
    glDebugNote:
      'Für den Betreiber: Renderer, GL-Fehler und ein Knopf zum Speichern der Ebenen im HUD. Bremst die GPU; nichts verlässt dieses Gerät.',
    fullscreen: 'Browser-Vollbild',
  },
  matches: {
    title: 'Matches',
    recordLocal: 'Matches gegen den Computer aufzeichnen',
    recordLocalNote:
      'Mit „Meine Matches speichern“ werden sie in „Meine Matches“ aufbewahrt: 30 Tage in der Cloud oder, ohne Cloud, auf diesem Gerät.',
    saveMatches: 'Meine Matches speichern',
    saveMatchesNote: 'Online-Matches werden immer aufbewahrt.',
  },
  privacy: {
    title: 'Datenschutz',
    stats: 'Nutzungsstatistik',
    statsNote:
      'Zählt mit Google Analytics, welche Modi, Level und Bildschirme gespielt werden, um das Spiel besser zu machen. Nichts, was dich nennt, keine Werbung. Was genau, steht in der Datenschutzerklärung.',
  },
  account: {
    title: 'Konto',
    dangerZone: 'Gefahrenzone',
    deleteNote:
      'Löschst du dein Konto, ist es für immer weg, mit deinem Spielstand, Profil, Freunden und Ranglisteneinträgen. Deine Replays bleiben, ohne deinen Namen, bis sie ablaufen. Ein neuer Gast spielt weiter, von vorn.',
    guestNote:
      'Ein Gastkonto löscht sich außerdem nach {days} Tagen ohne Besuch von selbst.',
    delete: 'Konto löschen',
    confirm:
      'Dein Konto für immer löschen? Das lässt sich nicht rückgängig machen.',
    deleteForGood: 'Endgültig löschen',
    outcome: {
      deleted:
        'Dein Konto ist gelöscht. Seine Daten werden in den nächsten Minuten entfernt.',
      pending:
        'Die Löschung wurde gesendet, ihre Antwort kam aber nicht an. Sie wird bei uns abgeschlossen; du spielst als neuer Gast weiter.',
      offline:
        'Du bist offline: Es wurde nichts gelöscht. Versuche es noch einmal, sobald du online bist.',
      clock:
        'Es wurde nichts gelöscht: Die Uhr deines Geräts geht falsch. Stelle Datum und Uhrzeit auf automatisch und versuche es noch einmal.',
      cancelled: 'Es wurde nichts gelöscht.',
      wrongAccount:
        'Es wurde nichts gelöscht: Wähle das Google-Konto, mit dem du angemeldet bist.',
      signInAgain:
        'Google konnte deine Anmeldung nicht rechtzeitig bestätigen. Versuche es noch einmal, oder lass das Konto stattdessen per E-Mail löschen und nenne dabei deinen Namen aus dem Profil:',
      deletionPage: 'So löschst du dein Konto',
      failed:
        'Das Konto konnte nicht gelöscht werden. Versuche es später noch einmal.',
    },
  },
  simulation: {
    choice: 'Simulation',
    auto: 'Automatisch',
    gpu: 'GPU',
    cpuChoice: 'CPU',
    gpuInt: 'Partien laufen auf der GPU, auf jedem Gerät gleich.',
    cpu: 'Partien laufen auf der CPU.',
    forced:
      'Für dieses Gerät gewählt – Automatisch lässt wieder das Spiel entscheiden.',
    passed: 'GPU-Selbsttest auf {renderer} bestanden.',
    software:
      'GPU-Selbsttest auf {renderer} bestanden, doch der zeichnet auf der CPU - zu langsam für Partien auf der GPU.',
    failedAt: 'GPU-Selbsttest auf {renderer} bei Tick {tick} durchgefallen.',
    error: 'GPU-Selbsttest konnte auf {renderer} nicht laufen: {error}',
    pending: 'GPU-Selbsttest noch nicht gelaufen.',
  },
  language: {
    title: 'Sprache',
    automatic: 'Automatisch',
    note: 'Automatisch folgt der Sprache des Browsers.',
  },
};
