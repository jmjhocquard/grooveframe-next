# Blind ranking: the shape of film folds

Date: 2026-12-24. Two fresh reviewers each saw five pairs of engine captures beside three photographs of sealed records:
same scene, seed, camera and light, only the folds differed. Names were neutral and the two had opposite orders. They were
asked about shape, not brightness or number.

- **Straight** (commit `a043a73`): every fold a straight line or a slight bow; corner folds run to one point.
- **Wandering**: every fold follows a path that turns on its own; corner folds end in a hub a few millimetres wide.

| Pair | Reviewer one | Reviewer two |
|---|---|---|
| Corner, dark cover | wandering, medium | wandering, medium |
| Corner, light cover | wandering, high | wandering, high |
| Top edge, dark cover | straight, high | straight, high |
| Top edge, light cover | straight, medium to high | straight, medium |
| Side and corner, another seed | straight, medium | straight, low to medium |

Both gave the same split and both proposed the same answer: real corner folds bend, bundle and break, while folds along an
edge hang nearly parallel and share a lean that drifts slowly. **Adopted:** wandering folds with a hub in the corners, almost
straight and finer ones along the edges and in the patch beside the mouth. The combination itself was not ranked again.

What both still miss compared with the photographs: beaded and forked ends, more varied breadth, and the crumpled band that
runs along a densely gathered edge.

## A defect found on the way

Folds broke into dots and a dotted straight line crossed the face. The height of a leaning fold jumped at its crest,
because each flank had its own height. The slope across that jump is a spike 0.02 mm wide, which only shows where a texel of
0.08 mm falls on it. Both flanks now start from one height (`renderer/test/ridge.test.ts`). Welds were drawn in pieces and
showed a tick at every joint for a similar reason; each is now one path. F1 to F7 pass on `captures/film-k3`.
