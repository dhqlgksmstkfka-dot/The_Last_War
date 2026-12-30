import type { RuleError } from '../../supabase/functions/_shared/engine/rules.ts';
import type { Faction, SoldierKind, TerritoryKind } from '../../supabase/functions/_shared/engine/types.ts';

export const FACTION: Record<Faction, string> = { allies: '연합국', axis: '추축국' };
export const KIND: Record<TerritoryKind, string> = { start: '시작 영토', normal: '일반 영토', high: '고수익 영토' };
export const SOLDIER: Record<SoldierKind, string> = { attack: '공격병', defense: '방어병' };

export const ERROR: Record<RuleError, string> = {
  INVALID_ACTION: '할 수 없는 행동입니다',
  GAME_NOT_ACTIVE: '게임이 끝났습니다',
  NOT_YOUR_TURN: '지금은 당신의 차례가 아닙니다',
  BATTLE_PENDING: '방어자의 응답을 기다리는 중입니다',
  NO_BATTLE: '진행 중인 전투가 없습니다',
  OCCUPY_PENDING: '점령지로 옮길 병력을 먼저 정해야 합니다',
  REMOVAL_REQUIRED: '초과 병력을 먼저 제거해야 합니다',
  ACTION_USED: '이번 턴의 액션을 이미 사용했습니다',
  START_REQUIRED: '먼저 시작 영토를 골라야 합니다',
  ALREADY_STARTED: '시작 영토를 이미 골랐습니다',
  NOT_START_CANDIDATE: '우리 진영의 시작 후보가 아닙니다',
  NOT_OWNER: '내 영토가 아닙니다',
  NOT_NEUTRAL: '중립 영토가 아닙니다',
  NOT_ENEMY: '적 영토가 아닙니다',
  NOT_ADJACENT: '인접하지 않은 영토입니다',
  NOT_ENOUGH_ATTACK: '공격력이 부족합니다',
  NOT_ENOUGH_RAS: '라스가 부족합니다',
  NOT_ENOUGH_CHIPS: '칩이 부족합니다',
  NOT_ENOUGH_SOLDIERS: '병력이 부족합니다',
  CHIP_CAP: '공격자가 낸 칩 개수까지만 낼 수 있습니다',
  TERRITORY_FULL: '한 영토에는 종류별로 3개까지 둘 수 있습니다',
  PURCHASE_LOCKED: '초기 병력을 한 번 배치해야 살 수 있습니다',
  HOLDING_LIMIT: '보유 한도(영토 수 × 2)를 넘습니다',
};

const SERVER_ERROR_TEXT: Record<string, string> = {
  VERSION_CONFLICT: '상태가 바뀌었습니다. 다시 시도하세요',
  UNAUTHORIZED: '다시 로그인하세요',
  GOOGLE_ONLY: 'Google 계정으로 로그인해야 합니다',
  GAME_NOT_JOINABLE: '참가할 수 없는 코드입니다',
  NETWORK: '서버에 연결하지 못했습니다',
};

export const errorText = (code: string): string =>
  SERVER_ERROR_TEXT[code] ?? (ERROR as Record<string, string>)[code] ?? '서버 오류가 발생했습니다';
