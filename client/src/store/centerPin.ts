import { create } from 'zustand'
import type { Spot } from './game'

/**
 * 가운데 고정 핀으로 고르는 중일 때, 핀 아래 지점 (CenterPin이 지도 움직임을 보고 써 넣는다).
 * moving: 지도를 움직이는 중 (손을 떼고 잠깐 멈추면 이름·길을 찾는다)
 */
interface CenterPinState {
  spot: Spot | null
  moving: boolean
  set: (patch: Partial<Pick<CenterPinState, 'spot' | 'moving'>>) => void
}

export const useCenterPin = create<CenterPinState>((set) => ({
  spot: null,
  moving: false,
  set: (patch) => set(patch),
}))
