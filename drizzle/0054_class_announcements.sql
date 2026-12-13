CREATE TABLE class_announcements (
	id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	course_id integer NOT NULL REFERENCES courses(id) ON DELETE cascade,
	title text NOT NULL,
	body text NOT NULL,
	created_at integer NOT NULL
);
CREATE INDEX class_announcements_course_idx ON class_announcements (course_id, created_at);
