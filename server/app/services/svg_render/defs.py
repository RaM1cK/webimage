"""Facade for SVG definition renderers."""

from .filters import _add_filters
from .gradients import _add_gradients
from .patterns import _add_patterns
from .raw import _add_raw_defs, _structured_def_ids

__all__ = [
    "_add_filters",
    "_add_gradients",
    "_add_patterns",
    "_add_raw_defs",
    "_structured_def_ids",
]
