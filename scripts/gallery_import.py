"""Read pg_dump custom archives as data only. Never execute SQL from the dump."""
from pathlib import Path
from datetime import datetime, timezone
from uuid import UUID
import os, re, sqlite3, secrets, subprocess, sys

root = Path(__file__).resolve().parents[1]
data = Path(os.environ.get("GALLERY_DATA", root / "data"))
tables = ['users', 'upload', 'article', 'article_media_assets', 'article_source_assets']
links = {'authorId':'users','userId':'users','thumbnailId':'upload','articleId':'article','uploadId':'upload'}

def source():
    if len(sys.argv) > 1:
        return Path(sys.argv[1])
    files = sorted((root.parent / 'ai-gallery-backend').glob('gallery_db_*.dump'))
    if not files:
        sys.exit('Provide a gallery dump path')
    return files[-1]

def decode(s):
    if s == r'\N':
        return None
    return re.sub(r'\\(.)', lambda m: {'t':'\t','n':'\n','r':'\r','b':'\b','v':'\v','f':'\f','\\':'\\'}[m[1]], s)

def read_dump(path):
    raw = subprocess.check_output(['pg_restore','--data-only','--file=-',path]).decode()
    rows = {t:[] for t in tables}
    table = None
    for line in raw.split('\n'):
        match = re.match(r'COPY public\.(\w+) \((.+)\) FROM stdin;', line)
        if match:
            table = match[1]
            fields = match[2].replace('"','').split(', ')
        elif line == r'\.':
            table = None
        elif table in rows:
            row = dict(zip(fields, map(decode, line.split('\t')), strict=True))
            if row.get('size') is not None:
                row['size'] = int(row['size'])
            for key in ('isCreator','isPublic'):
                if key in row:
                    row[key] = {'t':1,'f':0}[row[key]]
            for key in ('createdAt','updatedAt','lastLoginAt'):
                if row.get(key):
                    row[key] = datetime.fromisoformat(row[key]).astimezone(timezone.utc).isoformat(timespec='microseconds')
            rows[table].append(row)
    if not rows['article'] or not rows['users']:
        raise ValueError('Missing gallery data')
    return rows

def remap(rows):
    # RFC 9562: 48-bit Unix ms, version 7, 12-bit same-ms counter, variant 10, 62 random bits
    ids = {}
    last, counter = -1, 0
    ordered = sorted((r['createdAt'],r['id'],t) for t in tables[:3] for r in rows[t])
    for date,old,t in ordered:
        dt = datetime.fromisoformat(date)
        ms = int(dt.timestamp()) * 1000 + dt.microsecond // 1000
        counter = counter + 1 if ms == last else 0
        if counter >= 4096:
            raise ValueError('Too many IDs in a millisecond')
        last = ms
        ids[t,old] = str(UUID(int=(ms << 80) | (7 << 76) | (counter << 64) | (2 << 62) | secrets.randbits(62)))
    return ids

def translate(t,row,ids):
    return {k:ids[t if k=='id' else links[k],v] if v and (k=='id' or k in links) else v for k,v in row.items()}

def main():
    os.umask(0o077)
    data.mkdir(parents=True,exist_ok=True)
    db = data / 'gallery.db'
    if db.exists():
        sys.exit('Database already exists. Choose an empty GALLERY_DATA directory.')
    path = source()
    rows = read_dump(path)
    ids = remap(rows)
    tmp = data / ('import-' + secrets.token_hex(5))
    try:
        conn = sqlite3.connect(tmp)
        conn.executescript((root/'scripts/schema.sql').read_text())
        with conn:
            conn.executemany('INSERT INTO legacy VALUES(?,?,?)', [(t,o,n) for (t,o),n in ids.items()])
            for t, records in rows.items():
                print(t,len(records))
                for row in records:
                    fields = ','.join(row)
                    placeholders = ','.join(':'+k for k in row)
                    conn.execute(f'INSERT INTO {t} ({fields}) VALUES ({placeholders})',translate(t,row,ids))
        conn.close()
        os.link(tmp,db)
    finally:
        tmp.unlink(missing_ok=True)

if __name__ == '__main__':
    main()
