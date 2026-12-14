import { afterEach, describe, expect, it, vi } from 'vitest'
import { isExpoPushToken, pushTokenOf, sendPush, setPushToken, setPushTransport, type PushMessage } from './push'
import { RoomNotifier, type NotifyTarget } from './room-notifier'

const TOKEN_A = 'ExponentPushToken[aaaa]'
const TOKEN_B = 'ExpoPushToken[bbbb]'

afterEach(() => {
  setPushTransport(null)
  setPushToken('player-a', null)
  setPushToken('player-b', null)
  setPushToken('player-c', null)
})

describe('push tokens', () => {
  it('accepts only Expo push tokens', () => {
    expect(isExpoPushToken(TOKEN_A)).toBe(true)
    expect(isExpoPushToken(TOKEN_B)).toBe(true)
    expect(isExpoPushToken('abc')).toBe(false)
    expect(isExpoPushToken('ExponentPushToken[]')).toBe(false)
    setPushToken('player-a', 'not-a-token')
    expect(pushTokenOf('player-a')).toBeUndefined()
  })

  it('keeps one device on one player and forgets on null', () => {
    setPushToken('player-a', TOKEN_A)
    setPushToken('player-b', TOKEN_A)
    expect(pushTokenOf('player-a')).toBeUndefined()
    expect(pushTokenOf('player-b')).toBe(TOKEN_A)
    setPushToken('player-b', null)
    expect(pushTokenOf('player-b')).toBeUndefined()
  })

  it('forgets tokens Expo says are no longer registered', async () => {
    setPushToken('player-a', TOKEN_A)
    setPushToken('player-b', TOKEN_B)
    setPushTransport(async (messages) =>
      messages.map((m) => (m.to === TOKEN_A ? { status: 'error' as const, details: { error: 'DeviceNotRegistered' } } : { status: 'ok' as const })),
    )
    await sendPush([TOKEN_A, TOKEN_B].map((to) => ({ to, title: 't', body: 'b' })))
    expect(pushTokenOf('player-a')).toBeUndefined()
    expect(pushTokenOf('player-b')).toBe(TOKEN_B)
  })

  it('sends in batches of 100 and survives a failing request', async () => {
    const sizes: number[] = []
    setPushTransport(async (messages) => {
      sizes.push(messages.length)
      if (sizes.length === 1) throw new Error('network')
      return messages.map(() => ({ status: 'ok' as const }))
    })
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await sendPush(Array.from({ length: 150 }, () => ({ to: TOKEN_A, title: 't', body: 'b' })))
    expect(sizes).toEqual([100, 50])
    error.mockRestore()
  })
})

describe('RoomNotifier', () => {
  const setup = () => {
    const sent: PushMessage[] = []
    const notifier = new RoomNotifier('ABC123', async (messages) => {
      sent.push(...messages)
    })
    setPushToken('player-a', TOKEN_A)
    setPushToken('player-b', TOKEN_B)
    return { sent, notifier }
  }
  const targets = (awayA: boolean, awayB: boolean): NotifyTarget[] => [
    { id: 'player-a', seat: 'A', away: awayA },
    { id: 'player-b', seat: 'B', away: awayB },
    // 토큰이 없는 사람은 건너뛴다
    { id: 'player-c', seat: 'C', away: true },
  ]

  it('tells only away players whose seat is waiting, once per round', () => {
    const { sent, notifier } = setup()
    notifier.turn(targets(true, false), ['A', 'B', 'C'], 1000)
    expect(sent.map((m) => m.to)).toEqual([TOKEN_A])
    expect(sent[0].data).toEqual({ kind: 'turn', roomCode: 'ABC123' })
    expect(sent[0].channelId).toBe('game')

    notifier.turn(targets(true, false), ['A', 'B', 'C'], 1000)
    expect(sent).toHaveLength(1)

    notifier.turn(targets(true, true), ['B'], 2000)
    expect(sent.map((m) => m.to)).toEqual([TOKEN_A, TOKEN_B])
  })

  it('tells away players their seat was taken over by AI', () => {
    const { sent, notifier } = setup()
    notifier.takenOver(targets(true, true), ['B'])
    expect(sent.map((m) => [m.to, m.data?.kind])).toEqual([[TOKEN_B, 'takeover']])
  })

  it('tells away players the game started or ended', () => {
    const { sent, notifier } = setup()
    notifier.started(targets(false, true))
    notifier.ended(targets(true, false), true)
    expect(sent.map((m) => [m.to, m.data?.kind, m.title])).toEqual([
      [TOKEN_B, 'started', '게임이 시작됐어요!'],
      [TOKEN_A, 'ended', '도착했어요!'],
    ])
  })

  it('sends nothing when everyone is looking at the app', () => {
    const { sent, notifier } = setup()
    notifier.turn(targets(false, false), ['A', 'B'], 1)
    notifier.ended(targets(false, false), false)
    expect(sent).toHaveLength(0)
  })
})
