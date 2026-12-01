import { useEffect, useRef } from 'react';
import { RadarBlock, RadarBotBlip } from '../game/types';

interface RadarProps {
  blocks: RadarBlock[];
  halfSize: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  bots: RadarBotBlip[];
}

export function Radar({ blocks, halfSize, playerX, playerZ, playerYaw, bots }: RadarProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 152;
    const cx = size / 2;
    const cy = size / 2;
    const radius = size / 2 - 4;
    const scale = 2.6;

    ctx.clearRect(0, 0, size, size);

    ctx.save();
    // Circular clip
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();

    // Radar background
    ctx.fillStyle = 'rgba(13, 16, 22, 0.86)';
    ctx.fillRect(0, 0, size, size);

    const fx = Math.sin(playerYaw);
    const fz = Math.cos(playerYaw);

    const toRadar = (wx: number, wz: number): [number, number] => {
      const dx = wx - playerX;
      const dz = wz - playerZ;
      const projForward = dx * fx + dz * fz;
      const projRight = dx * -fz + dz * fx;
      return [cx + projRight * scale, cy - projForward * scale];
    };

    // Draw arena outer boundary box rotated
    ctx.save();
    ctx.translate(cx, cy);
    // Rotate world into player-up frame
    const rotAngle = Math.atan2(fx, -fz);
    ctx.rotate(-rotAngle);
    ctx.translate(-playerX * scale, -playerZ * scale);

    // Arena floor tint
    ctx.fillStyle = 'rgba(215, 190, 147, 0.1)';
    ctx.fillRect(-halfSize * scale, -halfSize * scale, halfSize * 2 * scale, halfSize * 2 * scale);

    // Map geometry blocks
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (b.kind === 'crate') ctx.fillStyle = 'rgba(180, 130, 74, 0.72)';
      else if (b.kind === 'pillar') ctx.fillStyle = 'rgba(226, 204, 163, 0.72)';
      else ctx.fillStyle = 'rgba(210, 190, 152, 0.58)';

      ctx.fillRect(
        (b.x - b.w / 2) * scale,
        (b.z - b.d / 2) * scale,
        b.w * scale,
        b.d * scale,
      );
    }
    ctx.restore();

    // Player FOV cone
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, 44, -Math.PI / 2 - 0.6, -Math.PI / 2 + 0.6);
    ctx.closePath();
    ctx.fillStyle = 'rgba(96, 165, 250, 0.16)';
    ctx.fill();

    // Enemy blips (only when spotted in LoS or recently firing)
    for (let i = 0; i < bots.length; i++) {
      const bot = bots[i];
      if (!bot.alive) continue;
      if (!bot.spotted && !bot.firingRecently) continue;

      const [rx, ry] = toRadar(bot.x, bot.z);
      // Clamp to radar edge if out of range
      const vx = rx - cx;
      const vy = ry - cy;
      const dist = Math.hypot(vx, vy);
      const maxR = radius - 6;
      const px = dist > maxR ? cx + (vx / dist) * maxR : rx;
      const py = dist > maxR ? cy + (vy / dist) * maxR : ry;

      ctx.beginPath();
      ctx.arc(px, py, bot.spotted ? 4.2 : 3.4, 0, Math.PI * 2);
      ctx.fillStyle = bot.spotted ? '#ef4444' : '#f59e0b';
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = '#0d1016';
      ctx.stroke();
    }

    // Player arrow at center
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6);
    ctx.lineTo(cx + 4.5, cy + 4.5);
    ctx.lineTo(cx, cy + 2);
    ctx.lineTo(cx - 4.5, cy + 4.5);
    ctx.closePath();
    ctx.fillStyle = '#38bdf8';
    ctx.fill();

    ctx.restore();

    // Crisp outer ring
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.stroke();
  }, [blocks, halfSize, playerX, playerZ, playerYaw, bots]);

  return (
    <div className="relative flex flex-col items-center gap-1">
      <canvas ref={canvasRef} width={152} height={152} className="block rounded-full" />
      <span className="font-display text-[11px] font-semibold tracking-wider text-stone-300/80">
        DUST ARENA · MID
      </span>
    </div>
  );
}
