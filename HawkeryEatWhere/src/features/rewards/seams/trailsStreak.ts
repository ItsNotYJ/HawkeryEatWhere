export type StreakSummary = { count: number }

export interface TrailsStreakSeam {
  getStreak(): Promise<StreakSummary>
}
