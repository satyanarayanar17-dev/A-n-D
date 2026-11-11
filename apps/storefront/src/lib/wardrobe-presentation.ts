/** Shared world/canvas geometry for the model, its poster and its accessible hit area. */
export const WARDROBE_SPAN = 6.4;
export const GARMENT_HOOK = 1.34;
export const GARMENT_RAIL_Y = 1.22;

export function wardrobeSlotPixels(width: number, height: number) {
  const unitsPerPixel = WARDROBE_SPAN / Math.max(height, 1);
  const mobileFit = Math.min(1, width * unitsPerPixel / 3.75);
  return (width < 760 ? 1.10 * mobileFit : 1.45) / unitsPerPixel;
}

export type WardrobePresentationInput = {
  width: number; height: number; offset: number; previewOffset?: number;
  preview?: boolean; focused?: boolean; selected?: boolean; standalone?: boolean;
  view?: '3d' | 'front' | 'back' | 'texture'; rotation?: number; dragOffset?: number;
  garmentWidth?: number;
};

export function wardrobePresentation(input: WardrobePresentationInput) {
  const { width, height, offset, focused = false, selected = false, standalone = false } = input;
  const narrow = width < 760;
  const span = standalone ? 4.6 : WARDROBE_SPAN;
  const unitsPerPixel = span / Math.max(height, 1);
  const worldWidth = width * unitsPerPixel;
  const garmentWidth = input.garmentWidth ?? 2.55;
  // Keep three garments legible even on a tall, narrow phone: vertical canvas
  // growth must not push the two neighbouring hangers beyond the screen edges.
  const mobileFit = Math.min(1, worldWidth / 3.75);
  const spacing = wardrobeSlotPixels(width, height) * unitsPerPixel;
  const previewOffset = input.previewOffset ?? 0;
  const gap = Math.sign(offset - previewOffset) * (narrow ? .13 * mobileFit : .25);
  const railX = (offset + (input.dragOffset ?? 0)) * spacing + gap;
  const focus = focused && selected;
  let scale = standalone ? 1.55 : focus ? (narrow ? 1.48 : 1.85) : narrow ? .94 * mobileFit : 1.20;
  if (focus) scale = Math.min(scale, worldWidth * (narrow || standalone ? .88 : .50) / garmentWidth);
  const x = standalone ? 0 : focus ? (narrow ? 0 : worldWidth * -.22) : railX;
  const y = standalone ? -.03 : focus ? (narrow ? .384 : 0) : GARMENT_RAIL_Y + .010 * x * x - GARMENT_HOOK * scale;
  const preview = input.preview ?? selected;
  const turn = standalone || focus || preview
    ? ((input.view === 'back' && selected ? Math.PI : 0) + (selected ? (input.rotation ?? 0) * Math.PI / 180 : 0))
    : 1.20 + Math.max(-.12, Math.min(.12, offset * -.025));
  return {
    x, y, z: standalone || focus ? .9 : preview ? .28 : -.05 * Math.abs(offset), scale, turn,
    tilt: focused || standalone ? 0 : Math.max(-.10, Math.min(.10, (input.dragOffset ?? 0) * -.09)),
    opacity: focused && !selected ? 0 : 1,
    left: width / 2 + x / unitsPerPixel,
    top: height / 2 - y / unitsPerPixel,
    fullWidth: garmentWidth * scale / unitsPerPixel,
    width: Math.max(44, (Math.abs(Math.cos(turn)) * garmentWidth + Math.abs(Math.sin(turn)) * .40) * scale / unitsPerPixel),
    height: 2 * scale / unitsPerPixel,
    hookTop: height / 2 - (y + GARMENT_HOOK * scale) / unitsPerPixel,
  };
}
