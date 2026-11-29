"""Generate idempotent SQL batches from the GeoNames cities15000 download (CC BY 4.0).
Usage: python scripts/import-network-cities.py cities15000.zip output-directory
"""
import csv
import io
import sys
import zipfile
from pathlib import Path

def quote(value):
    return "'" + value.replace("'", "''") + "'"

archive, destination = sys.argv[1:]
rows = []
with zipfile.ZipFile(archive) as source, source.open('cities15000.txt') as raw:
    for r in csv.reader(io.TextIOWrapper(raw, encoding='utf8'), delimiter='\t', quoting=csv.QUOTE_NONE):
        rows.append('(' + ','.join([str(int(r[0])), quote(r[1]), quote(r[2]), quote(r[10]), quote(r[8]),
                                    str(float(r[4])), str(float(r[5])), str(int(r[14] or 0))]) + ')')
out = Path(destination)
out.mkdir(exist_ok=True, parents=True)
for i in range(0, len(rows), 650):
    sql = 'insert into public.fanmap_cities(id,name,ascii_name,region,country,lat,lon,population) values\n'
    sql += ',\n'.join(rows[i:i+650])
    sql += ' on conflict(id) do update set name=excluded.name,ascii_name=excluded.ascii_name,region=excluded.region,country=excluded.country,lat=excluded.lat,lon=excluded.lon,population=excluded.population;'
    (out / f'{i:06}.sql').write_text(sql)
