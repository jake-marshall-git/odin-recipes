const UNICODE_FRACTIONS: Record<string, string> = {
  '½': '1/2',
  '⅓': '1/3',
  '⅔': '2/3',
  '¼': '1/4',
  '¾': '3/4',
  '⅕': '1/5',
  '⅖': '2/5',
  '⅗': '3/5',
  '⅘': '4/5',
  '⅙': '1/6',
  '⅚': '5/6',
  '⅛': '1/8',
  '⅜': '3/8',
  '⅝': '5/8',
  '⅞': '7/8',
};

const CULINARY_FRACTIONS: Array<[number, string]> = [
  [1 / 8, '1/8'],
  [1 / 4, '1/4'],
  [1 / 3, '1/3'],
  [3 / 8, '3/8'],
  [1 / 2, '1/2'],
  [5 / 8, '5/8'],
  [2 / 3, '2/3'],
  [3 / 4, '3/4'],
  [7 / 8, '7/8'],
];

function normalizeUnicodeFractions(input: string): string {
  let out = input;
  for (const [glyph, ascii] of Object.entries(UNICODE_FRACTIONS)) {
    // Handle cases like "1½" -> "1 1/2"
    out = out.replace(new RegExp(`(\\d)${glyph}`, 'g'), `$1 ${ascii}`);
    out = out.replace(new RegExp(glyph, 'g'), ascii);
  }
  return out;
}

export function parseQuantityToken(token: string): number | null {
  const cleaned = normalizeUnicodeFractions(token).trim();
  if (!cleaned) return null;

  // Mixed fraction e.g. "2 1/2"
  const mixed = cleaned.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) {
    const whole = Number(mixed[1]);
    const num = Number(mixed[2]);
    const den = Number(mixed[3]);
    if (den > 0) return whole + num / den;
  }

  // Simple fraction e.g. "1/2"
  const frac = cleaned.match(/^(\d+)\/(\d+)$/);
  if (frac) {
    const num = Number(frac[1]);
    const den = Number(frac[2]);
    if (den > 0) return num / den;
  }

  // Integer or decimal e.g. "2" or "3.5"
  if (/^\d+(?:\.\d+)?$/.test(cleaned)) {
    const val = Number(cleaned);
    return Number.isFinite(val) ? val : null;
  }

  return null;
}

export function formatScaledQuantity(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0';

  const whole = Math.floor(value + 1e-9);
  const remainder = value - whole;

  if (remainder < 0.03) {
    return String(Math.max(whole, 0));
  }
  if (remainder > 0.97) {
    return String(whole + 1);
  }

  for (const [target, label] of CULINARY_FRACTIONS) {
    if (Math.abs(remainder - target) <= 0.035) {
      return whole > 0 ? `${whole} ${label}` : label;
    }
  }

  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(2).replace(/\.?0+$/, '');
}

const QTY_TOKEN_PATTERN =
  '(?:\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d+(?:\\.\\d+)?)';

const RANGE_OR_SINGLE_REGEX = new RegExp(
  `^(\\s*(?:approx\\.?\\s+|about\\s+)?)(${QTY_TOKEN_PATTERN})(?:(\\s*(?:-|–|to)\\s*)(${QTY_TOKEN_PATTERN}))?(?=\\s|$|[a-zA-Z])`,
  'i',
);

const PAREN_CONVERSION_REGEX = new RegExp(
  `\\((${QTY_TOKEN_PATTERN})(?:(\\s*(?:-|–|to)\\s*)(${QTY_TOKEN_PATTERN}))?(\\s*(?:cups?|tbsp|tablespoons?|tsp|teaspoons?|oz|ounces?|lbs?|pounds?|g|grams?|kg|ml|liters?|l|cloves?|large|medium|small|cans?|packets?)[^)]*)\\)`,
  'gi',
);

export function scaleIngredientLine(line: string, factor: number): string {
  if (Math.abs(factor - 1) < 0.001) return line;

  let normalized = normalizeUnicodeFractions(line);

  // Scale leading quantity or range (e.g. "1/2 cup...", "2 1/2 tbsp...", "2-3 cloves...", "1 28 oz can...")
  const leadingMatch = normalized.match(RANGE_OR_SINGLE_REGEX);
  if (leadingMatch) {
    const [fullMatch, prefix, firstToken, connector, secondToken] = leadingMatch;
    const firstVal = parseQuantityToken(firstToken);
    if (firstVal !== null) {
      let scaledPart = formatScaledQuantity(firstVal * factor);
      if (connector && secondToken) {
        const secondVal = parseQuantityToken(secondToken);
        if (secondVal !== null) {
          scaledPart += `${connector}${formatScaledQuantity(secondVal * factor)}`;
        } else {
          scaledPart += `${connector}${secondToken}`;
        }
      }
      normalized = `${prefix}${scaledPart}${normalized.slice(fullMatch.length)}`;
    }
  }

  // Also scale parenthetical culinary equivalents like "(3.5 cups)" or "(2 large carrots shredded)"
  normalized = normalized.replace(
    PAREN_CONVERSION_REGEX,
    (match, firstToken: string, connector: string | undefined, secondToken: string | undefined, rest: string) => {
      const firstVal = parseQuantityToken(firstToken);
      if (firstVal === null) return match;
      let scaled = formatScaledQuantity(firstVal * factor);
      if (connector && secondToken) {
        const secondVal = parseQuantityToken(secondToken);
        if (secondVal !== null) {
          scaled += `${connector}${formatScaledQuantity(secondVal * factor)}`;
        } else {
          scaled += `${connector}${secondToken}`;
        }
      }
      return `(${scaled}${rest})`;
    },
  );

  return normalized;
}

export function scaleServingsLabel(servings: string, factor: number): string {
  const trimmed = servings.trim();
  if (!trimmed) return `${formatScaledQuantity(factor)}x`;
  if (Math.abs(factor - 1) < 0.001) return trimmed;

  const normalized = normalizeUnicodeFractions(trimmed);
  const match = normalized.match(
    new RegExp(`^(${QTY_TOKEN_PATTERN})(?:(\\s*(?:-|–|to)\\s*)(${QTY_TOKEN_PATTERN}))?(.*)$`, 'i'),
  );
  if (!match) {
    return `${trimmed} (${formatScaledQuantity(factor)}x)`;
  }

  const [, firstToken, connector, secondToken, suffix] = match;
  const firstVal = parseQuantityToken(firstToken);
  if (firstVal === null) {
    return `${trimmed} (${formatScaledQuantity(factor)}x)`;
  }

  let scaled = formatScaledQuantity(firstVal * factor);
  if (connector && secondToken) {
    const secondVal = parseQuantityToken(secondToken);
    scaled += secondVal !== null
      ? `${connector}${formatScaledQuantity(secondVal * factor)}`
      : `${connector}${secondToken}`;
  }

  return `${scaled}${suffix}`;
}
