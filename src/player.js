import * as THREE from 'three';
import {
  addItemToInventory,
  collectHiddenArtifact,
  endNight,
  gameState,
  notifyState,
  queueSms,
} from './game/state.js';
import { GAME_LIMITS } from '../shared/gameData.js';
import { isPakMatFriendly } from '../shared/storyRules.js';
import { getExitWarning, isSceneAvailable } from './game/dialogues.js';
import { LANDMARK_ZONES } from './game/story.js';
import { audio } from './utils/audio.js';
import { buildStudentRig } from './world/characters.js';
import {
  getWalkableFloor,
  moveWithCollisions,
  raycastWalls,
  resolveCircleCollisions,
} from './world/collision.js';

/**
 * Third-person / First-person / Overhead articulated realistic student controller
 * with AABB collision, bicycle riding, torchlight spotlight, and mobile controls.
 */
export function createPlayerController(scene, camera, domElement, worldData, callbacks) {
  const studentRig = buildStudentRig();
  const playerGroup = studentRig.root;
  playerGroup.position.set(
    gameState.checkpoint[0],
    0,
    gameState.checkpoint[2]
  );
  scene.add(playerGroup);

  const { bodyPivot, leftLeg, rightLeg, leftArm, rightArm, phoneScreen } = studentRig;

  // Phone Torchlight SpotLight
  const torchLight = new THREE.SpotLight('#fef08a', 6.5, 36, Math.PI / 5.5, 0.5, 1.35);
  torchLight.castShadow = false;
  const torchTarget = new THREE.Object3D();
  scene.add(torchLight);
  scene.add(torchTarget);
  torchLight.target = torchTarget;

  // Input state
  const keys = {};
  const mobileInput = { moveX: 0, moveY: 0, run: false };
  let yaw = -Math.PI / 2; // facing East toward Lab Door
  let pitch = 0.22;
  let velocityY = 0;
  let grounded = true;
  let stepTimer = 0;
  let activeBike = null;
  let lookPointerId = null; // the mouse or finger currently turning the camera
  let lastPointerX = 0;
  let lastPointerY = 0;
  let hideCursorDir = 1;
  let hideBreathCooldown = 0;
  let hideBeatTimer = 0;
  let hideShake = 0;
  let lastHideShakeNonce = 0;
  let interactBufferTimer = 0;
  const INTERACT_RANGE_PAD = 0.55;
  const activeTargetPos = new THREE.Vector3();
  let activeTarget = null; // { key, label, type, position }

  function getAnchorYOffset(type) {
    if (type === 'door') return 0.12;
    if (type === 'hide_spot') return 0.35;
    if (type === 'charger') return 0.25;
    if (type === 'npc') return 0.65;
    if (type === 'notice' || type === 'collectible' || type === 'keycard' || type === 'power_bank') {
      return 0.48;
    }
    return 0.32;
  }

  function respawnAtCheckpoint() {
    mobileInput.run = false;
    placeAt(gameState.checkpoint);
  }

  function placeAt([x, y, z]) {
    if (activeBike) {
      activeBike = null;
      gameState.onBicycle = false;
      gameState.activeBikeId = null;
    }
    const [safeX, safeZ] = resolveCircleCollisions(
      x,
      z,
      0.5,
      worldData.colliders,
      { y }
    );
    playerGroup.position.set(safeX, y, safeZ);
    velocityY = 0;
    grounded = true;
  }

  function toggleBicycle() {
    if (activeBike) {
      activeBike = null;
      gameState.onBicycle = false;
      gameState.activeBikeId = null;
      gameState.bannerMessage = null;
      notifyState();
      return;
    }

    let nearest = null;
    let bestDist = 3.5;
    for (const bike of worldData.bikes) {
      const d = bike.position.distanceTo(playerGroup.position);
      if (d < bestDist) {
        bestDist = d;
        nearest = bike;
      }
    }
    if (nearest) {
      activeBike = nearest;
      gameState.onBicycle = true;
      gameState.activeBikeId = nearest.id;
      audio.playBicycleBell();
      gameState.bannerMessage = 'Riding bicycle! Press R to ring bell, B to dismount.';
      notifyState();
    }
  }

  /** False for things already taken, on another floor, or conversations that cannot start now. */
  function isAvailable(item) {
    const y = playerGroup.position.y;
    if (item.minY !== undefined && item.maxY !== undefined && (y < item.minY - 0.65 || y > item.maxY + 0.4)) {
      return false;
    }
    if (item.type === 'collectible') return !gameState.collectibles.includes(item.collectibleId);
    if (item.type === 'keycard') return !gameState.hasKeycard;
    if (item.type === 'power_bank') return !gameState.powerBankCollected;
    if (item.type === 'dialogue') return isSceneAvailable(item.sceneId, gameState);
    return true;
  }

  /** Leaving against an earlier choice needs a second press. */
  function confirmExit(exit) {
    const warning = getExitWarning(exit, gameState.choices, gameState.minutesElapsed);
    if (!warning || gameState.warnedExit === warning) return true;
    gameState.warnedExit = warning;
    gameState.bannerMessage = warning;
    audio.playCreepyWhisper();
    notifyState();
    return false;
  }

  function answerCall() {
    if (gameState.screen !== 'playing' || gameState.paused || gameState.activeModal || gameState.isHiding) return;
    callbacks.openDialogue('aina_call');
  }

  function placeNewBreathZone() {
    const tension = THREE.MathUtils.clamp((gameState.hideBpm - 70) / 85, 0, 1);
    const width = THREE.MathUtils.lerp(0.26, 0.16, tension);
    let start = 0.18 + Math.random() * (0.64 - width);
    // Keep next target slightly away from current cursor so player can react fairly
    if (Math.abs(start + width / 2 - gameState.hideCursor) < 0.22) {
      start = gameState.hideCursor < 0.5 ? 0.68 - width * 0.5 : 0.16;
    }
    start = THREE.MathUtils.clamp(start, 0.1, 0.9 - width);
    gameState.hideZoneStart = start;
    gameState.hideZoneEnd = start + width;
  }

  function enterHidingSpot(hideSpotId) {
    audio.playDoorToggle(false);
    gameState.isHiding = true;
    gameState.activeHideSpot = hideSpotId;
    gameState.caughtExposure = 0;
    const threatDist = gameState.nearestThreatDist ?? 999;
    const startBpm =
      threatDist < 10 ? 108 : threatDist < 20 ? 96 : 84;
    gameState.hideBpm = startBpm;
    gameState.hideCursor = 0.08;
    hideCursorDir = 1;
    hideBreathCooldown = 0.06;
    hideBeatTimer = 0.1;
    hideShake = 0;
    lastHideShakeNonce = gameState.hideShakeNonce || 0;
    gameState.hidePanic = 0;
    gameState.hideBeatPulse = 0;
    gameState.hideFeedback = 'Space in the green zone';
    gameState.hideFeedbackTone = 'calm';
    gameState.hideFeedbackNonce = Date.now();
    placeNewBreathZone();
    gameState.interactPrompt = null;
    activeTarget = null;
    gameState.bannerMessage = null;
    gameState.voiceSubtitle = null;
    notifyState();
  }

  function exitHidingSpot(panicked = false) {
    const spot = worldData.hideSpots?.get(gameState.activeHideSpot);
    if (spot) {
      const [safeX, safeZ] = resolveCircleCollisions(
        spot.exitPos.x,
        spot.exitPos.z,
        0.54,
        worldData.colliders,
        { passes: 8, y: spot.exitPos.y }
      );
      playerGroup.position.set(safeX, spot.exitPos.y, safeZ);
    }
    gameState.isHiding = false;
    gameState.activeHideSpot = null;
    gameState.hidePanic = 0;
    gameState.hideBeatPulse = 0;
    gameState.hideFeedback = null;
    gameState.interactPrompt = null;
    activeTarget = null;
    hideShake = 0;
    if (panicked) {
      audio.playBreathGasp();
      audio.playDoorToggle(false);
      gameState.stamina = Math.max(0, gameState.stamina - 22);
      gameState.lastNoisePos = [playerGroup.position.x, playerGroup.position.z];
      gameState.lastNoiseTime = performance.now();
      gameState.bannerMessage = 'Panic! You gasped loudly and burst out of hiding!';
    } else {
      audio.playDoorToggle(true);
      gameState.bannerMessage = 'Stepped out of hiding.';
    }
    notifyState();
  }

  function attemptBreathPulse() {
    if (!gameState.isHiding || gameState.paused || gameState.activeModal || gameState.isCaughtScreen) {
      return;
    }
    if (hideBreathCooldown > 0) return;
    hideBreathCooldown = 0.12;

    const hit =
      gameState.hideCursor >= gameState.hideZoneStart - 0.03 &&
      gameState.hideCursor <= gameState.hideZoneEnd + 0.03;

    if (hit) {
      gameState.hideBpm = Math.max(62, gameState.hideBpm - 18);
      gameState.hidePanic = Math.max(0, gameState.hidePanic - 0.35);
      gameState.hideFeedback = 'Steady breath';
      gameState.hideFeedbackTone = 'calm';
      audio.playBreathExhale();
      placeNewBreathZone();
    } else {
      gameState.hideBpm = Math.min(165, gameState.hideBpm + 13);
      gameState.hidePanic = Math.min(1, gameState.hidePanic + 0.16);
      hideShake = 0.22;
      gameState.hideFeedback = 'Missed — gasp!';
      gameState.hideFeedbackTone = 'miss';
      audio.playBreathGasp();
      gameState.lastNoisePos = [playerGroup.position.x, playerGroup.position.z];
      gameState.lastNoiseTime = performance.now();
    }
    gameState.hideFeedbackNonce = Date.now() + Math.random();
    notifyState();
  }

  function tryInteract() {
    if (gameState.screen !== 'playing' || gameState.paused || gameState.activeModal) return;

    if (gameState.isHiding) {
      exitHidingSpot(false);
      return;
    }

    let best = null;
    let bestDist = Infinity;
    for (const item of worldData.interactables) {
      if (!isAvailable(item)) continue;
      const d = item.position.distanceTo(playerGroup.position);
      if (d <= item.range + INTERACT_RANGE_PAD && d < bestDist) {
        bestDist = d;
        best = item;
      }
    }

    if (!best) {
      interactBufferTimer = 0.12;
      return;
    }
    interactBufferTimer = 0;

    switch (best.type) {
      case 'whiteboard':
        callbacks.openModal('whiteboard');
        break;
      case 'lab_pc':
        if (!gameState.labDoorUnlocked) callbacks.openModal('pc');
        else {
          gameState.bannerMessage = 'Lab PC already unlocked.';
          notifyState();
        }
        break;
      case 'fuse_box':
        if (!gameState.powerRestored) callbacks.openModal('fuse');
        else {
          gameState.bannerMessage = 'Campus power grid is already restored.';
          notifyState();
        }
        break;
      case 'server_keypad':
        if (!gameState.serverDoorUnlocked) callbacks.openModal('keypad');
        else {
          gameState.bannerMessage = 'Server Room door is already open.';
          notifyState();
        }
        break;
      case 'notice':
        if (best.noticeId) {
          audio.playTorchClick();
          callbacks.openModal('notice', best.noticeId);
        }
        break;
      case 'dialogue':
        callbacks.openDialogue(best.sceneId);
        break;
      case 'npc':
        if (best.npcId) {
          audio.playTorchClick();
          callbacks.openModal('npc', best.npcId);
        }
        break;
      case 'keycard':
        audio.playPickup();
        gameState.hasKeycard = true;
        addItemToInventory('Main Gate Keycard');
        gameState.checkpoint = [-55.2, 0, -42];
        gameState.bannerMessage = isSceneAvailable('daniel_terminal', gameState)
          ? 'Picked up Main Gate Keycard! Behind the racks, an old terminal switches itself on.'
          : 'Picked up Main Gate Keycard! Head to the Main Gate before 6:00 AM.';
        if (queueSms('sms_keycard', 'Unknown (1998)', 'You have the Faculty Keycard. Run south to the Main Gate—or bring all 5 relics to the Clock Tower.')) {
          audio.playSmsChime();
        }
        notifyState();
        break;
      case 'collectible':
        if (best.collectibleId) {
          audio.playPickup();
          collectHiddenArtifact(best.collectibleId);
          callbacks.openModal('lore', best.collectibleId);
        }
        break;
      case 'clock_secret':
        if (gameState.clockSecretOpen) {
          audio.playBellToll();
          callbacks.openModal('clock_terminal');
        } else {
          audio.playFail();
          gameState.bannerMessage = `Sealed! Find all 5 hidden 1998 items (${gameState.collectibles.length}/5).`;
          notifyState();
        }
        break;
      case 'main_gate':
        if (gameState.hasKeycard || gameState.mode === 'freeroam') {
          if (!confirmExit('main_gate')) break;
          audio.playSuccess();
          endNight('main_gate');
        } else {
          audio.playFail();
          gameState.bannerMessage =
            'Main Gate is locked! Retrieve the Keycard inside the FCS Server Room.';
          notifyState();
        }
        break;
      case 'back_fence':
        if (!confirmExit('back_fence')) break;
        audio.playTorchClick();
        endNight('back_fence');
        break;
      case 'power_bank':
        audio.playPickup();
        gameState.powerBankCollected = true;
        gameState.battery = Math.min(GAME_LIMITS.maxBattery, gameState.battery + 4);
        gameState.bannerMessage = 'Recharged phone with Emergency Power Bank (+4% battery)!';
        notifyState();
        break;
      case 'door': {
        const door = worldData.doors?.get(best.doorId);
        if (door) {
          door.isOpen = !door.isOpen;
          door.collider.enabled = !door.isOpen;
          audio.playDoorToggle(door.isOpen);
          const label = door.isOpen ? `Close ${door.label}` : `Open ${door.label}`;
          gameState.interactPrompt = `Press E to ${label}`;
          if (activeTarget && activeTarget.type === 'door') {
            activeTarget.label = label;
          }
          notifyState();
        }
        break;
      }
      case 'charger':
        if (gameState.usedChargerIds.includes(best.chargerId)) {
          gameState.bannerMessage = 'This wall charger has already been drained.';
          notifyState();
        } else {
          audio.playPickup();
          gameState.usedChargerIds.push(best.chargerId);
          gameState.battery = Math.min(GAME_LIMITS.maxBattery, gameState.battery + 3);
          gameState.bannerMessage = 'Phone recharged at wall outlet (+3% battery)!';
          notifyState();
        }
        break;
      case 'hide_spot':
        if (gameState.onBicycle) {
          gameState.bannerMessage = 'Dismount bicycle (B) before hiding inside!';
          notifyState();
          break;
        }
        enterHidingSpot(best.hideSpotId);
        break;
    }
  }

  function triggerJump() {
    if (grounded && !gameState.onBicycle) {
      velocityY = 8.4;
      grounded = false;
    }
  }

  function toggleTorch() {
    if (gameState.battery <= 0) {
      gameState.torchOn = false;
      gameState.bannerMessage = 'Phone battery is at 0%!';
      notifyState();
      return;
    }
    audio.playTorchClick();
    gameState.torchOn = !gameState.torchOn;
    notifyState();
  }

  function cycleCameraMode() {
    const order = ['chase', 'first', 'overhead'];
    const next = order[(order.indexOf(gameState.cameraMode) + 1) % order.length];
    gameState.cameraMode = next;
    notifyState();
  }

  // Keyboard listeners
  const onKeyDown = (e) => {
    keys[e.code] = true;
    if (gameState.screen !== 'playing') return;

    if (e.code === 'Escape' && !e.repeat) {
      if (gameState.isHiding) {
        exitHidingSpot(false);
      } else if (gameState.activeModal) {
        callbacks.closeModal();
      } else {
        gameState.paused = !gameState.paused;
        if (gameState.paused && document.pointerLockElement) {
          document.exitPointerLock();
        }
        notifyState();
      }
      return;
    }

    if (e.code === 'KeyH' && !e.repeat && !gameState.paused) {
      if (gameState.activeModal === 'guide') {
        callbacks.closeModal();
      } else if (!gameState.activeModal) {
        if (document.pointerLockElement) document.exitPointerLock();
        gameState.activeModal = 'guide';
        notifyState();
      }
      return;
    }

    if (gameState.paused || gameState.activeModal) return;

    if (gameState.isHiding) {
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        attemptBreathPulse();
      } else if (e.code === 'KeyE' && !e.repeat) {
        exitHidingSpot(false);
      } else if (e.code === 'KeyF' && !e.repeat) {
        toggleTorch();
      }
      return;
    }

    if (e.code === 'Space' && !e.repeat) {
      e.preventDefault();
      triggerJump();
    } else if (e.code === 'KeyF' && !e.repeat) {
      toggleTorch();
    } else if (e.code === 'KeyE' && !e.repeat) {
      tryInteract();
    } else if (e.code === 'KeyT' && !e.repeat) {
      answerCall();
    } else if (e.code === 'KeyB' && !e.repeat) {
      toggleBicycle();
    } else if (e.code === 'KeyR' && !e.repeat && gameState.onBicycle) {
      audio.playBicycleBell();
      gameState.lastNoisePos = [playerGroup.position.x, playerGroup.position.z];
      gameState.lastNoiseTime = performance.now();
    } else if (e.code === 'KeyV' && !e.repeat) {
      cycleCameraMode();
    }
  };

  const onKeyUp = (e) => {
    keys[e.code] = false;
  };

  // Look around: pointer lock for a mouse (after a short wait when the browser has just
  // released it), drag for touch (and as a mouse fallback)
  let lastPointerLockExitMs = 0;
  let wasPointerLocked = document.pointerLockElement === domElement;

  const onPointerLockChange = () => {
    const lockedNow = document.pointerLockElement === domElement;
    if (wasPointerLocked && !lockedNow) {
      lastPointerLockExitMs = performance.now();
    }
    wasPointerLocked = lockedNow;
  };

  const onPointerLockError = () => {
    lastPointerLockExitMs = performance.now();
  };

  const onPointerDown = (e) => {
    if (gameState.screen !== 'playing' || gameState.paused || gameState.activeModal) return;
    if (e.target !== domElement || lookPointerId !== null) return;
    lookPointerId = e.pointerId;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    const msSinceExit = performance.now() - lastPointerLockExitMs;
    if (
      e.pointerType === 'mouse' &&
      domElement.requestPointerLock &&
      !document.pointerLockElement &&
      msSinceExit > 1400
    ) {
      try {
        const res = domElement.requestPointerLock();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            lastPointerLockExitMs = performance.now();
          });
        }
      } catch {
        lastPointerLockExitMs = performance.now();
      }
    }
  };

  const onPointerUp = (e) => {
    if (e.pointerId === lookPointerId) lookPointerId = null;
  };

  const onPointerMove = (e) => {
    if (gameState.screen !== 'playing' || gameState.paused || gameState.activeModal) return;
    const sens = 0.0024 * gameState.settings.sensitivity;
    if (document.pointerLockElement === domElement) {
      yaw -= e.movementX * sens;
      pitch = THREE.MathUtils.clamp(pitch + e.movementY * sens, -0.45, 1.05);
    } else if (e.pointerId === lookPointerId) {
      const dx = e.clientX - lastPointerX;
      const dy = e.clientY - lastPointerY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      yaw -= dx * sens * 1.4;
      pitch = THREE.MathUtils.clamp(pitch + dy * sens * 1.4, -0.45, 1.05);
    }
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  domElement.style.touchAction = 'none'; // stop the browser scrolling instead
  window.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  window.addEventListener('pointermove', onPointerMove);
  document.addEventListener('pointerlockchange', onPointerLockChange);
  document.addEventListener('pointerlockerror', onPointerLockError);

  function sweepPlayerMove(targetX, targetZ) {
    const radius = gameState.onBicycle ? 0.64 : 0.54;
    return moveWithCollisions(
      playerGroup.position.x,
      playerGroup.position.z,
      targetX,
      targetZ,
      radius,
      worldData.colliders,
      { maxStep: 0.12, passes: 8, y: playerGroup.position.y }
    );
  }

  const forwardVec = new THREE.Vector3();
  const rightVec = new THREE.Vector3();
  const moveVec = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);

  function update(dt, elapsed) {
    const frozen =
      gameState.screen !== 'playing' ||
      gameState.paused ||
      gameState.activeModal !== null ||
      gameState.isCaughtScreen ||
      gameState.isHiding;

    if (!frozen) {
      // Movement direction derived from camera yaw
      forwardVec.set(-Math.sin(yaw), 0, -Math.cos(yaw)).normalize();
      rightVec.crossVectors(forwardVec, upVec).normalize();

      moveVec.set(0, 0, 0);
      if (keys['KeyW'] || keys['ArrowUp']) moveVec.add(forwardVec);
      if (keys['KeyS'] || keys['ArrowDown']) moveVec.sub(forwardVec);
      if (keys['KeyD'] || keys['ArrowRight']) moveVec.add(rightVec);
      if (keys['KeyA'] || keys['ArrowLeft']) moveVec.sub(rightVec);

      // Mobile joystick overlay input
      if (Math.abs(mobileInput.moveX) > 0.05 || Math.abs(mobileInput.moveY) > 0.05) {
        moveVec.addScaledVector(rightVec, mobileInput.moveX);
        moveVec.addScaledVector(forwardVec, -mobileInput.moveY);
      }

      const wantsRun = Boolean(keys['ShiftLeft'] || keys['ShiftRight'] || mobileInput.run);
      const isMoving = moveVec.lengthSq() > 0.001;
      const canRun = !gameState.exhausted && gameState.stamina > 0;
      const running = wantsRun && isMoving && !gameState.onBicycle && canRun;
      gameState.isRunning = running; // the HUD shows "Sprinting"

      if (running) {
        gameState.stamina = Math.max(0, gameState.stamina - 26 * dt);
        if (gameState.stamina <= 0) {
          gameState.exhausted = true;
          mobileInput.run = false; // otherwise it starts again, and makes noise, once stamina returns
        }
        gameState.lastNoisePos = [playerGroup.position.x, playerGroup.position.z];
        gameState.lastNoiseTime = performance.now();
      } else {
        const regenRate = isMoving ? 10 : 18;
        gameState.stamina = Math.min(100, gameState.stamina + regenRate * dt);
        if (gameState.exhausted && gameState.stamina >= 28) {
          gameState.exhausted = false;
        }
      }

      const speed = gameState.onBicycle
        ? 19.5
        : running
        ? 11.4
        : gameState.exhausted
        ? 5.2
        : 6.8;

      if (isMoving) {
        moveVec.normalize();
        const targetX = playerGroup.position.x + moveVec.x * speed * dt;
        const targetZ = playerGroup.position.z + moveVec.z * speed * dt;
        const [rx, rz] = sweepPlayerMove(targetX, targetZ);
        playerGroup.position.x = rx;
        playerGroup.position.z = rz;

        // Smoothly rotate character toward movement direction
        const desiredRot = Math.atan2(moveVec.x, moveVec.z);
        let diff = desiredRot - playerGroup.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        playerGroup.rotation.y += diff * Math.min(1, dt * 12);

        if (gameState.onBicycle && activeBike) {
          activeBike.position.set(rx, 0, rz);
          activeBike.mesh.rotation.y = playerGroup.rotation.y;
        }

        // Articulated Walk / Run animation
        if (!gameState.onBicycle) {
          const cycle = elapsed * (running ? 14 : 9);
          const amp = running ? 0.62 : 0.44;
          const swing = Math.sin(cycle) * amp;
          leftLeg.hip.rotation.x = swing;
          rightLeg.hip.rotation.x = -swing;
          leftLeg.knee.rotation.x = Math.max(0, -Math.sin(cycle) * (running ? 0.85 : 0.52));
          rightLeg.knee.rotation.x = Math.max(0, Math.sin(cycle) * (running ? 0.85 : 0.52));
          leftArm.shoulder.rotation.x = -swing * 0.78;
          leftArm.elbow.rotation.x = -0.25 - Math.max(0, swing * 0.35);
          bodyPivot.position.y = 0.86 + Math.abs(Math.cos(cycle)) * (running ? 0.055 : 0.028);
          bodyPivot.rotation.x = running ? 0.14 : 0.05;

          stepTimer += dt;
          if (stepTimer >= (running ? 0.3 : 0.45)) {
            stepTimer = 0;
            audio.playPlayerStep(running);
          }
        } else {
          leftLeg.hip.rotation.x = -0.5;
          rightLeg.hip.rotation.x = -0.5;
          leftLeg.knee.rotation.x = 0.65;
          rightLeg.knee.rotation.x = 0.65;
          leftArm.shoulder.rotation.x = -0.55;
          bodyPivot.position.y = 0.96;
          bodyPivot.rotation.x = 0.16;
        }
      } else {
        const k = Math.min(1, dt * 10);
        leftLeg.hip.rotation.x = THREE.MathUtils.lerp(leftLeg.hip.rotation.x, 0, k);
        rightLeg.hip.rotation.x = THREE.MathUtils.lerp(rightLeg.hip.rotation.x, 0, k);
        leftLeg.knee.rotation.x = THREE.MathUtils.lerp(leftLeg.knee.rotation.x, 0, k);
        rightLeg.knee.rotation.x = THREE.MathUtils.lerp(rightLeg.knee.rotation.x, 0, k);
        leftArm.shoulder.rotation.x = THREE.MathUtils.lerp(leftArm.shoulder.rotation.x, 0, k);
        leftArm.elbow.rotation.x = THREE.MathUtils.lerp(leftArm.elbow.rotation.x, -0.15, k);
        bodyPivot.position.y = THREE.MathUtils.lerp(bodyPivot.position.y, 0.86 + Math.sin(elapsed * 2.0) * 0.01, k);
        bodyPivot.rotation.x = THREE.MathUtils.lerp(bodyPivot.rotation.x, 0, k);
      }

      // Vertical Jump + Multi-Storey Floor / Stair Ramp / Bridge Elevation
      const { floorY } = getWalkableFloor(
        playerGroup.position.x,
        playerGroup.position.z,
        playerGroup.position.y,
        worldData.walkSurfaces
      );

      if (!grounded || playerGroup.position.y > floorY + 0.08) {
        velocityY -= 24 * dt;
        playerGroup.position.y += velocityY * dt;
        if (playerGroup.position.y <= floorY) {
          playerGroup.position.y = floorY;
          velocityY = 0;
          grounded = true;
        }
      } else {
        playerGroup.position.y = floorY;
      }

      // Story Mode Triggers: Strange Voice Event, Landmark SMS, PA Alerts & Server Room Trap
      if (gameState.mode === 'story') {
        if (!gameState.voiceEventTriggered && playerGroup.position.x > -30) {
          gameState.voiceEventTriggered = true;
          audio.playStaticVoice();
          gameState.voiceSubtitle = 'Come to the server room...';
          notifyState();
        }

        if (
          gameState.collectibles.length === 3 &&
          !gameState.triggeredPaIds.includes('pa_3_relics')
        ) {
          gameState.triggeredPaIds.push('pa_3_relics');
          audio.playStaticVoice();
          gameState.voiceSubtitle = 'Three pieces returned... the bell remembers.';
          notifyState();
        }

        if (
          gameState.voiceEventTriggered &&
          !gameState.triggeredPaIds.includes('pa_avenue') &&
          Math.abs(playerGroup.position.x) < 12 &&
          playerGroup.position.z > -30 &&
          playerGroup.position.z < 20
        ) {
          gameState.triggeredPaIds.push('pa_avenue');
          audio.playStaticVoice();
          gameState.voiceSubtitle = 'Do not leave me in the dark again...';
          notifyState();
        }

        for (const z of LANDMARK_ZONES) {
          if (gameState.triggeredZoneIds.includes(z.id)) continue;
          const dist = Math.hypot(playerGroup.position.x - z.x, playerGroup.position.z - z.z);
          if (dist <= z.radius) {
            gameState.triggeredZoneIds.push(z.id);
            if (queueSms(z.id, z.sender, z.message)) {
              audio.playSmsChime();
            }
            break;
          }
        }

        const inServerRoom =
          playerGroup.position.x < -52.4 &&
          playerGroup.position.x > -64 &&
          playerGroup.position.z > -48 &&
          playerGroup.position.z < -36;

        if (
          inServerRoom &&
          gameState.voiceEventTriggered &&
          !gameState.collectibles.includes('col_floppy_disk')
        ) {
          if (isPakMatFriendly(gameState.choices) && !gameState.triggeredPaIds.includes('pa_rescue')) {
            gameState.triggeredPaIds.push('pa_rescue');
            audio.playGuardAlertSting();
            placeAt([-48, 0, -42]);
            gameState.bannerMessage =
              'The door slams, then opens again. Pak Mat: "Not without the disk, dik! I can only do this once."';
            notifyState();
            return;
          }
          audio.playCaughtAlert();
          endNight('lockdown');
          return;
        }
      }

      // Update nearest interact / bicycle prompt & 3D floating anchor
      let prompt = null;
      let nextTarget = null;
      let bestDist = Infinity;
      for (const item of worldData.interactables) {
        if (!isAvailable(item)) continue;
        const d = item.position.distanceTo(playerGroup.position);
        if (d <= item.range + INTERACT_RANGE_PAD && d < bestDist) {
          bestDist = d;
          const label = item.prompt();
          prompt = `Press E to ${label}`;
          activeTargetPos.set(
            item.position.x,
            item.position.y + getAnchorYOffset(item.type),
            item.position.z
          );
          nextTarget = {
            key: 'E',
            label,
            type: item.type,
            position: activeTargetPos,
          };
        }
      }
      if (!prompt && !gameState.onBicycle) {
        for (const bike of worldData.bikes) {
          if (bike.position.distanceTo(playerGroup.position) < 3.4) {
            prompt = 'Press B to ride bicycle';
            activeTargetPos.set(
              bike.position.x,
              bike.position.y + 1.35,
              bike.position.z
            );
            nextTarget = {
              key: 'B',
              label: 'Ride bicycle',
              type: 'bike',
              position: activeTargetPos,
            };
            break;
          }
        }
      }
      activeTarget = nextTarget;
      if (prompt !== gameState.interactPrompt) {
        gameState.interactPrompt = prompt;
        notifyState();
      }

      if (interactBufferTimer > 0) {
        interactBufferTimer = Math.max(0, interactBufferTimer - dt);
        if (prompt && prompt.startsWith('Press E')) {
          interactBufferTimer = 0;
          tryInteract();
        }
      }
    } else if (activeTarget !== null) {
      activeTarget = null;
    }

    // Torchlight spotlight tracking
    const lookDir = new THREE.Vector3(-Math.sin(yaw), -pitch * 0.65, -Math.cos(yaw)).normalize();
    torchLight.position.set(
      playerGroup.position.x,
      playerGroup.position.y + 1.45,
      playerGroup.position.z
    );
    torchTarget.position.copy(torchLight.position).addScaledVector(lookDir, 10);
    const torchActive = gameState.torchOn && gameState.battery > 0;
    torchLight.intensity = torchActive ? 7.5 : 0;
    phoneScreen.material.emissiveIntensity = torchActive ? 1.0 : 0.08;
    rightArm.shoulder.rotation.x = torchActive ? -0.62 : -0.25;
    rightArm.elbow.rotation.x = torchActive ? -0.68 : -0.25;

    // Camera Mode positioning (or peek-out camera + Heartbeat task when hiding)
    if (gameState.isHiding) {
      playerGroup.visible = false;
      const activePlay =
        gameState.screen === 'playing' &&
        !gameState.paused &&
        gameState.activeModal === null &&
        !gameState.isCaughtScreen;

      if (activePlay) {
        if (hideBreathCooldown > 0) hideBreathCooldown = Math.max(0, hideBreathCooldown - dt);
        if (hideShake > 0) hideShake = Math.max(0, hideShake - dt * 1.4);
        if ((gameState.hideShakeNonce || 0) !== lastHideShakeNonce) {
          lastHideShakeNonce = gameState.hideShakeNonce || 0;
          hideShake = Math.max(hideShake, 0.24);
        }

        const threatDist = gameState.nearestThreatDist ?? 999;
        const torchMult = gameState.torchOn && gameState.battery > 0 ? 1.0 : 0.76;
        // Adrenaline climb: gentle drift when quiet, intense surge when threat stalks nearby
        const baseRise =
          threatDist < 8
            ? 24.0
            : threatDist < 14
            ? 15.5
            : threatDist < 22
            ? 9.2
            : 4.4;
        gameState.hideBpm = Math.min(165, gameState.hideBpm + baseRise * torchMult * dt);

        // Staying calm recovers stamina rapidly while hiding
        if (gameState.hideBpm < 95) {
          gameState.stamina = Math.min(100, gameState.stamina + 28 * dt);
          if (gameState.exhausted && gameState.stamina >= 28) gameState.exhausted = false;
        }

        // Sweep indicator speed ramps up smoothly with heart rate
        const tension = THREE.MathUtils.clamp((gameState.hideBpm - 65) / 95, 0, 1);
        const sweepSpeed = THREE.MathUtils.lerp(0.76, 1.42, tension);
        gameState.hideCursor += hideCursorDir * sweepSpeed * dt;
        if (gameState.hideCursor >= 1) {
          gameState.hideCursor = 1;
          hideCursorDir = -1;
        } else if (gameState.hideCursor <= 0) {
          gameState.hideCursor = 0;
          hideCursorDir = 1;
        }

        // Panic exposure builds when BPM crosses 144; decays when calmed
        if (gameState.hideBpm >= 144) {
          gameState.hidePanic = Math.min(1, gameState.hidePanic + 0.4 * dt);
          if (gameState.hidePanic >= 1) {
            exitHidingSpot(true);
            return;
          }
        } else if (gameState.hideBpm < 138 && gameState.hidePanic > 0) {
          gameState.hidePanic = Math.max(0, gameState.hidePanic - 0.24 * dt);
        }

        // Heartbeat audio pulse synced directly to live BPM
        const beatInterval = 60 / Math.max(58, gameState.hideBpm);
        hideBeatTimer += dt;
        if (hideBeatTimer >= beatInterval) {
          hideBeatTimer -= beatInterval;
          const intensity = THREE.MathUtils.clamp((gameState.hideBpm - 55) / 95, 0.22, 1.0);
          audio.playHeartbeat(intensity);
          gameState.hideBeatPulse = 1.0;
        } else {
          gameState.hideBeatPulse = Math.max(0, gameState.hideBeatPulse - dt * 3.8);
        }

        // Reflect elevated heart rate in edge horror vignette
        const bpmFear = THREE.MathUtils.clamp((gameState.hideBpm - 92) / 68, 0, 0.92);
        const pulseBoost = gameState.hideBeatPulse * 0.22 * (bpmFear + 0.25);
        gameState.horrorIntensity = Math.min(1, Math.max(gameState.horrorIntensity * 0.85, bpmFear) + pulseBoost);
      }

      const spot = worldData.hideSpots?.get(gameState.activeHideSpot);
      if (spot) {
        const bpmTension = THREE.MathUtils.clamp((gameState.hideBpm - 90) / 70, 0, 1);
        const breathY = Math.sin(elapsed * (1.8 + bpmTension * 3.2)) * (0.015 + bpmTension * 0.025);
        const shakeAmp = hideShake * 0.08 + bpmTension * 0.014 * gameState.hideBeatPulse;
        const jx = (Math.random() - 0.5) * shakeAmp;
        const jy = (Math.random() - 0.5) * shakeAmp;
        camera.position.set(
          spot.camPos.x + jx,
          spot.camPos.y + breathY + jy,
          spot.camPos.z
        );
        camera.lookAt(spot.lookAt);
      }
      return;
    }

    const showBody = gameState.cameraMode !== 'first';
    playerGroup.visible = showBody;

    const { ceilingY } = getWalkableFloor(
      playerGroup.position.x,
      playerGroup.position.z,
      playerGroup.position.y,
      worldData.walkSurfaces
    );

    if (gameState.cameraMode === 'first') {
      camera.position.set(
        playerGroup.position.x,
        playerGroup.position.y + 1.68,
        playerGroup.position.z
      );
      const target = camera.position.clone().addScaledVector(lookDir, 6);
      camera.lookAt(target);
    } else if (gameState.cameraMode === 'overhead') {
      const overheadY = ceilingY !== null ? Math.min(ceilingY - 0.35, playerGroup.position.y + 3.2) : playerGroup.position.y + 24;
      camera.position.set(
        playerGroup.position.x,
        overheadY,
        playerGroup.position.z + (ceilingY !== null ? 4.2 : 12)
      );
      camera.lookAt(
        playerGroup.position.x,
        playerGroup.position.y + 1,
        playerGroup.position.z
      );
    } else {
      // Chase camera clamped cleanly outside solid walls & below interior ceilings
      const idealDist = gameState.onBicycle ? 7.4 : 5.8;
      const horizDist = Math.cos(pitch) * idealDist;
      const idealCamX = playerGroup.position.x + Math.sin(yaw) * horizDist;
      const idealCamY = playerGroup.position.y + 2.2 + Math.sin(pitch) * idealDist * 0.7;
      const idealCamZ = playerGroup.position.z + Math.cos(yaw) * horizDist;

      let finalCamX = idealCamX;
      let finalCamZ = idealCamZ;
      const hitT = raycastWalls(
        playerGroup.position.x,
        playerGroup.position.z,
        idealCamX,
        idealCamZ,
        worldData.colliders,
        0.18,
        playerGroup.position.y + 1.25
      );
      if (hitT !== null) {
        const safeDist = Math.max(0.18, hitT - 0.12);
        finalCamX = playerGroup.position.x + (idealCamX - playerGroup.position.x) * safeDist;
        finalCamZ = playerGroup.position.z + (idealCamZ - playerGroup.position.z) * safeDist;
      }

      const maxCamY = ceilingY !== null ? ceilingY - 0.35 : 99;
      const clampedCamY = Math.min(maxCamY, Math.max(0.85, idealCamY));
      camera.position.set(finalCamX, clampedCamY, finalCamZ);
      camera.lookAt(
        playerGroup.position.x,
        playerGroup.position.y + 1.4,
        playerGroup.position.z
      );
    }
  }

  function destroy() {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    window.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('pointerlockchange', onPointerLockChange);
    document.removeEventListener('pointerlockerror', onPointerLockError);
  }

  const currentLookDir = new THREE.Vector3(0, 0, -1);

  return {
    playerGroup,
    update: (dt, elapsed) => {
      update(dt, elapsed);
      currentLookDir.set(-Math.sin(yaw), 0, -Math.cos(yaw)).normalize();
    },
    getLookDirection: () => currentLookDir,
    getActiveInteractTarget: () => activeTarget,
    respawnAtCheckpoint,
    placeAt,
    tryInteract,
    answerCall,
    attemptBreathPulse,
    exitHidingSpot,
    triggerJump,
    toggleTorch,
    toggleBicycle,
    cycleCameraMode,
    setMobileMove: (x, y) => {
      mobileInput.moveX = x;
      mobileInput.moveY = y;
    },
    setMobileRun: (on) => {
      mobileInput.run = on;
    },
    isMobileRunOn: () => mobileInput.run,
    destroy,
  };
}
