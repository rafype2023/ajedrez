import type { Color, PieceSymbol, Square } from 'chess.js';

export type TeamId =
  | 'ppd'
  | 'pnp'
  | 'pip'
  | 'revolucionario'
  | 'gringo'
  | 'politologos';

export type GameMode = 'pvp' | 'cpu' | 'online';
export type OnlineRole = 'host' | 'guest';
export type AiDifficulty = 'easy' | 'medium' | 'hard';

export interface BonoDefinition {
  id: string;
  name: string;
  shortDesc: string;
  fullDesc: string;
  badge: string;
}

export interface RosterEntry {
  slotId: string; // e.g. 'rey', 'dama', 'torre1', 'torre2', 'alfil1', 'alfil2', 'caballo1', 'caballo2', 'peon1'..'peon8'
  type: PieceSymbol;
  rankLabel: string; // 'Rey', 'Dama', 'Torre', 'Alfil', 'Caballo', 'Peón'
  personName: string;
  roleTitle: string;
  frontImg: string;
  backImg: string;
  modelGlb?: string;
  whiteStartSquare: Square;
  blackStartSquare: Square;
}

export interface TeamDefinition {
  id: TeamId;
  name: string;
  nickname: string;
  slogan: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  has3DModels?: boolean;
  introVideo: string;
  bono: BonoDefinition;
  roster: RosterEntry[];
}

export interface ActivePieceInstance {
  uid: string;
  color: Color;
  teamId: TeamId;
  type: PieceSymbol;
  originalType: PieceSymbol;
  personName: string;
  roleTitle: string;
  rankLabel: string;
  frontImg: string;
  backImg: string;
  modelGlb?: string;
  initialSquare: Square;
  currentSquare: Square | null; // null when captured
  injuryTag?: string;
}

export interface MoveRecord {
  ply: number;
  color: Color;
  san: string;
  description: string;
  isBono?: boolean;
}
