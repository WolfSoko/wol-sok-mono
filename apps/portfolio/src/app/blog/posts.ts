import { BlogPost } from './blog-post';

/** Every article of the blog, newest first. */
export const BLOG_POSTS: readonly BlogPost[] = [
  {
    slug: 'angular-typescript-7-1-beta',
    published: '2026-12-14',
    title: {
      en: 'Angular on TypeScript 7.1 beta: not yet, but 5.5× faster type checks',
      de: 'Angular mit TypeScript 7.1 Beta: noch nicht, aber 5,5-mal schnellere Typprüfungen',
    },
    summary: {
      en: 'Angular, Nx and ts-jest stop at TypeScript 7.1 beta’s missing compiler API. A hybrid with @typescript/typescript6 keeps every build green and runs type checks 3.5 to 5.5 times faster.',
      de: 'Angular, Nx und ts-jest scheitern an der fehlenden Compiler-API der TypeScript 7.1 Beta. Ein Hybrid mit @typescript/typescript6 hält jeden Build grün und prüft Typen 3,5- bis 5,5-mal schneller.',
    },
    callToAction: {
      label: { en: 'Read the full findings', de: 'Den ganzen Bericht lesen' },
      url: 'https://github.com/WolfSoko/wol-sok-mono/blob/main/docs/reports/3457-typescript-7-1-beta.md',
    },
    loadComponent: () =>
      import('./posts/angular-typescript-7-1-beta/typescript-7-post.component').then(
        (m) => m.Typescript7PostComponent
      ),
  },
  {
    slug: 'bacteria-wars-turn-relay',
    published: '2026-11-20',
    title: {
      en: 'Through the wall: how Bacteria Wars relays online matches through TURN',
      de: 'Durch die Wand: wie Bacteria Wars Online-Matches über TURN weiterleitet',
    },
    summary: {
      en: 'Two phones on mobile data could not play each other. What NATs do to peer-to-peer WebRTC, what STUN and TURN are, and how the game wires Cloudflare’s TURN relay in without calling a single function.',
      de: 'Zwei Handys im Mobilfunknetz konnten nicht gegeneinander spielen. Was NATs mit Peer-to-Peer-WebRTC machen, was STUN und TURN sind und wie das Spiel Cloudflares TURN-Relay anbindet, ohne eine einzige Funktion aufzurufen.',
    },
    callToAction: {
      label: { en: 'Play Bacteria Wars', de: 'Bacteria Wars spielen' },
      url: 'https://bacteria-wars.wolsok.de',
    },
    loadComponent: () =>
      import('./posts/bacteria-wars-turn-relay/turn-relay-post.component').then(
        (m) => m.TurnRelayPostComponent
      ),
  },
];
