"""URA's parking lots, for the parts that draw them and for the traffic that has to pass them."""
import json

import numpy as np
import shapely

from common import data_gov, scene

LOTS = "d_d959102fa76d58f2de276bfbb7e8f68e"
KINDS = ["Car Lots", "Motorcycle Lots", "Lorry Lots", "Trailer Lots", "Coach Lots"]     # in the order of p_kind. The five crane lots are left out


def outlines():
    """Polygons in scene metres and the kind of each lot."""
    path, _ = data_gov(LOTS, "ura_lots.geojson")
    rows = [f for f in json.loads(path.read_text())["features"] if f["properties"]["TYPE"] in KINDS]
    rings = [np.array(f["geometry"]["coordinates"][0])[:, :2] for f in rows]
    xy = scene(*np.concatenate(rings).T)
    lots = shapely.polygons(shapely.linearrings(xy, indices=np.repeat(np.arange(len(rings)), [len(r) for r in rings])))
    return lots, np.array([KINDS.index(f["properties"]["TYPE"]) for f in rows])


def boxes(lots):
    """Middle, direction of the long side, width and length of each lot."""
    c = shapely.get_coordinates(shapely.minimum_rotated_rectangle(lots)).reshape(-1, 5, 2)
    a, b = c[:, 1] - c[:, 0], c[:, 2] - c[:, 1]
    la, lb = np.hypot(*a.T), np.hypot(*b.T)
    long = np.where((la >= lb)[:, None], a, b) / np.maximum(la, lb)[:, None]
    return c[:, :4].mean(1), long, np.minimum(la, lb), np.maximum(la, lb)
