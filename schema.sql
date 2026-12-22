CREATE TABLE IF NOT EXISTS votes (
  item_id    INTEGER NOT NULL,
  voter      TEXT    NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (item_id, voter)
) WITHOUT ROWID;
