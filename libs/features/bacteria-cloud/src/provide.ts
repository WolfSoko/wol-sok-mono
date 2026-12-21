/**
 * The project's wiring, imported as `@wolsok/feat-bacteria-cloud/provide` by
 * the game's route and the admin's: `provideGameCloud` sets up AngularFire
 * and so loads the Firebase SDK, which the cloud's other entries never import
 * at load (#3218). Specs map this entry to a stub, since Jest cannot run the
 * SDK.
 */
export { provideGameCloud } from './lib/provide-game-cloud';
