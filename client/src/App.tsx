import { useCallback, useEffect, useState } from 'react'
import { StatusBar } from 'expo-status-bar'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import type { LatLng } from '@jikjwau/shared/types'
import { project, unproject } from '@jikjwau/shared/geo'
import { RoadScene } from './map/RoadScene'
import { CameraGestures } from './map/CameraGestures'
import { createCameraRig } from './map/cameraRig'
import { createScenePicker, pickGround } from './map/scenePicker'
import { useGame } from './store/game'
import { useMapTiles } from './store/mapTiles'
import { currentLatLng } from './lib/locate'
import { SetupPanel } from './ui/SetupPanel'
import { PinPanel } from './ui/PinPanel'
import { CenterPin } from './ui/CenterPin'
import { Compass } from './ui/Compass'
import { MapLoading } from './ui/MapLoading'
import { GamePanel } from './ui/GamePanel'
import { LobbyPanel } from './ui/LobbyPanel'
import { PlaceSheet } from './ui/PlaceSheet'
import { LoadingScreen } from './ui/LoadingScreen'
import { MainMenu } from './ui/MainMenu'
import { RecordsScreen } from './ui/RecordsScreen'
import { ClosetScreen } from './ui/ClosetScreen'
import { EmoteBar } from './ui/EmoteBar'
import { EmoteBubbles } from './ui/EmoteBubbles'
import { RoundOverlay } from './ui/RoundOverlay'
import { GameMenu } from './ui/GameMenu'
import { RouteBadge } from './ui/RouteBadge'
import { ArrivalCelebration } from './ui/ArrivalCelebration'
import { setBgm } from './lib/sound'
import { bootStep, markBootOk } from './lib/crashReport'
import { initAds } from './lib/ads'
import { useFonts } from 'expo-font'
import { FONT_FILES, FONT } from './ui/theme'

/** 출발지를 정했을 때 카메라 거리 */
const START_VIEW_DISTANCE_M = 350
const GAME_CAMERA = { distance: 160, pitch: 0.95 }

export default function App() {
  // 게임 글꼴(로고·버튼). 읽는 동안(아주 잠깐)은 하늘색 빈 화면
  const [fontsLoaded] = useFonts(FONT_FILES)
  const [rig] = useState(createCameraRig)
  const [picker] = useState(createScenePicker)
  const status = useGame((s) => s.status)
  const screen = useGame((s) => s.screen)
  const [booted, setBooted] = useState(false)
  const inGame = booted && screen === 'game'
  const playing = inGame && (status === 'playing' || status === 'ended')
  const pinMode = useGame((s) => s.pinMode)
  const placeSheet = useGame((s) => s.placeSheet)
  const start = useGame((s) => s.start)
  const mapOrigin = useMapTiles((s) => s.origin)
  const setup = inGame && status === 'setup'

  // 로딩 화면이 init(저장된 신원, 서버 연결, 하던 방으로 돌아가기)을 마치면 메뉴로
  const onBooted = useCallback(() => {
    // 여기까지 왔으면 "켜다가 꺼짐"이 아니다 (lib/crashReport)
    markBootOk()
    if (useGame.getState().screen === 'loading') useGame.getState().setScreen('menu')
    setBooted(true)
    // 광고: 동의 메시지·iOS 추적 허용 팝업을 거쳐 SDK 시작 (메뉴가 뜬 다음에)
    void initAds()
  }, [])

  useEffect(() => {
    if (fontsLoaded) bootStep('글꼴 준비 완료')
  }, [fontsLoaded])

  // BGM은 메뉴·기록실에서만
  useEffect(() => {
    setBgm(booted && screen !== 'game' && screen !== 'loading')
  }, [booted, screen])

  // 게임에 들어갈 때마다 일행 가까이에서 시작한다
  useEffect(() => {
    if (screen !== 'game') return
    rig.distance = GAME_CAMERA.distance
    rig.pitch = GAME_CAMERA.pitch
    rig.following = true
  }, [screen, rig])

  // 게임을 시작하면(또는 대기실에 들어가면) 일행·출발지를 따라간다
  useEffect(() => {
    if (status === 'playing' || status === 'lobby') rig.following = true
  }, [status, rig])

  // 화면 중심(카메라가 바라보는 곳)의 위경도. 월드 (x, z) → 로컬 (x, -z)
  const focusLatLng = (): LatLng => unproject({ x: rig.focus.x, y: -rig.focus.z }, useGame.getState().start.latLng)

  // 가장 가까운 "북쪽이 위" 각도로 되돌린다 (여러 바퀴 돌렸어도 되감기지 않게)
  const lookAt = (latLng: LatLng) => {
    const p = project(latLng, useGame.getState().start.latLng)
    rig.following = false
    rig.focus.set(p.x, 0, -p.y)
  }

  /**
   * 준비 화면에서 길게 누르기: 가운데 핀으로 고르는 중이면 그곳으로 지도를 옮기고,
   * 아니면 그곳에서 도착지(출발지가 없으면 출발지) 고르기를 시작한다
   */
  const pickAt = (x: number, y: number) => {
    const p = pickGround(picker, x, y)
    if (!p) return
    const { pinMode, startChosen, setPinMode } = useGame.getState()
    if (!pinMode) setPinMode(startChosen ? 'destination' : 'start')
    rig.following = false
    rig.focus.set(p.x, rig.focus.y, -p.y)
  }

  /** 가운데 핀의 "지금 위치": 출발지를 아직 안 정했으면 지도 기준점을 지금 위치로, 아니면 지도만 옮긴다 */
  const locateHere = async () => {
    const game = useGame.getState()
    if (!game.startChosen) {
      // 이미 지금 위치가 기준점이면 그 자리로 돌아오기만
      rig.following = true
      return game.locateStart()
    }
    try {
      lookAt(await currentLatLng())
    } catch (err) {
      useGame.setState({ locateError: (err as Error).message })
    }
  }

  /** 지도를 새 곳으로 옮겼을 때 주변을 다 그릴 때까지 덮는 로딩 화면 (값은 매번 새로 띄우기 위한 번호) */
  const [mapLoading, setMapLoading] = useState<number | null>(null)

  // 준비 중에 출발지(지도 기준점)가 바뀌면 그곳을 가운데에 둔다 (지금 위치를 찾았을 때, 출발지를 정하거나 맞바꿨을 때)
  useEffect(() => {
    if (status === 'setup') rig.following = true
  }, [start.latLng, status, rig])

  // 준비 중에 지도 기준점이 바뀌면 주변을 다 그릴 때까지 로딩 화면
  useEffect(() => {
    if (useGame.getState().status === 'setup' && mapOrigin) setMapLoading(Date.now())
  }, [mapOrigin])

  // 검색 창에서 정하면 늘 출발지 주변을 보여 준다. 목적지가 멀어도 멀리 축소하지 않는다
  // (멀리 축소하면 타일이 많아 느리게 조각조각 그려져서)
  const onPlaceChosen = () => {
    rig.following = true
    rig.distance = START_VIEW_DISTANCE_M
  }

  if (!fontsLoaded) return <View style={styles.fontWait} />

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <SafeAreaView style={styles.root} edges={['top', 'bottom', 'left', 'right']}>
          {/* 지도 + 아래 패널. 결과 창·꽃종이는 둘 다 덮는다 */}
          <View style={styles.gameArea}>
            <View style={styles.sceneWrap}>
              {/* 3D 지도는 게임 화면에서만 그린다. 메뉴·기록실·옷장에서는 멈춰 두고 그 화면이 덮는다 */}
              <RoadScene rig={rig} picker={picker} active={inGame} />
              {inGame && <CameraGestures rig={rig} onLongPress={status === 'setup' ? pickAt : undefined} />}
              {/* 카카오 택시처럼 지도 한가운데 고정 핀: 지도를 움직여 핀 아래를 출발지·도착지로 */}
              {setup && pinMode && !placeSheet && <CenterPin key={pinMode} rig={rig} mode={pinMode} />}

              {setup && <PlaceSheet near={focusLatLng} onChosen={onPlaceChosen} />}

              {/* 오른쪽 위 버튼들. 게임 중이면 맨 위에 메뉴 */}
              {inGame && (
                <>
                  <Compass rig={rig} top={playing ? 60 : 10} />
                  <Pressable style={[styles.roundButton, { top: playing ? 110 : 60 }]} onPress={() => (rig.following = true)}>
                    <Text style={styles.recenterText}>◎</Text>
                  </Pressable>
                </>
              )}
              {playing && (
                <>
                  {/* 왼쪽 위: 이번 판의 출발지·도착지 (중간에 들어와도 보이게) */}
                  <RouteBadge top={10} />
                  <EmoteBubbles picker={picker} />
                  <EmoteBar top={160} />
                  <GameMenu top={10} />
                </>
              )}
              {/* 준비·게임 패널은 둥근 모서리만큼 지도 위로 올라오니 그만큼 비켜 둔다 */}
              <Text style={[styles.attribution, inGame && status !== 'lobby' && styles.attributionRaised]}>© OpenStreetMap contributors</Text>
              {booted && screen === 'menu' && <MainMenu />}
            </View>

            {inGame &&
              (status === 'setup' ? (
                pinMode ? (
                  <PinPanel mode={pinMode} onLocate={locateHere} />
                ) : (
                  <SetupPanel />
                )
              ) : status === 'lobby' ? (
                <LobbyPanel />
              ) : (
                <GamePanel />
              ))}
            {playing && <RoundOverlay />}
            {playing && <ArrivalCelebration rig={rig} />}
            {inGame && mapLoading !== null && <MapLoading key={mapLoading} onDone={() => setMapLoading(null)} />}
          </View>
          {booted && screen === 'records' && <RecordsScreen />}
          {booted && screen === 'closet' && <ClosetScreen />}
          {/* 로딩 화면은 자기 상태바를 쓴다. 메뉴는 파란 하늘 그림 위라 흰 글자 */}
          <StatusBar style={screen === 'menu' ? 'light' : 'dark'} />
        </SafeAreaView>
        {!booted && <LoadingScreen onDone={onBooted} />}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#fff' },
  fontWait: { flex: 1, backgroundColor: '#7cc4f5' },
  gameArea: { flex: 1 },
  sceneWrap: { flex: 1 },
  roundButton: { position: 'absolute', right: 10, width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' },
  recenterText: { fontFamily: FONT.body, fontSize: 22, color: '#2563eb' },
  attributionRaised: { bottom: 30 },
  attribution: { fontFamily: FONT.body, position: 'absolute', right: 6, bottom: 4, fontSize: 10, color: '#374151' },
})
