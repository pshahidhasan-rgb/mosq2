export interface OfflineAdditiveEntry {
  code: string;
  name: string;
  status: 'HALAL' | 'DOUBTFUL' | 'HARAM';
  reason: string;
}

export const OFFLINE_ADDITIVES: OfflineAdditiveEntry[] = [
  { code: 'E120', name: 'Carmine / Cochineal', status: 'HARAM', reason: 'Red pigment extracted from crushed scale insects.' },
  { code: 'E441', name: 'Gelatin / Gelatine', status: 'DOUBTFUL', reason: 'Animal collagen (often pork/non-halal beef). Safe only if Halal/fish/plant-certified.' },
  { code: 'E471', name: 'Mono- and Diglycerides', status: 'DOUBTFUL', reason: 'Emulsifier from plant oil OR animal fat. Check vegetarian/halal mark.' },
  { code: 'E472', name: 'Esters of Mono-/Diglycerides', status: 'DOUBTFUL', reason: 'Animal or plant fatty-acid source.' },
  { code: 'E542', name: 'Edible Bone Phosphate', status: 'HARAM', reason: 'Made from steamed animal bones (non-halal unless certified).' },
  { code: 'E627', name: 'Disodium Guanylate', status: 'DOUBTFUL', reason: 'Savory flavor enhancer — may be meat- or yeast-derived.' },
  { code: 'E631', name: 'Disodium Inosinate', status: 'DOUBTFUL', reason: 'Savory flavor enhancer — often pork/meat-derived unless vegetarian.' },
  { code: 'E635', name: 'Disodium Ribonucleotides', status: 'DOUBTFUL', reason: 'Blend of E627 + E631; check plant/microbial source.' },
  { code: 'E904', name: 'Shellac / Confectioner’s Glaze', status: 'DOUBTFUL', reason: 'Insect secretion coating used on shiny candies & apples.' },
  { code: 'E920', name: 'L-Cysteine', status: 'DOUBTFUL', reason: 'Bread dough conditioner — may derive from feathers, hair, or bristles.' },
  { code: 'E422', name: 'Glycerol / Glycerin', status: 'DOUBTFUL', reason: 'Can be vegetable oil or animal fat.' },
  { code: 'E1510', name: 'Ethanol / Ethyl Alcohol', status: 'HARAM', reason: 'Added intoxicating alcohol solvent.' },
  { code: 'E322', name: 'Soy / Sunflower Lecithin', status: 'HALAL', reason: 'Plant-based emulsifier (commonly soy or sunflower).' },
  { code: 'E406', name: 'Agar-Agar', status: 'HALAL', reason: 'Seaweed-based plant alternative to gelatin.' },
  { code: 'E415', name: 'Xanthan Gum', status: 'HALAL', reason: 'Microbial/plant thickener.' },
  { code: 'E440', name: 'Pectin', status: 'HALAL', reason: 'Fruit-derived gelling agent (apples/citrus).' },
  { code: 'E330', name: 'Citric Acid', status: 'HALAL', reason: 'Natural organic acid.' },
  { code: 'E300', name: 'Ascorbic Acid (Vitamin C)', status: 'HALAL', reason: 'Antioxidant vitamin.' },
  { code: 'E500', name: 'Sodium Bicarbonate', status: 'HALAL', reason: 'Baking soda (mineral).' },
];

export function filterOfflineAdditives(query: string): OfflineAdditiveEntry[] {
  const q = (query || '').trim().toLowerCase();
  if (!q) return OFFLINE_ADDITIVES;
  return OFFLINE_ADDITIVES.filter(
    (item) =>
      item.code.toLowerCase().includes(q) ||
      item.name.toLowerCase().includes(q) ||
      item.status.toLowerCase().includes(q)
  );
}
