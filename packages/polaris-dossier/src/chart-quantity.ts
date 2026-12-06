/** Exact chart quantities on the wire and in each projection (REQ-polaris-generation-034 v2.92). */
declare const quantityBrand: unique symbol;
export type ChartQuantity = string & { readonly [quantityBrand]: true };

const INTEGER_DIGITS = 12;
const FRACTION_DIGITS = 18;
const SCALE = 10n ** BigInt(FRACTION_DIGITS);
const LIMIT = (10n ** BigInt(INTEGER_DIGITS)) * SCALE;
const INTEGER_PART = '0|[1-9][0-9]{0,11}';
const END = '(?![\\s\\S])';
export const CHART_QUANTITY_PATTERN = '^(?:0|-?(?:[1-9][0-9]{0,11}(?:\\.[0-9]{0,17}[1-9])?|0\\.[0-9]{0,17}[1-9]))' + END;
export const CHART_QUANTITY_MAX_LENGTH = 1 + INTEGER_DIGITS + 1 + FRACTION_DIGITS;

const CANONICAL = new RegExp(CHART_QUANTITY_PATTERN, 'u');
const LITERAL_INTEGER = new RegExp('^(?:' + INTEGER_PART + ')' + END, 'u');
const LITERAL_DECIMAL = new RegExp('^(?:' + INTEGER_PART + ')(?:\\.[0-9]{1,18})?' + END, 'u');

export function chartQuantity(value: unknown): ChartQuantity | undefined {
  return typeof value === 'string' && CANONICAL.test(value) ? value as ChartQuantity : undefined;
}

export function chartLiteral(value: string, fractional: boolean): ChartQuantity | undefined {
  if (fractional) {
    if (!LITERAL_DECIMAL.test(value)) return undefined;
    const point = value.indexOf('.');
    if (point !== -1) value = value.replace(/0+$/u, '').replace(/\.$/u, '');
  } else if (!LITERAL_INTEGER.test(value)) return undefined;
  return chartQuantity(value);
}

export function chartCoefficient(amount: ChartQuantity): bigint {
  const negative = amount.startsWith('-');
  const [integral, fractional = ''] = (negative ? amount.slice(1) : amount).split('.');
  const coefficient = BigInt(integral!) * SCALE + BigInt(fractional.padEnd(FRACTION_DIGITS, '0'));
  return negative ? -coefficient : coefficient;
}

export function quantityFromCoefficient(coefficient: bigint): ChartQuantity | undefined {
  if (coefficient <= -LIMIT || coefficient >= LIMIT) return undefined;
  const absolute = coefficient < 0n ? -coefficient : coefficient;
  const fractional = (absolute % SCALE).toString().padStart(FRACTION_DIGITS, '0').replace(/0+$/u, '');
  return chartQuantity((coefficient < 0n ? '-' : '') + (absolute / SCALE).toString() + (fractional ? '.' + fractional : ''));
}
