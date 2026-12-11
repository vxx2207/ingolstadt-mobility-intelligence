# ruff: noqa: B905 - pairwise zips over a sequence and its tail are unequal by design (pilot code)
"""Directed pedestrian network, conservative connectors and cell result states."""
import math
from collections import defaultdict
from dataclasses import dataclass

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from shapely import LineString, Point, STRtree, box

from .foot_profile import directions, grade, mapped_crossing, node_access, obstacle_kind

SNAP_M = 80.0
SNAP_TOLERANCE_M = 5.0
LEVEL_SHADOW_M = 10.0
SPEED_M_PER_MIN = 75.0
THRESHOLDS = (5, 10, 15)
EPS = 1e-7


@dataclass(frozen=True)
class Way:
    refs: tuple[int, ...]
    tags: dict


@dataclass(frozen=True)
class Segment:
    vertices: tuple[int, int]
    osm_ids: tuple[int | None, int | None]
    line: LineString
    level: int
    forward: bool
    backward: bool


@dataclass(frozen=True)
class Obstacle:
    shape: object
    node_ids: frozenset[int]
    level: int | None
    kind: str


@dataclass(frozen=True)
class AccessPoint:
    key: str
    x: float
    y: float
    stop_id: str | None = None
    network_node: int | None = None

    def point(self):
        return Point(self.x, self.y) if math.isfinite(self.x) and math.isfinite(self.y) else None


class Barriers:
    def __init__(self, obstacles, node_tags):
        self.obstacles = obstacles
        self.node_tags = node_tags
        self.tree = STRtree([item.shape for item in obstacles])

    def blocks(self, line, level, contact_nodes):
        for i in self.tree.query(line, predicate="intersects"):
            item = self.obstacles[i]
            if level is not None and item.level is not None and level != item.level:
                continue
            intersection = line.intersection(item.shape)
            # Only a single contact with a mapped crossing is a safe exception.
            if intersection.geom_type == "Point" and any(
                node in item.node_ids and p.distance(intersection) <= EPS
                and mapped_crossing(item.kind, self.node_tags.get(node, {}))
                for node, p in contact_nodes
            ):
                continue
            return True
        return False


@dataclass
class Network:
    bounds: object
    segments: list[Segment]
    vertices: list[tuple[float, float]]
    node_vertices: dict[int, list[tuple[int, int]]]
    frontier: set[int]
    barriers: Barriers
    uncertain: list
    uncertain_vertices: set[int]
    incomplete: bool
    diagnostics: dict


def build_network(nodes, node_tags, ways, extent, *, complete=True, max_segments=250_000):
    support = box(*extent)
    boundary = support.boundary
    obstacles, uncertainty, candidates = [], [], []
    uncertain_nodes = set()
    missing, rejected = 0, 0
    for way in ways:
        forward, backward, uncertain = directions(way.tags)
        level, kind = grade(way.tags), obstacle_kind(way.tags)
        if not (forward or backward or uncertain or kind):
            continue
        for u, v in zip(way.refs, way.refs[1:]):
            if u not in nodes or v not in nodes:
                missing += 1
                continue
            if nodes[u] == nodes[v]:
                continue
            line = LineString([nodes[u], nodes[v]])
            if not line.intersects(support):
                continue
            if kind:
                obstacles.append(Obstacle(line, frozenset((u, v)), level, kind))
            a, b = [node_access(node_tags.get(ref, {})) for ref in (u, v)]
            if uncertain or level is None or 'uncertain' in (a, b):
                if 'closed' not in (a, b) and (uncertain or forward or backward):
                    uncertainty.append(line)
                    uncertain_nodes.update((u, v))
                continue
            if 'closed' in (a, b) or not (forward or backward):
                continue
            # A bridge/tunnel connects to the surface only at a shared end node.
            candidates.append((u, v, line, level, forward, backward, (way.refs[0], way.refs[-1])))
            if len(candidates) + len(obstacles) + len(uncertainty) > max_segments:
                raise ValueError("Tile exceeds the segment budget")
        if len(candidates) + len(obstacles) + len(uncertainty) > max_segments:
            raise ValueError("Tile exceeds the segment budget")
    for ref, tags in node_tags.items():
        if ref in nodes and node_access(tags) != "open" and support.covers(Point(nodes[ref])):
            obstacles.append(Obstacle(Point(nodes[ref]), frozenset((ref,)), None, "restricted_node"))
    if len(candidates) + len(obstacles) + len(uncertainty) > max_segments:
        raise ValueError("Tile exceeds the segment budget")
    barriers = Barriers(obstacles, node_tags)
    allowed, surface = [], set()
    for candidate in candidates:
        u, v, line, level, *_ = candidate
        contact = [(n, Point(nodes[n])) for n in (u, v)]
        if barriers.blocks(line, level, contact):
            rejected += 1
        else:
            allowed.append(candidate)
            if level == 0:
                surface.update((u, v))
    vertices, node_vertices, graph_nodes, frontier, segments = [], defaultdict(list), {}, set(), []

    def vertex(ref, xy, level, endpoints):
        if ref is None:
            idx = len(vertices)
            vertices.append(xy)
            frontier.add(idx)
            return idx
        junction_level = 0 if ref in surface and ref in endpoints else level
        key = (ref, junction_level)
        if key not in graph_nodes:
            idx = len(vertices)
            graph_nodes[key] = idx
            vertices.append(xy)
            node_vertices[ref].append((idx, junction_level))
            if boundary.distance(Point(xy)) <= SNAP_M + EPS:
                frontier.add(idx)
        return graph_nodes[key]

    for u, v, line, level, forward, backward, endpoints in allowed:
        clipped = line if support.covers(line) else line.intersection(support)
        if clipped.geom_type != "LineString" or clipped.length <= EPS:
            continue
        begin, end = clipped.coords[0], clipped.coords[-1]
        if line.project(Point(begin)) > line.project(Point(end)):
            begin, end = end, begin
        a = u if begin == nodes[u] else None
        b = v if end == nodes[v] else None
        indices = (vertex(a, begin, level, endpoints), vertex(b, end, level, endpoints))
        segments.append(Segment(indices, (a, b), LineString([begin, end]), level, forward, backward))

    suspects = {idx for n in uncertain_nodes for idx, _ in node_vertices.get(n, ())}
    diagnostics = {"segments": len(segments), "barriers": len(obstacles), "blocked_segments": rejected,
                   "missing_segment_refs": missing, "unresolved_access_segments": len(uncertainty),
                   "frontier_vertices": len(frontier)}
    return Network(support, segments, vertices, dict(node_vertices), frontier, barriers, uncertainty,
                   suspects, not complete or missing > 0, diagnostics)


class Connections:
    def __init__(self, network):
        self.network = network
        self.xy = network.vertices.copy()
        self.ground = [i for i, segment in enumerate(network.segments) if segment.level == 0]
        self.tree = STRtree([network.segments[i].line for i in self.ground])
        structures = [s for s in network.segments if s.level != 0]
        self.structures = STRtree([s.line for s in structures])
        self.transitions = ({v for idx in self.ground for v in network.segments[idx].vertices}
                            & {v for s in structures for v in s.vertices})
        self.splits = defaultdict(dict)
        self.arcs = {}

    def arc(self, a, b, weight):
        self.arcs[a, b] = min(self.arcs.get((a, b), math.inf), weight)

    def allowed(self, start, end, osm_id, level):
        if start.distance(end) <= EPS:
            return True
        return not self.network.barriers.blocks(
            LineString([start, end]), level, [(osm_id, end)] if osm_id is not None else [],
        )

    def attachment(self, p, ref, *, target):
        if ref is not None:
            named = self.network.node_vertices.get(ref, ())
            if len(named) != 1:
                return []
            idx, level = named[0]
            end = Point(self.xy[idx])
            if p.distance(end) <= (0.5 if level else SNAP_M) and self.allowed(p, end, ref, level):
                return [(idx, p.distance(end))]
            return []
        candidates = []
        for i in self.tree.query(p, predicate="dwithin", distance=SNAP_M):
            idx = self.ground[i]
            segment = self.network.segments[idx]
            offset = segment.line.project(p)
            q = segment.line.interpolate(offset)
            candidates.append((p.distance(q), idx, offset, q))
        matches = []
        elevated_gap = tree_distance(self.structures, p) if target else math.inf
        for distance, idx, offset, q in sorted(candidates, key=lambda item: item[:3]):
            if matches and distance > matches[0][1] + SNAP_TOLERANCE_M:
                break
            segment = self.network.segments[idx]
            side = 0 if offset <= EPS else 1 if segment.line.length - offset <= EPS else None
            ref = segment.osm_ids[side] if side is not None else None
            if not self.allowed(p, q, ref, 0):
                continue
            if elevated_gap <= min(LEVEL_SHADOW_M, distance + SNAP_TOLERANCE_M) and (
                side is None or segment.vertices[side] not in self.transitions
            ):
                # Coordinates alone cannot choose between a ground and elevated stop entrance.
                continue
            if side is not None:
                vertex = segment.vertices[side]
            elif offset in self.splits[idx]:
                vertex = self.splits[idx][offset]
            else:
                vertex = len(self.xy)
                self.xy.append((q.x, q.y))
                self.splits[idx][offset] = vertex
            matches.append((vertex, distance))
        return matches

    def insert(self, point, *, target):
        p = point.point()
        if p is None or not self.network.bounds.covers(p):
            return None
        matches = self.attachment(p, point.network_node, target=target)
        if not matches:
            return None
        vertex = len(self.xy)
        self.xy.append((p.x, p.y))
        for anchor, gap in matches:
            if target:
                self.arc(anchor, vertex, gap)
            else:
                self.arc(vertex, anchor, gap)
        return vertex

    def reversed_graph(self):
        for i, s in enumerate(self.network.segments):
            splits = sorted(self.splits[i].items()) if i in self.splits else []
            chain = [(0.0, s.vertices[0]), *splits, (s.line.length, s.vertices[1])]
            for (p, u), (q, v) in zip(chain, chain[1:]):
                if s.forward:
                    self.arc(u, v, q-p)
                if s.backward:
                    self.arc(v, u, q-p)
        end = len(self.xy)
        keys = list(self.arcs)
        rows, columns = zip(*keys) if keys else ([], [])
        return coo_matrix((list(self.arcs.values()), (columns, rows)), shape=(end, end)).tocsr()


def tree_distance(tree, point):
    if not len(tree):
        return math.inf
    _, distances = tree.query_nearest(point, all_matches=False, return_distance=True)
    return float(distances[0])


def classify(network, p, origin, distance, frontier, uncertain, unknown_target,
             targets, target_complete):
    if p is None or not network.bounds.covers(p):
        return "not_computable", "origin_outside_valid_support", False
    border = network.bounds.boundary.distance(p)
    boundary_risk = (border <= distance + EPS if math.isfinite(distance)
                     else bool(border <= SNAP_M + EPS or frontier))
    if network.incomplete or not target_complete:
        return "not_computable", "incomplete_network_or_target_catalog", boundary_risk
    if boundary_risk:
        return "edge_critical", "path_or_connector_may_depend_on_tile_boundary", True
    if origin is None:
        return "not_computable", "unresolved_origin_connector", False
    if not targets:
        return "not_computable", "no_eligible_target_in_support", False
    if unknown_target <= distance + EPS and math.isfinite(unknown_target):
        return "not_computable", "unresolved_target_could_affect_result", False
    if uncertain:
        return "not_computable", "unresolved_access_could_affect_result", False
    if math.isfinite(distance):
        return "routed", "verified_within_model", False
    return "unreachable", "no_directed_path_in_complete_model", False


def route(network, origins, targets, *, target_complete=True):
    """Return cell rows and connector diagnostics. Unknown statuses carry no official distance."""
    network_connections = Connections(network)
    stop_vertices, unresolved = {}, []
    for point in sorted(targets, key=lambda item: item.key):
        vertex = network_connections.insert(point, target=True)
        if vertex is not None:
            stop_vertices[vertex] = point
        else:
            unresolved.append(point)
    origin_links = [network_connections.insert(p, target=False) for p in origins]
    graph = network_connections.reversed_graph()
    distance, source = None, None
    if stop_vertices:
        distance, _, source = dijkstra(
            graph, indices=list(stop_vertices), min_only=True, directed=True, return_predecessors=True,
        )
    frontier_distance = (dijkstra(graph, indices=sorted(network.frontier), min_only=True, directed=True)
                         if network.frontier else None)
    unknown_tree = STRtree([p.point() for p in unresolved if p.point() is not None])
    invalid_target = len(unknown_tree) != len(unresolved)
    uncertainty_tree = STRtree(network.uncertain)
    # Ingobility review (2.7): a path through an uncertain segment g is at least |p-g| + |g-nearest target|
    # long (straight-line lower bounds). Only segments for which this bound does not exceed the found
    # distance can shorten a route; the pilot used |p-g| alone, which held back many secured routes.
    target_points = [t.point() for t in targets if t.point() is not None]
    target_tree = STRtree(target_points)
    to_target = ([tree_distance(target_tree, g) for g in network.uncertain] if len(target_tree) == len(targets)
                 else [0.0] * len(network.uncertain))
    unknown_access = (dijkstra(graph, indices=sorted(network.uncertain_vertices), min_only=True, directed=True)
                      if network.uncertain_vertices else None)

    rows = []
    for cell, vertex in zip(origins, origin_links):
        p = cell.point()
        d = float(distance[vertex]) if distance is not None and vertex is not None else math.inf
        found = math.isfinite(d)
        edge = bool(vertex is not None and frontier_distance is not None and np.isfinite(frontier_distance[vertex]))
        unresolved_distance = (0.0 if invalid_target else tree_distance(unknown_tree, p)) if p is not None else math.inf
        # A legal completion could be shorter if it uses an unresolved segment.
        # With no route, require a reachable suspect junction or a potential origin connector.
        straight_uncertain = tree_distance(uncertainty_tree, p) if p is not None else math.inf
        via_uncertain = straight_uncertain
        if found and p is not None and straight_uncertain <= d + EPS:
            near = uncertainty_tree.query(p, predicate="dwithin", distance=d + EPS)
            via_uncertain = min((p.distance(network.uncertain[i]) + to_target[i] for i in near), default=math.inf)
        access = (via_uncertain <= d + EPS if found else
                  straight_uncertain <= SNAP_M or (vertex is not None and unknown_access is not None
                                                    and np.isfinite(unknown_access[vertex])))
        status, reason, boundary_risk = classify(network, p, vertex, d, edge, access, unresolved_distance,
                                                 targets, target_complete)
        stop = stop_vertices[int(source[vertex])] if found else None
        if found and d + EPS < p.distance(stop.point()):
            raise ValueError("A route is shorter than its straight-line lower bound")
        official = status == "routed"
        row = dict(gitter_id=cell.key, status=status, reason=reason, boundary_risk=boundary_risk,
                   walk_m=d if official else None, stop_id=stop.stop_id if official else None,
                   entrance_id=stop.key if official else None,
                   provisional_m=d if found and not official else None,
                   provisional_stop_id=stop.stop_id if found and not official else None)
        for minutes in THRESHOLDS:
            row[f"reachable_{minutes}"] = (d <= minutes * SPEED_M_PER_MIN + EPS if official
                                           else False if status == "unreachable" else None)
        rows.append(row)
    return rows, {"eligible_entrances": len(targets), "resolved_entrances": len(stop_vertices),
                  "unresolved_entrances": [{"entrance_id": p.key, "stop_id": p.stop_id,
                                           "reason": "invalid_point" if p.point() is None else
                                           "unresolved_mapped_node" if p.network_node is not None else
                                           "no_safe_ground_connector"} for p in unresolved]}
