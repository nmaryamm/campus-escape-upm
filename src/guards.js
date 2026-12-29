import * as THREE from 'three';
import { isDanielCalm, isPakMatFriendly } from '../shared/storyRules.js';
import { isSceneAvailable } from './game/dialogues.js';
import { gameState, notifyState } from './game/state.js';
import { audio } from './utils/audio.js';
import { buildGuardRig, buildPhantomRig } from './world/characters.js';
import { moveWithCollisions, segmentBlockedByWalls } from './world/collision.js';

const WHISPERS = [
  "Don't turn around...",
  'It followed you from 1998...',
  'Your phone battery is fading...',
  'Shine your light to hold it back...',
];

/**
 * Builds 4 patrolling articulated security guards (with alert & chase AI) plus
 * the stalking shrouded "1998 Phantom" horror entity, footsteps, and heartbeat tension.
 */
export function createGuardsSystem(scene, worldData, { onCaughtRespawn, onMeetPakMat }) {
  const routes = [
    {
      name: 'Pak Mat',
      waypoints: [
        new THREE.Vector3(-18, 0, -42),
        new THREE.Vector3(-18, 0, -8),
        new THREE.Vector3(0, 0, -8),
        new THREE.Vector3(0, 0, -54),
        new THREE.Vector3(-14, 0, -48),
      ],
    },
    {
      name: 'Guard Aziz',
      waypoints: [
        new THREE.Vector3(20, 0, -4),
        new THREE.Vector3(64, 0, -4),
        new THREE.Vector3(64, 0, -32),
        new THREE.Vector3(20, 0, -32),
      ],
    },
    {
      name: 'Guard Lim',
      waypoints: [
        new THREE.Vector3(-28, 0, 75),
        new THREE.Vector3(28, 0, 75),
        new THREE.Vector3(28, 0, 124),
        new THREE.Vector3(-28, 0, 124),
      ],
    },
    {
      name: 'Guard Razak',
      waypoints: [
        new THREE.Vector3(-14, 0, -52),
        new THREE.Vector3(28, 0, -52),
        new THREE.Vector3(28, 0, -24),
        new THREE.Vector3(-14, 0, -24),
      ],
    },
  ];

  const guards = routes.map((cfg, idx) => {
    const rig = buildGuardRig(idx);
    const group = rig.root;
    group.position.copy(cfg.waypoints[0]);

    const coneMat = new THREE.MeshBasicMaterial({
      color: '#fef08a',
      transparent: true,
      opacity: 0.085,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(2.8, 12.5, 14, 1, true),
      coneMat
    );
    cone.rotation.x = -Math.PI / 2;
    cone.position.set(0.26, 1.18, 6.6);
    group.add(cone);

    const spot = new THREE.SpotLight('#fde68a', 8.5, 22, Math.PI / 4.8, 0.48, 1.3);
    spot.position.set(0.26, 1.24, 0.48);
    const target = new THREE.Object3D();
    target.position.set(0.15, 0.78, 9.2);
    group.add(spot);
    group.add(target);
    spot.target = target;

    scene.add(group);

    return {
      name: cfg.name,
      group,
      bodyPivot: rig.bodyPivot,
      leftLeg: rig.leftLeg,
      rightLeg: rig.rightLeg,
      leftArm: rig.leftArm,
      flashLens: rig.flashLens,
      coneMat,
      spot,
      waypoints: cfg.waypoints,
      wpIndex: 1,
      patrolSpeed: 3.25 + idx * 0.2,
      alertTimer: 0,
      chaseTarget: new THREE.Vector3(),
    };
  });

  const pakMat = guards.find((g) => g.name === 'Pak Mat');
  worldData.interactables.push({
    id: 'talk_pak_mat',
    mesh: pakMat.group,
    position: pakMat.group.position, // follows him on patrol
    range: 3.4,
    prompt: () => 'Talk to Pak Mat',
    type: 'dialogue',
    sceneId: 'pak_mat',
  });

  // 1998 PHANTOM HORROR ENTITY (Shrouded hovering apparition)
  const phantomRig = buildPhantomRig();
  const phantomGroup = phantomRig.root;
  const phantomLight = phantomRig.auraLight;
  phantomGroup.visible = false;
  scene.add(phantomGroup);

  let phantomActive = false;
  let phantomBaseY = 0;
  let phantomOpacity = 1;
  let hidingPatrolSpotId = null;
  let hidingVisitPhase = null; // 'approach' | 'pass' | 'fade_out' | 'cooldown' | null
  let hidingVisitTimer = 0;
  let nextPassDir = 1;
  let patrolDir = 1;
  let patrolOffset = 0;
  let glanceTimer = 0;
  let passTriggered = false;
  let whisperCooldown = 0;
  let stepTimer = 0;
  let heartbeatTimer = 0;
  let safeTimer = 0;

  function relocatePhantomFar(playerPos, minDist = 42, maxDist = 55) {
    const angle = Math.random() * Math.PI * 2;
    const dist = minDist + Math.random() * Math.max(0, maxDist - minDist);
    const px = THREE.MathUtils.clamp(playerPos.x + Math.cos(angle) * dist, -138, 138);
    const pz = THREE.MathUtils.clamp(playerPos.z + Math.sin(angle) * dist, -138, 138);
    phantomBaseY = 0;
    phantomGroup.position.set(px, 0, pz);
  }

  function standDown(g) {
    g.alertTimer = 0;
    g.spot.color.set('#fde68a');
    g.coneMat.color.set('#fef08a');
    g.coneMat.opacity = 0.085;
  }

  function resetThreats() {
    phantomActive = false;
    phantomBaseY = 0;
    phantomOpacity = 1;
    phantomRig.setOpacity(1);
    hidingPatrolSpotId = null;
    hidingVisitPhase = null;
    hidingVisitTimer = 0;
    nextPassDir = 1;
    patrolDir = 1;
    patrolOffset = 0;
    glanceTimer = 0;
    passTriggered = false;
    phantomGroup.visible = false;
    whisperCooldown = 0;
    safeTimer = 2.5;
    gameState.caughtExposure = 0;
    gameState.horrorIntensity = 0;
    gameState.nearestThreatDist = 999;
    guards.forEach((g, idx) => {
      g.group.position.copy(routes[idx].waypoints[0]);
      g.wpIndex = 1;
      standDown(g);
    });
  }

  // Exact 2D slab-method segment vs wall AABB check so buildings block guard vision
  // while low props and water boundaries do not
  function segmentBlockedByBuilding(x1, z1, x2, z2) {
    return segmentBlockedByWalls(x1, z1, x2, z2, worldData.colliders, 1.25);
  }

  /** The first time Pak Mat catches the player, he wants an explanation instead. */
  function catchBy(guard, playerPos) {
    if (guard === pakMat && isSceneAvailable('pak_mat', gameState)) {
      holdThreats(playerPos);
      audio.playGuardAlertSting();
      onMeetPakMat();
      return;
    }
    triggerCaught(guard.name, playerPos);
  }

  function triggerCaught(byName, playerPos) {
    gameState.caughtExposure = 0;
    gameState.caughtBy = byName;
    gameState.isCaughtScreen = true;
    guards.forEach(standDown);
    if (byName === '1998 Phantom') {
      audio.playJumpscare();
      gameState.battery = Math.max(0, gameState.battery - 0.5);
    } else {
      audio.playCaughtAlert();
    }
    notifyState();
    window.setTimeout(() => {
      gameState.isCaughtScreen = false;
      onCaughtRespawn();
      safeTimer = 5.0;
      relocatePhantomFar(playerPos);
      gameState.bannerMessage =
        byName === '1998 Phantom'
          ? 'Escaped Phantom (-0.5% battery). Shine your torch directly at it to freeze it!'
          : 'Returned to last checkpoint (5s safe grace). Avoid yellow guard cones!';
      notifyState();
    }, 900);
  }

  /** Nobody can catch the player during a conversation, or just after it. */
  function holdThreats(playerPos) {
    safeTimer = 5;
    gameState.caughtExposure = 0;
    guards.forEach(standDown);
    if (pakMat.group.position.distanceTo(playerPos) < 14) {
      pakMat.group.rotation.y = Math.atan2(
        playerPos.x - pakMat.group.position.x,
        playerPos.z - pakMat.group.position.z
      );
    }
  }

  function update(dt, elapsed, playerPos, playerLookDir) {
    if (gameState.activeModal === 'dialogue') {
      holdThreats(playerPos);
      return;
    }
    if (
      gameState.screen !== 'playing' ||
      gameState.paused ||
      gameState.activeModal !== null ||
      gameState.isCaughtScreen
    ) {
      return;
    }

    if (safeTimer > 0) {
      safeTimer = Math.max(0, safeTimer - dt);
    }
    const canCatch = safeTimer <= 0;

    const nowMs = performance.now();
    const recentNoise =
      gameState.lastNoisePos && nowMs - gameState.lastNoiseTime < 450;

    let minDist = Infinity;
    let spotter = null; // the guard whose torch is on the player
    const onAlert = gameState.choices.pak_mat === 'lie';
    const sightRange = onAlert ? 14.5 : 11.5;
    const chaseSpeed = onAlert ? 5.1 : 4.4;
    let anyChasing = false;
    let closestChaseDist = Infinity;

    for (const g of guards) {
      const pdx = playerPos.x - g.group.position.x;
      const pdz = playerPos.z - g.group.position.z;
      const pDist = Math.hypot(pdx, pdz);
      if (pDist < minDist) minDist = pDist;

      let guardSeesPlayer = false;
      const ignoresPlayer = g === pakMat && isPakMatFriendly(gameState.choices);
      const playerOnUpperFloor = playerPos.y > 2.2;
      if (
        canCatch &&
        !ignoresPlayer &&
        !gameState.isHiding &&
        !playerOnUpperFloor &&
        gameState.mode === 'story' &&
        pDist < sightRange &&
        pDist > 0.25
      ) {
        const fx = Math.sin(g.group.rotation.y);
        const fz = Math.cos(g.group.rotation.y);
        const dot = (fx * pdx + fz * pdz) / pDist;
        if (dot >= Math.cos(THREE.MathUtils.degToRad(28))) {
          if (
            !segmentBlockedByBuilding(
              g.group.position.x,
              g.group.position.z,
              playerPos.x,
              playerPos.z
            )
          ) {
            guardSeesPlayer = true;
            if (spotter !== pakMat) spotter = g;
          }
        }
      }

      // Noise hearing (sprint or bike bell)
      let heardNoise = false;
      if (canCatch && !ignoresPlayer && gameState.mode === 'story' && recentNoise) {
        const nDist = Math.hypot(
          gameState.lastNoisePos[0] - g.group.position.x,
          gameState.lastNoisePos[1] - g.group.position.z
        );
        if (nDist < 9.5) {
          heardNoise = true;
          g.chaseTarget.set(gameState.lastNoisePos[0], 0, gameState.lastNoisePos[1]);
        }
      }

      if (guardSeesPlayer) {
        if (g.alertTimer <= 0.1) {
          audio.playGuardAlertSting();
        }
        g.alertTimer = 2.6;
        g.chaseTarget.copy(playerPos);
      } else if (heardNoise) {
        if (g.alertTimer <= 0.1) {
          audio.playGuardAlertSting();
        }
        g.alertTimer = Math.max(g.alertTimer, 1.9);
      } else if (g.alertTimer > 0) {
        g.alertTimer = Math.max(0, g.alertTimer - dt);
      }

      const isChasing = g.alertTimer > 0 && gameState.mode === 'story';
      if (isChasing) {
        anyChasing = true;
        if (pDist < closestChaseDist) closestChaseDist = pDist;
        g.spot.color.set('#fb7185');
        g.coneMat.color.set('#f43f5e');
        g.coneMat.opacity = 0.14;
        g.flashLens.material.color.set('#fecdd3');
      } else {
        g.spot.color.set('#fde68a');
        g.coneMat.color.set('#fef08a');
        g.coneMat.opacity = 0.085;
        g.flashLens.material.color.set('#fef9c3');
      }

      const targetPoint = isChasing ? g.chaseTarget : g.waypoints[g.wpIndex];
      const dx = targetPoint.x - g.group.position.x;
      const dz = targetPoint.z - g.group.position.z;
      const dist = Math.hypot(dx, dz);
      const speed = isChasing ? chaseSpeed : g.patrolSpeed;

      if (!isChasing && dist < 0.45) {
        g.wpIndex = (g.wpIndex + 1) % g.waypoints.length;
      } else if (dist > 0.35) {
        const vx = (dx / dist) * speed;
        const vz = (dz / dist) * speed;
        const [gx, gz] = moveWithCollisions(
          g.group.position.x,
          g.group.position.z,
          g.group.position.x + vx * dt,
          g.group.position.z + vz * dt,
          0.45,
          worldData.colliders,
          { maxStep: 0.22, passes: 4, y: 0 }
        );
        g.group.position.x = gx;
        g.group.position.z = gz;

        const desiredYaw = Math.atan2(vx, vz);
        let diff = desiredYaw - g.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        g.group.rotation.y += diff * Math.min(1, dt * (isChasing ? 9 : 6));
      }

      // Articulated Walk / Chase cycle
      const animRate = isChasing ? 9.5 : 6.4;
      const amp = isChasing ? 0.56 : 0.38;
      const cycle = elapsed * animRate;
      const swing = Math.sin(cycle) * amp;
      g.leftLeg.hip.rotation.x = swing;
      g.rightLeg.hip.rotation.x = -swing;
      g.leftLeg.knee.rotation.x = Math.max(0, -Math.sin(cycle) * 0.48);
      g.rightLeg.knee.rotation.x = Math.max(0, Math.sin(cycle) * 0.48);
      g.leftArm.shoulder.rotation.x = -swing * 0.7;
      g.leftArm.elbow.rotation.x = -0.22;
      g.bodyPivot.position.y = 0.90 + Math.abs(Math.cos(cycle)) * (isChasing ? 0.04 : 0.02);
      g.bodyPivot.rotation.x = isChasing ? 0.1 : 0.02;

      // Physical grab only if already heavily exposed during chase and not hiding
      if (
        canCatch &&
        !gameState.isHiding &&
        playerPos.y <= 2.2 &&
        isChasing &&
        pDist < 0.85 &&
        gameState.caughtExposure > 1.2 &&
        !gameState.isCaughtScreen
      ) {
        catchBy(g, playerPos);
        return;
      }
    }

    // Positional guard footsteps
    stepTimer += dt;
    if (stepTimer >= (anyChasing ? 0.36 : 0.5)) {
      stepTimer = 0;
      const factor = Math.max(0, Math.min(1, 1 - minDist / 26));
      audio.playGuardFootstep(factor);
    }

    // 2.5-second guard torch caught buildup (fast decay when out of beam)
    if (spotter && canCatch) {
      gameState.caughtExposure = Math.min(2.5, gameState.caughtExposure + dt);
      if (gameState.caughtExposure >= 2.5) {
        catchBy(spotter, playerPos);
        return;
      }
      notifyState();
    } else if (gameState.caughtExposure > 0) {
      gameState.caughtExposure = Math.max(0, gameState.caughtExposure - dt * 2.5);
      notifyState();
    }

    // 1998 PHANTOM HORROR STALKER (Story Mode after Voice Event)
    let phantomDist = Infinity;
    if (gameState.mode === 'story' && gameState.voiceEventTriggered && !isDanielCalm(gameState.choices)) {
      if (!phantomActive) {
        phantomActive = true;
        phantomGroup.visible = true;
        relocatePhantomFar(playerPos);
        audio.playCreepyWhisper();
      }

      const activeSpot = gameState.isHiding
        ? worldData.hideSpots?.get(gameState.activeHideSpot)
        : null;

      let stunnedByLight = false;
      let isGlancingAtLocker = false;

      if (activeSpot) {
        // Compute sightline-anchored left-to-right patrol corridor from locker camera basis
        const lx = activeSpot.lookAt.x - activeSpot.camPos.x;
        const lz = activeSpot.lookAt.z - activeSpot.camPos.z;
        const lLen = Math.hypot(lx, lz) || 1;
        const fwdX = lx / lLen;
        const fwdZ = lz / lLen;
        const rightX = -fwdZ;
        const rightZ = fwdX;

        const isCompactSpot = activeSpot.id === 'guardhouse';
        const fwdDist = isCompactSpot ? 2.55 : 3.65;
        const halfSpan = isCompactSpot ? 1.45 : 4.25;
        const centerX = activeSpot.camPos.x + fwdX * fwdDist;
        const centerZ = activeSpot.camPos.z + fwdZ * fwdDist;
        const targetFloorY = activeSpot.exitPos.y;

        if (hidingPatrolSpotId !== activeSpot.id) {
          hidingPatrolSpotId = activeSpot.id;
          glanceTimer = 0;
          passTriggered = false;

          const startDist = Math.hypot(
            phantomGroup.position.x - centerX,
            phantomGroup.position.z - centerZ
          );

          if (startDist <= 22) {
            // Already nearby: glide smoothly onto the nearer end and sweep once
            const relX = phantomGroup.position.x - centerX;
            const relZ = phantomGroup.position.z - centerZ;
            const projRight = relX * rightX + relZ * rightZ;
            patrolDir = projRight >= 0 ? -1 : 1;
            patrolOffset = patrolDir > 0 ? -halfSpan : halfSpan;
            hidingVisitPhase = 'approach';
            phantomGroup.visible = true;
          } else {
            // Currently far across campus: give a brief calm window before its first visit
            hidingVisitPhase = 'cooldown';
            hidingVisitTimer = 7 + Math.random() * 5;
            phantomOpacity = 0;
            phantomRig.setOpacity(0);
            phantomGroup.visible = false;
          }
        }

        if (hidingVisitPhase === 'cooldown') {
          phantomGroup.visible = false;
          phantomOpacity = 0;
          phantomRig.setOpacity(0);
          hidingVisitTimer -= dt;
          phantomDist = 999;

          if (hidingVisitTimer <= 0) {
            // Spawn smoothly at the edge of the locker sightline and fade in for 1 pass
            patrolDir = nextPassDir;
            patrolOffset = patrolDir > 0 ? -halfSpan : halfSpan;
            phantomBaseY = targetFloorY;
            phantomGroup.position.set(
              centerX + rightX * patrolOffset,
              targetFloorY,
              centerZ + rightZ * patrolOffset
            );
            phantomGroup.rotation.y = Math.atan2(rightX * patrolDir, rightZ * patrolDir);
            phantomOpacity = 0;
            phantomRig.setOpacity(0);
            phantomGroup.visible = true;
            glanceTimer = 0;
            passTriggered = false;
            hidingVisitPhase = 'approach';
          }
        } else {
          // Smoothly glide elevation to match hiding locker floor (supports 2F lockers!)
          phantomBaseY = THREE.MathUtils.lerp(phantomBaseY, targetFloorY, Math.min(1, dt * 3.8));
          phantomGroup.visible = true;

          if (hidingVisitPhase === 'approach') {
            phantomOpacity = Math.min(1, phantomOpacity + dt * 1.4);
            phantomRig.setOpacity(phantomOpacity);

            const goalX = centerX + rightX * patrolOffset;
            const goalZ = centerZ + rightZ * patrolOffset;
            const gx = goalX - phantomGroup.position.x;
            const gz = goalZ - phantomGroup.position.z;
            const gDist = Math.hypot(gx, gz);

            if (gDist > 0.35) {
              const approachSpeed = gDist > 12 ? 8.2 : 4.2;
              phantomGroup.position.x += (gx / gDist) * Math.min(gDist, approachSpeed * dt);
              phantomGroup.position.z += (gz / gDist) * Math.min(gDist, approachSpeed * dt);
              const moveYaw = Math.atan2(gx, gz);
              let dy = moveYaw - phantomGroup.rotation.y;
              while (dy > Math.PI) dy -= Math.PI * 2;
              while (dy < -Math.PI) dy += Math.PI * 2;
              phantomGroup.rotation.y += dy * Math.min(1, dt * 6.5);
            } else if (phantomOpacity >= 0.9) {
              hidingVisitPhase = 'pass';
            }
          } else if (hidingVisitPhase === 'pass') {
            phantomOpacity = Math.min(1, phantomOpacity + dt * 2.0);
            phantomRig.setOpacity(phantomOpacity);

            if (glanceTimer > 0) {
              glanceTimer = Math.max(0, glanceTimer - dt);
              isGlancingAtLocker = true;
            }

            const basePaceSpeed = isCompactSpot ? 1.35 : 2.25;
            const stepSpeed = isGlancingAtLocker ? basePaceSpeed * 0.22 : basePaceSpeed;
            patrolOffset += patrolDir * stepSpeed * dt;

            // Trigger brief eerie glance + audio/BPM tension cues once across center
            if (!passTriggered && Math.abs(patrolOffset) < 0.38) {
              passTriggered = true;
              glanceTimer = 0.72;
              isGlancingAtLocker = true;

              gameState.hideBpm = Math.min(162, gameState.hideBpm + 11);
              gameState.hideBeatPulse = 1.0;
              gameState.hideShakeNonce = (gameState.hideShakeNonce || 0) + 1;

              if (whisperCooldown <= 0) {
                whisperCooldown = 9;
                audio.playCreepyWhisper();
              }
              notifyState();
            }

            const targetX = centerX + rightX * patrolOffset;
            const targetZ = centerZ + rightZ * patrolOffset;
            phantomGroup.position.x = THREE.MathUtils.lerp(phantomGroup.position.x, targetX, Math.min(1, dt * 8));
            phantomGroup.position.z = THREE.MathUtils.lerp(phantomGroup.position.z, targetZ, Math.min(1, dt * 8));

            const desiredYaw = isGlancingAtLocker
              ? Math.atan2(activeSpot.camPos.x - phantomGroup.position.x, activeSpot.camPos.z - phantomGroup.position.z)
              : Math.atan2(rightX * patrolDir, rightZ * patrolDir);
            let dy = desiredYaw - phantomGroup.rotation.y;
            while (dy > Math.PI) dy -= Math.PI * 2;
            while (dy < -Math.PI) dy += Math.PI * 2;
            phantomGroup.rotation.y += dy * Math.min(1, dt * (isGlancingAtLocker ? 9.5 : 5.5));

            // Finish single pass cleanly at opposite edge -> fade out & relocate far away
            if ((patrolDir > 0 && patrolOffset >= halfSpan) || (patrolDir < 0 && patrolOffset <= -halfSpan)) {
              hidingVisitPhase = 'fade_out';
            }
          } else if (hidingVisitPhase === 'fade_out') {
            // Drift gently onward while dissolving completely (cloak, veil, eyes, light)
            const driftSpeed = isCompactSpot ? 0.65 : 1.05;
            patrolOffset += patrolDir * driftSpeed * dt;
            phantomGroup.position.x = THREE.MathUtils.lerp(
              phantomGroup.position.x,
              centerX + rightX * patrolOffset,
              Math.min(1, dt * 5)
            );
            phantomGroup.position.z = THREE.MathUtils.lerp(
              phantomGroup.position.z,
              centerZ + rightZ * patrolOffset,
              Math.min(1, dt * 5)
            );

            phantomOpacity = Math.max(0, phantomOpacity - dt * 0.72);
            phantomRig.setOpacity(phantomOpacity);

            if (phantomOpacity <= 0) {
              phantomGroup.visible = false;
              relocatePhantomFar(activeSpot.camPos, 42, 55);
              nextPassDir *= -1;
              hidingVisitTimer = 18 + Math.random() * 12;
              hidingVisitPhase = 'cooldown';
              glanceTimer = 0;
              passTriggered = false;
            }
          }

          if (hidingVisitPhase !== 'cooldown') {
            const fdx = activeSpot.camPos.x - phantomGroup.position.x;
            const fdz = activeSpot.camPos.z - phantomGroup.position.z;
            const fdy = activeSpot.exitPos.y - phantomBaseY;
            phantomDist = Math.hypot(fdx, fdz, fdy);
          }
        }
      } else {
        // Exit hiding cleanly: restore full visibility & resume chasing from live position
        if (phantomOpacity < 1) {
          phantomOpacity = 1;
          phantomRig.setOpacity(1);
        }
        phantomGroup.visible = true;
        hidingPatrolSpotId = null;
        hidingVisitPhase = null;
        glanceTimer = 0;
        passTriggered = false;

        const fdx = playerPos.x - phantomGroup.position.x;
        const fdz = playerPos.z - phantomGroup.position.z;
        phantomDist = Math.hypot(fdx, fdz);
        phantomBaseY = THREE.MathUtils.lerp(phantomBaseY, playerPos.y, Math.min(1, dt * 2.5));

        // Check if player's phone torchlight is shining directly at the Phantom
        if (gameState.torchOn && gameState.battery > 0 && phantomDist < 20 && playerLookDir) {
          const toPhantomX = (phantomGroup.position.x - playerPos.x) / (phantomDist || 1);
          const toPhantomZ = (phantomGroup.position.z - playerPos.z) / (phantomDist || 1);
          const dotLook = playerLookDir.x * toPhantomX + playerLookDir.z * toPhantomZ;
          if (dotLook > 0.72) {
            stunnedByLight = true;
          }
        }

        // Refusing to help Daniel makes him faster
        const anger = gameState.choices.daniel_terminal === 'refuse' ? 1.4 : 1;
        const phantomSpeed = !canCatch
          ? 0.15
          : stunnedByLight
          ? 0.15
          : (gameState.torchOn && gameState.battery > 0 ? 1.65 : 2.35) * anger;

        if (phantomDist > 0.4) {
          phantomGroup.position.x += (fdx / phantomDist) * phantomSpeed * dt;
          phantomGroup.position.z += (fdz / phantomDist) * phantomSpeed * dt;
          phantomGroup.rotation.y = Math.atan2(fdx, fdz);
        }
      }

      // Eerie floating hover, robe sway, reaching arms & fade-scaled aura flicker
      phantomGroup.position.y = phantomBaseY + Math.sin(elapsed * 3.0) * 0.16;
      phantomRig.mantle.rotation.y = Math.sin(elapsed * 1.4) * 0.2;
      phantomRig.leftArm.rotation.x = -0.55 + Math.sin(elapsed * 2.2) * 0.14;
      phantomRig.rightArm.rotation.x = -0.55 + Math.cos(elapsed * 2.2) * 0.14;
      const baseAura = isGlancingAtLocker
        ? 0.7 + Math.abs(Math.sin(elapsed * 28)) * 3.7
        : stunnedByLight
        ? Math.sin(elapsed * 35) > 0 ? 0.5 : 3.2
        : 2.6;
      phantomLight.intensity = baseAura * phantomOpacity;

      if (whisperCooldown > 0) whisperCooldown -= dt;
      if (!activeSpot && phantomDist < 16 && whisperCooldown <= 0 && !gameState.voiceSubtitle) {
        whisperCooldown = 16;
        audio.playCreepyWhisper();
        gameState.voiceSubtitle = WHISPERS[Math.floor(Math.random() * WHISPERS.length)];
        notifyState();
      }

      if (canCatch && !gameState.isHiding && phantomDist < 1.05) {
        triggerCaught('1998 Phantom', playerPos);
        return;
      }
    } else if (phantomActive) {
      phantomActive = false;
      phantomGroup.visible = false;
      phantomOpacity = 1;
      phantomRig.setOpacity(1);
      hidingPatrolSpotId = null;
      hidingVisitPhase = null;
      glanceTimer = 0;
      passTriggered = false;
    }

    // Track nearest threat distance for hiding heartbeat adrenaline
    gameState.nearestThreatDist = Math.min(minDist, phantomDist);

    // Horror Intensity & Heartbeat Pulse
    const phantomFear =
      phantomDist < 24 ? Math.max(0, 1 - phantomDist / 24) : 0;
    const chaseFear =
      closestChaseDist < 20 ? Math.max(0, 1 - closestChaseDist / 20) * 0.85 : 0;
    const targetHorror = Math.max(phantomFear, chaseFear);
    gameState.horrorIntensity = THREE.MathUtils.lerp(
      gameState.horrorIntensity,
      targetHorror,
      Math.min(1, dt * 4)
    );

    // While hiding, the dedicated BPM heartbeat minigame drives audio pulse cleanly
    if (!gameState.isHiding && gameState.horrorIntensity > 0.16) {
      const interval = THREE.MathUtils.lerp(1.05, 0.42, gameState.horrorIntensity);
      heartbeatTimer += dt;
      if (heartbeatTimer >= interval) {
        heartbeatTimer = 0;
        audio.playHeartbeat(gameState.horrorIntensity);
      }
    }
  }

  return {
    guards,
    phantomGroup,
    resetThreats,
    update,
  };
}
