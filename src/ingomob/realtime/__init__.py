"""Ingobility 2.3 realtime monitoring.

Collection stays in the separate realtime collector (``INGOMOB_RT_HOME``, by default
the sibling directory ``Ingobility-2.3-Realtime-Audit``): it holds credentials, raw
feeds and the local capture databases outside this repository. Ingobility only

* starts a single on-demand poll of that collector (``ingomob rt-collect``) and
* reads its local history read-only and publishes aggregates (``ingomob rt-export``)
  to ``dashboard/rt/`` - counts, shares and quantiles with source and licence, never
  raw observations, feeds or credentials.

All time values in GTFS-Realtime are predictions. The sources deliver no confirmed
actual times; missing realtime messages are not cancellations.
"""
