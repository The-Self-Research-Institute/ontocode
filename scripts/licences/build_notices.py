import argparse
import datetime
import json
import re
import subprocess
import sys
import zipfile
from collections import Counter, defaultdict
from difflib import SequenceMatcher
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import check_maven
import check_npm
import common

OUT = common.ROOT / "THIRD_PARTY_NOTICES.md"
PROGRAMS = common.ROOT / "licence-policy" / "shipped-programs.json"
SWRLAPI_TEXTS = {
    "edu.stanford.swrl:swrlapi": ["LICENSE.txt", "NaturalOrderComparator-NOTICE.txt"],
    "edu.stanford.swrl:swrlapi-drools-engine": ["LICENSE.txt"],
}
ZERO_BSD = common.ROOT / "licence-policy" / "0BSD.txt"
LGPL = common.ROOT / "licenses" / "lgpl"
USED_IN = {
    "ontology-auth": "Server", "ontology-editor": "Server", "ontology-gateway": "Server",
    "ontology-plugin-service": "Server", "ontology-reasoner-worker": "Server",
    "ontology-desktop": "Desktop app", "local-check": "VS Code extension", "electron-app": "Desktop app",
    "ontology-vscode-extension": "VS Code extension", "ontology-vscode-extension/webview-src": "User interface",
    "scripts": "Plugin installer",
}
TITLES = {
    "MIT": "MIT License", "MIT-0": "MIT No Attribution", "ISC": "ISC License", "0BSD": "BSD Zero Clause License",
    "BSD-2-Clause": "BSD 2-Clause License", "BSD-3-Clause": "BSD 3-Clause License",
    "Apache-2.0": "Apache License 2.0", "Apache-1.1": "Apache License 1.1", "MPL-2.0": "Mozilla Public License 2.0",
    "EPL-1.0": "Eclipse Public License 1.0", "EPL-2.0": "Eclipse Public License 2.0",
    "CDDL-1.0": "Common Development and Distribution License 1.0",
    "CDDL-1.1": "Common Development and Distribution License 1.1",
    "LGPL-2.0": "GNU Library General Public License 2.0", "LGPL-2.1": "GNU Lesser General Public License 2.1",
    "LGPL-3.0": "GNU Lesser General Public License 3.0", "GPL-3.0": "GNU General Public License 3.0",
    "GPL-2.0-with-classpath-exception": "GNU General Public License 2.0 with Classpath Exception",
    "Public-Domain": "Public Domain",
    "Unlicense": "The Unlicense", "CC0-1.0": "Creative Commons Zero 1.0", "BlueOak-1.0.0": "Blue Oak Model License 1.0.0",
    "Zlib": "zlib License", "Python-2.0": "Python Software Foundation License",
    "CC-BY-4.0": "Creative Commons Attribution 4.0", "UPL-1.0": "Universal Permissive License 1.0",
}
MARKERS = [
    ("Apache-2.0", "apache license version 2.0"), ("EPL-2.0", "eclipse public license - v 2.0"),
    ("EPL-1.0", "eclipse public license - v 1.0"), ("MPL-2.0", "mozilla public license version 2.0"),
    ("CDDL-1.1", "common development and distribution license (cddl) version 1.1"),
    ("CDDL-1.0", "common development and distribution license (cddl) version 1.0"),
    ("BlueOak-1.0.0", "blue oak model license"), ("Unlicense", "free and unencumbered software released into the public domain"),
    ("UPL-1.0", "universal permissive license"), ("CC0-1.0", "cc0 1.0 universal"),
    ("Python-2.0", "python software foundation license version 2"),
    ("BSD-3-Clause", "endorse or promote products"), ("BSD-2-Clause", "redistributions in binary form"),
    ("MIT", "the above copyright notice and this permission notice shall be included"),
    ("ISC", "copyright notice and this permission notice appear in all copies"),
    ("0BSD", "permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted"),
    ("Zlib", "altered source versions must be plainly marked"),
]
FILE_RE = re.compile(r"(?:^|/)(licen[cs]es?|notice|copying|copyright)([-._ ][^/]*)?$", re.I)
SKIP_FILE = re.compile(r"\.(class|js|cjs|mjs|ts|json|html?|css|java|map|docs?)$", re.I)
COPY_RE = re.compile(r"^[\s*#/>-]*((?:portions )?(?:copyright|\(c\)|©).*\S)\s*$", re.I)
NOT_COPY = re.compile(r"copyright (notice|holder|owner|licen[cs]e|statement|law|interest|and|or|to|in|\[yyyy\]|yyyy|\{)|\[name of|<year>|\[fullname\]", re.I)
MAX_WHOLE_FILE = 2


def squash(text):
    lines = [l for l in text.splitlines() if not (COPY_RE.match(l) and not NOT_COPY.search(l)) and not re.fullmatch(r"\s*(all rights reserved\.?|the mit license( \(mit\))?|mit license|isc license|\(the mit license\))\s*", l, re.I)]
    return re.sub(r"[\s*#>/=_-]+", " ", re.sub(r"[“”\"'`’,:]", "", " ".join(lines))).strip().lower()


def recognise(text):
    body = squash(text)
    ids = [spdx for spdx, marker in MARKERS if re.sub(r"[\s*#>/=_-]+", " ", re.sub(r"[\"',:]", "", marker)).strip() in body]
    return [i for i in ids if not (i == "BSD-2-Clause" and "BSD-3-Clause" in ids) and not (i == "0BSD" and "ISC" in ids)]


def copyrights(text):
    found = []
    for line in text.splitlines():
        m = COPY_RE.match(line)
        if m and not NOT_COPY.search(line) and re.search(r"\d{4}|copyright.*(\(c\)|©)|©", line, re.I):
            clean = re.sub(r"\s+", " ", m.group(1)).strip(" */")
            if len(clean) < 300 and clean not in found:
                found.append(clean)
    return found


def tidy(text):
    text = text.replace("\r\n", "\n").replace("\r", "\n").replace("\f", "\n").strip("\n")
    return "\n".join(l.rstrip() for l in text.split("\n")).replace("```", "'''")


def jar_files(path):
    files = {}
    if path.exists():
        with zipfile.ZipFile(path) as z:
            for n in z.namelist():
                if FILE_RE.search(n) and not SKIP_FILE.search(n) and not n.endswith("/"):
                    files[n] = tidy(z.read(n).decode("utf-8", errors="replace"))
    return files


def folder_files(folder):
    if not folder.exists():
        return {}
    return {p.name: tidy(p.read_text(encoding="utf-8", errors="replace")) for p in sorted(folder.iterdir())
            if p.is_file() and FILE_RE.search(p.name) and not SKIP_FILE.search(p.name)}


def pom_value(group, artifact, version, tag, depth=0):
    path = check_maven.pom_path(group, artifact, version)
    if not path.exists() or depth > 8:
        return ""
    root = check_maven.ET.parse(path).getroot()
    value = re.sub(r"\s+", " ", check_maven.text(root, tag))
    if value and "${" not in value:
        return value
    parent = check_maven.child(root, "parent")
    if tag != "url" or parent is None:
        return ""
    t = check_maven.text
    return pom_value(t(parent, "groupId"), t(parent, "artifactId"), t(parent, "version"), tag, depth + 1)


def developers(pom):
    if not pom.exists():
        return []
    root = check_maven.ET.parse(pom).getroot()
    people = check_maven.child(root, "developers")
    names = [check_maven.text(d, "name") for d in people] if people is not None else []
    company = check_maven.child(root, "organization")
    return [n for n in names if n and "${" not in n and "@" not in n] or ([check_maven.text(company, "name")] if company is not None else [])


def npm_authors(info):
    people = [info.get("author"), *(info.get("contributors") or [])]
    names = [p.get("name", "") if isinstance(p, dict) else re.sub(r"\s*[<(].*", "", p or "") for p in people]
    return [n for n in dict.fromkeys(names) if n and "@" not in n]


def direct_maven():
    direct = set()
    for pom in common.ROOT.glob("**/pom.xml"):
        if "node_modules" in pom.parts or "target" in pom.parts:
            continue
        root = check_maven.ET.parse(pom).getroot()
        deps = check_maven.child(root, "dependencies")
        for dep in deps if deps is not None else []:
            direct.add((check_maven.text(dep, "groupId"), check_maven.text(dep, "artifactId")))
    return direct


def repackaged():
    items = {}
    root_pom = check_maven.ET.parse(common.ROOT / "pom.xml").getroot()
    values = {check_maven.local(e.tag): (e.text or "").strip() for e in check_maven.child(root_pom, "properties") if isinstance(e.tag, str)}
    for pom in common.ROOT.glob("shared/*/pom.xml"):
        for item in check_maven.ET.parse(pom).getroot().iter():
            if isinstance(item.tag, str) and check_maven.local(item.tag) == "artifactItem":
                t = check_maven.text
                version = re.sub(r"\$\{(.+?)\}", lambda m: values.get(m.group(1), m.group(0)), t(item, "version"))
                items[(t(item, "groupId"), t(item, "artifactId"), version)] = {"ontology-swrl"}
    return items


def added_by_spring_boot(deps):
    return {("org.springframework.boot", "spring-boot-jarmode-tools", version): modules
            for (_, artifact, version), modules in deps.items() if artifact == "spring-boot"}


def where_used(modules):
    where = {USED_IN[m] for m in modules if m in USED_IN}
    return where | {"Server", "Desktop app"} if "ontology-swrl" in modules else where


def maven_packages(policy):
    changed = repackaged()
    deps = check_maven.collect(True)
    direct = direct_maven() | {k[:2] for k in changed}
    for (group, artifact, version), modules in {**deps, **added_by_spring_boot(deps), **changed}.items():
        where = where_used(modules)
        if not where:
            continue
        name = f"{group}:{artifact}"
        rule = artifact if artifact == "spring-boot-jarmode-tools" else name
        status, licence, _ = common.judge(policy, "maven", rule, version, check_maven.pom_licences(group, artifact, version))
        base = check_maven.pom_path(group, artifact, version)
        jars = [base.with_suffix(".jar")] + sorted(base.parent.glob(f"{artifact}-{version}-*.jar"))
        jar = next((j for j in jars if j.exists() and not re.search(r"-(sources|javadoc|tests)\.jar$", j.name)), base)
        yield {"name": name, "version": version, "licence": licence, "status": status, "where": where, "kind": "Maven",
               "direct": (group, artifact) in direct, "description": pom_value(group, artifact, version, "description"),
               "home": pom_value(group, artifact, version, "url"), "files": jar_files(jar), "found": jar.exists(),
               "authors": developers(base), "changed": (group, artifact, version) in changed,
               "link": f"https://repo1.maven.org/maven2/{group.replace('.', '/')}/{artifact}/{version}/"}


def npm_packages(policy):
    for project in check_npm.projects() + [common.ROOT / "scripts"]:
        label = project.relative_to(common.ROOT).as_posix()
        lock = json.loads((project / "package-lock.json").read_text(encoding="utf-8"))["packages"]
        wanted = lock[""].get("dependencies", {})
        for key, entry in lock.items():
            if not key or entry.get("link") or entry.get("dev"):
                continue
            folder = project / key
            manifest = folder / "package.json"
            info = json.loads(manifest.read_text(encoding="utf-8")) if manifest.exists() else {}
            if info.get("version") != entry.get("version"):
                info, folder = {}, project / "missing"
            name = key.split("node_modules/")[-1]
            expr = check_npm.declared(entry, manifest).replace("SEE LICENSE IN", "").strip()
            status, licence, _ = common.judge(policy, "npm", name, entry.get("version", ""), expression=expr)
            repo = info.get("repository") or ""
            repo = repo.get("url", "") if isinstance(repo, dict) else repo
            repo = re.sub(r"^git\+|\.git$", "", repo)
            yield {"name": name, "version": entry.get("version", ""), "licence": licence, "status": status,
                   "where": {USED_IN.get(label, "Plugins")}, "kind": "npm", "direct": key == "node_modules/" + name and name in wanted,
                   "description": re.sub(r"\s+", " ", info.get("description") or ""),
                   "home": info.get("homepage") or (repo if repo.startswith("http") else ""), "files": folder_files(folder),
                   "authors": npm_authors(info), "changed": False, "found": bool(info), "link": entry.get("resolved", "")}


def merge(packages):
    merged = {}
    for p in packages:
        have = merged.setdefault((p["kind"], p["name"], p["version"]), p)
        have["where"] |= p["where"]
        have["direct"] = have["direct"] or p["direct"]
        for field in ("description", "home", "files", "found", "authors"):
            have[field] = have[field] or p[field]
    return sorted(merged.values(), key=lambda p: (p["name"].lower(), p["version"]))


def chosen(policy, p):
    pick = policy.get("choices", {}).get(p["name"])
    if p["licence"].startswith("unknown:"):
        return p["licence"][8:], [p["licence"][8:]]
    names = [n for n in re.split(r"\s+(?:OR|AND)\s+|[()]", p["licence"]) if n]
    if p["name"] in policy["allowedByName"].get("LGPL-3.0", []) + policy["allowedByName"].get("LGPL-2.1", []) + policy["allowedByName"].get("LGPL-2.0", []):
        return next((n for n in names if n.startswith("LGPL")), names[0]), names
    if pick:
        return pick, names
    if " AND " in p["licence"]:
        return names[0], names
    return next((n for n in names if n in policy["allowed"]), names[0]), names


def standard_texts(packages):
    seen = defaultdict(Counter)
    sample = {}
    for p in packages:
        for name, text in p["files"].items():
            ids = recognise(text)
            if len(ids) == 1 and "notice" not in name.lower() and len(text) < 40000:
                body = squash(text)
                seen[ids[0]][body] += 1
                sample.setdefault((ids[0], body), text)
    texts = {}
    for spdx, bodies in seen.items():
        body = bodies.most_common(1)[0][0]
        lines = [l for l in sample[(spdx, body)].split("\n") if not (COPY_RE.match(l) and not NOT_COPY.search(l))]
        texts[spdx] = (body, "\n".join(lines).strip("\n"))
    for spdx in ("LGPL-2.0", "LGPL-2.1", "LGPL-3.0"):
        text = tidy((LGPL / f"{spdx}.txt").read_text(encoding="utf-8"))
        texts[spdx] = (squash(text), text)
    text = tidy(ZERO_BSD.read_text(encoding="utf-8"))
    texts.setdefault("0BSD", (squash(text), text))
    return texts


def close(a, b):
    if a == b:
        return True
    return abs(len(a) - len(b)) <= 0.05 * max(len(a), len(b)) and SequenceMatcher(None, a.split(), b.split(), autojunk=False).ratio() > 0.985


def anchor(text):
    return re.sub(r"[^\w\- ]", "", text.lower()).replace(" ", "-")


def title(spdx):
    return TITLES.get(spdx, spdx)


def own_text(files, texts, cache):
    copy, keep = [], []
    for name, text in files.items():
        for c in copyrights(text):
            if c not in copy:
                copy.append(c)
        body = squash(text)
        if not body:
            continue
        if body not in cache:
            ids = [i for i in recognise(text) if i in texts]
            cache[body] = next((i for i in ids if close(body, texts[i][0])), None)
        if cache[body] is None and text not in keep:
            keep.append(text)
    return [c for c in copy if not any(c in re.sub(r"\s+", " ", k) for k in keep)], keep


def package_block(p, texts, cache, shared):
    used, names = p["chosen"], p["names"]
    out = [f"#### {p['name']} ({p['version']})"]
    if p["description"]:
        d = p["description"].replace("<", "&lt;").replace("|", "\\|")
        out.append(f"- **Description**: {d if len(d) < 300 else d[:297] + '...'}")
    out.append(f"- **License**: {title(used)}")
    others = [title(n) for n in names if n != used]
    if others:
        out.append(f"- **{'Also applies' if ' AND ' in p['licence'] else 'Other Licenses Declared'}**: {', '.join(dict.fromkeys(others))}")
    out.append(f"- **Dependency Type**: {'Direct' if p['direct'] else 'Transitive'}")
    out.append(f"- **Used In**: {', '.join(sorted(p['where']))}")
    if p["authors"]:
        out.append(f"- **Authors**: {', '.join(p['authors'][:12])}{' and others' if len(p['authors']) > 12 else ''}")
    if p["changed"]:
        out.append("- **Changes**: Repackaged with some classes removed. The rest is unchanged.")
    if p["home"].startswith("http"):
        out.append(f"- **Project Details**: [{p['name']}]({p['home']})")
    if p["link"]:
        out.append(f"- **{p['kind']}**: [{p['name']} {p['version']} package]({p['link']})")
    if p["files"]:
        out.append("- **License Found In**: " + ", ".join(f"`{n}`" for n in p["files"]))
    ids = [used] + ([n for n in names if n != used] if " AND " in p["licence"] else [])
    links = [f"[{title(i)}](#full-text-{anchor(title(i))})" for i in ids if i in texts]
    if links:
        out.append(f"- **License Text**: {', '.join(links)}")
    copy, keep = own_text(p["files"], texts, cache)
    for text in keep:
        if text in shared:
            out.append(f"- **Notice Text**: [{shared[text]}](#{anchor(shared[text])})")
    if not copy and not keep:
        out.append("- **Copyright**: No copyright holder is named in the package.")
    if copy:
        out += ["", "```text", *copy, "```"]
    for text in keep:
        if text not in shared:
            out += ["", "```text", text, "```"]
    return "\n".join(out)


GROUPS = [
    ("MIT License", {"MIT", "MIT-0"}), ("BSD Licenses", {"BSD-2-Clause", "BSD-3-Clause", "0BSD"}), ("ISC License", {"ISC"}),
    ("Apache License 2.0", {"Apache-2.0"}), ("Eclipse Public License", {"EPL-1.0", "EPL-2.0"}),
    ("GNU Lesser General Public License", {"LGPL-2.0", "LGPL-2.1", "LGPL-3.0"}), ("Other Licenses", None),
]


def render(packages, programs, policy, revision, date):
    for p in packages:
        p["chosen"], p["names"] = chosen(policy, p)
    texts = standard_texts(packages)
    cache = {}
    uses = Counter(t for p in packages for t in own_text(p["files"], texts, cache)[1])
    shared = {t: f"Shared Notice {i}" for i, (t, n) in enumerate(((t, n) for t, n in uses.items() if n >= MAX_WHOLE_FILE), 1)}
    grouped = defaultdict(list)
    for p in packages:
        grouped[next(g for g, ids in GROUPS if ids is None or p["chosen"] in ids)].append(p)
    sections = [g for g, _ in GROUPS if grouped[g]]
    needed = {i for p in packages for i in [p["chosen"]] + (p["names"] if " AND " in p["licence"] else [])}
    direct = sum(p["direct"] for p in packages)
    kinds = Counter(p["kind"] for p in packages)
    out = ["# Third-Party Notices", "",
           "This document lists the third-party software that OntoCode ships: the servers, the web app, the desktop app and the VS Code extension. "
           "Tools used only to build or test OntoCode are not listed.", "",
           "## Version and Update Information", "",
           f"- **Date Generated**: {date}", f"- **Revision ID**: `{revision}`",
           "- **Report Source**: Generated by `scripts/licences/build_notices.py` from the package lists and the licence files inside each package",
           f"- **Packages Covered**: {len(packages)} ({direct} direct, {len(packages) - direct} transitive), {kinds['Maven']} from Maven and {kinds['npm']} from npm",
           "", "## Contents", "", "- [Separate Programs](#separate-programs)", "- [Package Index](#package-index)",
           *[f"- [{g}](#{anchor(g)})" for g in sections]]
    if shared:
        out.append("- [Shared Notices](#shared-notices)")
    out += ["- [License Texts](#license-texts)", "", "## Separate Programs", "", "| Program | Version | License | Used In | Notes |",
            "| --- | --- | --- | --- | --- |"]
    out += [f"| [{x['name']}]({x['url']}) | {x['version']} | {x['licence']} | {x['usedIn']} | {x['note']} |" for x in programs]
    out += ["", "How we chose a license where a package offers more than one: [licence-decisions.md](licenses/licence-decisions.md). "
            "How to replace the LGPL libraries: [licenses/lgpl](licenses/lgpl/README.md).", "",
            "## Package Index", "", "| Package | Version | License | Dependency |", "| --- | --- | --- | --- |"]
    for p in packages:
        head = f"{p['name']} ({p['version']})"
        out.append(f"| [{p['name']}](#{anchor(head)}) | {p['version']} | {p['chosen']} | {'Direct' if p['direct'] else 'Transitive'} |")
    for g in sections:
        out += ["", f"## {g}"]
        for p in grouped[g]:
            out += ["", package_block(p, texts, cache, shared)]
    if shared:
        out += ["", "## Shared Notices", "", "These texts are the same in several packages, so each is printed once."]
        for text, name in shared.items():
            out += ["", f"#### {name}", "", "```text", text, "```"]
    out += ["", "## License Texts"]
    for spdx in sorted(i for i in needed if i in texts):
        out += ["", f"#### Full Text: {title(spdx)}", "", "```text", texts[spdx][1], "```"]
    problems = [f"no licence text for {i}" for i in sorted(needed) if i not in texts and i != "Public-Domain" and any(p["chosen"] == i and not p["files"] for p in packages)]
    problems += [f"{p['status']}: {p['name']} {p['version']} [{p['licence']}]" for p in packages if p["status"] in ("blocked", "unknown")]
    problems += [f"not installed here, licence file not read: {p['name']} {p['version']}" for p in packages if not p["found"] and p["status"] != "curated"]
    return "\n".join(out) + "\n", problems


def main():
    ap = argparse.ArgumentParser(description="Rebuild THIRD_PARTY_NOTICES.md. Run check_maven.py first and npm ci in each project.")
    ap.add_argument("--out", type=Path, default=OUT)
    args = ap.parse_args()
    policy = common.load_policy()
    packages = merge([*maven_packages(policy), *npm_packages(policy)])
    for p in packages:
        for name in SWRLAPI_TEXTS.get(p["name"], []):
            path = f"licenses/swrlapi/{name}"
            p["files"][path] = tidy((common.ROOT / path).read_text(encoding="utf-8"))
    revision = subprocess.run(["git", "rev-parse", "HEAD"], cwd=common.ROOT, capture_output=True, text=True, check=True).stdout.strip()
    programs = json.loads(PROGRAMS.read_text(encoding="utf-8"))
    text, problems = render(packages, programs, policy, revision, datetime.date.today().isoformat())
    args.out.write_text(text, encoding="utf-8", newline="\n")
    print(f"{args.out.name}: {len(packages)} packages, {len(text) // 1024} KB")
    for p in problems:
        print("CHECK", p)
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
