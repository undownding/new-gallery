"""Check every migrated record, join and UUID against the source archive."""
from gallery_import import data, tables, source, read_dump, translate
from datetime import datetime
from uuid import UUID
import sqlite3

db = sqlite3.connect(f'file:{data / "gallery.db"}?mode=ro',uri=True)
db.row_factory = sqlite3.Row
assert not db.execute("PRAGMA foreign_key_check").fetchall()
assert db.execute("PRAGMA integrity_check").fetchone()[0] == 'ok'
ids = {(t,o):n for t,o,n in db.execute("SELECT * FROM legacy")}
rows = read_dump(source())
ordered = sorted((r['createdAt'],r['id'],t) for t in tables[:3] for r in rows[t])
assert len(ids)==len(ordered)
last = ''
for date,old,t in ordered:
    new = ids[t,old]
    dt = datetime.fromisoformat(date)
    uid = UUID(new)
    assert uid.version == 7 and uid.int >> 80 == int(dt.timestamp()) * 1000 + dt.microsecond//1000
    assert last < new
    last = new
print(f'{len(ids)} ordered UUIDv7, {sum(UUID(o).version != 7 for _,o in ids)} originally not v7')
for t,records in rows.items():
    local = [dict(x) for x in db.execute(f'SELECT * FROM {t}')]
    if t in tables[:3]:
        index = {r['id']:r for r in local}
        for row in records:
            expected = translate(t,row,ids)
            actual = index[expected['id']]
            if t=='upload':
                if expected['size'] is None:
                    expected['size'] = actual['size']
                file = data / 'media' / actual['id']
                assert file.stat().st_size == actual['size'] and actual['width'] and actual['height'],file
            assert expected.items() <= actual.items(), (t,row['id'])
    else:
        pairs = {(r['articleId'],r['uploadId']) for r in local}
        expected = {(ids['article',r['articleId']],ids['upload',r['uploadId']]) for r in records}
        assert expected <= pairs
    print(t,len(records),'OK')
