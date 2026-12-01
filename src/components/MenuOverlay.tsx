import { useState } from 'react';
import { Bot, Globe, LogOut, Play, Plus, RotateCcw, Users, Volume2, VolumeX } from 'lucide-react';
import { CrosshairColor, CrosshairConfig, GameMode, GamePhase, OnlineStatus } from '../game/types';

interface MenuOverlayProps {
  mode: GameMode;
  phase: GamePhase;
  onlineStatus: OnlineStatus;
  roomCode: string;
  rematchRequestedByMe: boolean;
  rematchRequestedByOpponent: boolean;
  netError: string | null;
  kills: number;
  deaths: number;
  roundsWon: number;
  roundsLost: number;
  sensitivity: number;
  volume: number;
  muted: boolean;
  crosshair: CrosshairConfig;
  onStartBots: () => void;
  onCreateOnlineRoom: (code: string) => void;
  onJoinOnlineRoom: (code: string) => void;
  onQuickMatch: () => void;
  onLeaveRoom: () => void;
  onStartOrResume: () => void;
  onRestart: () => void;
  onChangeSensitivity: (val: number) => void;
  onChangeVolume: (val: number) => void;
  onToggleMute: () => void;
  onChangeCrosshair: (next: CrosshairConfig) => void;
}

const CROSSHAIR_COLORS: Array<{ label: string; value: CrosshairColor }> = [
  { label: 'Xanh lá', value: '#4ade80' },
  { label: 'Xanh dương', value: '#38bdf8' },
  { label: 'Đỏ', value: '#ef4444' },
  { label: 'Vàng', value: '#facc15' },
];

export function MenuOverlay({
  mode,
  phase,
  onlineStatus,
  roomCode,
  rematchRequestedByMe,
  rematchRequestedByOpponent,
  netError,
  kills,
  deaths,
  roundsWon,
  roundsLost,
  sensitivity,
  volume,
  muted,
  crosshair,
  onStartBots,
  onCreateOnlineRoom,
  onJoinOnlineRoom,
  onQuickMatch,
  onLeaveRoom,
  onStartOrResume,
  onRestart,
  onChangeSensitivity,
  onChangeVolume,
  onToggleMute,
  onChangeCrosshair,
}: MenuOverlayProps) {
  const [selectedTab, setSelectedTab] = useState<'bots' | 'online'>('bots');
  const [roomInput, setRoomInput] = useState('');

  if (phase === 'playing') return null;

  const isEnd = phase === 'victory' || phase === 'defeat';
  const isVictory = phase === 'victory';
  const isConnecting = onlineStatus === 'connecting';

  const handleCreateRoom = () => {
    const generated = String(1000 + Math.floor(Math.random() * 9000));
    setRoomInput(generated);
    onCreateOnlineRoom(generated);
  };

  const handleJoinRoom = () => {
    const clean = roomInput.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    onJoinOnlineRoom(clean);
  };

  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/65 p-4">
      <div className="w-full max-w-xl border border-white/15 bg-[#12151c] p-7 text-stone-100 shadow-2xl">
        {/* Header */}
        <div className="border-b border-white/10 pb-4">
          <p className="text-xs font-medium text-amber-400">
            {phase === 'menu'
              ? 'Desert Tactical Arena · Bots & Multiplayer tối đa 10 người'
              : mode === 'online'
                  ? `Online nhiều người · Phòng ${roomCode}`
                : 'Desert Tactical Arena · 1v5 Bots'}
          </p>
          <h1 className="font-display mt-1 text-3xl font-bold tracking-tight text-white">
            {phase === 'menu' && 'Dust Strike FPS'}
            {phase === 'paused' && 'Tạm dừng trận đấu'}
            {phase === 'victory' &&
              (mode === 'online' ? 'Chiến thắng đối thủ!' : 'Chiến thắng! Đã tiêu diệt hết địch')}
            {phase === 'defeat' && 'Thất bại! Bạn đã bị hạ gục'}
          </h1>
          {isEnd && (
            <p className={`mt-1.5 text-sm font-medium ${isVictory ? 'text-emerald-400' : 'text-red-400'}`}>
              Tỷ số hiệp: {roundsWon} - {roundsLost} · Hạ gục: {kills} · Tử trận: {deaths}
            </p>
          )}
        </div>

        {/* Main Menu: Offline bots or online multiplayer */}
        {phase === 'menu' ? (
          <div className="mt-5">
            <div className="grid grid-cols-2 gap-2 border border-white/10 bg-black/35 p-1">
              <button
                type="button"
                onClick={() => setSelectedTab('bots')}
                className={`flex items-center justify-center gap-2 py-2.5 font-display text-xs font-bold tracking-wide transition-colors cursor-pointer ${
                  selectedTab === 'bots'
                    ? 'bg-amber-500 text-stone-950'
                    : 'text-stone-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Bot className="h-4 w-4" />
                ĐÁNH BOTS (1v5)
              </button>
              <button
                type="button"
                onClick={() => setSelectedTab('online')}
                className={`flex items-center justify-center gap-2 py-2.5 font-display text-xs font-bold tracking-wide transition-colors cursor-pointer ${
                  selectedTab === 'online'
                    ? 'bg-amber-500 text-stone-950'
                    : 'text-stone-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Globe className="h-4 w-4" />
                ONLINE (TỐI ĐA 10)
              </button>
            </div>

            {selectedTab === 'bots' ? (
              <div className="mt-4">
                <button
                  type="button"
                  onClick={onStartBots}
                  className="flex w-full items-center justify-center gap-2 whitespace-nowrap bg-amber-500 px-5 py-3 font-display text-sm font-bold tracking-wide text-stone-950 transition-colors hover:bg-amber-400 cursor-pointer"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Bắt đầu đấu 5 Bots
                </button>
              </div>
            ) : (
              <div className="mt-4 space-y-3 border border-white/10 bg-black/30 p-4">
                <button
                  type="button"
                  disabled={isConnecting}
                  onClick={onQuickMatch}
                  className="flex w-full items-center justify-center gap-2 bg-emerald-500 px-4 py-2.5 font-display text-sm font-bold tracking-wide text-stone-950 transition-colors hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
                >
                  <Users className="h-4 w-4" />
                  {isConnecting ? 'Đang ghép trận...' : 'Ghép nhanh vào phòng'}
                </button>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <label htmlFor="room-code-input" className="text-xs font-medium text-stone-300 sm:w-24">
                    Mã phòng
                  </label>
                  <input
                    id="room-code-input"
                    type="text"
                    maxLength={6}
                    value={roomInput}
                    disabled={isConnecting}
                    onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Enter') handleJoinRoom();
                    }}
                    placeholder="VD: 1234"
                    className="flex-1 border border-white/15 bg-[#0b0d12] px-3 py-2 font-display text-base font-bold tracking-widest text-white placeholder:text-stone-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    disabled={isConnecting}
                    onClick={handleCreateRoom}
                    className="flex flex-1 items-center justify-center gap-2 whitespace-nowrap bg-amber-500 px-4 py-2.5 font-display text-sm font-bold tracking-wide text-stone-950 transition-colors hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    {isConnecting ? 'Đang tạo phòng...' : 'Tạo phòng'}
                  </button>
                  <button
                    type="button"
                    disabled={isConnecting}
                    onClick={handleJoinRoom}
                    className="flex flex-1 items-center justify-center gap-2 whitespace-nowrap border border-amber-400/60 bg-amber-500/15 px-4 py-2.5 font-display text-sm font-bold tracking-wide text-amber-200 transition-colors hover:bg-amber-500/25 disabled:opacity-50 cursor-pointer"
                  >
                    <Users className="h-4 w-4" />
                    {isConnecting ? 'Đang vào...' : 'Vào phòng'}
                  </button>
                </div>

                {netError && (
                  <p className="border border-red-500/40 bg-red-950/50 px-3 py-2 text-xs text-red-300">
                    {netError}
                  </p>
                )}
              </div>
            )}
          </div>
        ) : (
          /* Paused / Respawn / End-of-Round Action Buttons */
          <div className="mt-5 space-y-2.5">
            {mode === 'online' && isEnd && rematchRequestedByOpponent && !rematchRequestedByMe && (
              <p className="border border-emerald-500/40 bg-emerald-950/40 px-3 py-2 text-xs font-medium text-emerald-300">
                Đối thủ đã sẵn sàng tái đấu! Nhấn &ldquo;Chơi lại ngay&rdquo; để bắt đầu hiệp mới.
              </p>
            )}

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={mode === 'online' && isEnd}
                onClick={onStartOrResume}
                className="flex flex-1 items-center justify-center gap-2 whitespace-nowrap bg-amber-500 px-5 py-3 font-display text-sm font-bold tracking-wide text-stone-950 transition-colors hover:bg-amber-400 disabled:opacity-60 cursor-pointer"
              >
                <Play className="h-4 w-4 fill-current" />
                {phase === 'paused' && 'Tiếp tục chơi'}
                {isEnd &&
                  (mode === 'online' ? 'Đang hồi sinh...' : 'Chơi lại ngay')}
              </button>

              {phase === 'paused' && mode === 'bots' && (
                <button
                  type="button"
                  onClick={onRestart}
                  className="flex items-center justify-center gap-2 whitespace-nowrap border border-white/15 bg-white/5 px-4 py-3 text-sm font-medium text-stone-200 transition-colors hover:bg-white/10 cursor-pointer"
                >
                  <RotateCcw className="h-4 w-4" />
                  Đấu lại hiệp mới
                </button>
              )}

              <button
                type="button"
                onClick={onLeaveRoom}
                className="flex items-center justify-center gap-2 whitespace-nowrap border border-white/15 bg-white/5 px-4 py-3 text-sm font-medium text-stone-200 transition-colors hover:bg-white/10 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                {mode === 'online' ? 'Rời phòng' : 'Về menu chính'}
              </button>
            </div>
          </div>
        )}

        {/* Settings: Sensitivity, Audio & Crosshair Customization */}
        <div className="mt-5 space-y-3 border-t border-white/10 pt-4">
          <div className="flex items-center justify-between gap-4">
            <label htmlFor="sens-slider" className="text-xs font-medium text-stone-300">
              Độ nhạy chuột
            </label>
            <div className="flex items-center gap-3">
              <input
                id="sens-slider"
                type="range"
                min={0.2}
                max={2.5}
                step={0.05}
                value={sensitivity}
                onChange={(e) => onChangeSensitivity(parseFloat(e.target.value))}
                className="w-36 accent-amber-500 cursor-pointer"
              />
              <span className="font-display tabular-nums w-10 text-right text-xs font-semibold text-white">
                {sensitivity.toFixed(2)}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4">
            <span className="text-xs font-medium text-stone-300">Âm thanh</span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
                className="flex h-7 w-7 items-center justify-center border border-white/15 bg-white/5 text-stone-200 hover:bg-white/10 cursor-pointer"
              >
                {muted ? <VolumeX className="h-3.5 w-3.5 text-red-400" /> : <Volume2 className="h-3.5 w-3.5" />}
              </button>
              <input
                aria-label="Âm lượng"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => onChangeVolume(parseFloat(e.target.value))}
                className="w-28 accent-amber-500 cursor-pointer"
              />
              <span className="font-display tabular-nums w-10 text-right text-xs font-semibold text-white">
                {muted ? '0%' : `${Math.round(volume * 100)}%`}
              </span>
            </div>
          </div>

          {/* Crosshair Customization */}
          <div className="flex items-center justify-between gap-4 border-t border-white/10 pt-3">
            <div className="flex-1 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-stone-300">Màu tâm ngắm</span>
                <div className="flex items-center gap-2">
                  {CROSSHAIR_COLORS.map((c) => {
                    const selected = crosshair.color === c.value;
                    return (
                      <button
                        key={c.value}
                        type="button"
                        title={c.label}
                        onClick={() => onChangeCrosshair({ ...crosshair, color: c.value })}
                        className={`h-6 w-6 border cursor-pointer transition-transform ${
                          selected ? 'scale-110 border-white ring-1 ring-white' : 'border-white/25'
                        }`}
                        style={{ backgroundColor: c.value }}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between">
                <label htmlFor="ch-thickness" className="text-xs font-medium text-stone-300">
                  Độ dày tâm
                </label>
                <div className="flex items-center gap-3">
                  <input
                    id="ch-thickness"
                    type="range"
                    min={1}
                    max={4}
                    step={0.5}
                    value={crosshair.thickness}
                    onChange={(e) =>
                      onChangeCrosshair({ ...crosshair, thickness: parseFloat(e.target.value) })
                    }
                    className="w-28 accent-amber-500 cursor-pointer"
                  />
                  <span className="font-display tabular-nums w-8 text-right text-xs font-semibold text-white">
                    {crosshair.thickness}px
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <label htmlFor="ch-size" className="text-xs font-medium text-stone-300">
                  Kích thước tâm
                </label>
                <div className="flex items-center gap-3">
                  <input
                    id="ch-size"
                    type="range"
                    min={5}
                    max={16}
                    step={1}
                    value={crosshair.size}
                    onChange={(e) =>
                      onChangeCrosshair({ ...crosshair, size: parseInt(e.target.value, 10) })
                    }
                    className="w-28 accent-amber-500 cursor-pointer"
                  />
                  <span className="font-display tabular-nums w-8 text-right text-xs font-semibold text-white">
                    {crosshair.size}px
                  </span>
                </div>
              </div>
            </div>

            {/* Live Mini Crosshair Preview */}
            <div className="relative flex h-20 w-20 shrink-0 items-center justify-center border border-white/15 bg-[#cbb186]">
              <div
                className="absolute left-1/2 -translate-x-1/2 shadow-[0_0_0_1px_rgba(0,0,0,0.75)]"
                style={{
                  width: crosshair.thickness,
                  height: crosshair.size,
                  bottom: 'calc(50% + 5px)',
                  backgroundColor: crosshair.color,
                }}
              />
              <div
                className="absolute left-1/2 -translate-x-1/2 shadow-[0_0_0_1px_rgba(0,0,0,0.75)]"
                style={{
                  width: crosshair.thickness,
                  height: crosshair.size,
                  top: 'calc(50% + 5px)',
                  backgroundColor: crosshair.color,
                }}
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 shadow-[0_0_0_1px_rgba(0,0,0,0.75)]"
                style={{
                  height: crosshair.thickness,
                  width: crosshair.size,
                  right: 'calc(50% + 5px)',
                  backgroundColor: crosshair.color,
                }}
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 shadow-[0_0_0_1px_rgba(0,0,0,0.75)]"
                style={{
                  height: crosshair.thickness,
                  width: crosshair.size,
                  left: 'calc(50% + 5px)',
                  backgroundColor: crosshair.color,
                }}
              />
            </div>
          </div>
        </div>

        {/* Compact Keybind Guide */}
        <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1.5 border-t border-white/10 pt-4 text-xs text-stone-300">
          <div className="flex justify-between">
            <span className="text-stone-400">Di chuyển / Nhảy</span>
            <span className="font-display font-semibold text-white">WASD · Space</span>
          </div>
          <div className="flex justify-between">
            <span className="text-stone-400">Vũ khí &amp; AWP</span>
            <span className="font-display font-semibold text-white">1 · 2 · 3 · 4</span>
          </div>
          <div className="flex justify-between">
            <span className="text-stone-400">Đi nhẹ / Ngồi</span>
            <span className="font-display font-semibold text-white">Shift · Ctrl</span>
          </div>
          <div className="flex justify-between">
            <span className="text-stone-400">Ngắm AWP 2x</span>
            <span className="font-display font-semibold text-white">Chuột phải</span>
          </div>
          <div className="flex justify-between">
            <span className="text-stone-400">Khói / Flashbang</span>
            <span className="font-display font-semibold text-white">G · F</span>
          </div>
          <div className="flex justify-between">
            <span className="text-stone-400">Bắn / Thay đạn</span>
            <span className="font-display font-semibold text-white">Chuột trái · R</span>
          </div>
        </div>
      </div>
    </div>
  );
}
