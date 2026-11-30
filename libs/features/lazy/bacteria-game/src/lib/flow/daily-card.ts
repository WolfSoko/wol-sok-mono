/** Today's daily level as the menus show it. */
export interface DailyCard {
  levelId: string;
  /** The attempts of the day still to play, 0 once they are used. */
  attemptsLeft: number;
  /** Days in a row with a daily level won, 0 for none. */
  streak: number;
}
