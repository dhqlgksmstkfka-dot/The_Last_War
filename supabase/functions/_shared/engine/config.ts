export const CONFIG = {
  rulesVersion: '0.3',
  firstTurn: 'allies',
  initial: { ras: 40, attackChips: 10, defenseChips: 10, attackSoldiers: 3, defenseSoldiers: 3 },
  income: { base: 1, normal: 1, high: 2 },
  maxRas: 65,
  chip: { price: 2, value: 1, maxPerPurchase: 5 },
  soldier: {
    price: 3,
    bonus: 2,
    maxPerTerritory: 3,
    limitPerOwnedTerritory: 2,
    maxPerPurchase: 3,
  },
  victory: { highTerritories: 3, normalTerritories: 5 },
} as const;
