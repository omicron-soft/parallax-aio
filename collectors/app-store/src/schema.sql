CREATE SCHEMA IF NOT EXISTS parallax;

-- One row per subject, query, country and UTC day. A failed row is retried by the next run.
CREATE TABLE IF NOT EXISTS parallax.store_search (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  subject      text NOT NULL,
  source       text NOT NULL,
  country      text NOT NULL,
  term         text NOT NULL,
  observed_on  date NOT NULL,
  observed_at  timestamptz NOT NULL,
  status       text NOT NULL CHECK (status IN ('ok', 'failed')),
  result_count integer,
  error        text,
  UNIQUE (subject, source, country, term, observed_on),
  CHECK ((status = 'ok') = (result_count IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS parallax.store_position (
  search_id    bigint NOT NULL REFERENCES parallax.store_search (id) ON DELETE CASCADE,
  position     integer NOT NULL CHECK (position > 0),
  app_id       bigint NOT NULL,
  name         text NOT NULL,
  rating       numeric(4, 3),
  rating_count integer,
  PRIMARY KEY (search_id, position)
);
CREATE INDEX IF NOT EXISTS store_position_app ON parallax.store_position (app_id);

-- Listing texts per country. A new row is added only when the content changes.
CREATE TABLE IF NOT EXISTS parallax.store_listing (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source       text NOT NULL,
  country      text NOT NULL,
  app_id       bigint NOT NULL,
  first_seen   timestamptz NOT NULL,
  content_hash text NOT NULL,
  name         text NOT NULL,
  seller       text,
  price        text,
  version      text,
  description  text,
  url          text
);
CREATE INDEX IF NOT EXISTS store_listing_latest
  ON parallax.store_listing (source, country, app_id, id DESC);

-- Our own app per subject, copied from the configuration by every collection.
CREATE TABLE IF NOT EXISTS parallax.own_app (
  subject text NOT NULL,
  source  text NOT NULL,
  app_id  bigint NOT NULL,
  PRIMARY KEY (subject, source)
);

-- Successful searches, numbered from the newest (1) for each subject, country and query.
CREATE OR REPLACE VIEW parallax.search_age AS
SELECT s.*, row_number() OVER (
  PARTITION BY subject, source, country, term ORDER BY observed_on DESC) AS age
FROM parallax.store_search s
WHERE status = 'ok';

-- Every listing change with the previous content. First sightings are left out.
CREATE OR REPLACE VIEW parallax.listing_change AS
SELECT * FROM (
  SELECT l.id, source, country, app_id, first_seen, name, version, price, description, url,
    lag(name) OVER w AS old_name, lag(version) OVER w AS old_version,
    lag(price) OVER w AS old_price, lag(description) OVER w AS old_description,
    lag(id) OVER w AS old_id
  FROM parallax.store_listing l
  WINDOW w AS (PARTITION BY source, country, app_id ORDER BY id)
) c
WHERE old_id IS NOT NULL;

-- ============ Competitors: watch list, daily snapshots, versions, reviews ============

-- Apps followed per country: picked from the search results (auto), added by hand (manual) or our own (own).
CREATE TABLE IF NOT EXISTS parallax.watched_app (
  subject   text NOT NULL,
  source    text NOT NULL,
  country   text NOT NULL,
  app_id    bigint NOT NULL,
  origin    text NOT NULL CHECK (origin IN ('auto', 'manual', 'own')),
  active    boolean NOT NULL DEFAULT true,
  added_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (subject, source, country, app_id)
);

-- One row per app, country and UTC day, from Apple's lookup API.
CREATE TABLE IF NOT EXISTS parallax.app_snapshot (
  source        text NOT NULL,
  country       text NOT NULL,
  app_id        bigint NOT NULL,
  observed_on   date NOT NULL,
  observed_at   timestamptz NOT NULL,
  name          text NOT NULL,
  seller        text,
  icon_url      text,
  url           text,
  price         text,
  version       text,
  version_date  timestamptz,
  rating        numeric(4, 3),
  rating_count  integer,
  screenshots   jsonb,
  PRIMARY KEY (source, country, app_id, observed_on)
);

-- Every version seen, with its release notes ("What's new").
CREATE TABLE IF NOT EXISTS parallax.app_version (
  source        text NOT NULL,
  country       text NOT NULL,
  app_id        bigint NOT NULL,
  version       text NOT NULL,
  released_at   timestamptz,
  release_notes text,
  first_seen    timestamptz NOT NULL,
  PRIMARY KEY (source, country, app_id, version)
);

-- Store reviews. The author's name is not kept: only a salted hash to tell reviewers apart.
CREATE TABLE IF NOT EXISTS parallax.app_review (
  source       text NOT NULL,
  country      text NOT NULL,
  app_id       bigint NOT NULL,
  review_id    text NOT NULL,
  rating       smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title        text,
  body         text,
  version      text,
  author_hash  text,
  published_at timestamptz NOT NULL,
  first_seen   timestamptz NOT NULL,
  PRIMARY KEY (source, country, review_id)
);
CREATE INDEX IF NOT EXISTS app_review_app ON parallax.app_review (source, country, app_id, published_at DESC);

-- ============ Products and their queries, managed in the app ============

-- A product the collector follows. Seeded from the collector's config; name and countries can change there.
CREATE TABLE IF NOT EXISTS parallax.subject (
  id         text PRIMARY KEY,
  name       text NOT NULL,
  countries  text[] NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- The search queries per product. The config seeds them once; after that the app adds and removes them.
-- countries NULL: every country of the product. A removed query keeps its history and stops being collected.
CREATE TABLE IF NOT EXISTS parallax.tracked_query (
  subject   text NOT NULL REFERENCES parallax.subject (id) ON DELETE CASCADE,
  term      text NOT NULL CHECK (term = lower(btrim(term)) AND term <> ''),
  countries text[],
  active    boolean NOT NULL DEFAULT true,
  origin    text NOT NULL DEFAULT 'manual' CHECK (origin IN ('config', 'manual')),
  added_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (subject, term)
);

-- Tasks that run once a day although the collector starts every hour.
CREATE TABLE IF NOT EXISTS parallax.collector_run (
  subject text NOT NULL,
  task    text NOT NULL,
  run_on  date NOT NULL,
  PRIMARY KEY (subject, task, run_on)
);

-- Project settings, edited in the app. (A project is the "subject" of the tables above.)
ALTER TABLE parallax.subject ADD COLUMN IF NOT EXISTS web boolean NOT NULL DEFAULT false;
ALTER TABLE parallax.subject ADD COLUMN IF NOT EXISTS mobile boolean NOT NULL DEFAULT true;
ALTER TABLE parallax.subject ADD COLUMN IF NOT EXISTS app_store boolean NOT NULL DEFAULT true;
ALTER TABLE parallax.subject ADD COLUMN IF NOT EXISTS google_play boolean NOT NULL DEFAULT false;
ALTER TABLE parallax.subject ADD COLUMN IF NOT EXISTS app_store_id bigint;
ALTER TABLE parallax.subject ADD COLUMN IF NOT EXISTS play_package text;
ALTER TABLE parallax.subject ADD COLUMN IF NOT EXISTS site_ids text[] NOT NULL DEFAULT '{}';
ALTER TABLE parallax.subject ADD COLUMN IF NOT EXISTS auto_competitors integer NOT NULL DEFAULT 10 CHECK (auto_competitors BETWEEN 0 AND 50);
ALTER TABLE parallax.subject ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

-- ============ Google Play: followed apps, daily snapshots, updates ============

CREATE TABLE IF NOT EXISTS parallax.play_app (
  subject  text NOT NULL,
  country  text NOT NULL,
  package  text NOT NULL CHECK (package ~ '^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$'),
  origin   text NOT NULL CHECK (origin IN ('own', 'manual')),
  active   boolean NOT NULL DEFAULT true,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (subject, country, package)
);

CREATE TABLE IF NOT EXISTS parallax.play_snapshot (
  country        text NOT NULL,
  package        text NOT NULL,
  observed_on    date NOT NULL,
  observed_at    timestamptz NOT NULL,
  name           text NOT NULL,
  developer      text,
  icon_url       text,
  url            text,
  score          numeric(4, 3),
  ratings        bigint,
  reviews        bigint,
  installs       text,
  min_installs   bigint,
  version        text,
  updated_at     timestamptz,
  recent_changes text,
  screenshots    jsonb,
  price          text,
  PRIMARY KEY (country, package, observed_on)
);

-- Every update seen, keyed by Google's update time (the version may read "Varies with device").
CREATE TABLE IF NOT EXISTS parallax.play_update (
  country        text NOT NULL,
  package        text NOT NULL,
  updated_at     timestamptz NOT NULL,
  version        text,
  recent_changes text,
  first_seen     timestamptz NOT NULL,
  PRIMARY KEY (country, package, updated_at)
);

-- ============ Keyword research: importance, popularity proxy, ideas ============

ALTER TABLE parallax.tracked_query ADD COLUMN IF NOT EXISTS importance text NOT NULL DEFAULT 'secondary';
DO $$ BEGIN
  ALTER TABLE parallax.tracked_query ADD CONSTRAINT tracked_query_importance CHECK (importance IN ('core', 'secondary', 'exploratory'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Queries that say the same thing, e.g. one phrase in several languages, share a topic. NULL: the query is its own topic.
ALTER TABLE parallax.tracked_query ADD COLUMN IF NOT EXISTS topic text CHECK (topic IS NULL OR (topic = btrim(topic) AND topic <> ''));

-- How early the App Store's autocomplete offers a query: fewer letters needed means more people search it.
CREATE TABLE IF NOT EXISTS parallax.query_metric (
  subject    text NOT NULL,
  country    text NOT NULL,
  term       text NOT NULL,
  checked_on date NOT NULL,
  popularity smallint NOT NULL CHECK (popularity BETWEEN 0 AND 100),
  prefix_len smallint,
  hint_rank  smallint,
  PRIMARY KEY (subject, country, term)
);

-- New query ideas, each checked against the store before it is shown.
CREATE TABLE IF NOT EXISTS parallax.keyword_idea (
  subject    text NOT NULL,
  country    text NOT NULL,
  term       text NOT NULL,
  source     text NOT NULL CHECK (source IN ('llm')),
  results    integer,
  top_apps   text[],
  in_hints   boolean NOT NULL DEFAULT false,
  status     text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'added', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (subject, country, term)
);

-- "Refresh ideas" in the app: the collector runs the research at its next start.
CREATE TABLE IF NOT EXISTS parallax.research_request (
  subject      text PRIMARY KEY,
  requested_at timestamptz NOT NULL DEFAULT now()
);

-- ============ Google Play search, read in a browser ============
-- Google Play's robots.txt disallows its search pages. The owner chose to read them anyway, in a real
-- browser, once a day per query and country; off unless PARALLAX_PLAY_SEARCH=1 (src/play-search.js).
CREATE TABLE IF NOT EXISTS parallax.play_search (
  id           bigserial PRIMARY KEY,
  subject      text NOT NULL REFERENCES parallax.subject(id) ON DELETE CASCADE,
  country      text NOT NULL,
  term         text NOT NULL,
  observed_on  date NOT NULL,
  observed_at  timestamptz NOT NULL,
  status       text NOT NULL CHECK (status IN ('ok', 'failed')),
  result_count integer,
  UNIQUE (subject, country, term, observed_on)
);

CREATE TABLE IF NOT EXISTS parallax.play_search_position (
  search_id bigint NOT NULL REFERENCES parallax.play_search(id) ON DELETE CASCADE,
  position  integer NOT NULL,
  package   text NOT NULL,
  name      text,
  rating    numeric(3, 2),
  PRIMARY KEY (search_id, position)
);

CREATE OR REPLACE VIEW parallax.play_search_age AS
SELECT s.*, row_number() OVER (PARTITION BY subject, country, term ORDER BY observed_on DESC) AS age
FROM parallax.play_search s
WHERE status = 'ok';

-- One icon per app and store, refreshed whenever a search shows the app: the tables show apps as icons.
CREATE TABLE IF NOT EXISTS parallax.app_icon (
  store    text NOT NULL CHECK (store IN ('app-store', 'google-play')),
  app      text NOT NULL,
  icon_url text NOT NULL,
  seen_at  timestamptz NOT NULL,
  PRIMARY KEY (store, app)
);

-- Settings of the whole app that the operator edits in Settings, as JSON by key (e.g. 'install-estimate').
CREATE TABLE IF NOT EXISTS parallax.app_setting (
  key        text PRIMARY KEY,
  value      jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- The same app in two stores, confirmed by a person: its App Store ID and its Google Play package.
CREATE TABLE IF NOT EXISTS parallax.app_pair (
  subject      text NOT NULL REFERENCES parallax.subject(id) ON DELETE CASCADE,
  app_store_id bigint NOT NULL,
  play_package text NOT NULL CHECK (play_package ~ '^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$'),
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (subject, app_store_id),
  UNIQUE (subject, play_package)
);

-- ============ Store consoles: our own apps' real figures (App Store Connect, Play Console) ============

-- Daily figures per app, country and source, as the consoles report them. A newer report replaces
-- the days it covers (Apple restates late days; Google rewrites the month's file every day).
CREATE TABLE IF NOT EXISTS parallax.console_metric (
  store      text NOT NULL CHECK (store IN ('app-store', 'google-play')),
  app        text NOT NULL,
  day        date NOT NULL,
  country    text NOT NULL,
  source     text NOT NULL DEFAULT '',
  metric     text NOT NULL CHECK (metric IN ('impressions', 'page_views', 'downloads', 'redownloads',
                                             'installs', 'uninstalls', 'listing_visitors', 'listing_acquisitions')),
  value      bigint NOT NULL,
  report     text NOT NULL,
  fetched_at timestamptz NOT NULL,
  PRIMARY KEY (store, app, day, country, source, metric)
);

-- Report files already read: Apple's report instances by id, Google's objects by name and generation.
CREATE TABLE IF NOT EXISTS parallax.console_file (
  store   text NOT NULL,
  app     text NOT NULL,
  file    text NOT NULL,
  version text NOT NULL,
  read_at timestamptz NOT NULL,
  PRIMARY KEY (store, app, file)
);

-- Reviews of our own apps from the consoles: every territory (Apple), reviews with text (Google).
CREATE TABLE IF NOT EXISTS parallax.console_review (
  store        text NOT NULL CHECK (store IN ('app-store', 'google-play')),
  app          text NOT NULL,
  review_id    text NOT NULL,
  country      text,
  language     text,
  rating       smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title        text,
  body         text,
  version      text,
  author_hash  text,
  published_at timestamptz NOT NULL,
  first_seen   timestamptz NOT NULL,
  PRIMARY KEY (store, app, review_id)
);
CREATE INDEX IF NOT EXISTS console_review_app ON parallax.console_review (store, app, published_at DESC);
