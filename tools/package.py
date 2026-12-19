"""Build the two local release archives from an exact, clean commit. No publishing."""
import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED


ROOT = Path(__file__).resolve().parents[1]


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT)


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def archive(paths, files, kind):
    buffer = io.BytesIO()
    with ZipFile(buffer, "w") as out:
        for name in sorted(paths):
            info = ZipInfo("dragon-memory/" + name, (1980, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            out.writestr(info, files[name], compress_type=ZIP_DEFLATED, compresslevel=9)

    with TemporaryDirectory(prefix="dm-verify-") as directory:
        with ZipFile(buffer) as zipped:
            require(zipped.testzip() is None, "Bad ZIP entry")
            zipped.extractall(directory)
        project = Path(directory) / "dragon-memory"
        for name in paths:
            require((project / name).read_bytes() == files[name], "Extracted bytes differ")
        subprocess.run(["node", "--no-warnings", "test/check-release.mjs", "--" + kind],
                       cwd=project, check=True)
    return buffer.getvalue()


def main():
    require(len(sys.argv) == 2, "Usage: python tools/package.py OUTPUT_DIRECTORY")
    dest = Path(sys.argv[1]).resolve()
    require(dest != ROOT and ROOT not in dest.parents, "Choose a folder outside the checkout")
    require(Path(git("rev-parse", "--show-toplevel").decode().strip()).resolve() == ROOT,
            "Use the standalone Dragon Memory repository")
    require(not git("status", "--porcelain", "--untracked-files=all"), "Commit reviewed changes first")
    head = git("rev-parse", "--verify", "HEAD").decode().strip()
    files = {}
    for item in git("ls-tree", "-rz", head).split(b"\0"):
        if not item:
            continue
        meta, raw = item.split(b"\t", 1)
        name = raw.decode("utf-8")
        path = PurePosixPath(name)
        mode, obj, oid = meta.decode().split()
        require(mode in ("100644", "100755") and obj == "blob", "Unsupported Git entry")
        require(not path.is_absolute() and path.as_posix() == name and ".." not in path.parts
                and ":" not in name and "\\" not in name, "Invalid release path")
        content = git("cat-file", "blob", oid)
        if name.endswith(".cmd"):
            content = content.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
        files[name] = content

    manifest = json.loads(files["release-files.json"])
    bundle = manifest["bundle"]
    source = bundle + manifest["sourceOnly"]
    require(len(source) == len(set(source)) and set(files) == set(source),
            "Review release-files.json against the committed tree")
    data = {"-source": archive(source, files, "source"), "": archive(bundle, files, "bundle")}
    version = json.loads(files["package.json"])["version"]
    dest.mkdir(parents=True, exist_ok=True)
    planned = {}
    for suffix, content in data.items():
        filename = f"dragon-memory-{version}{suffix}.zip"
        digest = hashlib.sha256(content).hexdigest()
        planned[dest / filename] = content
        planned[dest / (filename + ".sha256")] = f"{digest}  {filename}\n".encode("ascii")
    require(not any(p.exists() or p.is_symlink() for p in planned), "Choose a fresh output location")
    print("Built from", head)
    for path, content in planned.items():
        with path.open("xb") as target:
            target.write(content)
        print(path.name)


if __name__ == "__main__":
    main()
