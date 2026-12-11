"""Accessibility Intelligence I: stop access over the modelled OSM foot network.

Core taken over from the Codex pilot ``Ingobility-2.6-Accessibility-Pilot`` after an independent
review (foot_profile.py, accessibility_network.py -> network.py, batch_accessibility.py -> batch.py,
stage_batch_input.py -> stage_input.py). The full computation runs on a GitHub-hosted runner
(.github/workflows/accessibility.yml), never on the developer laptop. OSM foot paths are modelled
network paths, not walking times confirmed on site. OSM data: (c) OpenStreetMap contributors, ODbL 1.0.
"""
