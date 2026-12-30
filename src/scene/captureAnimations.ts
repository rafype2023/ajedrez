import gsap from 'gsap';
import * as THREE from 'three';
import type { Color, PieceSymbol } from 'chess.js';
import { soundEngine } from '../audio/soundEngine.ts';

export type ClipPlayOptions = {
  loop?: boolean;
  timeScale?: number;
  fadeIn?: number;
  clampWhenFinished?: boolean;
  startAt?: number;
};

export interface AnimatablePiece3D {
  uid: string;
  color: Color;
  is3DModel: boolean;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  facingHolder: THREE.Group;
  billboardHolder: THREE.Group;
  planeMesh: THREE.Mesh;
  dizzyGroup: THREE.Group;
  frozenGroup: THREE.Group;
  height: number;
  extraSpinY: number;
  isOnBench: boolean;
  playClip: (name: string, opts?: ClipPlayOptions) => void;
}

export interface AnimationHelpers {
  spawnComicBurst: (pos: THREE.Vector3, text: string, color?: string) => void;
  focusCameraOnFight: (
    tl: gsap.core.Timeline,
    fightPos: THREE.Vector3,
    combatDuration?: number
  ) => { restoreAtEnd: (tl: gsap.core.Timeline, atTime?: string) => void };
}

// ~75% slower slow-motion combat playback scale (vs previous ~1.7x speed)
const COMBAT_SLOWMO = 0.44;
const VICTIM_SLOWMO = 0.46;

export function defaultFacingY(color: Color): number {
  return color === 'w' ? Math.PI : 0;
}

function computeHeadingY(
  from: THREE.Vector3,
  to: THREE.Vector3,
  fallback: number
): number {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  if (dx * dx + dz * dz < 0.0001) return fallback;
  return Math.atan2(dx, dz);
}

/**
 * Full 3D Skeletal Movement + GSAP spatial choreography per piece rank
 */
export function buildMovementTimeline(
  piece: AnimatablePiece3D,
  type: PieceSymbol,
  fromPos: THREE.Vector3,
  toPos: THREE.Vector3,
  rookCastle?: {
    piece: AnimatablePiece3D;
    fromPos: THREE.Vector3;
    toPos: THREE.Vector3;
  }
): gsap.core.Timeline {
  const tl = gsap.timeline();
  const dist = fromPos.distanceTo(toPos);
  const restYaw = defaultFacingY(piece.color);
  const moveYaw = computeHeadingY(fromPos, toPos, restYaw);

  if (rookCastle) {
    const rPiece = rookCastle.piece;
    const rMoveYaw = computeHeadingY(
      rookCastle.fromPos,
      rookCastle.toPos,
      restYaw
    );

    tl.add(() => {
      soundEngine.playStep(true);
      piece.facingHolder.rotation.y = moveYaw;
      rPiece.facingHolder.rotation.y = rMoveYaw;
      piece.playClip('Walk', { timeScale: 1.25, fadeIn: 0.08 });
      rPiece.playClip('Walk', { timeScale: 1.45, fadeIn: 0.08 });
    }, 0);

    tl.to(
      piece.root.position,
      { x: toPos.x, z: toPos.z, duration: 0.85, ease: 'power1.inOut' },
      0
    );
    tl.to(
      rPiece.root.position,
      {
        x: rookCastle.toPos.x,
        z: rookCastle.toPos.z,
        duration: 0.85,
        ease: 'power1.inOut',
      },
      0
    );
    tl.to(
      piece.bodyPivot.rotation,
      { x: 0.28, duration: 0.22, yoyo: true, repeat: 1, ease: 'sine.inOut' },
      0.3
    );
    tl.to(
      rPiece.bodyPivot.rotation,
      { x: 0.28, duration: 0.22, yoyo: true, repeat: 1, ease: 'sine.inOut' },
      0.3
    );
    tl.add(() => {
      soundEngine.playStep(true);
      piece.playClip('Idle', { fadeIn: 0.18 });
      rPiece.playClip('Idle', { fadeIn: 0.18 });
      piece.facingHolder.rotation.y = restYaw;
      rPiece.facingHolder.rotation.y = restYaw;
    }, 0.85);
    return tl;
  }

  tl.set(piece.facingHolder.rotation, { y: moveYaw }, 0);

  switch (type) {
    case 'p': {
      const isDouble = dist > 1.6;
      const totalDur = isDouble ? 0.78 : 0.62;
      const steps = isDouble ? 4 : 3;
      const stepDur = totalDur / steps;

      tl.add(() => {
        piece.playClip('HappyWalk', {
          timeScale: isDouble ? 1.85 : 1.45,
          fadeIn: 0.08,
        });
      }, 0);

      tl.to(
        piece.root.position,
        { x: toPos.x, z: toPos.z, duration: totalDur, ease: 'none' },
        0
      );

      for (let i = 0; i < steps; i++) {
        const t = i * stepDur;
        tl.add(() => soundEngine.playStep(false), t);
        if (!piece.is3DModel) {
          tl.to(
            piece.root.position,
            {
              y: isDouble ? 0.22 : 0.12,
              duration: stepDur * 0.5,
              yoyo: true,
              repeat: 1,
              ease: 'sine.out',
            },
            t
          );
        }
      }

      tl.add(() => {
        piece.playClip('Idle', { fadeIn: 0.18 });
      }, totalDur);
      tl.to(
        piece.facingHolder.rotation,
        { y: restYaw, duration: 0.16 },
        totalDur
      );
      break;
    }

    case 'n': {
      const dur = 0.68;
      tl.add(() => {
        soundEngine.playNeigh();
        piece.playClip('SwaggerWalk', {
          loop: true,
          timeScale: 1.35,
          fadeIn: 0.08,
        });
      }, 0);

      tl.to(
        piece.root.position,
        { x: toPos.x, z: toPos.z, duration: dur, ease: 'power1.inOut' },
        0.06
      );
      tl.to(
        piece.root.position,
        { y: 2.25, duration: dur * 0.5, ease: 'power2.out' },
        0.06
      );
      tl.to(
        piece.root.position,
        { y: 0, duration: dur * 0.5, ease: 'power2.in' },
        0.06 + dur * 0.5
      );
      tl.add(() => {
        soundEngine.playStep(true);
        piece.playClip('Idle', { fadeIn: 0.18 });
      }, 0.06 + dur);
      tl.to(
        piece.facingHolder.rotation,
        { y: restYaw, duration: 0.16 },
        0.06 + dur
      );
      break;
    }

    case 'b': {
      const dur = Math.min(0.95, 0.48 + dist * 0.075);
      tl.add(() => {
        soundEngine.playSlide();
        piece.playClip('SwaggerWalk', { timeScale: 1.55, fadeIn: 0.08 });
      }, 0);
      tl.to(
        piece.bodyPivot.rotation,
        { z: -0.14, duration: 0.15, ease: 'power2.out' },
        0
      );
      tl.to(
        piece.root.position,
        { x: toPos.x, z: toPos.z, duration: dur, ease: 'power1.inOut' },
        0
      );
      tl.to(piece.bodyPivot.rotation, { z: 0, duration: 0.16 }, dur - 0.1);
      tl.add(() => {
        piece.playClip('Idle', { fadeIn: 0.18 });
      }, dur);
      tl.to(piece.facingHolder.rotation, { y: restYaw, duration: 0.16 }, dur);
      break;
    }

    case 'r': {
      const steps = Math.max(3, Math.min(7, Math.round(dist * 1.3)));
      const totalDur = Math.max(0.62, steps * 0.14);
      const stepDur = totalDur / steps;

      tl.add(() => {
        piece.playClip('Walk', { timeScale: 1.55, fadeIn: 0.08 });
      }, 0);
      tl.to(
        piece.root.position,
        { x: toPos.x, z: toPos.z, duration: totalDur, ease: 'none' },
        0
      );
      for (let i = 0; i < steps; i++) {
        tl.add(() => soundEngine.playStep(true), i * stepDur);
      }
      tl.add(() => {
        piece.playClip('Idle', { fadeIn: 0.18 });
      }, totalDur);
      tl.to(
        piece.facingHolder.rotation,
        { y: restYaw, duration: 0.16 },
        totalDur
      );
      break;
    }

    case 'q': {
      const dur = Math.min(0.95, 0.54 + dist * 0.07);
      tl.add(() => {
        soundEngine.playSlide();
        piece.playClip('StrutWalk', { timeScale: 1.45, fadeIn: 0.08 });
      }, 0);
      tl.to(
        piece.root.position,
        { x: toPos.x, z: toPos.z, duration: dur, ease: 'power1.inOut' },
        0
      );
      tl.add(() => {
        piece.playClip('Idle', { fadeIn: 0.22 });
      }, dur - 0.05);
      tl.to(
        piece,
        {
          extraSpinY: Math.PI * 2,
          duration: 0.42,
          ease: 'power2.out',
          onComplete: () => {
            piece.extraSpinY = 0;
          },
        },
        dur - 0.08
      );
      tl.to(
        piece.facingHolder.rotation,
        { y: restYaw, duration: 0.2 },
        dur + 0.12
      );
      break;
    }

    case 'k': {
      const totalDur = 0.72;
      tl.add(() => {
        piece.playClip('Walk', { timeScale: 1.1, fadeIn: 0.08 });
      }, 0);
      tl.to(
        piece.root.position,
        { x: toPos.x, z: toPos.z, duration: totalDur, ease: 'none' },
        0
      );
      tl.add(() => soundEngine.playStep(true), 0.22);
      tl.add(() => soundEngine.playStep(true), 0.58);
      tl.add(() => {
        piece.playClip('Idle', { fadeIn: 0.2 });
      }, totalDur);
      tl.to(
        piece.facingHolder.rotation,
        { y: restYaw, duration: 0.18 },
        totalDur
      );
      break;
    }
  }

  return tl;
}

/**
 * Full 3D Cinematic Slow-Motion Combat (~75% slower slow-motion!) with updated piece movesets:
 * - Peón: Punch + CrossPunch + SurpriseUppercut in slow-mo -> Victim KnockedOut flat on back!
 * - Dama: KneeJabsUppercut2 ("Knee Jabs To Uppercut-2") in slow-mo — two brutal knee jabs + sky-high uppercut launching victim overhead & off the board!
 * - Alfil: PunchElbowCombo ("Punch To Elbow Combo") in slow-mo — jab, body hook, right cross & crushing elbow strike spinning victim like a top!
 * - Caballo: High 3D arc leap + RoundhouseKick ("Roundhouse Kick") in slow-mo — full 360° martial-arts boot launching victim sky-high!
 * - Torre: Locomotive charge + CapoeiraKick ("Meia Lua De Frente") & HeavyKick2 smash + boxing bell in slow-mo!
 * - Rey: Calm approach (mocking bow vs Queen) + KneeJab & BackKick ("Chapa 2") presidential beatdown in slow-mo!
 */
export function buildCaptureTimeline(opts: {
  attacker: AnimatablePiece3D;
  attackerType: PieceSymbol;
  victim: AnimatablePiece3D;
  victimType: PieceSymbol;
  fromPos: THREE.Vector3;
  capturePos: THREE.Vector3;
  finalPos: THREE.Vector3;
  benchPos: THREE.Vector3;
  helpers: AnimationHelpers;
  onLandOnBench: () => void;
}): gsap.core.Timeline {
  const {
    attacker,
    attackerType,
    victim,
    victimType,
    fromPos,
    capturePos,
    finalPos,
    benchPos,
    helpers,
    onLandOnBench,
  } = opts;

  const tl = gsap.timeline();
  const camCtrl = helpers.focusCameraOnFight(tl, capturePos, 6.2);

  const dir = new THREE.Vector3().subVectors(capturePos, fromPos);
  if (dir.lengthSq() < 0.001) dir.set(0, 0, attacker.color === 'w' ? -1 : 1);
  dir.normalize();

  const attYaw = Math.atan2(dir.x, dir.z);
  const vicYaw = Math.atan2(-dir.x, -dir.z);
  const restYaw = defaultFacingY(attacker.color);
  const benchYaw = benchPos.x < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;

  // Tight melee contact distance so knees, elbows, fists, and kicks physically connect!
  const reachDist = attackerType === 'n' || attackerType === 'p' ? 0.64 : 0.56;
  const standOff = capturePos.clone().addScaledVector(dir, -reachDist);
  const flyOutPos = capturePos
    .clone()
    .addScaledVector(dir, 3.8)
    .add(new THREE.Vector3(benchPos.x > 0 ? 2.2 : -2.2, 0, 0));

  tl.set(attacker.facingHolder.rotation, { y: attYaw }, 0);
  tl.set(victim.facingHolder.rotation, { y: vicYaw }, 0);

  switch (attackerType) {
    case 'p': {
      // PEÓN (Slow-Motion ~0.35x): Assigned "Martelo 2" (baked as 'HighKick')!
      // Martelo 2 native duration = 1.30s, LeftFoot head-kick peak @ 0.50s -> at 0.35x peak hits at +1.43s, full recovery finishes at +3.71s!
      const pMarteloScale = 0.35;
      tl.add(() => {
        attacker.playClip('HappyWalk', { timeScale: 1.7, fadeIn: 0.06 });
      }, 0);
      tl.to(attacker.root.position, {
        x: standOff.x,
        z: standOff.z,
        duration: 0.48,
        ease: 'power1.out',
      });

      // Engage Slow-Motion Martelo 2 Capoeira High Kick!
      tl.add(() => {
        soundEngine.playSpinKick();
        attacker.playClip('HighKick', {
          loop: false,
          timeScale: pMarteloScale,
          fadeIn: 0.08,
          clampWhenFinished: true,
        });
      });

      // LeftFoot connects directly with victim's head at +1.43s!
      tl.add(() => {
        soundEngine.playSlap();
        soundEngine.playUppercut();
        helpers.spawnComicBurst(
          capturePos.clone().add(new THREE.Vector3(0, 1.58, 0)),
          '¡MARTELO!',
          '#fbbf24'
        );
        victim.playClip('KnockedOut', {
          loop: false,
          timeScale: VICTIM_SLOWMO,
          fadeIn: 0.06,
          clampWhenFinished: true,
        });
      }, '+=1.43');

      // Victim collapses onto their back in slow-motion while Pawn finishes Martelo 2 follow-through!
      tl.to(victim.root.position, {
        x: capturePos.x + dir.x * 1.1,
        z: capturePos.z + dir.z * 1.1,
        duration: 2.1,
        ease: 'power2.out',
      });
      if (!victim.is3DModel) {
        tl.to(
          victim.bodyPivot.rotation,
          { x: -Math.PI * 0.48, duration: 1.2 },
          '<'
        );
      }

      tl.add(() => soundEngine.playStep(true), '-=0.4');
      tl.to(victim.root.scale, {
        x: 0.01,
        y: 0.01,
        z: 0.01,
        duration: 0.32,
        delay: 0.25,
        ease: 'back.in(2)',
      });

      tl.add(() => {
        attacker.playClip('HappyWalk', { timeScale: 1.3, fadeIn: 0.15 });
      }, '-=0.25');
      tl.to(
        attacker.root.position,
        { x: finalPos.x, z: finalPos.z, y: 0, duration: 0.36, ease: 'none' },
        '<'
      );
      tl.add(() => {
        attacker.playClip('Idle', { fadeIn: 0.22 });
      });
      break;
    }

    case 'q': {
      // DAMA (Slow-Motion ~0.46x): Assigned "Knee Jabs To Uppercut-2" (KneeJabsUppercut2)!
      // Native peaks: startAt 0.65s -> Knee Jab 1 @ 1.15s (+1.08s), Knee Jab 2 @ 2.35s (+2.60s), Sky Uppercut @ 3.60s (+2.71s)!
      const qScale = 0.48;
      tl.add(() => {
        soundEngine.playSlide();
        attacker.playClip('StrutWalk', { timeScale: 1.5, fadeIn: 0.06 });
      }, 0);
      tl.to(attacker.root.position, {
        x: standOff.x,
        z: standOff.z,
        duration: 0.5,
        ease: 'power1.out',
      });

      // Engage Slow-Mo Knee Jabs To Uppercut-2!
      tl.add(() => {
        attacker.playClip('KneeJabsUppercut2', {
          loop: false,
          timeScale: qScale,
          fadeIn: 0.12,
          startAt: 0.65,
        });
      });

      // Hit 1: Clinch & First Knee Jab (native 1.15s -> delta 0.50s / 0.48 = +1.04s)
      tl.add(() => {
        soundEngine.playSlap();
        helpers.spawnComicBurst(
          capturePos.clone().add(new THREE.Vector3(0, 1.25, 0)),
          '¡RODILLAZO!',
          '#e879f9'
        );
        victim.playClip('KnockedOut2', {
          loop: false,
          timeScale: VICTIM_SLOWMO,
          fadeIn: 0.08,
        });
      }, '+=1.04');
      tl.to(victim.bodyPivot.rotation, {
        x: 0.24,
        duration: 0.35,
        yoyo: true,
        repeat: 1,
      });

      // Hit 2: Second Knee Jab / Clinch Strike (native 2.35s -> delta from 1.15s is 1.20s / 0.48 = +2.50s, minus 0.70s tween = +1.80s)
      tl.add(() => {
        soundEngine.playSlap();
        helpers.spawnComicBurst(
          capturePos.clone().add(new THREE.Vector3(0.14, 1.35, 0)),
          '¡TOMA!',
          '#f472b6'
        );
      }, '+=1.8');
      tl.to(victim.bodyPivot.rotation, {
        z: -0.24,
        duration: 0.32,
        yoyo: true,
        repeat: 1,
      });

      // Hit 3: Sky-High Queen Uppercut & Launch Out of the Board! (native 3.60s -> delta from 2.35s is 1.25s / 0.48 = +2.60s, minus 0.64s = +1.96s)
      tl.add(() => {
        soundEngine.playUppercut();
        soundEngine.playThrowWhistle();
        helpers.spawnComicBurst(
          capturePos.clone().add(new THREE.Vector3(0, 1.95, 0)),
          '¡PA’ FUERA!',
          '#f43f5e'
        );
        victim.playClip('DeathFromBack', {
          loop: false,
          timeScale: VICTIM_SLOWMO,
          fadeIn: 0.06,
        });
      }, '+=1.96');

      // Victim rockets overhead & tumbles in slow-motion out to the bench!
      tl.to(victim.root.position, {
        x: benchPos.x,
        z: benchPos.z,
        duration: 1.35,
        ease: 'power1.out',
      });
      tl.to(
        victim.root.position,
        { y: 3.6, duration: 0.68, ease: 'power2.out' },
        '<'
      );
      tl.to(
        victim.bodyPivot.rotation,
        { z: Math.PI * 4, duration: 1.35, ease: 'none' },
        '<'
      );
      tl.to(
        victim.root.position,
        { y: benchPos.y, duration: 0.67, ease: 'power2.in' },
        '-=0.67'
      );

      // Queen struts onto square and twirls triumphantly
      tl.to(
        attacker.root.position,
        { x: finalPos.x, z: finalPos.z, duration: 0.42, ease: 'power2.out' },
        '-=0.55'
      );
      tl.add(() => {
        attacker.playClip('Idle', { fadeIn: 0.25 });
      }, '-=0.3');
      tl.to(
        attacker,
        {
          extraSpinY: Math.PI * 2,
          duration: 0.65,
          ease: 'power2.out',
          onComplete: () => {
            attacker.extraSpinY = 0;
          },
        },
        '-=0.4'
      );
      break;
    }

    case 'b': {
      const isAlfil2 = attacker.uid.endsWith('_alfil2');

      if (isAlfil2) {
        // ALFIL 2 (Slow-Motion ~0.42x): Assigned "Stabbing.fbx" (baked as 'StabAttack')!
        // Native wind-up @ 0.40s, full thrust impact @ 0.82s -> at 0.42x impact hits at +1.95s!
        const bStabScale = 0.42;
        tl.add(() => {
          soundEngine.playSlide();
          attacker.playClip('SwaggerWalk', { timeScale: 1.6, fadeIn: 0.06 });
        }, 0);
        tl.to(attacker.root.position, {
          x: standOff.x,
          z: standOff.z,
          duration: 0.46,
          ease: 'power2.out',
        });

        tl.add(() => {
          attacker.playClip('StabAttack', {
            loop: false,
            timeScale: bStabScale,
            fadeIn: 0.1,
            clampWhenFinished: true,
          });
        });

        // Thrust connects at +1.95s!
        tl.add(() => {
          soundEngine.playSlap();
          soundEngine.playUppercut();
          helpers.spawnComicBurst(
            capturePos.clone().add(new THREE.Vector3(0, 1.48, 0)),
            '¡PUÑALÁ POLÍTICA!',
            '#f43f5e'
          );
          victim.playClip('DeathFromBack', {
            loop: false,
            timeScale: VICTIM_SLOWMO,
            fadeIn: 0.06,
            clampWhenFinished: true,
          });
        }, '+=1.95');

        // Brief stagger hold as attacker yanks back, then victim spins out to bench!
        tl.to(victim.bodyPivot.rotation, {
          x: 0.25,
          duration: 0.45,
          yoyo: true,
          repeat: 1,
        });

        tl.to(victim, {
          extraSpinY: Math.PI * 8,
          duration: 1.35,
          ease: 'power1.inOut',
          onComplete: () => {
            victim.extraSpinY = 0;
          },
        });
        tl.to(
          victim.root.position,
          {
            x: benchPos.x,
            z: benchPos.z,
            y: 1.45,
            duration: 0.9,
            ease: 'power2.out',
          },
          '<'
        );
        tl.to(victim.root.position, {
          y: benchPos.y,
          duration: 0.45,
          ease: 'power2.in',
        });

        tl.to(
          attacker.root.position,
          { x: finalPos.x, z: finalPos.z, y: 0, duration: 0.35 },
          '-=0.45'
        );
        tl.add(() => attacker.playClip('Idle', { fadeIn: 0.22 }));
        break;
      }

      // ALFIL 1 (Slow-Motion ~0.50x): Keeps "Punch To Elbow Combo" (PunchElbowCombo)!
      const bScale = 0.5;
      tl.add(() => {
        soundEngine.playSlide();
        attacker.playClip('SwaggerWalk', { timeScale: 1.6, fadeIn: 0.06 });
      }, 0);
      tl.to(attacker.root.position, {
        x: standOff.x,
        z: standOff.z,
        duration: 0.46,
        ease: 'power2.out',
      });

      // Engage Slow-Mo Punch To Elbow Combo!
      tl.add(() => {
        attacker.playClip('PunchElbowCombo', {
          loop: false,
          timeScale: bScale,
          fadeIn: 0.1,
          startAt: 0.3,
        });
      });

      // Hit 1: Opening Jab (0.60s native -> delta 0.30s / 0.50 = +0.60s)
      tl.add(() => {
        soundEngine.playSlap();
        helpers.spawnComicBurst(
          capturePos.clone().add(new THREE.Vector3(-0.1, 1.4, 0)),
          '¡JAB!',
          '#4ade80'
        );
        victim.playClip('KnockedOut2', {
          loop: false,
          timeScale: VICTIM_SLOWMO,
          fadeIn: 0.08,
        });
      }, '+=0.6');
      tl.to(victim.bodyPivot.rotation, {
        z: 0.2,
        duration: 0.28,
        yoyo: true,
        repeat: 1,
      });

      // Hit 2: Heavy Right Cross (3.00s native -> delta 2.40s / 0.50 = 4.80s, minus 0.56s = +4.24s; add mid-combo whoosh at +1.6s!)
      tl.add(() => {
        soundEngine.playSpinKick();
        helpers.spawnComicBurst(
          capturePos.clone().add(new THREE.Vector3(0.12, 1.32, 0)),
          '¡GANCHO!',
          '#2dd4bf'
        );
      }, '+=1.55');

      tl.add(() => {
        soundEngine.playSlap();
        helpers.spawnComicBurst(
          capturePos.clone().add(new THREE.Vector3(0, 1.58, 0)),
          '¡RECTO!',
          '#a3e635'
        );
      }, '+=2.65');
      tl.to(victim.bodyPivot.rotation, {
        z: -0.25,
        duration: 0.25,
        yoyo: true,
        repeat: 1,
      });

      // Hit 3: Crushing Elbow Smash Finisher! (3.75s native -> delta 0.75s / 0.50 = 1.50s, minus 0.50s = +1.00s)
      tl.add(() => {
        soundEngine.playUppercut();
        helpers.spawnComicBurst(
          capturePos.clone().add(new THREE.Vector3(0, 1.65, 0)),
          '¡CODAZO!',
          '#22c55e'
        );
      }, '+=0.95');

      // Victim spins rapidly like a trompo in slow-mo flight to the bench!
      tl.to(victim, {
        extraSpinY: Math.PI * 10,
        duration: 1.35,
        ease: 'power1.inOut',
        onComplete: () => {
          victim.extraSpinY = 0;
        },
      });
      tl.to(
        victim.root.position,
        {
          x: benchPos.x,
          z: benchPos.z,
          y: 1.5,
          duration: 0.9,
          ease: 'power2.out',
        },
        '<'
      );
      tl.to(victim.root.position, {
        y: benchPos.y,
        duration: 0.45,
        ease: 'power2.in',
      });

      tl.to(
        attacker.root.position,
        { x: finalPos.x, z: finalPos.z, y: 0, duration: 0.35 },
        '-=0.45'
      );
      tl.add(() => attacker.playClip('Idle', { fadeIn: 0.22 }));
      break;
    }

    case 'n': {
      // CABALLO (Slow-Motion ~0.42x): High 3D Arc Jump + Assigned "Roundhouse Kick" (RoundhouseKick)!
      // RoundhouseKick native peak: RightFoot(z=1.37m) @ 1.00s! Starting at 0.20s -> peak lands at (1.00-0.20)/0.42 = +1.90s, full follow-through to 2.10s (+2.6s)!
      const nScale = 0.42;
      tl.add(() => {
        soundEngine.playNeigh();
        attacker.playClip('HighKick', {
          loop: false,
          timeScale: 0.95,
          fadeIn: 0.06,
        });
      }, 0);
      tl.to(
        attacker.root.position,
        {
          x: standOff.x,
          z: standOff.z,
          duration: 0.58,
          ease: 'power1.inOut',
        },
        0
      );
      tl.to(
        attacker.root.position,
        { y: 2.25, duration: 0.29, yoyo: true, repeat: 1, ease: 'power2.out' },
        0
      );

      // Engage Slow-Motion 360° Roundhouse Kick!
      tl.add(() => {
        soundEngine.playSpinKick();
        attacker.playClip('RoundhouseKick', {
          loop: false,
          timeScale: nScale,
          fadeIn: 0.1,
          startAt: 0.2,
        });
      });

      // Boot impacts victim's jaw in bullet-time! (+1.88s)
      tl.add(() => {
        soundEngine.playHorseKick();
        helpers.spawnComicBurst(
          capturePos.clone().add(new THREE.Vector3(0, 1.62, 0)),
          '¡PATADÓN!',
          '#f97316'
        );
        victim.playClip('DeathFromBack', {
          loop: false,
          timeScale: VICTIM_SLOWMO,
          fadeIn: 0.06,
        });
      }, '+=1.88');

      // Victim rockets sky-high in slow-motion parabola over the board to the bench while Knight finishes the roundhouse follow-through!
      tl.to(victim.root.position, {
        x: benchPos.x,
        z: benchPos.z,
        duration: 1.45,
        ease: 'power1.out',
      });
      tl.to(
        victim.root.position,
        { y: 4.3, duration: 0.72, ease: 'power2.out' },
        '<'
      );
      tl.to(
        victim.bodyPivot.rotation,
        { z: Math.PI * 3, x: -Math.PI, duration: 1.45, ease: 'none' },
        '<'
      );
      tl.to(
        victim.root.position,
        { y: benchPos.y, duration: 0.73, ease: 'power2.in' },
        '-=0.73'
      );

      // Let Knight finish landing the roundhouse stance before stepping onto target square
      tl.to(
        attacker.root.position,
        { x: finalPos.x, z: finalPos.z, y: 0, duration: 0.36 },
        '-=0.35'
      );
      tl.add(() => attacker.playClip('Idle', { fadeIn: 0.22 }));
      break;
    }

    case 'r': {
      const isTorre2 = attacker.uid.endsWith('_torre2');

      if (isTorre2) {
        // TORRE 2 (Slow-Motion ~0.40x): Assigned "Cross Punch.fbx" (CrossPunch)!
        // Native peak @ 1.15s; starting at 0.35s -> fist impacts jaw at (1.15 - 0.35) / 0.40 = +2.00s!
        const rCrossScale = 0.4;
        tl.add(() => {
          soundEngine.playStep(true);
          attacker.playClip('Walk', { timeScale: 2.1, fadeIn: 0.05 });
        }, 0);
        tl.to(attacker.root.position, {
          x: standOff.x,
          z: standOff.z,
          duration: 0.42,
          ease: 'power2.in',
        });

        tl.add(() => {
          attacker.playClip('CrossPunch', {
            loop: false,
            timeScale: rCrossScale,
            fadeIn: 0.1,
            startAt: 0.35,
            clampWhenFinished: true,
          });
        });

        tl.add(() => {
          soundEngine.playSlap();
          soundEngine.playBoxingBell();
          helpers.spawnComicBurst(
            capturePos.clone().add(new THREE.Vector3(0, 1.58, 0)),
            '¡DERECHAZO!',
            '#38bdf8'
          );
          victim.playClip('DeathFromBack', {
            loop: false,
            timeScale: VICTIM_SLOWMO,
            fadeIn: 0.06,
            clampWhenFinished: true,
          });
        }, '+=2.0');

        tl.to(victim.root.position, {
          x: flyOutPos.x,
          z: flyOutPos.z,
          y: 2.6,
          duration: 1.35,
          ease: 'power2.out',
        });
        tl.to(
          victim.bodyPivot.rotation,
          { x: -Math.PI * 2.5, z: Math.PI, duration: 1.35, ease: 'none' },
          '<'
        );
        tl.to(victim.root.scale, {
          x: 0.01,
          y: 0.01,
          z: 0.01,
          duration: 0.24,
        });

        tl.to(
          attacker.root.position,
          { x: finalPos.x, z: finalPos.z, duration: 0.35, ease: 'power2.out' },
          '-=0.45'
        );
        tl.add(() => attacker.playClip('Idle', { fadeIn: 0.22 }));
        break;
      }

      // TORRE 1 (Slow-Motion ~0.44x): Keeps CapoeiraKick ("Meia Lua De Frente.fbx") + HeavyKick2 ("Kicking-2.fbx") + boxing bell!
      tl.add(() => {
        soundEngine.playStep(true);
        attacker.playClip('Walk', { timeScale: 2.2, fadeIn: 0.05 });
      }, 0);
      tl.to(attacker.root.position, {
        x: standOff.x,
        z: standOff.z,
        duration: 0.42,
        ease: 'power2.in',
      });

      // Slow-mo Spinning Sweep (CapoeiraKick) + Power Smash!
      tl.add(() => {
        soundEngine.playSpinKick();
        attacker.playClip('CapoeiraKick', {
          loop: false,
          timeScale: COMBAT_SLOWMO,
          fadeIn: 0.1,
          startAt: 0.25,
        });
      });

      tl.add(() => {
        soundEngine.playSlap();
        helpers.spawnComicBurst(
          capturePos.clone().add(new THREE.Vector3(0, 1.48, 0)),
          '¡IMPACTO!',
          '#38bdf8'
        );
        victim.playClip('KnockedOut2', {
          loop: false,
          timeScale: VICTIM_SLOWMO,
          fadeIn: 0.08,
        });
      }, '+=1.45');

      tl.add(() => {
        attacker.playClip('HeavyKick2', {
          loop: false,
          timeScale: COMBAT_SLOWMO,
          fadeIn: 0.14,
          startAt: 0.45,
        });
      }, '+=0.9');

      tl.add(() => {
        soundEngine.playBoxingBell();
        helpers.spawnComicBurst(
          capturePos.clone().add(new THREE.Vector3(0, 1.65, 0)),
          '¡TRENAZO!',
          '#0ea5e9'
        );
        victim.playClip('DeathFromBack', {
          loop: false,
          timeScale: VICTIM_SLOWMO,
          fadeIn: 0.06,
          clampWhenFinished: true,
        });
      }, '+=1.35');

      tl.to(victim.root.position, {
        x: flyOutPos.x,
        z: flyOutPos.z,
        y: 2.7,
        duration: 1.25,
        ease: 'power2.out',
      });
      tl.to(
        victim.bodyPivot.rotation,
        { x: -Math.PI * 2.5, z: Math.PI, duration: 1.25, ease: 'none' },
        '<'
      );
      tl.to(victim.root.scale, {
        x: 0.01,
        y: 0.01,
        z: 0.01,
        duration: 0.24,
      });

      tl.to(
        attacker.root.position,
        { x: finalPos.x, z: finalPos.z, duration: 0.35, ease: 'power2.out' },
        '-=0.45'
      );
      tl.add(() => attacker.playClip('Idle', { fadeIn: 0.22 }));
      break;
    }

    case 'k': {
      // REY (Slow-Motion ~0.44x): Heavy approach (mocking bow vs Queen) + FrontKick + Chapa BackKick finisher!
      tl.add(() => {
        attacker.playClip('Walk', { timeScale: 1.15, fadeIn: 0.08 });
      }, 0);
      tl.to(attacker.root.position, {
        x: standOff.x,
        z: standOff.z,
        duration: 0.52,
        ease: 'none',
      });
      tl.add(() => soundEngine.playStep(true), 0.24);

      if (victimType === 'q') {
        tl.add(() => attacker.playClip('Idle', { fadeIn: 0.1 }));
        tl.to(attacker.bodyPivot.rotation, {
          x: 0.45,
          duration: 0.32,
          yoyo: true,
          repeat: 1,
          ease: 'sine.inOut',
        });
      }

      // Hit 1: Slow-mo Presidential FrontKick
      tl.add(() => {
        attacker.playClip('FrontKick', {
          loop: false,
          timeScale: COMBAT_SLOWMO,
          fadeIn: 0.1,
          startAt: 0.2,
        });
      });
      tl.add(() => {
        soundEngine.playSlap();
        helpers.spawnComicBurst(
          capturePos.clone().add(new THREE.Vector3(0, 1.38, 0)),
          '¡FUERA!',
          '#fde047'
        );
        victim.playClip('KnockedOut2', {
          loop: false,
          timeScale: VICTIM_SLOWMO,
          fadeIn: 0.08,
        });
      }, '+=1.25');

      // Hit 2: Slow-mo Chapa BackKick Finisher!
      tl.add(() => {
        attacker.playClip('BackKick', {
          loop: false,
          timeScale: COMBAT_SLOWMO,
          fadeIn: 0.14,
        });
      }, '+=0.85');
      tl.add(() => {
        soundEngine.playHeadbutt();
        helpers.spawnComicBurst(
          capturePos.clone().add(new THREE.Vector3(0, 1.6, 0)),
          '¡DECRETAZO!',
          '#facc15'
        );
        victim.playClip('DeathFromBack', {
          loop: false,
          timeScale: VICTIM_SLOWMO,
          fadeIn: 0.06,
          clampWhenFinished: true,
        });
      }, '+=1.35');

      tl.to(victim.root.position, {
        x: flyOutPos.x,
        z: flyOutPos.z,
        y: 0.45,
        duration: 1.3,
        ease: 'power2.out',
      });
      tl.to(
        victim.bodyPivot.rotation,
        { x: -Math.PI * 3, duration: 1.3, ease: 'none' },
        '<'
      );
      tl.to(victim.root.scale, {
        x: 0.01,
        y: 0.01,
        z: 0.01,
        duration: 0.24,
      });

      tl.to(
        attacker.root.position,
        { x: finalPos.x, z: finalPos.z, duration: 0.36, ease: 'power2.out' },
        '-=0.45'
      );
      tl.add(() => attacker.playClip('Idle', { fadeIn: 0.22 }));
      break;
    }
  }

  tl.to(attacker.facingHolder.rotation, { y: restYaw, duration: 0.24 }, '-=0.15');

  tl.add(() => {
    onLandOnBench();
    soundEngine.playDizzyStars();
    victim.facingHolder.rotation.y = benchYaw;
    victim.playClip('BenchDazed', {
      loop: true,
      timeScale: 0.85,
      fadeIn: 0.12,
    });
  });

  tl.set(victim.root.position, {
    x: benchPos.x,
    y: benchPos.y + 0.45,
    z: benchPos.z,
  });
  tl.set(victim.bodyPivot.rotation, {
    x: 0,
    y: 0,
    z: victim.is3DModel ? 0 : benchPos.x < 0 ? 0.19 : -0.19,
  });
  tl.set(victim.root.scale, { x: 0.84, y: 0.84, z: 0.84 });
  tl.to(victim.root.position, {
    y: benchPos.y,
    duration: 0.3,
    ease: 'bounce.out',
  });

  camCtrl.restoreAtEnd(tl, '-=0.2');
  return tl;
}
