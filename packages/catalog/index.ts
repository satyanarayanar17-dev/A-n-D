import source from './catalog.json';

export type Realm = 'angels' | 'demons';
export interface CatalogProduct {
  id: string;
  realm: Realm;
  label: string;
  title: string;
  slogan: string;
  description: string;
  base: string;
  extension: string;
  type: string;
  frontCutout: string;
  backCutout: string;
}

/** Approved artwork metadata. Prices and inventory belong to the commerce API. */
export const catalog = source as CatalogProduct[];
