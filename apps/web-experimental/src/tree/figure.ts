// The shape of the tree: the app's logo as a body. Its left half has leaves, and its right half is made of wires. All
// numbers are places in a square that is 256 wide, and 226 of that are as high as the tree.

/** A root, a branch or a wire. Light runs along it. */
export interface Stem {
  /** Its points one after the other: how far across each is, how far down, and from there to its side. */
  readonly way: readonly number[];
  /** How far it comes out of the page there, or with less than 0 goes into it. */
  readonly deep: readonly [from: number, to: number];
  /** So far from the roots it begins, on the way that light takes through the tree. */
  readonly from: number;
}
type Two = readonly [number, number];

const limb = (deep: Two, way: readonly number[]): Stem => ({ way, deep, from: 0 });
/** What comes later lies on top. So the branches and two roots come out from behind the trunk, and one root before it. */
export const TRUNK: readonly Stem[] = [
  limb([0, 16], [127, 182, 7, 116, 166, 5.9, 100, 159.5, 4.3, 84, 158.5, 2.9, 64, 157, 1.4]),
  limb([2, -12], [117, 165, 4.4, 100, 156, 3.7, 89, 148, 3, 82, 138, 2.2, 77, 128, 1.4]),
  limb([-4, 8], [92, 150, 2.4, 80, 144, 1.8, 68, 139, 1]),
  limb([0, 14], [128.4, 166, 5.4, 117, 149, 4.6, 107, 137.5, 3.5, 95, 131.5, 2.5, 82, 128, 1.4]),
  limb([6, -8], [112, 143, 3, 106, 131, 2.2, 101, 119, 1.2]),
  limb([0, 12], [128.6, 130, 4.8, 118, 112, 3.8, 106, 100.5, 2.6, 91, 93, 1.4]),
  limb([5, -10], [108, 102, 2.6, 109.6, 90, 2, 113, 78, 1.2]),
  limb([6, 16], [104, 99, 2, 99, 86, 1]),
  limb([0, -14], [128.6, 106, 3.8, 119, 88, 2.8, 110, 76, 1.4]),
  limb(
    [0, 10],
    [127.4, 186, 6, 125, 205, 8.8, 117, 217.5, 7.4, 104, 226.5, 5, 88, 232.5, 3, 70, 237, 1],
  ),
  limb([0, -6], [128, 188, 6, 131.4, 206, 7.6, 139.5, 219.5, 6.6, 149, 231, 5.5, 155, 238, 5]),
  limb(
    [0, 4],
    [
      ...[126.8, 236, 12, 126.4, 226, 10.6, 126.6, 212, 9.8, 127.4, 196, 9.4, 128.2, 178, 8.8],
      ...[
        128.6, 160, 8, 128.8, 140, 7, 128.4, 118, 5.9, 128, 96, 4.8, 128.6, 74, 3.7, 130, 48, 2.6,
      ],
      ...[131.4, 15, 1.4],
    ],
  ),
  limb([6, 12], [128, 196, 0.4, 126.6, 210, 5, 121, 226, 6.6, 115.4, 238, 5.4]),
];

/** A wire is as thick everywhere, and begins in the page. */
const wire = (thick: number, deep: number, from: number, way: readonly number[]): Stem => ({
  way: way.flatMap((one, k) => (k % 2 === 0 ? [one] : [one, thick])),
  ...{ deep: [0, deep], from },
});
/** From the trunk outwards, so light runs that way. */
export const WIRES: readonly Stem[] = [
  wire(2.7, 2, 0, [189, 237, 183, 232.5, 161.8, 226, 144.3, 209.5, 144.3, 181.5, 151.4, 174.8]),
  wire(2.6, 4, 90, [150, 175, 155, 174.6, 166.5, 164.3, 173, 163.8, 177.5, 158.4, 186.2, 158.4]),
  wire(1.9, 9, 140, [186, 158.4, 195, 149.7, 202.3, 149.5, 208.5, 143, 223.5, 143]),
  wire(1.8, -8, 140, [186, 158.2, 194, 167, 203, 167.2]),
  wire(1.9, 3, 84, [150.6, 176, 150.6, 159.5]),
  wire(2.7, 14, 60, [133, 174.4, 161.5, 148.4, 177.5, 148.3, 192.5, 133, 206, 133, 218.5, 120]),
  wire(
    1.8,
    22,
    100,
    [160.8, 148.5, 160.8, 139.4, 164.6, 135, 170.5, 134.8, 181, 125.4, 186.3, 125.2, 190.6, 120.4],
  ),
  wire(
    2.3,
    -9,
    80,
    [133, 162.4, 144.6, 151.5, 144.6, 138.6, 162, 122.4, 169, 122.2, 190.6, 100.5, 190.6, 91],
  ),
  wire(
    2.6,
    10,
    104,
    [132, 134, 157.5, 110.5, 163, 110, 175, 98.5, 175, 79.5, 185.4, 70, 185.4, 57],
  ),
  wire(2.2, 18, 130, [158, 110.4, 158, 100]),
  wire(
    1.9,
    -14,
    108,
    [137, 129.4, 140.2, 121, 140.2, 108.5, 143.4, 104, 143.4, 92, 162.4, 75.5, 162.4, 72],
  ),
  wire(2.1, 6, 150, [131, 86, 142.6, 75.5, 142.6, 50]),
  wire(2.6, 12, 164, [142.6, 63.2, 153, 57.4, 153, 37]),
  wire(2, 0, 150, [168, 177.4, 170, 179.6, 177, 179.6]),
];

/** What hangs at a wire: a ring of wire with six corners, a round one, or a ball. */
interface Fruit extends Pick<Stem, "from"> {
  readonly at: Two;
  readonly size: number;
  readonly deep: number;
}
const hexagon = (at: Two, size: number, thick: number, deep: number, from: number) => ({
  ...{ at, size, thick, deep, from, corners: 6 },
});
const ring = (at: Two, size: number, thick: number, deep: number, from: number) => ({
  ...{ at, size, thick, deep, from, corners: 12 },
});
export const BALLS: readonly Fruit[] = [
  { at: [142.6, 46.6], size: 4.6, deep: 6, from: 178 },
  { at: [158.5, 95.6], size: 5, deep: 18, from: 146 },
  { at: [193.8, 117], size: 5, deep: 22, from: 162 },
];
/** The same as the wires that they are made of. Each begins in the middle of a side, so nobody sees where it closes. */
export const RINGS: readonly Stem[] = [
  hexagon([152.6, 24.6], 11, 2.95, 12, 192),
  hexagon([185, 42.3], 14, 2.85, 10, 200),
  hexagon([219, 104.6], 15.2, 2.7, 14, 190),
  hexagon([212, 69.6], 9.5, 2.4, 20, 214),
  hexagon([233.3, 139.8], 9.25, 2.5, 9, 188),
  hexagon([214.2, 168.3], 10.8, 2.55, -8, 166),
  ring([165, 67.2], 4.15, 2.25, -14, 170),
  ring([191, 85.4], 4.4, 2.2, -9, 178),
  ring([182.4, 179.7], 4.25, 2.15, 0, 166),
].map(({ at: [x, y], size, thick, deep, from, corners }) => {
  const cornerAt = (k: number): Two => {
    const turn = (k / corners - 0.25) * Math.PI * 2;
    return [x + Math.cos(turn) * size, y + Math.sin(turn) * size];
  };
  const [[a, b], [c, d]] = [cornerAt(0), cornerAt(-1)];
  const side = [(a + c) / 2, (b + d) / 2, thick];
  const all = Array.from({ length: corners }, (_, k) => [...cornerAt(k), thick]);
  return { way: [side, ...all, side].flat(), deep: [deep, deep], from };
});

/** Its crown is made of these: each is round, and has leaves all over it. */
export interface Clump {
  readonly at: Two;
  /** From its middle to its side, across, down, and out of the page. */
  readonly size: readonly [wide: number, high: number, deep: number];
  readonly deep: number;
}
export const CLUMPS: readonly Clump[] = [
  { at: [116, 37], size: [25, 27, 22], deep: 4 },
  { at: [82, 49], size: [31, 25, 22], deep: 16 },
  { at: [55, 83], size: [31, 22, 20], deep: 12 },
  { at: [98, 70], size: [34, 20, 16], deep: -8 },
  { at: [38, 122], size: [31, 23, 20], deep: 18 },
  { at: [82, 117], size: [29, 15, 12], deep: 6 },
  { at: [50, 152], size: [20, 17, 15], deep: 14 },
];
