export const CONFIG = {
  rulesVersion: '0.3',
  firstTurn: 'allies',
  initial: { ras: 40, attackChips: 10, defenseChips: 10, attackSoldiers: 3, defenseSoldiers: 3 },
  income: { base: 1, start: 1, normal: 1, high: 2 },
  /** 중립 점령 요구 공격력. nearHigh: 고수익 영토와 인접한 일반 영토 */
  requiredAttack: { start: 10, normal: 10, nearHigh: 12, high: 18 },
  maxRas: 65,
  chip: { price: 2, value: 1, maxPerPurchase: 5 },
  soldier: {
    price: 3,
    bonus: 2,
    maxPerTerritory: 3,
    limitPerOwnedTerritory: 2,
    maxPerPurchase: 3,
  },
  /** 공격 실패(방어력이 같거나 높음) 때 공격자가 잃는 공격병 수 */
  attackerLossOnFail: 1,
  victory: { highTerritories: 3, normalTerritories: 5 },
} as const;
