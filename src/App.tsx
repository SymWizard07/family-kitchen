import { useEffect } from 'react'
import { GameView } from './components/GameView'
import { JoinScreen } from './components/JoinScreen'
import { Lobby } from './components/Lobby'
import { SeatingScreen } from './components/SeatingScreen'
import { WaitingRoom } from './components/WaitingRoom'
import { bindAudioUnlock, preloadSounds } from './game/sounds'
import { useGameStore } from './store/gameStore'
import { getStoredNickname } from './utils/identity'
import { preferLandscape } from './utils/orientation'
import './styles/theme.css'

export default function App() {
  const screen = useGameStore((s) => s.screen)
  const setNickname = useGameStore((s) => s.setNickname)
  const autoConnectFromUrl = useGameStore((s) => s.autoConnectFromUrl)

  useEffect(() => {
    setNickname(getStoredNickname())
    void autoConnectFromUrl()
    void preferLandscape()
  }, [setNickname, autoConnectFromUrl])

  useEffect(() => {
    preloadSounds()
    return bindAudioUnlock()
  }, [])

  useEffect(() => {
    if (
      screen === 'playing' ||
      screen === 'waiting' ||
      screen === 'joining' ||
      screen === 'seating'
    ) {
      void preferLandscape()
    }
  }, [screen])

  if (screen === 'lobby') return <Lobby />
  if (screen === 'joining') return <JoinScreen />
  if (screen === 'waiting') return <WaitingRoom />
  if (screen === 'seating') return <SeatingScreen />
  return <GameView />
}
