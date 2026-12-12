
<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import {
  ref as dbRef,
  push,
  set,
  remove,
  onChildAdded,
  onChildChanged,
  onChildRemoved,
  onDisconnect
} from 'firebase/database'

const TILE_SIZE = 500

interface Point {
  x: number
  y: number
}

interface Stroke {
  id: string
  ownerUid: string
  color: string
  size: number
  points: Point[]
  tiles: string[]
  createdAt: number
}

const { $rt } = useNuxtApp()

const canvas = ref<HTMLCanvasElement | null>(null)
const viewport = ref<HTMLDivElement | null>(null)

const color = ref('#222222')
const brushSize = ref(5)
const tool = ref<'pen' | 'move' | 'eraser'>('pen')
const zoom = ref(1)
const canUndo = ref(false)
const connected = ref(false)

const strokes = new Map<string, Stroke>()
const tileMap = new Map<string, Set<string>>()
const activeStrokes = new Map<string, Stroke>()

let uid = ''
let ctx: CanvasRenderingContext2D | null = null
let observer: ResizeObserver | null = null
let unsubscribers: (() => void)[] = []

let offsetX = 0
let offsetY = 0
let isDrawing = false
let isPanning = false
let isErasing = false
let activePointerId: number | null = null

let currentStroke: Stroke | null = null
let lastPointer: Point | null = null
let panStart = { x: 0, y: 0 }
let initialOffset = { x: 0, y: 0 }

let width = 0
let height = 0
let dpr = 1

interface ActiveStrokeData {
  ownerUid: string
  color: string
  size: number
  points: Point[]
}

interface ActiveWriteState {
  pending: ActiveStrokeData | null
  timer: ReturnType<typeof setTimeout> | null
  chain: Promise<void>
}

// 획마다 별도 Firebase 경로와 전송 대기열을 사용한다.
// 이전 획의 저장/정리 작업이 다음 획의 실시간 데이터를 건드리지 않는다.
const activeWriteStates = new Map<string, ActiveWriteState>()
let renderFrame = 0
const deletingIds = new Set<string>()
let connectionErrorShown = false

function handleRealtimeError(error: Error) {
  console.error('Realtime Database 연결 실패:', error)
  connected.value = false

  if (!connectionErrorShown) {
    connectionErrorShown = true
    alert('Realtime Database에 연결할 수 없습니다. Firebase Realtime Database 규칙에서 canvas 경로의 읽기/쓰기를 허용했는지 확인해주세요.')
  }
}

function tileKey(x: number, y: number) {
  return `${x}_${y}`
}

function screenToWorld(clientX: number, clientY: number): Point {
  const rect = canvas.value!.getBoundingClientRect()

  return {
    x: (clientX - rect.left - offsetX) / zoom.value,
    y: (clientY - rect.top - offsetY) / zoom.value
  }
}

function getVisibleTiles() {
  const left = -offsetX / zoom.value
  const top = -offsetY / zoom.value
  const right = (width - offsetX) / zoom.value
  const bottom = (height - offsetY) / zoom.value

  const minX = Math.floor(left / TILE_SIZE)
  const minY = Math.floor(top / TILE_SIZE)
  const maxX = Math.floor(right / TILE_SIZE)
  const maxY = Math.floor(bottom / TILE_SIZE)

  const result = new Set<string>()

  for (let x = minX; x <= maxX; x++) {
    for (let y = minY; y <= maxY; y++) {
      result.add(tileKey(x, y))
    }
  }

  return result
}

function indexStroke(stroke: Stroke) {
  const tiles = new Set<string>()

  for (let i = 0; i < stroke.points.length; i++) {
    const point = stroke.points[i]

    const tx = Math.floor(point.x / TILE_SIZE)
    const ty = Math.floor(point.y / TILE_SIZE)

    tiles.add(tileKey(tx, ty))

    if (i > 0) {
      const prev = stroke.points[i - 1]

      const minX = Math.floor(Math.min(prev.x, point.x) / TILE_SIZE)
      const maxX = Math.floor(Math.max(prev.x, point.x) / TILE_SIZE)
      const minY = Math.floor(Math.min(prev.y, point.y) / TILE_SIZE)
      const maxY = Math.floor(Math.max(prev.y, point.y) / TILE_SIZE)

      for (let x = minX; x <= maxX; x++) {
        for (let y = minY; y <= maxY; y++) {
          tiles.add(tileKey(x, y))
        }
      }
    }
  }

  stroke.tiles = [...tiles]

  for (const key of tiles) {
    if (!tileMap.has(key)) {
      tileMap.set(key, new Set())
    }

    tileMap.get(key)!.add(stroke.id)
  }
}

function removeStrokeLocal(id: string) {
  const stroke = strokes.get(id)
  if (!stroke) return

  strokes.delete(id)

  for (const key of stroke.tiles) {
    const ids = tileMap.get(key)
    if (!ids) continue

    ids.delete(id)

    if (ids.size === 0) {
      tileMap.delete(key)
    }
  }

  updateUndoState()
}

function addStrokeLocal(stroke: Stroke) {
  removeStrokeLocal(stroke.id)

  strokes.set(stroke.id, stroke)
  indexStroke(stroke)
  updateUndoState()
}

function updateUndoState() {
  canUndo.value = [...strokes.values()].some(
    stroke => stroke.ownerUid === uid
  )
}

function drawStroke(stroke: Stroke) {
  if (!ctx || stroke.points.length === 0) return

  ctx.beginPath()
  ctx.strokeStyle = stroke.color
  ctx.lineWidth = stroke.size
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  ctx.moveTo(stroke.points[0].x, stroke.points[0].y)

  if (stroke.points.length === 1) {
    ctx.lineTo(
      stroke.points[0].x + 0.01,
      stroke.points[0].y + 0.01
    )
  } else {
    for (let i = 1; i < stroke.points.length; i++) {
      const point = stroke.points[i]
      ctx.lineTo(point.x, point.y)
    }
  }

  ctx.stroke()
}

function render() {
  if (!ctx || !canvas.value) return

  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, width * dpr, height * dpr)

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width * dpr, height * dpr)

  ctx.setTransform(
    dpr * zoom.value,
    0,
    0,
    dpr * zoom.value,
    dpr * offsetX,
    dpr * offsetY
  )

  const left = -offsetX / zoom.value
  const top = -offsetY / zoom.value
  const right = (width - offsetX) / zoom.value
  const bottom = (height - offsetY) / zoom.value

  const minX = Math.floor(left / TILE_SIZE)
  const minY = Math.floor(top / TILE_SIZE)
  const maxX = Math.floor(right / TILE_SIZE)
  const maxY = Math.floor(bottom / TILE_SIZE)

  ctx.strokeStyle = '#eeeeee'
  ctx.lineWidth = 1 / zoom.value

  for (let x = minX; x <= maxX + 1; x++) {
    ctx.beginPath()
    ctx.moveTo(x * TILE_SIZE, top)
    ctx.lineTo(x * TILE_SIZE, bottom)
    ctx.stroke()
  }

  for (let y = minY; y <= maxY + 1; y++) {
    ctx.beginPath()
    ctx.moveTo(left, y * TILE_SIZE)
    ctx.lineTo(right, y * TILE_SIZE)
    ctx.stroke()
  }

  const visibleTiles = getVisibleTiles()
  const visibleStrokeIds = new Set<string>()

  for (const key of visibleTiles) {
    const ids = tileMap.get(key)
    if (!ids) continue

    for (const id of ids) {
      visibleStrokeIds.add(id)
    }
  }

  for (const id of visibleStrokeIds) {
    const stroke = strokes.get(id)
    if (stroke) drawStroke(stroke)
  }

  // 다른 브라우저에서 작성 중인 획
  for (const stroke of activeStrokes.values()) {
    if (stroke.ownerUid !== uid) drawStroke(stroke)
  }

  // 현재 사용자가 그리고 있는 획
  if (currentStroke) {
    drawStroke(currentStroke)
  }
}

function resizeCanvas() {
  if (!canvas.value || !viewport.value) return

  const rect = viewport.value.getBoundingClientRect()

  width = rect.width
  height = rect.height
  dpr = Math.min(window.devicePixelRatio || 1, 2)

  canvas.value.width = Math.round(width * dpr)
  canvas.value.height = Math.round(height * dpr)

  render()
}

// 획별로 최신 좌표만 보관하고, Firebase 쓰기는 해당 획 안에서 순서대로 처리한다.
function getActiveWriteState(strokeId: string): ActiveWriteState {
  let state = activeWriteStates.get(strokeId)

  if (!state) {
    state = {
      pending: null,
      timer: null,
      chain: Promise.resolve()
    }
    activeWriteStates.set(strokeId, state)
  }

  return state
}

function scheduleActiveFlush(strokeId: string, state: ActiveWriteState) {
  if (state.timer || !state.pending) return

  state.timer = setTimeout(() => {
    state.timer = null
    void flushActiveStroke(strokeId)
  }, 80)
}

function queueActiveStroke(stroke: Stroke) {
  const state = getActiveWriteState(stroke.id)

  state.pending = {
    ownerUid: uid,
    color: stroke.color,
    size: stroke.size,
    points: stroke.points.map(point => ({ ...point }))
  }

  scheduleActiveFlush(stroke.id, state)
}

async function flushActiveStroke(strokeId: string, force = false) {
  const state = activeWriteStates.get(strokeId)
  if (!state) return

  if (state.timer) {
    clearTimeout(state.timer)
    state.timer = null
  }

  // force일 때는 현재 전송 중인 요청과 대기 중인 최신 좌표까지 모두 끝낸다.
  do {
    const data = state.pending
    if (!data) break

    state.pending = null

    const nextWrite = state.chain.then(() =>
      set(dbRef($rt, `canvas/activeStrokes/${strokeId}`), data)
    )

    state.chain = nextWrite.catch(error => {
      console.error('실시간 획 전송 실패:', error)
    })

    await state.chain
  } while (force && state.pending)

  // 이미 진행 중인 일반 전송이 있다면 pointerup에서는 반드시 완료를 기다린다.
  if (force) {
    await state.chain
  }

  if (state.pending) {
    scheduleActiveFlush(strokeId, state)
  }
}

function clearActiveWriteState(strokeId: string) {
  const state = activeWriteStates.get(strokeId)
  if (!state) return

  if (state.timer) clearTimeout(state.timer)
  activeWriteStates.delete(strokeId)
}

// 완성된 획은 고유 ID를 가진 active 경로에서 별도로 전송한다.
async function saveCompletedStroke(stroke: Stroke) {
  const activeStrokeId = stroke.id
  const activeRef = dbRef($rt, `canvas/activeStrokes/${activeStrokeId}`)
  const strokeRef = push(dbRef($rt, 'canvas/strokes'))

  const completedStroke: Stroke = {
    ...stroke,
    id: strokeRef.key!,
    ownerUid: uid,
    createdAt: Date.now(),
    tiles: []
  }

  // 네트워크 응답을 기다리기 전에 화면에는 완성된 획으로 반영한다.
  addStrokeLocal(completedStroke)
  render()

  try {
    await flushActiveStroke(activeStrokeId, true)

    await set(strokeRef, {
      ownerUid: uid,
      color: completedStroke.color,
      size: completedStroke.size,
      points: completedStroke.points,
      createdAt: completedStroke.createdAt
    })

    await remove(activeRef)
    await onDisconnect(activeRef).cancel()
  } catch (error) {
    console.error('획 저장 실패:', error)
    removeStrokeLocal(completedStroke.id)
    render()
    alert('그림 저장에 실패했습니다. 연결 상태를 확인해주세요.')
  } finally {
    clearActiveWriteState(activeStrokeId)
  }
}

function requestRender() {
  if (renderFrame) return

  renderFrame = requestAnimationFrame(() => {
    renderFrame = 0
    render()
  })
}

function pointerDown(event: PointerEvent) {
  if (!canvas.value || !uid) return

  // 한 번에 하나의 포인터만 캔버스를 조작하도록 한다.
  if (activePointerId !== null) return

  event.preventDefault()
  canvas.value.setPointerCapture(event.pointerId)
  activePointerId = event.pointerId

  if (tool.value === 'move' || event.button === 1) {
    isPanning = true

    panStart = {
      x: event.clientX,
      y: event.clientY
    }

    initialOffset = {
      x: offsetX,
      y: offsetY
    }

    return
  }

  if (event.button !== 0) return

  const point = screenToWorld(event.clientX, event.clientY)

  if (tool.value === 'eraser') {
    isErasing = true
    eraseAt(point)
    return
  }

  isDrawing = true

  currentStroke = {
    id: crypto.randomUUID(),
    ownerUid: uid,
    color: color.value,
    size: brushSize.value,
    points: [point],
    tiles: [],
    createdAt: Date.now()
  }

  lastPointer = point

  // 작성 중 브라우저 연결이 끊기면 해당 획의 임시 데이터만 정리한다.
  onDisconnect(
    dbRef($rt, `canvas/activeStrokes/${currentStroke.id}`)
  ).remove().catch(error => {
    console.error('임시 획 연결 종료 정리 등록 실패:', error)
  })

  queueActiveStroke(currentStroke)
  render()
}

function pointerMove(event: PointerEvent) {
  if (activePointerId !== event.pointerId) return

  if (isPanning) {
    offsetX = initialOffset.x + event.clientX - panStart.x
    offsetY = initialOffset.y + event.clientY - panStart.y

    render()
    return
  }

  if (isErasing) {
    eraseAt(screenToWorld(event.clientX, event.clientY))
    return
  }

  if (!isDrawing || !currentStroke) return

  // 브라우저가 한 번의 pointermove에 합쳐 둔 중간 좌표까지 모두 사용한다.
  const samples = event.getCoalescedEvents?.() ?? [event]
  let changed = false

  for (const sample of samples) {
    const point = screenToWorld(sample.clientX, sample.clientY)

    if (lastPointer) {
      const dx = point.x - lastPointer.x
      const dy = point.y - lastPointer.y

      // 동일 좌표만 제외하고 짧은 이동도 보존한다.
      if (dx === 0 && dy === 0) continue
    }

    currentStroke.points.push(point)
    lastPointer = point
    changed = true
  }

  if (!changed) return

  queueActiveStroke(currentStroke)
  requestRender()
}

function finishPointer(event: PointerEvent) {
  if (activePointerId !== event.pointerId) return

  let completed: Stroke | null = null

  if (isDrawing && currentStroke) {
    // pointerup 위치가 마지막 pointermove에 포함되지 않은 경우도 보존한다.
    const finalPoint = screenToWorld(event.clientX, event.clientY)
    const previousPoint = currentStroke.points[currentStroke.points.length - 1]

    if (
      !previousPoint ||
      finalPoint.x !== previousPoint.x ||
      finalPoint.y !== previousPoint.y
    ) {
      currentStroke.points.push(finalPoint)
    }

    completed = currentStroke
    currentStroke = null
  }

  // 중요: Firebase 저장을 기다리지 않고 포인터 상태를 즉시 해제한다.
  // 따라서 이전 획의 네트워크 요청이 다음 획의 상태를 초기화하지 않는다.
  isDrawing = false
  isPanning = false
  isErasing = false
  activePointerId = null
  lastPointer = null

  render()

  if (completed) {
    void saveCompletedStroke(completed)
  }
}

// 선분과 점 사이 거리
function distanceToSegment(point: Point, a: Point, b: Point) {
  const dx = b.x - a.x
  const dy = b.y - a.y

  if (dx === 0 && dy === 0) {
    return Math.hypot(point.x - a.x, point.y - a.y)
  }

  const t = Math.max(
    0,
    Math.min(
      1,
      ((point.x - a.x) * dx + (point.y - a.y) * dy) /
        (dx * dx + dy * dy)
    )
  )

  const nearestX = a.x + t * dx
  const nearestY = a.y + t * dy

  return Math.hypot(
    point.x - nearestX,
    point.y - nearestY
  )
}

function strokeTouchesPoint(stroke: Stroke, point: Point) {
  const radius = brushSize.value / 2 + stroke.size / 2

  if (stroke.points.length === 1) {
    return Math.hypot(
      point.x - stroke.points[0].x,
      point.y - stroke.points[0].y
    ) <= radius
  }

  for (let i = 1; i < stroke.points.length; i++) {
    if (
      distanceToSegment(
        point,
        stroke.points[i - 1],
        stroke.points[i]
      ) <= radius
    ) {
      return true
    }
  }

  return false
}

// 본인이 작성한 획만 삭제
async function eraseAt(point: Point) {
  const targets = [...strokes.values()].filter(
    stroke =>
      stroke.ownerUid === uid &&
      !deletingIds.has(stroke.id) &&
      strokeTouchesPoint(stroke, point)
  )

  for (const stroke of targets) {
    deletingIds.add(stroke.id)
    removeStrokeLocal(stroke.id)
    render()

    try {
      await remove(
        dbRef($rt, `canvas/strokes/${stroke.id}`)
      )
    } catch (error) {
      console.error('획 삭제 실패:', error)
    } finally {
      deletingIds.delete(stroke.id)
    }
  }
}

async function undo() {
  const ownStrokes = [...strokes.values()]
    .filter(stroke => stroke.ownerUid === uid)
    .sort((a, b) => b.createdAt - a.createdAt)

  const last = ownStrokes[0]
  if (!last) return

  removeStrokeLocal(last.id)
  render()

  try {
    await remove(
      dbRef($rt, `canvas/strokes/${last.id}`)
    )
  } catch (error) {
    console.error('실행 취소 실패:', error)
  }
}

function changeZoom(event: WheelEvent) {
  event.preventDefault()

  if (!canvas.value) return

  const rect = canvas.value.getBoundingClientRect()

  const mouseX = event.clientX - rect.left
  const mouseY = event.clientY - rect.top

  const oldZoom = zoom.value
  const nextZoom = Math.min(
    3,
    Math.max(0.25, oldZoom * (event.deltaY < 0 ? 1.1 : 0.9))
  )

  const worldX = (mouseX - offsetX) / oldZoom
  const worldY = (mouseY - offsetY) / oldZoom

  zoom.value = nextZoom

  offsetX = mouseX - worldX * nextZoom
  offsetY = mouseY - worldY * nextZoom

  render()
}

function resetView() {
  zoom.value = 1
  offsetX = 0
  offsetY = 0
  render()
}

// Firebase 실시간 구독
function subscribeToCanvas() {
  const strokesRef = dbRef($rt, 'canvas/strokes')

  unsubscribers.push(
    onChildAdded(strokesRef, snapshot => {
      const data = snapshot.val()
      if (!data) return

      const stroke: Stroke = {
        id: snapshot.key!,
        ownerUid: data.ownerUid,
        color: data.color,
        size: data.size,
        points: data.points ?? [],
        tiles: [],
        createdAt: data.createdAt ?? 0
      }

      addStrokeLocal(stroke)
      render()
    }, handleRealtimeError),

    onChildChanged(strokesRef, snapshot => {
      const data = snapshot.val()
      if (!data) return

      addStrokeLocal({
        id: snapshot.key!,
        ownerUid: data.ownerUid,
        color: data.color,
        size: data.size,
        points: data.points ?? [],
        tiles: [],
        createdAt: data.createdAt ?? 0
      })

      render()
    }, handleRealtimeError),

    onChildRemoved(strokesRef, snapshot => {
      removeStrokeLocal(snapshot.key!)
      render()
    }, handleRealtimeError)
  )

  const activeRef = dbRef($rt, 'canvas/activeStrokes')

  function updateRemoteActiveStroke(snapshot: any) {
    const activeId = snapshot.key!
    const data = snapshot.val()

    // ownerUid가 없는 항목은 이전 버전에서 남은 임시 데이터이므로 표시하지 않는다.
    if (!data || !data.ownerUid || data.ownerUid === uid) {
      activeStrokes.delete(activeId)
      render()
      return
    }

    activeStrokes.set(activeId, {
      id: activeId,
      ownerUid: data.ownerUid ?? '',
      color: data.color,
      size: data.size,
      points: data.points ?? [],
      tiles: [],
      createdAt: 0
    })

    render()
  }

  unsubscribers.push(
    onChildAdded(activeRef, updateRemoteActiveStroke, handleRealtimeError),
    onChildChanged(activeRef, updateRemoteActiveStroke, handleRealtimeError),
    onChildRemoved(activeRef, snapshot => {
      activeStrokes.delete(snapshot.key!)
      render()
    }, handleRealtimeError)
  )
}

async function initializeCanvas() {
  try {
    // Firebase 로그인 없이 브라우저별 임시 ID를 사용한다.
    // 이 ID는 획의 작성자를 구분하기 위한 용도이며 보안 인증 수단은 아니다.
    const storageKey = 'drawingGuestId'
    let guestId = localStorage.getItem(storageKey)

    if (!guestId) {
      guestId = crypto.randomUUID()
      localStorage.setItem(storageKey, guestId)
    }

    uid = guestId

    subscribeToCanvas()
    connected.value = true
  } catch (error) {
    console.error('Firebase 연결 실패:', error)
    connected.value = false
    alert('Firebase 연결에 실패했습니다. Realtime Database 규칙과 databaseURL을 확인해주세요.')
  }
}

onMounted(async () => {
  if (!canvas.value) return

  ctx = canvas.value.getContext('2d')

  observer = new ResizeObserver(resizeCanvas)

  if (viewport.value) {
    observer.observe(viewport.value)
  }

  resizeCanvas()
  await initializeCanvas()
})

onBeforeUnmount(() => {
  observer?.disconnect()

  if (renderFrame) cancelAnimationFrame(renderFrame)

  for (const unsubscribe of unsubscribers) {
    unsubscribe()
  }

  // 이 페이지 인스턴스가 사용하던 임시 획 데이터만 정리한다.
  for (const [strokeId, state] of activeWriteStates) {
    if (state.timer) clearTimeout(state.timer)

    remove(
      dbRef($rt, `canvas/activeStrokes/${strokeId}`)
    ).catch(console.error)
  }

  activeWriteStates.clear()
})
</script>

<template>
  <section class="drawing-guestbook">
    <div class="toolbar">
      <div class="tool-group">
        <button
          :class="{ active: tool === 'pen' }"
          @click="tool = 'pen'"
        >
          펜
        </button>

        <button
          :class="{ active: tool === 'eraser' }"
          @click="tool = 'eraser'"
        >
          지우개
        </button>

        <button
          :class="{ active: tool === 'move' }"
          @click="tool = 'move'"
        >
          이동
        </button>

        <button
          :disabled="!canUndo"
          @click="undo"
        >
          ↶ 실행 취소
        </button>
      </div>

      <div class="tool-group">
        <label class="color-picker">
          <span>색상</span>
          <input v-model="color" type="color">
        </label>

        <label class="size-picker">
          <span>{{ tool === 'eraser' ? '지우개 크기' : '굵기' }}</span>
          <input
            v-model.number="brushSize"
            type="range"
            min="1"
            max="30"
          >
          <span>{{ brushSize }}px</span>
        </label>
      </div>
    </div>

    <div
      ref="viewport"
      class="canvas-viewport"
      :class="{
        'is-moving': tool === 'move',
        'is-erasing': tool === 'eraser'
      }"
    >
      <canvas
        ref="canvas"
        class="drawing-canvas"
        @pointerdown="pointerDown"
        @pointermove="pointerMove"
        @pointerup="finishPointer"
        @pointercancel="finishPointer"
        @wheel="changeZoom"
        @contextmenu.prevent
      />
    </div>

    <div class="canvas-footer">
      <span>
        {{ connected ? '실시간 연결됨' : '서버와 연결 중...' }}
      </span>

      <div class="zoom-controls">
        <span>{{ Math.round(zoom * 100) }}%</span>
        <button @click="resetView">화면 초기화</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.drawing-guestbook {
  width: 100%;
  border: 1px solid #e5e5e5;
  border-radius: 10px;
  overflow: hidden;
  background: white;
}

.toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  padding: 12px;
  border-bottom: 1px solid #eee;
}

.tool-group {
  display: flex;
  align-items: center;
  gap: 8px;
}

.toolbar button,
.canvas-footer button {
  padding: 7px 12px;
  border: 1px solid #ddd;
  border-radius: 6px;
  background: white;
  cursor: pointer;
  color: #333;
}

.toolbar button.active {
  background: #fce7f3;
  border-color: #f9a8d4;
}

.toolbar button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.color-picker,
.size-picker {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 13px;
}

.color-picker input {
  width: 32px;
  height: 30px;
  border: none;
  background: transparent;
  cursor: pointer;
}

.size-picker input {
  width: 85px;
}

.canvas-viewport {
  width: 100%;
  height: 600px;
  overflow: hidden;
  background: white;
  touch-action: none;
}

.drawing-canvas {
  display: block;
  width: 100%;
  height: 100%;
  cursor: crosshair;
  touch-action: none;
}

.canvas-viewport.is-moving .drawing-canvas {
  cursor: grab;
}

.canvas-viewport.is-erasing .drawing-canvas {
  cursor: cell;
}

.canvas-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  padding: 10px 12px;
  border-top: 1px solid #eee;
  color: #777;
  font-size: 12px;
}

.zoom-controls {
  display: flex;
  align-items: center;
  gap: 12px;
}

@media (max-width: 600px) {
  .canvas-viewport {
    height: 450px;
  }

  .toolbar {
    align-items: flex-start;
  }
}
</style>