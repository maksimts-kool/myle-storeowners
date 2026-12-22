import type { IconName } from "../components/icons";

/**
 * The mall's floor plan, measured in the Roblox place on 23 December 2026.
 * Coordinates are studs: x runs right, z runs down, exactly as seen from above.
 * A store that isn't listed here still works; it just isn't drawn on the map.
 */
export const PLAN = { x: -234, z: 169, width: 256, depth: 150 };

export interface Rect {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

interface FloorPlan {
  units: Record<string, Rect>;
  /** Places without uploads. `bare` ones are only a label. */
  landmarks: (Rect & { label: string; icon: IconName; bare?: boolean })[];
  /** Openings you can look down through, as SVG paths. */
  openings: string[];
  stairs: Rect;
}

/** The outer walls. The west front runs diagonally. */
export const OUTLINE = "M-168 175H16V313H-228V245L-168 188Z";

export const FLOORS: Record<number, FloorPlan> = {
  1: {
    units: {
      A1: { x1: -15, z1: 175, x2: 16, z2: 224 },
      A2: { x1: -15, z1: 225, x2: 16, z2: 274 },
      A3: { x1: -15, z1: 275, x2: 16, z2: 313 },
      A5: { x1: -228, z1: 284, x2: -171, z2: 313 },
    },
    landmarks: [
      { label: "MyL-E Store", icon: "shop", x1: -167, z1: 175, x2: -95, z2: 240 },
      { label: "Cargo bay", icon: "cargo", x1: -165, z1: 287, x2: -128, z2: 313 },
      { label: "Entrance", icon: "entrance", x1: -58, z1: 177, x2: -16, z2: 188, bare: true },
      { label: "Stairs", icon: "stairs", x1: -66, z1: 240, x2: -36, z2: 251, bare: true },
    ],
    openings: [],
    stairs: { x1: -56, z1: 253, x2: -46, z2: 286 },
  },
  2: {
    units: {
      B1: { x1: -8, z1: 175, x2: 16, z2: 221 },
      B2: { x1: -8, z1: 222, x2: 16, z2: 267 },
      B3: { x1: -8, z1: 268, x2: 16, z2: 313 },
      B4: { x1: -166, z1: 260, x2: -119, z2: 297 },
      B5: { x1: -125, z1: 224, x2: -87, z2: 252 },
      B6: { x1: -173, z1: 224, x2: -133, z2: 252 },
    },
    landmarks: [{ label: "Stairs", icon: "stairs", x1: -65, z1: 253, x2: -35, z2: 264, bare: true }],
    openings: [
      "M-72 202H-28Q-16 203-16 215V237Q-16 250-29 250H-71Q-84 249-84 237V214Q-84 203-72 202Z",
      "M-36 258H-14V302H-36Z",
    ],
    stairs: { x1: -56, z1: 266, x2: -44, z2: 302 },
  },
};

export const floorName = (floor: number) => `Floor ${floor}`;
