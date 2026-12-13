CREATE TABLE site_content (
	key text PRIMARY KEY NOT NULL,
	value text DEFAULT '' NOT NULL,
	visible integer DEFAULT 1 NOT NULL,
	updated_at integer NOT NULL
);
CREATE TABLE site_news (
	id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	title text NOT NULL,
	body text DEFAULT '' NOT NULL,
	source text DEFAULT '' NOT NULL,
	source_url text DEFAULT '' NOT NULL,
	status text DEFAULT 'pending' NOT NULL,
	created_at integer NOT NULL,
	published_at integer
);
CREATE INDEX site_news_status_published_idx ON site_news (status, published_at);
