from ingomob.warehouse import query_df, table_exists


def test_star_schema_objects_exist(pipeline):
    for t in ("dim_date", "dim_detector", "dim_district", "fact_traffic", "fact_charging",
              "mart_district_scorecard", "mart_t_halt", "mart_t_route_dir", "mart_t_kreis"):
        assert table_exists(t), f"{t} missing"


def test_referential_integrity(pipeline):
    orphans = query_df("""
        SELECT COUNT(*) c FROM fact_traffic f
        LEFT JOIN dim_detector d ON d.detector_key = f.detector_key
        WHERE d.detector_key IS NULL""")["c"][0]
    assert orphans == 0


def test_dates_are_typed_not_strings(pipeline):
    t = query_df("SELECT data_type FROM information_schema.columns "
                 "WHERE table_name='fact_traffic' AND column_name='date'")["data_type"][0]
    assert t.upper() == "DATE", f"fact_traffic.date should be DATE, is {t}"


def test_no_null_or_negative_counts(pipeline):
    bad = query_df("SELECT COUNT(*) c FROM fact_traffic "
                   "WHERE vehicle_count IS NULL OR vehicle_count < 0")["c"][0]
    assert bad == 0


def test_school_holiday_dimension_populated(pipeline):
    n = query_df("SELECT COUNT(*) c FROM dim_date WHERE is_school_holiday")["c"][0]
    assert n > 0


def test_headway_is_plausible(pipeline):
    df = query_df("SELECT median_gap_nvz_min h FROM mart_t_route_dir "
                  "WHERE day_type='werktag' AND h IS NOT NULL")
    assert df["h"].between(3, 90).all(), "implausible headway values"
    assert df["h"].nunique() > 1, "all lines identical - service model is degenerate"


def test_calendar_span_is_derived_from_the_data(pipeline):
    """dim_date used to be hard-coded to 2025-01-01..2025-06-29."""
    d = query_df("SELECT MIN(date) lo, MAX(date) hi FROM dim_date").iloc[0]
    t = query_df("SELECT MIN(date) lo, MAX(date) hi FROM fact_traffic").iloc[0]
    assert d.lo == t.lo and d.hi == t.hi


def test_traffic_warehouse_does_not_need_gtfs(pipeline):
    from ingomob.ingest import _sources
    assert not any("gtfs" in str(p) for p, _ in _sources(pipeline).values())
