"""Validate and unpack a preapproved GitHub artifact for the offline batch."""
import argparse
import hashlib
import json
import re
import shutil
import stat
from pathlib import Path, PurePosixPath
from tempfile import TemporaryDirectory
from zipfile import ZipFile

MAX_BYTES = 512 * 2**20
MAX_ENTRIES = 132
TILE_PATTERN = re.compile(r"tiles/[A-Za-z0-9_-]+\.osm\.pbf\Z")


def stage(artifact, output, manifest_sha256):
    if not re.fullmatch(r"[a-fA-F0-9]{64}", manifest_sha256):
        raise ValueError("An approved SHA-256 of manifest.json is required")
    if artifact.stat().st_size > MAX_BYTES or output.exists():
        raise ValueError("Artifact is too large or staging destination already exists")
    with ZipFile(artifact) as bundle:
        members = bundle.infolist()
        if len(members) > MAX_ENTRIES or sum(m.file_size for m in members) > MAX_BYTES:
            raise ValueError("Artifact exceeds the extracted size or file-count budget")
        names = {m.filename for m in members}
        if len(names) != len(members) or 'manifest.json' not in names:
            raise ValueError("Artifact has missing or duplicate filenames")
        for member in members:
            path = PurePosixPath(member.filename)
            if (path.is_absolute() or '..' in path.parts or stat.S_ISLNK(member.external_attr >> 16)
                    or not (member.filename in {'manifest.json','cells.csv','stops.csv','tiles/'}
                            or TILE_PATTERN.fullmatch(member.filename))):
                raise ValueError("Artifact includes a path outside the approved input layout")
        if bundle.getinfo('manifest.json').file_size >= 2**20:
            raise ValueError("Artifact manifest exceeds its size budget")
        raw = bundle.read('manifest.json')
        if hashlib.sha256(raw).hexdigest() != manifest_sha256.lower():
            raise ValueError("Artifact manifest is not the approved copy")
        manifest = json.loads(raw.decode("utf-8-sig"))
        declared = {item['osm']['file'] for item in manifest['tiles']}
        if (manifest['cells']['file'] != 'cells.csv' or manifest['stops']['file'] != 'stops.csv'
                or not all(TILE_PATTERN.fullmatch(name) for name in declared)
                or names - {'tiles/'} != declared | {'manifest.json','cells.csv','stops.csv'}):
            raise ValueError("Artifact and manifest have inconsistent file sets")
        with TemporaryDirectory(prefix="staging-", dir=output.parent) as temp:
            prepared = Path(temp) / "inputs"
            prepared.mkdir()
            (prepared / 'tiles').mkdir()
            for name in sorted(names - {'tiles/'}):
                with bundle.open(name) as entry, (prepared / name).open('xb') as target:
                    shutil.copyfileobj(entry, target, 2**20)
            prepared.rename(output)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--artifact", required=True, type=Path)
    cli.add_argument("--out", required=True, type=Path)
    cli.add_argument("--manifest-sha256", required=True)
    args = cli.parse_args()
    stage(args.artifact, args.out, args.manifest_sha256)
