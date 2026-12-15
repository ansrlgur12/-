import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { project } from '@jikjwau/shared/geo'
import { useGame } from '../store/game'
import { useCenterPin } from '../store/centerPin'
import { addRecentPlace } from '../lib/recentPlaces'
import { playEffect } from '../lib/sound'
import { GameButton } from './GameButton'
import { Icon } from './Icon'
import { PIN_COLOR } from './CenterPin'
import { formatDistance } from './labels'
import { DISTANCE_COLOR, distanceLevel, roadBlocked, roadNote } from './placeNotes'
import { BORDER, FONT, INK, LIP } from './theme'

const RADIUS = 26
const BLUE = '#2f6fe0'

/**
 * 가운데 핀으로 고르는 동안의 아래 패널 (카카오 택시 첫 화면처럼).
 * 출발지: 핀 아래가 곧 출발지. "어디로 갈까요?"를 누르면 그 자리를 출발지로 정하고 도착지 검색을 연다.
 * 도착지: 핀 아래 이름·출발지에서의 거리를 보여 주고 "여기로 도착"으로 정한다
 */
export function PinPanel({ mode, onLocate }: { mode: 'start' | 'destination'; onLocate: () => void }) {
  const insets = useSafeAreaInsets()
  const spot = useCenterPin((s) => s.spot)
  const moving = useCenterPin((s) => s.moving)
  const { start, startChosen, destination, locating, locateError, plan, setStart, setDestination, setPinMode, setPlaceSheet, setScreen } = useGame()
  /** 멀티는 방을 만드는 중이라고 알려 준다 */
  const creatingRoom = !!plan && !plan.solo

  const settled = !moving && !!spot && !spot.resolving
  const blocked = roadBlocked(spot)
  const offset = mode === 'destination' && spot && startChosen ? project(spot.latLng, start.latLng) : null
  const level = offset ? distanceLevel(Math.hypot(offset.x, offset.y)) : null
  const straight = offset ? Math.hypot(offset.x, offset.y) : null
  const canPick = settled && !blocked && level?.tone !== 'bad'
  const note = settled ? roadNote(spot, mode) : null

  const title = locating && mode === 'start' && !startChosen
    ? '지금 위치를 찾는 중…'
    : moving || !spot
      ? mode === 'start' ? '지도를 움직여 출발지를 맞춰요' : '지도를 움직여 도착지를 맞춰요'
      : spot.name

  const commit = (next?: 'destination') => {
    const picked = useCenterPin.getState().spot
    if (!picked) return
    playEffect('tap')
    void addRecentPlace(picked)
    if (mode === 'start') setStart(picked)
    else setDestination(picked)
    setPinMode(null)
    if (next) setPlaceSheet(next)
  }

  const back = () => {
    playEffect('tap')
    if (mode === 'start' && !startChosen) setScreen('menu')
    else setPinMode(null)
  }

  return (
    <View style={[styles.panel, { marginBottom: -insets.bottom, paddingBottom: 12 + insets.bottom }]}>
      <View style={styles.head}>
        <Pressable style={({ pressed }) => [styles.pill, styles.backPill, pressed && styles.pillPressed]} onPress={back} hitSlop={6}>
          <Text style={styles.pillText}>{mode === 'start' && !startChosen ? '메뉴로 돌아가기' : '취소'}</Text>
        </Pressable>
        <Pressable style={({ pressed }) => [styles.pill, styles.locatePill, pressed && styles.pillPressed]} onPress={() => (playEffect('tap'), onLocate())} hitSlop={6}>
          <Text style={styles.locateText}>◎ 지금 위치</Text>
        </Pressable>
      </View>

      {/* 핀 아래 장소. 오른쪽 검색으로 이름을 찾아 고를 수도 있다 */}
      <View style={[styles.card, blocked && settled && styles.cardBad]}>
        <View style={[styles.dot, { backgroundColor: PIN_COLOR[mode] }]} />
        <View style={styles.cardBody}>
          <Text style={styles.kind}>
            {creatingRoom && '방 만들기 · '}
            {mode === 'start' ? '출발' : '도착'}
          </Text>
          <Text style={[styles.name, (!settled || locating) && styles.dim]} numberOfLines={1}>
            {title}
          </Text>
          {settled && spot?.address ? (
            <Text style={styles.address} numberOfLines={1}>
              {spot?.address}
            </Text>
          ) : null}
          {note && <Text style={[styles.note, note.bad && styles.noteBad]}>{note.text}</Text>}
          {mode === 'start' && locateError && !startChosen && <Text style={styles.note}>{locateError}</Text>}
        </View>
        <Pressable style={({ pressed }) => [styles.search, pressed && styles.searchPressed]} onPress={() => (playEffect('tap'), setPlaceSheet(mode))} hitSlop={6}>
          <Icon name="search" size={24} />
          <Text style={styles.searchText}>검색</Text>
        </Pressable>
      </View>

      {mode === 'destination' && level && straight !== null && settled && (
        <View style={[styles.distance, { backgroundColor: DISTANCE_COLOR[level.tone].bg }]}>
          <Text style={[styles.distanceText, { color: DISTANCE_COLOR[level.tone].fg }]}>
            출발지에서 직선 {formatDistance(straight)} · {level.label}
          </Text>
          <Text style={styles.distanceDetail}>{level.detail}</Text>
        </View>
      )}

      {mode === 'start' && !destination ? (
        // 카카오 택시처럼: 지금 핀 자리를 출발지로 두고 바로 도착지를 찾는다
        <Pressable
          style={({ pressed }) => [styles.whereTo, pressed && styles.whereToPressed, !canPick && styles.disabled]}
          disabled={!canPick}
          onPress={() => commit('destination')}
        >
          <View style={[styles.dot, { backgroundColor: PIN_COLOR.destination }]} />
          <Text style={styles.whereToText}>어디로 갈까요?</Text>
          <Text style={styles.chevron}>›</Text>
        </Pressable>
      ) : (
        <GameButton
          label={mode === 'start' ? '여기서 출발' : '여기로 도착'}
          color={mode === 'start' ? 'green' : 'red'}
          size="md"
          icon={<Icon name={mode === 'start' ? 'flag' : 'finish'} size={34} />}
          disabled={!canPick}
          onPress={() => commit()}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  panel: {
    padding: 12,
    gap: 10,
    backgroundColor: '#f4f8ff',
    marginTop: -RADIUS,
    borderTopLeftRadius: RADIUS,
    borderTopRightRadius: RADIUS,
    borderWidth: BORDER,
    borderBottomWidth: 0,
    borderColor: INK,
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, borderRadius: 20, borderWidth: BORDER, borderBottomWidth: LIP, paddingHorizontal: 14 },
  pillPressed: { borderBottomWidth: BORDER, marginTop: LIP - BORDER },
  backPill: { backgroundColor: '#ffffff', borderColor: BLUE },
  pillText: { fontFamily: FONT.button, fontSize: 15, color: INK },
  locatePill: { backgroundColor: '#e3edff', borderColor: '#a9c3f2' },
  locateText: { fontFamily: FONT.button, fontSize: 14, color: BLUE },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#ffffff', borderRadius: 20, borderWidth: BORDER, borderBottomWidth: LIP, borderColor: BLUE, paddingLeft: 14, paddingRight: 10, paddingVertical: 10 },
  cardBad: { borderColor: '#e5484d', backgroundColor: '#fff1f1' },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: BORDER, borderColor: INK },
  cardBody: { flex: 1, gap: 2 },
  kind: { fontFamily: FONT.button, fontSize: 12, color: '#5b6593' },
  name: { fontFamily: FONT.button, fontSize: 18, color: INK },
  dim: { color: '#9aa3bd' },
  address: { fontFamily: FONT.body, fontSize: 12, color: '#6b7590' },
  note: { fontFamily: FONT.body, fontSize: 12, color: '#b45309' },
  noteBad: { color: '#dc2626' },
  search: { alignItems: 'center', justifyContent: 'center', width: 58, height: 58, borderRadius: 16, backgroundColor: '#eef4ff', borderWidth: BORDER, borderColor: '#c5d3ee' },
  searchPressed: { backgroundColor: '#dde7fb' },
  searchText: { fontFamily: FONT.button, fontSize: 12, color: INK },
  distance: { borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8, gap: 2 },
  distanceText: { fontFamily: FONT.button, fontSize: 14 },
  distanceDetail: { fontFamily: FONT.body, fontSize: 12, color: '#4b5578' },
  whereTo: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 64, backgroundColor: '#ffffff', borderRadius: 20, borderWidth: BORDER, borderBottomWidth: LIP, borderColor: INK, paddingHorizontal: 16 },
  whereToPressed: { borderBottomWidth: BORDER, marginTop: LIP - BORDER },
  whereToText: { flex: 1, fontFamily: FONT.title, fontSize: 20, color: INK },
  chevron: { fontFamily: FONT.button, fontSize: 30, color: INK, marginTop: -4 },
  disabled: { opacity: 0.5 },
})
