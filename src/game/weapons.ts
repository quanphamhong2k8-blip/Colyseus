import * as THREE from 'three';
import { WeaponId, WeaponSpec } from './types';

export const WEAPON_SPECS: Record<WeaponId, WeaponSpec> = {
  rifle: {
    id: 'rifle',
    slot: 1,
    name: 'AK-47 Desert',
    shortName: 'AK-47',
    automatic: true,
    fireInterval: 0.1,
    damageBody: 36,
    headshotMult: 3.0,
    magSize: 30,
    reserveMax: 90,
    reloadTime: 2.1,
    maxSpeed: 6.4,
    baseSpread: 0.0022,
    moveSpreadFactor: 0.011,
    jumpSpread: 0.055,
    recoilPitch: 0.026,
    recoilYaw: 0.011,
    recoilSpreadStep: 0.0085,
    recoilDecay: 7.5,
    range: 140,
  },
  pistol: {
    id: 'pistol',
    slot: 2,
    name: 'USP-S Tactical',
    shortName: 'USP-S',
    automatic: false,
    fireInterval: 0.16,
    damageBody: 28,
    headshotMult: 3.0,
    magSize: 12,
    reserveMax: 36,
    reloadTime: 1.45,
    maxSpeed: 7.2,
    baseSpread: 0.0016,
    moveSpreadFactor: 0.006,
    jumpSpread: 0.032,
    recoilPitch: 0.015,
    recoilYaw: 0.005,
    recoilSpreadStep: 0.005,
    recoilDecay: 9.5,
    range: 110,
  },
  knife: {
    id: 'knife',
    slot: 3,
    name: 'Karambit Knife',
    shortName: 'DAO',
    automatic: false,
    fireInterval: 0.42,
    damageBody: 55,
    headshotMult: 2.0,
    magSize: 0,
    reserveMax: 0,
    reloadTime: 0,
    maxSpeed: 8.1,
    baseSpread: 0,
    moveSpreadFactor: 0,
    jumpSpread: 0,
    recoilPitch: 0,
    recoilYaw: 0,
    recoilSpreadStep: 0,
    recoilDecay: 10,
    range: 2.5,
  },
  awp: {
    id: 'awp',
    slot: 4,
    name: 'AWP Magnum',
    shortName: 'AWP',
    automatic: false,
    fireInterval: 1.4, // Bolt-action delay after each shot
    damageBody: 115, // 1-hit kill even on chest/body
    headshotMult: 3.0,
    magSize: 5,
    reserveMax: 20,
    reloadTime: 2.6,
    maxSpeed: 5.5,
    baseSpread: 0.0004, // Pinpoint when scoped & stationary
    moveSpreadFactor: 0.032,
    jumpSpread: 0.08,
    recoilPitch: 0.055,
    recoilYaw: 0.012,
    recoilSpreadStep: 0.015,
    recoilDecay: 5.5,
    range: 180,
  },
};

export interface ViewModelRig {
  root: THREE.Group;
  models: Record<WeaponId, THREE.Group>;
  muzzleFlash: THREE.Mesh;
  muzzleTipOffset: Record<WeaponId, THREE.Vector3>;
  dispose: () => void;
}

/**
 * Builds composite 6-10 part procedural 3D weapon viewmodels with distinct materials
 * (varying roughness/metalness) and a shared muzzle flash mesh.
 */
export function buildWeaponViewModels(): ViewModelRig {
  const root = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const darkSteelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x25282e, roughness: 0.32, metalness: 0.85, flatShading: true }),
  );
  const gunmetalMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3b4049, roughness: 0.4, metalness: 0.72, flatShading: true }),
  );
  const walnutWoodMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x7b4725, roughness: 0.78, metalness: 0.05, flatShading: true }),
  );
  const oliveStockMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x455336, roughness: 0.78, metalness: 0.08, flatShading: true }),
  );
  const polymerMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x181a1f, roughness: 0.82, metalness: 0.08, flatShading: true }),
  );
  const chromeBladeMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xc8d2de, roughness: 0.18, metalness: 0.95, flatShading: true }),
  );
  const scopeGlassMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.15, metalness: 0.9, flatShading: true }),
  );
  const gloveMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2c3028, roughness: 0.85, metalness: 0.05, flatShading: true }),
  );
  const sleeveMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x38434f, roughness: 0.9, metalness: 0.02, flatShading: true }),
  );
  const sightGlowMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0x4ade80 }),
  );

  // --- 1. AK-47 Composite Model ---
  const rifle = new THREE.Group();
  const akReceiver = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.068, 0.095, 0.38)), darkSteelMat);
  akReceiver.position.set(0, 0, -0.05);
  rifle.add(akReceiver);

  const akDustCover = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.056, 0.035, 0.28)), gunmetalMat);
  akDustCover.position.set(0, 0.055, -0.03);
  rifle.add(akDustCover);

  const akHandguard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.062, 0.072, 0.24)), walnutWoodMat);
  akHandguard.position.set(0, -0.004, -0.35);
  rifle.add(akHandguard);

  const akBarrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.013, 0.015, 0.42, 8)), darkSteelMat);
  akBarrel.rotation.x = Math.PI / 2;
  akBarrel.position.set(0, 0.015, -0.58);
  rifle.add(akBarrel);

  const akGasTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.26, 6)), gunmetalMat);
  akGasTube.rotation.x = Math.PI / 2;
  akGasTube.position.set(0, 0.045, -0.37);
  rifle.add(akGasTube);

  const akFrontSight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.016, 0.04, 0.025)), darkSteelMat);
  akFrontSight.position.set(0, 0.045, -0.73);
  rifle.add(akFrontSight);

  const akMag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.19, 0.078)), walnutWoodMat);
  akMag.position.set(0, -0.125, -0.15);
  akMag.rotation.x = -0.26;
  rifle.add(akMag);

  const akGrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.045, 0.13, 0.058)), walnutWoodMat);
  akGrip.position.set(0, -0.095, 0.07);
  akGrip.rotation.x = 0.28;
  rifle.add(akGrip);

  const akStock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.055, 0.10, 0.24)), walnutWoodMat);
  akStock.position.set(0, -0.02, 0.24);
  rifle.add(akStock);

  const akHand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.075, 0.07, 0.11)), gloveMat);
  akHand.position.set(-0.02, -0.045, -0.34);
  rifle.add(akHand);

  const akSleeve = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.085, 0.085, 0.24)), sleeveMat);
  akSleeve.position.set(0.03, -0.11, 0.18);
  rifle.add(akSleeve);

  rifle.position.set(0.24, -0.23, -0.38);

  // --- 2. USP-S Tactical Pistol ---
  const pistol = new THREE.Group();
  const pFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.046, 0.045, 0.22)), polymerMat);
  pFrame.position.set(0, -0.01, -0.06);
  pistol.add(pFrame);

  const pSlide = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.048, 0.044, 0.23)), gunmetalMat);
  pSlide.position.set(0, 0.032, -0.065);
  pistol.add(pSlide);

  const pSuppressor = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.021, 0.021, 0.21, 8)), darkSteelMat);
  pSuppressor.rotation.x = Math.PI / 2;
  pSuppressor.position.set(0, 0.026, -0.28);
  pistol.add(pSuppressor);

  const pGrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.042, 0.13, 0.058)), polymerMat);
  pGrip.position.set(0, -0.085, 0.02);
  pGrip.rotation.x = 0.24;
  pistol.add(pGrip);

  const pRearSightL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.008, 0.012, 0.012)), sightGlowMat);
  pRearSightL.position.set(-0.013, 0.058, 0.035);
  pistol.add(pRearSightL);

  const pRearSightR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.008, 0.012, 0.012)), sightGlowMat);
  pRearSightR.position.set(0.013, 0.058, 0.035);
  pistol.add(pRearSightR);

  const pGlove = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.065, 0.075, 0.095)), gloveMat);
  pGlove.position.set(0, -0.075, 0.03);
  pistol.add(pGlove);

  pistol.position.set(0.24, -0.24, -0.44);
  pistol.visible = false;

  // --- 3. Karambit Combat Knife ---
  const knife = new THREE.Group();
  const kHandle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.032, 0.042, 0.15)), polymerMat);
  kHandle.position.set(0, 0, 0.04);
  knife.add(kHandle);

  const kRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.02, 0.006, 6, 12)), darkSteelMat);
  kRing.rotation.y = Math.PI / 2;
  kRing.position.set(0, 0, 0.125);
  knife.add(kRing);

  const kBladeShape = new THREE.Shape();
  kBladeShape.moveTo(0, 0);
  kBladeShape.quadraticCurveTo(0.06, 0.01, 0.14, -0.045);
  kBladeShape.quadraticCurveTo(0.08, -0.05, 0, -0.026);
  kBladeShape.closePath();

  const kBladeGeo = trackGeo(
    new THREE.ExtrudeGeometry(kBladeShape, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 1 }),
  );
  const kBlade = new THREE.Mesh(kBladeGeo, chromeBladeMat);
  kBlade.rotation.y = Math.PI / 2;
  kBlade.position.set(-0.004, 0.016, -0.03);
  knife.add(kBlade);

  const kHand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.062, 0.068, 0.095)), gloveMat);
  kHand.position.set(0, -0.01, 0.045);
  knife.add(kHand);

  const kSleeve = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.078, 0.08, 0.2)), sleeveMat);
  kSleeve.position.set(0.02, -0.05, 0.22);
  knife.add(kSleeve);

  knife.position.set(0.26, -0.26, -0.42);
  knife.rotation.set(0.2, -0.35, 0.15);
  knife.visible = false;

  // --- 4. AWP Magnum Sniper (10-part composite) ---
  const awp = new THREE.Group();
  const awpChassis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.066, 0.088, 0.56)), oliveStockMat);
  awpChassis.position.set(0, -0.015, -0.14);
  awp.add(awpChassis);

  const awpStock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.058, 0.105, 0.28)), oliveStockMat);
  awpStock.position.set(0, -0.025, 0.22);
  awp.add(awpStock);

  const awpReceiver = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.058, 0.065, 0.28)), darkSteelMat);
  awpReceiver.position.set(0, 0.038, -0.08);
  awp.add(awpReceiver);

  const awpBarrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.016, 0.02, 0.68, 8)), darkSteelMat);
  awpBarrel.rotation.x = Math.PI / 2;
  awpBarrel.position.set(0, 0.035, -0.58);
  awp.add(awpBarrel);

  const awpBrake = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.042, 0.036, 0.075)), gunmetalMat);
  awpBrake.position.set(0, 0.035, -0.94);
  awp.add(awpBrake);

  const awpScopeTube = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.026, 0.024, 0.34, 8)), polymerMat);
  awpScopeTube.rotation.x = Math.PI / 2;
  awpScopeTube.position.set(0, 0.105, -0.09);
  awp.add(awpScopeTube);

  const awpScopeBell = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.034, 0.028, 0.09, 8)), darkSteelMat);
  awpScopeBell.rotation.x = Math.PI / 2;
  awpScopeBell.position.set(0, 0.105, -0.27);
  awp.add(awpScopeBell);

  const awpLens = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.024, 8)), scopeGlassMat);
  awpLens.position.set(0, 0.105, 0.082);
  awp.add(awpLens);

  const awpBolt = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.065, 6)), chromeBladeMat);
  awpBolt.rotation.z = Math.PI / 2;
  awpBolt.position.set(-0.045, 0.04, -0.01);
  awp.add(awpBolt);

  const awpMag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.11, 0.1)), polymerMat);
  awpMag.position.set(0, -0.085, -0.15);
  awp.add(awpMag);

  const awpHand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.075, 0.068, 0.11)), gloveMat);
  awpHand.position.set(-0.02, -0.045, -0.34);
  awp.add(awpHand);

  const awpSleeve = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.085, 0.085, 0.24)), sleeveMat);
  awpSleeve.position.set(0.03, -0.11, 0.18);
  awp.add(awpSleeve);

  awp.position.set(0.24, -0.24, -0.36);
  awp.visible = false;

  // Muzzle flash cone (reused, toggled visible for ~45ms)
  const flashGeo = trackGeo(new THREE.ConeGeometry(0.075, 0.22, 6));
  flashGeo.rotateX(-Math.PI / 2);
  const flashMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffd266,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    }),
  );
  const muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
  muzzleFlash.visible = false;
  root.add(muzzleFlash);

  root.add(rifle, pistol, knife, awp);

  return {
    root,
    models: { rifle, pistol, knife, awp },
    muzzleFlash,
    muzzleTipOffset: {
      rifle: new THREE.Vector3(0.24, -0.21, -1.2),
      pistol: new THREE.Vector3(0.24, -0.21, -0.84),
      knife: new THREE.Vector3(0.24, -0.22, -0.55),
      awp: new THREE.Vector3(0.24, -0.20, -1.36),
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
