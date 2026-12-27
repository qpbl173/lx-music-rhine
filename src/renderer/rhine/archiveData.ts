// Phase 3B — maps real LX Music data into the 5-column × 8-slot looping 3D
// archive array. Read-only against LX stores; playback goes through the same
// public player/list actions used by LX's own UI.
import { reactive } from '@common/utils/vueTools'
import { LIST_IDS } from '@common/constants'
import { getListMusics } from '@renderer/store/list/listManage'
import { defaultList, loveList, tempList, userLists } from '@renderer/store/list/state'
import { addListMusics } from '@renderer/store/list/action'
import { listInfo as songListInfo } from '@renderer/store/songList/state'
import { getAndSetList } from '@renderer/store/songList/action'
import { boards, listDetailInfo as boardDetail } from '@renderer/store/leaderboard/state'
import { getBoardsList, getListDetail as getBoardDetail } from '@renderer/store/leaderboard/action'
import { listInfos as searchListInfos } from '@renderer/store/search/music/state'
import { searchText } from '@renderer/store/search/state'
import { playedList, playInfo, playMusicInfo } from '@renderer/store/player/state'
import { getLeaderboardSetting, getSongListSetting } from '@renderer/utils/data'
import { playList } from '@renderer/core/player'
import type { ArchiveTrackInfo } from './three/label'

export type ArchiveKind = 'track' | 'playlist' | 'board' | 'empty'

export interface ArchivePlaylistRef {
  id: string
  source: LX.OnlineSource
  name?: string
  img?: string
}

export interface ArchiveItem {
  key: string
  kind: ArchiveKind
  /** Archive file number shown as X-XXX (lane * 8 + slot + 1 in the deck). */
  index: number
  lane: number
  slot: number
  name: string
  subtitle: string
  album: string
  source: string
  coverUrl: string | null
  badge: string
  empty?: boolean
  isPlaying?: boolean
  listId?: string
  listIndex?: number
  music?: LX.Music.MusicInfo
  playlist?: ArchivePlaylistRef
}

export interface ArchiveColumnMeta {
  id: 'recent' | 'love' | 'playlist' | 'board' | 'search'
  en: string
  zh: string
  short: string
}

export const ARCHIVE_COLUMNS_META: ArchiveColumnMeta[] = [
  { id: 'recent', en: 'NOW PLAYING QUEUE', zh: '当前播放', short: 'QUEUE' },
  { id: 'love', en: 'SAVED ARCHIVE', zh: '我的收藏', short: 'SAVED' },
  { id: 'playlist', en: 'CURATED ARCHIVES', zh: '推荐歌单', short: 'PLAYLISTS' },
  { id: 'board', en: 'ACTIVE BOARDS', zh: '热门榜单', short: 'BOARDS' },
  { id: 'search', en: 'QUERY REGISTER', zh: '搜索档案', short: 'SEARCH' },
]

export const MAX_ARCHIVE_ROWS = 32
export const ARCHIVE_COLUMNS = 5
const KEY_LANE1_LIST_ID = 'rhine.lane1ListId'

function readLane1ListId(): string {
  try {
    const saved = window.localStorage.getItem(KEY_LANE1_LIST_ID)
    return saved?.length ? saved : LIST_IDS.LOVE
  } catch {
    return LIST_IDS.LOVE
  }
}

export const archiveDeck = reactive({
  columns: [[], [], [], [], []] as ArchiveItem[][],
  realCounts: [0, 0, 0, 0, 0] as number[],
  activeQueueName: '',
  activeQueueListId: '',
  playingSlotInLane0: -1,
  lane1ListId: readLane1ListId(),
  lane1ListName: '我的收藏',
  loaded: false,
})

export function setLane1ListId(listId: string) {
  const next = listId?.length ? listId : LIST_IDS.LOVE
  archiveDeck.lane1ListId = next
  try {
    window.localStorage.setItem(KEY_LANE1_LIST_ID, next)
  } catch { /* storage unavailable */ }
}

export interface Lane1ListOption {
  id: string
  name: string
  count: number
}

export async function getLane1ListOptions(): Promise<Lane1ListOption[]> {
  const options: Lane1ListOption[] = []
  let loveCount = 0
  try {
    const list = await getListMusics(LIST_IDS.LOVE)
    loveCount = Array.isArray(list) ? list.length : 0
  } catch { /* ignore */ }
  options.push({ id: LIST_IDS.LOVE, name: loveList.name || '我的收藏', count: loveCount })
  for (const userList of userLists) {
    let count = 0
    try {
      const list = await getListMusics(userList.id)
      count = Array.isArray(list) ? list.length : 0
    } catch { /* ignore */ }
    options.push({ id: userList.id, name: userList.name || '未命名歌单', count })
  }
  return options
}

const pad2 = (value: number) => String(Math.max(0, value)).padStart(2, '0')

function cellIndex(lane: number, slot: number) {
  return lane * MAX_ARCHIVE_ROWS + slot + 1
}

function makeEmpty(lane: number, slot: number, name?: string, subtitle?: string): ArchiveItem {
  const index = cellIndex(lane, slot)
  return {
    key: `empty-${lane}-${slot}`,
    kind: 'empty',
    index,
    lane,
    slot,
    name: name ?? 'EMPTY SLOT',
    subtitle: subtitle ?? 'ARCHIVE STANDBY',
    album: 'UNASSIGNED ARCHIVE',
    source: 'none',
    coverUrl: null,
    badge: 'EMPTY SLOT',
    empty: true,
  }
}

function trackToItem(
  music: LX.Music.MusicInfo | null | undefined,
  lane: number,
  slot: number,
  extras: Partial<ArchiveItem> = {},
): ArchiveItem | null {
  if (!music) return null
  const raw = music as unknown as {
    id?: string
    name?: string
    singer?: string
    source?: string
    interval?: string
    albumName?: string
    picUrl?: string
    meta?: { albumName?: string, picUrl?: string | null, qualitys?: unknown }
  }
  const index = cellIndex(lane, slot)
  return {
    key: `track-${lane}-${slot}-${raw.id ?? 'none'}-${extras.listId ?? extras.badge ?? ''}`,
    kind: 'track',
    index,
    lane,
    slot,
    name: raw.name ?? 'UNTITLED ARCHIVE',
    subtitle: raw.singer ?? 'UNKNOWN ARTIST',
    album: raw.meta?.albumName ?? raw.albumName ?? 'SINGLE ARCHIVE',
    source: raw.source ?? 'local',
    coverUrl: raw.meta?.picUrl ?? raw.picUrl ?? null,
    badge: extras.badge ?? 'TRACK',
    music,
    ...extras,
  }
}

function applyColumn(lane: number, items: Array<ArchiveItem | null>, empty: { name: string, subtitle: string }) {
  const valid = items.filter((item): item is ArchiveItem => !!item).slice(0, MAX_ARCHIVE_ROWS)
  if (!valid.length) {
    archiveDeck.realCounts[lane] = 0
    archiveDeck.columns[lane].splice(0, archiveDeck.columns[lane].length, makeEmpty(lane, 0, empty.name, empty.subtitle))
    return
  }
  archiveDeck.realCounts[lane] = valid.length
  const normalized = valid.map((source, slot) => ({
    ...source,
    key: `${source.key}#slot${slot}`,
    index: cellIndex(lane, slot),
    lane,
    slot,
  }))
  archiveDeck.columns[lane].splice(0, archiveDeck.columns[lane].length, ...normalized)
}

// ---------- column loaders ----------

function resolveQueueName(listId: string): string {
  if (listId === LIST_IDS.DEFAULT) return defaultList.name || '试听列表'
  if (listId === LIST_IDS.LOVE) return loveList.name || '我的收藏'
  if (listId === LIST_IDS.TEMP) {
    const meta = tempList.meta as { name?: string, id?: string, linkQuery?: { name?: string } } | undefined
    const name = meta?.name ?? meta?.linkQuery?.name
    return name?.trim().length ? name.trim() : '临时播放队列'
  }
  const found = userLists.find(item => item.id === listId)
  return found?.name || '当前歌单'
}

function currentPlayingMusicId(): string {
  const m = playMusicInfo.musicInfo as unknown as { id?: string } | null
  return m?.id ?? ''
}

async function loadRecentColumn() {
  const lane = 0
  const playingId = currentPlayingMusicId()
  const activeListId = playMusicInfo.listId
  if (activeListId) {
    try {
      const list = await getListMusics(activeListId)
      if (Array.isArray(list) && list.length > 0) {
        const queueName = resolveQueueName(activeListId)
        const rawIdx = Number(playInfo.playIndex ?? playInfo.playerPlayIndex ?? 0)
        const anchor = Number.isFinite(rawIdx) && rawIdx >= 0 ? Math.min(list.length - 1, Math.round(rawIdx)) : 0
        const half = Math.floor(MAX_ARCHIVE_ROWS / 2)
        const start = list.length <= MAX_ARCHIVE_ROWS
          ? 0
          : Math.max(0, Math.min(list.length - MAX_ARCHIVE_ROWS, anchor - half))
        const slice = list.slice(start, start + MAX_ARCHIVE_ROWS)
        const items: Array<ArchiveItem | null> = slice.map((music, offset) => {
          const isPlaying = !!playingId && music.id === playingId
          return trackToItem(music, lane, offset, {
            badge: isPlaying ? 'NOW PLAYING' : 'QUEUE',
            isPlaying,
            listId: activeListId,
            listIndex: start + offset,
          })
        })
        applyColumn(lane, items, {
          name: 'AWAITING SIGNAL', subtitle: 'PLAY OR ADD A TRACK',
        })
        archiveDeck.activeQueueName = queueName
        archiveDeck.activeQueueListId = activeListId
        archiveDeck.playingSlotInLane0 = archiveDeck.columns[lane].findIndex(item => item.isPlaying)
        return
      }
    } catch { /* IPC unavailable */ }
  }

  const items: ArchiveItem[] = []
  const seen = new Set<string>()
  const push = (music: LX.Music.MusicInfo | null | undefined, extras: Partial<ArchiveItem> = {}) => {
    if (!music || items.length >= MAX_ARCHIVE_ROWS) return
    const id = (music as { id?: string }).id ?? ''
    if (seen.has(id)) return
    seen.add(id)
    const isPlaying = !!playingId && id === playingId
    const item = trackToItem(music, lane, items.length, { ...extras, isPlaying })
    if (item) items.push(item)
  }
  const current = playMusicInfo.musicInfo as unknown as LX.Music.MusicInfo | null
  push(current, { badge: 'NOW PLAYING', isPlaying: true })
  for (let i = playedList.length - 1; i >= 0 && items.length < MAX_ARCHIVE_ROWS; i--) {
    const played = playedList[i]
    push(played?.musicInfo as unknown as LX.Music.MusicInfo | null, { badge: 'RECENT', listId: played?.listId ?? undefined })
  }
  try {
    const defaultTracks = await getListMusics(LIST_IDS.DEFAULT)
    defaultTracks.slice(0, MAX_ARCHIVE_ROWS).forEach((music, i) => {
      push(music, { badge: 'TRIAL', listId: LIST_IDS.DEFAULT, listIndex: i })
    })
  } catch { /* IPC unavailable */ }
  applyColumn(lane, items, {
    name: 'AWAITING SIGNAL', subtitle: 'PLAY OR ADD A TRACK',
  })
  archiveDeck.activeQueueName = ''
  archiveDeck.activeQueueListId = ''
  archiveDeck.playingSlotInLane0 = archiveDeck.columns[lane].findIndex(item => item.isPlaying)
}

async function loadLoveColumn() {
  const lane = 1
  const playingId = currentPlayingMusicId()
  let targetId = archiveDeck.lane1ListId || LIST_IDS.LOVE
  let targetName: string = loveList.name || '我的收藏'
  if (targetId !== LIST_IDS.LOVE) {
    const matched = userLists.find(item => item.id === targetId)
    if (matched) {
      targetName = matched.name || '自建歌单'
    } else {
      targetId = LIST_IDS.LOVE
      setLane1ListId(LIST_IDS.LOVE)
    }
  }
  archiveDeck.lane1ListName = targetName
  let items: Array<ArchiveItem | null> = []
  try {
    const list = await getListMusics(targetId)
    items = list.slice(0, MAX_ARCHIVE_ROWS).map((music, i) => trackToItem(music, lane, i, {
      badge: targetId === LIST_IDS.LOVE ? 'SAVED' : 'LIST',
      isPlaying: !!playingId && music.id === playingId,
      listId: targetId,
      listIndex: i,
    }))
  } catch { /* IPC unavailable */ }
  applyColumn(lane, items, {
    name: targetId === LIST_IDS.LOVE ? 'NO SAVED ARCHIVE' : 'EMPTY PLAYLIST',
    subtitle: targetId === LIST_IDS.LOVE ? 'DISCOVER TRACKS TO SAVE' : 'ADD TRACKS TO THIS LIST',
  })
}

async function loadPlaylistColumn() {
  const lane = 2
  let list = songListInfo.list
  try {
    if (!list.length) {
      const setting = await getSongListSetting() as { source: LX.OnlineSource, tagId?: string, sortId?: string }
      await getAndSetList(setting.source, setting.tagId ?? '', setting.sortId ?? '', 1)
      list = songListInfo.list
    }
  } catch { /* network/source unavailable: keep existing cache or fallback */ }
  const items = list.slice(0, MAX_ARCHIVE_ROWS).map((info, slot): ArchiveItem => ({
    key: `playlist-${info.id}-${slot}`,
    kind: 'playlist',
    index: cellIndex(lane, slot),
    lane,
    slot,
    name: info.name || 'UNTITLED PLAYLIST',
    subtitle: info.author || 'CURATED ARCHIVE',
    album: info.play_count ? `${info.play_count} PLAYS` : 'CURATED PLAYLIST',
    source: info.source || 'kw',
    coverUrl: info.img || null,
    badge: 'PLAYLIST',
    playlist: { id: info.id, source: info.source || 'kw', name: info.name, img: info.img },
  }))
  applyColumn(lane, items, {
    name: 'PLAYLIST CACHE EMPTY', subtitle: 'OPEN CURATED ARCHIVES',
  })
}

async function loadBoardColumn() {
  const lane = 3
  const items: Array<ArchiveItem | null> = []
  try {
    const setting = await getLeaderboardSetting() as { source: LX.OnlineSource, boardId?: string }
    const source = setting.source || 'kw'
    await getBoardsList(source)
    const boardList = boards[source]?.list ?? []
    const board = boardList.find(item => item.bangid === setting.boardId) ?? boardList[0]
    if (board) {
      let detailList = boardDetail.list
      if (!detailList.length || boardDetail.id !== `${source}__${board.bangid}`) {
        const detail = await getBoardDetail(`${source}__${board.bangid}`, 1)
        detailList = detail.list
      }
      const boardName = board.name || 'HOT BOARD'
      const playingId = currentPlayingMusicId()
      detailList.slice(0, MAX_ARCHIVE_ROWS).forEach((music, slot) => {
        const item = trackToItem(music, lane, slot, {
          badge: 'BOARD',
          album: boardName,
          isPlaying: !!playingId && music.id === playingId,
        })
        if (item) items.push(item)
      })
    }
  } catch { /* network/source unavailable */ }
  if (!items.filter(Boolean).length && boardDetail.list.length) {
    const playingId = currentPlayingMusicId()
    boardDetail.list.slice(0, MAX_ARCHIVE_ROWS).forEach((music, slot) => {
      const item = trackToItem(music, lane, slot, {
        badge: 'BOARD',
        album: 'ACTIVE BOARD',
        isPlaying: !!playingId && music.id === playingId,
      })
      if (item) items.push(item)
    })
  }
  applyColumn(lane, items, {
    name: 'BOARD CACHE EMPTY', subtitle: 'OPEN ACTIVE BOARDS',
  })
}

function loadSearchColumn() {
  const lane = 4
  const infos = searchListInfos as unknown as Record<string, { list?: LX.Music.MusicInfo[], key?: string | null }>
  const query = searchText.value.trim()
  let tracks: LX.Music.MusicInfo[] = infos.all?.list ?? []
  if (!tracks.length) {
    for (const source of Object.keys(infos)) {
      if (source === 'all') continue
      const list = infos[source]?.list
      if (list?.length) {
        tracks = list
        break
      }
    }
  }
  if (!query || !tracks.length) {
    const title = query ? 'NO MATCH IN REGISTER' : 'AWAITING QUERY'
    const sub = query ? `NO ARCHIVE FOR “${query.slice(0, 18)}”` : 'PRESS / TO SEARCH ARCHIVE'
    applyColumn(lane, [], { name: title, subtitle: sub })
    return
  }
  const playingId = currentPlayingMusicId()
  const items = tracks.slice(0, MAX_ARCHIVE_ROWS).map((music, slot) => trackToItem(music, lane, slot, {
    badge: 'QUERY',
    album: `QUERY / ${query}`,
    isPlaying: !!playingId && music.id === playingId,
  }))
  applyColumn(lane, items, { name: 'AWAITING QUERY', subtitle: 'PRESS / TO SEARCH ARCHIVE' })
}

let refreshing = false

async function runArchiveRefresh() {
  try {
    // Fast local columns first; network-backed columns emit as they resolve.
    await Promise.all([
      loadRecentColumn().catch(() => {}),
      loadLoveColumn().catch(() => {}),
      loadPlaylistColumn().catch(() => {}),
      loadBoardColumn().catch(() => {}),
    ])
    loadSearchColumn()
    archiveDeck.loaded = true
  } finally {
    refreshing = false
  }
}

export async function refreshArchiveDeck(force = false): Promise<void> {
  if (refreshing && !force) return Promise.resolve()
  refreshing = true
  return runArchiveRefresh()
}

// ---------- playback / navigation helpers ----------

export async function playArchiveItem(item: ArchiveItem): Promise<boolean> {
  if (item.kind !== 'track' || !item.music) return false
  const targetId = item.music.id
  const targetName = item.music.name
  const targetSinger = item.music.singer ?? ''
  const targetSource = item.source || item.music.source || ''
  const findIndex = (list: LX.Music.MusicInfo[]) => {
    let index = list.findIndex(music => music.id === targetId)
    if (index < 0) {
      index = list.findIndex(music =>
        music.name === targetName &&
        (music.singer ?? '') === targetSinger &&
        (!targetSource || music.source === targetSource),
      )
    }
    return index
  }
  const tryPlayInList = async(listId: string | undefined | null, preferIndex?: number): Promise<boolean> => {
    if (!listId) return false
    try {
      const list = await getListMusics(listId)
      let index = -1
      if (typeof preferIndex === 'number' && preferIndex >= 0 && list[preferIndex]?.id === targetId) index = preferIndex
      if (index < 0) index = findIndex(list)
      if (index < 0) return false
      playList(listId, index)
      return true
    } catch {
      return false
    }
  }
  if (await tryPlayInList(item.listId, item.listIndex)) return true
  if (await tryPlayInList(LIST_IDS.DEFAULT)) return true
  try {
    await addListMusics(LIST_IDS.DEFAULT, [item.music])
    for (let attempt = 0; attempt < 20; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 60))
      if (await tryPlayInList(LIST_IDS.DEFAULT)) return true
    }
  } catch (error) {
    console.warn('[rhine] playArchiveItem failed', error)
  }
  return false
}

export function archiveItemTrackInfo(item: ArchiveItem): ArchiveTrackInfo {
  return {
    index: item.index,
    name: item.name,
    singer: item.subtitle,
    album: item.album,
    source: item.source,
    coverUrl: item.coverUrl,
  }
}

export function archiveSourceLabel(item: ArchiveItem): string {
  const raw = item.source || 'none'
  const map: Record<string, string> = {
    kw: 'KW / 酷我音乐',
    kg: 'KG / 酷狗音乐',
    tx: 'TX / QQ音乐',
    wy: 'WY / 网易云音乐',
    mg: 'MG / 咪咕音乐',
    local: 'LOCAL / 本地文件',
    none: 'STANDBY / 未装载',
  }
  return map[raw] ?? raw.toUpperCase()
}

export function archiveColumnDrawerPath(lane: number): string {
  switch (lane) {
    case 0: return `/list?id=${encodeURIComponent(archiveDeck.activeQueueListId || LIST_IDS.DEFAULT)}`
    case 1: return `/list?id=${encodeURIComponent(archiveDeck.lane1ListId || LIST_IDS.LOVE)}`
    case 2: return '/songList/list'
    case 3: return '/leaderboard'
    case 4: return '/search'
    default: return '/songList/list'
  }
}

export function archiveItemDrawerPath(item: ArchiveItem): string | null {
  if (item.kind === 'playlist' && item.playlist) {
    const params = new URLSearchParams({
      source: item.playlist.source,
      id: item.playlist.id,
      page: '1',
    })
    if (item.playlist.img) params.set('picUrl', item.playlist.img)
    return `/songList/detail?${params.toString()}`
  }
  if (item.kind === 'empty') {
    if (item.lane === 4) return '/search'
    if (item.lane === 3) return '/leaderboard'
    return '/songList/list'
  }
  return null
}

export function archiveItemActionLabel(item: ArchiveItem): string {
  if (item.kind === 'track') return 'PLAY & INSPECT'
  if (item.kind === 'playlist') return 'OPEN PLAYLIST'
  if (item.lane === 1) return 'DISCOVER TRACKS / 去曲库添加收藏'
  if (item.lane === 0) return 'BROWSE ARCHIVE / 去发现音乐'
  if (item.lane === 4) return 'OPEN SEARCH / 打开搜索'
  if (item.lane === 3) return 'OPEN BOARDS / 打开榜单'
  return 'OPEN PLAYLISTS / 打开歌单'
}

export function archiveColumnLabel(lane: number) {
  return ARCHIVE_COLUMNS_META[Math.max(0, Math.min(ARCHIVE_COLUMNS_META.length - 1, lane))]
}

export function archiveItemNumber(item: ArchiveItem | undefined) {
  return String(item?.index ?? 1).padStart(3, '0')
}

export function archiveColumnCountLabel(lane: number) {
  return `${pad2(lane + 1)} / ${pad2(ARCHIVE_COLUMNS)}`
}
