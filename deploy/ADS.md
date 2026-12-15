# 광고 (AdMob) 붙이기

지금 앱은 구글 테스트 광고로 동작한다. 테스트 광고는 눌러도 되고 수익은 없다.
실제 광고로 바꾸는 순서:

1. **AdMob 가입**: https://admob.google.com 에 구글 계정으로 가입하고 지급 정보(주소·세금)를 넣는다.
2. **앱 등록**: 안드로이드(site.kihyuk.jjw)와 iOS(site.kihyuk.jjw)를 각각 등록한다. 스토어 출시 전이면 "아직 게시 안 됨"으로.
3. **광고 단위 만들기** (앱마다):
   - 보상형 1개: 결과 화면 2배, 미션 광고 보기
   - 전면 1개: 혼자서 플레이 끝
4. **ID 바꾸기**:
   - 앱 ID(`ca-app-pub-…~…`): `client/app.json`의 `react-native-google-mobile-ads` 플러그인 `androidAppId`, `iosAppId`
   - 광고 단위 ID(`ca-app-pub-…/…`): `client/src/lib/ads/units.ts`의 `REAL`
   - 개발 중(`__DEV__`)에는 실제 ID가 있어도 테스트 광고를 쓴다. 실제 광고를 직접 누르면 계정이 정지될 수 있다.
   - 내 폰에서 실제 광고를 확인하려면 AdMob 설정에 그 폰을 테스트 기기로 등록한다.
5. **다시 빌드**: 앱 ID는 네이티브 설정이라 EAS로 새로 빌드해야 한다.
6. **동의 메시지**: AdMob → 개인정보 보호 및 메시지에서 GDPR(유럽) 메시지와 iOS용 IDFA 안내 메시지를 만든다. 앱은 이미 시작할 때 메시지를 띄우고(UMP), iOS에서는 추적 허용(ATT) 팝업을 띄운다.
7. **app-ads.txt**: AdMob이 알려 주는 한 줄을 `https://jjw.kihyuk.site/app-ads.txt`에 올리고, 스토어 등록정보의 개발자 웹사이트를 `https://jjw.kihyuk.site`로 둔다.
8. **스토어 출시 후 연결**: AdMob 앱을 스토어 등록정보와 연결하면 검토가 시작된다. 승인 전에는 실제 광고가 적게 나오거나 안 나온다.
9. **개인정보처리방침**: `server/public/privacy.html`에 지금 "광고·분석·추적 도구는 쓰지 않습니다"라고 되어 있다. 출시 전에 AdMob(광고 식별자 사용)을 적도록 고친다.
10. **(추천) 서버 측 확인(SSV)**: 보상형 광고 단위에 SSV 콜백 URL을 넣고 `server/src/features/profile/ad-verify.ts`의 설명대로 붙인다. 앱은 이미 `userId`(게스트 id)와 `customData`(무엇을 위한 시청인지)를 보낸다.

보상 값(코인 수, 2배, 하루 상한, 전면 광고 빈도)은 `shared/config/economy.ts`의 `CLEAR_REWARD`, `AD_REWARD`, `SOLO_INTERSTITIAL`, `MISSIONS`.
