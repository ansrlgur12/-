import { Platform } from 'react-native'
import { isRunningInExpoGo } from 'expo'
import Constants from 'expo-constants'
import { socket } from '../api/socket'

/**
 * 푸시 알림. 앱을 내려 둔 동안 "가위바위보 차례", "AI가 자리를 맡음", "게임 시작·끝"을 서버가 보낸다.
 *
 * - 알림 권한은 처음 방에 들어갈 때 한 번 묻는다 (앱을 켜자마자 묻지 않는다).
 * - 받은 Expo 푸시 토큰은 접속할 때마다 서버에 알려 준다 (서버는 메모리에만 들고 있다).
 * - Expo Go에서는 쓰지 않는다 (안드로이드 Expo Go는 원격 푸시를 지원하지 않는다). EAS 빌드(preview 등)에서만 동작한다.
 * - 토큰을 받으려면 app.json의 extra.eas.projectId가 있어야 한다 (`npx eas-cli@latest init`).
 */

type NotificationsModule = typeof import('expo-notifications')

/** 서버(features/push/room-notifier.ts)의 GAME_CHANNEL과 같아야 한다 */
const CHANNEL_ID = 'game'

let notifications: NotificationsModule | null | undefined
let token: string | null = null
let playerId: string | null = null
let registering: Promise<void> | null = null

/** Expo Go·웹에서는 null (모듈을 불러오지도 않는다. 불러오기만 해도 경고가 뜬다) */
function load(): NotificationsModule | null {
  if (notifications !== undefined) return notifications
  if (Platform.OS === 'web' || isRunningInExpoGo()) return (notifications = null)
  notifications = require('expo-notifications') as NotificationsModule
  // 앱을 보고 있을 때는 알림을 띄우지 않는다 (화면에 이미 보인다)
  notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false }),
  })
  return notifications
}

function projectId(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? undefined
}

function sendToken() {
  if (playerId && socket.connected) socket.emit('push:register', { playerId, token })
}

// 서버를 다시 켜면 토큰을 잊으므로 접속할 때마다 다시 알려 준다
socket.on('connect', sendToken)

async function obtainToken(N: NotificationsModule): Promise<string | null> {
  if (Platform.OS === 'android') {
    // 안드로이드 13부터는 채널이 있어야 권한 창이 뜬다
    await N.setNotificationChannelAsync(CHANNEL_ID, {
      name: '게임 알림',
      description: '내 차례, 게임 시작·끝을 알려 줘요',
      importance: N.AndroidImportance.HIGH,
      vibrationPattern: [0, 200, 120, 200],
    })
  }
  let { status } = await N.getPermissionsAsync()
  if (status === 'undetermined') status = (await N.requestPermissionsAsync()).status
  if (status !== 'granted') return null
  const id = projectId()
  if (!id) {
    console.warn('push: app.json에 extra.eas.projectId가 없어 푸시 토큰을 받지 않았어요 (npx eas-cli@latest init)')
    return null
  }
  return (await N.getExpoPushTokenAsync({ projectId: id })).data
}

/** 방에 들어갈 때 부른다. 권한을 (처음이면) 묻고 토큰을 서버에 알린다. 실패해도 게임은 그대로 */
export function registerPush(id: string) {
  playerId = id
  const N = load()
  if (!N) return
  if (token) return sendToken()
  registering ??= obtainToken(N)
    .then((t) => {
      token = t
      sendToken()
    })
    .catch((err) => console.warn('push register', err))
    .finally(() => {
      registering = null
    })
}

/** 앱으로 돌아왔다: 알림 센터에 남은 이 게임 알림을 지운다 (이미 지난 "내 차례" 등) */
export function clearPushes() {
  load()
    ?.dismissAllNotificationsAsync()
    .catch(() => undefined)
}
