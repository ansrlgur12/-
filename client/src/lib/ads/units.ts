import { Platform } from 'react-native'

/**
 * 광고 단위 ID를 모아 두는 곳. AdMob 승인 뒤에는 여기 REAL 값만 채우면 된다 (안드로이드·iOS 각각).
 * 앱 ID(ca-app-pub-…~…)는 app.json의 react-native-google-mobile-ads 플러그인에 따로 있다.
 *
 * REAL이 비어 있거나 개발 중(__DEV__)이면 구글이 공개한 테스트 광고 ID를 쓴다.
 * 테스트 ID는 눌러도 되고 수익이 나지 않는다. 실제 ID로 개발하면 계정이 정지될 수 있으니 바꾸지 않는다.
 */
type Placement = 'rewarded' | 'interstitial'

const REAL: Record<Placement, { android: string; ios: string }> = {
  // 결과 화면 2배 받기, 미션 "광고 1번 보기"
  rewarded: { android: '', ios: '' },
  // 혼자서 플레이가 끝나고 결과 화면을 떠날 때
  interstitial: { android: '', ios: '' },
}

/** 구글 테스트 광고 단위 (https://developers.google.com/admob/android/test-ads, /ios/test-ads) */
const TEST: Record<Placement, { android: string; ios: string }> = {
  rewarded: { android: 'ca-app-pub-3940256099942544/5224354917', ios: 'ca-app-pub-3940256099942544/1712485313' },
  interstitial: { android: 'ca-app-pub-3940256099942544/1033173712', ios: 'ca-app-pub-3940256099942544/4411468910' },
}

export function adUnitId(placement: Placement): string {
  const os = Platform.OS === 'ios' ? 'ios' : 'android'
  const real = REAL[placement][os]
  return real && !__DEV__ ? real : TEST[placement][os]
}

/** 지금 테스트 광고를 쓰는지 (화면에 "테스트 광고"라고 보여 줄 때) */
export function usingTestAds(): boolean {
  const os = Platform.OS === 'ios' ? 'ios' : 'android'
  return __DEV__ || !REAL.rewarded[os] || !REAL.interstitial[os]
}
