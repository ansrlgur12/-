import { describe, expect, it } from 'vitest'
import { HttpError } from '../../common/http-error'
import { AccountStore, secretOf } from './account.store'

const ID = 'p_test_0001'
const SECRET = 's_' + 'a'.repeat(48)
const OTHER = 's_' + 'b'.repeat(48)

const status = (run: () => unknown) => {
  try {
    run()
    return 200
  } catch (err) {
    return err instanceof HttpError ? err.status : 500
  }
}

describe('AccountStore', () => {
  it('비밀키가 없는 옛 앱도 묶이기 전까지는 받는다', () => {
    const s = new AccountStore(':memory:')
    expect(status(() => s.verify(ID, undefined))).toBe(200)
    expect(status(() => s.verify(ID, undefined))).toBe(200)
    expect(s.hasSecret(ID)).toBe(false)
  })

  it('처음 온 비밀키를 묶고, 그다음에는 같은 비밀키만 받는다', () => {
    const s = new AccountStore(':memory:')
    s.verify(ID, undefined)
    expect(status(() => s.verify(ID, SECRET))).toBe(200)
    expect(s.hasSecret(ID)).toBe(true)
    expect(status(() => s.verify(ID, SECRET))).toBe(200)
    expect(status(() => s.verify(ID, OTHER))).toBe(401)
    expect(status(() => s.verify(ID, undefined))).toBe(401)
  })

  it('처음 보는 id도 비밀키와 함께 오면 바로 묶는다', () => {
    const s = new AccountStore(':memory:')
    s.verify(ID, SECRET)
    expect(status(() => s.verify(ID, OTHER))).toBe(401)
  })

  it('계정 연결 자리: 한 계정은 한 게스트에만', () => {
    const s = new AccountStore(':memory:')
    expect(s.linkedPlayer('google', 'g-1')).toBeNull()
    s.link('google', 'g-1', ID, 1)
    s.link('google', 'g-1', ID, 2)
    expect(s.linkedPlayer('google', 'g-1')).toBe(ID)
    expect(status(() => s.link('google', 'g-1', 'p_other_0002'))).toBe(409)
    s.link('apple', 'a-1', ID, 3)
    expect(s.links(ID)).toEqual([
      { provider: 'google', linkedAt: 1 },
      { provider: 'apple', linkedAt: 3 },
    ])
  })

  it('비밀키 모양이 아니면 없는 것으로 본다', () => {
    expect(secretOf(undefined)).toBeUndefined()
    expect(secretOf('short')).toBeUndefined()
    expect(secretOf(123)).toBeUndefined()
    expect(secretOf(SECRET)).toBe(SECRET)
  })
})
