"""Static checks for the Ingobility web app (dashboard/).

The frontend is plain ES modules without a build step, so these tests guard the
contracts a bundler or type checker would otherwise catch:
module registry <-> views, DE/EN text parity, imports <-> exports, data keys,
no external scripts, and that planned modules are never shown as live features.
"""
import json
import re

import pytest

from ingomob.config import PROJECT_ROOT

DASH = PROJECT_ROOT / "dashboard"
JS = DASH / "assets" / "js"
I18N = DASH / "assets" / "i18n"


def _mods():
    return json.loads((DASH / "assets" / "modules.json").read_text(encoding="utf-8"))


def _items():
    return [i for g in _mods()["groups"] for i in g["items"]]


def _js_files():
    return sorted(JS.rglob("*.js"))


def _src(p):
    return p.read_text(encoding="utf-8")


def test_registry_views_exist_and_planned_modules_are_flagged():
    items = _items()
    ids = [i["id"] for i in items]
    assert len(ids) == len(set(ids)), "duplicate module ids"
    assert _mods()["default"] in ids
    for i in items:
        assert (JS / "views" / f"{i['view']}.js").exists(), i
        assert i["status"] in {"live", "planned"}, i
        if i["status"] == "planned":
            # planned modules may only render the roadmap page, never data views
            assert i["view"] == "roadmap" and isinstance(i.get("phase"), int), i
        else:
            assert i["view"] != "roadmap", i
        assert set(i.get("filters", [])) <= {"tag", "kreis"}, i


def test_i18n_parity_and_no_empty_texts():
    de = json.loads((I18N / "de.json").read_text(encoding="utf-8"))
    en = json.loads((I18N / "en.json").read_text(encoding="utf-8"))
    assert set(de) == set(en), sorted(set(de) ^ set(en))[:20]
    for lang, d in (("de", de), ("en", en)):
        empty = [k for k, v in d.items() if not str(v).strip()]
        assert not empty, (lang, empty)
    # placeholders must match between languages
    ph = re.compile(r"\{(\w+)\}")
    diff = [k for k in de if set(ph.findall(de[k])) != set(ph.findall(en[k]))]
    assert not diff, diff


def _translation_keys(source, suffixes):
    """Expand only known concatenations. A new expression needs its own domain."""
    for match in re.finditer(r"""\bt\(\s*(['"])([\w.]+)\1""", source):
        prefix = match[2]
        rest = source[match.end():].lstrip()
        if not rest.startswith("+"):
            yield prefix
            continue
        expr = re.match(r"\+\s*([\w.]+)\s*(?=[,)])", rest)
        assert expr and (prefix, expr[1]) in suffixes, (prefix, rest[:60])
        choices = suffixes[prefix, expr[1]]
        assert choices, prefix
        for suffix in choices:
            yield prefix + suffix


def test_every_static_text_key_exists():
    state = _src(JS / "core/state.js")

    def options(name):
        declaration = re.search(rf"export const {name} = \[([^\]]+)\]", state)
        assert declaration, name
        return [s.strip().strip("'\"") for s in declaration[1].split(",") if s.strip()]

    suffixes = {
        ("day.", "state.day"): options("DAYS"),
        ("kreis.", "state.kreis"): options("KREISE"),
        # Both outcomes of scripts/msv_m1.py, including the absent first-observation case.
        ("msv.nb.", "r.prior_listing"): ("parallel", "first_observed"),
    }
    for lang in ("de", "en"):
        texts = json.loads(_src(I18N / f"{lang}.json"))
        missing = {}
        for f in _js_files():
            for key in _translation_keys(_src(f), suffixes):
                if key not in texts:
                    missing.setdefault(f.name, set()).add(key)
        assert not missing, (lang, missing)


def test_literal_keys_and_unregistered_expressions_are_not_ignored():
    source = """t('day.'); t('day.' + state.day); t("other")"""
    domain = {("day.", "state.day"): ("a", "b")}
    assert list(_translation_keys(source, domain)) == ["day.", "day.a", "day.b", "other"]
    with pytest.raises(AssertionError):
        list(_translation_keys("t('day.' + unknown)", domain))


def test_every_module_has_navigation_texts():
    de = json.loads((I18N / "de.json").read_text(encoding="utf-8"))
    for i in _items():
        assert f"nav.{i['id']}" in de and f"mod.{i['id']}" in de, i["id"]
        if i["status"] == "planned":
            for part in ("goal", "scope", "data", "base"):
                assert f"rd.{i['id']}.{part}" in de, (i["id"], part)
    for g in _mods()["groups"]:
        assert f"nav.g.{g['id']}" in de, g["id"]


def _named_sources(source):
    """Imports and named re-exports both require an existing source binding."""
    pattern = r"""\b(import|export)\s*\{([^}]+)\}\s*from\s*['"]([^'"]+)['"]"""
    for kind, names, target in re.findall(pattern, source):
        for spec in names.split(","):
            if spec.strip():
                parts = re.split(r"\s+as\s+", spec.strip())
                yield kind, target, parts[0], parts[-1]


def _exports(path):
    s = _src(path)
    names = set(re.findall(r"export\s+(?:async\s+)?(?:function|const|let|class)\s+([\w$]+)", s))
    return names


def _resolved_exports(path, ancestors=()):
    path = path.resolve()
    assert path not in ancestors, f"circular re-export: {path}"
    names = _exports(path)
    for kind, target, src, public in _named_sources(_src(path)):
        if kind == "export":
            origin = (path.parent / target).resolve()
            assert origin.is_file(), (path, target)
            assert src in _resolved_exports(origin, (*ancestors, path)), (path, src, target)
            names.add(public)
    return names


def test_named_imports_resolve_to_exports():
    problems = []
    for f in _js_files():
        for kind, target, name, _ in _named_sources(_src(f)):
            tgt = (f.parent / target).resolve()
            assert tgt.is_file(), (f.name, target)
            if name not in _resolved_exports(tgt):
                problems.append(f"{f.relative_to(JS)} {kind}s {name} from {target}")
    assert not problems, problems


def test_reexport_requires_real_source_binding(tmp_path):
    origin, facade = tmp_path / "source.js", tmp_path / "facade.js"
    origin.write_text("export function helper() {}", encoding="utf-8")
    facade.write_text("export { helper as publicName } from './source.js';", encoding="utf-8")
    assert _resolved_exports(facade) == {"publicName"}
    origin.write_text("export function different() {}", encoding="utf-8")
    with pytest.raises(AssertionError):
        _resolved_exports(facade)


def test_used_helpers_are_imported():
    """Catch a helper (e.g. pct, kreisTiny) used in a file without importing it."""
    exported = {}
    for f in _js_files():
        for n in _exports(f):
            exported.setdefault(n, f)
    problems = []
    scan = [f for f in _js_files() if f.parent.name == "views" or f.name == "main.js"]
    for f in scan:
        s = _src(f)
        imported = set()
        for names, _ in re.findall(r"import\s*\{([^}]+)\}\s*from\s*'([^']+)'", s):
            imported |= {x.strip().split(" as ")[-1] for x in names.split(",") if x.strip()}
        local = _exports(f) | set(re.findall(r"(?:function|const|let|class)\s+(\w+)", s))
        body = re.sub(r"import\s*\{[^}]+\}\s*from\s*'[^']+';", "", s)
        for n, src in exported.items():
            if src == f or n in imported or n in local or n in {"render", "destroy"}:
                continue
            if re.search(rf"(?<![\w.$']){re.escape(n)}\s*\(", body):
                problems.append(f"{f.relative_to(JS)} uses {n}() without import")
    assert not problems, problems


def test_frontend_reads_only_exported_data_keys():
    keys = {"meta", "kpis", "kreise", "linien", "haltestellen", "datenlage", "einwohner",
            "gemeinden", "zellen_ohne", "profile", "abgleich", "stunden"}
    used = set()
    for f in _js_files():
        used |= set(re.findall(r"\bD\.(\w+)", _src(f)))
    assert used <= keys, used - keys


@pytest.mark.parametrize("name", ["index.html", "methodik.html", "oepnv.html"])
def test_pages_load_no_external_scripts_or_fonts(name):
    html = (DASH / name).read_text(encoding="utf-8")
    assert not re.search(r"<script[^>]+src=\"https?://", html), name
    assert "fonts.googleapis" not in html and "YOUR_GITHUB_USER" not in html


def test_no_live_indicator_and_no_secrets_in_frontend():
    for f in _js_files():
        s = _src(f)
        assert not re.search(r"(api[_-]?key|access[_-]?token|secret)\s*[:=]", s, re.I), f.name
    de = json.loads((I18N / "de.json").read_text(encoding="utf-8"))
    # no claim of live data while no real-time integration exists
    hits = [k for k, v in de.items() if re.search(r"\blive\b", re.sub(r"\{\w+\}", "", v), re.I)
            and not k.startswith(("rd.", "dq.area.test_live"))]
    assert not hits, hits


def test_legacy_link_redirect_and_module_entry():
    assert "index.html" in (DASH / "oepnv.html").read_text(encoding="utf-8")
    html = (DASH / "index.html").read_text(encoding="utf-8")
    assert 'type="module" src="assets/js/main.js"' in html
    state = _src(JS / "core" / "state.js")
    assert "translateLegacy" in state     # old #tag=..&kreis=.. links keep working


def test_every_test_file_has_a_quality_center_label():
    files = sorted(p.stem for p in (DASH.parent / "tests").glob("test_*.py"))
    for lang in ("de", "en"):
        texts = json.loads(_src(I18N / f"{lang}.json"))
        missing = [f for f in files if not texts.get(f"dq.area.{f}", "").strip()]
        assert not missing, (lang, missing)


def test_global_selections_used_without_own_filter_are_declared():
    """A module may use a global selection in its own configuration ("uses"); the context bar then must
    not call it "not applied". Entries are "tag", "kreis" or "<key>:<param>=<value>"."""
    used = {}
    for i in [i for g in _mods()["groups"] for i in g["items"]]:
        for u in i.get("uses", []):
            key, _, cond = u.partition(":")
            assert key in {"tag", "kreis"} and key not in i.get("filters", []), (i["id"], u)
            assert not cond or re.fullmatch(r"[a-z]+=[a-z]+", cond), (i["id"], u)
        used[i["id"]] = i.get("uses", [])
    assert used["berichte"] == ["tag", "kreis:typ=kreis"], "reports use the day always, the district only in the district report"

