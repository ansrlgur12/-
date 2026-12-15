import { create } from 'zustand'
import type { AdRewardRequest } from '@jikjwau/shared/types'
import { adReward } from '../api/profile'
import { watchRewarded } from '../lib/ads'
import { useGame } from './game'
import { useProfile } from './profile'

/**
 * 보상형 광고를 보고 코인 받기: 결과 화면 2배, 미션 "광고 1번 보기".
 * 광고를 끝까지 보면 서버에 알리고, 서버가 코인·미션을 계산해 돌려준 프로필로 바꾼다.
 */
interface AdRewardState {
  /** 광고를 보는 중이거나 서버에 알리는 중 */
  watching: boolean
  /** 2배로 받은 판 (rewardId → 더 받은 코인) */
  doubled: Record<string, number>
  error?: string
  /** 이 판 보상을 2배로. 받았으면 true */
  doubleClear: (rewardId: string) => Promise<boolean>
  /** 미션용으로 광고 한 번 보기 */
  watchForMission: () => Promise<boolean>
}

export const useAdReward = create<AdRewardState>((set, get) => {
  const run = async (request: AdRewardRequest): Promise<number | null> => {
    const playerId = useGame.getState().playerId
    if (!playerId || get().watching) return null
    set({ watching: true, error: undefined })
    try {
      const earned = await watchRewarded({ userId: playerId, customData: JSON.stringify(request) })
      if (!earned) {
        set({ error: '광고를 끝까지 보지 않았거나 불러오지 못했어요' })
        return null
      }
      const res = await adReward(playerId, request)
      useProfile.setState({ profile: res.profile, gained: res.gained > 0 ? { amount: res.gained, at: Date.now() } : useProfile.getState().gained })
      return res.gained
    } catch (err) {
      set({ error: (err as Error).message })
      return null
    } finally {
      set({ watching: false })
    }
  }

  return {
    watching: false,
    doubled: {},
    async doubleClear(rewardId) {
      const gained = await run({ kind: 'double', rewardId })
      if (gained === null) return false
      set((s) => ({ doubled: { ...s.doubled, [rewardId]: gained } }))
      return true
    },
    async watchForMission() {
      return (await run({ kind: 'watch' })) !== null
    },
  }
})

// 새 판을 시작하거나 방을 나가면 지난 결과 화면의 메시지는 지운다
useGame.subscribe((s, prev) => {
  if (s.status !== prev.status && s.status !== 'ended') useAdReward.setState({ error: undefined })
})
