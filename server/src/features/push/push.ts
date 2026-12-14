/**
 * 푸시 알림 (Expo Push Service).
 * 앱이 접속할 때마다 자기 Expo 푸시 토큰을 알려 주고(push:register), 서버는 메모리에만 들고 있다.
 * 서버를 다시 켜면 비지만, 앱이 다시 접속하면서 또 알려 준다.
 *
 * 보내는 곳: https://exp.host/--/api/v2/push/send (가입·키 없이 쓸 수 있다).
 * Expo 계정에서 "푸시 보안"을 켰다면 .env의 EXPO_ACCESS_TOKEN을 같이 보낸다.
 * PUSH_DISABLED=1이면 아무것도 보내지 않는다 (개발 중 소음 방지).
 */

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send'
/** Expo가 한 요청에 받는 최대 메시지 수 */
const BATCH_SIZE = 100

export interface PushMessage {
  to: string
  title: string
  body: string
  data?: Record<string, unknown>
  /** 이 시간(초)이 지나도록 기기에 못 닿으면 버린다 (예: 이미 마감이 지난 "내 차례") */
  ttl?: number
  sound?: 'default' | null
  priority?: 'default' | 'normal' | 'high'
  /** 안드로이드 알림 채널. 앱의 lib/push.ts에서 만든다 */
  channelId?: string
}

interface PushTicket {
  status: 'ok' | 'error'
  message?: string
  details?: { error?: string }
}

/** 실제로 보내는 함수. 테스트에서 바꿔 끼운다 */
export type PushTransport = (messages: PushMessage[]) => Promise<PushTicket[]>

const tokens = new Map<string, string>()

/** Expo 푸시 토큰 모양 (ExponentPushToken[...] 또는 ExpoPushToken[...]) */
export function isExpoPushToken(token: unknown): token is string {
  return typeof token === 'string' && /^Expo(nent)?PushToken\[[^\]]+\]$/.test(token)
}

/** 플레이어의 토큰을 기억한다. null이면 지운다 (알림을 껐다) */
export function setPushToken(playerId: string, token: string | null) {
  if (token && isExpoPushToken(token)) {
    // 한 기기(토큰)는 한 사람에게만 (게스트 id가 바뀌었으면 옛 id에서 뗀다)
    for (const [id, t] of tokens) if (t === token && id !== playerId) tokens.delete(id)
    tokens.set(playerId, token)
  } else {
    tokens.delete(playerId)
  }
}

export function pushTokenOf(playerId: string) {
  return tokens.get(playerId)
}

const expoTransport: PushTransport = async (messages) => {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' }
  if (process.env.EXPO_ACCESS_TOKEN) headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`
  const res = await fetch(EXPO_PUSH_URL, { method: 'POST', headers, body: JSON.stringify(messages), signal: AbortSignal.timeout(10_000) })
  if (!res.ok) throw new Error(`expo push ${res.status}: ${(await res.text()).slice(0, 200)}`)
  const json = (await res.json()) as { data?: PushTicket[] }
  return json.data ?? []
}

let transport: PushTransport = expoTransport

export function setPushTransport(next: PushTransport | null) {
  transport = next ?? expoTransport
}

/**
 * 보낸다. 실패해도 게임에는 영향이 없게 에러를 삼킨다.
 * 기기에서 앱을 지웠거나 알림을 끈 토큰(DeviceNotRegistered)은 잊는다.
 */
export async function sendPush(messages: PushMessage[]) {
  if (messages.length === 0 || process.env.PUSH_DISABLED === '1') return
  for (let i = 0; i < messages.length; i += BATCH_SIZE) {
    const batch = messages.slice(i, i + BATCH_SIZE)
    try {
      const tickets = await transport(batch)
      tickets.forEach((ticket, j) => {
        if (ticket.status !== 'error') return
        if (ticket.details?.error === 'DeviceNotRegistered') forgetToken(batch[j].to)
        else console.warn('push ticket error', ticket.details?.error ?? ticket.message)
      })
    } catch (err) {
      console.error('push send', err)
    }
  }
}

function forgetToken(token: string) {
  for (const [id, t] of tokens) if (t === token) tokens.delete(id)
}
