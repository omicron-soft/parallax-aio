/**
 * The column widths of the Positions table, the same in both stores, so the two tables
 * line up: Query, Our position, Results, Searches a day, First ten, New in top 10.
 */
export function PositionsColumns() {
  return (
    <colgroup>
      <col className="w-[21%]" />
      <col className="w-[9%]" />
      <col className="w-[8%]" />
      <col className="w-[10%]" />
      <col className="w-[38%]" />
      <col className="w-[14%]" />
    </colgroup>
  );
}

/** Performance: App, Visibility, 30 days, Top 10, Top 3, Avg. position, Big moves, Traffic. The same in both stores. */
export function PerformanceColumns() {
  return (
    <colgroup>
      {["w-[30%]", "w-[9%]", "w-[13%]", "w-[8%]", "w-[8%]", "w-[10%]", "w-[10%]", "w-[12%]"].map((w, i) => (
        <col key={i} className={w} />
      ))}
    </colgroup>
  );
}

/**
 * Competitors: App, Rating, Ratings, New, Visibility, Traffic, the store's own column
 * (reviews in 12 months in the App Store, installs in Google Play), Updated, action.
 */
export function CompetitorsColumns() {
  return (
    <colgroup>
      {["w-[24%]", "w-[8%]", "w-[10%]", "w-[11%]", "w-[9%]", "w-[11%]", "w-[10%]", "w-[10%]", "w-[7%]"].map((w, i) => (
        <col key={i} className={w} />
      ))}
    </colgroup>
  );
}
