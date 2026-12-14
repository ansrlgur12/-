import { forwardRef, memo, useEffect, useImperativeHandle, useMemo, useRef } from 'react'
import {
  BoxGeometry,
  BufferAttribute,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  RingGeometry,
  Vector3,
  type BufferGeometry,
  type Group,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { EmoteId, ItemStyle, Outfit } from '@jikjwau/shared/types'
import { EMOTE_SHOW_MS, SHOP_ITEM_BY_ID } from '@jikjwau/shared/config'

/** 걷기·이모티콘 동작을 밖(Party의 useFrame)에서 매 프레임 넣는다 */
export interface PersonHandle {
  /** phase: 걸음 주기 각도, amount: 0(서 있음) ~ 1(걷는 중), act: 하고 있는 이모티콘과 시작한 지 몇 초 */
  pose: (phase: number, amount: number, act?: { emote: EmoteId; t: number }) => void
}

const SKIN = '#f6d2b0'
const HAIR = '#3b2416'
const SHOE = '#374151'
const CHEEK = '#f9a8a8'
const EYE = '#1f2937'

// 블록 인형. 실제 사람보다 크게 (게임 시점에서 잘 보이게). 단위 m
const LEG = 2.0
const LEG_W = 0.95
const HIP_X = 0.5
const BODY = 2.2
const BODY_W = 2.0
const BODY_D = 1.0
const ARM = 2.1
const ARM_W = 0.9
const SHOULDER_X = BODY_W / 2 + ARM_W / 2 + 0.02
const HEAD = 1.9
const STRIDE_RAD = 0.7
/** 머리 꼭대기까지 높이 + 모자 자리 (이모티콘 말풍선 위치) */
export const PERSON_HEIGHT = LEG + BODY + HEAD + 1.2

type V3 = [number, number, number]

/**
 * 부위(움직이는 마디) 하나에 붙는 상자·원뿔들을 한 지오메트리로 합친다.
 * 예전에는 상자마다 메시·재질을 따로 만들어 사람 하나를 70번 가까이 그렸다 (expo-gl에서는 그리기 명령이 모두 JS를 거쳐 무겁다).
 * 이제 색은 정점 색으로 넣고 마디마다 한 번만 그린다.
 */
class PartBuilder {
  private parts: BufferGeometry[] = []
  private stack: Matrix4[] = [new Matrix4()]

  /** 모양 하나를 지금 그룹 기준 위치·회전·크기로 넣는다. geometry는 넘겨받아 바꾼다 */
  add(geometry: BufferGeometry, color: string, position: V3 = [0, 0, 0], rotation: V3 = [0, 0, 0], scale: V3 = [1, 1, 1]) {
    const local = new Matrix4().compose(new Vector3(...position), new Quaternion().setFromEuler(new Euler(...rotation)), new Vector3(...scale))
    geometry.applyMatrix4(local.premultiply(this.stack[this.stack.length - 1]))
    geometry.deleteAttribute('uv')
    const c = new Color(color)
    const count = geometry.getAttribute('position').count
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) colors.set([c.r, c.g, c.b], i * 3)
    geometry.setAttribute('color', new BufferAttribute(colors, 3))
    this.parts.push(geometry)
  }

  box(color: string, size: V3, position?: V3, rotation?: V3) {
    this.add(new BoxGeometry(...size), color, position, rotation)
  }

  /** 안의 것들을 이 위치·회전·크기 그룹 안에 넣는다 */
  group(position: V3, rotation: V3, scale: V3, inside: () => void) {
    const local = new Matrix4().compose(new Vector3(...position), new Quaternion().setFromEuler(new Euler(...rotation)), new Vector3(...scale))
    this.stack.push(local.premultiply(this.stack[this.stack.length - 1]))
    inside()
    this.stack.pop()
  }

  build(): BufferGeometry | null {
    if (this.parts.length === 0) return null
    const merged = mergeGeometries(this.parts)
    this.parts.forEach((g) => g.dispose())
    this.parts = []
    merged?.computeBoundingSphere()
    return merged
  }
}

const item = (id: string) => SHOP_ITEM_BY_ID[id] ?? { style: 'none' as ItemStyle, color: '#000', accent: undefined }

// 머리 기준(목) 좌표: 머리 중심 높이, 꼭대기, 얼굴 앞면(-z)
const HEAD_Y = HEAD / 2 + 0.02
const HEAD_TOP = HEAD_Y + HEAD / 2
const FACE_Z = -HEAD / 2
/** 모자 껍데기 크기: 머리카락(+0.08)보다 조금 크게 */
const HAT_W = HEAD + 0.22
/** 모자는 눈 위까지만 내려온다 (앞에서 눈을 가리지 않게) */
const HAT_BOTTOM = HEAD_Y + 0.25

function hat(b: PartBuilder, id: string) {
  const { style, color, accent = color } = item(id)
  const T = HEAD_TOP
  switch (style) {
    case 'cap': {
      const h = T + 0.12 - HAT_BOTTOM
      b.box(color, [HAT_W, h, HAT_W], [0, HAT_BOTTOM + h / 2, 0])
      // 챙: 얼굴 앞으로 납작하게
      b.box(color, [HAT_W * 0.86, 0.12, 1.05], [0, HAT_BOTTOM + 0.06, -HAT_W / 2 - 0.5], [0.08, 0, 0])
      b.box(accent, [0.62, 0.36, 0.04], [0, HAT_BOTTOM + h * 0.55, -HAT_W / 2 - 0.02])
      b.box(accent, [0.26, 0.12, 0.26], [0, T + 0.18, 0])
      return
    }
    case 'beanie': {
      const h = T + 0.2 - HAT_BOTTOM
      b.box(color, [HAT_W, h, HAT_W], [0, HAT_BOTTOM + h / 2, 0])
      b.box(accent, [HAT_W + 0.08, 0.3, HAT_W + 0.08], [0, HAT_BOTTOM + 0.15, 0])
      b.box(accent, [0.46, 0.46, 0.46], [0, T + 0.43, 0])
      return
    }
    case 'party':
      b.add(new ConeGeometry(0.85, 1.8, 4), color, [0, T + 0.95, 0], [0, Math.PI / 4, 0.1])
      b.box(accent, [0.32, 0.32, 0.32], [-0.18, T + 1.9, 0])
      b.box(accent, [1.24, 0.16, 1.24], [0, T + 0.12, 0])
      return
    case 'straw': {
      const crownTop = T + 0.45
      b.box(color, [3.0, 0.12, 3.0], [0, HAT_BOTTOM + 0.06, 0])
      b.box(color, [HAT_W - 0.06, crownTop - HAT_BOTTOM, HAT_W - 0.06], [0, (HAT_BOTTOM + crownTop) / 2, 0])
      b.box(accent, [HAT_W, 0.22, HAT_W], [0, HAT_BOTTOM + 0.24, 0])
      return
    }
    case 'helmet': {
      const h = T + 0.22 - HAT_BOTTOM
      const w = HAT_W + 0.06
      b.box(color, [w, h, w], [0, HAT_BOTTOM + h / 2, 0])
      // 귀 덮개는 옆으로만 더 내려온다
      for (const side of [-1, 1]) b.box(color, [0.12, 0.7, w * 0.6], [side * (w / 2 + 0.06), HAT_BOTTOM - 0.25, 0.25])
      b.box(accent, [0.36, 0.06, w + 0.02], [0, T + 0.25, 0])
      b.box(accent, [0.36, h, 0.06], [0, HAT_BOTTOM + h / 2, -w / 2 - 0.02])
      return
    }
    case 'bunny':
      for (const side of [-1, 1]) {
        b.group([side * 0.48, T + 0.75, 0.15], [0, 0, -side * 0.14], [1, 1, 1], () => {
          b.box(color, [0.42, 1.5, 0.26])
          b.box(accent, [0.22, 1.1, 0.04], [0, -0.05, -0.14])
        })
      }
      return
    case 'crown': {
      const w = 1.5
      const y = T + 0.32
      const edge = w / 2 - 0.06
      const tooth = w / 2 - 0.12
      b.box(color, [w, 0.45, 0.12], [0, y, -edge])
      b.box(color, [w, 0.45, 0.12], [0, y, edge])
      b.box(color, [0.12, 0.45, w], [-edge, y, 0])
      b.box(color, [0.12, 0.45, w], [edge, y, 0])
      // 뾰족한 이: 네 모서리와 각 변 가운데
      for (const x of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x !== 0 || z !== 0) b.box(color, [0.24, 0.3, 0.24], [x * tooth, y + 0.37, z * tooth])
      b.box(accent, [0.3, 0.3, 0.06], [0, y, -w / 2 - 0.02])
      return
    }
  }
}

/** 몸통 위 장식. 몸통 중심 기준, 앞이 -z */
function topDetail(b: PartBuilder, id: string) {
  const { style, color, accent = color } = item(id)
  const front = -BODY_D / 2 - 0.02
  switch (style) {
    case 'stripe':
      for (const y of [-0.6, -0.1, 0.4]) b.box(accent, [BODY_W + 0.04, 0.22, BODY_D + 0.04], [0, y, 0])
      return
    case 'jersey':
      // 가슴 번호 7
      b.box(accent, [0.62, 0.15, 0.03], [0, 0.38, front])
      b.box(accent, [0.16, 0.8, 0.03], [0.12, -0.04, front], [0, 0, -0.35])
      b.box(accent, [0.8, 0.12, 0.03], [0, BODY / 2 - 0.08, front])
      for (const side of [-1, 1]) b.box(accent, [0.03, BODY, 0.32], [side * (BODY_W / 2 + 0.01), 0, 0])
      return
    case 'hoodie':
      b.box(color, [1.6, 0.65, 0.5], [0, BODY / 2 + 0.05, BODY_D / 2 + 0.1])
      b.box(accent, [1.2, 0.5, 0.04], [0, -0.6, front])
      for (const x of [-0.25, 0.25]) b.box(accent, [0.08, 0.55, 0.03], [x, BODY / 2 - 0.35, front])
      return
    case 'suit':
      b.box('#f8fafc', [0.6, 1.1, 0.03], [0, 0.5, front])
      b.box(accent, [0.26, 0.2, 0.05], [0, BODY / 2 - 0.16, front - 0.02])
      b.box(accent, [0.2, 0.8, 0.04], [0, 0.25, front - 0.02])
      for (const y of [0.2, -0.3, -0.8]) b.box('#9ca3af', [0.1, 0.1, 0.03], [0.45, y, front])
      return
  }
}

/** 네모난 안경테 하나 */
function frame(b: PartBuilder, x: number, color: string) {
  const w = 0.58
  const h = 0.62
  const t = 0.07
  const z = FACE_Z - 0.04
  b.box(color, [w, t, 0.04], [x, HEAD_Y + h / 2, z])
  b.box(color, [w, t, 0.04], [x, HEAD_Y - h / 2, z])
  b.box(color, [t, h, 0.04], [x - w / 2, HEAD_Y, z])
  b.box(color, [t, h, 0.04], [x + w / 2, HEAD_Y, z])
}

/** 얼굴에 쓰는 소품. 머리(목) 기준이라 고개를 돌리면 같이 돈다 */
function faceAccessory(b: PartBuilder, id: string) {
  const { style, color } = item(id)
  if (style !== 'glasses' && style !== 'shades') return
  for (const x of [-0.42, 0.42]) {
    if (style === 'glasses') frame(b, x, color)
    else b.box(color, [0.66, 0.46, 0.06], [x, HEAD_Y, FACE_Z - 0.05])
  }
  b.box(color, [0.3, 0.07, 0.04], [0, HEAD_Y + 0.12, FACE_Z - 0.04])
  // 안경다리
  for (const side of [-1, 1]) b.box(color, [0.04, 0.07, HEAD * 0.55], [side * (HEAD / 2 + 0.06), HEAD_Y + 0.12, FACE_Z + HEAD * 0.27])
}

/** 몸에 붙는 소품. 발밑 기준. 망토는 따로 (걸을 때 날리니까) */
function accessory(b: PartBuilder, id: string) {
  const { style, color, accent = color } = item(id)
  const neck = LEG + BODY
  const back = BODY_D / 2
  switch (style) {
    case 'scarf':
      b.box(color, [BODY_W - 0.2, 0.42, BODY_D + 0.14], [0, neck - 0.18, 0])
      b.box(color, [0.45, 1.0, 0.1], [0.45, neck - 0.85, -back - 0.1], [0.06, 0, 0])
      b.box(accent, [0.47, 0.14, 0.11], [0.45, neck - 1.3, -back - 0.13], [0.06, 0, 0])
      return
    case 'backpack':
      b.group([0, LEG + BODY * 0.5, back + 0.32], [0, 0, 0], [1, 1, 1], () => {
        b.box(color, [1.5, 1.6, 0.62])
        b.box(accent, [1.54, 0.5, 0.66], [0, 0.58, 0])
        b.box(accent, [0.9, 0.5, 0.06], [0, -0.35, 0.33])
      })
      // 앞에서 보이는 어깨끈
      for (const x of [-0.55, 0.55]) b.box(accent, [0.22, BODY * 0.85, 0.04], [x, LEG + BODY * 0.55, -back - 0.03])
      return
  }
}

/** 망토 그룹 자리: 등에서 조금 떨어뜨려 건다 */
const CAPE_AT: V3 = [0, LEG + BODY - 0.1, BODY_D / 2 + 0.14]

/** 망토 (망토 그룹 기준). 어깨·팔과 겹치지 않게 폭도 어깨 너비 */
function cape(b: PartBuilder, id: string) {
  const { style, color, accent = color } = item(id)
  if (style !== 'cape') return
  b.add(new PlaneGeometry(BODY_W + 0.2, 2.8), color, [0, -1.4, 0])
  b.box(accent, [BODY_W + 0.1, 0.22, 0.3], [0, 0, -0.1])
}

interface Parts {
  leg: BufferGeometry | null
  arm: BufferGeometry | null
  /** 몸통·치마·몸에 붙는 소품 (body 그룹 기준) */
  torso: BufferGeometry | null
  head: BufferGeometry | null
  cape: BufferGeometry | null
}

/** 옷에 맞춰 부위별 지오메트리를 만든다. 좌우 다리·팔은 같은 모양이라 하나를 같이 쓴다 */
function buildParts(top: string, bottom: string, hatId: string, acc: string): Parts {
  const topItem = item(top)
  const bottomItem = item(bottom)
  const longSleeve = topItem.style === 'hoodie' || topItem.style === 'suit'
  const legColor = bottomItem.style === 'pants' ? bottomItem.color : SKIN
  const sleeve = longSleeve ? ARM - 0.45 : 0.7
  const b = new PartBuilder()

  // 다리 (엉덩이 기준)
  b.box(legColor, [LEG_W, LEG, LEG_W], [0, -LEG / 2, 0])
  if (bottomItem.style === 'shorts') b.box(bottomItem.color, [LEG_W + 0.06, 0.9, LEG_W + 0.06], [0, -0.45, 0])
  b.box(SHOE, [LEG_W + 0.06, 0.4, LEG_W + 0.25], [0, -LEG + 0.2, -0.1])
  const leg = b.build()

  // 팔 (어깨 기준): 소매는 위에 조금 크게 덧씌운다
  b.box(SKIN, [ARM_W, ARM, ARM_W], [0, -ARM / 2 + 0.1, 0])
  b.box(topItem.color, [ARM_W + 0.06, sleeve, ARM_W + 0.06], [0, -sleeve / 2 + 0.13, 0])
  const arm = b.build()

  // 몸통 (발밑 기준)
  // 아래가 넓은 네모 치마 (네 모서리 원뿔대를 45도 돌려 앞이 평평하게)
  if (bottomItem.style === 'skirt') {
    b.group([0, LEG - 0.4, 0], [0, 0, 0], [1, 1, 0.55], () => {
      b.add(new CylinderGeometry(1.48, 1.85, 1.0, 4), bottomItem.color, [0, 0, 0], [0, Math.PI / 4, 0])
    })
  }
  b.group([0, LEG + BODY / 2, 0], [0, 0, 0], [1, 1, 1], () => {
    b.box(topItem.color, [BODY_W, BODY, BODY_D])
    topDetail(b, top)
  })
  accessory(b, acc)
  const torso = b.build()

  // 머리 (목 기준)
  b.box(SKIN, [HEAD, HEAD, HEAD], [0, HEAD_Y, 0])
  // 머리카락: 위·뒤·옆 판과 앞머리
  b.box(HAIR, [HEAD + 0.08, 0.3, HEAD + 0.08], [0, HEAD_TOP - 0.1, 0])
  b.box(HAIR, [HEAD + 0.08, HEAD * 0.75, 0.12], [0, HEAD_TOP - HEAD * 0.375, HEAD / 2 + 0.02])
  for (const side of [-1, 1]) b.box(HAIR, [0.1, HEAD * 0.5, HEAD + 0.08], [side * (HEAD / 2 + 0.02), HEAD_TOP - HEAD * 0.25, 0])
  b.box(HAIR, [HEAD + 0.08, 0.3, 0.1], [0, HEAD_TOP - 0.25, FACE_Z - 0.02])
  // 얼굴
  for (const x of [-0.42, 0.42]) {
    b.box(EYE, [0.24, 0.4, 0.04], [x, HEAD_Y, FACE_Z - 0.02])
    b.box('#ffffff', [0.09, 0.12, 0.02], [x + 0.05, HEAD_Y + 0.1, FACE_Z - 0.045])
  }
  for (const x of [-0.68, 0.68]) b.box(CHEEK, [0.3, 0.15, 0.03], [x, HEAD_Y - 0.28, FACE_Z - 0.015])
  b.box(EYE, [0.36, 0.08, 0.04], [0, HEAD_Y - 0.45, FACE_Z - 0.02])
  hat(b, hatId)
  faceAccessory(b, acc)
  const head = b.build()

  cape(b, acc)
  return { leg, arm, torso, head, cape: b.build() }
}

// 모든 사람이 같이 쓴다. 다른 방 일행(ghost)은 반투명
const SOLID = new MeshLambertMaterial({ vertexColors: true })
const GHOST = new MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.38, depthWrite: false })
const SOLID_CAPE = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide })
const GHOST_CAPE = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide, transparent: true, opacity: 0.38, depthWrite: false })
const RING_GEOMETRY = new RingGeometry(1.6, 2.1, 28)
const MARKER_GEOMETRY = new ConeGeometry(0.8, 1.4, 4)
const MARKER_MATERIAL = new MeshBasicMaterial({ color: '#facc15' })
const ringMaterials = new Map<string, MeshBasicMaterial>()
function ringMaterial(color: string, ghost: boolean) {
  const key = `${color}|${ghost}`
  let m = ringMaterials.get(key)
  if (!m) {
    m = new MeshBasicMaterial({ color, transparent: true, opacity: ghost ? 0.3 : 0.9, depthWrite: false })
    ringMaterials.set(key, m)
  }
  return m
}

interface Pose {
  l: [number, number]
  r: [number, number]
  head: [number, number, number]
  y: number
  tilt: number
}

/** 이모티콘마다 동작. 팔은 [앞으로 드는 각, 옆으로 드는 각(왼팔 음수가 바깥)] */
function emotePose(emote: EmoteId, t: number): Pose {
  const pose: Pose = { l: [0, -0.1], r: [0, 0.1], head: [0, 0, 0], y: 0, tilt: 0 }
  switch (emote) {
    case 'wave':
      pose.r = [0.2, 2.6 + 0.4 * Math.sin(t * 12)]
      pose.head = [0.1, 0, -0.12]
      break
    case 'cheer':
      pose.l = [0.15, -2.75]
      pose.r = [0.15, 2.75]
      pose.y = Math.abs(Math.sin(t * 7)) * 1.1
      break
    case 'clap': {
      const c = (Math.sin(t * 16) + 1) / 2
      pose.l = [1.35, 0.1 + 0.4 * c]
      pose.r = [1.35, -0.1 - 0.4 * c]
      pose.y = Math.abs(Math.sin(t * 8)) * 0.15
      break
    }
    case 'laugh':
      pose.l = [0.9, 0.45]
      pose.r = [0.9, -0.45]
      pose.head = [0.35 + 0.08 * Math.sin(t * 18), 0, 0]
      pose.y = Math.abs(Math.sin(t * 9)) * 0.35
      break
    case 'cry':
      pose.l = [2.35, 0.5]
      pose.r = [2.35, -0.5]
      pose.head = [-0.4, 0, 0]
      pose.tilt = 0.05 * Math.sin(t * 22)
      break
    case 'angry':
      pose.l = [0.3, -0.55]
      pose.r = [0.3, 0.55]
      pose.head = [-0.1, 0.25 * Math.sin(t * 18), 0]
      pose.y = Math.abs(Math.sin(t * 10)) * 0.3
      break
    case 'think':
      pose.r = [2.1, -0.55]
      pose.l = [0.6, 0.55]
      pose.head = [0.15, 0, 0.25]
      break
    case 'heart':
      pose.l = [0.25, -2.85]
      pose.r = [0.25, 2.85]
      pose.tilt = 0.12 * Math.sin(t * 4)
      break
  }
  return pose
}

const mix = (a: number, b: number, w: number) => a + (b - a) * w

/**
 * 블록 인형. 앞이 -z(월드 북쪽)를 보도록 만든다.
 * 다리는 엉덩이, 팔은 어깨, 머리는 목을 축으로 움직인다. 옷은 상점 아이템 모양대로.
 * 옷이 그대로면 다시 그리지 않는다 (memo)
 */
export const Person = memo(
  forwardRef<PersonHandle, { outfit: Outfit; mine?: boolean; ghost?: boolean; ring?: string }>(function Person({ outfit, mine, ghost = false, ring }, ref) {
    const leftLeg = useRef<Group>(null)
    const rightLeg = useRef<Group>(null)
    const leftArm = useRef<Group>(null)
    const rightArm = useRef<Group>(null)
    const head = useRef<Group>(null)
    const body = useRef<Group>(null)
    const capeRef = useRef<Group>(null)

    useImperativeHandle(ref, () => ({
      pose(phase, amount, act) {
        const swing = Math.sin(phase) * STRIDE_RAD * amount
        let pose: Pose = {
          l: [-swing * 0.8, -0.1],
          r: [swing * 0.8, 0.1],
          head: [0, 0, 0],
          y: Math.abs(Math.cos(phase)) * 0.18 * amount,
          tilt: 0,
        }
        if (act) {
          // 처음과 끝은 부드럽게 들어가고 나온다
          const end = EMOTE_SHOW_MS / 1000
          const w = Math.min(1, act.t / 0.2, Math.max(0, (end - act.t) / 0.3))
          const target = emotePose(act.emote, act.t)
          pose = {
            l: [mix(pose.l[0], target.l[0], w), mix(pose.l[1], target.l[1], w)],
            r: [mix(pose.r[0], target.r[0], w), mix(pose.r[1], target.r[1], w)],
            head: [mix(0, target.head[0], w), mix(0, target.head[1], w), mix(0, target.head[2], w)],
            y: mix(pose.y, target.y, w),
            tilt: mix(0, target.tilt, w),
          }
        }
        leftLeg.current?.rotation.set(swing, 0, 0)
        rightLeg.current?.rotation.set(-swing, 0, 0)
        leftArm.current?.rotation.set(pose.l[0], 0, pose.l[1])
        rightArm.current?.rotation.set(pose.r[0], 0, pose.r[1])
        head.current?.rotation.set(pose.head[0], pose.head[1], pose.head[2])
        if (body.current) {
          body.current.position.y = pose.y
          body.current.rotation.z = pose.tilt
        }
        // 걸을 때 망토가 뒤로 날린다. 뒤는 +z라서 아래 끝이 뒤로 가려면 x축으로 음수만큼 돈다
        // (양수면 망토 끝이 몸 안으로 파고든다)
        if (capeRef.current) capeRef.current.rotation.x = -(0.16 + amount * 0.45 + Math.sin(phase * 2) * 0.06 * amount)
      },
    }))

    const parts = useMemo(() => buildParts(outfit.top, outfit.bottom, outfit.hat, outfit.acc), [outfit.top, outfit.bottom, outfit.hat, outfit.acc])
    useEffect(
      () => () => {
        for (const g of Object.values(parts)) g?.dispose()
      },
      [parts],
    )
    const material = ghost ? GHOST : SOLID

    return (
      <>
        {/* 맡은 방향 색 고리 */}
        {ring && <mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]} geometry={RING_GEOMETRY} material={ringMaterial(ring, ghost)} />}
        <group ref={body}>
          {/* 다리 */}
          <group ref={leftLeg} position={[-HIP_X, LEG, 0]}>
            {parts.leg && <mesh geometry={parts.leg} material={material} />}
          </group>
          <group ref={rightLeg} position={[HIP_X, LEG, 0]}>
            {parts.leg && <mesh geometry={parts.leg} material={material} />}
          </group>

          {/* 몸통·치마·몸에 붙는 소품 */}
          {parts.torso && <mesh geometry={parts.torso} material={material} />}

          {/* 팔: 어깨에 매달린 상자 */}
          <group ref={leftArm} position={[-SHOULDER_X, LEG + BODY - 0.1, 0]}>
            {parts.arm && <mesh geometry={parts.arm} material={material} />}
          </group>
          <group ref={rightArm} position={[SHOULDER_X, LEG + BODY - 0.1, 0]}>
            {parts.arm && <mesh geometry={parts.arm} material={material} />}
          </group>

          {/* 머리 (목 기준): 머리카락·얼굴·모자·안경 */}
          <group ref={head} position={[0, LEG + BODY, 0]}>
            {parts.head && <mesh geometry={parts.head} material={material} />}
          </group>

          {/* 망토는 걸을 때 따로 날린다. 아래로 갈수록 뒤로 벌어진다 */}
          {parts.cape && (
            <group ref={capeRef} position={CAPE_AT} rotation={[-0.16, 0, 0]}>
              <mesh geometry={parts.cape} material={ghost ? GHOST_CAPE : SOLID_CAPE} />
            </group>
          )}
        </group>

        {/* 내 캐릭터 표시: 머리 위 역삼각형 */}
        {mine && <mesh position={[0, PERSON_HEIGHT + 0.6, 0]} rotation={[Math.PI, 0, 0]} geometry={MARKER_GEOMETRY} material={MARKER_MATERIAL} />}
      </>
    )
  }),
)
