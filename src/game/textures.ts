import * as THREE from 'three';

export interface ProceduralTextureSet {
  sandFloor: THREE.CanvasTexture;
  sandstoneWall: THREE.CanvasTexture;
  crateWood: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  // 1. Dust II sunlit sandstone / packed sand floor tiles
  const [floorCanvas, fCtx] = makeCanvas(256, 256);
  fCtx.fillStyle = '#d7be93';
  fCtx.fillRect(0, 0, 256, 256);

  // Subtle tile blocks + sand grain
  for (let y = 0; y < 256; y += 64) {
    for (let x = 0; x < 256; x += 64) {
      const shade = 205 + Math.floor(Math.random() * 18);
      fCtx.fillStyle = `rgb(${shade}, ${shade - 24}, ${shade - 66})`;
      fCtx.fillRect(x + 1, y + 1, 62, 62);
    }
  }
  fCtx.strokeStyle = 'rgba(130, 102, 68, 0.25)';
  fCtx.lineWidth = 2;
  for (let i = 0; i <= 256; i += 64) {
    fCtx.beginPath();
    fCtx.moveTo(i, 0);
    fCtx.lineTo(i, 256);
    fCtx.stroke();
    fCtx.beginPath();
    fCtx.moveTo(0, i);
    fCtx.lineTo(256, i);
    fCtx.stroke();
  }
  for (let i = 0; i < 1600; i++) {
    const px = Math.random() * 256;
    const py = Math.random() * 256;
    fCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,245,220,0.16)' : 'rgba(120,90,55,0.12)';
    fCtx.fillRect(px, py, 2, 2);
  }
  const sandFloor = new THREE.CanvasTexture(floorCanvas);
  sandFloor.wrapS = THREE.RepeatWrapping;
  sandFloor.wrapT = THREE.RepeatWrapping;
  sandFloor.repeat.set(16, 16);
  sandFloor.colorSpace = THREE.SRGBColorSpace;
  sandFloor.anisotropy = maxAnisotropy;

  // 2. Sandstone stucco wall with subtle masonry bands
  const [wallCanvas, wCtx] = makeCanvas(256, 256);
  wCtx.fillStyle = '#e2cca3';
  wCtx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 8; row++) {
    const y = row * 32;
    const offset = (row % 2) * 32;
    for (let col = -1; col < 5; col++) {
      const x = col * 64 + offset;
      const v = 216 + Math.floor(Math.random() * 14);
      wCtx.fillStyle = `rgb(${v}, ${v - 20}, ${v - 55})`;
      wCtx.fillRect(x + 1, y + 1, 62, 30);
    }
  }
  wCtx.fillStyle = 'rgba(130, 98, 62, 0.14)';
  wCtx.fillRect(0, 224, 256, 32); // weathered base trim
  for (let i = 0; i < 900; i++) {
    wCtx.fillStyle = 'rgba(110, 82, 50, 0.08)';
    wCtx.fillRect(Math.random() * 256, Math.random() * 256, 3, 2);
  }
  const sandstoneWall = new THREE.CanvasTexture(wallCanvas);
  sandstoneWall.wrapS = THREE.RepeatWrapping;
  sandstoneWall.wrapT = THREE.RepeatWrapping;
  sandstoneWall.colorSpace = THREE.SRGBColorSpace;
  sandstoneWall.anisotropy = maxAnisotropy;

  // 3. Tactical wooden military crate
  const [crateCanvas, cCtx] = makeCanvas(256, 256);
  cCtx.fillStyle = '#a47544';
  cCtx.fillRect(0, 0, 256, 256);
  // Horizontal planks
  for (let y = 0; y < 256; y += 42) {
    cCtx.fillStyle = y % 84 === 0 ? '#9c6c3c' : '#aa7b49';
    cCtx.fillRect(18, y + 2, 220, 38);
  }
  // Outer frame & diagonal brace
  cCtx.strokeStyle = '#6f4824';
  cCtx.lineWidth = 22;
  cCtx.strokeRect(11, 11, 234, 234);
  cCtx.beginPath();
  cCtx.moveTo(18, 18);
  cCtx.lineTo(238, 238);
  cCtx.lineWidth = 18;
  cCtx.stroke();
  cCtx.strokeStyle = '#4e3116';
  cCtx.lineWidth = 3;
  cCtx.strokeRect(22, 22, 212, 212);

  const crateWood = new THREE.CanvasTexture(crateCanvas);
  crateWood.colorSpace = THREE.SRGBColorSpace;
  crateWood.anisotropy = maxAnisotropy;

  // 4. Radial fake contact shadow disc
  const [shadCanvas, sCtx] = makeCanvas(128, 128);
  const grad = sCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(20, 16, 12, 0.55)');
  grad.addColorStop(0.55, 'rgba(20, 16, 12, 0.25)');
  grad.addColorStop(1, 'rgba(20, 16, 12, 0)');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shadCanvas);
  contactShadow.colorSpace = THREE.SRGBColorSpace;

  return {
    sandFloor,
    sandstoneWall,
    crateWood,
    contactShadow,
    dispose: () => {
      sandFloor.dispose();
      sandstoneWall.dispose();
      crateWood.dispose();
      contactShadow.dispose();
    },
  };
}
