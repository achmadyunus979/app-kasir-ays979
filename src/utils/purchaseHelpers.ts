import type { Product, PurchaseOrderItem } from '../types/pos';

/**
 * Updates a product's stock, costPrice, and optionally sellPrice (plus base unit option)
 * when a Purchase Order item is received/saved.
 */
export function applyPurchaseOrderItemToProduct(
  product: Product,
  item: PurchaseOrderItem
): Product {
  const nextStock = product.stock + item.quantity;
  const hasNewSellPrice =
    typeof item.sellPrice === 'number' &&
    Number.isFinite(item.sellPrice) &&
    item.sellPrice >= 0;
  const nextSellPrice = hasNewSellPrice ? Math.round(item.sellPrice as number) : product.sellPrice;

  const nextUnits = hasNewSellPrice
    ? product.units.length > 0
      ? product.units.map((u, idx) =>
          idx === 0 || u.multiplier === 1 ? { ...u, sellPrice: nextSellPrice } : u
        )
      : [{ unitName: product.baseUnit, multiplier: 1, sellPrice: nextSellPrice }]
    : product.units;

  return {
    ...product,
    stock: nextStock,
    costPrice: item.costPrice,
    sellPrice: nextSellPrice,
    units: nextUnits,
  };
}
