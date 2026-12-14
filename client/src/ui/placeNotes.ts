import { DESTINATION_MIN_M, DESTINATION_WARN_M } from '@jikjwau/shared/config'
import type { Spot } from '../store/game'
import { formatDistance } from './labels'

/** 이보다 멀리 떨어진 길로 옮겨지면 알려 준다 */
const ROAD_NOTE_M = 40
/** 이보다 가까우면 "가까워요" */
const NEAR_M = 500

/** 길을 못 쓰는 곳인지 (출발·도착으로 고를 수 없다) */
export function roadBlocked(spot: Spot | null) {
  return !!spot && (spot.road === 'none' || spot.road === 'island' || spot.road === 'abroad')
}

/** 고른 곳과 길 사이 안내. bad면 막는다 */
export function roadNote(spot: Spot | null, kind: 'start' | 'destination') {
  if (!spot) return null
  if (spot.road === 'checking') return { text: '근처 길을 확인하는 중…', bad: false }
  if (spot.road === 'none') return { text: '300m 안에 걸을 수 있는 길이 없어요. 다른 곳을 골라 주세요', bad: true }
  if (spot.road === 'island') return { text: '걸어서 갈 수 없는 곳이에요 (다리 없는 섬, 제주도 등). 육지를 골라 주세요', bad: true }
  if (spot.road === 'abroad') return { text: '대한민국 안에서만 할 수 있어요', bad: true }
  if (typeof spot.road === 'number' && spot.road > ROAD_NOTE_M)
    return { text: `가장 가까운 길(${formatDistance(spot.road)} 떨어짐)에서 ${kind === 'start' ? '출발해요' : '도착으로 쳐요'}`, bad: false }
  return null
}

export type DistanceTone = 'bad' | 'near' | 'far' | 'hard'

/**
 * 출발지에서 도착지까지 직선 거리에 따른 난이도. 무작위로 걷는 게임이라 멀수록 도착이 급격히 어렵다
 */
export function distanceLevel(m: number): { tone: DistanceTone; label: string; detail: string } {
  if (m < DESTINATION_MIN_M) return { tone: 'bad', label: '너무 가까워요', detail: `${DESTINATION_MIN_M}m 이상 떨어진 곳을 골라 주세요` }
  if (m < NEAR_M) return { tone: 'near', label: '가까워요', detail: '가볍게 도착을 노려 볼 만한 거리예요' }
  if (m <= DESTINATION_WARN_M) return { tone: 'far', label: '조금 멀어요', detail: '도착까지 가위바위보를 꽤 많이 해야 해요' }
  return { tone: 'hard', label: '도착 매우 어려움', detail: '무작위로 움직이는 게임이라 도착이 매우 어려울 수 있어요' }
}

export const DISTANCE_COLOR: Record<DistanceTone, { fg: string; bg: string }> = {
  bad: { fg: '#dc2626', bg: '#fee2e2' },
  near: { fg: '#15803d', bg: '#dcfce7' },
  far: { fg: '#b45309', bg: '#fef3c7' },
  hard: { fg: '#b91c1c', bg: '#ffe4e6' },
}
