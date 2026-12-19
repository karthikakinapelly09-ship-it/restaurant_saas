import { Prisma } from '@prisma/client';
import { AppError } from '../../utils/appError.js';

export interface OrderPriceCalculationLineInput {
  menuItemId: string;
  itemName: string;
  unitPrice: Prisma.Decimal;
  quantity: number;
  specialInstructions?: string | null;
}

export interface OrderTaxAndChargeSettings {
  taxEnabled: boolean;
  taxPercentage: Prisma.Decimal | null;
  serviceChargeEnabled: boolean;
  serviceChargePercentage: Prisma.Decimal | null;
}

export interface CalculatedOrderLine {
  menuItemId: string;
  quantity: number;
  itemName: string;
  unitPrice: Prisma.Decimal;
  totalPrice: Prisma.Decimal;
  specialInstructions: string | null;
}

export interface CalculatedOrderFinancials {
  preparedLines: CalculatedOrderLine[];
  subtotal: Prisma.Decimal;
  taxAmount: Prisma.Decimal;
  serviceCharge: Prisma.Decimal;
  discountAmount: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
}

const HUNDRED = new Prisma.Decimal(100);
const ZERO = new Prisma.Decimal(0);

function roundCurrency(value: Prisma.Decimal): Prisma.Decimal {
  return value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

/**
 * Computes authoritative line totals, subtotal, tax, service charge, and final total
 * using fixed-precision Decimal math with explicit ROUND_HALF_UP rounding.
 */
export function calculateOrderFinancials(
  lines: OrderPriceCalculationLineInput[],
  settings: OrderTaxAndChargeSettings | null,
): CalculatedOrderFinancials {
  if (lines.length === 0) {
    throw new AppError('Order must contain at least one item', 400, 'VALIDATION_ERROR');
  }

  let subtotal = ZERO;
  const preparedLines: CalculatedOrderLine[] = lines.map((line) => {
    if (!Number.isInteger(line.quantity) || line.quantity < 1) {
      throw new AppError('Order item quantity must be a positive integer', 400, 'VALIDATION_ERROR');
    }
    if (line.unitPrice.isNegative()) {
      throw new AppError('Menu item price cannot be negative', 400, 'VALIDATION_ERROR');
    }

    const unitPrice = roundCurrency(line.unitPrice);
    const totalPrice = roundCurrency(unitPrice.mul(line.quantity));
    subtotal = roundCurrency(subtotal.plus(totalPrice));

    return {
      menuItemId: line.menuItemId,
      quantity: line.quantity,
      itemName: line.itemName,
      unitPrice,
      totalPrice,
      specialInstructions: line.specialInstructions ?? null,
    };
  });

  const taxAmount =
    settings?.taxEnabled && settings.taxPercentage !== null
      ? roundCurrency(subtotal.mul(settings.taxPercentage).div(HUNDRED))
      : ZERO;

  const serviceCharge =
    settings?.serviceChargeEnabled && settings.serviceChargePercentage !== null
      ? roundCurrency(subtotal.mul(settings.serviceChargePercentage).div(HUNDRED))
      : ZERO;

  const discountAmount = ZERO;
  const totalAmount = roundCurrency(
    subtotal.plus(taxAmount).plus(serviceCharge).minus(discountAmount),
  );

  return {
    preparedLines,
    subtotal,
    taxAmount,
    serviceCharge,
    discountAmount,
    totalAmount,
  };
}
