# Installs and traffic per keyword: the estimate

Only an app's owner sees real installs by search query (Play Console search terms, App Store Connect sources). For every app in a search, Parallax estimates them the way market tools do, and says it is a model:

installs a day ≈ searches a day × share of searchers who tap the app at its position × rating factor × share who install after the tap

- **Searches a day** come from the query's popularity score (5–100, how early the App Store autocomplete offers it) on a log scale per country; Google Play is a multiple of the App Store per country.
- **Tap share** per position 1–10, and one share for each position after 10.
- **Rating factor**: stars change taps, so a 3.0 app at #1 is estimated lower than a 4.7 one. Points of stars → factor, linear between them.
- **Install share** after the tap, per store, and the range shown around each estimate.

Every number is in Settings → Install estimate, stored in the database; the code ships only starting values ([`lib/estimate/model.ts`](../lib/estimate/model.ts)). Calibrate them with your own app's console data. Each estimate shows how it was made on hover.
