import { AppState, type AppStateStatus } from 'react-native'
import { socket } from '../api/socket'
import { useGame } from '../store/game'
import { clearPushes, registerPush } from './push'

/**
 * 앱이 백그라운드로 갔다가 돌아올 때.
 *
 * - 내려 두면 서버에 알린다(presence). 그동안 내 차례·AI가 자리를 맡음·게임 끝을 푸시로 받는다.
 *   자리는 그대로이고, 20초 안에 안 내면 원래 규칙대로 AI가 대신 낸다.
 * - 돌아오면: 남은 알림을 지우고, 오래 내려 뒀으면 새로 접속해서 방에 다시 들어간다.
 *   (OS가 연결을 이미 끊었는데 앱은 붙은 줄 아는 경우가 있고, 그 사이 지나간 판을 하나하나 연출하지 않고
 *   지금 모습으로 바로 맞추기 위해서. 다시 들어가는 일은 store/game.ts의 connect 처리가 한다)
 * - 방에 들어갈 때 푸시 알림을 등록한다 (권한은 이때 처음 묻는다).
 */

/** 이보다 오래 내려 뒀다 돌아오면 새로 접속한다 */
const RECONNECT_AFTER_MS = 8_000

let backgroundSince: number | null = null
let started = false

const isBackground = () => AppState.currentState === 'background'

function onAppState(next: AppStateStatus) {
  if (next === 'background') {
    backgroundSince ??= Date.now()
    if (socket.connected) socket.emit('presence', { state: 'background' })
    return
  }
  // 'inactive'(iOS 제어 센터, 전화 수신 화면 등)는 잠깐이라 그대로 둔다
  if (next !== 'active') return

  const awayMs = backgroundSince === null ? 0 : Date.now() - backgroundSince
  backgroundSince = null
  clearPushes()

  const inRoom = !!useGame.getState().room
  if (!socket.connected) {
    // 끊긴 채였다: 다시 붙기를 기다리지 않고 바로 붙는다 (붙으면 하던 방에 다시 들어간다)
    socket.connect()
    return
  }
  if (inRoom && awayMs >= RECONNECT_AFTER_MS) {
    socket.disconnect()
    socket.connect()
    return
  }
  socket.emit('presence', { state: 'active' })
}

/** 앱 시작 때 한 번 (index.ts) */
export function startBackgroundHandling() {
  if (started) return
  started = true
  AppState.addEventListener('change', onAppState)

  // 백그라운드에서 연결이 다시 붙은 경우(안드로이드): 서버는 다시 들어온 사람을 "보고 있음"으로 치므로 다시 알린다
  socket.on('connect', () => {
    if (isBackground()) socket.emit('presence', { state: 'background' })
  })

  // 방에 들어가면(새 방이면) 푸시 알림 등록
  useGame.subscribe((s, prev) => {
    const code = s.room?.code
    if (code && code !== prev.room?.code && s.playerId) registerPush(s.playerId)
  })
}
