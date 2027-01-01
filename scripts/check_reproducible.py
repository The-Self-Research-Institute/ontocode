import argparse
import hashlib
import io
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

ROOT = pathlib.Path(__file__).resolve().parent.parent
EXTENSION = "ontology-vscode-extension"
WEBVIEW = f"{EXTENSION}/webview-src"
PARTS = ("java", "plugins", "web", "extension")
REACTOR = """<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion>
  <groupId>self.research.ontology</groupId>
  <artifactId>reproducible-check</artifactId>
  <version>1</version>
  <packaging>pom</packaging>
  <modules>
    <module>pom.xml</module>
    <module>ontology-desktop</module>
  </modules>
</project>
"""


def run(command, folder, env):
    program = shutil.which(command[0])
    if program is None:
        raise SystemExit(f"{command[0]} was not found on PATH")
    result = subprocess.run([program, *command[1:]], cwd=folder, env=env, text=True, encoding="utf-8",
                            errors="replace", stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    if result.returncode:
        print(result.stdout[-6000:])
        raise RuntimeError(f"{' '.join(command)} failed in {folder}")


def export(ref, folder):
    folder.mkdir(parents=True)
    data = subprocess.run(["git", "-c", "core.autocrlf=false", "archive", "--format=tar", ref],
                          cwd=ROOT, check=True, stdout=subprocess.PIPE).stdout
    with tarfile.open(fileobj=io.BytesIO(data)) as archive:
        archive.extractall(folder, filter="data")


def source_epoch(ref):
    pom = subprocess.run(["git", "show", f"{ref}:pom.xml"], cwd=ROOT, check=True, stdout=subprocess.PIPE,
                         text=True, encoding="utf-8").stdout
    match = re.search(r"<project\.build\.outputTimestamp>([^<]+)<", pom)
    if match is None:
        raise SystemExit("pom.xml has no project.build.outputTimestamp")
    return str(int(datetime.fromisoformat(match.group(1).replace("Z", "+00:00")).timestamp()))


def install(folder, env):
    run(["npm", "ci", "--ignore-scripts", "--prefer-offline", "--no-audit", "--no-fund"], folder, env)


def plugin_folders(copy):
    return sorted(p.parent for p in (copy / "plugins").glob("*/package-lock.json"))


def build(copy, parts, env, offline):
    if "java" in parts:
        (copy / "reactor.xml").write_text(REACTOR, encoding="utf-8")
        command = ["mvn", "-B", "-q", "-ntp", "-DskipTests", "-f", "reactor.xml", "package"]
        run(command + (["-o"] if offline else []), copy, env)
    if set(parts) - {"java"}:
        folders = plugin_folders(copy) + [copy / WEBVIEW]
        if "extension" in parts:
            folders.append(copy / EXTENSION)
        with ThreadPoolExecutor(3) as pool:
            list(pool.map(lambda folder: install(folder, env), folders))
    if "plugins" in parts:
        with ThreadPoolExecutor(3) as pool:
            list(pool.map(lambda folder: run(["npm", "run", "build"], folder, env), plugin_folders(copy)))
    if "web" in parts or "extension" in parts:
        run(["npm", "run", "build:vscode"], copy / WEBVIEW, env)
    if "extension" in parts:
        run(["npm", "run", "bundle:web"], copy / EXTENSION, env)
        run(["node", "scripts/build-checker.js"] + (["--offline"] if offline else []), copy / EXTENSION, env)
        run(["node", "node_modules/@vscode/vsce/vsce", "package", "--no-dependencies", "--out", "ontocode.vsix"],
            copy / EXTENSION, env)


def outputs(copy, parts):
    found = []
    if "java" in parts:
        found += copy.glob("*/target/*.jar")
        found += copy.glob("shared/*/target/*.jar")
    if "plugins" in parts:
        for folder in plugin_folders(copy):
            found += (folder / "dist").rglob("*")
    if "web" in parts:
        found += (copy / WEBVIEW / "dist").rglob("*")
    if "extension" in parts:
        found.append(copy / EXTENSION / "ontocode.vsix")
    return {p.relative_to(copy).as_posix(): p for p in found if p.is_file()}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def entries(path):
    with zipfile.ZipFile(path) as archive:
        return [(i.filename, i.date_time, digest(archive.read(i))) for i in archive.infolist()]


def explain(first, second):
    if not zipfile.is_zipfile(first) or not zipfile.is_zipfile(second):
        return "the content differs"
    left, right = entries(first), entries(second)
    a, b = ({name: value for name, _, value in rows} for rows in (left, right))
    changed = sorted(name for name in a.keys() | b.keys() if a.get(name) != b.get(name))
    if changed:
        return "different entries: " + ", ".join(changed[:10])
    if [row[0] for row in left] != [row[0] for row in right]:
        return "same entries in a different order"
    if [row[1] for row in left] != [row[1] for row in right]:
        return "same entries with different times"
    return "same entries, different archive details"


def compare(first, second):
    problems = [f"{name}: built only once" for name in sorted(first.keys() ^ second.keys())]
    lines = []
    for name in sorted(first.keys() & second.keys()):
        value = digest(first[name].read_bytes())
        if value == digest(second[name].read_bytes()):
            lines.append(f"{value}  {name}")
        else:
            problems.append(f"{name}: {explain(first[name], second[name])}")
    return lines, problems


def self_test():
    with tempfile.TemporaryDirectory() as folder:
        base = pathlib.Path(folder)

        def archive(name, year, text):
            path = base / name
            with zipfile.ZipFile(path, "w") as target:
                target.writestr(zipfile.ZipInfo("a.txt", (year, 1, 1, 0, 0, 0)), text)
            return path

        one = archive("one.jar", 2020, "x")
        cases = [(archive("same.jar", 2020, "x"), None), (archive("time.jar", 2021, "x"), "different times"),
                 (archive("text.jar", 2020, "y"), "different entries: a.txt")]
        for other, expected in cases:
            problems = compare({"f": one}, {"f": other})[1]
            if (expected is None and problems) or (expected and expected not in "".join(problems)):
                raise SystemExit(f"self-test failed for {other.name}: {problems}")
        if not compare({"f": one}, {})[1]:
            raise SystemExit("self-test failed: a missing file was accepted")
    print("self-test passed")


def main():
    parser = argparse.ArgumentParser(description="Build a commit twice in different folders and compare the files.")
    parser.add_argument("--ref", default="HEAD")
    parser.add_argument("--parts", default=",".join(PARTS))
    parser.add_argument("--work", type=pathlib.Path)
    parser.add_argument("--sums", type=pathlib.Path)
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--self-test", action="store_true")
    options = parser.parse_args()
    if options.self_test:
        self_test()
        return
    parts = options.parts.split(",")
    if set(parts) - set(PARTS):
        raise SystemExit(f"parts must be from {', '.join(PARTS)}")
    env = {**os.environ, "SOURCE_DATE_EPOCH": source_epoch(options.ref), "ENV_FILE": "webview-src/.env.vscode-prod"}
    if options.work:
        pathlib.Path(options.work).mkdir(parents=True, exist_ok=True)
    work = pathlib.Path(tempfile.mkdtemp(prefix="repro-", dir=options.work))
    try:
        copies = [work / "a", work / "second" / "copy"]
        for copy in copies:
            export(options.ref, copy)
            shutil.copy(copy / WEBVIEW / ".env.vscode-prod", copy / WEBVIEW / ".env.production")
            print(f"building {options.parts} in {copy}", flush=True)
            build(copy, parts, env, options.offline)
        first, second = (outputs(copy, parts) for copy in copies)
        if not first:
            raise SystemExit("nothing was built")
        lines, problems = compare(first, second)
    finally:
        shutil.rmtree(work, ignore_errors=True)
    if options.sums:
        options.sums.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"{len(lines)} identical, {len(problems)} different")
    for problem in problems:
        print(f"  {problem}")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
