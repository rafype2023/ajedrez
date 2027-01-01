import {
  Chess,
  validateFen,
  type Color,
  type Move,
  type PieceSymbol,
  type Square,
} from 'chess.js';
import {
  RANK_LABEL_BY_TYPE,
  TEAMS,
} from '../data/teams.ts';
import type {
  ActivePieceInstance,
  AiDifficulty,
  GameMode,
  MoveRecord,
  TeamId,
} from '../types.ts';
import { computeBestMove } from './aiEngine.ts';

const INJURY_TAGS = [
  '🤕 Chichón monumental',
  '💫 Viendo estrellitas',
  '🧊 Bolsa de hielo',
  '🩹 Curita en la frente',
  '😵‍💫 Mareo electoral',
  '🥊 Ojo morado',
];

export type BonoActionResult =
  | {
      kind: 'swap';
      sqA: Square;
      sqB: Square;
      pieceA: ActivePieceInstance;
      pieceB: ActivePieceInstance;
    }
  | {
      kind: 'double_pawn';
      from: Square;
      to: Square;
      piece: ActivePieceInstance;
      promotedTo?: PieceSymbol;
    }
  | {
      kind: 'revive_pawn';
      to: Square;
      piece: ActivePieceInstance;
    }
  | {
      kind: 'backward_capture';
      from: Square;
      to: Square;
      attacker: ActivePieceInstance;
      victim: ActivePieceInstance;
    }
  | {
      kind: 'freeze';
      square: Square;
      target: ActivePieceInstance;
    }
  | {
      kind: 'primicia';
      from: Square;
      to: Square;
      san: string;
      piece: ActivePieceInstance;
    };

export interface StandardMoveOutcome {
  move: Move;
  mover: ActivePieceInstance;
  capturedPiece?: ActivePieceInstance;
  capturedSquare?: Square;
  rookCastle?: {
    piece: ActivePieceInstance;
    from: Square;
    to: Square;
  };
  promotedTo?: PieceSymbol;
}

interface GameSnapshot {
  fen: string;
  piecesOnBoard: Array<[Square, ActivePieceInstance]>;
  capturedW: ActivePieceInstance[];
  capturedB: ActivePieceInstance[];
  bonoUsed: { w: boolean; b: boolean };
  frozen: { square: Square; lockedColor: Color } | null;
  lastMove: { from: Square; to: Square } | null;
  moveLog: MoveRecord[];
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

export class ChessController {
  public chess: Chess;
  public whiteTeam: TeamId;
  public blackTeam: TeamId;
  public mode: GameMode;
  public difficulty: AiDifficulty;
  public bonoEnabled: boolean;

  public pieceBySquare: Map<Square, ActivePieceInstance> = new Map();
  // Captured pieces belonging to color 'w' or 'b'
  public capturedPieces: { w: ActivePieceInstance[]; b: ActivePieceInstance[] } = {
    w: [],
    b: [],
  };
  public bonoUsed: { w: boolean; b: boolean } = { w: false, b: false };
  public frozenPiece: { square: Square; lockedColor: Color } | null = null;
  public primiciaSuggestion: { from: Square; to: Square; san: string } | null = null;
  public lastMove: { from: Square; to: Square } | null = null;
  public moveLog: MoveRecord[] = [];
  public resignedColor: Color | null = null;

  private snapshots: GameSnapshot[] = [];

  constructor(opts: {
    whiteTeam: TeamId;
    blackTeam: TeamId;
    mode: GameMode;
    difficulty?: AiDifficulty;
    bonoEnabled: boolean;
  }) {
    this.whiteTeam = opts.whiteTeam;
    this.blackTeam = opts.blackTeam;
    this.mode = opts.mode;
    this.difficulty = opts.difficulty ?? 'easy';
    this.bonoEnabled = opts.bonoEnabled;
    this.chess = new Chess();
    this.initRosterPieces();
  }

  private initRosterPieces(): void {
    this.pieceBySquare.clear();
    this.capturedPieces = { w: [], b: [] };
    this.bonoUsed = { w: false, b: false };
    this.frozenPiece = null;
    this.primiciaSuggestion = null;
    this.lastMove = null;
    this.moveLog = [];
    this.resignedColor = null;
    this.snapshots = [];

    const setupSide = (color: Color, teamId: TeamId) => {
      const team = TEAMS[teamId];
      for (const entry of team.roster) {
        const sq = color === 'w' ? entry.whiteStartSquare : entry.blackStartSquare;
        const inst: ActivePieceInstance = {
          uid: `${color}_${teamId}_${entry.slotId}`,
          color,
          teamId,
          type: entry.type,
          originalType: entry.type,
          personName: entry.personName,
          roleTitle: entry.roleTitle,
          rankLabel: entry.rankLabel,
          frontImg: entry.frontImg,
          backImg: entry.backImg,
          modelGlb: entry.modelGlb,
          initialSquare: sq,
          currentSquare: sq,
        };
        this.pieceBySquare.set(sq, inst);
      }
    };

    setupSide('w', this.whiteTeam);
    setupSide('b', this.blackTeam);
  }

  private clonePiece(p: ActivePieceInstance): ActivePieceInstance {
    return { ...p };
  }

  private saveSnapshot(): void {
    this.snapshots.push({
      fen: this.chess.fen(),
      piecesOnBoard: Array.from(this.pieceBySquare.entries()).map(([sq, p]) => [
        sq,
        this.clonePiece(p),
      ]),
      capturedW: this.capturedPieces.w.map((p) => this.clonePiece(p)),
      capturedB: this.capturedPieces.b.map((p) => this.clonePiece(p)),
      bonoUsed: { ...this.bonoUsed },
      frozen: this.frozenPiece ? { ...this.frozenPiece } : null,
      lastMove: this.lastMove ? { ...this.lastMove } : null,
      moveLog: this.moveLog.map((m) => ({ ...m })),
    });
  }

  public canUndo(): boolean {
    if (this.mode !== 'cpu') return false;
    return this.snapshots.length > 0 && !this.isGameOver();
  }

  public undoAgainstCpu(): boolean {
    if (this.mode !== 'cpu' || this.snapshots.length === 0) return false;
    // If it's currently player's turn ('w'), undo CPU's ply + player's ply (up to 2 snapshots)
    let targetSnap = this.snapshots.pop()!;
    if (this.chess.turn() === 'w' && this.snapshots.length > 0) {
      // Check whose turn targetSnap had; we want to return to 'w' turn
      const testChess = new Chess(targetSnap.fen);
      if (testChess.turn() === 'b' && this.snapshots.length > 0) {
        targetSnap = this.snapshots.pop()!;
      }
    }

    this.chess.load(targetSnap.fen);
    this.pieceBySquare = new Map(targetSnap.piecesOnBoard);
    this.capturedPieces = {
      w: targetSnap.capturedW,
      b: targetSnap.capturedB,
    };
    this.bonoUsed = { ...targetSnap.bonoUsed };
    this.frozenPiece = targetSnap.frozen ? { ...targetSnap.frozen } : null;
    this.lastMove = targetSnap.lastMove ? { ...targetSnap.lastMove } : null;
    this.moveLog = targetSnap.moveLog;
    this.primiciaSuggestion = null;
    this.resignedColor = null;
    return true;
  }

  public turn(): Color {
    return this.chess.turn();
  }

  public getTeamForColor(color: Color): TeamId {
    return color === 'w' ? this.whiteTeam : this.blackTeam;
  }

  public getActiveFrozenSquare(): Square | null {
    if (!this.frozenPiece) return null;
    if (this.frozenPiece.lockedColor !== this.chess.turn()) return null;
    // Check if freezing this piece leaves 0 legal moves (e.g. forced check block)
    const allMoves = this.chess.moves({ verbose: true });
    const nonFrozen = allMoves.filter((m) => m.from !== this.frozenPiece!.square);
    if (allMoves.length > 0 && nonFrozen.length === 0) {
      return null;
    }
    return this.frozenPiece.square;
  }

  public getLegalMovesFrom(square: Square): Move[] {
    const activeFrozen = this.getActiveFrozenSquare();
    if (activeFrozen === square) return [];
    return this.chess.moves({ square, verbose: true });
  }

  public needsPromotionSelection(from: Square, to: Square): boolean {
    const moves = this.getLegalMovesFrom(from);
    return moves.some((m) => m.to === to && m.isPromotion());
  }

  public executeStandardMove(
    from: Square,
    to: Square,
    promotion: PieceSymbol = 'q'
  ): StandardMoveOutcome | null {
    const activeFrozen = this.getActiveFrozenSquare();
    if (activeFrozen === from) return null;

    const mover = this.pieceBySquare.get(from);
    if (!mover) return null;

    // Validate before saving snapshot
    const legal = this.chess
      .moves({ square: from, verbose: true })
      .find(
        (m) => m.to === to && (!m.isPromotion() || m.promotion === promotion)
      );
    if (!legal) return null;

    this.saveSnapshot();

    let capturedPiece: ActivePieceInstance | undefined;
    let capturedSquare: Square | undefined;

    if (legal.isEnPassant()) {
      const epRank = mover.color === 'w' ? String(Number(to[1]) - 1) : String(Number(to[1]) + 1);
      capturedSquare = `${to[0]}${epRank}` as Square;
      capturedPiece = this.pieceBySquare.get(capturedSquare);
    } else if (legal.isCapture()) {
      capturedSquare = to;
      capturedPiece = this.pieceBySquare.get(to);
    }

    const move = this.chess.move({
      from,
      to,
      promotion: legal.isPromotion() ? promotion : undefined,
    });

    if (capturedPiece && capturedSquare) {
      this.pieceBySquare.delete(capturedSquare);
      capturedPiece.currentSquare = null;
      capturedPiece.injuryTag =
        INJURY_TAGS[
          (this.capturedPieces.w.length + this.capturedPieces.b.length) %
            INJURY_TAGS.length
        ];
      this.capturedPieces[capturedPiece.color].push(capturedPiece);
    }

    this.pieceBySquare.delete(from);
    mover.currentSquare = to;

    let promotedTo: PieceSymbol | undefined;
    if (move.isPromotion() && move.promotion) {
      promotedTo = move.promotion;
      mover.type = move.promotion;
      mover.rankLabel = RANK_LABEL_BY_TYPE[move.promotion];
      // Update visual appearance to matching roster rank of same team if promoted!
      const teamRoster = TEAMS[mover.teamId].roster;
      const matchingEntry = teamRoster.find((r) => r.type === move.promotion);
      if (matchingEntry) {
        mover.frontImg = matchingEntry.frontImg;
        mover.backImg = matchingEntry.backImg;
        mover.modelGlb = matchingEntry.modelGlb;
      }
    }

    this.pieceBySquare.set(to, mover);

    let rookCastle: StandardMoveOutcome['rookCastle'];
    if (move.isKingsideCastle() || move.isQueensideCastle()) {
      const rank = mover.color === 'w' ? '1' : '8';
      const rookFrom = (move.isKingsideCastle() ? `h${rank}` : `a${rank}`) as Square;
      const rookTo = (move.isKingsideCastle() ? `f${rank}` : `d${rank}`) as Square;
      const rookInst = this.pieceBySquare.get(rookFrom);
      if (rookInst) {
        this.pieceBySquare.delete(rookFrom);
        rookInst.currentSquare = rookTo;
        this.pieceBySquare.set(rookTo, rookInst);
        rookCastle = { piece: rookInst, from: rookFrom, to: rookTo };
      }
    }

    // Clear freeze if the locked side just completed its turn, or if the frozen piece was captured
    if (this.frozenPiece) {
      if (
        this.frozenPiece.lockedColor === move.color ||
        (capturedSquare && this.frozenPiece.square === capturedSquare)
      ) {
        this.frozenPiece = null;
      }
    }

    this.primiciaSuggestion = null;
    this.lastMove = { from, to };
    this.moveLog.push({
      ply: this.moveLog.length + 1,
      color: move.color,
      san: move.san,
      description: capturedPiece
        ? `${mover.personName} captura a ${capturedPiece.personName} (${to})`
        : `${mover.personName} → ${to}`,
    });

    return {
      move,
      mover,
      capturedPiece,
      capturedSquare,
      rookCastle,
      promotedTo,
    };
  }

  // ==================== BONO ABILITIES ====================

  public canUseBono(color: Color = this.chess.turn()): boolean {
    if (!this.bonoEnabled || this.isGameOver()) return false;
    if (this.bonoUsed[color]) return false;
    const teamId = this.getTeamForColor(color);

    switch (teamId) {
      case 'ppd':
        return this.getValidPpdSwapPairs(color).length > 0;
      case 'pnp':
        return this.getValidPnpDoublePawnMoves(color).length > 0;
      case 'pip':
        return this.getValidPipReviveOptions(color).length > 0;
      case 'revolucionario':
        return this.getValidRevBackwardCaptures(color).length > 0;
      case 'gringo':
        return this.getValidGringoFreezeTargets(color).length > 0;
      case 'politologos':
        return true;
    }
  }

  /**
   * Builds and validates a modified FEN after a board mutation, ensuring:
   * 1. Valid FEN according to chess.js
   * 2. Active player's King is NOT left in check
   */
  private buildSafeModifiedFen(
    movingColor: Color,
    mutator: (grid: Array<Array<{ type: PieceSymbol; color: Color } | null>>) => void
  ): string | null {
    const fenParts = this.chess.fen().split(' ');
    const currentCastling = fenParts[2];
    const halfMove = parseInt(fenParts[4], 10) || 0;
    const fullMove = parseInt(fenParts[5], 10) || 1;

    const board = this.chess.board();
    const grid: Array<Array<{ type: PieceSymbol; color: Color } | null>> = board.map(
      (row) => row.map((cell) => (cell ? { type: cell.type, color: cell.color } : null))
    );

    mutator(grid);

    // Ensure no pawns sit on rank 8 (row 0) or rank 1 (row 7)
    for (let f = 0; f < 8; f++) {
      if (grid[0][f]?.type === 'p' || grid[7][f]?.type === 'p') {
        return null;
      }
    }

    // Encode ranks
    const rows: string[] = [];
    for (let r = 0; r < 8; r++) {
      let rowStr = '';
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const cell = grid[r][f];
        if (!cell) {
          empty++;
        } else {
          if (empty > 0) {
            rowStr += String(empty);
            empty = 0;
          }
          rowStr += cell.color === 'w' ? cell.type.toUpperCase() : cell.type;
        }
      }
      if (empty > 0) rowStr += String(empty);
      rows.push(rowStr);
    }

    // Revalidate castling flags
    let castling = '';
    if (
      currentCastling.includes('K') &&
      grid[7][4]?.type === 'k' &&
      grid[7][4]?.color === 'w' &&
      grid[7][7]?.type === 'r' &&
      grid[7][7]?.color === 'w'
    ) {
      castling += 'K';
    }
    if (
      currentCastling.includes('Q') &&
      grid[7][4]?.type === 'k' &&
      grid[7][4]?.color === 'w' &&
      grid[7][0]?.type === 'r' &&
      grid[7][0]?.color === 'w'
    ) {
      castling += 'Q';
    }
    if (
      currentCastling.includes('k') &&
      grid[0][4]?.type === 'k' &&
      grid[0][4]?.color === 'b' &&
      grid[0][7]?.type === 'r' &&
      grid[0][7]?.color === 'b'
    ) {
      castling += 'k';
    }
    if (
      currentCastling.includes('q') &&
      grid[0][4]?.type === 'k' &&
      grid[0][4]?.color === 'b' &&
      grid[0][0]?.type === 'r' &&
      grid[0][0]?.color === 'b'
    ) {
      castling += 'q';
    }
    if (!castling) castling = '-';

    const nextTurn: Color = movingColor === 'w' ? 'b' : 'w';
    const nextFull = movingColor === 'b' ? fullMove + 1 : fullMove;
    const candidateFen = `${rows.join('/')} ${nextTurn} ${castling} - ${halfMove + 1} ${nextFull}`;

    const check = validateFen(candidateFen);
    if (!check.ok) return null;

    try {
      const testChess = new Chess(candidateFen);
      const ownKings = testChess.findPiece({ type: 'k', color: movingColor });
      if (ownKings.length !== 1) return null;
      if (testChess.isAttacked(ownKings[0], nextTurn)) {
        return null; // Illegal: left own King in check!
      }
      return candidateFen;
    } catch {
      return null;
    }
  }

  private sqToGrid(sq: Square): [number, number] {
    const f = sq.charCodeAt(0) - 97;
    const r = 8 - parseInt(sq[1], 10);
    return [r, f];
  }

  // 1. PPD — Voto mixto (swap two own non-King pieces)
  public getValidPpdSwapPairs(color: Color = this.chess.turn()): Array<[Square, Square]> {
    const ownSquares: Square[] = [];
    const activeFrozen = this.getActiveFrozenSquare();
    for (const [sq, p] of this.pieceBySquare.entries()) {
      if (p.color === color && p.type !== 'k' && sq !== activeFrozen) {
        ownSquares.push(sq);
      }
    }
    const pairs: Array<[Square, Square]> = [];
    for (let i = 0; i < ownSquares.length; i++) {
      for (let j = i + 1; j < ownSquares.length; j++) {
        const a = ownSquares[i];
        const b = ownSquares[j];
        const fen = this.buildSafeModifiedFen(color, (grid) => {
          const [ra, fa] = this.sqToGrid(a);
          const [rb, fb] = this.sqToGrid(b);
          const tmp = grid[ra][fa];
          grid[ra][fa] = grid[rb][fb];
          grid[rb][fb] = tmp;
        });
        if (fen) pairs.push([a, b]);
      }
    }
    return pairs;
  }

  public executePpdSwap(sqA: Square, sqB: Square): BonoActionResult | null {
    const color = this.chess.turn();
    if (!this.bonoEnabled || this.bonoUsed[color]) return null;
    const pieceA = this.pieceBySquare.get(sqA);
    const pieceB = this.pieceBySquare.get(sqB);
    if (!pieceA || !pieceB || pieceA.color !== color || pieceB.color !== color) return null;
    if (pieceA.type === 'k' || pieceB.type === 'k' || sqA === sqB) return null;

    const newFen = this.buildSafeModifiedFen(color, (grid) => {
      const [ra, fa] = this.sqToGrid(sqA);
      const [rb, fb] = this.sqToGrid(sqB);
      const tmp = grid[ra][fa];
      grid[ra][fa] = grid[rb][fb];
      grid[rb][fb] = tmp;
    });
    if (!newFen) return null;

    this.saveSnapshot();
    this.chess.load(newFen);
    pieceA.currentSquare = sqB;
    pieceB.currentSquare = sqA;
    this.pieceBySquare.set(sqA, pieceB);
    this.pieceBySquare.set(sqB, pieceA);
    this.bonoUsed[color] = true;
    if (this.frozenPiece?.lockedColor === color) this.frozenPiece = null;
    this.primiciaSuggestion = null;
    this.lastMove = { from: sqA, to: sqB };
    this.moveLog.push({
      ply: this.moveLog.length + 1,
      color,
      san: `BONO(${sqA}⇄${sqB})`,
      description: `Voto mixto: ${pieceA.personName} ⇄ ${pieceB.personName}`,
      isBono: true,
    });

    return { kind: 'swap', sqA, sqB, pieceA, pieceB };
  }

  // 2. PNP — Voto íntegro (pawn advances 2 squares even if already moved)
  public getValidPnpDoublePawnMoves(
    color: Color = this.chess.turn()
  ): Array<{ from: Square; to: Square; needsPromotion: boolean }> {
    const dir = color === 'w' ? 1 : -1;
    const activeFrozen = this.getActiveFrozenSquare();
    const res: Array<{ from: Square; to: Square; needsPromotion: boolean }> = [];

    for (const [sq, p] of this.pieceBySquare.entries()) {
      if (p.color !== color || p.type !== 'p' || sq === activeFrozen) continue;
      const file = sq[0];
      const rank = parseInt(sq[1], 10);
      const midRank = rank + dir;
      const toRank = rank + dir * 2;
      if (toRank < 1 || toRank > 8) continue;
      const midSq = `${file}${midRank}` as Square;
      const toSq = `${file}${toRank}` as Square;
      if (this.pieceBySquare.has(midSq) || this.pieceBySquare.has(toSq)) continue;

      const needsPromotion = toRank === 8 || toRank === 1;
      const fen = this.buildSafeModifiedFen(color, (grid) => {
        const [rf, ff] = this.sqToGrid(sq);
        const [rt, ft] = this.sqToGrid(toSq);
        grid[rf][ff] = null;
        grid[rt][ft] = { type: needsPromotion ? 'q' : 'p', color };
      });
      if (fen) {
        res.push({ from: sq, to: toSq, needsPromotion });
      }
    }
    return res;
  }

  public executePnpDoublePawn(
    from: Square,
    to: Square,
    promotion: PieceSymbol = 'q'
  ): BonoActionResult | null {
    const color = this.chess.turn();
    if (!this.bonoEnabled || this.bonoUsed[color]) return null;
    const piece = this.pieceBySquare.get(from);
    if (!piece || piece.color !== color || piece.type !== 'p') return null;
    const valid = this.getValidPnpDoublePawnMoves(color).find(
      (m) => m.from === from && m.to === to
    );
    if (!valid) return null;

    const finalType: PieceSymbol = valid.needsPromotion ? promotion : 'p';
    const newFen = this.buildSafeModifiedFen(color, (grid) => {
      const [rf, ff] = this.sqToGrid(from);
      const [rt, ft] = this.sqToGrid(to);
      grid[rf][ff] = null;
      grid[rt][ft] = { type: finalType, color };
    });
    if (!newFen) return null;

    this.saveSnapshot();
    this.chess.load(newFen);
    this.pieceBySquare.delete(from);
    piece.currentSquare = to;
    if (valid.needsPromotion) {
      piece.type = finalType;
      piece.rankLabel = RANK_LABEL_BY_TYPE[finalType];
      const match = TEAMS[piece.teamId].roster.find((r) => r.type === finalType);
      if (match) {
        piece.frontImg = match.frontImg;
        piece.backImg = match.backImg;
        piece.modelGlb = match.modelGlb;
      }
    }
    this.pieceBySquare.set(to, piece);
    this.bonoUsed[color] = true;
    if (this.frozenPiece?.lockedColor === color) this.frozenPiece = null;
    this.primiciaSuggestion = null;
    this.lastMove = { from, to };
    this.moveLog.push({
      ply: this.moveLog.length + 1,
      color,
      san: `BONO(${from}-${to})`,
      description: `Voto íntegro: ${piece.personName} avanza dos casillas a ${to}`,
      isBono: true,
    });

    return {
      kind: 'double_pawn',
      from,
      to,
      piece,
      promotedTo: valid.needsPromotion ? finalType : undefined,
    };
  }

  // 3. PIP — Resistencia (captured pawn returns to initial square if empty)
  public getValidPipReviveOptions(
    color: Color = this.chess.turn()
  ): Array<{ square: Square; piece: ActivePieceInstance }> {
    const captured = this.capturedPieces[color];
    const options: Array<{ square: Square; piece: ActivePieceInstance }> = [];
    for (const p of captured) {
      if (p.originalType !== 'p') continue;
      const sq = p.initialSquare;
      if (this.pieceBySquare.has(sq)) continue;
      const fen = this.buildSafeModifiedFen(color, (grid) => {
        const [r, f] = this.sqToGrid(sq);
        grid[r][f] = { type: 'p', color };
      });
      if (fen) {
        options.push({ square: sq, piece: p });
      }
    }
    return options;
  }

  public executePipRevive(targetSquare: Square): BonoActionResult | null {
    const color = this.chess.turn();
    if (!this.bonoEnabled || this.bonoUsed[color]) return null;
    const option = this.getValidPipReviveOptions(color).find(
      (o) => o.square === targetSquare
    );
    if (!option) return null;

    const newFen = this.buildSafeModifiedFen(color, (grid) => {
      const [r, f] = this.sqToGrid(targetSquare);
      grid[r][f] = { type: 'p', color };
    });
    if (!newFen) return null;

    this.saveSnapshot();
    this.chess.load(newFen);

    const idx = this.capturedPieces[color].findIndex(
      (c) => c.uid === option.piece.uid
    );
    if (idx >= 0) {
      this.capturedPieces[color].splice(idx, 1);
    }

    const revived = option.piece;
    revived.type = 'p';
    revived.rankLabel = 'Peón';
    revived.currentSquare = targetSquare;
    revived.injuryTag = undefined;
    // Restore original pawn look in case it had promoted before capture
    const origEntry = TEAMS[revived.teamId].roster.find(
      (r) =>
        (color === 'w' ? r.whiteStartSquare : r.blackStartSquare) ===
        revived.initialSquare
    );
    if (origEntry) {
      revived.frontImg = origEntry.frontImg;
      revived.backImg = origEntry.backImg;
      revived.modelGlb = origEntry.modelGlb;
    }

    this.pieceBySquare.set(targetSquare, revived);
    this.bonoUsed[color] = true;
    if (this.frozenPiece?.lockedColor === color) this.frozenPiece = null;
    this.primiciaSuggestion = null;
    this.lastMove = { from: targetSquare, to: targetSquare };
    this.moveLog.push({
      ply: this.moveLog.length + 1,
      color,
      san: `BONO(✊${targetSquare})`,
      description: `Resistencia: ${revived.personName} regresa al tablero en ${targetSquare}`,
      isBono: true,
    });

    return { kind: 'revive_pawn', to: targetSquare, piece: revived };
  }

  // 4. Revolucionario — Emboscada (pawn captures backward diagonally once)
  public getValidRevBackwardCaptures(
    color: Color = this.chess.turn()
  ): Array<{ from: Square; to: Square }> {
    const backDir = color === 'w' ? -1 : 1;
    const activeFrozen = this.getActiveFrozenSquare();
    const res: Array<{ from: Square; to: Square }> = [];

    for (const [sq, p] of this.pieceBySquare.entries()) {
      if (p.color !== color || p.type !== 'p' || sq === activeFrozen) continue;
      const fIdx = FILES.indexOf(sq[0]);
      const rank = parseInt(sq[1], 10);
      const targetRank = rank + backDir;
      // Pawns cannot end up on rank 1 or rank 8 unpromoted
      if (targetRank <= 1 || targetRank >= 8) continue;

      for (const df of [-1, 1]) {
        const nf = fIdx + df;
        if (nf < 0 || nf > 7) continue;
        const toSq = `${FILES[nf]}${targetRank}` as Square;
        const targetPiece = this.pieceBySquare.get(toSq);
        if (!targetPiece || targetPiece.color === color || targetPiece.type === 'k') {
          continue;
        }
        const fen = this.buildSafeModifiedFen(color, (grid) => {
          const [rf, ff] = this.sqToGrid(sq);
          const [rt, ft] = this.sqToGrid(toSq);
          grid[rf][ff] = null;
          grid[rt][ft] = { type: 'p', color };
        });
        if (fen) {
          res.push({ from: sq, to: toSq });
        }
      }
    }
    return res;
  }

  public executeRevBackwardCapture(
    from: Square,
    to: Square
  ): BonoActionResult | null {
    const color = this.chess.turn();
    if (!this.bonoEnabled || this.bonoUsed[color]) return null;
    const valid = this.getValidRevBackwardCaptures(color).find(
      (m) => m.from === from && m.to === to
    );
    if (!valid) return null;

    const attacker = this.pieceBySquare.get(from);
    const victim = this.pieceBySquare.get(to);
    if (!attacker || !victim) return null;

    const newFen = this.buildSafeModifiedFen(color, (grid) => {
      const [rf, ff] = this.sqToGrid(from);
      const [rt, ft] = this.sqToGrid(to);
      grid[rf][ff] = null;
      grid[rt][ft] = { type: 'p', color };
    });
    if (!newFen) return null;

    this.saveSnapshot();
    this.chess.load(newFen);

    this.pieceBySquare.delete(from);
    this.pieceBySquare.delete(to);

    victim.currentSquare = null;
    victim.injuryTag =
      INJURY_TAGS[
        (this.capturedPieces.w.length + this.capturedPieces.b.length) %
          INJURY_TAGS.length
      ];
    this.capturedPieces[victim.color].push(victim);

    attacker.currentSquare = to;
    this.pieceBySquare.set(to, attacker);

    this.bonoUsed[color] = true;
    if (this.frozenPiece?.lockedColor === color || this.frozenPiece?.square === to) {
      this.frozenPiece = null;
    }
    this.primiciaSuggestion = null;
    this.lastMove = { from, to };
    this.moveLog.push({
      ply: this.moveLog.length + 1,
      color,
      san: `BONO(${from}x${to})`,
      description: `Emboscada: ${attacker.personName} captura hacia atrás a ${victim.personName}`,
      isBono: true,
    });

    return { kind: 'backward_capture', from, to, attacker, victim };
  }

  // 5. Gringo — Veto PROMESA (freeze an enemy piece for 1 enemy turn; player still makes their move)
  public getValidGringoFreezeTargets(color: Color = this.chess.turn()): Square[] {
    const enemy: Color = color === 'w' ? 'b' : 'w';
    const res: Square[] = [];
    for (const [sq, p] of this.pieceBySquare.entries()) {
      if (p.color === enemy && p.type !== 'k') {
        res.push(sq);
      }
    }
    return res;
  }

  public executeGringoFreeze(targetSquare: Square): BonoActionResult | null {
    const color = this.chess.turn();
    if (!this.bonoEnabled || this.bonoUsed[color]) return null;
    const target = this.pieceBySquare.get(targetSquare);
    if (!target || target.color === color || target.type === 'k') return null;

    this.saveSnapshot();
    this.frozenPiece = { square: targetSquare, lockedColor: target.color };
    this.bonoUsed[color] = true;
    this.moveLog.push({
      ply: this.moveLog.length + 1,
      color,
      san: `PROMESA(🧊${targetSquare})`,
      description: `Veto PROMESA: ${target.personName} queda congelado/a por un turno`,
      isBono: true,
    });

    return { kind: 'freeze', square: targetSquare, target };
  }

  // 6. Politólogos — Primicia (AI calculates and highlights best move)
  public executePolitologosPrimicia(): BonoActionResult | null {
    const color = this.chess.turn();
    if (!this.bonoEnabled || this.bonoUsed[color]) return null;
    const best = computeBestMove(
      this.chess.fen(),
      3,
      this.getActiveFrozenSquare()
    );
    if (!best) return null;
    const piece = this.pieceBySquare.get(best.from);
    if (!piece) return null;

    this.saveSnapshot();
    this.bonoUsed[color] = true;
    this.primiciaSuggestion = {
      from: best.from,
      to: best.to,
      san: best.san,
    };
    this.moveLog.push({
      ply: this.moveLog.length + 1,
      color,
      san: `PRIMICIA(${best.san})`,
      description: `Primicia en TV: recomiendan mover ${piece.personName} de ${best.from} a ${best.to}`,
      isBono: true,
    });

    return {
      kind: 'primicia',
      from: best.from,
      to: best.to,
      san: best.san,
      piece,
    };
  }

  // ==================== STATUS HELPERS ====================

  public resign(color: Color): void {
    this.resignedColor = color;
  }

  public isCheck(): boolean {
    return this.chess.inCheck();
  }

  public isCheckmate(): boolean {
    return this.chess.isCheckmate();
  }

  /**
   * Returns true when the current position is checkmate delivered by the winning Queen (Dama).
   */
  public didQueenDeliverCheckmate(): boolean {
    if (!this.chess.isCheckmate()) return false;
    const loserColor = this.chess.turn();
    const winnerColor: Color = loserColor === 'w' ? 'b' : 'w';
    const kingSq = this.getKingSquare(loserColor);
    if (!kingSq) return false;

    const attackerSquares = this.chess.attackers(kingSq, winnerColor);
    if (attackerSquares.length === 0) return false;

    // If the piece that just moved (or swapped via BONO) is one of the checking pieces, inspect it first
    if (this.lastMove) {
      for (const sq of [this.lastMove.to, this.lastMove.from]) {
        if (attackerSquares.includes(sq)) {
          const p = this.pieceBySquare.get(sq);
          if (p && p.color === winnerColor && p.type === 'q') return true;
        }
      }
    }

    // Covers discovered checkmate delivered by a friendly Queen
    return attackerSquares.some((sq) => {
      const p = this.pieceBySquare.get(sq);
      return Boolean(p && p.color === winnerColor && p.type === 'q');
    });
  }

  /**
   * If the checkmate was delivered by a Rook (Torre), returns which rook:
   * 'torre1' (starts on a-file) or 'torre2' (starts on h-file). A pawn promoted
   * to Rook counts as Torre1 on files a–d and Torre2 on files e–h.
   * Returns null if the mating piece is not a Rook.
   */
  public getRookCheckmateSlot(): 'torre1' | 'torre2' | null {
    if (!this.chess.isCheckmate()) return null;
    const loserColor = this.chess.turn();
    const winnerColor: Color = loserColor === 'w' ? 'b' : 'w';
    const kingSq = this.getKingSquare(loserColor);
    if (!kingSq) return null;

    const attackerSquares = this.chess.attackers(kingSq, winnerColor);
    if (attackerSquares.length === 0) return null;

    // Prefer the piece that just moved (or was swapped by BONO) if it gives check
    let checkerSq: Square | undefined;
    if (this.lastMove) {
      checkerSq = [this.lastMove.to, this.lastMove.from].find((sq) =>
        attackerSquares.includes(sq)
      );
    }
    checkerSq = checkerSq ?? attackerSquares[0];

    const checker = this.pieceBySquare.get(checkerSq);
    if (!checker || checker.color !== winnerColor || checker.type !== 'r') {
      return null;
    }
    if (checker.uid.endsWith('_torre1')) return 'torre1';
    if (checker.uid.endsWith('_torre2')) return 'torre2';
    return 'abcd'.includes(checkerSq[0]) ? 'torre1' : 'torre2';
  }

  public isDraw(): boolean {
    return this.chess.isDraw();
  }

  public isGameOver(): boolean {
    return this.resignedColor !== null || this.chess.isGameOver();
  }

  public getKingSquare(color: Color): Square | null {
    for (const [sq, p] of this.pieceBySquare.entries()) {
      if (p.color === color && p.type === 'k') return sq;
    }
    return null;
  }

  public getDrawReason(): string {
    if (this.chess.isStalemate()) return 'Rey ahogado — nadie tiene jugada legal.';
    if (this.chess.isThreefoldRepetition()) return 'Triple repetición de jugadas en el hemiciclo.';
    if (this.chess.isInsufficientMaterial()) return 'Material insuficiente para dar jaque mate.';
    if (this.chess.isDrawByFiftyMoves()) return 'Regla de las 50 jugadas sin capturas ni avance de peón.';
    return 'Empate técnico en el colegio electoral.';
  }
}
