import type { Seat } from '@jikjwau/shared/types'
import { RPS_TIMEOUT_MS } from '@jikjwau/shared/config'
import { pushTokenOf, sendPush, type PushMessage } from './push'

/** 방에서 알림을 받을지 볼 사람 */
export interface NotifyTarget {
  id: string
  seat: Seat
  /** 앱을 백그라운드로 보냈거나 접속이 끊겼다 (화면을 보고 있지 않다) */
  away: boolean
}

/** 안드로이드 알림 채널 id (앱의 lib/push.ts와 같아야 한다) */
export const GAME_CHANNEL = 'game'

type Kind = 'turn' | 'takeover' | 'started' | 'ended'

const TTL_S: Record<Kind, number> = {
  // 마감이 지나면 의미가 없다
  turn: Math.ceil(RPS_TIMEOUT_MS / 1000) + 10,
  takeover: 60 * 60,
  started: 10 * 60,
  ended: 24 * 60 * 60,
}

/**
 * 한 방에서 화면을 안 보고 있는 사람에게 보내는 알림.
 * - 내 차례: 판마다 한 번 (같은 판에서 다시 보내지 않는다)
 * - AI가 내 자리를 맡음: 시간 안에 안 냈을 때
 * - 게임 시작: 대기실에서 기다리다 앱을 내려 둔 사람
 * - 게임 끝: 도착 / 제한 끝
 * 앱을 보고 있는 사람에게는 보내지 않는다 (화면에 이미 보인다).
 */
export class RoomNotifier {
  /** 사람마다 마지막으로 "내 차례"를 보낸 판 */
  private readonly notifiedRound = new Map<string, number>()

  constructor(
    private readonly roomCode: string,
    private readonly send: (messages: PushMessage[]) => Promise<void> = sendPush,
  ) {}

  /** 새 판이 기다리는 자리. round는 판마다 바뀌는 값(마감 시각)이다 */
  turn(targets: NotifyTarget[], waiting: Seat[], round: number) {
    const due = targets.filter((t) => waiting.includes(t.seat) && this.notifiedRound.get(t.id) !== round)
    for (const t of due) this.notifiedRound.set(t.id, round)
    this.notify(due, 'turn', '가위바위보 차례예요!', `${Math.round(RPS_TIMEOUT_MS / 1000)}초 안에 안 내면 AI가 대신 내요.`)
  }

  /** 시간 안에 안 내서 AI가 이어받은 자리 */
  takenOver(targets: NotifyTarget[], seats: Seat[]) {
    this.notify(
      targets.filter((t) => seats.includes(t.seat)),
      'takeover',
      'AI가 내 자리를 맡았어요',
      '돌아오면 다음 판부터 다시 이어서 할 수 있어요.',
    )
  }

  started(targets: NotifyTarget[]) {
    this.notify(targets, 'started', '게임이 시작됐어요!', '일행이 출발했어요. 지금 들어와서 같이 가요.')
  }

  ended(targets: NotifyTarget[], arrived: boolean) {
    this.notifiedRound.clear()
    if (arrived) this.notify(targets, 'ended', '도착했어요!', '목적지에 도착했어요. 기록실에서 지나온 길을 볼 수 있어요.')
    else this.notify(targets, 'ended', '게임이 끝났어요', '제한을 다 썼어요. 결과를 확인해 보세요.')
  }

  /** 방을 나간 사람은 잊는다 */
  forget(playerId: string) {
    this.notifiedRound.delete(playerId)
  }

  private notify(targets: NotifyTarget[], kind: Kind, title: string, body: string) {
    const messages: PushMessage[] = []
    for (const t of targets) {
      if (!t.away) continue
      const to = pushTokenOf(t.id)
      if (!to) continue
      messages.push({
        to,
        title,
        body,
        data: { kind, roomCode: this.roomCode },
        ttl: TTL_S[kind],
        sound: 'default',
        priority: 'high',
        channelId: GAME_CHANNEL,
      })
    }
    if (messages.length > 0) void this.send(messages)
  }
}
