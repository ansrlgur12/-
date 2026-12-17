import { useState } from 'react'
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { useGame } from '../store/game'
import { PIN_COLOR } from './CenterPin'
import { BORDER, FONT, INK } from './theme'

/** 오른쪽 위 둥근 버튼(메뉴·나침반 등) 줄이 차지하는 너비: 버튼 42 + 여백 10 + 틈 10 */
const RIGHT_BUTTONS_W = 62

/**
 * 게임 화면 왼쪽 위: 이번 판의 출발지·도착지 이름.
 * 중간에 들어온 사람도 어디서 어디로 가는 판인지 알 수 있게 한다 (방 정보에 늘 들어 있다).
 * 긴 이름은 말줄임, 누르면 전체 이름을 펼친다.
 */
export function RouteBadge({ top }: { top: number }) {
  const start = useGame((s) => s.room?.start.name)
  const destination = useGame((s) => s.room?.destination.name)
  const [open, setOpen] = useState(false)
  const { width } = useWindowDimensions()

  if (!start || !destination) return null

  // 접었을 때는 화면 절반쯤까지만 (가운데 위 알림과 덜 겹치게), 펼치면 오른쪽 버튼 앞까지
  const maxWidth = open ? width - 10 - RIGHT_BUTTONS_W : Math.max(150, Math.min(260, width * 0.5))
  const lines = open ? undefined : 1

  return (
    <Pressable
      style={[styles.card, { top, maxWidth }]}
      onPress={() => setOpen((o) => !o)}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={`출발 ${start}, 도착 ${destination}`}
      accessibilityHint={open ? '눌러서 접기' : '눌러서 전체 이름 보기'}
    >
      <View style={styles.row}>
        <View style={[styles.dot, { backgroundColor: PIN_COLOR.start }]} />
        <Text style={styles.label}>출발</Text>
        <Text style={styles.name} numberOfLines={lines} ellipsizeMode="tail">
          {start}
        </Text>
      </View>
      <View style={styles.row}>
        <View style={[styles.dot, { backgroundColor: PIN_COLOR.destination }]} />
        <Text style={styles.label}>도착</Text>
        <Text style={styles.name} numberOfLines={lines} ellipsizeMode="tail">
          {destination}
        </Text>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    left: 10,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: 14,
    paddingVertical: 6,
    paddingHorizontal: 10,
    gap: 3,
  },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 5 },
  dot: { width: 10, height: 10, borderRadius: 5, borderWidth: BORDER - 0.5, borderColor: INK, marginTop: 4 },
  label: { fontFamily: FONT.body, fontSize: 12, lineHeight: 18, color: '#5b6593' },
  name: { fontFamily: FONT.body, fontSize: 13, lineHeight: 18, color: INK, flexShrink: 1 },
})
