"""Bavarian public holidays for any year, computed instead of hard-coded.

The previous revision listed the 2025 holidays by hand, which silently pinned
every calendar feature to January-June 2025. Movable feasts are derived from
Easter Sunday (Gauss/Meeus algorithm). Mariae Himmelfahrt (15 Aug) is a public
holiday only in Bavarian municipalities with a predominantly Catholic
population; Ingolstadt and its neighbouring districts are counted as such here,
which is an assumption stated in docs/quellen.md. Buss- und Bettag is school-free
in Bavaria but not a public holiday, so it is not listed.
"""
from __future__ import annotations

import datetime as dt
from collections.abc import Iterable


def easter_sunday(year: int) -> dt.date:
    """Gregorian Easter Sunday (anonymous Gregorian algorithm)."""
    a = year % 19
    b, c = divmod(year, 100)
    d, e = divmod(b, 4)
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = divmod(c, 4)
    l_ = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l_) // 451
    month, day = divmod(h + l_ - 7 * m + 114, 31)
    return dt.date(year, month, day + 1)


def bavarian_holidays(year: int) -> dict[dt.date, str]:
    e = easter_sunday(year)
    return {
        dt.date(year, 1, 1): "Neujahr",
        dt.date(year, 1, 6): "Heilige Drei Könige",
        e - dt.timedelta(days=2): "Karfreitag",
        e + dt.timedelta(days=1): "Ostermontag",
        dt.date(year, 5, 1): "Tag der Arbeit",
        e + dt.timedelta(days=39): "Christi Himmelfahrt",
        e + dt.timedelta(days=50): "Pfingstmontag",
        e + dt.timedelta(days=60): "Fronleichnam",
        dt.date(year, 8, 15): "Mariä Himmelfahrt",
        dt.date(year, 10, 3): "Tag der Deutschen Einheit",
        dt.date(year, 11, 1): "Allerheiligen",
        dt.date(year, 12, 25): "1. Weihnachtsfeiertag",
        dt.date(year, 12, 26): "2. Weihnachtsfeiertag",
    }


def holidays_between(start: dt.date, end: dt.date) -> dict[dt.date, str]:
    out: dict[dt.date, str] = {}
    for y in range(start.year, end.year + 1):
        out.update({d: n for d, n in bavarian_holidays(y).items() if start <= d <= end})
    return out


def holidays_for_years(years: Iterable[int]) -> dict[dt.date, str]:
    out: dict[dt.date, str] = {}
    for y in sorted(set(years)):
        out.update(bavarian_holidays(y))
    return out
