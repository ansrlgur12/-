import { AppState, Platform } from 'react-native'
import { isRunningInExpoGo } from 'expo'
import { SOLO_INTERSTITIAL } from '@jikjwau/shared/config'
import { adUnitId } from './units'

/**
 * 광고 (Google AdMob, react-native-google-mobile-ads).
 *
 * - 보상형: 결과 화면 "광고 보고 2배", 미션 "광고 1번 보기". 끝까지 봤는지는 서버가 코인을 줄 때 다시 확인한다
 *   (지금은 앱의 말을 믿고, AdMob 승인 뒤 SSV를 붙일 자리는 server/src/features/profile/ad-verify.ts).
 * - 전면: 혼자서 플레이가 끝나고 결과 화면을 떠날 때 (SOLO_INTERSTITIAL).
 * - 광고 단위 ID는 ./units.ts 한곳. 지금은 구글 테스트 광고.
 * - Expo Go·웹에서는 모듈을 불러오지도 않는다 (네이티브 코드가 있어 EAS 빌드에서만 동작한다).
 *
 * 처음 시작할 때 동의 메시지(UMP, 유럽 등) → iOS 추적 허용(ATT) 팝업 → 광고 SDK 시작 순서를 지킨다.
 */

type AdsModule = typeof import('react-native-google-mobile-ads')
type FullscreenAd = import('react-native-google-mobile-ads').InterstitialAd

/** 광고를 불러오는 데 이보다 오래 걸리면 포기한다 */
const LOAD_TIMEOUT_MS = 15_000

let mod: AdsModule | null | undefined

function load(): AdsModule | null {
  if (mod !== undefined) return mod
  if (Platform.OS === 'web' || isRunningInExpoGo()) return (mod = null)
  try {
    mod = require('react-native-google-mobile-ads') as AdsModule
  } catch (err) {
    console.warn('광고 모듈을 불러오지 못했어요', err)
    mod = null
  }
  return mod
}

/** 이 빌드에서 광고를 띄울 수 있는지 (Expo Go면 false). 버튼을 보일지 정할 때 */
export function adsAvailable(): boolean {
  return load() !== null
}

/** 화면이 앞에 나올 때까지 기다린다 (ATT 팝업은 앱이 active일 때만 뜬다) */
function whenActive(): Promise<void> {
  if (AppState.currentState === 'active') return Promise.resolve()
  return new Promise((resolve) => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return
      sub.remove()
      resolve()
    })
  })
}

/** iOS 추적 허용(ATT). 한 번 답하면 다시 묻지 않는다. 거부해도 광고는 나온다 (맞춤 광고만 아님) */
async function askTracking() {
  try {
    const tracking = require('expo-tracking-transparency') as typeof import('expo-tracking-transparency')
    if (!tracking.isAvailable()) return
    const { status } = await tracking.getTrackingPermissionsAsync()
    if (status === 'undetermined') {
      await whenActive()
      await tracking.requestTrackingPermissionsAsync()
    }
  } catch (err) {
    console.warn('추적 허용 확인 실패', err)
  }
}

let ready: Promise<boolean> | null = null

/** 동의 → 추적 허용 → SDK 시작. 앱이 메뉴에 들어오면 한 번 부른다. 광고를 쓸 수 있으면 true */
export function initAds(): Promise<boolean> {
  ready ??= (async () => {
    const M = load()
    if (!M) return false
    let consentFailed = false
    try {
      // 동의가 필요한 지역이면 AdMob에서 만든 동의 메시지를 띄운다 (메시지를 만들기 전에는 아무것도 안 뜬다)
      await M.AdsConsent.gatherConsent()
    } catch (err) {
      // AdMob 계정·메시지가 아직 없으면(테스트 광고 단계) 여기서 실패한다. 그래도 테스트 광고는 띄운다
      consentFailed = true
      console.warn('광고 동의 확인 실패', err)
    }
    if (Platform.OS === 'ios') await askTracking()
    try {
      if (!consentFailed) {
        const info = await M.AdsConsent.getConsentInfo()
        if (!info.canRequestAds) return false
      }
      await M.default().initialize()
      preloadInterstitial()
      return true
    } catch (err) {
      console.warn('광고 SDK 시작 실패', err)
      return false
    }
  })()
  return ready
}

/**
 * 보상형 광고를 불러와 바로 보여 준다. 끝까지 봐서 보상을 받을 수 있으면 true, 중간에 닫았거나 실패하면 false.
 * ssv는 AdMob이 서버로 보내는 확인(SSV)에 실린다: userId = playerId, customData = 무엇을 위한 시청인지
 */
export async function watchRewarded(ssv: { userId: string; customData: string }): Promise<boolean> {
  if (!(await initAds())) return false
  const M = load()!
  const ad = M.RewardedAd.createForAdRequest(adUnitId('rewarded'), { serverSideVerificationOptions: ssv })
  return new Promise<boolean>((resolve) => {
    let earned = false
    let done = false
    const finish = (value: boolean) => {
      if (done) return
      done = true
      clearTimeout(timer)
      try {
        ad.destroy()
      } catch {
        // 이미 정리됨
      }
      resolve(value)
    }
    const timer = setTimeout(() => finish(false), LOAD_TIMEOUT_MS)
    ad.addAdEventListener(M.RewardedAdEventType.LOADED, () => {
      clearTimeout(timer)
      ad.show().catch(() => finish(false))
    })
    ad.addAdEventListener(M.RewardedAdEventType.EARNED_REWARD, () => {
      earned = true
    })
    ad.addAdEventListener(M.AdEventType.CLOSED, () => finish(earned))
    ad.addAdEventListener(M.AdEventType.ERROR, () => finish(false))
    ad.load()
  })
}

let interstitial: FullscreenAd | null = null
let lastInterstitialAt = 0
let soloGamesEnded = 0

/** 전면 광고는 미리 불러 둔다 (결과 화면을 떠날 때 기다리지 않게) */
function preloadInterstitial() {
  const M = load()
  if (!M || interstitial) return
  const ad = M.InterstitialAd.createForAdRequest(adUnitId('interstitial'))
  ad.addAdEventListener(M.AdEventType.ERROR, () => {
    // 불러오기 실패: 다음 판이 끝날 때 다시 시도
    if (interstitial === ad) interstitial = null
    ad.destroy()
  })
  interstitial = ad
  ad.load()
}

/**
 * 혼자서 플레이가 끝나고 결과 화면을 떠날 때. 광고가 준비됐으면 보여 주고 닫힌 뒤에 then을 부른다.
 * 준비가 안 됐거나, 이 판에 보상형 광고를 봤거나, 앞 광고와 너무 가까우면 바로 then.
 */
export async function afterSoloGame(then: () => void, opts: { watchedRewarded: boolean }) {
  soloGamesEnded++
  const M = load()
  const ad = interstitial
  const due =
    !opts.watchedRewarded &&
    soloGamesEnded % Math.max(1, SOLO_INTERSTITIAL.everyGames) === 0 &&
    Date.now() - lastInterstitialAt >= SOLO_INTERSTITIAL.minIntervalMs
  if (!M || !ad || !ad.loaded || !due) {
    then()
    preloadInterstitial()
    return
  }
  interstitial = null
  let done = false
  const finish = () => {
    if (done) return
    done = true
    try {
      ad.destroy()
    } catch {
      // 이미 정리됨
    }
    then()
    preloadInterstitial()
  }
  ad.addAdEventListener(M.AdEventType.CLOSED, finish)
  ad.addAdEventListener(M.AdEventType.ERROR, finish)
  lastInterstitialAt = Date.now()
  ad.show().catch(finish)
}
