import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import type { LatLng, PlaceResult } from '@jikjwau/shared/types'
import { project } from '@jikjwau/shared/geo'
import { reversePlace, searchPlaces } from '../api/place'
import { playEffect } from '../lib/sound'
import { currentLatLng } from '../lib/locate'
import { addRecentPlace, loadRecentPlaces, removeRecentPlace, type RecentPlace } from '../lib/recentPlaces'
import { useGame, type Spot } from '../store/game'
import { Icon, type IconName } from './Icon'
import { PIN_COLOR } from './CenterPin'
import { formatDistance } from './labels'
import { DISTANCE_COLOR, distanceLevel } from './placeNotes'
import { BORDER, FONT, INK, LIP } from './theme'

interface Props {
  /** 지도 화면 가운데 (출발지를 아직 안 골랐을 때 검색 기준) */
  near: () => LatLng
  /** 출발지·목적지를 정하면 지도를 그쪽으로 */
  onChosen: (kind: 'start' | 'destination', spot: Spot) => void
}

/** 글자를 멈추고 이만큼 지나면 검색한다 (검색 버튼 없이 쓰는 대로 결과가 바뀐다) */
const SEARCH_DELAY_MS = 350

/**
 * 출발지·도착지 검색 창 (카카오 택시의 주소 입력 화면처럼).
 * 위에 출발·도착 두 칸이 있고 지금 고르는 칸에 바로 글자를 쓴다. 쓰는 대로 결과가 나온다.
 * 아무것도 안 썼을 때는 지금 위치 · 지도에서 선택 · 최근 장소.
 * 도착지 결과에는 출발지에서의 거리와 난이도를 붙인다 (멀수록 도착이 매우 어렵다)
 */
export function PlaceSheet({ near, onChosen }: Props) {
  const sheet = useGame((s) => s.placeSheet)
  const start = useGame((s) => s.start)
  const startChosen = useGame((s) => s.startChosen)
  const destination = useGame((s) => s.destination)
  const { setPlaceSheet, setStart, setDestination, setPinMode, swapPlaces } = useGame()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<PlaceResult[] | null>(null)
  const [source, setSource] = useState<'kakao' | 'osm'>('kakao')
  const [loading, setLoading] = useState(false)
  const [locating, setLocating] = useState(false)
  const [error, setError] = useState<string>()
  const [recent, setRecent] = useState<RecentPlace[]>([])
  /** 늦게 도착한 예전 검색 결과를 버리기 위한 번호 */
  const searchId = useRef(0)

  // 칸이 바뀌면(출발 → 도착) 검색을 비우고 최근 장소를 다시 읽는다
  useEffect(() => {
    setQuery('')
    setResults(null)
    setError(undefined)
    if (sheet) void loadRecentPlaces().then(setRecent)
  }, [sheet])

  // 도착지는 출발지 근처부터 (결과의 거리도 출발지에서 잰 것)
  const nearLatLng = (): LatLng => (sheet === 'destination' && startChosen ? start.latLng : near())

  // 쓰는 대로 검색 (잠깐 멈추면)
  useEffect(() => {
    const q = query.trim()
    const id = ++searchId.current
    if (!sheet || !q) {
      setResults(null)
      setLoading(false)
      return
    }
    setLoading(true)
    const timer = setTimeout(() => {
      searchPlaces(q, nearLatLng())
        .then((res) => {
          if (id !== searchId.current) return
          setResults(res.places)
          setSource(res.source)
          setError(undefined)
        })
        .catch((err: Error) => {
          if (id === searchId.current) setError(err.message)
        })
        .finally(() => {
          if (id === searchId.current) setLoading(false)
        })
    }, SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
    // nearLatLng는 sheet·출발지로 정해진다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, sheet, startChosen, start.latLng])

  if (!sheet) return null
  const other = sheet === 'start' ? 'destination' : 'start'

  /** 도착지 고르기에서 출발지부터의 직선 거리 */
  const fromStart = (latLng: LatLng) => {
    if (sheet !== 'destination' || !startChosen) return null
    const p = project(latLng, start.latLng)
    return Math.hypot(p.x, p.y)
  }

  const choose = (spot: Spot) => {
    playEffect('tap')
    void addRecentPlace(spot)
    setPinMode(null)
    if (sheet === 'start') {
      setStart(spot)
      // 출발지를 정하면 도착지 칸으로 (이미 있으면 닫는다)
      setPlaceSheet(destination ? null : 'destination')
    } else {
      setDestination(spot)
      setPlaceSheet(null)
    }
    onChosen(sheet, spot)
  }

  const here = async () => {
    setLocating(true)
    setError(undefined)
    try {
      const latLng = await currentLatLng()
      const found = await reversePlace(latLng).catch(() => null)
      choose({ latLng, name: found ? `${found.name} (지금 위치)` : '지금 위치', address: found?.address })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLocating(false)
    }
  }

  /** 창을 닫고 지도 가운데 핀으로 고른다 */
  const pickOnMap = () => {
    playEffect('tap')
    setPlaceSheet(null)
    setPinMode(sheet)
  }

  const close = () => {
    // 출발지 없이 닫으면 지도 핀으로 출발지 고르기로 돌아간다
    if (!startChosen) setPinMode('start')
    setPlaceSheet(null)
  }

  const swap = () => {
    playEffect('tap')
    const nextStart = destination
    swapPlaces()
    if (nextStart) onChosen('start', nextStart)
  }

  const forget = (place: RecentPlace) => {
    void removeRecentPlace(place).then((list) => setRecent([...list]))
  }

  const fieldText = (kind: 'start' | 'destination') => {
    if (kind === 'start') return startChosen ? start.name : null
    return destination?.name ?? null
  }

  const canSwap = startChosen && !!destination

  // Modal은 앱의 SafeAreaProvider 밖에 그려져서 안에 따로 둬야 노치·홈 바를 피한다
  return (
    <Modal visible animationType="slide" onRequestClose={close}>
      <SafeAreaProvider>
        <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
          <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={styles.top}>
              <Pressable style={({ pressed }) => [styles.backButton, pressed && styles.backPressed]} onPress={close} hitSlop={8}>
                <Text style={styles.backText}>‹</Text>
              </Pressable>

              {/* 출발·도착 두 칸. 지금 고르는 칸에 글자를 쓰고, 다른 칸을 누르면 그 칸으로 */}
              <View style={styles.fields}>
                {(['start', 'destination'] as const).map((kind, i) => (
                  <View key={kind} style={[styles.field, i === 0 && styles.fieldDivider]}>
                    <View style={[styles.dot, { backgroundColor: PIN_COLOR[kind] }]} />
                    {kind === sheet ? (
                      <>
                        <TextInput
                          key={sheet}
                          style={styles.input}
                          value={query}
                          onChangeText={setQuery}
                          autoFocus
                          placeholder={fieldText(kind) ?? (kind === 'start' ? '출발지 검색' : '어디로 갈까요?')}
                          placeholderTextColor="#8a94b3"
                          returnKeyType="search"
                        />
                        {query.length > 0 && (
                          <Pressable onPress={() => setQuery('')} hitSlop={8} style={styles.clear}>
                            <Text style={styles.clearText}>✕</Text>
                          </Pressable>
                        )}
                      </>
                    ) : (
                      <Pressable
                        style={styles.fieldOther}
                        disabled={kind === 'destination' && !startChosen}
                        onPress={() => (playEffect('tap'), setPlaceSheet(kind))}
                      >
                        <Text style={[styles.fieldText, !fieldText(kind) && styles.fieldPlaceholder]} numberOfLines={1}>
                          {fieldText(kind) ?? (kind === 'start' ? '출발지를 골라 주세요' : '어디로 갈까요?')}
                        </Text>
                      </Pressable>
                    )}
                  </View>
                ))}
              </View>

              <Pressable style={({ pressed }) => [styles.swap, pressed && styles.backPressed, !canSwap && styles.disabled]} disabled={!canSwap} onPress={swap} hitSlop={6}>
                <Text style={styles.swapText}>⇅</Text>
              </Pressable>
            </View>

            <ScrollView style={styles.list} contentContainerStyle={styles.listContent} keyboardShouldPersistTaps="handled">
              {error && <Text style={styles.error}>{error}</Text>}

              {query.trim() ? (
                <>
                  {loading && !results && <ActivityIndicator style={styles.spinner} color={INK} />}
                  {results?.length === 0 && !loading && <Text style={styles.message}>검색 결과가 없어요. 다른 이름으로 찾아보세요</Text>}
                  {results?.map((p, i) => (
                    <PlaceRow
                      key={`${p.lat},${p.lng},${i}`}
                      name={p.name}
                      address={p.address}
                      distanceM={fromStart({ lat: p.lat, lng: p.lng }) ?? p.distanceM}
                      level={sheet === 'destination' && startChosen}
                      onPress={() => choose({ latLng: { lat: p.lat, lng: p.lng }, name: p.name, address: p.address })}
                    />
                  ))}
                  {results && source === 'osm' && <Text style={styles.source}>OpenStreetMap 검색 결과 (카카오 키를 설정하면 더 정확해요)</Text>}
                </>
              ) : (
                <>
                  <View style={styles.shortcuts}>
                    {sheet === 'start' && (
                      <Shortcut icon="pin" label={locating ? '위치를 찾는 중…' : '지금 위치'} disabled={locating} onPress={here} />
                    )}
                    <Shortcut icon="map" label="지도에서 선택" onPress={pickOnMap} />
                  </View>

                  {recent.length > 0 && <Text style={styles.sectionTitle}>최근 장소</Text>}
                  {recent.map((p) => (
                    <PlaceRow
                      key={`${p.name},${p.latLng.lat},${p.latLng.lng}`}
                      name={p.name}
                      address={p.address}
                      distanceM={fromStart(p.latLng) ?? undefined}
                      level={sheet === 'destination' && startChosen}
                      recent
                      onPress={() => choose({ latLng: p.latLng, name: p.name, address: p.address })}
                      onForget={() => forget(p)}
                    />
                  ))}
                  {recent.length === 0 && (
                    <Text style={styles.hint}>
                      {sheet === 'start' ? '출발할 곳 이름을 쓰면 바로 찾아 드려요' : '도착할 곳 이름을 쓰면 바로 찾아 드려요. 출발지와 가까울수록 도착하기 쉬워요'}
                    </Text>
                  )}
                </>
              )}
            </ScrollView>

            {sheet === 'destination' && !startChosen && (
              <Pressable style={styles.otherHint} onPress={() => setPlaceSheet(other)}>
                <Text style={styles.otherHintText}>출발지를 먼저 골라 주세요</Text>
              </Pressable>
            )}
          </KeyboardAvoidingView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  )
}

/** 지금 위치 · 지도에서 선택 같은 바로가기 버튼 */
function Shortcut({ icon, label, onPress, disabled }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable style={({ pressed }) => [styles.shortcut, pressed && styles.shortcutPressed, disabled && styles.disabled]} disabled={disabled} onPress={onPress}>
      <Icon name={icon} size={26} />
      <Text style={styles.shortcutText}>{label}</Text>
    </Pressable>
  )
}

interface RowProps {
  name: string
  address?: string
  distanceM?: number
  /** 도착지 고르기: 거리에 난이도를 붙이고, 너무 가까운 곳은 막는다 */
  level: boolean
  recent?: boolean
  onPress: () => void
  onForget?: () => void
}

/** 검색 결과·최근 장소 한 줄 */
function PlaceRow({ name, address, distanceM, level, recent, onPress, onForget }: RowProps) {
  const info = level && distanceM !== undefined ? distanceLevel(distanceM) : null
  const tooNear = info?.tone === 'bad'
  return (
    <Pressable style={({ pressed }) => [styles.row, pressed && styles.rowPressed, tooNear && styles.disabled]} disabled={tooNear} onPress={onPress}>
      <Icon name={recent ? 'stopwatch' : 'pin'} size={22} />
      <View style={styles.rowBody}>
        <Text style={styles.rowName} numberOfLines={1}>
          {name}
        </Text>
        {address ? (
          <Text style={styles.rowAddress} numberOfLines={1}>
            {address}
          </Text>
        ) : null}
      </View>
      <View style={styles.rowSide}>
        {distanceM !== undefined && <Text style={styles.rowDistance}>{formatDistance(distanceM)}</Text>}
        {info && (
          <Text style={[styles.level, { color: DISTANCE_COLOR[info.tone].fg, backgroundColor: DISTANCE_COLOR[info.tone].bg }]}>{info.label}</Text>
        )}
      </View>
      {onForget && (
        <Pressable onPress={onForget} hitSlop={10} style={styles.forget}>
          <Text style={styles.forgetText}>✕</Text>
        </Pressable>
      )}
    </Pressable>
  )
}

const BLUE = '#2f6fe0'

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f4f8ff' },
  fill: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingTop: 8, paddingBottom: 12, borderBottomWidth: BORDER, borderColor: '#dbe4f5', backgroundColor: '#ffffff' },
  backButton: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  backPressed: { backgroundColor: '#eef2fa' },
  backText: { fontFamily: FONT.button, fontSize: 34, color: INK, marginTop: -4 },
  fields: { flex: 1, backgroundColor: '#f4f8ff', borderRadius: 16, borderWidth: BORDER, borderColor: BLUE, overflow: 'hidden' },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 50, paddingLeft: 12, paddingRight: 8 },
  fieldDivider: { borderBottomWidth: 1, borderColor: '#c5d3ee' },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: BORDER, borderColor: INK },
  input: { flex: 1, fontFamily: FONT.body, fontSize: 17, color: INK, height: '100%' },
  clear: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#c5cbe0', alignItems: 'center', justifyContent: 'center' },
  clearText: { fontFamily: FONT.button, fontSize: 11, color: '#ffffff' },
  fieldOther: { flex: 1, height: '100%', justifyContent: 'center' },
  fieldText: { fontFamily: FONT.body, fontSize: 16, color: INK },
  fieldPlaceholder: { color: '#8a94b3' },
  swap: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  swapText: { fontFamily: FONT.button, fontSize: 24, color: INK },
  list: { flex: 1 },
  listContent: { paddingHorizontal: 14, paddingVertical: 12, gap: 8 },
  shortcuts: { flexDirection: 'row', gap: 8, marginBottom: 6 },
  shortcut: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 50, backgroundColor: '#ffffff', borderRadius: 16, borderWidth: BORDER, borderBottomWidth: LIP, borderColor: BLUE },
  shortcutPressed: { borderBottomWidth: BORDER, marginTop: LIP - BORDER },
  shortcutText: { fontFamily: FONT.button, fontSize: 16, color: INK },
  sectionTitle: { fontFamily: FONT.button, fontSize: 14, color: '#5b6593', paddingLeft: 4, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#ffffff', borderRadius: 16, borderWidth: 1, borderColor: '#dbe4f5', paddingHorizontal: 12, paddingVertical: 10 },
  rowPressed: { backgroundColor: '#eef4ff' },
  rowBody: { flex: 1, gap: 2 },
  rowName: { fontFamily: FONT.button, fontSize: 16, color: INK },
  rowAddress: { fontFamily: FONT.body, fontSize: 12, color: '#6b7590' },
  rowSide: { alignItems: 'flex-end', gap: 3 },
  rowDistance: { fontFamily: FONT.body, fontSize: 13, color: '#5b6593' },
  level: { fontFamily: FONT.button, fontSize: 11, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2, overflow: 'hidden' },
  forget: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center' },
  forgetText: { fontFamily: FONT.button, fontSize: 13, color: '#9aa3bd' },
  spinner: { paddingVertical: 20 },
  message: { fontFamily: FONT.body, padding: 16, color: '#5b6593', fontSize: 15, textAlign: 'center' },
  hint: { fontFamily: FONT.body, padding: 16, color: '#5b6593', fontSize: 14, textAlign: 'center' },
  error: { fontFamily: FONT.body, padding: 12, color: '#fff', backgroundColor: 'rgba(220,38,38,0.9)', borderRadius: 12, overflow: 'hidden', fontSize: 14, textAlign: 'center' },
  source: { fontFamily: FONT.body, padding: 8, color: '#5b6593', fontSize: 12, textAlign: 'center' },
  otherHint: { padding: 12, alignItems: 'center' },
  otherHintText: { fontFamily: FONT.button, fontSize: 14, color: '#b45309' },
  disabled: { opacity: 0.45 },
})
