"""Synthetic cases. Each routing example is a small graph in metres with no live inputs."""
import math
import unittest

from ingomob.accessibility.foot_profile import directions, node_access
from ingomob.accessibility.network import AccessPoint, Way, build_network, route

SUPPORT = (-2000, -2000, 2000, 2000)
PATH = {"highway": "footway"}


def way(*refs, **tags):
    return Way(refs, {**PATH, **tags})


def start(x, y=0, *, key="origin", ref=None):
    return AccessPoint(key, x, y, network_node=ref)


def target(x, y=0, *, key="entrance", ref=None):
    return AccessPoint(key, x, y, f"stop-{key}", ref)


def routes(nodes, ways, origins, targets, *, tags=None, extent=SUPPORT, complete=True, target_complete=True):
    graph = build_network(nodes, tags or {}, ways, extent, complete=complete)
    return route(graph, origins, targets, target_complete=target_complete)


class ProfileTests(unittest.TestCase):
    def test_generic_vehicle_oneway_does_not_apply_to_pedestrians(self):
        self.assertEqual(directions(dict(highway="residential", oneway="-1")), (True, True, False))

    def test_specific_access_overrides_generic_access(self):
        self.assertEqual(directions(dict(highway="service", access="private", foot="yes")), (True, True, False))
        self.assertEqual(directions(dict(highway="service", access="unknown", foot="yes")), (True, True, False))
        self.assertEqual(directions(dict(highway="footway", access="yes", foot="private")), (False, False, False))
        self.assertEqual(directions(dict(highway="footway", foot="use_sidepath")), (False, False, False))
        self.assertEqual(directions(dict(highway="footway", foot="no", **{"foot:forward": "yes"})),
                         (True, False, False))

    def test_conditional_rules_are_uncertain(self):
        self.assertEqual(directions({**PATH, "foot:conditional": "no @ (Mo-Fr 07:00-20:00)"}),
                         (False, False, True))
        self.assertEqual(directions({**PATH, "oneway:foot": "reversible"}), (False, False, True))

    def test_gate_requires_evidence_and_lock_blocks(self):
        self.assertEqual(node_access(dict(barrier="gate")), "uncertain")
        self.assertEqual(node_access(dict(barrier="gate", foot="permissive")), "open")
        self.assertEqual(node_access(dict(barrier="gate", locked="yes", foot="yes")), "closed")
        self.assertEqual(node_access(dict(barrier="bollard")), "open")

    def test_motorway_and_motorroad_are_never_default_snap_targets(self):
        for tags in (dict(highway="motorway", foot="yes"), dict(highway="motorway_link"),
                     dict(highway="primary", motorroad="yes", foot="permissive")):
            self.assertEqual(directions(tags), (False, False, False))


class NetworkTests(unittest.TestCase):
    def test_oneway_applied_on_split_edge_and_search_is_reversed(self):
        nodes = {1:(0,0), 2:(600,0)}
        for tag, left, right in (("yes", "routed", "unreachable"), ("-1", "unreachable", "routed")):
            rows, _ = routes(nodes, [way(1,2, **{"oneway:foot":tag})],
                             [start(50,key="left"),start(500,key="right")], [target(300)])
            self.assertEqual([r["status"] for r in rows], [left,right])
            self.assertAlmostEqual(next(r["walk_m"] for r in rows if r["status"] == "routed"),
                                   250 if tag == "yes" else 200)

    def test_same_split_location_does_not_depend_on_insert_order(self):
        rows, _ = routes({1:(0,0), 2:(600,0)}, [way(1,2, **{"oneway:foot":"yes"})],
                         [start(300, key="identical")], [target(300, key="identical")])
        self.assertEqual(rows[0]["walk_m"], 0)
        self.assertTrue(rows[0]["reachable_5"])

    def test_exact_five_minute_threshold_includes_the_endpoint(self):
        rows, _ = routes({1:(0,0),2:(375,0),3:(376,0)}, [way(1,2,3)],
                         [start(0,key="origin"),start(376,key="at-end")], [target(375)])
        self.assertEqual(rows[0]["walk_m"], 375)
        self.assertTrue(rows[0]["reachable_5"])

    def test_directional_denial_is_honored(self):
        rows, _ = routes({1:(0,0),2:(600,0)}, [way(1,2, **{"foot:forward":"no"})],
                         [start(100),start(450,key="backward")], [target(300)])
        self.assertEqual([r["status"] for r in rows], ["unreachable","routed"])

    def test_barriers_require_mapped_bridge_or_tunnel(self):
        nodes = {1:(-500,0),2:(-300,0),3:(300,0),4:(500,0),5:(0,-250),6:(0,250)}
        for kind in ({"highway":"motorway"},{"railway":"rail"},{"waterway":"river"}):
            for crossing, state in (({}, "unreachable"), ({"bridge":"yes"}, "routed"),
                                    ({"tunnel":"yes"}, "routed")):
                with self.subTest(kind=kind, crossing=crossing):
                    rows, _ = routes(nodes, [way(1,2),way(2,3,**crossing),way(3,4),Way((5,6),kind)],
                                     [start(-500)], [target(500)])
                    self.assertEqual(rows[0]["status"], state)
                    if state == "routed":
                        self.assertEqual(rows[0]["walk_m"], 1000)

    def test_bridge_interior_neither_joins_surface_nor_accepts_implicit_snap(self):
        nodes = {1:(-500,0),2:(0,0),3:(500,0),4:(0,300),5:(0,-300)}
        ways = [way(1,2,3,bridge="yes"),way(4,2,5)]
        origins = [start(0,250,key="ground"), start(-250,key="below_deck")]
        rows, diag = routes(nodes, ways, origins, [target(500,ref=3)])
        self.assertEqual([row["status"] for row in rows], ["unreachable", "not_computable"])
        self.assertEqual(diag["resolved_entrances"], 1)

    def test_unknown_stop_level_does_not_snap_to_street_below_bridge(self):
        nodes = {1:(-500,0),2:(0,0),3:(500,0),4:(0,300),5:(0,0),6:(0,-300)}
        ways = [way(1,2,3,bridge="yes"),way(4,5,6)]
        rows, _ = routes(nodes, ways, [start(0,200)], [target(0)])
        self.assertEqual(rows[0]["reason"], "unresolved_target_could_affect_result")
        rows, _ = routes(nodes, ways, [start(0,200)], [target(0,ref=5)])
        self.assertEqual(rows[0]["status"], "routed")

    def test_mapped_rail_level_crossing_requires_common_osm_node(self):
        nodes = {1:(-600,0),2:(0,0),3:(600,0),4:(0,-300),5:(0,300),6:(0,0),
                 7:(-300,0),8:(300,0)}
        footpaths = [way(1,7,2,8,3)]
        for railway_middle, crossing, state in ((2, "crossing", "routed"),
                                                (2, "no", "unreachable"), (6,"crossing","unreachable")):
            rows, _ = routes(nodes, [*footpaths, Way((4,railway_middle,5),{"railway":"rail"})],
                             [start(-500)], [target(500)], tags={2:{"railway":crossing}})
            self.assertEqual(rows[0]["status"], state)

    def test_locked_gate_splits_the_network(self):
        nodes = {1:(-400,0),2:(-200,0),3:(0,0),4:(200,0),5:(400,0),6:(0,-300),7:(0,300)}
        ways = [way(1,2,3,4,5),Way((6,3,7),{"barrier":"fence"})]
        for tags, status in (({"barrier":"gate","foot":"yes","locked":"yes"}, "unreachable"),
                             ({"barrier":"gate","foot":"yes"}, "routed"),
                             ({"barrier":"gate"}, "not_computable")):
            rows, _ = routes(nodes, ways, [start(-300)], [target(300)], tags={3:tags})
            self.assertEqual(rows[0]["status"], status)

    def test_private_way_and_disjoint_geometry_do_not_connect_components(self):
        nodes = {1:(0,0),2:(-400,0),3:(-200,0),4:(200,0),5:(400,0),6:(0,0),7:(0,200)}
        rows, _ = routes(nodes, [way(2,3,1),way(1,4,access="private"),way(4,5),way(6,7)],
                         [start(-300),start(0,150,key="same-coordinates")], [target(300)])
        self.assertEqual([r["status"] for r in rows], ["unreachable","unreachable"])

    def test_connector_rejects_touch_at_barrier_endpoint(self):
        nodes = {1:(-200,10),2:(200,10),3:(0,-30),4:(0,5)}
        rows, _ = routes(nodes, [way(1,2),Way((3,4),{"barrier":"wall"})], [start(0)], [target(100,10)])
        self.assertEqual(rows[0]["reason"], "unresolved_origin_connector")

    def test_unresolved_stop_is_not_reported_as_unreachable(self):
        rows, diag = routes({1:(-400,0),2:(400,0)}, [way(1,2)], [start(0)], [target(0,100,ref=999)])
        self.assertEqual(rows[0]["reason"], "unresolved_target_could_affect_result")
        self.assertIsNone(rows[0]["reachable_5"])
        self.assertEqual(diag["unresolved_entrances"][0]["reason"], "unresolved_mapped_node")

    def test_unresolved_target_bound_filters_only_when_it_can_change_best_route(self):
        nodes = {1:(0,0),2:(600,0)}
        for bad, status in ((100, "not_computable"), (850, "routed")):
            rows, _ = routes(nodes, [way(1,2)], [start(0)], [target(350),target(bad,key="bad",ref=999)])
            self.assertEqual(rows[0]["status"], status)
            if status != "routed":
                self.assertIsNone(rows[0]["walk_m"])
                self.assertAlmostEqual(rows[0]["provisional_m"],350)

    def test_parallel_connectors_do_not_turn_origins_or_stops_into_bridges(self):
        nodes = {1:(0,0),2:(600,0),3:(0,8),4:(600,8),5:(0,500),6:(400,500)}
        rows, _ = routes(nodes, [way(1,2),way(3,4),way(5,6)],
                         [start(350,0,key="cannot_use_middle_origin"),start(300,4,key="can_use_either")],
                         [target(400,8),target(300,500,key="other-component")])
        self.assertEqual([r["status"] for r in rows],["unreachable","routed"])

    def test_multiple_entrances_use_the_reachable_one_for_same_stop(self):
        nodes = {1:(0,0),2:(400,0),3:(0,300),4:(400,300)}
        rows, _ = routes(nodes, [way(1,2),way(3,4)], [start(0)],
                         [AccessPoint('a',100,300,'same-stop',None),
                          AccessPoint('b',200,0,'same-stop',None)])
        self.assertEqual((rows[0]['stop_id'], rows[0]['entrance_id']), ('same-stop','b'))

    def test_unresolved_access_blocks_an_unreachability_claim(self):
        nodes = {1:(-400,0),2:(-200,0),3:(200,0),4:(400,0)}
        ways = [way(1,2),way(2,3, **{"access:conditional":"no @ (Sa-Su)"}),way(3,4)]
        rows, _ = routes(nodes, ways, [start(-300)], [target(300)])
        self.assertEqual(rows[0]["reason"], "unresolved_access_could_affect_result")

    def test_outward_bridge_or_ramp_can_make_disconnection_edge_critical(self):
        nodes = {1:(0,100),2:(0,2400),3:(400,100),4:(600,100)}
        rows, _ = routes(nodes, [way(1,2),way(3,4)], [start(0,200)], [target(500,100)])
        self.assertEqual(rows[0]["status"], "edge_critical")
        self.assertTrue(rows[0]["boundary_risk"])
        self.assertIsNone(rows[0]["walk_m"])
        self.assertIsNone(rows[0]["reachable_15"])

    def test_long_found_path_remains_provisional_near_the_edge(self):
        nodes = {1:(0,0),2:(700,0),3:(700,500),4:(0,500)}
        extent=(-250,-1000,900,1000)
        rows, _ = routes(nodes, [way(1,2,3,4)], [start(0)], [target(0,500)], extent=extent)
        self.assertEqual(rows[0]["status"], "edge_critical")
        self.assertEqual(rows[0]["provisional_m"],1900)

    def test_missing_refs_and_explicit_incomplete_stops_do_not_certify_even_a_route(self):
        nodes = {1:(0,0),2:(300,0)}
        for ways, complete in (([way(1,2),way(1,99)],True),([way(1,2)],False)):
            rows, _ = routes(nodes, ways, [start(0)], [target(300)], target_complete=complete)
            self.assertEqual(rows[0]["reason"], "incomplete_network_or_target_catalog")
            self.assertIsNone(rows[0]["reachable_10"])

    def test_structural_states_do_not_fall_through_to_false(self):
        nodes = {1:(0,0),2:(300,0)}
        rows, _ = routes(nodes, [way(1,2)], [start(0),start(math.nan,key="invalid")], [])
        self.assertEqual([r["reason"] for r in rows],
                         ["no_eligible_target_in_support", "origin_outside_valid_support"])
        self.assertEqual([r["reachable_5"] for r in rows], [None, None])
        rows, _ = routes(nodes, [way(1,2)], [start(0)], [target(300)], complete=False)
        self.assertEqual(rows[0]["status"], "not_computable")


if __name__ == "__main__":
    unittest.main()


class UncertainAccessBoundTests(unittest.TestCase):
    """Ingobility review (2.7): an uncertain segment holds a route back only if a path through it
    could be shorter (|cell-segment| + |segment-nearest stop| <= found distance)."""

    def test_uncertain_segment_behind_the_cell_no_longer_blocks_a_secured_route(self):
        # footway 0 -> 400 m with the stop at 400 m; a gate-less "unknown" footway 60 m behind the cell
        nodes = {1: (0, 0), 2: (400, 0), 3: (-60, -40), 4: (-60, 40)}
        ways = [way(1, 2), way(3, 4, access="unknown")]
        rows, _ = routes(nodes, ways, [start(10)], [target(400)])
        self.assertEqual(rows[0]["status"], "routed")
        self.assertAlmostEqual(rows[0]["walk_m"], 390, delta=1)

    def test_uncertain_shortcut_still_holds_the_route_back(self):
        # detour of 1,000 m; an uncertain footway directly between cell and stop could be the shortcut
        nodes = {1: (0, 0), 2: (0, 500), 3: (400, 500), 4: (400, 0), 5: (100, -30), 6: (300, -30)}
        ways = [way(1, 2, 3, 4), way(5, 6, access="unknown")]
        rows, _ = routes(nodes, ways, [start(0)], [target(400)])
        self.assertEqual((rows[0]["status"], rows[0]["reason"]), ("not_computable", "unresolved_access_could_affect_result"))
