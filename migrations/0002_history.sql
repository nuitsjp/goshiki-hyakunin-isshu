-- 端末で確定した一組の記録を、再送時にも同じキーで送る。
CREATE TABLE history (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  player INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  nonce BLOB NOT NULL,
  data BLOB NOT NULL,
  UNIQUE(player, nonce)
);
CREATE INDEX history_order ON history(player, seq);

-- NULL は「おまかせ」に戻した操作。古い端末の設定で上書きしない。
CREATE TABLE levels (
  player INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  color TEXT NOT NULL,
  level INTEGER,
  at INTEGER NOT NULL,
  PRIMARY KEY (player, color)
) WITHOUT ROWID;
