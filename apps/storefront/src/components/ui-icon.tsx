export function UiIcon({ name }: { name: 'search' | 'user' | 'bag' | 'menu' | 'close' | 'eye' | 'eyeClosed' | 'arrow' }) {
  return <span className={`ui-icon ui-icon-${name}`} aria-hidden="true" />;
}
