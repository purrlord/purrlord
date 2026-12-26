"""What a dyed coat needs to know of the pictures it is dyed from (app/ui/dye.js): app/ui/keeps/<move>.webp. Needs Pillow
and numpy.

  keeps.py [--art FOLDER] [COAT or MOVE ...]    for all the moves of these coats, or these moves

A keep is as large as its strip, and gray. Black is fur, which gets another colour. A quarter gray is an eye, which gets the
colour of the eyes. From half gray to white is a thing that is drawn with the cat: white is left as it is, and of what is
seen through the glass of the bowl so much is left as there is of the glass, half gray being nothing.

The eyes are looked for in the frames the strips were cut from, in art/staging: in the strips themselves next to nothing is
left of their colour.
"""
import json
import pathlib
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

import app_sprites

ROOT = pathlib.Path(__file__).resolve().parents[1]
UI = ROOT / "app/ui"
DYED = ["tuxedo", "tuxedokit"]  # the coats that others are dyed from
EYE = 64
GLASS = 128  # and up to 255
# Where a thing stands in the frames of a strip, in pixels: lines drawn round its parts with a little room, and what tells it
# there from a paw in front of it. "alone": nothing ever is. "still": it never moves, so what does not look as it mostly does
# there is a paw. ("paper", number): it is as white as the paw, but the line round the paw is darker than that. A number: a
# paw is lighter than that, and it is no gold.
KIT = [(150, [(47, 96), (47, 90), (56, 86), (80, 84), (87, 52), (108, 50), (97, 96)])]
KITS = [
    ("alone", [(78, 28), (68, 28), (68, 24), (82, 18), (93, 18), (105, 28), (105, 117), (60, 117), (57, 86), (62, 84), (73, 84)]),
    (("paper", 222), [(68, 28), (78, 28), (73, 84), (61, 84), (65, 62), (64, 55), (64, 46)]),
]
THINGS = {
    "tuxedo-watch-flow": [("alone", [(100, 177), (100, 160), (113, 132), (150, 132), (163, 76), (192, 76), (178, 177)])],
    "tuxedo-watch-fine": [("still", [(134, 228), (134, 212), (150, 177), (200, 177), (217, 102), (252, 102), (238, 228)])],
    "tuxedo-watch-2-flow": [("alone", [(177, 146), (177, 114), (188, 60), (217, 60), (200, 146)]), (203, [(126, 146), (126, 140), (130, 128), (133, 114), (177, 114), (177, 146)])],
    "tuxedo-plan-flow": [
        ("alone", [(182, 24), (163, 24), (163, 21), (193, 11), (204, 11), (239, 22), (239, 158), (226, 168), (148, 166), (145, 121), (150, 118), (176, 118)]),
        (("paper", 194), [(163, 24), (182, 24), (176, 118), (150, 118)]),
    ],
    "tuxedo-bell-flow": [(150, [(158, 119), (165, 119), (184, 140), (184, 156), (139, 156), (139, 140)])],
    "tuxedo-bell-flow-2": [(150, [(142, 115), (149, 115), (168, 136), (168, 153), (122, 153), (122, 136)])],
    "tuxedokit-watch-2-flow": KIT,
    "tuxedokit-watch-2-flow-2": KIT,
    "tuxedokit-watch-doze-flow": [(178, [(64, 108), (64, 102), (68, 99), (76, 96), (96, 95), (103, 63), (123, 62), (110, 108)])],
    "tuxedokit-plan-flow": KITS,
    "tuxedokit-plan-flow-2": KITS,
    "tuxedokit-bell-flow": [(150, [(77, 71), (83, 71), (99, 90), (99, 102), (62, 102), (62, 90)])],
}
BOWLS = {"pour", "bowl"}  # the moves with the bowl
EMPTY = {"tuxedo": (116, 66), "tuxedokit": (83, 98)}  # it begins so many pixels from the left and from the top of a frame of the pour, and is empty in the first
# Where only one eye is to be seen, or the other is so small that something else was taken for it: in all the frames, or these.
ONE = {
    "tuxedo-bat": None, "tuxedo-bat-flow": None, "tuxedo-chase": None, "tuxedo-chase-flow": None, "tuxedo-leap": None, "tuxedo-leap-flow": None,
    "tuxedo-trot-flow": None, "tuxedo-trot-flow-2": None, "tuxedo-shake-flow": None, "tuxedo-splash-flow": None,
    "tuxedokit-plan-flow": None, "tuxedokit-plan-flow-2": None, "tuxedo-fall-flow": {14, 15}, "tuxedokit-scratch-flow": {4},
    "tuxedo-flip-flow": {4, 6, 7}, "tuxedo-grab-flow": {4, 5}, "tuxedo-peer-flow": {20}, "tuxedo-skid": {7, 10, 11}, "tuxedo-skid-flow": {18, 20},
    "tuxedo-spook-flow": {5}, "tuxedokit-flub-flow": {4}, "tuxedokit-poke-flow": {28}, "tuxedokit-tail-flow": {26, 27, 50, 51},
    "tuxedokit-topple-flow": {3, 4, 8}, "tuxedokit-watch-doze-flow": {88, 89, 90, 91, 92, 93, 94, 95}, "tuxedokit-bat-flow": {10}, "tuxedokit-zoom-flow": {10, 11, 12, 13},
}
SEEN = {  # the frames in which its eyes are open, but drawn without the green or behind the glass: across, down, and how far they reach both ways
    "tuxedo-bell-flow-2": {34: [], 35: [], 38: [(113.3, 38.3, 4.2, 2.6), (133.6, 38.9, 3, 3)], 39: [(114.8, 38.9, 4, 3.2), (133.7, 40.8, 3, 3.5)]},
    "tuxedo-cup-flow": {9: [(134.6, 42, 4.5, 4), (153, 44.2, 3.5, 4)], 45: [(126.5, 35.6, 4.5, 4), (144.7, 32.7, 3.8, 3.8)]},
    "tuxedo-fall-flow": {18: [(127.1, 55.1, 3, 3)]},
    "tuxedo-daze-flow": {
        10: [(260.2, 47.9, 2.2, 4.2), (272.4, 65.5, 4.2, 2.2)], 30: [(259.3, 47.9, 2.2, 4.4), (271.6, 66, 4, 2.4)],
        44: [(258.2, 48.2, 2.2, 4.2), (269.9, 66, 4, 2.6)],
    },
    "tuxedo-watch-fine": {
        0: [(135.7, 59.3, 5, 5), (155.6, 57.7, 2.8, 4.5)], 2: [(126, 38.7, 6, 5.5), (146.9, 33.7, 3.5, 4.5)],
        9: [(148.9, 75.1, 5, 5), (169, 73.7, 2.5, 4.5)], 15: [(138, 60, 5.3, 5), (158.1, 58.3, 2.8, 4.5)],
        3: [(140.1, 67.3, 5.5, 5), (160.9, 66.8, 2.8, 4.5)], 4: [(149.5, 77.6, 5.5, 5), (169.2, 87.5, 4, 4.5)],
        8: [(147.7, 69.3, 5.3, 5), (167.8, 69.1, 2.8, 4.5)], 10: [(154.9, 85.1, 5.3, 5), (176, 80, 3, 4.5)],
        13: [(148, 89.3, 5.3, 5), (168.8, 86.7, 2.8, 4.5)],
    },
    "tuxedokit-bat-flow": {8: [(52, 21.9, 4.5, 4.2)], 9: [(48.3, 19.2, 4.5, 3.5)], 31: [(50.7, 20.3, 4.5, 3.6)], 35: [(44.5, 23, 4.5, 4)]},
    "tuxedokit-blank-flow": {f: [] for f in range(35, 41)},
    "tuxedokit-bound-flow": {
        4: [(114, 70, 5, 5), (129.5, 68, 2.8, 4.2)], 5: [(104, 67.5, 5, 5), (120, 66, 3, 4.3)], 7: [(93, 61, 4.8, 5), (109, 58.5, 3, 4.3)],
        8: [(88.5, 58, 4.8, 5), (104.2, 55, 3, 4.3)], 9: [(82.5, 54, 4.8, 5), (98.5, 51, 3, 4.3)],
        10: [(79.5, 51, 4.8, 5), (95, 48.3, 3, 4.3)], 14: [(88.3, 38.7, 4.8, 5), (104, 34.5, 3, 4.3)],
        15: [(91.7, 37.5, 4.8, 5), (107, 34.5, 3, 4.3)], 16: [(93.8, 38.7, 4.8, 5), (109.7, 35, 3, 4.3)],
        17: [(96.8, 39.7, 4.8, 5), (112.5, 35.7, 3, 4.3)], 18: [(99, 42, 4.8, 5), (115.2, 39, 3, 4.3)],
    },
    "tuxedokit-dab-flow": {
        20: [], 21: [], 24: [(107.3, 63.3, 4.8, 5), (125, 62.5, 3, 4.3)],
        25: [(104, 61, 4.8, 5), (122, 60, 3, 4.3)],
    },
    "tuxedokit-scratch-flow": {4: [(81.6, 39, 5, 5), (94.2, 28.2, 2.6, 3.4)]},
    "tuxedokit-plop-flow": {
        10: [], 11: [], 12: [], 27: [(114, 56, 4.8, 5), (129.7, 50, 3, 4.3)],
        28: [(115, 55.5, 4.8, 5), (130.5, 50, 3, 4.3)], 29: [(116, 54, 4.8, 5), (131.7, 48.5, 3, 4.3)],
        32: [(113, 59, 4.8, 5), (129.7, 56, 3, 4.3)], 33: [(109, 54.7, 4.8, 5), (126, 52, 3, 4.3)],
    },
    "tuxedokit-pour-flow": {
        0: [(79.4, 114.6, 3, 4.3)], 1: [(77.1, 102.1, 3, 4.3)], 3: [(73.3, 97.5, 3, 4.3)],
        5: [(86.6, 88, 4.4, 4)], 6: [(101.5, 84.7, 4.4, 4)], 27: [(134.8, 84.4, 3, 4.3)],
        28: [(139, 89.8, 3, 4.3), (153.3, 92.6, 3, 4.3)], 29: [(142, 89.8, 3, 4.3), (158.9, 92.3, 3, 4.3)], 30: [(145.1, 93.5, 3, 4.3), (159.3, 95.6, 3, 4.3)],
        31: [(145, 110.5, 4.6, 4.2)], 32: [(135.5, 126.6, 3, 4.3)], 33: [(134.3, 123.9, 3, 4.3), (134.3, 141.7, 3, 4.3)],
        34: [(134.2, 130.9, 3, 4.3), (133.1, 145.1, 3, 4.3)], 35: [(131.3, 133.1, 3, 4.3), (131.7, 149.9, 3, 4.3)], 37: [(118, 147, 3, 4.3), (136, 144, 3, 4.3)],
        47: [(111, 131, 3, 4.3), (114, 147, 3, 4.3)], 48: [(107.5, 130.5, 3, 4.3), (109, 146, 3, 4.3)], 50: [(110, 123, 3, 4.3), (105, 137, 3, 4.3)],
        51: [(108, 121, 3, 4.3), (104, 135, 3, 4.3)], 53: [(106, 124, 3, 4.3), (111, 138, 3, 4.3)], 54: [(106, 125, 3, 4.3), (109, 139, 3, 4.3)],
        55: [(116, 124, 3, 4.3), (109, 140, 3, 4.3)], 56: [(117.5, 115.5, 3, 4.3), (110, 131, 3, 4.3)], 57: [(120, 124, 3, 4.3), (110, 138, 3, 4.3)],
        58: [(122, 126, 3, 4.3), (109, 138, 3, 4.3)], 59: [(111, 135, 3, 4.3), (127.5, 128.5, 3, 4.3)], 61: [(117, 131, 3, 4.3), (135, 129, 3, 4.3)],
        63: [(56, 95, 4.4, 4), (75.5, 88.5, 3, 4.3)],
    },
    "tuxedokit-flub-flow": {
        4: [(101.5, 54.7, 4.4, 4), (121, 51, 3, 4.3)], 5: [(103.1, 54.2, 4.4, 4), (122.1, 50, 3, 4.3)], 6: [(100.7, 48.4, 4.4, 4), (120.2, 44.2, 3, 4.3)],
        7: [(100.2, 38.9, 3, 4.3), (116.6, 33.7, 3, 4.3)], 8: [(99.8, 36.3, 4.4, 4), (116.7, 30.6, 3, 4.3)], 9: [],
        26: [(106.1, 44.4, 4.4, 4), (124.5, 39.7, 3, 4.3)], 27: [(104.7, 41.2, 4.4, 4), (123.1, 35.9, 3, 4.3)], 31: [],
        32: [], 54: [(102.6, 73.4, 4.8, 4.8), (120.5, 71.3, 3, 4.3)], 59: [(101.6, 51.8, 4.4, 4), (121.1, 47.1, 3, 4.3)],
        60: [(99.1, 43.9, 4.4, 4), (118.6, 38.7, 3, 4.3)], 61: [(100.2, 37.1, 3, 4.3), (116.6, 32.3, 3, 4.3)], 62: [(103, 40.8, 4.4, 4), (120.3, 35.5, 3, 4.3)],
        63: [(105.2, 42.7, 4.4, 4), (123.6, 37.5, 3, 4.3)], 64: [(104.8, 48, 4.4, 4), (123.3, 42.3, 3, 4.3)], 65: [(104.4, 54.7, 4.4, 4), (123.4, 49.5, 3, 4.3)],
        66: [(104.5, 68.5, 4.4, 4), (122.4, 65.3, 3, 4.3)], 67: [(95.7, 42.7, 4.8, 4.8), (112.1, 39.5, 3, 4.3)],
    },
    "tuxedokit-poke-flow": {
        3: [(99.1, 89.6, 4.4, 4), (113.9, 88, 3, 4.3)], 4: [(89.2, 64.4, 4.4, 4), (103.6, 62.7, 3, 4.3)], 5: [(86.3, 46.9, 3, 4.3), (99.5, 40.6, 3, 4.3)],
        6: [(83.6, 52.4, 3, 4.3), (100.4, 50.8, 3, 4.3)], 7: [(93.2, 57.9, 4.4, 4), (108.5, 56.2, 3, 4.3)], 28: [(95, 58, 3, 4.3), (110.2, 55.8, 3, 4.3)],
        47: [(92.1, 58.3, 4.4, 4), (107.4, 55.6, 3, 4.3)], 50: [(87.9, 55.5, 3, 4.3), (102.8, 52.3, 3, 4.3)], 51: [(84.6, 49.6, 3, 4.3), (100.4, 48.3, 3, 4.3)],
        58: [(85.3, 93.1, 4.4, 4), (101.2, 89.9, 3, 4.3)],
    },
    "tuxedokit-tail-flow": {
        9: [(78, 37, 4.4, 4), (96, 34, 3, 4.3)], 18: [(77, 45, 3, 4.3), (61, 42, 3, 4.3)], 24: [],
        25: [], 26: [], 27: [],
        50: [(61.5, 37.5, 4, 4.6), (79, 47, 3, 4.3)], 51: [(59.5, 38.5, 4.4, 4), (78, 47, 3, 4.3)], 52: [(61, 42, 3, 4.3), (81, 39, 3, 4.3)],
    },
    "tuxedokit-topple-flow": {
        2: [(97.9, 32.2, 3, 4.3), (113.5, 25.7, 3, 4.3)], 3: [(96.8, 31.7, 4.4, 4), (112.9, 26.2, 3, 4.3)], 4: [(99.2, 29.7, 4.4, 4), (116.3, 31.2, 3, 4.3)],
        5: [(104.6, 34.2, 3, 4.3), (120.7, 35.2, 3, 4.3)], 8: [(105.8, 62.9, 3, 4.3), (122.4, 68.4, 3, 4.3)], 20: [(106.9, 38, 3, 4.3), (124, 38.1, 3, 4.3)],
        21: [(107.8, 47.6, 3, 4.3), (123.4, 50.1, 3, 4.3)], 22: [(108.7, 63.2, 3, 4.3), (121.8, 73.3, 3, 4.3)], 23: [(111.6, 71.3, 3, 4.3), (125.7, 79.3, 3, 4.3)],
        24: [(95.9, 38, 4.4, 4), (113, 32, 3, 4.3)], 47: [(97.9, 31, 4.4, 4), (114.5, 28.9, 3, 4.3)], 48: [(101.8, 32, 4.4, 4), (118.4, 33, 3, 4.3)],
        49: [(105.2, 36, 4.4, 4), (122.3, 36.5, 3, 4.3)], 50: [(110.6, 66.7, 3, 4.3), (123.7, 75.2, 3, 4.3)], 51: [(108.5, 70.7, 3, 4.3), (122.1, 80.3, 3, 4.3)],
        52: [(95.8, 65.2, 3, 4.3), (112.9, 72.7, 3, 4.3)], 53: [(101.2, 64.7, 3, 4.3), (117.9, 70.7, 4.4, 4)], 54: [(101.1, 56.8, 4.4, 4), (118.7, 56.3, 3, 4.3)],
    },
    "tuxedokit-grab-flow": {
        3: [(108.7, 41.9, 4.4, 4), (94, 36.2, 3, 4.3)], 16: [(106.1, 37.3, 3, 4.3), (89.9, 29.5, 3, 4.3)],
    },
    "tuxedokit-watch-doze-flow": {
        100: [(59, 68, 3, 4.3)],
    },
    "tuxedokit-shake-flow": {
        47: [(65, 43.5, 5, 4.9), (82.7, 37.4, 2.4, 4)], 53: [(67.5, 47.5, 5, 4.9), (85.8, 41.6, 2.4, 4)], 56: [],
        65: [(70, 47, 5, 5), (88, 40.5, 2.4, 4)],
    },
    "tuxedokit-splash-flow": {
        0: [(77, 69.5, 5, 5), (101, 70, 3.4, 4)], 9: [(84, 65, 5, 5), (106, 65.5, 2.4, 4)], 12: [(65, 29.5, 5, 3.9), (86, 27.5, 2.4, 4)],
        13: [(70.5, 33.5, 5, 4.9), (91, 31.5, 2.4, 4)], 14: [(80, 53, 5, 5), (101, 51.5, 2.4, 4)], 15: [(75, 66, 5, 5), (98, 65.5, 2.4, 4)],
        25: [(102, 56, 4, 4.4)],
    },
    "tuxedokit-cup-flow": {
        0: [(117.5, 46.5, 4.9, 3.9), (133, 45.5, 2.4, 4)], 1: [(112.5, 43.5, 4.9, 4.9), (127.2, 42.4, 2.4, 4)], 2: [(107.5, 40.5, 4.9, 4.9), (122.7, 37, 2.6, 4)],
        3: [(102.5, 37.5, 4.9, 4.9), (116.6, 34.8, 2.4, 4)], 4: [(100, 35.5, 5, 4.9), (115.3, 32.3, 2.6, 4)], 5: [(96.5, 32.5, 4.9, 3.9), (109.5, 30, 2.6, 4)],
        6: [(95.5, 32.5, 4.9, 4.9), (109, 29, 2.6, 4)], 7: [(95.5, 31.5, 4.9, 4.9), (108.5, 28, 2.6, 4)], 8: [(102, 34.5, 5, 4.9), (115.5, 30, 2.6, 4)],
        9: [(112, 32.5, 5, 4.9), (126, 29.2, 2.4, 4)], 10: [(113.5, 47, 4.9, 5), (128.7, 44.4, 2.4, 4)], 11: [(114, 46.5, 5, 4.9), (128.6, 43.8, 2.4, 4)],
        12: [(115, 44.5, 5, 4.9), (128.5, 41.7, 2.4, 4)], 13: [], 14: [],
        15: [(121, 36.5, 5, 4.9), (135, 33, 2.6, 4)], 16: [(123.5, 35.5, 4.9, 4.9), (137.5, 32, 2.6, 4)], 17: [(117, 45, 4.4, 3.4), (131.4, 42.3, 2.4, 4)],
        18: [(117, 45.5, 5, 4.9), (130.3, 40.6, 2.4, 4)], 19: [(118, 44.5, 5, 4.9), (131.8, 40.5, 2.4, 4)], 20: [(120.5, 43.5, 4.9, 4.9), (134, 41.5, 2.6, 4)],
        21: [(119.5, 44.5, 4.9, 4.9), (133, 41.5, 2.6, 4)], 22: [(119, 46.5, 5, 4.9), (132.5, 42.5, 2.6, 4)], 23: [(118.5, 49.5, 4.9, 4.9), (135, 48, 2.4, 4)],
        24: [(118.5, 52.5, 4.9, 4.9), (132, 49, 2.6, 4)], 28: [(120, 73, 5, 5), (131, 70.6, 2.6, 4)], 29: [(118, 77.5, 5, 4.9), (135, 73.2, 2.4, 4)],
        30: [(119.5, 75, 5, 5), (134.9, 70.6, 2.4, 4)], 35: [], 37: [(116, 73, 5, 5), (129.6, 66.1, 2.4, 4)],
        38: [(116.5, 72, 5, 5), (130.5, 66.1, 2.4, 4)], 39: [(117, 70, 5, 5), (132, 64.5, 2.4, 4)], 40: [(119, 68.5, 5, 4.9), (133, 61, 2.6, 4)],
        41: [(115.5, 58, 5, 5), (129.7, 52, 2.6, 4)], 42: [(114, 61.5, 5, 5), (128.7, 56.2, 2.4, 4)], 43: [(113, 58, 5, 5), (127.8, 52.4, 2.4, 4)],
        44: [(111, 52.5, 5, 5), (125.5, 46.5, 2.4, 4)], 49: [(105, 42, 5, 5), (121.1, 36.5, 2.4, 4)], 51: [(105, 39, 5, 5), (120.4, 33.9, 2.4, 4)],
        53: [(111, 45.5, 5, 5), (127.1, 41.3, 2.4, 4)],
    },
    "tuxedokit-flip-flow": {
        0: [(106, 47, 4.4, 3.4), (99.4, 34, 2.4, 4)], 1: [(106, 47, 4.4, 3.4), (99.8, 35.5, 2.4, 4)], 2: [(105, 47, 4.4, 3.4), (98.6, 33.9, 2.4, 4)],
        3: [(105.5, 46.5, 4.9, 3.9), (98.6, 33.9, 2.4, 4)], 4: [(106, 48, 4.4, 3.4), (99, 35.5, 2.4, 4)], 5: [(105.5, 47, 4.9, 3.4), (98.9, 34.9, 2.4, 4)],
        6: [(105, 46, 4.4, 3.4), (99.7, 34.4, 2.4, 4)], 7: [(105, 47, 4.4, 3.4), (98.6, 35.5, 2.4, 4)], 8: [(105, 48, 4.4, 3.4), (98, 35.6, 2.4, 4)],
        9: [(104.5, 48.5, 4.9, 3.9), (98.2, 36.4, 2.4, 4)], 10: [(104, 49, 4.4, 3.4), (96.6, 34.9, 2.4, 4)], 11: [(103.5, 48, 4.9, 3.4), (97, 35.4, 2.4, 4)],
        12: [(103, 48, 4.4, 3.4), (95.4, 36.9, 2.4, 4)], 13: [(103.5, 48, 4.9, 3.4), (96.9, 35.4, 2.4, 4)], 14: [(105, 47, 4.4, 3.4), (97.3, 33.9, 2.4, 4)],
        15: [(103, 47, 4.4, 3.4), (96, 34.4, 2.4, 4)], 16: [(100.5, 49.5, 3.9, 3.9), (91.9, 40.3, 2.4, 4)], 17: [(98, 51.5, 5, 3.9), (87.3, 40.9, 2.4, 4)],
        18: [(93.5, 53.5, 4.9, 3.9), (80.2, 47.2, 2.4, 4)], 19: [], 20: [],
        21: [], 22: [], 23: [(95.5, 60.5, 3.9, 3.9), (112.2, 62.5, 2.4, 4)],
        25: [(97.9, 68.9, 4.4, 4), (113.9, 70.7, 2.4, 4)], 26: [(97.3, 70.1, 4.4, 4), (112, 70.6, 2.4, 4)], 28: [(95, 65.5, 5, 4.9), (110.7, 62.9, 2.4, 4)],
        29: [(95, 65.5, 5, 4.9), (110.6, 61.8, 2.4, 4)], 30: [(93.5, 68, 5, 5), (111, 63.4, 2.4, 4)], 31: [(94.5, 71, 5, 5), (111.8, 68.2, 2.4, 4)],
        32: [(96, 72.5, 5, 4.9), (113.3, 69.3, 2.4, 4)], 33: [(98, 78.5, 5, 4.9), (115.5, 74.8, 2.4, 4)], 34: [(101.5, 86.5, 5, 4.9), (118.6, 83.1, 2.4, 4)],
        35: [(101.5, 90.5, 5, 4.9), (119, 87.9, 3.4, 4)], 36: [(101.4, 95.5, 4.4, 4), (118.9, 93.8, 2.4, 4)], 37: [(102.4, 93.8, 4.4, 4), (119.8, 91.1, 2.4, 4)],
        38: [(103.5, 90.5, 5, 4.9), (120.8, 86.8, 2.4, 4)], 39: [(104, 86.5, 5, 3.9), (121.3, 83.4, 2.4, 4)], 40: [],
        41: [(102.5, 88.5, 5, 4.9), (119.9, 84.6, 2.4, 4)], 42: [(104, 81.5, 5, 3.9), (120.9, 78.5, 2.4, 4)], 43: [(105.5, 71, 4.9, 3.4), (122, 65.6, 2.4, 4)],
        44: [(107, 64.5, 5, 3.9), (122.9, 60.6, 2.4, 4)], 47: [(101.5, 58.5, 5, 4.9), (117.6, 55.1, 2.4, 4)], 48: [(102, 58.5, 5, 4.9), (118.5, 54.5, 2.4, 4)],
        49: [(100, 55.5, 5, 4.9), (115.8, 51.2, 2.4, 4)],
    },
    "tuxedokit-sniff-flow": {
        0: [(108.5, 89.5, 5, 5), (127.2, 90.4, 2.4, 4)], 1: [(108, 97, 5, 5), (125, 97.8, 2.4, 4)], 2: [(108, 99, 5, 5), (124.9, 101.5, 2.4, 4)],
        3: [(105.5, 100.5, 5, 4.9), (122.8, 100, 2.4, 4)], 4: [(108.5, 100.5, 5, 4.9), (125.4, 100, 2.4, 4)], 5: [],
        6: [], 9: [(105, 82, 5, 5), (123.5, 80.7, 2.4, 4)], 10: [(104, 78, 5, 5), (122.8, 77.1, 2.4, 4)],
        11: [(102.5, 73, 5, 5), (122.2, 72.8, 2.4, 4)], 12: [(99.5, 69, 5, 5), (117.9, 66.5, 2.4, 4)], 26: [(102, 83.5, 5, 4.9), (118.5, 86.9, 2.4, 4)],
        27: [(98, 73.5, 5, 4.9), (114.9, 69.6, 2.4, 4)], 28: [(94, 60.5, 5, 5), (111.7, 56.4, 2.4, 4)], 29: [(96, 57.5, 5, 4.9), (112.6, 54.2, 2.4, 4)],
        30: [(94, 49, 4.4, 4), (111, 45.7, 2.4, 4)], 31: [(88.5, 53, 5, 5), (106.7, 50.6, 2.4, 4)], 32: [(89, 55.5, 5, 4.9), (107.2, 54.2, 2.4, 4)],
        33: [(90.5, 60.5, 4.9, 4.9), (108.7, 56.4, 2.4, 4)], 34: [(86, 57.5, 5, 4.9), (103.9, 55.3, 2.4, 4)], 35: [(78, 52, 5, 5), (96.9, 51, 3.4, 4)],
        36: [(80, 55, 5, 5), (97.9, 53.6, 2.4, 4)], 37: [(88, 60.5, 5, 3.9), (103.6, 57, 2.4, 4)], 38: [(88, 61, 5, 4.4), (104.6, 57.6, 2.4, 4)],
        39: [(84.5, 63, 4.9, 4.4), (102.1, 65.6, 2.4, 4)], 40: [(85, 66.5, 5, 4.9), (103, 69.6, 2.4, 4)], 41: [(86, 71.5, 5, 4.9), (104, 74.4, 2.4, 4)],
        42: [(85.5, 66.5, 4.9, 4.9), (103.4, 70.6, 2.4, 4)], 43: [(84.5, 59.5, 4.9, 4.9), (102.3, 63.8, 2.4, 4)], 44: [(85.5, 64.5, 4.9, 4.9), (102.8, 69.1, 2.4, 4)],
        45: [(85, 65.5, 5, 4.9), (102.7, 70.2, 2.4, 4)], 46: [(85, 65.5, 5, 4.9), (102.2, 69.7, 2.4, 4)], 47: [(84, 62.5, 5, 4.9), (102, 66.5, 2.4, 4)],
        48: [(84, 63.5, 5, 4.9), (102, 67.5, 2.4, 4)], 49: [(83.5, 64.5, 4.9, 4.9), (100.9, 68.6, 2.4, 4)], 50: [(84, 67, 5, 4.4), (101.9, 71.3, 2.4, 4)],
        51: [(84, 71.5, 5, 4.9), (101.3, 76, 2.4, 4)], 52: [(88, 79.5, 5, 4.9), (105, 83.6, 2.4, 4)], 53: [(97.5, 87, 4.9, 4.4), (114, 88.8, 2.4, 4)],
        54: [(99, 89.5, 5, 4.9), (116, 91.5, 2.4, 4)], 55: [(99.5, 91, 4.9, 4.4), (117, 92.6, 2.4, 4)],
    },
    "tuxedokit-spook-flow": {
        0: [(109, 65, 4.4, 4), (125, 63.5, 2.4, 4)], 1: [(110.5, 73.5, 4.4, 4), (127, 72.5, 2.4, 4)], 2: [(110.5, 76.5, 4.4, 4), (126, 75.5, 2.4, 4)],
        3: [(109.5, 80.5, 4.4, 4), (125, 79.5, 2.4, 4)], 4: [(108.5, 82.5, 4.4, 4), (124, 80.5, 2.4, 4)], 5: [(107, 85, 4.4, 4), (123, 84.5, 2.4, 4)],
        6: [(107.5, 84.5, 4.4, 4), (121.9, 83.7, 2.6, 4)], 7: [(109, 81, 4, 4.4), (124, 79.5, 2.4, 4)], 8: [(108.5, 80.5, 4, 4.4), (124, 79.5, 2.4, 4)],
        9: [(109.5, 74.5, 4.4, 4), (125, 73.5, 2.4, 4)], 10: [(109, 66.5, 4.4, 4), (124, 66.5, 2.4, 4)], 11: [(107, 58, 4.4, 4), (121.8, 58, 2.6, 4)],
        12: [(109, 51, 4.4, 4), (123.5, 50.3, 2.6, 4)], 13: [(110, 51, 4.4, 4), (124, 50.5, 2.4, 4)], 14: [(109, 54, 4.4, 4), (123, 53.5, 2.4, 4)],
        15: [(106, 63, 4.4, 4), (119.5, 61, 2.4, 4)], 16: [(108.5, 67.5, 4.4, 4), (124, 66.5, 2.4, 4)], 17: [(108, 73, 4.4, 4), (123, 71.5, 2.4, 4)],
        18: [(108.5, 67.5, 4, 4.4), (123, 67, 2.6, 4)], 19: [(107, 69, 4.4, 4), (123, 68.5, 2.4, 4)], 20: [(107, 74, 4.4, 4), (123, 73.5, 2.4, 4)],
        21: [(107, 82, 4.4, 4), (123, 81.5, 2.4, 4)], 22: [(108, 82, 4.4, 4), (123, 81.5, 2.4, 4)], 23: [(104.5, 79.5, 4.4, 4), (120, 79.5, 2.4, 4)],
        24: [(105, 79, 4.4, 4), (121, 78.5, 2.4, 4)], 25: [(105, 78, 4.4, 4), (121, 78.5, 2.4, 4)], 26: [],
        27: [(108, 76, 4.4, 4), (125, 73.5, 2.4, 4)], 28: [(108.5, 76.5, 4.4, 4), (125, 73.5, 2.4, 4)], 29: [(109, 76, 4.4, 4), (126, 73.5, 2.4, 4)],
        30: [(109.5, 75.5, 4.4, 4), (127, 72.5, 2.4, 4)], 31: [(112, 74, 4.4, 4), (128, 70.5, 2.4, 4)], 32: [(112, 70, 4.4, 4), (128, 65.5, 2.4, 4)],
        33: [(112.5, 62.5, 4.4, 4), (129, 58.5, 2.4, 4)], 34: [(111.5, 62.5, 4.4, 4), (127, 57.5, 2.4, 4)], 35: [(110, 62, 4.4, 4), (126, 58.5, 2.4, 4)],
        36: [(109, 59, 4.4, 4), (125, 54.5, 2.4, 4)], 37: [(106, 55, 4.4, 4), (123, 51.5, 2.4, 4)], 38: [(104.5, 54.5, 4.4, 4), (121, 50.5, 2.4, 4)],
        39: [(102.5, 54.5, 4.4, 4), (119, 50.5, 2.4, 4)], 40: [(100, 54, 4.4, 4), (117, 50.5, 2.4, 4)], 41: [(97, 54, 4.4, 4), (114, 50.5, 2.4, 4)],
    },
}
FOLLOW = {  # from a frame whose eyes are found right to the last of those beside it in which they are not: there they are looked for by how they look
    "tuxedo-bell-flow": [(30, 11)], "tuxedo-bread-flow": [(6, 0)], "tuxedo-bell-flow-2": [(8, 0), (27, 29), (39, 42)], "tuxedo-cup-flow": [(9, 0), (9, 36), (40, 37), (45, 41), (45, 49), (53, 50), (53, 54)],
    "tuxedo-daze-flow": [(10, 0), (10, 20), (30, 21), (30, 43), (44, 47)], "tuxedo-peer-flow": [(3, 0), (36, 39)], "tuxedo-sniff-flow": [(6, 0)], "tuxedo-stalk-flow": [(33, 35), (39, 41)],
    "tuxedo-watch-2-flow": [(8, 9), (14, 15), (42, 45)], "tuxedo-watch-flow": [(45, 31)],
    "tuxedokit-bat-flow": [(31, 30), (31, 34)], "tuxedokit-call-flow": [(1, 0)], "tuxedokit-dab-flow": [(2, 0)], "tuxedokit-plop-flow": [(23, 22), (26, 29)], 
    "tuxedokit-roll-flow": [(5, 3), (5, 7), (9, 10), (24, 25)], "tuxedokit-scratch-flow": [(18, 8), (21, 23), (27, 31), (56, 60), (81, 87)],
    "tuxedokit-watch-2-flow-2": [(1, 0)],
}
UP = {"tuxedokit-bat-flow", "tuxedokit-scratch-flow"}  # it looks up to the right, and there its other eye is


def cells(move):
    """How large a frame is in the strip, in pixels, how many are in a row, and how many there are."""
    px, n = move.get("px", 2), move.get("n", 8)
    return int(move["w"] * px), int(move["h"] * px), move.get("cols", n), n


def grown(mask, by):
    return np.asarray(Image.fromarray(mask.astype(np.uint8) * 255).filter(ImageFilter.MaxFilter(2 * by + 1))) > 0


def light(a):
    return a[..., :3].astype(np.float32) @ np.array([.299, .587, .114], np.float32)


def lumps(mask):
    """The parts of a mask that hang together, each as the rows and the columns of its pixels."""
    left = set(zip(*(v.tolist() for v in np.nonzero(mask))))
    while left:
        todo, found = [left.pop()], []
        while todo:
            y, x = todo.pop()
            found.append((y, x))
            for at in ((y + dy, x + dx) for dy in (-1, 0, 1) for dx in (-1, 0, 1)):
                if at in left:
                    left.remove(at)
                    todo.append(at)
        yield np.array(found)


def eyes(a, px, up=False):
    """Where the eyes are in a frame: for each its middle, across and down, and how far it reaches from there both ways.
    Yellow and green there is only in the eyes, round a dark pupil. The one that is the most green is surely an eye. The other
    is not far from it and no larger, and may be nearly gray, as it is seen from the side."""
    r, g, b, alpha = (a[..., i].astype(np.int16) for i in range(4))
    how = light(a)
    green = g - b - (.1 * how + 4)
    inside = ~grown(alpha < 200, 1)
    cool = (r - g < 9) | ((r - g < 18) & (g - b > 34))

    def rings(mask, least):
        for lump in lumps(mask & inside & (how > 72)):
            size = (np.ptp(lump, axis=0) + 1).max()
            if len(lump) < least or size > 12 * px:
                continue
            (top, left), (low, right) = np.maximum(lump.min(0) - 2, 0), lump.max(0) + 3
            near, its = how[top:low, left:right], how[tuple(lump.T)]
            if np.sort(near, axis=None)[:max(4, near.size // 6)].mean() < min(66, np.median(its) - 45):  # the pupil, and the line round the eye
                yield max(1, green[tuple(lump.T)].sum()), lump

    def shape(lumps):
        at = np.concatenate(lumps)
        much = green[tuple(at.T)]
        at = at[much >= (min(6, .4 * much.max()) if much.max() > 0 else -99)]  # without the pale rim of the lid
        (top, left), (low, right) = at.min(0), at.max(0)
        wide = max(1.5, (right - left) / 2 + .8)
        high = max(1.5, (low - top) / 2 + .8, .85 * wide)  # the upper lid is over some of it, and so is the light in it
        return np.array([(left + right) / 2, low + .8 - high, wide, high])

    found = sorted(rings((green > 0) & cool, 3), key=lambda each: -each[0])
    if not found or found[0][0] < 40:
        return []
    middle = found[0][1].mean(0)
    off = lambda lump: np.abs(lump.mean(0) - middle).max()
    first = shape([lump for much, lump in found if off(lump) < 5 * px])
    large = max(first[2:])
    others = []
    for mask, least, extra in (((green > 0) & cool, 3, 30), ((green > -9) & (r - g < 12) & (how > 95) & (how < 200), 4, 0)):
        for much, lump in rings(mask, least):
            if not 5 * px < off(lump) < 22 * px or (np.ptp(lump, axis=0) + 1).max() > 2.1 * large:
                continue
            y, x = lump.mean(0)
            if up and (x < first[0] or y > first[1]):
                continue
            for _ in range(2):  # to the middle of the pupil beside it
                near = np.argwhere((how < 46) & inside)
                near = near[(np.abs(near - (y, x)) <= .9 * large).all(1)]
                if len(near) < 4 * px:
                    break
                y, x = near.mean(0)
                if not extra and x - first[0] < .5 * abs(y - first[1]):  # a cat looks to the right, and its far eye is there
                    break
            else:
                part = np.s_[max(0, round(y - large)):round(y + large) + 1, max(0, round(x - .8 * large)):round(x + .8 * large) + 1]
                ring = (mask[part] & (how[part] > 95)).sum()
                if np.hypot(x - first[0], y - first[1]) > 1.7 * large and ring > 3:
                    others.append((ring + min(len(near), 12) + extra, np.array([x, y, .75 * large, .9 * large])))
    return [first, max(others, key=lambda each: each[0])[1]] if others else [first]


def ringed(at, how):
    """How much of an eye is a light ring, and how much of its middle is a dark pupil."""
    y, x = np.mgrid[:how.shape[0], :how.shape[1]]
    cx, cy, wide, high = at
    far = ((x - cx) / wide) ** 2 + ((y - cy) / high) ** 2
    ring, pupil = how[far <= 1.1], how[far <= .3]
    return ((ring > 100) & (ring < 225)).mean(), (pupil < 66).mean() if len(pupil) else 0


def steady(found, looks, px):
    """The eyes of all the frames. One that is there in a single frame and nowhere near in those beside it is none, and one
    that is missing for a moment is between where it was before and where it is after that. A frame that is then without any
    has what was found in it after all, if that is plainly an eye: the head of a cat that jumps goes far in a frame."""
    near = lambda at, eyes, by: any(np.abs(at - its)[:2].max() < by * px for its in eyes)
    beside = lambda f: [found[g] for g in (f - 2, f - 1, f + 1, f + 2) if 0 <= g < len(found)]
    plain = lambda at, a: min(np.array(ringed(at, light(a))) - (.24, .33)) >= 0
    out = [[at for at in eyes if any(near(at, others, 9) for others in beside(f))] for f, eyes in enumerate(found)]
    kept = [list(eyes) for eyes in out]
    for f, eyes in enumerate(out):
        gaps = sorted((back + on, back, on) for back in range(1, 7) for on in range(1, 7) if f - back >= 0 and f + on < len(out))
        for _, back, on in gaps:
            for was in kept[f - back]:
                for will in kept[f + on]:
                    at = (was * on + will * back) / (back + on)
                    if len(eyes) < 2 and np.abs(was - will)[:2].max() < 8 * px and not near(at, eyes, 5):
                        eyes.append(at)
    return [eyes or (was if was and plain(was[0], a) else []) for eyes, was, a in zip(out, found, looks)]


def sure(found, a, px):
    """The eyes of a frame without what is none: in the far one too there is a light ring and a dark pupil. What was found
    beside it, or was put between two frames, is moved onto it, by a few pixels."""
    how = light(a)
    out = found[:1]
    for at in found[1:]:
        steps = [np.array([dx, dy, 0, 0]) for dy in range(-4, 5) for dx in range(-4, 5)]
        ring, pupil = ringed(at, how)
        if ring < .22 or pupil < .3:
            at = max((at + step for step in steps), key=lambda to: sum(np.minimum(ringed(to, how), (.45, .6))) - .02 * np.abs(to - at).sum())
            ring, pupil = ringed(at, how)
        if ring >= .22 and pupil >= .3:
            out.append(at)
    return out


def followed(found, was, a):
    """Where the eyes of one frame are in the next: where it looks most like it did round them."""
    out = []
    was, how = (np.pad(light(each).astype(np.float32), 20) for each in (was, a))
    for cx, cy, wide, high in found:
        x, y, by = round(cx) + 20, round(cy) + 20, int(np.ceil(1.6 * max(wide, high)))
        patch = lambda of, dx, dy: (lambda part: (part - part.mean()) / (part.std() + 1))(of[y + dy - by:y + dy + by + 1, x + dx - by:x + dx + by + 1])
        looked = patch(was, 0, 0)
        steps = [(dx, dy) for dy in range(-7, 8) for dx in range(-7, 8)]
        dx, dy = max(steps, key=lambda step: (looked * patch(how, *step)).mean() - .01 * np.hypot(*step))
        out.append(np.array([cx + dx, cy + dy, wide, high]))
    return out


def narrowed(found, a):
    """The eyes no higher than they are open: the lids are as dark as the fur."""
    out = []
    how = light(a)
    for cx, cy, wide, high in found:
        rows = [y for y in range(round(cy - high), round(cy + high) + 1) if (how[y, max(0, round(cx - .8 * wide)):round(cx + .8 * wide) + 1] > 88).any()]
        top, low = (max(cy - high, rows[0] - .7), min(cy + high, rows[-1] + .7)) if rows else (cy - high, cy + high)
        out.append(np.array([cx, (top + low) / 2, wide, max(1.2, (low - top) / 2)]))
    return out


def painted(found, a, px):
    """The eyes of a frame as a mask, without the white fur beside them, which is more than the light in an eye and goes on
    outside of it: an eye may be as light as that all round its pupil."""
    h, w = a.shape[:2]
    y, x = np.mgrid[:h, :w]
    out = np.zeros((h, w), bool)
    for cx, cy, wide, high in found:
        out |= ((x - cx) / wide) ** 2 + ((y - cy) / high) ** 2 <= 1.1
    bright = light(a) > 195
    for lump in lumps(bright & grown(out, 4)):
        if len(lump) > 5 * px * px and out[tuple(lump.T)].mean() < .75:
            white = np.zeros((h, w), bool)
            white[tuple(lump.T)] = True
            out &= ~grown(white, 1)
    return out


def closed(mask, by):
    return ~grown(~grown(mask, by), by)


def large(mask, least):
    out = np.zeros(mask.shape, bool)
    for lump in lumps(mask):
        if len(lump) >= least:
            out[tuple(lump.T)] = True
    return out


def opened(mask, by):
    return grown(~grown(~mask, by), by)


def reached(mask, start):
    """What of a mask can be come to from `start` without a step across a corner."""
    out = mask & start
    while True:
        more = out.copy()
        more[1:] |= out[:-1]
        more[:-1] |= out[1:]
        more[:, 1:] |= out[:, :-1]
        more[:, :-1] |= out[:, 1:]
        more &= mask
        if (more == out).all():
            return out
        out = more


def standing(shown, parts):
    """Where the thing is to be seen in each of the frames."""
    n, h, w = shown.shape[:3]
    out = np.zeros((n, h, w), bool)
    whole = np.zeros((h, w), bool)
    for told, outline in parts:
        area = Image.new("L", (w, h))
        ImageDraw.Draw(area).polygon(outline, fill=255, outline=255)
        area = np.asarray(area) > 0
        mostly = np.median(shown[..., :3], axis=0) if told == "still" else None
        bare = np.percentile(light(shown), 10, axis=0)  # how light the thing is where the paw is not all the time
        for f, a in enumerate(shown.astype(np.int16)):
            how, there = light(a), a[..., 3] > 0
            pen = opened(area & there & (how < 95), 1)
            paw = np.zeros((h, w), bool)
            if told == "still":
                for lump in lumps((np.abs(a[..., :3] - mostly).max(-1) > 34) & area):
                    if len(lump) >= 40:  # and it goes on into the cat
                        one = np.zeros((h, w), bool)
                        one[tuple(lump.T)] = True
                        if (grown(one, 2) & ~area & ~whole & (a[..., 3] > 200)).sum() > 3 or (whole & grown(one, 1)).any():
                            paw |= one
                paw = closed(paw, 4) & ~pen
            elif isinstance(told, tuple):
                edge = area & ~np.roll(area, -1, 1)  # on its right there is never a paw
                paw = area & ~grown(reached(area & (how > told[1]), edge), 1) & ~pen
            elif told != "alone":
                pale = (how > told) & (a[..., 0] - a[..., 2] < 40) & ((how > bare + 15) | (bare > 232) | (told < 200))
                paw = grown(closed(large(pale & grown(area, 6), 8) & area, 2), 1)
                if told > 200:  # its arm is no line, and is where the paw is
                    top = np.argwhere(area)[:, 0]
                    for lump in lumps(opened((how < 74) & (a[..., 3] > 200) & grown(area, 6), 2)):
                        if len(lump) >= 30 and (~area[tuple(lump.T)] & (lump[:, 0] < (top.min() + top.max()) / 2)).any():
                            paw[tuple(lump.T)] = True
                    paw = closed(paw, 3)  # and what is between the two
                cat = paw | ~area & (a[..., 3] > 200)
                paw |= grown(cat, 2) & ~opened(area & there & ~paw, 1)  # a splinter beside a paw is of the paw
            out[f] |= area & ~paw & there
        whole |= area
    return out


def glass(coat, strips, moves, h, w):
    """How much of what is seen at each place of the bowl is its glass, from 0 to 255: as it stands there empty."""
    first = strips(f"{coat}-pour-flow")[0][..., 3].copy()
    left, top = EMPTY[coat]
    first[:top] = first[:, :left] = 0
    out = np.zeros((h, w), np.uint8)
    high = min(h, first.shape[0])
    out[h - high:] = first[first.shape[0] - high:]
    return out


def frames(strip, move):
    w, h, cols, n = cells(move)
    return np.stack([strip[f // cols * h:f // cols * h + h, f % cols * w:f % cols * w + w] for f in range(n)])


def drawn(name, move):
    """The frames as they were before the strip was packed, each where it is in the strip, or None where they are not here."""
    w, h, _, n = cells(move)
    handed = app_sprites.staged([name]).get(name)
    if not handed:
        return None
    out = []
    for f in range(n):
        im = handed[0][f % len(handed[0])]
        cell = Image.new("RGBA", (w, h))
        cell.paste(im, ((w - im.width) // 2, h - im.height))
        out.append(np.asarray(cell))
    return np.stack(out)


def keep(name, move, moves):
    coat, kind = name.split("-")[:2]
    w, h, cols, n = cells(move)
    strips = lambda each: frames(np.asarray(Image.open(UI / f"sprites/{each}.webp").convert("RGBA")), moves[each])
    shown = strips(name)
    source = drawn(name, move)
    looks = shown if source is None else source
    things = standing(shown, THINGS[name]) if name in THINGS else None
    bowl = glass(coat, strips, moves, h, w).astype(np.int16) if kind in BOWLS else None
    out = np.zeros((h * -(-n // cols), w * cols), np.uint8)
    px = move.get("px", 2)
    one = lambda f: name in ONE and (ONE[name] is None or f in ONE[name])
    seen = [eyes(a, px, name in UP)[:1 if one(f) else 2] for f, a in enumerate(looks)]
    if "-flow" in name:  # the frames of a drawing do not go on from each other
        seen = steady([sure(found, a, px) for found, a in zip(seen, looks)], looks, px)
    told = {f: [np.array(at) for at in found] for f, found in SEEN.get(name, {}).items()}
    for first, last in FOLLOW.get(name, []):
        step = 1 if last > first else -1
        found = told.get(first, seen[first])
        for f in range(first + step, last + step, step):
            found = followed(found, looks[f - step], looks[f])
            told[f] = narrowed(found, looks[f])
    for f in range(n):
        y, x = f // cols * h, f % cols * w
        at = out[y:y + h, x:x + w]
        if bowl is not None:
            alone = shown[f][..., 3].astype(np.int16) - bowl < 24  # there is nothing behind it
            at[:] = np.where(bowl > 0, np.where(alone | (bowl > 236), 255, GLASS + bowl // 32 * 16), 0)
        found = told[f] if f in told else sure(seen[f][:1 if one(f) else 2], looks[f], px)
        at[painted(found, looks[f], px)] = EYE
        if things is not None:
            at[things[f]] = 255
    return out


def packed(name, moves, staging):
    app_sprites.STAGING = staging
    file = UI / f"keeps/{name}.webp"
    Image.fromarray(keep(name, moves[name], moves)).save(file, lossless=True, quality=100, method=6)
    return file.stat().st_size


def main(args):
    staging = app_sprites.STAGING
    if "--art" in args:
        at = args.index("--art")
        staging = pathlib.Path(args[at + 1]) / "staging"
        args = args[:at] + args[at + 2:]
    if not staging.is_dir():  # the eyes would not be found, and good keeps be lost
        sys.exit(f"nothing was written: the frames the strips were cut from are not in {staging}. Say with --art where they are.")
    asked = args or DYED
    (UI / "keeps").mkdir(exist_ok=True)
    with ProcessPoolExecutor(4) as pool:
        moves = app_sprites.known()[-1]
        sizes = {name: pool.submit(packed, name, moves, staging) for name in moves if name.split("-")[0] in DYED and (name in asked or name.split("-")[0] in asked)}
        if not sizes:
            sys.exit(f"nothing was written: other coats are dyed only from {' and '.join(DYED)}")
        for name, size in sizes.items():
            print(f"{name}: {size.result()} bytes")
        print(f"{sum(size.result() for size in sizes.values()) / 1024:.0f} KB")


if __name__ == "__main__":
    main(sys.argv[1:])
