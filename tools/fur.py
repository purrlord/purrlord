"""The same coat in every move. The pictures come from two places and from many days, so the same cat was a little
lighter in one move and a little darker in the next, and its colour jumped when the move changed. even(strip, name)
measures the fur in a strip and moves it to what FUR says for that coat; white fur, eyes and things stay as they are."""
import numpy as np
from PIL import Image, ImageFilter

FUR = {  # coat -> part of it -> lightness, a and b (CIE Lab): the middle one of all its moves on 2026-12-25
    "tabby": {"light": (62.5, 3.5, 13.5), "dark": (34.5, 4.3, 12.5)},
    "calico": {"orange": (72.2, 12.5, 33.1), "dark": (31.9, 5.1, 8.9)},
    "cheese": {"orange": (71.7, 15.4, 38.2)},
    "tuxedo": {"dark": (25.1, 2.4, 6.5)},
    # the kittens, in 129 moves on the same day
    "tabbykit": {"light": (63.5, 2.5, 12.4), "dark": (35.0, 3.4, 10.7)},
    "cheesekit": {"orange": (73.9, 14.7, 38.2)},
    "calicokit": {"orange": (71.8, 13.1, 34.1), "dark": (28.4, 3.5, 7.3)},
    "tuxedokit": {"dark": (28.4, 1.3, 5.9)},
}
LEAVE = {"cheese-carry", "cheesekit-carry"}  # the box is as orange as the cat
THINGS = {"bell": (.68, .66), "plan": (.64, 0), "watch": (.75, .3), "file": (.55, .55)}  # what stands at the right of these and is as dark or as orange as fur: from how far across and how far down
NEAR = 1.5  # nobody sees a smaller difference than this
MOST = 6  # and a larger one is put right only by this much: then the pose shows another part of the coat
TO_XYZ = np.array([[.4124, .2126, .0193], [.3576, .7152, .1192], [.1805, .0722, .9505]]) / np.array([.9505, 1, 1.089])


def lab(rgb):
    c = rgb / 255
    x = np.einsum("ij,jk->ik", np.where(c > .04045, ((c + .055) / 1.055) ** 2.4, c / 12.92), TO_XYZ)
    f = np.where(x > .008856, np.cbrt(x), 7.787 * x + 16 / 116)
    return np.stack([116 * f[:, 1] - 16, 500 * (f[:, 0] - f[:, 1]), 200 * (f[:, 1] - f[:, 2])], 1)


def rgb(at):
    y = (at[:, 0] + 16) / 116
    f = np.stack([y + at[:, 1] / 500, y, y - at[:, 2] / 200], 1)
    x = np.where(f > .206893, f ** 3, (f - 16 / 116) / 7.787)
    c = np.clip(np.einsum("ij,jk->ik", x, np.linalg.inv(TO_XYZ)), 0, 1)
    return np.where(c > .0031308, 1.055 * c ** (1 / 2.4) - .055, 12.92 * c) * 255


def ramp(v, none, full):
    return np.clip((v - none) / (full - none), 0, 1)


def shares(coat, at):
    """How far each pixel belongs to each part of the coat, from nought to one."""
    light, strong, hue = at[:, 0], np.hypot(at[:, 1], at[:, 2]), np.degrees(np.arctan2(at[:, 2], at[:, 1]))
    if coat in ("tabby", "tabbykit"):
        fur = ramp(strong, 6, 9) * ramp(strong, 22, 18) * ramp(hue, 50, 60) * ramp(hue, 112, 100) * ramp(light, 84, 74)
        dark = ramp(light, 52, 40)
        return {"light": fur * (1 - dark), "dark": fur * dark}
    found = {"orange": ramp(strong, 18, 28) * ramp(hue, 32, 42) * ramp(hue, 92, 84) * ramp(light, 32, 42),
             "dark": ramp(light, 48, 36) * ramp(strong, 20, 14)}
    return {part: found[part] for part in FUR[coat]}


def things(name, w, h, cols, shape):
    """Where a thing stands that has the colour of the fur, in every frame of the strip."""
    out = np.zeros(shape, bool)
    across, down = THINGS.get(name.split("-")[1], (1, 1))
    for y in range(0, shape[0], h):
        for x in range(0, shape[1], w):
            out[y + int(h * down):y + h, x + int(w * across):x + w] = True
    return out


def off(coat, at):
    """How far the fur of these pixels is from what it should be, part by part."""
    found = {}
    for part, share in shares(coat, at).items():
        sure = at[share > .95]
        if len(sure) > 200:
            d = np.array(FUR[coat][part]) - np.median(sure, 0)
            far = float(np.linalg.norm(d))
            if far > NEAR:
                found[part] = d * min(1, MOST / far)
    return found


def even(strip, name, w, h, cols, gauge=None):
    """The strip with its fur at the colour of the coat, and what was moved by how much. `gauge`: a picture to measure
    the fur in instead of in the strip."""
    coat = name.split("-")[0]
    if coat not in FUR or name.startswith(tuple(LEAVE)):
        return strip, {}
    a = np.asarray(strip).copy()
    ours = (a[..., 3] > 0) & ~things(name, w, h, cols, a.shape[:2])
    inside = ours & (np.asarray(strip.getchannel("A").filter(ImageFilter.MinFilter(7))) > 250)
    some = a[inside][:, :3]
    if gauge is not None:
        some = np.asarray(gauge)[np.asarray(gauge.getchannel("A").filter(ImageFilter.MinFilter(7))) > 250][:, :3]
    move = off(coat, lab(some[::max(1, len(some) // 80000)].astype(np.float64)))
    if not move:
        return strip, {}
    ys, xs = np.nonzero(ours)
    for k in range(0, len(ys), 1 << 19):  # a film has millions of pixels
        y, x = ys[k:k + (1 << 19)], xs[k:k + (1 << 19)]
        at = lab(a[y, x, :3].astype(np.float64))
        share = shares(coat, at)
        by = sum(share[part][:, None] * d for part, d in move.items())
        some = np.abs(by).max(1) > .05
        a[y[some], x[some], :3] = np.round(rgb(at[some] + by[some]))
    return Image.fromarray(a, "RGBA"), {part: [round(float(v), 1) for v in d] for part, d in move.items()}
