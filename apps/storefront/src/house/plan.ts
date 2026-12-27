/**
 * The House of A&D: one floor plan, in metres, shared with the modelling scripts
 * (assets/3d/house/plan.json). +X right, +Y up, the visitor walks towards -Z.
 */
export type Place = 'hall' | 'angels' | 'demons';
export type V3 = [number, number, number];

export const RAIL = { y: 2.08, z: -9.28 } as const;
export const BAYS = 7;
export const bayX = (index: number) => -3.48 + 1.16 * index;
export const PLINTH: V3 = [0, .38, -1.2];
/** Centre of the shirt in the fitting alcove; its shoulder line is .36 m higher. */
export const FITTING: V3 = [4.35, 1.42, -4.2];
export const EMBLEM: V3 = [0, 2.6, 0];
export const HALL_PORTAL = { angels: [-3.7, 1.95, -5] as V3, demons: [3.7, 1.95, -5] as V3 };
export const ROOM_PORTAL: V3 = [-4.2, 1.55, -4.2];

/**
 * Every garment that has been made up in 3D, bay by bay in the order of the drops, so that a piece and its other side
 * always hang in the same place. Fall & Bloom has no Demon side yet: its hanger waits.
 */
export const PIECES: Record<'angels' | 'demons', (string | null)[]> = {
  angels: ['angels-awakening', 'angels-dawn-bloom', 'angels-bloom', 'angels-halo', 'angels-divine', 'angels-heaven', 'angels-light'],
  demons: ['demons-rapture', 'demons-bloom', null, 'demons-wicked', 'demons-tempt', 'demons-sin', 'demons-fire'],
};
export const isMadeUp = (id: string) => PIECES.angels.includes(id) || PIECES.demons.includes(id);

/** The long rail of the shop floor, in front of the hall's split wall. */
export const LONG_RAIL = { y: 2.02, z: 3.1, pitch: .94 } as const;
export const longRailX = (index: number, count: number) => (index - (count - 1) / 2) * LONG_RAIL.pitch;

/** How the picture is framed: `span` metres must stay in view at the target; shift and lift move the subject across the screen (share of its width or height). */
export type Frame = { at: V3; look: V3; fov: number; span: number; shift: number; lift: number };
/** `rise` lifts the subject further on the tallest phones, where the words below it take more of the screen. */
type Narrow = Partial<Frame> & { rise?: number };
/**
 * One place to stand. `narrow` overrides the framing on tall phone screens. `drift` scales how far the pointer
 * moves the head, `dim` and `soft` lower the light and the focus where reading matters more than looking.
 */
export type View = { at: V3; look: V3; fov: number; span?: number; shift?: number; lift?: number; narrow?: Narrow; drift?: number; dim?: number; soft?: number };

export const HALL_VIEWS: Record<string, View> = {
  far: { at: [0, 1.75, 10.6], look: [0, 2.45, 0], fov: 38, span: 6.2 },
  hall: { at: [0, 1.75, 8.6], look: [0, 2.42, 0], fov: 38, span: 6.4, narrow: { at: [0, 1.7, 10.6], look: [0, 2.3, 0], span: 4.9, lift: .07, rise: .075 } },
  emblem: { at: [-.9, 1.75, 5.6], look: [0, 2.5, 0], fov: 38, span: 3.9, shift: -.19, narrow: { at: [.3, 1.8, 7.2], look: [0, 2.5, 0], span: 4.2, shift: 0, lift: .17 } },
  'to-angels': { at: [-3.3, 1.7, 1.2], look: [-3.7, 2.0, -5], fov: 40, span: 1.6 },
  'to-demons': { at: [3.3, 1.7, 1.2], look: [3.7, 2.0, -5], fov: 40, span: 1.6 },
  rail: { at: [0, 1.52, 5.75], look: [0, 1.58, 3.1], fov: 38, span: 1.05, narrow: { span: 1.02, lift: -.025 } },
  quiet: { at: [-2.6, 1.25, 7.6], look: [1.4, 2.2, 0], fov: 34, span: 3, drift: .5, dim: .6, soft: .9 },
  low: { at: [0, .8, 6.6], look: [0, 1.7, 0], fov: 36, span: 3.4, dim: .5, soft: .5 },
  // Pages that are read open onto a corner of the hall of their own, with the words on the left of it.
  story: { at: [-2.2, 1.62, 4.9], look: [0, 2.5, 0], fov: 36, span: 2.6, shift: .2, dim: .96, narrow: { at: [-1.5, 1.7, 6.2], span: 3.5, shift: 0, lift: .2 } },
  system: { at: [.4, 1.8, 8.9], look: [.1, 2.4, 0], fov: 36, span: 5.6, shift: .21, dim: .96, narrow: { at: [0, 1.7, 9.6], span: 4.6, shift: 0, lift: .19 } },
  lookbook: { at: [-1.5, 1.62, 3.7], look: [-3.5, 1.95, -5], fov: 38, span: 2.6, shift: .2, dim: .96, narrow: { span: 2.6, shift: 0, lift: .2 } },
  after: { at: [1.5, 1.6, 4.3], look: [3.55, 1.95, -5], fov: 38, span: 2.8, shift: .19, dim: .86, narrow: { span: 2.8, shift: 0, lift: .2 } },
  members: { at: [1.9, 1.7, 3.4], look: [3.6, 1.95, -5], fov: 38, span: 2.6, shift: .24, dim: .7, narrow: { span: 2.8, shift: 0, lift: .2 } },
  help: { at: [-1.7, .72, 5.4], look: [.05, 2.05, 0], fov: 38, span: 3, shift: .22, dim: .84, narrow: { span: 4.4, shift: 0, lift: .222 } },
  bag: { at: [-2.7, 1.7, 5.3], look: [0, 2.4, 0], fov: 34, span: 3, shift: .3, dim: .66, narrow: { span: 3, shift: 0, lift: .22 } },
  account: { at: [.5, 1.66, 6.3], look: [0, 2.42, 0], fov: 36, span: 2.8, shift: -.235, dim: .96, narrow: { span: 3.4, shift: 0, lift: .24 } },
  page: { at: [-2.9, 3.3, 6.3], look: [.1, 2.1, 0], fov: 36, span: 3.2, shift: .22, dim: .8, narrow: { span: 4.4, shift: 0, lift: .222 } },
};
const READING: [RegExp, string][] = [[/^\/our-story/, 'story'], [/^\/the-system/, 'system'], [/^\/lookbook/, 'lookbook'], [/^\/after-hours\/?$/, 'after'], [/^\/after-hours/, 'members'], [/^\/help/, 'help'], [/^\/(cart|checkout|order|track|account)/, 'bag']];
export const readingView = (path: string) => READING.find(([match]) => match.test(path))?.[1] ?? 'page';

export const ROOM_VIEWS: Record<string, View> = {
  door: { at: [0, 1.6, 7.3], look: [0, 1.75, -1.2], fov: 38, span: 3.4 },
  arrival: { at: [0, 1.55, 5.4], look: [0, 1.86, -1.2], fov: 38, span: 3.3, narrow: { span: 2.5, at: [0, 1.5, 6.4], look: [0, 1.7, -1.2], lift: .08 } },
  sculpture: { at: [-1.5, 1.45, 2.75], look: [.1, 1.98, -1.2], fov: 38, span: 2.9, shift: -.13, narrow: { at: [-1.1, 1.45, 3.7], look: [.05, 1.8, -1.2], span: 2.7, shift: 0, lift: .16 } },
  // Far enough back that the arches stand whole between the heading and the bar.
  wardrobe: { at: [0, 1.53, -4.12], look: [0, 1.65, -9.28], fov: 36, span: 1.35, narrow: { at: [0, 1.5, -4.95], look: [0, 1.60, -9.28], span: 1.12, lift: .05 } },
  shelf: { at: [-1.2, 1.45, 1.4], look: [4.2, 1.5, 2.7], fov: 36, span: 2.2, dim: .75, soft: .25 },
  portal: { at: [-.7, 1.5, -3.6], look: [-4.6, 1.66, -4.2], fov: 38, span: 2.3, shift: .16, narrow: { shift: 0, lift: .1, span: 1.9 } },
  quiet: { at: [1.2, 1.35, 4.8], look: [-2.2, 1.7, -2.4], fov: 34, span: 3, drift: .5, dim: .55, soft: .9 },
};

/** Views of the shirt in the fitting alcove. The visitor stands at x = 1.5 and looks along +X. */
export const FITTING_VIEWS: Record<string, View> = {
  product: { at: [2.22, 1.48, -4.2], look: [4.35, 1.355, -4.2], fov: 33, span: 1.0, shift: -.185, lift: .02, narrow: { at: [1.78, 1.50, -4.2], span: .88, shift: 0, lift: .13 } },
  'product-print': { at: [2.94, 1.46, -4.06], look: [4.35, 1.44, -4.2], fov: 30, span: .6, shift: -.19, narrow: { span: .5, shift: 0, lift: .14 } },
  'product-cloth': { at: [3.60, 1.09, -4.20], look: [4.36, 1.165, -4.07], fov: 30, span: .26, shift: -.2, drift: .5, narrow: { at: [3.58, 1.10, -4.44], look: [4.36, 1.17, -4.30], span: .2, shift: 0, lift: .16 } },
  'product-back': { at: [2.24, 1.48, -4.3], look: [4.35, 1.40, -4.2], fov: 32, span: .98, shift: .19, narrow: { at: [1.86, 1.5, -4.3], span: .86, shift: 0, lift: .13 } },
};
export const viewsOf = (place: Place): Record<string, View> => place === 'hall' ? HALL_VIEWS : { ...ROOM_VIEWS, ...FITTING_VIEWS };
