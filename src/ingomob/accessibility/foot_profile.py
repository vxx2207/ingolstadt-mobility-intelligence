"""Conservative public pedestrian profile for the Ingobility pilot (Python 3.10+)."""

PROFILE = "vgi-public-foot/1"
ALLOW = {"yes", "designated", "permissive", "official"}
DENY = {"no", "private", "customers", "permit", "use_sidepath", "destination", "delivery",
        "agricultural", "forestry", "dismount", "residents"}
WALKABLE = {
    "primary", "secondary", "tertiary", "unclassified", "residential",
    "living_street", "service", "pedestrian", "track", "road", "footway", "path", "steps",
    "corridor", "primary_link", "secondary_link", "tertiary_link",
}
HARD_BARRIERS = {"wall", "fence", "hedge", "retaining_wall", "chain", "jersey_barrier", "ditch", "block"}
GATES = {"gate", "lift_gate", "swing_gate", "sliding_gate"}
CONDITIONAL = {"access:conditional", "foot:conditional", "foot:forward:conditional",
               "foot:backward:conditional", "oneway:foot:conditional"}


def decision(value):
    if value in ALLOW:
        return True
    if value in DENY:
        return False
    return None


def directions(tags):
    """Forward/backward relative to OSM node order, plus unresolved tag evidence."""
    highway = tags.get("highway")
    if not highway or highway in {"motorway", "motorway_link", "construction", "proposed", "raceway"}:
        return False, False, False
    if tags.get("motorroad") == "yes":
        return False, False, False
    foot, access = tags.get("foot"), tags.get("access")
    forward, backward = tags.get("foot:forward"), tags.get("foot:backward")
    one = tags.get("oneway:foot", "no")
    if not (highway in WALKABLE or any(decision(t) is True for t in (foot, forward, backward))):
        return False, False, bool(CONDITIONAL & tags.keys())
    general = foot if foot is not None else access
    effective = [general if t is None else t for t in (forward, backward)]
    if (CONDITIONAL & tags.keys() or one not in {"yes", "1", "true", "-1", "no", "0", "false"}
            or any(t is not None and decision(t) is None for t in effective)):
        return False, False, True
    base = decision(foot)
    if base is None:
        base = highway in WALKABLE and decision(access) is not False
    permitted = [base if t is None else decision(t) for t in (forward, backward)]
    return permitted[0] and one != "-1", permitted[1] and one not in {"yes", "1", "true"}, False


def node_access(tags):
    feature = tags.get("barrier")
    if (tags.get("locked") == "yes" or feature in HARD_BARRIERS
            or tags.get("railway") == "level_crossing" and tags.get("crossing") == "no"):
        return "closed"
    foot, access = tags.get("foot"), tags.get("access")
    specific = foot if foot is not None else access
    if CONDITIONAL & tags.keys() or (specific is not None and decision(specific) is None):
        return "uncertain"
    if decision(specific) is False:
        return "closed"
    if feature in GATES and decision(specific) is not True:
        return "uncertain"
    if feature and feature not in GATES | {"bollard", "stile", "kissing_gate", "cycle_barrier",
                                         "entrance", "sally_port", "cattle_grid"}:
        return "uncertain"
    return "open"


def grade(tags):
    bridge = tags.get("bridge") not in (None, "no")
    tunnel = tags.get("tunnel") not in (None, "no")
    if bridge and tunnel:
        return None
    layer = tags.get("layer", "0")
    try:
        return int(layer) or int(bridge) - int(tunnel)
    except ValueError:
        return None


def obstacle_kind(tags):
    if tags.get("highway") in {"motorway", "motorway_link"} or tags.get("motorroad") == "yes":
        return "motorway"
    if tags.get("railway") in {"rail", "light_rail", "narrow_gauge", "subway"}:
        return "rail"
    if tags.get("waterway") in {"river", "canal"} or tags.get("natural") == "water":
        return "water"
    if tags.get("barrier") in HARD_BARRIERS | GATES:
        return "fence"
    return None


def mapped_crossing(kind, tags):
    if node_access(tags) != "open":
        return False
    if kind == "rail":
        return tags.get("railway") in {"crossing", "level_crossing"} and tags.get("crossing") != "no"
    if kind == "fence":
        return tags.get("barrier") in GATES | {"entrance", "stile", "kissing_gate"}
    return False
