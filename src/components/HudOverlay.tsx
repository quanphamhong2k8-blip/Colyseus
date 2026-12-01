import { useEffect, useState } from 'react';
import { Award, Copy, Check, Crosshair, Heart, LogOut, Shield } from 'lucide-react';
import { CrosshairConfig, HudSnapshot, RadarBlock } from '../game/types';
import { WEAPON_SPECS } from '../game/weapons';
import { Radar } from './Radar';

interface HudOverlayProps {
  hud: HudSnapshot;
  crosshair: CrosshairConfig;
  radarBlocks: RadarBlock[];
  radarHalfSize: number;
  onLockPointer: () => void;
  onLeaveRoom: () => void;
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function HudOverlay({
  hud,
  crosshair,
  radarBlocks,
  radarHalfSize,
  onLockPointer,
  onLeaveRoom,
}: HudOverlayProps) {
  const [showHeadshotText, setShowHeadshotText] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (hud.headshotBanner > 0) {
      setShowHeadshotText(true);
      const t = window.setTimeout(() => setShowHeadshotText(false), 850);
      return () => clearTimeout(t);
    }
  }, [hud.headshotBanner]);

  const gap = hud.crosshairGap;
  const spec = WEAPON_SPECS[hud.activeWeapon];
  const isKnife = hud.activeWeapon === 'knife';
  const lowHp = hud.hp <= 25;
  const isHeadshotHit = hud.hitMarker === 'head';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {/* AWP 2x Minimalist Sniper Scope Overlay */}
      {hud.phase === 'playing' && hud.isScoped && (
        <div className="fixed inset-0 z-0">
          {/* Outer black mask with sharp circular aperture */}
          <div
            className="fixed inset-0"
            style={{
              background:
                'radial-gradient(circle at center, transparent 34vh, rgba(0, 0, 0, 0.96) 35.2vh, #000000 100%)',
            }}
          />
          {/* Thin black crosshairs */}
          <div className="fixed left-0 right-0 top-1/2 h-[1.5px] -translate-y-1/2 bg-black/90" />
          <div className="fixed bottom-0 left-1/2 top-0 w-[1.5px] -translate-x-1/2 bg-black/90" />
          {/* Mil-dot ticks */}
          <div className="fixed left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-7">
            <span className="h-2.5 w-[1.5px] bg-black/85" />
            <span className="h-2.5 w-[1.5px] bg-black/85" />
            <span className="h-2 w-2 rounded-full bg-red-500/85" />
            <span className="h-2.5 w-[1.5px] bg-black/85" />
            <span className="h-2.5 w-[1.5px] bg-black/85" />
          </div>
          <span className="font-display fixed left-1/2 top-[calc(50%+36vh)] -translate-x-1/2 text-xs font-semibold tracking-widest text-stone-400">
            ZOOM 2.0X
          </span>
        </div>
      )}

      {/* Damage Vignette */}
      {hud.damageFlash > 0.01 && (
        <div
          className="fixed inset-0"
          style={{
            opacity: hud.damageFlash * 0.65,
            background:
              'radial-gradient(circle at center, transparent 48%, rgba(220, 38, 38, 0.72) 100%)',
          }}
        />
      )}

      {/* Directional Damage Indicator */}
      {hud.damageFlash > 0.05 && (
        <div
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
          style={{
            width: 240,
            height: 240,
            transform: `translate(-50%, -50%) rotate(${hud.damageAngle}rad)`,
            opacity: hud.damageFlash,
          }}
        >
          <div className="mx-auto h-3 w-14 rounded-full bg-red-500" />
        </div>
      )}

      {/* Top-Left: Mini-Radar */}
      <div className="absolute left-4 top-4 z-10">
        <Radar
          blocks={radarBlocks}
          halfSize={radarHalfSize}
          playerX={hud.playerX}
          playerZ={hud.playerZ}
          playerYaw={hud.playerYaw}
          bots={hud.radarBots}
        />
      </div>

      {/* Top-Center: Scoreboard & Multi-Kill Banner */}
      <div className="absolute left-1/2 top-4 z-10 flex -translate-x-1/2 flex-col items-center gap-2.5">
        <div className="flex items-center gap-4 border border-white/15 bg-[#0c0e12]/85 px-5 py-2">
          <div className="flex items-center gap-2.5">
            <span className="font-display text-xs font-semibold tracking-wider text-sky-400">
              {hud.mode === 'online' ? 'HẠ GỤC' : 'BẠN'}
            </span>
            <span className="font-display tabular-nums text-xl font-bold text-white">
              {hud.mode === 'online' ? hud.kills : hud.roundsWon}
            </span>
          </div>

          <div className="flex flex-col items-center border-x border-white/10 px-4">
            <span className="font-display tabular-nums text-lg font-bold leading-none text-amber-400">
              {hud.mode === 'online' ? `${hud.scoreboard.length}/10` : formatTime(hud.roundTimeLeft)}
            </span>
            <span className="mt-0.5 tabular-nums text-[11px] font-medium text-stone-300">
              {hud.mode === 'online'
                ? hud.opponentConnected
                  ? `${hud.scoreboard.length} NGƯỜI · PHÒNG ${hud.roomCode}`
                  : `Chờ người chơi · ${hud.roomCode}`
                : `Còn ${hud.botsAlive}/${hud.totalBots} địch`}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="font-display tabular-nums text-xl font-bold text-white">
              {hud.mode === 'online' ? hud.deaths : hud.roundsLost}
            </span>
            <span className="font-display text-xs font-semibold tracking-wider text-red-400">
              {hud.mode === 'online' ? 'TỬ TRẬN' : 'BOT'}
            </span>
          </div>

          <div className="hidden border-l border-white/10 pl-3 text-xs text-stone-300 sm:flex sm:items-center sm:gap-2">
            <span className="tabular-nums font-semibold text-white">K {hud.kills}</span>
            <span className="text-stone-500">/</span>
            <span className="tabular-nums text-stone-300">D {hud.deaths}</span>
            <span className="text-stone-500">·</span>
            <span className="tabular-nums text-emerald-400">{hud.fps} FPS</span>
            {hud.mode === 'online' && hud.pingMs > 0 && (
              <>
                <span className="text-stone-500">·</span>
                <span className="tabular-nums text-sky-300">{hud.pingMs} ms</span>
              </>
            )}
          </div>
        </div>

        {/* Multi-Kill Streak Banner */}
        {hud.multiKill && (
          <div className="flex items-center gap-2.5 border border-amber-400/70 bg-[#12151c]/92 px-5 py-1.5 shadow-lg">
            <Award className={`h-4 w-4 ${hud.multiKill.count >= 5 ? 'text-red-400' : 'text-amber-400'}`} />
            <span
              className={`font-display text-base font-bold tracking-widest ${
                hud.multiKill.count >= 5 ? 'text-red-400' : 'text-amber-300'
              }`}
            >
              {hud.multiKill.label}
            </span>
            <span className="font-display tabular-nums text-xs font-semibold text-stone-300">
              ×{hud.multiKill.count}
            </span>
          </div>
        )}
      </div>

      {/* Top-Right: Killfeed */}
      <div className="absolute right-4 top-4 z-10 flex flex-col items-end gap-1.5">
        {hud.killfeed.map((entry) => (
          <div
            key={entry.id}
            className="flex items-center gap-2 border border-white/12 bg-[#0c0e12]/85 px-3 py-1 text-xs font-medium"
          >
            <span className={entry.killerIsPlayer ? 'font-semibold text-sky-400' : 'font-semibold text-red-400'}>
              {entry.killer}
            </span>
            <span className="text-stone-400">[{entry.weapon}]</span>
            {entry.headshot && (
              <span className="flex items-center gap-0.5 font-display text-[11px] font-bold text-red-400">
                <Crosshair className="h-3 w-3" /> HS
              </span>
            )}
            <span className={!entry.killerIsPlayer ? 'font-semibold text-sky-400' : 'font-semibold text-red-300'}>
              {entry.victim}
            </span>
          </div>
        ))}
      </div>

      {hud.mode === 'online' && hud.scoreboard.length > 0 && (
        <div className="absolute right-4 top-44 z-10 max-h-56 w-48 overflow-y-auto border border-white/15 bg-[#0c0e12]/85 p-2">
          <p className="mb-1 border-b border-white/10 pb-1 font-display text-[10px] font-bold tracking-widest text-stone-400">
            BẢNG ĐIỂM
          </p>
          {[...hud.scoreboard]
            .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths)
            .map((player) => (
              <div key={player.id} className="flex items-center justify-between gap-2 py-0.5 text-[11px]">
                <span className="truncate text-stone-200">{player.name}</span>
                <span className="shrink-0 tabular-nums text-amber-300">
                  {player.kills}/{player.deaths}
                </span>
                <span className={player.alive ? 'h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400' : 'h-1.5 w-1.5 shrink-0 rounded-full bg-red-400'} />
              </div>
            ))}
        </div>
      )}

      {/* Center Dynamic Crosshair & Hitmarkers */}
      {hud.phase === 'playing' && (
        <div className="fixed left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2">
          {/* Hide 4-pip dynamic crosshair when looking through AWP scope */}
          {!hud.isScoped && (
            <>
              <div
                className="absolute left-1/2 -translate-x-1/2 shadow-[0_0_0_1px_rgba(0,0,0,0.8)]"
                style={{
                  width: crosshair.thickness,
                  height: crosshair.size,
                  bottom: gap,
                  backgroundColor: crosshair.color,
                }}
              />
              <div
                className="absolute left-1/2 -translate-x-1/2 shadow-[0_0_0_1px_rgba(0,0,0,0.8)]"
                style={{
                  width: crosshair.thickness,
                  height: crosshair.size,
                  top: gap,
                  backgroundColor: crosshair.color,
                }}
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 shadow-[0_0_0_1px_rgba(0,0,0,0.8)]"
                style={{
                  height: crosshair.thickness,
                  width: crosshair.size,
                  right: gap,
                  backgroundColor: crosshair.color,
                }}
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 shadow-[0_0_0_1px_rgba(0,0,0,0.8)]"
                style={{
                  height: crosshair.thickness,
                  width: crosshair.size,
                  left: gap,
                  backgroundColor: crosshair.color,
                }}
              />
              <div
                className="shadow-[0_0_0_1px_rgba(0,0,0,0.75)]"
                style={{
                  width: crosshair.thickness,
                  height: crosshair.thickness,
                  backgroundColor: crosshair.color,
                }}
              />
            </>
          )}

          {/* Hitmarker X (White small for body, Red larger for Headshot) */}
          {hud.hitMarker !== 'none' && (
            <svg
              viewBox="0 0 32 32"
              className={`fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 ${
                isHeadshotHit ? 'h-9 w-9' : 'h-6 w-6'
              }`}
            >
              <g
                stroke={isHeadshotHit ? '#ef4444' : '#ffffff'}
                strokeWidth={isHeadshotHit ? '3.0' : '2.1'}
                strokeLinecap="square"
              >
                <line x1="4" y1="4" x2="11" y2="11" />
                <line x1="28" y1="4" x2="21" y2="11" />
                <line x1="4" y1="28" x2="11" y2="21" />
                <line x1="28" y1="28" x2="21" y2="21" />
              </g>
            </svg>
          )}

          {/* Headshot Callout */}
          {showHeadshotText && (
            <div className="fixed left-1/2 top-[calc(50%+36px)] -translate-x-1/2 whitespace-nowrap font-display text-sm font-bold tracking-wider text-red-400 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
              HEADSHOT ×3
            </div>
          )}
        </div>
      )}

      {/* Reload Progress Bar */}
      {hud.isReloading && (
        <div className="fixed left-1/2 top-[60%] z-10 flex -translate-x-1/2 flex-col items-center gap-1.5">
          <span className="font-display text-xs font-semibold tracking-wider text-amber-300 drop-shadow">
            ĐANG THAY ĐẠN...
          </span>
          <div className="h-1.5 w-36 overflow-hidden border border-white/20 bg-black/70">
            <div
              className="h-full bg-amber-400"
              style={{ width: `${Math.min(100, Math.round(hud.reloadProgress * 100))}%` }}
            />
          </div>
        </div>
      )}

      {/* Bottom-Left: HP & Armor */}
      <div className="absolute bottom-5 left-5 z-10 flex items-center gap-5 border border-white/12 bg-[#0c0e12]/85 px-5 py-3">
        <div className="flex items-center gap-2.5">
          <Heart className={`h-5 w-5 ${lowHp ? 'text-red-500' : 'text-emerald-400'}`} />
          <div className="flex flex-col">
            <span
              className={`font-display tabular-nums text-3xl font-bold leading-none ${
                lowHp ? 'text-red-400' : 'text-white'
              }`}
            >
              {hud.hp}
            </span>
            <div className="mt-1.5 h-1.5 w-24 bg-white/10">
              <div
                className={`h-full ${lowHp ? 'bg-red-500' : 'bg-emerald-400'}`}
                style={{ width: `${hud.hp}%` }}
              />
            </div>
          </div>
        </div>

        <div className="h-9 w-px bg-white/12" />

        <div className="flex items-center gap-2.5">
          <Shield className="h-5 w-5 text-sky-400" />
          <div className="flex flex-col">
            <span className="font-display tabular-nums text-2xl font-bold leading-none text-sky-100">
              {hud.armor}
            </span>
            <div className="mt-1.5 h-1.5 w-20 bg-white/10">
              <div className="h-full bg-sky-400" style={{ width: `${hud.armor}%` }} />
            </div>
          </div>
        </div>

        {(hud.isCrouching || hud.isWalking) && (
          <div className="border-l border-white/12 pl-3 text-xs font-medium text-stone-300">
            {hud.isCrouching ? 'Ngồi (Giảm giật)' : 'Đi nhẹ (Im lặng)'}
          </div>
        )}
      </div>

      {/* Bottom-Right: Tactical Grenades, Weapon Slots (1-4) & Ammo */}
      <div className="absolute bottom-5 right-5 z-10 flex flex-col items-end gap-2">
        {/* Grenade & Weapon Row */}
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          <div
            className={`border px-2.5 py-1 text-xs font-medium ${
              hud.smokeCount > 0
                ? 'border-white/15 bg-[#0c0e12]/80 text-stone-200'
                : 'border-white/5 bg-[#0c0e12]/50 text-stone-500'
            }`}
          >
            <span className="font-display mr-1 font-bold text-sky-400">G</span>
            <span>Khói ×{hud.smokeCount}</span>
          </div>

          <div
            className={`border px-2.5 py-1 text-xs font-medium ${
              hud.flashCount > 0
                ? 'border-white/15 bg-[#0c0e12]/80 text-stone-200'
                : 'border-white/5 bg-[#0c0e12]/50 text-stone-500'
            }`}
          >
            <span className="font-display mr-1 font-bold text-amber-300">F</span>
            <span>Choáng ×{hud.flashCount}</span>
          </div>

          <div className="mx-0.5 h-4 w-px bg-white/15" />

          {(['rifle', 'pistol', 'knife', 'awp'] as const).map((id) => {
            const w = WEAPON_SPECS[id];
            const active = hud.activeWeapon === id;
            return (
              <div
                key={id}
                className={`border px-2.5 py-1 text-xs font-medium ${
                  active
                    ? 'border-amber-400/80 bg-amber-500/20 text-amber-200'
                    : 'border-white/10 bg-[#0c0e12]/75 text-stone-400'
                }`}
              >
                <span className="font-display mr-1 font-bold">{w.slot}</span>
                <span>{w.shortName}</span>
              </div>
            );
          })}
        </div>

        {/* Ammo Counter */}
        <div className="flex items-baseline gap-3 border border-white/12 bg-[#0c0e12]/85 px-5 py-2.5">
          <span className="text-xs font-medium text-stone-300">{spec.name}</span>
          {isKnife ? (
            <span className="font-display text-2xl font-bold text-amber-300">CẬN CHIẾN</span>
          ) : (
            <div className="flex items-baseline gap-1.5 font-display tabular-nums">
              <span
                className={`text-3xl font-bold leading-none ${
                  hud.ammoMag <= Math.ceil(spec.magSize * 0.25) ? 'text-red-400' : 'text-white'
                }`}
              >
                {hud.ammoMag}
              </span>
              <span className="text-lg text-stone-400">/ {hud.ammoReserve}</span>
            </div>
          )}
        </div>
      </div>

      {/* Online Waiting for Opponent Overlay */}
      {hud.mode === 'online' && hud.phase === 'playing' && hud.onlineStatus === 'waiting' && (
        <div className="pointer-events-auto fixed inset-0 z-20 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md border border-white/15 bg-[#12151c] p-6 text-center text-stone-100 shadow-2xl">
            <p className="text-xs font-medium uppercase tracking-wider text-amber-400">
              Multiplayer · Colyseus Online
            </p>
            <h2 className="font-display mt-2 text-2xl font-bold text-white">Đang chờ người chơi...</h2>
            <p className="mt-2 text-sm text-stone-300">
              Chia sẻ mã phòng bên dưới để tối đa 10 người cùng vào đấu:
            </p>
            <div className="mt-4 flex items-center justify-center gap-2">
              <div className="border border-amber-400/50 bg-black/50 px-5 py-2.5 font-display text-3xl font-bold tracking-[0.22em] text-amber-300">
                {hud.roomCode}
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(hud.roomCode).catch(() => {});
                  setCopiedCode(true);
                  window.setTimeout(() => setCopiedCode(false), 1500);
                }}
                className="flex h-12 items-center gap-1.5 border border-white/15 bg-white/5 px-3 text-xs font-medium text-stone-200 hover:bg-white/10 cursor-pointer"
              >
                {copiedCode ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                {copiedCode ? 'Đã chép' : 'Sao chép'}
              </button>
            </div>
            <button
              type="button"
              onClick={onLeaveRoom}
              className="mt-5 inline-flex items-center gap-2 border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-stone-300 hover:bg-white/10 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Hủy &amp; Về menu chính
            </button>
          </div>
        </div>
      )}

      {/* Online 3-2-1 Countdown Overlay */}
      {hud.mode === 'online' && hud.phase === 'playing' && hud.onlineStatus === 'countdown' && (
        <div
          onClick={onLockPointer}
          className="pointer-events-auto fixed inset-0 z-20 flex cursor-pointer flex-col items-center justify-center bg-black/45"
        >
          <span className="font-display text-8xl font-bold text-amber-400 drop-shadow-[0_4px_20px_rgba(0,0,0,0.85)]">
            {Math.max(1, hud.countdownSec)}
          </span>
          <span className="mt-2 font-display text-xl font-semibold tracking-wider text-white">
            CHUẨN BỊ CHIẾN ĐẤU · PHÒNG {hud.roomCode}
          </span>
          {!hud.pointerLocked && (
            <span className="mt-3 border border-white/20 bg-[#0c0e12]/90 px-4 py-1.5 text-xs font-medium text-amber-200">
              Nhấp chuột vào màn hình để khóa tâm ngắm
            </span>
          )}
        </div>
      )}

      {/* Online Active Click-to-Lock Prompt (when pointer isn't locked yet right after countdown) */}
      {hud.mode === 'online' &&
        hud.phase === 'playing' &&
        hud.onlineStatus === 'playing' &&
        !hud.pointerLocked && (
          <div
            onClick={onLockPointer}
            className="pointer-events-auto fixed inset-0 z-20 flex cursor-pointer items-center justify-center bg-black/25"
          >
            <div className="border border-amber-400/60 bg-[#0c0e12]/92 px-6 py-3 text-center shadow-xl">
              <p className="font-display text-base font-bold tracking-wide text-amber-300">
                NHẤP CHUỘT ĐỂ KHÓA TÂM NGẮM &amp; CHIẾN ĐẤU
              </p>
              <p className="mt-1 text-xs text-stone-300">Nhấn ESC bất kỳ lúc nào để mở menu tạm dừng</p>
            </div>
          </div>
        )}

      {/* Flashbang White Screen Blind Overlay */}
      {hud.flashAlpha > 0.01 && (
        <div
          className="fixed inset-0 z-30 bg-white"
          style={{ opacity: Math.min(1, hud.flashAlpha) }}
        />
      )}
    </div>
  );
}
