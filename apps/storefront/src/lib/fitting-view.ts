/** The four ways to look at a garment in the fitting alcove, kept in the address as ?view=. */
export type FittingView = 'front' | 'back' | 'print' | 'cloth';
export const FITTING_VIEWS: readonly { id: FittingView; label: string }[] = [
  { id: 'front', label: 'Front' }, { id: 'back', label: 'Back' }, { id: 'print', label: 'Print' }, { id: 'cloth', label: 'Cloth' },
];

/** Links shared before the house was built used other names for the same views. */
export function normalizeFittingView(value: string | null | undefined): FittingView {
  if (value === 'back' || value === 'print' || value === 'cloth') return value;
  if (value === 'artwork') return 'print';
  if (value === 'texture') return 'cloth';
  return 'front';
}
