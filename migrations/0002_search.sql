-- Full-text search. Contents are kept in step by triggers and joined back through `seq`,
-- so publication status is always checked against the live row.

CREATE VIRTUAL TABLE passage_fts USING fts5(
  title, standfirst, context, tokenize = 'porter unicode61 remove_diacritics 2'
);
INSERT INTO passage_fts (passage_fts, rank) VALUES ('rank', 'bm25(8.0, 3.0, 2.0)');

CREATE VIRTUAL TABLE junction_fts USING fts5(
  title, body, tokenize = 'porter unicode61 remove_diacritics 2'
);
INSERT INTO junction_fts (junction_fts, rank) VALUES ('rank', 'bm25(6.0, 1.0)');

CREATE TRIGGER passages_fts_insert AFTER INSERT ON passages BEGIN
  INSERT INTO passage_fts (rowid, title, standfirst, context)
  VALUES (new.seq, new.title, new.standfirst, new.domain || ' ' || new.setting);
END;
CREATE TRIGGER passages_fts_update AFTER UPDATE OF title, standfirst, domain, setting ON passages BEGIN
  UPDATE passage_fts SET title = new.title, standfirst = new.standfirst,
    context = new.domain || ' ' || new.setting WHERE rowid = new.seq;
END;
CREATE TRIGGER passages_fts_delete AFTER DELETE ON passages BEGIN
  DELETE FROM passage_fts WHERE rowid = old.seq;
END;

CREATE TRIGGER junctions_fts_insert AFTER INSERT ON junctions BEGIN
  INSERT INTO junction_fts (rowid, title, body)
  VALUES (new.seq, new.title, new.body || ' ' || new.decision || ' ' || new.outcome || ' ' || new.domain);
END;
CREATE TRIGGER junctions_fts_update AFTER UPDATE OF title, body, decision, outcome, domain ON junctions BEGIN
  UPDATE junction_fts SET title = new.title,
    body = new.body || ' ' || new.decision || ' ' || new.outcome || ' ' || new.domain WHERE rowid = new.seq;
END;
CREATE TRIGGER junctions_fts_delete AFTER DELETE ON junctions BEGIN
  DELETE FROM junction_fts WHERE rowid = old.seq;
END;
