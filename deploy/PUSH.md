# 푸시 알림 설정

앱을 내려 둔 사람에게 "가위바위보 차례", "AI가 내 자리를 맡음", "게임 시작·끝"을 보낸다.
서버는 [Expo Push Service](https://docs.expo.dev/push-notifications/overview/)로 보낸다. 서버 쪽은 키 없이 동작하고, 앱 빌드 쪽에 한 번 설정이 필요하다.

> Expo Go에서는 푸시를 쓰지 않는다 (안드로이드 Expo Go는 원격 푸시를 지원하지 않는다). EAS로 빌드한 앱(preview 등)에서 시험한다.

## 1. EAS 프로젝트 연결 (한 번)

```bash
cd client
npx eas-cli@latest init
```

`app.json`의 `expo.extra.eas.projectId`가 생긴다. 앱이 푸시 토큰을 받을 때 이 값을 쓴다. 공개해도 되는 값이라 커밋한다.

## 2. 안드로이드: Firebase(FCM V1)

1. [Firebase Console](https://console.firebase.google.com)에서 프로젝트를 만들고, 안드로이드 앱을 패키지 이름 `site.kihyuk.jjw`로 추가한다.
2. `google-services.json`을 받아 `client/google-services.json`에 둔다 (공개 식별자뿐이라 커밋해도 된다고 Expo 문서에 있다).
3. `client/app.json`의 `expo.android`에 한 줄 추가:
   ```json
   "googleServicesFile": "./google-services.json"
   ```
4. Firebase Console → 프로젝트 설정 → 서비스 계정 → **새 비공개 키 생성**으로 서비스 계정 키(JSON)를 받는다.
   **이 파일은 비밀이다. 저장소에 올리지 않는다** (`.gitignore`에 `*service-account*.json`, `*firebase-adminsdk*.json`이 있다).
5. 키를 EAS에 올린다:
   ```bash
   cd client
   npx eas-cli@latest credentials
   # Android → production → Google Service Account
   # → Manage your Google Service Account Key for Push Notifications (FCM V1)
   # → Set up ... → Upload a new service account key
   ```
   또는 expo.dev → 프로젝트 → Credentials → Android → FCM V1 service account key에서 올려도 된다.

## 3. iOS: APNs

유료 Apple Developer 계정이 있어야 한다. 처음 `eas build -p ios`를 할 때 EAS CLI가 푸시 알림을 켜고 APNs 키를 만들지 물으면 "예". 이미 빌드했다면 `npx eas-cli@latest credentials` → iOS → Push Notifications에서 만든다.

## 4. 빌드하고 시험하기

```bash
cd client
npx eas-cli@latest build -p android --profile preview
```

1. 빌드된 앱을 설치하고, 방에 들어가면 알림 권한을 묻는다 → 허용.
2. 혼자 하기로 시작하고, 내 차례일 때 홈 화면으로 나간다 → "가위바위보 차례예요!"가 온다.
3. 20초 동안 그대로 두면 "AI가 내 자리를 맡았어요"가 온다.
4. 알림을 눌러 돌아오면 지금 상태로 맞춰지고, 남은 알림은 지워진다.
5. 멀티: PC에서 `npm run bot -w server -- <초대코드>`로 봇을 넣고 시험해도 된다.

## 서버

- 새로 설치할 것은 없다 (Node 내장 `fetch`로 Expo에 보낸다). 서버에서 `exp.host`로 나가는 HTTPS가 열려 있어야 한다.
- `.env` (모두 선택)
  - `EXPO_ACCESS_TOKEN`: Expo 계정에서 "Enhanced push security"를 켰을 때만
  - `PUSH_DISABLED=1`: 푸시를 보내지 않는다
- 토큰은 메모리에만 둔다. 서버를 다시 켜면 앱이 다시 접속하면서 또 알려 준다.
