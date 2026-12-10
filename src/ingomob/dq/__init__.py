"""Ingobility Data Quality Center: rule catalogue, quality engine and export.

* ``catalog``  - versioned rule catalogue (metadata and texts DE/EN)
* ``rules``    - rule implementations (DuckDB SQL on the GTFS extract and warehouse)
* ``engine``   - runs all rules, writes ``dashboard/dq/dq.json`` and the run history

Results distinguish data errors, statistical anomalies, review hints and
supply deficits. Rules that cannot run are reported as "not executable" and
never count as passed. There is no aggregated quality score.
"""
