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


def test_every_static_text_key_exists():
    de = json.loads((I18N / "de.json").read_text(encoding="utf-8"))
    missing = {}
    for f in _js_files():
        for k in re.findall(r"\bt\('([\w.]+)'", _src(f)):
            if k not in de:
                missing.setdefault(f.name, set()).add(k)
    assert not missing, missing


def test_every_module_has_navigation_texts():
    de = json.loads((I18N / "de.json").read_text(encoding="utf-8"))
    for i in _items():
        assert f"nav.{i['id']}" in de and f"mod.{i['id']}" in de, i["id"]
        if i["status"] == "planned":
            for part in ("goal", "scope", "data", "base"):
                assert f"rd.{i['id']}.{part}" in de, (i["id"], part)
    for g in _mods()["groups"]:
        assert f"nav.g.{g['id']}" in de, g["id"]


def _exports(path):
    s = _src(path)
    names = set(re.findall(r"export\s+(?:async\s+)?(?:function|const|let|class)\s+([\w$]+)", s))
    return names


def test_named_imports_resolve_to_exports():
    problems = []
    for f in _js_files():
        for names, target in re.findall(r"import\s*\{([^}]+)\}\s*from\s*'([^']+)'", _src(f)):
            tgt = (f.parent / target).resolve()
            assert tgt.exists(), (f.name, target)
            exp = _exports(tgt)
            for n in [x.strip().split(" as ")[0] for x in names.split(",") if x.strip()]:
                if n not in exp:
                    problems.append(f"{f.relative_to(JS)} imports {n} from {target}")
    assert not problems, problems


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
    de = json.loads((I18N / "de.json").read_text(encoding="utf-8"))
    files = sorted(p.stem for p in (DASH.parent / "tests").glob("test_*.py"))
    missing = [f for f in files if f"dq.area.{f}" not in de]
    assert not missing, missing
