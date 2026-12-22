export interface ZakatInput {
  cash: number;
  goldGrams: number;
  silverGrams: number;
  investments: number;
  businessInventory: number;
  crypto: number;
  receivables: number;
  debts: number;
  goldPricePerGram: number;
  silverPricePerGram: number;
  nisabBasis: 'silver' | 'gold';
  madhhab: 'hanafi' | 'shafii' | 'maliki' | 'hanbali';
}

export interface ZakatResult {
  totalAssets: number;
  deductibleDebts: number;
  netZakatableWealth: number;
  nisabThreshold: number;
  nisabGrams: number;
  isZakatDue: boolean;
  zakatPayable: number;
  formulaSteps: string[];
  madhhabNote: string;
}

export const GOLD_NISAB_GRAMS = 87.48;
export const SILVER_NISAB_GRAMS = 612.36;

export function calculateZakat(input: ZakatInput): ZakatResult {
  const safe = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0);

  const goldValue = safe(input.goldGrams) * safe(input.goldPricePerGram);
  const silverValue = safe(input.silverGrams) * safe(input.silverPricePerGram);
  const totalAssets =
    safe(input.cash) +
    goldValue +
    silverValue +
    safe(input.investments) +
    safe(input.businessInventory) +
    safe(input.crypto) +
    safe(input.receivables);

  const deductibleDebts = safe(input.debts);
  const netZakatableWealth = Math.max(0, totalAssets - deductibleDebts);

  const nisabGrams = input.nisabBasis === 'gold' ? GOLD_NISAB_GRAMS : SILVER_NISAB_GRAMS;
  const unitPrice = input.nisabBasis === 'gold' ? safe(input.goldPricePerGram) : safe(input.silverPricePerGram);
  const nisabThreshold = Number((nisabGrams * unitPrice).toFixed(2));
  const isZakatDue = netZakatableWealth >= nisabThreshold && nisabThreshold > 0;
  const zakatPayable = isZakatDue ? Number((netZakatableWealth * 0.025).toFixed(2)) : 0;

  const formulaSteps = [
    `Gold Value: ${safe(input.goldGrams)}g × ${safe(input.goldPricePerGram).toFixed(2)} = ${goldValue.toFixed(2)}`,
    `Silver Value: ${safe(input.silverGrams)}g × ${safe(input.silverPricePerGram).toFixed(2)} = ${silverValue.toFixed(2)}`,
    `Total Zakatable Assets = ${totalAssets.toFixed(2)}`,
    `Less Immediate Deductible Debts (−${deductibleDebts.toFixed(2)}) = ${netZakatableWealth.toFixed(2)}`,
    `Nisab Threshold (${input.nisabBasis === 'gold' ? '87.48g Gold' : '612.36g Silver'}) = ${nisabThreshold.toFixed(2)}`,
    isZakatDue
      ? `Net ≥ Nisab → ${netZakatableWealth.toFixed(2)} × 2.5% = ${zakatPayable.toFixed(2)}`
      : `Net < Nisab → Zakat due is 0.00 this lunar year`,
  ];

  const madhhabNotes: Record<ZakatInput['madhhab'], string> = {
    hanafi: 'Hanafi school typically uses the lower Silver Nisab (more generous to the poor) and includes worn gold/silver jewelry.',
    shafii: 'Shafi’i school often exempts ordinary personal-use jewelry and commonly references the Gold Nisab.',
    maliki: 'Maliki school exempts ordinary personal jewelry and deducts immediate debts when evaluating Nisab.',
    hanbali: 'Hanbali school exempts ordinary personal jewelry and deducts debts reducing wealth below Nisab.',
  };

  return {
    totalAssets: Number(totalAssets.toFixed(2)),
    deductibleDebts: Number(deductibleDebts.toFixed(2)),
    netZakatableWealth: Number(netZakatableWealth.toFixed(2)),
    nisabThreshold,
    nisabGrams,
    isZakatDue,
    zakatPayable,
    formulaSteps,
    madhhabNote: madhhabNotes[input.madhhab],
  };
}
