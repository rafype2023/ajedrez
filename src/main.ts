import './style.css';
import type { Color, PieceSymbol, Square } from 'chess.js';
import { soundEngine } from './audio/soundEngine';
import {
  getQueenCheckmateVideoUrl,
  getRookCheckmateVideoUrl,
  PIECE_UNICODE_BY_TYPE,
  TEAM_ORDER,
  TEAMS,
} from './data/teams';
import { chooseAiMove } from './game/aiEngine';
import { ChessController } from './game/chessController';
import {
  OnlinePeerManager,
  type OnlineConnectionStatus,
  type OnlineMessage,
} from './network/onlinePeerManager';
import { BoardScene } from './scene/boardScene';
import type {
  ActivePieceInstance,
  AiDifficulty,
  GameMode,
  TeamId,
} from './types';
import { ConfettiOverlay } from './ui/confetti';

type BonoInteractiveState =
  | null
  | { kind: 'ppd_first'; candidates: Square[] }
  | { kind: 'ppd_second'; firstSq: Square; targets: Square[] }
  | { kind: 'pnp_pawn'; candidates: Square[] }
  | {
      kind: 'pnp_target';
      from: Square;
      to: Square;
      needsPromotion: boolean;
    }
  | { kind: 'pip_revive'; targets: Square[] }
  | { kind: 'rev_pawn'; candidates: Square[] }
  | { kind: 'rev_target'; from: Square; targets: Square[] }
  | { kind: 'gringo_freeze'; targets: Square[] };

class JaqueEnPrApp {
  // Setup state (PPD vs PNP classic matchup — both Full 3D GLB!)
  private whiteTeam: TeamId = 'ppd';
  private blackTeam: TeamId = 'pnp';
  private mode: GameMode = 'cpu';
  private difficulty: AiDifficulty = 'easy';
  private bonoEnabled = false;

  // Match state
  private online = new OnlinePeerManager();
  private remoteActionQueue: Promise<void> = Promise.resolve();
  private guestRequestedRematch = false;
  private copyTimers = new WeakMap<HTMLElement, number>();
  private lastCopyAnnouncement = '';
  private controller: ChessController | null = null;
  private boardScene: BoardScene | null = null;
  private confetti: ConfettiOverlay;
  private selectedSquare: Square | null = null;
  private hoveredPiece: ActivePieceInstance | null = null;
  private bonoState: BonoInteractiveState = null;
  private isCpuThinking = false;
  private isIntroPlaying = false;
  private introSkipResolver: (() => void) | null = null;
  private isQueenMateVideoPlaying = false;
  private queenMateSkipResolver: (() => void) | null = null;
  private lastQueenMateTeams: {
    winnerTeamId: TeamId;
    loserTeamId: TeamId;
    mater: 'dama' | 'torre1' | 'torre2';
  } | null = null;
  private isReplayingFromNewspaper = false;
  private matchSessionId = 0;

  // DOM elements
  private setupScreen = document.getElementById('setup-screen')!;
  private introScreen = document.getElementById('intro-screen')!;
  private introVideo1 = document.getElementById(
    'intro-video-1'
  ) as HTMLVideoElement;
  private introVideo2 = document.getElementById(
    'intro-video-2'
  ) as HTMLVideoElement;
  private queenMateOverlay = document.getElementById('queen-mate-overlay')!;
  private queenMateVideo = document.getElementById(
    'queen-mate-video'
  ) as HTMLVideoElement;
  private gameScreen = document.getElementById('game-screen')!;
  private boardViewport = document.getElementById('board-viewport')!;

  private bonoModal = document.getElementById('bono-modal') as HTMLDialogElement;
  private promotionModal = document.getElementById(
    'promotion-modal'
  ) as HTMLDialogElement;
  private resignModal = document.getElementById(
    'resign-modal'
  ) as HTMLDialogElement;
  private gameoverModal = document.getElementById(
    'gameover-modal'
  ) as HTMLDialogElement;

  constructor() {
    this.confetti = new ConfettiOverlay(
      document.getElementById('confetti-canvas') as HTMLCanvasElement
    );
    this.applyModernWebFallbacks();
    this.setupCopyCommandHandling();
    this.setupOnlineNetworking();
    this.populateBonoModal();
    this.bindSetupControls();
    this.bindGameControls();
    this.renderSetupTeams();
    this.updateMuteButton();
    this.checkUrlInviteRoom();
  }

  /**
   * Progressive enhancement fallbacks for native <dialog closedby="any">
   * and <input type="checkbox" switch> per Modern Web Guidance.
   */
  private applyModernWebFallbacks(): void {
    // 1. Light-dismiss fallback where HTMLDialogElement.prototype.closedBy is unsupported
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const lightDismissDialogs = document.querySelectorAll<HTMLDialogElement>(
        'dialog[closedby="any"]'
      );
      lightDismissDialogs.forEach((dialog) => {
        dialog.addEventListener('click', (event) => {
          if (event.target !== dialog) return;
          const rect = dialog.getBoundingClientRect();
          const inside =
            rect.top <= event.clientY &&
            event.clientY <= rect.top + rect.height &&
            rect.left <= event.clientX &&
            event.clientX <= rect.left + rect.width;
          if (!inside) {
            dialog.close();
          }
        });
      });
    }

    // 2. Accessible switch fallback where HTMLInputElement.prototype.switch is unsupported
    const bonoSwitch = document.getElementById(
      'bono-switch'
    ) as HTMLInputElement;
    if (!('switch' in HTMLInputElement.prototype)) {
      bonoSwitch.setAttribute('role', 'switch');
      bonoSwitch.classList.add('switch-fallback');
    }
  }

  /**
   * Accessible Invoker Commands (`command="--copy"`) + fallback per Modern Web Guidance.
   */
  private setupCopyCommandHandling(): void {
    const legacyCopy = (text: string): boolean => {
      const prev = document.activeElement as HTMLElement | null;
      const field = Object.assign(document.createElement('textarea'), {
        value: text,
      });
      field.setAttribute('readonly', '');
      field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
      document.body.append(field);
      field.select();
      try {
        return document.execCommand('copy');
      } finally {
        field.remove();
        prev?.focus({ preventScroll: true });
      }
    };

    const reportCopy = (button: HTMLElement, ok: boolean) => {
      const tip = button.nextElementSibling as HTMLElement | null;
      const icon = button.querySelector('.copy-icon');
      const prevTimer = this.copyTimers.get(button);
      if (prevTimer) clearTimeout(prevTimer);
      button.removeAttribute('data-copied');
      button.removeAttribute('data-failed');

      let message = ok ? '¡Enlace copiado!' : 'No se pudo copiar';
      if (message === this.lastCopyAnnouncement) {
        message += '\u00A0';
      }
      this.lastCopyAnnouncement = message;

      if (tip) tip.textContent = '';
      if (icon) icon.textContent = ok ? '✓' : '⚠️';
      void button.offsetWidth;
      button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
      if (tip) {
        requestAnimationFrame(() => {
          tip.textContent = message;
        });
      }

      const timer = window.setTimeout(() => {
        button.removeAttribute('data-copied');
        button.removeAttribute('data-failed');
        if (icon) icon.textContent = '📋';
        if (tip) tip.textContent = '';
      }, 2200);
      this.copyTimers.set(button, timer);
    };

    const runCopy = async (button: HTMLElement, target: HTMLElement) => {
      const text =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement
          ? target.value
          : target.innerText.trim();
      if (!text) return;
      try {
        await navigator.clipboard.writeText(text);
        soundEngine.playPop();
        reportCopy(button, true);
      } catch {
        if (legacyCopy(text)) {
          soundEngine.playPop();
          reportCopy(button, true);
        } else {
          reportCopy(button, false);
        }
      }
    };

    if ('CommandEvent' in window) {
      document.addEventListener(
        'command',
        (event: Event) => {
          const cmdEvt = event as Event & {
            command?: string;
            source?: HTMLElement;
          };
          if (
            cmdEvt.command?.startsWith('--copy') &&
            cmdEvt.source &&
            event.target instanceof HTMLElement
          ) {
            void runCopy(cmdEvt.source, event.target);
          }
        },
        true
      );
    } else {
      document.addEventListener('click', (event) => {
        if (event.defaultPrevented) return;
        const targetEl = event.target as Element | null;
        const button = targetEl?.closest<HTMLElement>(
          'button[command^="--copy"]'
        );
        if (!button) return;
        const targetId = button.getAttribute('commandfor');
        const target = targetId ? document.getElementById(targetId) : null;
        if (target) void runCopy(button, target);
      });
    }
  }

  private setupOnlineNetworking(): void {
    this.online.onStatusChange = (status, detail) => {
      this.handleOnlineStatusChange(status, detail);
    };

    this.online.onMessage = (msg) => {
      this.handleOnlineMessage(msg);
    };
  }

  private checkUrlInviteRoom(): void {
    const params = new URLSearchParams(window.location.search);
    const inviteCode = params.get('sala');
    if (!inviteCode) return;

    this.mode = 'online';
    const joinInput = document.getElementById(
      'join-code-input'
    ) as HTMLInputElement;
    joinInput.value = inviteCode.toUpperCase();
    this.syncSetupModeUi();
    this.online.joinRoom(inviteCode);
  }

  private handleOnlineStatusChange(
    status: OnlineConnectionStatus,
    detail?: string
  ): void {
    const badge = document.getElementById('online-status-badge')!;
    const detailEl = document.getElementById('online-status-detail')!;
    const entryActions = document.getElementById('online-entry-actions')!;
    const activeRoom = document.getElementById('online-active-room')!;
    const codeText = document.getElementById('online-room-code-text')!;
    const shareInput = document.getElementById(
      'online-share-url-input'
    ) as HTMLInputElement;
    const waLink = document.getElementById(
      'whatsapp-share-link'
    ) as HTMLAnchorElement;
    const hudPill = document.getElementById('online-hud-pill')!;

    badge.classList.remove('is-waiting', 'is-connected', 'is-error');

    const inRoom =
      status === 'creating' ||
      status === 'waiting_guest' ||
      status === 'joining' ||
      status === 'connected' ||
      (status === 'disconnected' && Boolean(this.online.roomCode));

    entryActions.classList.toggle('hidden', inRoom);
    activeRoom.classList.toggle('hidden', !inRoom);

    if (this.online.roomCode) {
      codeText.textContent = this.online.roomCode;
      const shareUrl = this.online.getShareUrl();
      shareInput.value = shareUrl;
      const waText = `¡Entra a jugar JAQUE EN PR conmigo! Sala ${this.online.roomCode}: ${shareUrl}`;
      waLink.href = `https://wa.me/?text=${encodeURIComponent(waText)}`;
    }

    switch (status) {
      case 'idle':
        badge.textContent = 'Sin sala';
        detailEl.textContent =
          'Crea una sala y envíale el enlace a tu amigo por WhatsApp, o escribe su código.';
        break;
      case 'creating':
      case 'waiting_guest':
        badge.textContent = '⏳ Esperando rival';
        badge.classList.add('is-waiting');
        detailEl.textContent =
          detail ?? 'Sala creada. Comparte el enlace o código con tu rival.';
        break;
      case 'joining':
        badge.textContent = '🔄 Conectando…';
        badge.classList.add('is-waiting');
        detailEl.textContent = detail ?? 'Conectando a la sala…';
        break;
      case 'connected':
        badge.textContent = '🟢 Conectado en vivo';
        badge.classList.add('is-connected');
        detailEl.textContent =
          detail ?? '¡Ambos conectados! Listos para arrancar.';
        soundEngine.playPop();
        if (this.online.role === 'guest') {
          this.online.send({
            type: 'guest_hello',
            blackTeam: this.blackTeam,
          });
        } else if (this.online.role === 'host') {
          this.broadcastLobbyState();
        }
        break;
      case 'disconnected':
        badge.textContent = '⚠️ Rival desconectado';
        badge.classList.add('is-error');
        detailEl.textContent =
          detail ?? 'Se perdió la conexión con el otro jugador.';
        break;
      case 'error':
        badge.textContent = '❌ Error';
        badge.classList.add('is-error');
        detailEl.textContent =
          detail ?? 'No se pudo conectar. Intenta de nuevo.';
        break;
    }

    if (this.mode === 'online') {
      hudPill.classList.remove('hidden');
      if (status === 'connected') {
        hudPill.classList.remove('is-disconnected');
        const roleLabel =
          this.online.myColor === 'w' ? 'Blancas (Sur)' : 'Negras (Norte)';
        hudPill.textContent = `🌐 Sala ${this.online.roomCode} • ${roleLabel}`;
      } else {
        hudPill.classList.add('is-disconnected');
        hudPill.textContent = `⚠️ Sala ${this.online.roomCode || ''} desconectada`;
      }
    } else {
      hudPill.classList.add('hidden');
    }

    this.syncSetupModeUi();
    this.renderSetupTeams();
  }

  private broadcastLobbyState(): void {
    if (this.mode !== 'online' || this.online.role !== 'host') return;
    this.online.send({
      type: 'lobby_state',
      whiteTeam: this.whiteTeam,
      blackTeam: this.blackTeam,
      bonoEnabled: this.bonoEnabled,
    });
  }

  private handleOnlineMessage(msg: OnlineMessage): void {
    switch (msg.type) {
      case 'guest_hello':
      case 'guest_team': {
        if (this.online.role === 'host') {
          this.blackTeam = msg.blackTeam;
          this.renderSetupTeams();
          this.broadcastLobbyState();
        }
        return;
      }

      case 'lobby_state': {
        if (this.online.role === 'guest') {
          this.whiteTeam = msg.whiteTeam;
          this.bonoEnabled = msg.bonoEnabled;
          const bonoSwitch = document.getElementById(
            'bono-switch'
          ) as HTMLInputElement;
          const bonoCaption = document.getElementById('bono-status-caption')!;
          bonoSwitch.checked = this.bonoEnabled;
          bonoCaption.textContent = this.bonoEnabled
            ? 'Encendido por el anfitrión: 1 habilidad especial por equipo.'
            : 'Apagado: ajedrez puro y clásico sin poderes.';
          this.renderSetupTeams();
        }
        return;
      }

      case 'start_match': {
        this.whiteTeam = msg.whiteTeam;
        this.blackTeam = msg.blackTeam;
        this.bonoEnabled = msg.bonoEnabled;
        const bonoSwitch = document.getElementById(
          'bono-switch'
        ) as HTMLInputElement;
        bonoSwitch.checked = this.bonoEnabled;
        this.guestRequestedRematch = false;
        soundEngine.playBono();
        this.startNewMatch(true);
        return;
      }

      case 'return_to_lobby': {
        this.returnToSetup(true);
        return;
      }

      case 'rematch_request': {
        if (this.online.role === 'host') {
          this.guestRequestedRematch = true;
          const rematchBtn = document.getElementById('rematch-btn');
          if (rematchBtn) {
            rematchBtn.textContent = '🔄 ¡Tu rival pide Revancha! Arrancar';
          }
          soundEngine.playPop();
        }
        return;
      }

      default: {
        // Queue gameplay actions sequentially so 3D combat animations never overlap
        this.enqueueRemoteGameplayMessage(msg);
      }
    }
  }

  private enqueueRemoteGameplayMessage(msg: OnlineMessage): void {
    this.remoteActionQueue = this.remoteActionQueue
      .then(async () => {
        await this.applyRemoteGameplayMessage(msg);
      })
      .catch(() => {
        // Keep queue alive after any transient error
      });
  }

  private async applyRemoteGameplayMessage(msg: OnlineMessage): Promise<void> {
    if (!this.controller || !this.boardScene) return;

    switch (msg.type) {
      case 'standard_move':
        await this.performStandardMove(msg.from, msg.to, msg.promotion, true);
        break;
      case 'bono_ppd_swap':
        await this.executeAndAnimatePpdSwap(msg.sqA, msg.sqB, true);
        break;
      case 'bono_pnp_double_pawn':
        await this.executeAndAnimatePnpDoublePawn(
          msg.from,
          msg.to,
          msg.promotion,
          true
        );
        break;
      case 'bono_pip_revive':
        await this.executeAndAnimatePipRevive(msg.targetSquare, true);
        break;
      case 'bono_rev_capture':
        await this.executeAndAnimateRevCapture(msg.from, msg.to, true);
        break;
      case 'bono_gringo_freeze':
        this.executeAndAnimateGringoFreeze(msg.targetSquare, true);
        break;
      case 'bono_politologos_primicia':
        this.executeAndAnimatePolitologosPrimicia(true);
        break;
      case 'resign':
        if (!this.controller.isGameOver()) {
          this.controller.resign(msg.color);
          void this.showGameOverModal();
        }
        break;
    }
  }

  private populateBonoModal(): void {
    const grid = document.getElementById('bono-explanations-grid')!;
    grid.innerHTML = TEAM_ORDER.map((id) => {
      const t = TEAMS[id];
      return `
        <article class="bono-explain-card" style="--team-color: ${t.primaryColor}">
          <h2>${t.bono.badge} ${t.name} — ${t.bono.name}</h2>
          <p>${t.bono.fullDesc}</p>
        </article>
      `;
    }).join('');
  }

  private syncSetupModeUi(): void {
    const modeCpuBtn = document.getElementById('mode-cpu-btn')!;
    const modePvpBtn = document.getElementById('mode-pvp-btn')!;
    const modeOnlineBtn = document.getElementById('mode-online-btn')!;
    const diffCard = document.getElementById('difficulty-card')!;
    const onlineCard = document.getElementById('online-lobby-card')!;
    const team1Col = document.getElementById('team1-grid')!.parentElement!;
    const team2Col = document.getElementById('team2-grid')!.parentElement!;
    const team2Heading = document.getElementById('team2-heading-text')!;
    const bonoSwitch = document.getElementById(
      'bono-switch'
    ) as HTMLInputElement;
    const startBtn = document.getElementById(
      'start-match-btn'
    ) as HTMLButtonElement;

    modeCpuBtn.classList.toggle('active', this.mode === 'cpu');
    modePvpBtn.classList.toggle('active', this.mode === 'pvp');
    modeOnlineBtn.classList.toggle('active', this.mode === 'online');

    diffCard.classList.toggle('hidden', this.mode !== 'cpu');
    onlineCard.classList.toggle('hidden', this.mode !== 'online');

    if (this.mode === 'cpu') {
      team2Heading.textContent = 'Equipo 2 (Computadora — Negras)';
      bonoSwitch.disabled = false;
      team1Col.classList.remove('locked-column');
      team2Col.classList.remove('locked-column');
      startBtn.disabled = false;
      startBtn.textContent = '¡ARRANCAR PARTIDA! ♟️';
    } else if (this.mode === 'pvp') {
      team2Heading.textContent = 'Equipo 2 (Jugador 2 — Negras)';
      bonoSwitch.disabled = false;
      team1Col.classList.remove('locked-column');
      team2Col.classList.remove('locked-column');
      startBtn.disabled = false;
      startBtn.textContent = '¡ARRANCAR PARTIDA! ♟️';
    } else {
      // Online mode
      const isGuest = this.online.role === 'guest';
      const isHost = this.online.role === 'host';
      const connected = this.online.isConnected();

      bonoSwitch.disabled = isGuest;
      team1Col.classList.toggle('locked-column', isGuest);
      team2Col.classList.toggle('locked-column', isHost && connected);

      if (isGuest) {
        team2Heading.textContent = 'Tu Equipo Online (Jugador 2 — Negras)';
        startBtn.disabled = true;
        startBtn.textContent = connected
          ? '⏳ Esperando que el anfitrión arranque…'
          : '🔌 Conéctate a una sala primero';
      } else if (isHost) {
        team2Heading.textContent = connected
          ? 'Equipo de tu Rival Online (Negras)'
          : 'Equipo 2 (Esperando rival online…)';
        startBtn.disabled = !connected;
        startBtn.textContent = connected
          ? '¡ARRANCAR PARTIDA ONLINE! 🌐♟️'
          : '⏳ Esperando a que entre tu rival…';
      } else {
        team2Heading.textContent = 'Equipo 2 (Jugador 2 Online — Negras)';
        startBtn.disabled = true;
        startBtn.textContent = '🌐 Crea o únete a una sala arriba';
      }
    }

    this.updateMatchupPreview();
  }

  private bindSetupControls(): void {
    const modeCpuBtn = document.getElementById('mode-cpu-btn')!;
    const modePvpBtn = document.getElementById('mode-pvp-btn')!;
    const modeOnlineBtn = document.getElementById('mode-online-btn')!;
    const diffSelect = document.getElementById(
      'difficulty-select'
    ) as HTMLSelectElement;
    const bonoSwitch = document.getElementById(
      'bono-switch'
    ) as HTMLInputElement;
    const bonoCaption = document.getElementById('bono-status-caption')!;
    const bonoInfoBtn = document.getElementById('bono-info-btn')!;
    const startBtn = document.getElementById('start-match-btn')!;
    const createRoomBtn = document.getElementById('create-room-btn')!;
    const joinRoomBtn = document.getElementById('join-room-btn')!;
    const joinCodeInput = document.getElementById(
      'join-code-input'
    ) as HTMLInputElement;
    const leaveRoomBtn = document.getElementById('leave-room-btn')!;

    // Ensure BONO starts OFF by default
    bonoSwitch.checked = false;
    this.bonoEnabled = false;

    modeCpuBtn.addEventListener('click', () => {
      if (this.mode === 'online') this.online.disconnect();
      this.mode = 'cpu';
      soundEngine.playPop();
      this.syncSetupModeUi();
      this.renderSetupTeams();
    });

    modePvpBtn.addEventListener('click', () => {
      if (this.mode === 'online') this.online.disconnect();
      this.mode = 'pvp';
      soundEngine.playPop();
      this.syncSetupModeUi();
      this.renderSetupTeams();
    });

    modeOnlineBtn.addEventListener('click', () => {
      this.mode = 'online';
      soundEngine.playPop();
      this.syncSetupModeUi();
      this.renderSetupTeams();
      if (this.online.status === 'idle') {
        this.online.createRoom();
      }
    });

    createRoomBtn.addEventListener('click', () => {
      soundEngine.playPop();
      this.online.createRoom();
    });

    joinRoomBtn.addEventListener('click', () => {
      soundEngine.playPop();
      this.online.joinRoom(joinCodeInput.value);
    });

    joinCodeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        soundEngine.playPop();
        this.online.joinRoom(joinCodeInput.value);
      }
    });

    leaveRoomBtn.addEventListener('click', () => {
      soundEngine.playPop();
      // Clear ?sala= query param if present
      if (window.location.search.includes('sala=')) {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete('sala');
        window.history.replaceState({}, '', cleanUrl.toString());
      }
      this.online.disconnect();
    });

    diffSelect.addEventListener('change', () => {
      this.difficulty = diffSelect.value as AiDifficulty;
    });

    bonoSwitch.addEventListener('change', () => {
      if (this.mode === 'online' && this.online.role === 'guest') {
        bonoSwitch.checked = this.bonoEnabled;
        return;
      }
      this.bonoEnabled = bonoSwitch.checked;
      soundEngine.playPop();
      if (this.bonoEnabled) {
        bonoCaption.textContent =
          'Encendido: 1 habilidad especial por equipo durante la partida.';
        if (!this.bonoModal.open) {
          this.bonoModal.showModal();
        }
      } else {
        bonoCaption.textContent =
          'Apagado: ajedrez puro y clásico sin poderes.';
      }
      this.broadcastLobbyState();
      this.updateMatchupPreview();
    });

    bonoInfoBtn.addEventListener('click', () => {
      if (!this.bonoModal.open) {
        this.bonoModal.showModal();
      }
    });

    startBtn.addEventListener('click', () => {
      if (this.mode === 'online') {
        if (this.online.role !== 'host' || !this.online.isConnected()) return;
        this.online.send({
          type: 'start_match',
          whiteTeam: this.whiteTeam,
          blackTeam: this.blackTeam,
          bonoEnabled: this.bonoEnabled,
        });
      }
      soundEngine.playBono();
      this.startNewMatch(true);
    });
  }

  private renderSetupTeams(): void {
    const lockTeam1 = this.mode === 'online' && this.online.role === 'guest';
    const lockTeam2 =
      this.mode === 'online' &&
      this.online.role === 'host' &&
      this.online.isConnected();

    const renderGrid = (
      containerId: string,
      selectedId: TeamId,
      locked: boolean,
      onPick: (id: TeamId) => void
    ) => {
      const container = document.getElementById(containerId)!;
      container.innerHTML = TEAM_ORDER.map((id) => {
        const team = TEAMS[id];
        const king = team.roster.find((r) => r.type === 'k')!;
        const queen = team.roster.find((r) => r.type === 'q')!;
        const isSel = id === selectedId;
        return `
          <button
            type="button"
            class="team-card ${isSel ? 'selected' : ''}"
            data-team="${id}"
            style="--team-color: ${team.primaryColor}"
            aria-pressed="${isSel}"
            ${locked ? 'disabled' : ''}
          >
            <div class="team-card-banner">
              <span class="team-badge-pill">${team.name}${team.has3DModels ? ' • ✨ 3D' : ''}</span>
              <span class="team-bono-tag" title="Habilidad BONO: ${team.bono.name}">
                ${team.bono.badge} ${team.bono.name}
              </span>
            </div>
            <div class="team-leaders-stage">
              <img
                src="${king.frontImg}"
                alt="Rey ${king.personName}"
                class="leader-cutout"
                loading="eager"
              />
              <img
                src="${queen.frontImg}"
                alt="Dama ${queen.personName}"
                class="leader-cutout queen-cutout"
                loading="eager"
              />
            </div>
            <h3 class="team-card-name">${team.nickname}</h3>
            <div class="team-card-pair">
              ♔ ${king.personName}<br />
              ♕ ${queen.personName}
            </div>
          </button>
        `;
      }).join('');

      container.querySelectorAll<HTMLButtonElement>('.team-card').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (btn.disabled) return;
          const picked = btn.dataset.team as TeamId;
          soundEngine.playPop();
          onPick(picked);
        });
      });
    };

    renderGrid('team1-grid', this.whiteTeam, lockTeam1, (id) => {
      this.whiteTeam = id;
      this.renderSetupTeams();
      this.broadcastLobbyState();
    });

    renderGrid('team2-grid', this.blackTeam, lockTeam2, (id) => {
      this.blackTeam = id;
      this.renderSetupTeams();
      if (this.mode === 'online') {
        if (this.online.role === 'guest') {
          this.online.send({ type: 'guest_team', blackTeam: id });
        } else {
          this.broadcastLobbyState();
        }
      }
    });

    this.updateMatchupPreview();
  }

  private updateMatchupPreview(): void {
    const el = document.getElementById('matchup-preview')!;
    const t1 = TEAMS[this.whiteTeam];
    const t2 = TEAMS[this.blackTeam];
    const modeLabel =
      this.mode === 'cpu'
        ? 'Contra Computadora'
        : this.mode === 'online'
          ? this.online.roomCode
            ? `🌐 Online (Sala ${this.online.roomCode})`
            : '🌐 Online'
          : '2 Jugadores Local';
    const bonoLabel = this.bonoEnabled ? '⚡ Con BONO' : '♟️ Ajedrez puro';
    el.innerHTML = `${t1.name} (${t1.nickname}) <span style="color:#fbbf24">VS</span> ${t2.name} (${t2.nickname}) • <span style="color:#94a3b8">${modeLabel} • ${bonoLabel}</span>`;
  }

  // ==================== MATCH LIFECYCLE ====================

  private startNewMatch(_fromOnlineSync = false): void {
    this.matchSessionId++;
    const session = this.matchSessionId;
    this.guestRequestedRematch = false;
    this.lastQueenMateTeams = null;
    this.isReplayingFromNewspaper = false;
    this.remoteActionQueue = Promise.resolve();
    this.stopIntroVideos();
    this.stopQueenMateVideo();
    this.confetti.stop();
    document.getElementById('reopen-gameover-btn')!.classList.add('hidden');
    if (this.gameoverModal.open) this.gameoverModal.close();
    if (this.resignModal.open) this.resignModal.close();

    this.setupScreen.classList.add('hidden');
    this.gameScreen.classList.remove('hidden');

    if (!this.boardScene) {
      this.boardScene = new BoardScene(this.boardViewport);
      this.boardScene.onSquareClicked = (sq) => this.handleBoardSquareClick(sq);
      this.boardScene.onPieceHovered = (piece) => {
        this.hoveredPiece = piece;
        this.renderInspector();
      };
      this.boardScene.onAnimationStateChange = (playing) => {
        document
          .getElementById('skip-anim-btn')!
          .classList.toggle('hidden', !playing);
      };
    } else {
      this.boardScene.handleResize();
    }

    this.controller = new ChessController({
      whiteTeam: this.whiteTeam,
      blackTeam: this.blackTeam,
      mode: this.mode,
      difficulty: this.difficulty,
      bonoEnabled: this.bonoEnabled,
    });

    this.selectedSquare = null;
    this.hoveredPiece = null;
    this.bonoState = null;
    this.isCpuThinking = false;

    document.getElementById('primicia-banner')!.classList.add('hidden');
    document.getElementById('bono-helper-banner')!.classList.add('hidden');
    document
      .getElementById('undo-btn')!
      .classList.toggle('hidden', this.mode !== 'cpu');

    const hudPill = document.getElementById('online-hud-pill')!;
    if (this.mode === 'online') {
      hudPill.classList.remove('hidden', 'is-disconnected');
      const roleLabel =
        this.online.myColor === 'w' ? 'Blancas (Sur)' : 'Negras (Norte)';
      hudPill.textContent = `🌐 Sala ${this.online.roomCode} • ${roleLabel}`;
    } else {
      hudPill.classList.add('hidden');
    }

    // In Online mode, Guest (Black) starts looking from the North so they see their own team from the front!
    const defaultCam =
      this.mode === 'online' && this.online.myColor === 'b' ? 'black' : 'white';
    this.boardScene.setCameraPreset(defaultCam);
    this.syncFullBoardAndHud();

    // Present Equipo 1 (top) CONTRA Equipo 2 (bottom), then transition to the 3D board
    void this.playMatchIntro(this.whiteTeam, this.blackTeam, session);
  }

  private async playMatchIntro(
    whiteId: TeamId,
    blackId: TeamId,
    session: number
  ): Promise<void> {
    const t1 = TEAMS[whiteId];
    const t2 = TEAMS[blackId];

    const stage1 = document.getElementById('intro-stage-1')!;
    const stage2 = document.getElementById('intro-stage-2')!;
    const contraRow = document.getElementById('intro-contra-row')!;
    const title1 = document.getElementById('intro-team1-title')!;
    const title2 = document.getElementById('intro-team2-title')!;

    stage1.style.setProperty('--team-color', t1.primaryColor);
    stage2.style.setProperty('--team-color', t2.primaryColor);
    title1.textContent = `${t1.name} — ${t1.nickname}`;
    title2.textContent = `${t2.name} — ${t2.nickname}`;

    stage1.classList.remove('is-hidden-stage', 'is-presented');
    stage1.classList.add('is-presenting');
    stage2.classList.remove('is-presenting', 'is-presented');
    stage2.classList.add('is-hidden-stage');
    contraRow.classList.remove('contra-flash');
    contraRow.classList.add('is-hidden-contra');

    this.isIntroPlaying = true;
    this.introScreen.classList.remove('hidden', 'intro-fading-out');

    const muted = soundEngine.isMuted();
    this.introVideo1.muted = muted;
    this.introVideo2.muted = muted;
    this.introVideo1.src = t1.introVideo;
    this.introVideo2.src = t2.introVideo;
    this.introVideo1.load();
    this.introVideo2.load();

    let skipped = false;
    const skipPromise = new Promise<'skipped'>((resolve) => {
      this.introSkipResolver = () => {
        skipped = true;
        resolve('skipped');
      };
    });

    // 1. Present Equipo 1 (top) first
    await Promise.race([
      this.playSingleIntroVideo(this.introVideo1, session),
      skipPromise,
    ]);

    if (session !== this.matchSessionId) return;

    // 2. Reveal "CONTRA" + Equipo 2 (bottom) and play Equipo 2's presentation
    if (!skipped) {
      stage1.classList.remove('is-presenting');
      stage1.classList.add('is-presented');
      contraRow.classList.remove('is-hidden-contra');
      contraRow.classList.add('contra-flash');
      stage2.classList.remove('is-hidden-stage');
      stage2.classList.add('is-presenting');

      try {
        this.introVideo2.currentTime = 0;
      } catch {
        // Ignore reset seek error
      }
      this.introVideo2.muted = soundEngine.isMuted();

      await Promise.race([
        this.playSingleIntroVideo(this.introVideo2, session),
        skipPromise,
      ]);

      if (session !== this.matchSessionId) return;

      // 3. Hold final Versus pose for 2 full seconds before transitioning to the 3D board
      if (!skipped) {
        stage2.classList.remove('is-presenting');
        stage2.classList.add('is-presented');
        await Promise.race([
          new Promise<void>((r) => setTimeout(r, 2000)),
          skipPromise,
        ]);
      }
    }

    if (session !== this.matchSessionId) return;

    // 4. Fade cleanly into the 3D chessboard
    this.introSkipResolver = null;
    this.introVideo1.pause();
    this.introVideo2.pause();
    this.introScreen.classList.add('intro-fading-out');
    await new Promise<void>((r) => setTimeout(r, 340));

    if (session !== this.matchSessionId) return;
    this.introScreen.classList.add('hidden');
    this.introScreen.classList.remove('intro-fading-out');
    this.isIntroPlaying = false;
    this.boardScene?.handleResize();
  }

  private playSingleIntroVideo(
    video: HTMLVideoElement,
    session: number
  ): Promise<void> {
    return new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(safetyTimer);
        video.removeEventListener('ended', finish);
        video.removeEventListener('error', finish);
        resolve();
      };

      const safetyTimer = window.setTimeout(finish, 12000);
      video.addEventListener('ended', finish, { once: true });
      video.addEventListener('error', finish, { once: true });

      if (session !== this.matchSessionId) {
        finish();
        return;
      }

      const playAttempt = video.play();
      if (playAttempt !== undefined) {
        playAttempt.catch(() => {
          // If browser blocks unmuted playback, retry muted so presentation still plays
          video.muted = true;
          video.play().catch(finish);
        });
      }
    });
  }

  private skipMatchIntro(): void {
    if (!this.isIntroPlaying) return;
    if (this.introSkipResolver) {
      this.introSkipResolver();
      this.introSkipResolver = null;
    }
  }

  private stopIntroVideos(): void {
    this.isIntroPlaying = false;
    this.introSkipResolver = null;
    this.introVideo1.pause();
    this.introVideo2.pause();
    this.introScreen.classList.add('hidden');
    this.introScreen.classList.remove('intro-fading-out');
  }

  private bindGameControls(): void {
    document.getElementById('cam-white-btn')!.addEventListener('click', () => {
      this.boardScene?.setCameraPreset('white');
    });
    document.getElementById('cam-top-btn')!.addEventListener('click', () => {
      this.boardScene?.setCameraPreset('top');
    });
    document.getElementById('cam-black-btn')!.addEventListener('click', () => {
      this.boardScene?.setCameraPreset('black');
    });

    document.getElementById('mute-btn')!.addEventListener('click', () => {
      soundEngine.toggleMute();
      this.updateMuteButton();
    });

    document.getElementById('intro-mute-btn')!.addEventListener('click', () => {
      soundEngine.toggleMute();
      this.updateMuteButton();
    });

    document.getElementById('skip-intro-btn')!.addEventListener('click', () => {
      this.skipMatchIntro();
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (this.isIntroPlaying) {
          this.skipMatchIntro();
        } else if (this.isQueenMateVideoPlaying) {
          this.skipQueenMateVideo();
        }
      }
    });

    document
      .getElementById('skip-queen-mate-btn')!
      .addEventListener('click', () => {
        this.skipQueenMateVideo();
      });

    document.getElementById('view-board-btn')!.addEventListener('click', () => {
      if (this.gameoverModal.open) {
        this.gameoverModal.close();
      }
    });

    document
      .getElementById('replay-queen-mate-btn')!
      .addEventListener('click', () => {
        void this.replayQueenMateFromNewspaper();
      });

    this.gameoverModal.addEventListener('close', () => {
      if (
        !this.isReplayingFromNewspaper &&
        this.controller?.isGameOver() &&
        !this.gameScreen.classList.contains('hidden')
      ) {
        document
          .getElementById('reopen-gameover-btn')!
          .classList.remove('hidden');
      }
    });

    document
      .getElementById('reopen-gameover-btn')!
      .addEventListener('click', () => {
        if (this.controller?.isGameOver() && !this.gameoverModal.open) {
          document
            .getElementById('reopen-gameover-btn')!
            .classList.add('hidden');
          this.gameoverModal.showModal();
        }
      });

    document.getElementById('skip-anim-btn')!.addEventListener('click', () => {
      this.boardScene?.skipCurrentAnimation();
    });

    document.getElementById('undo-btn')!.addEventListener('click', () => {
      if (!this.controller || !this.boardScene) return;
      if (this.isCpuThinking || this.boardScene.isAnimating()) return;
      if (this.controller.undoAgainstCpu()) {
        soundEngine.playPop();
        this.selectedSquare = null;
        this.bonoState = null;
        document.getElementById('bono-helper-banner')!.classList.add('hidden');
        document.getElementById('primicia-banner')!.classList.add('hidden');
        this.syncFullBoardAndHud();
      }
    });

    document.getElementById('resign-btn')!.addEventListener('click', () => {
      if (!this.controller || this.controller.isGameOver()) return;
      const turn = this.controller.turn();
      const resigningColor: Color =
        this.mode === 'online'
          ? this.online.myColor
          : this.mode === 'cpu'
            ? 'w'
            : turn;
      const team = TEAMS[this.controller.getTeamForColor(resigningColor)];
      document.getElementById(
        'resign-modal-text'
      )!.textContent = `¿Seguro que ${team.name} (${team.nickname}) va a conceder la victoria y entregar el tablero?`;
      this.resignModal.returnValue = '';
      this.resignModal.showModal();
    });

    this.resignModal.addEventListener('close', () => {
      const val = this.resignModal.returnValue;
      this.resignModal.returnValue = '';
      if (val === 'confirm' && this.controller && !this.controller.isGameOver()) {
        const resigningColor: Color =
          this.mode === 'online'
            ? this.online.myColor
            : this.mode === 'cpu'
              ? 'w'
              : this.controller.turn();
        this.controller.resign(resigningColor);
        if (this.mode === 'online') {
          this.online.send({ type: 'resign', color: resigningColor });
        }
        void this.showGameOverModal();
      }
    });

    document.getElementById('new-game-btn')!.addEventListener('click', () => {
      this.returnToSetup(false);
    });

    document.getElementById('rematch-btn')!.addEventListener('click', () => {
      if (this.mode === 'online') {
        if (!this.online.isConnected()) {
          this.returnToSetup(true);
          return;
        }
        if (this.online.role === 'host') {
          this.online.send({
            type: 'start_match',
            whiteTeam: this.whiteTeam,
            blackTeam: this.blackTeam,
            bonoEnabled: this.bonoEnabled,
          });
          this.startNewMatch(true);
        } else {
          this.online.send({ type: 'rematch_request' });
          const rematchBtn = document.getElementById(
            'rematch-btn'
          ) as HTMLButtonElement;
          rematchBtn.disabled = true;
          rematchBtn.textContent = '⏳ Esperando al anfitrión…';
          soundEngine.playPop();
        }
        return;
      }
      this.startNewMatch();
    });

    document.getElementById('back-setup-btn')!.addEventListener('click', () => {
      this.returnToSetup(false);
    });

    document.getElementById('ingame-bono-help-btn')!.addEventListener('click', () => {
      if (!this.bonoModal.open) this.bonoModal.showModal();
    });

    document.getElementById('bono-cancel-btn')!.addEventListener('click', () => {
      this.cancelBonoInteractive();
    });

    document.getElementById('primicia-close-btn')!.addEventListener('click', () => {
      document.getElementById('primicia-banner')!.classList.add('hidden');
    });
  }

  private returnToSetup(fromOnlineSync = false): void {
    this.matchSessionId++;
    this.isCpuThinking = false;
    this.guestRequestedRematch = false;
    this.lastQueenMateTeams = null;
    this.isReplayingFromNewspaper = false;
    this.stopIntroVideos();
    this.stopQueenMateVideo();
    this.boardScene?.skipCurrentAnimation();
    this.confetti.stop();
    document.getElementById('reopen-gameover-btn')!.classList.add('hidden');
    if (this.gameoverModal.open) this.gameoverModal.close();
    if (this.mode === 'online' && !fromOnlineSync && this.online.isConnected()) {
      this.online.send({ type: 'return_to_lobby' });
    }
    this.gameScreen.classList.add('hidden');
    this.setupScreen.classList.remove('hidden');
    this.syncSetupModeUi();
    this.renderSetupTeams();
  }

  private updateMuteButton(): void {
    const muted = soundEngine.isMuted();
    const label = muted ? '🔇 Silencio' : '🔊 Sonido';
    document.getElementById('mute-btn')!.textContent = label;
    document.getElementById('intro-mute-btn')!.textContent = label;
    this.introVideo1.muted = muted;
    this.introVideo2.muted = muted;
    this.queenMateVideo.muted = muted;
  }

  // ==================== BOARD CLICK & MOVE EXECUTION ====================

  private async handleBoardSquareClick(sq: Square): Promise<void> {
    if (!this.controller || !this.boardScene) return;
    if (this.isIntroPlaying) return;
    if (this.controller.isGameOver() || this.isCpuThinking) return;
    if (this.mode === 'cpu' && this.controller.turn() === 'b') return;
    if (
      this.mode === 'online' &&
      this.controller.turn() !== this.online.myColor
    ) {
      return;
    }

    // Handle active BONO interactive selection first
    if (this.bonoState) {
      await this.handleBonoSquareClick(sq);
      return;
    }

    const turn = this.controller.turn();
    const clickedPiece = this.controller.pieceBySquare.get(sq);

    if (this.selectedSquare) {
      if (this.selectedSquare === sq) {
        this.selectedSquare = null;
        this.refreshBoardHighlights();
        this.renderInspector();
        return;
      }

      const legalMoves = this.controller.getLegalMovesFrom(this.selectedSquare);
      const matching = legalMoves.filter((m) => m.to === sq);
      if (matching.length > 0) {
        const from = this.selectedSquare;
        this.selectedSquare = null;
        let promo: PieceSymbol = 'q';
        if (matching.some((m) => m.isPromotion())) {
          promo = await this.promptPromotionChoice(
            this.controller.getTeamForColor(turn)
          );
        }
        await this.performStandardMove(from, sq, promo);
        return;
      }
    }

    // Select own piece (if not frozen by PROMESA)
    if (clickedPiece && clickedPiece.color === turn) {
      if (this.controller.getActiveFrozenSquare() === sq) {
        soundEngine.playDraw();
        this.boardScene.spawnComicBurst(
          this.boardScene.squareToWorld(sq).add({ x: 0, y: 1.5, z: 0 } as never),
          '🧊 VETO PROMESA',
          '#38bdf8'
        );
        return;
      }
      this.selectedSquare = sq;
      soundEngine.playPop();
      this.refreshBoardHighlights();
      this.renderInspector();
    } else {
      this.selectedSquare = null;
      this.refreshBoardHighlights();
      this.renderInspector();
    }
  }

  private promptPromotionChoice(teamId: TeamId): Promise<PieceSymbol> {
    return new Promise((resolve) => {
      const team = TEAMS[teamId];
      const choices: Array<{ type: PieceSymbol; label: string }> = [
        { type: 'q', label: '♕ Dama (Recomendada)' },
        { type: 'r', label: '♖ Torre' },
        { type: 'b', label: '♗ Alfil' },
        { type: 'n', label: '♘ Caballo' },
      ];
      const container = document.getElementById('promotion-options')!;
      container.innerHTML = choices
        .map((c, idx) => {
          const entry = team.roster.find((r) => r.type === c.type)!;
          return `
            <button
              type="button"
              class="promo-option-btn"
              data-ptype="${c.type}"
              ${idx === 0 ? 'autofocus' : ''}
            >
              <img src="${entry.frontImg}" alt="${entry.personName}" />
              <strong>${c.label}</strong>
              <span style="font-size:0.75rem;color:#cbd5e1">${entry.personName}</span>
            </button>
          `;
        })
        .join('');

      const onCancel = (e: Event) => {
        e.preventDefault();
      };
      this.promotionModal.addEventListener('cancel', onCancel);

      container
        .querySelectorAll<HTMLButtonElement>('.promo-option-btn')
        .forEach((btn) => {
          btn.addEventListener('click', () => {
            const picked = btn.dataset.ptype as PieceSymbol;
            this.promotionModal.removeEventListener('cancel', onCancel);
            this.promotionModal.close();
            soundEngine.playPromotion();
            resolve(picked);
          });
        });

      this.promotionModal.showModal();
    });
  }

  private async performStandardMove(
    from: Square,
    to: Square,
    promotion: PieceSymbol = 'q',
    isRemote = false
  ): Promise<void> {
    if (!this.controller || !this.boardScene) return;
    const session = this.matchSessionId;
    const preMover = this.controller.pieceBySquare.get(from);
    if (!preMover) return;
    const typeBefore = preMover.type;

    const outcome = this.controller.executeStandardMove(from, to, promotion);
    if (!outcome) return;

    if (this.mode === 'online' && !isRemote) {
      this.online.send({
        type: 'standard_move',
        from,
        to,
        promotion,
      });
    }

    document.getElementById('primicia-banner')!.classList.add('hidden');
    this.refreshBoardHighlights();
    this.updateTopAndSideHud();

    let benchIdx = 0;
    if (outcome.capturedPiece) {
      benchIdx =
        this.controller.capturedPieces[outcome.capturedPiece.color].length - 1;
    }

    if (outcome.promotedTo) {
      this.confetti.burst([TEAMS[outcome.mover.teamId].primaryColor, '#fde047'], 55);
    }

    await this.boardScene.animateStandardMove({
      mover: outcome.mover,
      moverTypeBeforePromotion: typeBefore,
      from,
      to,
      capturedPiece: outcome.capturedPiece,
      capturedSquare: outcome.capturedSquare,
      benchSeatIndex: benchIdx,
      rookCastle: outcome.rookCastle,
      promotedTo: outcome.promotedTo,
    });

    if (session !== this.matchSessionId) return;
    await this.afterTurnAdvance();
  }

  private async afterTurnAdvance(): Promise<void> {
    if (!this.controller || !this.boardScene) return;

    this.syncCheckState();
    this.refreshBoardHighlights();
    this.updateTopAndSideHud();

    if (this.controller.isGameOver()) {
      await this.showGameOverModal();
      return;
    }

    if (this.controller.isCheck()) {
      soundEngine.playCheckAlarm();
    }

    // Trigger CPU turn if applicable
    if (this.mode === 'cpu' && this.controller.turn() === 'b') {
      await this.runCpuTurn();
    }
  }

  private async runCpuTurn(): Promise<void> {
    if (!this.controller || !this.boardScene) return;
    const session = this.matchSessionId;
    this.isCpuThinking = true;
    this.updateTopAndSideHud();

    await new Promise((r) => setTimeout(r, 420));
    if (session !== this.matchSessionId || !this.controller) {
      this.isCpuThinking = false;
      return;
    }

    // Optional smart CPU BONO usage once per match if BONO is enabled
    if (
      this.controller.bonoEnabled &&
      !this.controller.bonoUsed.b &&
      this.controller.moveLog.length >= 6 &&
      Math.random() < 0.35 &&
      this.controller.canUseBono('b')
    ) {
      const cpuTeam = this.controller.blackTeam;
      if (cpuTeam === 'revolucionario') {
        const caps = this.controller.getValidRevBackwardCaptures('b');
        if (caps.length > 0) {
          const pick = caps[0];
          const res = this.controller.executeRevBackwardCapture(
            pick.from,
            pick.to
          );
          if (res && res.kind === 'backward_capture') {
            soundEngine.playBono();
            const benchIdx =
              this.controller.capturedPieces[res.victim.color].length - 1;
            this.updateTopAndSideHud();
            await this.boardScene.animateStandardMove({
              mover: res.attacker,
              moverTypeBeforePromotion: 'p',
              from: res.from,
              to: res.to,
              capturedPiece: res.victim,
              capturedSquare: res.to,
              benchSeatIndex: benchIdx,
            });
            this.isCpuThinking = false;
            if (session === this.matchSessionId) await this.afterTurnAdvance();
            return;
          }
        }
      } else if (cpuTeam === 'pip') {
        const revives = this.controller.getValidPipReviveOptions('b');
        if (revives.length > 0) {
          const res = this.controller.executePipRevive(revives[0].square);
          if (res && res.kind === 'revive_pawn') {
            soundEngine.playBono();
            this.updateTopAndSideHud();
            await this.boardScene.animateBonoRevive(
              res.piece,
              res.to,
              this.controller.capturedPieces.b
            );
            this.isCpuThinking = false;
            if (session === this.matchSessionId) await this.afterTurnAdvance();
            return;
          }
        }
      } else if (cpuTeam === 'gringo') {
        const targets = this.controller.getValidGringoFreezeTargets('b');
        // Prefer freezing Queen/Rook/Knight
        const highVal = targets.find((sq) => {
          const p = this.controller!.pieceBySquare.get(sq);
          return p && (p.type === 'q' || p.type === 'r' || p.type === 'n');
        });
        if (highVal) {
          const res = this.controller.executeGringoFreeze(highVal);
          if (res) {
            soundEngine.playBono();
            this.boardScene.spawnComicBurst(
              this.boardScene.squareToWorld(highVal).add({ x: 0, y: 1.7, z: 0 } as never),
              '🧊 VETO PROMESA',
              '#38bdf8'
            );
            this.refreshBoardHighlights();
          }
        }
      }
    }

    const aiMove = chooseAiMove(
      this.controller.chess.fen(),
      this.difficulty,
      this.controller.getActiveFrozenSquare()
    );
    this.isCpuThinking = false;

    if (!aiMove || session !== this.matchSessionId) return;
    await this.performStandardMove(
      aiMove.from,
      aiMove.to,
      aiMove.promotion || 'q'
    );
  }

  // ==================== BONO INTERACTIVE FLOWS ====================

  private startBonoActivation(): void {
    if (!this.controller || !this.boardScene) return;
    if (this.isCpuThinking || this.boardScene.isAnimating()) return;

    const color = this.controller.turn();
    if (this.mode === 'online' && color !== this.online.myColor) return;
    if (!this.controller.canUseBono(color)) return;

    this.selectedSquare = null;
    const teamId = this.controller.getTeamForColor(color);
    soundEngine.playPop();

    switch (teamId) {
      case 'ppd': {
        const pairs = this.controller.getValidPpdSwapPairs(color);
        const firstSet = Array.from(new Set(pairs.flatMap(([a, b]) => [a, b])));
        this.bonoState = { kind: 'ppd_first', candidates: firstSet };
        this.showBonoBanner(
          '🔀 Voto mixto: toca la primera pieza propia (sin Rey) que deseas intercambiar.'
        );
        break;
      }
      case 'pnp': {
        const moves = this.controller.getValidPnpDoublePawnMoves(color);
        const pawns = moves.map((m) => m.from);
        this.bonoState = { kind: 'pnp_pawn', candidates: pawns };
        this.showBonoBanner(
          '🌴 Voto íntegro: toca el peón propio que avanzará dos casillas.'
        );
        break;
      }
      case 'pip': {
        const opts = this.controller.getValidPipReviveOptions(color);
        const targets = opts.map((o) => o.square);
        this.bonoState = { kind: 'pip_revive', targets };
        this.showBonoBanner(
          '✊ Resistencia: toca la casilla inicial iluminada para que tu peón regrese de la banca.'
        );
        break;
      }
      case 'revolucionario': {
        const caps = this.controller.getValidRevBackwardCaptures(color);
        const pawns = Array.from(new Set(caps.map((c) => c.from)));
        this.bonoState = { kind: 'rev_pawn', candidates: pawns };
        this.showBonoBanner(
          '⚡ Emboscada: toca el peón propio que capturará hacia atrás en diagonal.'
        );
        break;
      }
      case 'gringo': {
        const targets = this.controller.getValidGringoFreezeTargets(color);
        this.bonoState = { kind: 'gringo_freeze', targets };
        this.showBonoBanner(
          '🧊 Veto PROMESA: toca la pieza enemiga que quedará congelada en su próximo turno.'
        );
        break;
      }
      case 'politologos': {
        this.executeAndAnimatePolitologosPrimicia(false);
        return;
      }
    }

    this.refreshBoardHighlights();
  }

  private async executeAndAnimatePpdSwap(
    sqA: Square,
    sqB: Square,
    isRemote: boolean
  ): Promise<void> {
    if (!this.controller || !this.boardScene) return;
    const res = this.controller.executePpdSwap(sqA, sqB);
    if (res && res.kind === 'swap') {
      if (this.mode === 'online' && !isRemote) {
        this.online.send({ type: 'bono_ppd_swap', sqA, sqB });
      }
      soundEngine.playBono();
      this.updateTopAndSideHud();
      await this.boardScene.animateBonoSwap(res.pieceA, sqA, res.pieceB, sqB);
      await this.afterTurnAdvance();
    }
  }

  private async executeAndAnimatePnpDoublePawn(
    from: Square,
    to: Square,
    promo: PieceSymbol,
    isRemote: boolean
  ): Promise<void> {
    if (!this.controller || !this.boardScene) return;
    const res = this.controller.executePnpDoublePawn(from, to, promo);
    if (res && res.kind === 'double_pawn') {
      if (this.mode === 'online' && !isRemote) {
        this.online.send({
          type: 'bono_pnp_double_pawn',
          from,
          to,
          promotion: promo,
        });
      }
      soundEngine.playBono();
      this.updateTopAndSideHud();
      await this.boardScene.animateStandardMove({
        mover: res.piece,
        moverTypeBeforePromotion: 'p',
        from,
        to,
        promotedTo: res.promotedTo,
      });
      await this.afterTurnAdvance();
    }
  }

  private async executeAndAnimatePipRevive(
    targetSquare: Square,
    isRemote: boolean
  ): Promise<void> {
    if (!this.controller || !this.boardScene) return;
    const color = this.controller.turn();
    const res = this.controller.executePipRevive(targetSquare);
    if (res && res.kind === 'revive_pawn') {
      if (this.mode === 'online' && !isRemote) {
        this.online.send({ type: 'bono_pip_revive', targetSquare });
      }
      soundEngine.playBono();
      this.updateTopAndSideHud();
      await this.boardScene.animateBonoRevive(
        res.piece,
        res.to,
        this.controller.capturedPieces[color]
      );
      await this.afterTurnAdvance();
    }
  }

  private async executeAndAnimateRevCapture(
    from: Square,
    to: Square,
    isRemote: boolean
  ): Promise<void> {
    if (!this.controller || !this.boardScene) return;
    const res = this.controller.executeRevBackwardCapture(from, to);
    if (res && res.kind === 'backward_capture') {
      if (this.mode === 'online' && !isRemote) {
        this.online.send({ type: 'bono_rev_capture', from, to });
      }
      soundEngine.playBono();
      const benchIdx =
        this.controller.capturedPieces[res.victim.color].length - 1;
      this.updateTopAndSideHud();
      await this.boardScene.animateStandardMove({
        mover: res.attacker,
        moverTypeBeforePromotion: 'p',
        from,
        to,
        capturedPiece: res.victim,
        capturedSquare: to,
        benchSeatIndex: benchIdx,
      });
      await this.afterTurnAdvance();
    }
  }

  private executeAndAnimateGringoFreeze(
    targetSquare: Square,
    isRemote: boolean
  ): void {
    if (!this.controller || !this.boardScene) return;
    const res = this.controller.executeGringoFreeze(targetSquare);
    if (res && res.kind === 'freeze') {
      if (this.mode === 'online' && !isRemote) {
        this.online.send({ type: 'bono_gringo_freeze', targetSquare });
      }
      soundEngine.playBono();
      this.boardScene.spawnComicBurst(
        this.boardScene
          .squareToWorld(targetSquare)
          .add({ x: 0, y: 1.75, z: 0 } as never),
        '🧊 ¡PROMESA!',
        '#38bdf8'
      );
      this.refreshBoardHighlights();
      this.updateTopAndSideHud();
    }
  }

  private executeAndAnimatePolitologosPrimicia(isRemote: boolean): void {
    if (!this.controller || !this.boardScene) return;
    const res = this.controller.executePolitologosPrimicia();
    if (res && res.kind === 'primicia') {
      if (this.mode === 'online' && !isRemote) {
        this.online.send({ type: 'bono_politologos_primicia' });
      }
      soundEngine.playBono();
      const banner = document.getElementById('primicia-banner')!;
      if (isRemote) {
        // Keep secret move hidden from opponent while informing them Primicia was aired
        this.controller.primiciaSuggestion = null;
        document.getElementById('primicia-text')!.textContent =
          '¡Tu rival de Los Politólogos acaba de activar su PRIMICIA en vivo!';
      } else {
        document.getElementById(
          'primicia-text'
        )!.textContent = `El panel recomienda mover a ${res.piece.personName} de ${res.from.toUpperCase()} a ${res.to.toUpperCase()} (${res.san}).`;
      }
      banner.classList.remove('hidden');
      this.refreshBoardHighlights();
      this.updateTopAndSideHud();
    }
  }

  private showBonoBanner(msg: string): void {
    document.getElementById('bono-helper-text')!.textContent = msg;
    document.getElementById('bono-helper-banner')!.classList.remove('hidden');
  }

  private cancelBonoInteractive(): void {
    this.bonoState = null;
    document.getElementById('bono-helper-banner')!.classList.add('hidden');
    this.refreshBoardHighlights();
  }

  private async handleBonoSquareClick(sq: Square): Promise<void> {
    if (!this.controller || !this.boardScene || !this.bonoState) return;
    const color = this.controller.turn();

    switch (this.bonoState.kind) {
      case 'ppd_first': {
        if (!this.bonoState.candidates.includes(sq)) return;
        const pairs = this.controller.getValidPpdSwapPairs(color);
        const partners = pairs
          .filter(([a, b]) => a === sq || b === sq)
          .map(([a, b]) => (a === sq ? b : a));
        this.selectedSquare = sq;
        this.bonoState = { kind: 'ppd_second', firstSq: sq, targets: partners };
        soundEngine.playPop();
        this.showBonoBanner(
          '🔀 Voto mixto: ahora toca la segunda pieza propia para intercambiar posiciones.'
        );
        this.refreshBoardHighlights();
        break;
      }

      case 'ppd_second': {
        if (sq === this.bonoState.firstSq) {
          this.cancelBonoInteractive();
          return;
        }
        if (!this.bonoState.targets.includes(sq)) return;
        const firstSq = this.bonoState.firstSq;
        this.selectedSquare = null;
        this.cancelBonoInteractive();
        await this.executeAndAnimatePpdSwap(firstSq, sq, false);
        break;
      }

      case 'pnp_pawn': {
        if (!this.bonoState.candidates.includes(sq)) return;
        const moveOpt = this.controller
          .getValidPnpDoublePawnMoves(color)
          .find((m) => m.from === sq);
        if (!moveOpt) return;
        this.selectedSquare = sq;
        this.bonoState = {
          kind: 'pnp_target',
          from: moveOpt.from,
          to: moveOpt.to,
          needsPromotion: moveOpt.needsPromotion,
        };
        soundEngine.playPop();
        this.showBonoBanner(
          `🌴 Voto íntegro: toca la casilla ${moveOpt.to.toUpperCase()} para avanzar dos pasos.`
        );
        this.refreshBoardHighlights();
        break;
      }

      case 'pnp_target': {
        if (sq !== this.bonoState.to) return;
        const { from, to, needsPromotion } = this.bonoState;
        this.selectedSquare = null;
        this.cancelBonoInteractive();
        let promo: PieceSymbol = 'q';
        if (needsPromotion) {
          promo = await this.promptPromotionChoice(
            this.controller.getTeamForColor(color)
          );
        }
        await this.executeAndAnimatePnpDoublePawn(from, to, promo, false);
        break;
      }

      case 'pip_revive': {
        if (!this.bonoState.targets.includes(sq)) return;
        this.cancelBonoInteractive();
        await this.executeAndAnimatePipRevive(sq, false);
        break;
      }

      case 'rev_pawn': {
        if (!this.bonoState.candidates.includes(sq)) return;
        const targets = this.controller
          .getValidRevBackwardCaptures(color)
          .filter((c) => c.from === sq)
          .map((c) => c.to);
        this.selectedSquare = sq;
        this.bonoState = { kind: 'rev_target', from: sq, targets };
        soundEngine.playPop();
        this.showBonoBanner(
          '⚡ Emboscada: toca la víctima enemiga detrás de tu peón.'
        );
        this.refreshBoardHighlights();
        break;
      }

      case 'rev_target': {
        if (!this.bonoState.targets.includes(sq)) return;
        const from = this.bonoState.from;
        this.selectedSquare = null;
        this.cancelBonoInteractive();
        await this.executeAndAnimateRevCapture(from, sq, false);
        break;
      }

      case 'gringo_freeze': {
        if (!this.bonoState.targets.includes(sq)) return;
        this.cancelBonoInteractive();
        this.executeAndAnimateGringoFreeze(sq, false);
        break;
      }
    }
  }

  // ==================== HUD & STATE SYNC ====================

  private syncFullBoardAndHud(): void {
    if (!this.controller || !this.boardScene) return;
    const checkSq = this.controller.isCheck()
      ? this.controller.getKingSquare(this.controller.turn())
      : null;

    this.boardScene.syncFullState({
      pieceBySquare: this.controller.pieceBySquare,
      capturedW: this.controller.capturedPieces.w,
      capturedB: this.controller.capturedPieces.b,
      sameTeamsMirror: this.controller.whiteTeam === this.controller.blackTeam,
      frozenSquare: this.controller.frozenPiece?.square ?? null,
      checkKingSquare: checkSq,
    });

    this.syncCheckState();
    this.refreshBoardHighlights();
    this.updateTopAndSideHud();
    this.renderInspector();
  }

  private syncCheckState(): void {
    if (!this.controller || !this.boardScene) return;
    if (this.controller.isCheck()) {
      const kSq = this.controller.getKingSquare(this.controller.turn());
      const king = kSq ? this.controller.pieceBySquare.get(kSq) : null;
      this.boardScene.setCheckKing(king ? king.uid : null);
    } else {
      this.boardScene.setCheckKing(null);
    }
  }

  private refreshBoardHighlights(): void {
    if (!this.controller || !this.boardScene) return;

    const legalMoves =
      this.selectedSquare && !this.bonoState
        ? this.controller.getLegalMovesFrom(this.selectedSquare).map((m) => ({
            to: m.to,
            isCapture: m.isCapture() || m.isEnPassant(),
          }))
        : [];

    // Deduplicate promotion target squares
    const seen = new Set<Square>();
    const uniqueMoves = legalMoves.filter((m) => {
      if (seen.has(m.to)) return false;
      seen.add(m.to);
      return true;
    });

    let bonoTargets: Square[] = [];
    if (this.bonoState) {
      if ('candidates' in this.bonoState) {
        bonoTargets = this.bonoState.candidates;
      } else if ('targets' in this.bonoState) {
        bonoTargets = this.bonoState.targets;
      } else if (this.bonoState.kind === 'pnp_target') {
        bonoTargets = [this.bonoState.to];
      }
    }

    const checkSq = this.controller.isCheck()
      ? this.controller.getKingSquare(this.controller.turn())
      : null;

    this.boardScene.updateHighlights({
      selectedSquare: this.selectedSquare,
      legalMoves: uniqueMoves,
      lastMove: this.controller.lastMove,
      checkSquare: checkSq,
      bonoTargets,
      primiciaSquares: this.controller.primiciaSuggestion
        ? {
            from: this.controller.primiciaSuggestion.from,
            to: this.controller.primiciaSuggestion.to,
          }
        : null,
      frozenSquare: this.controller.frozenPiece?.square ?? null,
    });
  }

  private updateTopAndSideHud(): void {
    if (!this.controller) return;

    const turn = this.controller.turn();
    const activeTeam = TEAMS[this.controller.getTeamForColor(turn)];
    const turnPill = document.getElementById('turn-indicator')!;
    const sideText =
      this.mode === 'cpu'
        ? turn === 'w'
          ? 'Tu turno'
          : 'Pensando CPU…'
        : this.mode === 'online'
          ? turn === this.online.myColor
            ? '🟢 Tu turno'
            : '⏳ Turno del rival'
          : turn === 'w'
            ? 'Equipo 1'
            : 'Equipo 2';
    turnPill.textContent = `${sideText}: ${activeTeam.name} (${activeTeam.nickname})`;
    turnPill.style.borderColor = activeTeam.primaryColor;

    document
      .getElementById('check-alert')!
      .classList.toggle(
        'hidden',
        !this.controller.isCheck() || this.controller.isGameOver()
      );

    const undoBtn = document.getElementById('undo-btn') as HTMLButtonElement;
    undoBtn.disabled = !this.controller.canUndo() || this.isCpuThinking;

    // BONO Panel
    const bonoPanel = document.getElementById('bono-action-panel')!;
    if (!this.controller.bonoEnabled) {
      bonoPanel.classList.add('hidden');
    } else {
      bonoPanel.classList.remove('hidden');
      const hudColor: Color =
        this.mode === 'online'
          ? this.online.myColor
          : this.mode === 'cpu'
            ? 'w'
            : turn;
      const bTeam = TEAMS[this.controller.getTeamForColor(hudColor)];
      const used = this.controller.bonoUsed[hudColor];
      const canAct =
        !used &&
        turn === hudColor &&
        !this.isCpuThinking &&
        this.controller.canUseBono(hudColor);

      const body = document.getElementById('bono-panel-body')!;
      body.innerHTML = `
        <button
          type="button"
          id="activate-bono-btn"
          class="bono-activate-btn"
          ${canAct ? '' : 'disabled'}
        >
          ${
            used
              ? `${bTeam.bono.badge} ${bTeam.bono.name} — USADO ✓`
              : `${bTeam.bono.badge} Usar ${bTeam.bono.name} (${bTeam.name})`
          }
        </button>
        <p class="bono-desc-small">${bTeam.bono.shortDesc}</p>
      `;
      document
        .getElementById('activate-bono-btn')
        ?.addEventListener('click', () => this.startBonoActivation());
    }

    // Captured Benches HUD
    const tW = TEAMS[this.controller.whiteTeam];
    const tB = TEAMS[this.controller.blackTeam];
    document.getElementById(
      'bench-black-label'
    )!.textContent = `Golpeados de ${tB.name} (${this.controller.capturedPieces.b.length}):`;
    document.getElementById(
      'bench-white-label'
    )!.textContent = `Golpeados de ${tW.name} (${this.controller.capturedPieces.w.length}):`;

    const renderBenchChips = (
      containerId: string,
      list: ActivePieceInstance[]
    ) => {
      const el = document.getElementById(containerId)!;
      if (list.length === 0) {
        el.innerHTML = `<span style="font-size:0.73rem;color:#64748b">Nadie en la banca todavía</span>`;
        return;
      }
      el.innerHTML = list
        .map(
          (p, i) => `
          <div
            class="bench-chip"
            data-bcolor="${p.color}"
            data-bidx="${i}"
            title="${p.personName} (${p.rankLabel}) — ${p.injuryTag ?? 'Golpeado'}"
          >
            <span class="bench-stars">⭐💫</span>
            <img src="${p.frontImg}" alt="${p.personName}" />
            <span class="bench-bruise">🤕</span>
          </div>
        `
        )
        .join('');

      el.querySelectorAll<HTMLElement>('.bench-chip').forEach((chip) => {
        chip.addEventListener('mouseenter', () => {
          const c = chip.dataset.bcolor as Color;
          const idx = Number(chip.dataset.bidx);
          this.hoveredPiece = this.controller?.capturedPieces[c][idx] ?? null;
          this.renderInspector();
        });
        chip.addEventListener('click', () => {
          const c = chip.dataset.bcolor as Color;
          const idx = Number(chip.dataset.bidx);
          this.hoveredPiece = this.controller?.capturedPieces[c][idx] ?? null;
          this.renderInspector();
        });
      });
    };

    renderBenchChips('bench-black-list', this.controller.capturedPieces.b);
    renderBenchChips('bench-white-list', this.controller.capturedPieces.w);

    // Move History
    const histEl = document.getElementById('move-history-list')!;
    histEl.innerHTML = this.controller.moveLog
      .map(
        (m) =>
          `<li class="${m.isBono ? 'bono-log' : ''}"><strong>${m.san}</strong> — ${m.description}</li>`
      )
      .join('');
    histEl.scrollTop = histEl.scrollHeight;
  }

  private renderInspector(): void {
    const el = document.getElementById('piece-inspector')!;
    const target =
      this.hoveredPiece ??
      (this.selectedSquare
        ? this.controller?.pieceBySquare.get(this.selectedSquare) ?? null
        : null);

    if (!target) {
      el.innerHTML = `
        <div class="inspector-placeholder">
          Toca o pasa el cursor sobre cualquier político en el tablero (o en la
          banca de golpeados) para ver su ficha.
        </div>
      `;
      return;
    }

    const team = TEAMS[target.teamId];
    const isFrozen =
      target.currentSquare &&
      this.controller?.frozenPiece?.square === target.currentSquare;

    el.innerHTML = `
      <div class="inspector-card">
        <div class="inspector-figure">
          <img src="${target.frontImg}" alt="${target.personName}" />
        </div>
        <div class="inspector-meta">
          <span class="inspector-rank-pill" style="background:${team.primaryColor}">
            ${PIECE_UNICODE_BY_TYPE[target.type]} ${target.rankLabel} • ${team.name}
          </span>
          <h3>${target.personName}</h3>
          <p class="inspector-role">${target.roleTitle}</p>
          ${
            target.currentSquare === null
              ? `<div class="inspector-injury">${target.injuryTag ?? '🤕 En la banca viendo estrellitas'}</div>`
              : isFrozen
                ? `<div class="inspector-injury" style="color:#7dd3fc">🧊 Congelado por Veto PROMESA</div>`
                : ''
          }
        </div>
      </div>
    `;
  }

  /**
   * Plays the centered Queen Checkmate video from JaqueMate/INDICE.md if available
   * for this matchup, then fades back to the 3D chessboard so the pieces celebrate!
   * Returns true if a video actually loaded and played.
   */
  private async playQueenCheckmateVideoIfAvailable(
    winnerTeamId: TeamId,
    loserTeamId: TeamId,
    session: number,
    mater: 'dama' | 'torre1' | 'torre2' = 'dama'
  ): Promise<boolean> {
    const videoUrl =
      mater === 'dama'
        ? getQueenCheckmateVideoUrl(winnerTeamId, loserTeamId)
        : getRookCheckmateVideoUrl(mater, winnerTeamId, loserTeamId);
    if (!videoUrl) return false;

    const winTeam = TEAMS[winnerTeamId];
    const loseTeam = TEAMS[loserTeamId];
    const materEntry =
      mater === 'dama'
        ? winTeam.roster.find((r) => r.type === 'q')!
        : winTeam.roster.find((r) => r.slotId === mater) ??
          winTeam.roster.find((r) => r.type === 'r')!;
    const loserKing = loseTeam.roster.find((r) => r.type === 'k')!;

    const card = document.getElementById('queen-mate-card')!;
    const matchupEl = document.getElementById('queen-mate-matchup')!;
    const kickerEl = card.querySelector('.queen-mate-kicker');
    if (kickerEl) {
      kickerEl.textContent =
        mater === 'dama'
          ? '👑 ¡JAQUE MATE DE LA DAMA!'
          : mater === 'torre1'
            ? '🚂 ¡JAQUE MATE DE LA TORRE!'
            : '🚜 ¡JAQUE MATE DE LA TORRE!';
    }
    card.style.setProperty('--winner-color', winTeam.primaryColor);
    matchupEl.textContent = `${materEntry.personName} (${winTeam.name}) ⚔️ ${loserKing.personName} (${loseTeam.name})`;

    const video = this.queenMateVideo;
    video.pause();
    video.muted = soundEngine.isMuted();
    video.src = videoUrl;
    video.load();

    // Wait for first frame (`loadeddata`) before revealing overlay so missing `⏳` videos never flash!
    const loaded = await new Promise<boolean>((resolve) => {
      let done = false;
      const finish = (ok: boolean) => {
        if (done) return;
        done = true;
        clearTimeout(loadTimer);
        video.removeEventListener('loadeddata', onLoaded);
        video.removeEventListener('error', onError);
        resolve(ok);
      };
      const onLoaded = () => finish(true);
      const onError = () => finish(false);
      const loadTimer = window.setTimeout(() => finish(false), 2200);
      video.addEventListener('loadeddata', onLoaded, { once: true });
      video.addEventListener('error', onError, { once: true });
    });

    if (!loaded || session !== this.matchSessionId) {
      return false;
    }

    this.isQueenMateVideoPlaying = true;
    this.queenMateOverlay.classList.remove('hidden', 'queen-mate-fading');

    const skipPromise = new Promise<void>((resolve) => {
      this.queenMateSkipResolver = resolve;
    });

    const playPromise = new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(safetyTimer);
        video.removeEventListener('ended', finish);
        video.removeEventListener('error', finish);
        resolve();
      };
      const maxDurationMs =
        Number.isFinite(video.duration) && video.duration > 0
          ? Math.ceil(video.duration * 1000) + 4500
          : 16000;
      const safetyTimer = window.setTimeout(finish, maxDurationMs);
      video.addEventListener('ended', finish, { once: true });
      video.addEventListener('error', finish, { once: true });

      try {
        video.currentTime = 0;
      } catch {
        // Ignore seek error
      }
      const attempt = video.play();
      if (attempt !== undefined) {
        attempt.catch(() => {
          video.muted = true;
          video.play().catch(finish);
        });
      }
    });

    await Promise.race([playPromise, skipPromise]);
    if (session !== this.matchSessionId) return true;

    this.queenMateSkipResolver = null;
    video.pause();
    this.queenMateOverlay.classList.add('queen-mate-fading');
    await new Promise<void>((r) => setTimeout(r, 260));

    if (session !== this.matchSessionId) return true;
    this.queenMateOverlay.classList.add('hidden');
    this.queenMateOverlay.classList.remove('queen-mate-fading');
    this.isQueenMateVideoPlaying = false;
    return true;
  }

  private skipQueenMateVideo(): void {
    if (!this.isQueenMateVideoPlaying) return;
    if (this.queenMateSkipResolver) {
      this.queenMateSkipResolver();
      this.queenMateSkipResolver = null;
    }
  }

  private stopQueenMateVideo(): void {
    this.isQueenMateVideoPlaying = false;
    this.queenMateSkipResolver = null;
    this.queenMateVideo.pause();
    this.queenMateOverlay.classList.add('hidden');
    this.queenMateOverlay.classList.remove('queen-mate-fading');
  }

  private async replayQueenMateFromNewspaper(): Promise<void> {
    if (!this.lastQueenMateTeams || this.isQueenMateVideoPlaying) return;
    const session = this.matchSessionId;
    const { winnerTeamId, loserTeamId, mater } = this.lastQueenMateTeams;

    this.isReplayingFromNewspaper = true;
    document.getElementById('reopen-gameover-btn')!.classList.add('hidden');
    if (this.gameoverModal.open) {
      this.gameoverModal.close();
    }

    await this.playQueenCheckmateVideoIfAvailable(
      winnerTeamId,
      loserTeamId,
      session,
      mater
    );

    this.isReplayingFromNewspaper = false;
    if (
      session === this.matchSessionId &&
      this.controller?.isGameOver() &&
      !this.gameScreen.classList.contains('hidden') &&
      !this.gameoverModal.open
    ) {
      this.gameoverModal.showModal();
    }
  }

  private async showGameOverModal(): Promise<void> {
    if (!this.controller || !this.boardScene) return;
    const session = this.matchSessionId;

    const headlineEl = document.getElementById('gameover-title')!;
    const subEl = document.getElementById('gameover-subheadline')!;
    const heroesEl = document.getElementById('gameover-heroes')!;
    const summaryEl = document.getElementById('gameover-summary')!;
    const replayBtn = document.getElementById('replay-queen-mate-btn')!;
    document.getElementById('reopen-gameover-btn')!.classList.add('hidden');
    replayBtn.classList.add('hidden');
    this.lastQueenMateTeams = null;

    let playedQueenMateVideo = false;

    if (this.controller.isCheckmate() || this.controller.resignedColor) {
      const loserColor: Color =
        this.controller.resignedColor ?? this.controller.turn();
      const winnerColor: Color = loserColor === 'w' ? 'b' : 'w';
      const winTeamId = this.controller.getTeamForColor(winnerColor);
      const loseTeamId = this.controller.getTeamForColor(loserColor);
      const winTeam = TEAMS[winTeamId];
      const loseTeam = TEAMS[loseTeamId];

      // 1. If the Queen (Dama) or a Rook (Torre 1 / Torre 2) delivered Checkmate,
      //    play the centered JaqueMate video first!
      const mater: 'dama' | 'torre1' | 'torre2' | null =
        !this.controller.isCheckmate()
          ? null
          : this.controller.didQueenDeliverCheckmate()
            ? 'dama'
            : this.controller.getRookCheckmateSlot();
      if (mater) {
        playedQueenMateVideo = await this.playQueenCheckmateVideoIfAvailable(
          winTeamId,
          loseTeamId,
          session,
          mater
        );
        if (
          session !== this.matchSessionId ||
          !this.controller ||
          !this.boardScene
        ) {
          return;
        }
        if (playedQueenMateVideo) {
          this.lastQueenMateTeams = {
            winnerTeamId: winTeamId,
            loserTeamId: loseTeamId,
            mater,
          };
          replayBtn.classList.remove('hidden');
        }
      }

      const king = winTeam.roster.find((r) => r.type === 'k')!;
      const queen = winTeam.roster.find((r) => r.type === 'q')!;

      const loserKingSq = this.controller.getKingSquare(loserColor);
      const loserKing = loserKingSq
        ? this.controller.pieceBySquare.get(loserKingSq)
        : null;

      // 2. Return to the 3D chessboard with the winning pieces celebrating & confetti flying!
      this.boardScene.triggerCheckmateVisuals(
        winnerColor,
        loserKing ? loserKing.uid : null
      );
      soundEngine.playCheckmate();
      this.confetti.burst(
        [winTeam.primaryColor, winTeam.accentColor, '#fde047', '#ffffff'],
        160
      );

      headlineEl.textContent = this.controller.isCheckmate()
        ? '¡JAQUE MATE!'
        : '¡CONCESIÓN ELECTORAL!';
      subEl.textContent = `¡${winTeam.nickname} (${winTeam.name}) barren en el tablero contra ${loseTeam.name}!`;
      heroesEl.innerHTML = `
        <img src="${king.frontImg}" alt="${king.personName}" />
        <img src="${queen.frontImg}" alt="${queen.personName}" />
      `;
      summaryEl.textContent = this.controller.isCheckmate()
        ? `Con ${this.controller.moveLog.length} jugadas registradas, ${king.personName} y ${queen.personName} cantan victoria mientras la oposición termina en la banca viendo estrellitas.`
        : `${loseTeam.nickname} tiraron la toalla antes del conteo final. Victoria oficial para ${winTeam.nickname}.`;
    } else {
      // Tablas
      const wKingSq = this.controller.getKingSquare('w');
      const bKingSq = this.controller.getKingSquare('b');
      this.boardScene.triggerDrawVisuals(
        wKingSq ? this.controller.pieceBySquare.get(wKingSq)?.uid ?? null : null,
        bKingSq ? this.controller.pieceBySquare.get(bKingSq)?.uid ?? null : null
      );
      soundEngine.playDraw();

      const t1 = TEAMS[this.controller.whiteTeam];
      const t2 = TEAMS[this.controller.blackTeam];
      const k1 = t1.roster.find((r) => r.type === 'k')!;
      const k2 = t2.roster.find((r) => r.type === 'k')!;

      headlineEl.textContent = '¡TABLAS!';
      subEl.textContent = 'Tranque en el Capitolio: ambos Reyes se dan la mano de mala gana.';
      heroesEl.innerHTML = `
        <img src="${k1.frontImg}" alt="${k1.personName}" />
        <img src="${k2.frontImg}" alt="${k2.personName}" />
      `;
      summaryEl.textContent = this.controller.getDrawReason();
    }

    const rematchBtn = document.getElementById(
      'rematch-btn'
    ) as HTMLButtonElement;
    rematchBtn.disabled = false;
    if (this.mode === 'online') {
      rematchBtn.textContent =
        this.online.role === 'host'
          ? this.guestRequestedRematch
            ? '🔄 ¡Tu rival pide Revancha! Arrancar'
            : '🔄 Jugar Revancha Online'
          : '🔄 Pedir Revancha';
    } else {
      rematchBtn.textContent = '🔄 Jugar Revancha';
    }

    const modalDelayMs = playedQueenMateVideo ? 2800 : 1200;
    setTimeout(() => {
      if (
        session === this.matchSessionId &&
        !this.gameoverModal.open &&
        this.controller?.isGameOver()
      ) {
        this.gameoverModal.showModal();
      }
    }, modalDelayMs);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new JaqueEnPrApp();
});
