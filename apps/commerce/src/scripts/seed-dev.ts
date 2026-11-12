import 'reflect-metadata';
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import {
  bootstrapWorker,
  AssetService,
  ChannelService,
  CountryService,
  CustomerService,
  CurrencyCode,
  LanguageCode,
  ProductService,
  ProductOptionGroupService,
  ProductOptionService,
  ProductVariantService,
  PaymentMethodService,
  ShippingMethodService,
  RequestContextService,
  SearchService,
  TaxCategoryService,
  TaxRateService,
  TransactionalConnection,
  User,
  ZoneService,
} from '@vendure/core';
import { assertLocalDevelopment, commerceDirectory, readEnvironment } from '../environment';
import { config } from '../vendure-config';
import { LOCAL_PAYMENT_CODE, LOCAL_SHIPPING_CODE } from '../plugins/local-workflows/rules';
import { RAZORPAY_PAYMENT_CODE } from '../plugins/razorpay/constants';
import { seedDemoCommunity } from './seed-community';

type CatalogEntry = {
  id: string;
  realm: 'angels' | 'demons';
  title: string;
  slogan: string;
  description: string;
  frontCutout: string;
  backCutout: string;
};

const sizes = ['S', 'M', 'L', 'XL', 'XXL'];
const fixturePrice = 199900;
const fixtureStock = 10;

/**
 * Display names live in the catalog overlay (packages/catalog/pairs.json), never in catalog.json (which is pinned).
 * The seed writes them into Vendure's product and variant names so orders, emails and the Dashboard show the same
 * names as the storefront. A piece without an overlay entry keeps its original catalog title.
 */
async function readDisplayNames(): Promise<Map<string, string>> {
  const overlayPath = path.resolve(commerceDirectory, '../../packages/catalog/pairs.json');
  let raw: string;
  try { raw = await fs.readFile(overlayPath, 'utf8'); } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') { console.warn('packages/catalog/pairs.json not found: seeding the original catalog titles.'); return new Map(); }
    throw error;
  }
  const overlay = JSON.parse(raw) as { pieces?: Record<string, { displayName?: unknown }> };
  const names = new Map<string, string>();
  for (const [id, piece] of Object.entries(overlay.pieces ?? {})) {
    const name = piece?.displayName;
    if (typeof name !== 'string' || !name.trim() || name.length > 120 || /[\x00-\x1f\x7f]/.test(name)) throw new Error(`pairs.json: pieces.${id}.displayName must be 1-120 printable characters.`);
    names.set(id, name.trim());
  }
  return names;
}

function assetUrl(origin: string, relative: string): string {
  const normalized = relative.replaceAll('\\', '/').replace(/^\/+/, '');
  if (!normalized.startsWith('assets/') || normalized.includes('..')) {
    throw new Error('Catalog asset path must be a relative assets/ path.');
  }
  return `${origin}/legacy/${normalized}`;
}

async function main() {
  assertLocalDevelopment('Development fixture seed');
  const env = readEnvironment();
  const catalogPath = path.resolve(commerceDirectory, '../../packages/catalog/catalog.json');
  const catalog = JSON.parse(await fs.readFile(catalogPath, 'utf8')) as CatalogEntry[];
  if (!Array.isArray(catalog) || catalog.length !== 13 || new Set(catalog.map(item => item.id)).size !== 13) {
    throw new Error('Expected the original 13 unique catalog products. Seed stopped without writing product data.');
  }
  for (const item of catalog) {
    if (!/^[a-z0-9-]+$/.test(item.id) || !['angels', 'demons'].includes(item.realm) || !item.title || !item.description) {
      throw new Error('Catalog metadata is invalid.');
    }
    assetUrl(env.mediaOrigin, item.frontCutout);
    assetUrl(env.mediaOrigin, item.backCutout);
  }

  const displayNames = await readDisplayNames();
  const displayName = (entry: CatalogEntry) => displayNames.get(entry.id) ?? entry.title;

  const worker = await bootstrapWorker(config);
  try {
    const app = worker.app;
    const connection = app.get(TransactionalConnection);
    const admin = await connection.rawConnection.getRepository(User).findOneOrFail({
      where: { identifier: env.superadminUsername },
      relations: { roles: { channels: true } },
    });
    const contextService = app.get(RequestContextService);
    let ctx = await contextService.create({ apiType: 'admin', user: admin, languageCode: LanguageCode.en });
    const channelService = app.get(ChannelService);
    const countries = app.get(CountryService);
    const zones = app.get(ZoneService);
    const categories = app.get(TaxCategoryService);
    const rates = app.get(TaxRateService);

    let india = (await countries.findAll(ctx, { filter: { code: { eq: 'IN' } } })).items[0];
    if (!india) india = await countries.create(ctx, {
      code: 'IN', enabled: true, translations: [{ languageCode: LanguageCode.en, name: 'India' }],
    });
    let zone = (await zones.findAll(ctx)).items.find(item => item.name === 'LOCAL FIXTURE India');
    if (!zone) zone = await zones.create(ctx, { name: 'LOCAL FIXTURE India', memberIds: [india.id] });
    let category = (await categories.findAll(ctx)).items.find(item => item.name === 'LOCAL FIXTURE zero tax');
    if (!category) category = await categories.create(ctx, { name: 'LOCAL FIXTURE zero tax', isDefault: true });
    if (!(await rates.findAll(ctx)).items.some(item => item.name === 'LOCAL FIXTURE 0% — tax unconfigured')) {
      await rates.create(ctx, { name: 'LOCAL FIXTURE 0% — tax unconfigured', enabled: true, value: 0, categoryId: category.id, zoneId: zone.id });
    }
    const channel = await channelService.getDefaultChannel();
    const updatedChannel = await channelService.update(ctx, {
      id: channel.id,
      defaultCurrencyCode: CurrencyCode.INR,
      availableCurrencyCodes: [CurrencyCode.INR],
      defaultLanguageCode: LanguageCode.en,
      availableLanguageCodes: [LanguageCode.en],
      pricesIncludeTax: true,
      defaultTaxZoneId: zone.id,
      defaultShippingZoneId: zone.id,
    });
    if ('errorCode' in updatedChannel) throw new Error(`Channel setup failed: ${updatedChannel.errorCode}`);
    ctx = await contextService.create({ apiType: 'admin', user: admin, languageCode: LanguageCode.en, currencyCode: CurrencyCode.INR });

    const paymentMethods = app.get(PaymentMethodService);
    if (!(await paymentMethods.findAll(ctx)).items.some(method => method.code === LOCAL_PAYMENT_CODE)) {
      await paymentMethods.create(ctx, {
        code: LOCAL_PAYMENT_CODE, enabled: true, handler: { code: LOCAL_PAYMENT_CODE, arguments: [] },
        translations: [{ languageCode: LanguageCode.en, name: 'Local payment simulator', description: 'LOCAL TEST ONLY — no card details or real money.' }],
      });
    }
    // Razorpay (test mode or the local mock) exists as a method in every mode but is only enabled outside simulator
    // mode, so eligiblePaymentMethods stays simulator-only by default. Re-run the seed after changing PAYMENT_MODE.
    const razorpayEnabled = env.paymentMode !== 'simulator';
    const razorpayMethod = (await paymentMethods.findAll(ctx)).items.find(method => method.code === RAZORPAY_PAYMENT_CODE);
    if (!razorpayMethod) {
      await paymentMethods.create(ctx, {
        code: RAZORPAY_PAYMENT_CODE, enabled: razorpayEnabled, handler: { code: RAZORPAY_PAYMENT_CODE, arguments: [] },
        translations: [{ languageCode: LanguageCode.en, name: 'Razorpay (test mode or local mock)', description: 'TEST ONLY — Razorpay test mode or the local mock gateway. No real money.' }],
      });
    } else if (razorpayMethod.enabled !== razorpayEnabled) {
      await paymentMethods.update(ctx, { id: razorpayMethod.id, enabled: razorpayEnabled });
    }
    const shippingMethods = app.get(ShippingMethodService);
    if (!(await shippingMethods.findAll(ctx)).items.some(method => method.code === LOCAL_SHIPPING_CODE)) {
      await shippingMethods.create(ctx, {
        code: LOCAL_SHIPPING_CODE,
        fulfillmentHandler: 'manual-fulfillment',
        checker: { code: 'local-india-shipping', arguments: [] },
        calculator: { code: 'default-shipping-calculator', arguments: [{ name: 'rate', value: '5000' }, { name: 'includesTax', value: 'include' }, { name: 'taxRate', value: '0' }] },
        translations: [{ languageCode: LanguageCode.en, name: 'Local test shipping — INR 50', description: 'Fixture shipping charge only. No carrier service is booked.' }],
      });
    }

    const products = app.get(ProductService);
    const assets = app.get(AssetService);
    const groups = app.get(ProductOptionGroupService);
    const options = app.get(ProductOptionService);
    const variants = app.get(ProductVariantService);
    let createdProducts = 0;
    let createdVariants = 0;
    for (const entry of catalog) {
      let product = await products.findOneBySlug(ctx, entry.id, ['optionGroups', 'optionGroups.options']);
      const productData = {
        enabled: true,
        translations: [{ languageCode: LanguageCode.en, name: displayName(entry), slug: entry.id, description: entry.description }],
        customFields: {
          legacyId: entry.id, realm: entry.realm, slogan: entry.slogan,
          frontCutout: assetUrl(env.mediaOrigin, entry.frontCutout),
          backCutout: assetUrl(env.mediaOrigin, entry.backCutout),
          fixtureOnly: true,
        },
      };
      if (product) {
        product = await products.update(ctx, { id: product.id, ...productData });
      } else {
        product = await products.create(ctx, productData);
        createdProducts++;
      }
      const productAssetIds: Array<string | number> = [];
      for (const relativePath of [entry.frontCutout, entry.backCutout]) {
        const filename = path.basename(relativePath);
        let asset = (await assets.findAll(ctx, { filter: { name: { eq: filename } } })).items[0];
        if (!asset) {
          const originalPath = path.resolve(commerceDirectory, '../../dist', relativePath);
          const imported = await assets.createFromFileStream(createReadStream(originalPath), ctx);
          if ('errorCode' in imported) throw new Error(`Unable to import approved cutout: ${filename}`);
          asset = imported;
        }
        productAssetIds.push(asset.id);
      }
      await products.update(ctx, { id: product.id, assetIds: productAssetIds, featuredAssetId: productAssetIds[0] });
      let group = (await groups.findAll(ctx, { filter: { code: { eq: `${entry.id}-size` } } }, ['options'])).items[0];
      if (!group) group = await groups.create(ctx, {
        code: `${entry.id}-size`, translations: [{ languageCode: LanguageCode.en, name: 'Size' }],
      });
      const sizeOptions = (await options.findAll(ctx, undefined, group.id)).items;
      for (const size of sizes) {
        if (!sizeOptions.some(option => option.code === size.toLowerCase())) {
          sizeOptions.push(await options.create(ctx, group, {
            code: size.toLowerCase(), translations: [{ languageCode: LanguageCode.en, name: size }],
          }));
        }
      }
      const withGroups = await products.findOne(ctx, product.id, ['optionGroups']);
      if (!withGroups?.optionGroups.some(existing => existing.id === group.id)) {
        await products.addOptionGroupToProduct(ctx, product.id, group.id);
      }
      const currentVariants = (await variants.getVariantsByProductId(ctx, product.id)).items;
      for (const size of sizes) {
        const sku = `AD-LOCAL-${entry.id.toUpperCase()}-${size}`;
        const variantName = `${displayName(entry)} — ${size}`;
        const existingVariant = currentVariants.find(variant => variant.sku === sku);
        if (existingVariant) {
          // Only the name is touched: prices, stock and everything else on an existing variant are preserved.
          if (existingVariant.name !== variantName) await variants.update(ctx, [{ id: existingVariant.id, translations: [{ languageCode: LanguageCode.en, name: variantName }] }]);
          continue;
        }
        const sizeOption = sizeOptions.find(option => option.code === size.toLowerCase());
        if (!sizeOption) throw new Error(`Missing seeded size ${size}`);
        await variants.create(ctx, [{
          productId: product.id, enabled: true, sku, price: fixturePrice, stockOnHand: fixtureStock,
          taxCategoryId: category.id, optionIds: [sizeOption.id],
          translations: [{ languageCode: LanguageCode.en, name: variantName }],
        }]);
        createdVariants++;
      }
    }
    await app.get(SearchService).reindex(ctx);
    const community = await seedDemoCommunity(app.get(TransactionalConnection), ctx, app.get(CustomerService));
    console.info(community);
    console.info(`LOCAL FIXTURES seeded: ${createdProducts} new products, ${createdVariants} new variants. Existing SKU prices/stock preserved. New variants: INR 1,999.00, stock 10, zero test tax. Local-only payment simulator (and Razorpay test/mock method, enabled only outside simulator mode) and INR 50 manual test shipping configured. Product and variant names come from packages/catalog/pairs.json display names. No external money or carrier operation. Start the worker to process search indexing.`);
  } finally {
    await worker.app.close();
  }
}

main().catch(error => {
  console.error('Development seed failed:', error instanceof Error ? error.message : 'Unknown error');
  process.exitCode = 1;
});
