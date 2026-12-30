import './style.css';
import type { Color, PieceSymbol, Square } from 'chess.js';
import { soundEngine } from './audio/soundEngine';
import { PIECE_UNICODE_BY_TYPE, TEAM_ORDER, TEAMS } from './data/teams';
import { chooseAiMove } from './game/aiEngine';
import { ChessController } from './game/chessController';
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
  private controller: ChessController | null = null;
  private boardScene: BoardScene | null = null;
  private confetti: ConfettiOverlay;
  private selectedSquare: Square | null = null;
  private hoveredPiece: ActivePieceInstance | null = null;
  private bonoState: BonoInteractiveState = null;
  private isCpuThinking = false;
  private isIntroPlaying = false;
  private introSkipResolver: (() => void) | null = null;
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
    this.populateBonoModal();
    this.bindSetupControls();
    this.bindGameControls();
    this.renderSetupTeams();
    this.updateMuteButton();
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

  private bindSetupControls(): void {
    const modeCpuBtn = document.getElementById('mode-cpu-btn')!;
    const modePvpBtn = document.getElementById('mode-pvp-btn')!;
    const diffCard = document.getElementById('difficulty-card')!;
    const diffSelect = document.getElementById(
      'difficulty-select'
    ) as HTMLSelectElement;
    const team2Heading = document.getElementById('team2-heading-text')!;
    const bonoSwitch = document.getElementById(
      'bono-switch'
    ) as HTMLInputElement;
    const bonoCaption = document.getElementById('bono-status-caption')!;
    const bonoInfoBtn = document.getElementById('bono-info-btn')!;
    const startBtn = document.getElementById('start-match-btn')!;

    // Ensure BONO starts OFF by default
    bonoSwitch.checked = false;
    this.bonoEnabled = false;

    const updateModeUi = () => {
      modeCpuBtn.classList.toggle('active', this.mode === 'cpu');
      modePvpBtn.classList.toggle('active', this.mode === 'pvp');
      diffCard.classList.toggle('hidden', this.mode !== 'cpu');
      team2Heading.textContent =
        this.mode === 'cpu'
          ? 'Equipo 2 (Computadora — Negras)'
          : 'Equipo 2 (Jugador 2 — Negras)';
      this.updateMatchupPreview();
    };

    modeCpuBtn.addEventListener('click', () => {
      this.mode = 'cpu';
      soundEngine.playPop();
      updateModeUi();
    });

    modePvpBtn.addEventListener('click', () => {
      this.mode = 'pvp';
      soundEngine.playPop();
      updateModeUi();
    });

    diffSelect.addEventListener('change', () => {
      this.difficulty = diffSelect.value as AiDifficulty;
    });

    bonoSwitch.addEventListener('change', () => {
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
      this.updateMatchupPreview();
    });

    bonoInfoBtn.addEventListener('click', () => {
      if (!this.bonoModal.open) {
        this.bonoModal.showModal();
      }
    });

    startBtn.addEventListener('click', () => {
      soundEngine.playBono();
      this.startNewMatch();
    });
  }

  private renderSetupTeams(): void {
    const renderGrid = (
      containerId: string,
      selectedId: TeamId,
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
          const picked = btn.dataset.team as TeamId;
          soundEngine.playPop();
          onPick(picked);
        });
      });
    };

    renderGrid('team1-grid', this.whiteTeam, (id) => {
      this.whiteTeam = id;
      this.renderSetupTeams();
    });

    renderGrid('team2-grid', this.blackTeam, (id) => {
      this.blackTeam = id;
      this.renderSetupTeams();
    });

    this.updateMatchupPreview();
  }

  private updateMatchupPreview(): void {
    const el = document.getElementById('matchup-preview')!;
    const t1 = TEAMS[this.whiteTeam];
    const t2 = TEAMS[this.blackTeam];
    const modeLabel =
      this.mode === 'cpu' ? 'Contra Computadora' : '2 Jugadores';
    const bonoLabel = this.bonoEnabled ? '⚡ Con BONO' : '♟️ Ajedrez puro';
    el.innerHTML = `${t1.name} (${t1.nickname}) <span style="color:#fbbf24">VS</span> ${t2.name} (${t2.nickname}) • <span style="color:#94a3b8">${modeLabel} • ${bonoLabel}</span>`;
  }

  // ==================== MATCH LIFECYCLE ====================

  private startNewMatch(): void {
    this.matchSessionId++;
    const session = this.matchSessionId;
    this.stopIntroVideos();
    this.confetti.stop();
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

    this.boardScene.setCameraPreset('white');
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

    stage1.classList.remove('is-waiting', 'is-presented');
    stage1.classList.add('is-presenting');
    stage2.classList.remove('is-presenting', 'is-presented');
    stage2.classList.add('is-waiting');
    contraRow.classList.remove('contra-flash');

    this.isIntroPlaying = true;
    this.introScreen.classList.remove('hidden', 'intro-fading-out');

    const muted = soundEngine.isMuted();
    this.introVideo1.muted = muted;
    this.introVideo2.muted = muted;
    this.introVideo1.src = t1.introVideo;
    this.introVideo2.src = t2.introVideo;
    this.introVideo1.load();
    this.introVideo2.load();

    // Render Equipo 2's opening frame while it waits below "CONTRA"
    let video2Started = false;
    const primeVideo2Frame = () => {
      if (!video2Started && this.introVideo2.readyState >= 2) {
        try {
          this.introVideo2.currentTime = 0.05;
        } catch {
          // Ignore seek errors before full buffer
        }
      }
    };
    this.introVideo2.addEventListener('loadeddata', primeVideo2Frame, {
      once: true,
    });

    let skipped = false;
    const skipPromise = new Promise<'skipped'>((resolve) => {
      this.introSkipResolver = () => {
        skipped = true;
        resolve('skipped');
      };
    });

    // 1. Play Equipo 1 (top)
    await Promise.race([
      this.playSingleIntroVideo(this.introVideo1, session),
      skipPromise,
    ]);

    if (session !== this.matchSessionId) return;

    // 2. Highlight "CONTRA" and play Equipo 2 (bottom)
    if (!skipped) {
      stage1.classList.remove('is-presenting');
      stage1.classList.add('is-presented');
      contraRow.classList.add('contra-flash');
      stage2.classList.remove('is-waiting');
      stage2.classList.add('is-presenting');

      video2Started = true;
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

      if (!skipped) {
        stage2.classList.remove('is-presenting');
        stage2.classList.add('is-presented');
        await Promise.race([
          new Promise<void>((r) => setTimeout(r, 480)),
          skipPromise,
        ]);
      }
    }

    if (session !== this.matchSessionId) return;

    // 3. Fade cleanly into the 3D chessboard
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

      const safetyTimer = window.setTimeout(finish, 8500);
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
      if (e.key === 'Escape' && this.isIntroPlaying) {
        this.skipMatchIntro();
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
      const resigningColor: Color = this.mode === 'cpu' ? 'w' : turn;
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
          this.mode === 'cpu' ? 'w' : this.controller.turn();
        this.controller.resign(resigningColor);
        this.showGameOverModal();
      }
    });

    document.getElementById('new-game-btn')!.addEventListener('click', () => {
      this.returnToSetup();
    });

    document.getElementById('rematch-btn')!.addEventListener('click', () => {
      this.startNewMatch();
    });

    document.getElementById('back-setup-btn')!.addEventListener('click', () => {
      this.returnToSetup();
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

  private returnToSetup(): void {
    this.matchSessionId++;
    this.isCpuThinking = false;
    this.stopIntroVideos();
    this.boardScene?.skipCurrentAnimation();
    this.confetti.stop();
    if (this.gameoverModal.open) this.gameoverModal.close();
    this.gameScreen.classList.add('hidden');
    this.setupScreen.classList.remove('hidden');
  }

  private updateMuteButton(): void {
    const muted = soundEngine.isMuted();
    const label = muted ? '🔇 Silencio' : '🔊 Sonido';
    document.getElementById('mute-btn')!.textContent = label;
    document.getElementById('intro-mute-btn')!.textContent = label;
    this.introVideo1.muted = muted;
    this.introVideo2.muted = muted;
  }

  // ==================== BOARD CLICK & MOVE EXECUTION ====================

  private async handleBoardSquareClick(sq: Square): Promise<void> {
    if (!this.controller || !this.boardScene) return;
    if (this.isIntroPlaying) return;
    if (this.controller.isGameOver() || this.isCpuThinking) return;
    if (this.mode === 'cpu' && this.controller.turn() === 'b') return;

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
    promotion: PieceSymbol = 'q'
  ): Promise<void> {
    if (!this.controller || !this.boardScene) return;
    const session = this.matchSessionId;
    const preMover = this.controller.pieceBySquare.get(from);
    if (!preMover) return;
    const typeBefore = preMover.type;

    const outcome = this.controller.executeStandardMove(from, to, promotion);
    if (!outcome) return;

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
      this.showGameOverModal();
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
        const res = this.controller.executePolitologosPrimicia();
        if (res && res.kind === 'primicia') {
          soundEngine.playBono();
          const banner = document.getElementById('primicia-banner')!;
          document.getElementById(
            'primicia-text'
          )!.textContent = `El panel recomienda mover a ${res.piece.personName} de ${res.from.toUpperCase()} a ${res.to.toUpperCase()} (${res.san}).`;
          banner.classList.remove('hidden');
          this.refreshBoardHighlights();
          this.updateTopAndSideHud();
        }
        return;
      }
    }

    this.refreshBoardHighlights();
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
        const res = this.controller.executePpdSwap(firstSq, sq);
        if (res && res.kind === 'swap') {
          soundEngine.playBono();
          this.updateTopAndSideHud();
          await this.boardScene.animateBonoSwap(
            res.pieceA,
            firstSq,
            res.pieceB,
            sq
          );
          await this.afterTurnAdvance();
        }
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
        const res = this.controller.executePnpDoublePawn(from, to, promo);
        if (res && res.kind === 'double_pawn') {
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
        break;
      }

      case 'pip_revive': {
        if (!this.bonoState.targets.includes(sq)) return;
        this.cancelBonoInteractive();
        const res = this.controller.executePipRevive(sq);
        if (res && res.kind === 'revive_pawn') {
          soundEngine.playBono();
          this.updateTopAndSideHud();
          await this.boardScene.animateBonoRevive(
            res.piece,
            res.to,
            this.controller.capturedPieces[color]
          );
          await this.afterTurnAdvance();
        }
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
        const res = this.controller.executeRevBackwardCapture(from, sq);
        if (res && res.kind === 'backward_capture') {
          soundEngine.playBono();
          const benchIdx =
            this.controller.capturedPieces[res.victim.color].length - 1;
          this.updateTopAndSideHud();
          await this.boardScene.animateStandardMove({
            mover: res.attacker,
            moverTypeBeforePromotion: 'p',
            from,
            to: sq,
            capturedPiece: res.victim,
            capturedSquare: sq,
            benchSeatIndex: benchIdx,
          });
          await this.afterTurnAdvance();
        }
        break;
      }

      case 'gringo_freeze': {
        if (!this.bonoState.targets.includes(sq)) return;
        this.cancelBonoInteractive();
        const res = this.controller.executeGringoFreeze(sq);
        if (res && res.kind === 'freeze') {
          soundEngine.playBono();
          this.boardScene.spawnComicBurst(
            this.boardScene.squareToWorld(sq).add({ x: 0, y: 1.75, z: 0 } as never),
            '🧊 ¡PROMESA!',
            '#38bdf8'
          );
          this.refreshBoardHighlights();
          this.updateTopAndSideHud();
        }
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
      const hudColor: Color = this.mode === 'cpu' ? 'w' : turn;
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

  private showGameOverModal(): void {
    if (!this.controller || !this.boardScene) return;

    const headlineEl = document.getElementById('gameover-title')!;
    const subEl = document.getElementById('gameover-subheadline')!;
    const heroesEl = document.getElementById('gameover-heroes')!;
    const summaryEl = document.getElementById('gameover-summary')!;

    if (this.controller.isCheckmate() || this.controller.resignedColor) {
      const loserColor: Color =
        this.controller.resignedColor ?? this.controller.turn();
      const winnerColor: Color = loserColor === 'w' ? 'b' : 'w';
      const winTeam = TEAMS[this.controller.getTeamForColor(winnerColor)];
      const loseTeam = TEAMS[this.controller.getTeamForColor(loserColor)];

      const king = winTeam.roster.find((r) => r.type === 'k')!;
      const queen = winTeam.roster.find((r) => r.type === 'q')!;

      const loserKingSq = this.controller.getKingSquare(loserColor);
      const loserKing = loserKingSq
        ? this.controller.pieceBySquare.get(loserKingSq)
        : null;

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

    setTimeout(() => {
      if (!this.gameoverModal.open && this.controller?.isGameOver()) {
        this.gameoverModal.showModal();
      }
    }, 650);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new JaqueEnPrApp();
});
