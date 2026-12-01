import { useEffect, useRef, useState } from 'react';
import { HudOverlay } from './components/HudOverlay';
import { MenuOverlay } from './components/MenuOverlay';
import { GameEngine } from './game/GameEngine';
import { CrosshairConfig, HudSnapshot, RadarBlock } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  mode: 'bots',
  phase: 'menu',
  onlineStatus: 'idle',
  roomCode: '',
  pingMs: 0,
  countdownSec: 0,
  opponentConnected: false,
  rematchRequestedByMe: false,
  rematchRequestedByOpponent: false,
  pointerLocked: false,
  hp: 100,
  armor: 100,
  activeWeapon: 'rifle',
  ammoMag: 30,
  ammoReserve: 90,
  smokeCount: 2,
  flashCount: 2,
  isScoped: false,
  isReloading: false,
  reloadProgress: 0,
  isCrouching: false,
  isWalking: false,
  speedNorm: 0,
  crosshairGap: 6,
  kills: 0,
  deaths: 0,
  roundsWon: 0,
  roundsLost: 0,
  botsAlive: 5,
  totalBots: 5,
  roundTimeLeft: 120,
  hitMarker: 'none',
  headshotBanner: 0,
  multiKill: null,
  damageFlash: 0,
  damageAngle: 0,
  flashAlpha: 0,
  killfeed: [],
  playerX: 0,
  playerZ: 27.5,
  playerYaw: Math.PI,
  radarBots: [],
  scoreboard: [],
  fps: 60,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [radarData, setRadarData] = useState<{ blocks: RadarBlock[]; halfSize: number }>({
    blocks: [],
    halfSize: 32,
  });
  const [sensitivity, setSensitivity] = useState(1.0);
  const [volume, setVolume] = useState(0.7);
  const [muted, setMuted] = useState(false);
  const [crosshair, setCrosshair] = useState<CrosshairConfig>({
    color: '#4ade80',
    thickness: 2,
    size: 9,
  });
  const [contextLost, setContextLost] = useState(false);
  const [netError, setNetError] = useState<string | null>(null);

  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const engine = new GameEngine(
      mountEl,
      (snapshot) => {
        setHud(snapshot);
      },
      (lost) => {
        setContextLost(lost);
      },
      (err) => {
        setNetError(err);
      },
    );
    engineRef.current = engine;
    setRadarData(engine.getRadarGeometry());

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStartBots = () => {
    setNetError(null);
    engineRef.current?.startOfflineBots();
  };

  const handleCreateOnlineRoom = (code: string) => {
    setNetError(null);
    void engineRef.current?.joinOnlineRoom(code, true);
  };

  const handleJoinOnlineRoom = (code: string) => {
    setNetError(null);
    void engineRef.current?.joinOnlineRoom(code, false);
  };

  const handleQuickMatch = () => {
    setNetError(null);
    void engineRef.current?.joinOnlineRoom('', false, true);
  };

  const handleLeaveRoom = () => {
    setNetError(null);
    engineRef.current?.leaveOnlineRoom(true);
  };

  const handleLockPointer = () => {
    engineRef.current?.lockPointerIfPlaying();
  };

  const handleStartOrResume = () => {
    engineRef.current?.startOrResume();
  };

  const handleRestart = () => {
    engineRef.current?.restartMatch();
  };

  const handleSensitivityChange = (val: number) => {
    setSensitivity(val);
    engineRef.current?.setSensitivity(val);
  };

  const handleVolumeChange = (val: number) => {
    setVolume(val);
    if (muted && val > 0) {
      setMuted(false);
      engineRef.current?.sound.setMuted(false);
    }
    engineRef.current?.sound.setVolume(val);
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    engineRef.current?.sound.setMuted(next);
  };

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#0d0f14]">
      {/* Dedicated isolated WebGL canvas container */}
      <div ref={canvasMountRef} className="h-full w-full" />

      {contextLost && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#0d0f14]/95 p-6 text-center">
          <div className="max-w-sm border border-white/15 bg-[#161a22] p-6">
            <h2 className="font-display text-xl font-bold text-white">Mất kết nối WebGL</h2>
            <p className="mt-2 text-sm text-stone-300">
              Trình duyệt tạm thời giải phóng ngữ cảnh đồ họa 3D. Đang chờ khôi phục hoặc tải lại trang.
            </p>
          </div>
        </div>
      )}

      {/* Active HUD Overlay */}
      {hud.phase !== 'menu' && (
        <HudOverlay
          hud={hud}
          crosshair={crosshair}
          radarBlocks={radarData.blocks}
          radarHalfSize={radarData.halfSize}
          onLockPointer={handleLockPointer}
          onLeaveRoom={handleLeaveRoom}
        />
      )}

      {/* Start / Pause / End Match Overlay */}
      <MenuOverlay
        mode={hud.mode}
        phase={hud.phase}
        onlineStatus={hud.onlineStatus}
        roomCode={hud.roomCode}
        rematchRequestedByMe={hud.rematchRequestedByMe}
        rematchRequestedByOpponent={hud.rematchRequestedByOpponent}
        netError={netError}
        kills={hud.kills}
        deaths={hud.deaths}
        roundsWon={hud.roundsWon}
        roundsLost={hud.roundsLost}
        sensitivity={sensitivity}
        volume={volume}
        muted={muted}
        crosshair={crosshair}
        onStartBots={handleStartBots}
        onCreateOnlineRoom={handleCreateOnlineRoom}
        onJoinOnlineRoom={handleJoinOnlineRoom}
        onQuickMatch={handleQuickMatch}
        onLeaveRoom={handleLeaveRoom}
        onStartOrResume={handleStartOrResume}
        onRestart={handleRestart}
        onChangeSensitivity={handleSensitivityChange}
        onChangeVolume={handleVolumeChange}
        onToggleMute={handleToggleMute}
        onChangeCrosshair={setCrosshair}
      />
    </main>
  );
}
