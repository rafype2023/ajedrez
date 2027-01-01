import type { PieceSymbol, Square } from 'chess.js';
import type { RosterEntry, TeamDefinition, TeamId } from '../types.ts';

const SLOT_SQUARES: Record<
  string,
  { type: PieceSymbol; rankLabel: string; white: Square; black: Square }
> = {
  rey: { type: 'k', rankLabel: 'Rey', white: 'e1', black: 'e8' },
  dama: { type: 'q', rankLabel: 'Dama', white: 'd1', black: 'd8' },
  torre1: { type: 'r', rankLabel: 'Torre', white: 'a1', black: 'a8' },
  torre2: { type: 'r', rankLabel: 'Torre', white: 'h1', black: 'h8' },
  caballo1: { type: 'n', rankLabel: 'Caballo', white: 'b1', black: 'b8' },
  caballo2: { type: 'n', rankLabel: 'Caballo', white: 'g1', black: 'g8' },
  alfil1: { type: 'b', rankLabel: 'Alfil', white: 'c1', black: 'c8' },
  alfil2: { type: 'b', rankLabel: 'Alfil', white: 'f1', black: 'f8' },
  peon1: { type: 'p', rankLabel: 'Peón', white: 'a2', black: 'a7' },
  peon2: { type: 'p', rankLabel: 'Peón', white: 'b2', black: 'b7' },
  peon3: { type: 'p', rankLabel: 'Peón', white: 'c2', black: 'c7' },
  peon4: { type: 'p', rankLabel: 'Peón', white: 'd2', black: 'd7' },
  peon5: { type: 'p', rankLabel: 'Peón', white: 'e2', black: 'e7' },
  peon6: { type: 'p', rankLabel: 'Peón', white: 'f2', black: 'f7' },
  peon7: { type: 'p', rankLabel: 'Peón', white: 'g2', black: 'g7' },
  peon8: { type: 'p', rankLabel: 'Peón', white: 'h2', black: 'h7' },
};

function makeRoster(
  folder: string,
  entries: Array<{
    slot: keyof typeof SLOT_SQUARES;
    baseFile: string;
    name: string;
    role: string;
  }>,
  has3D = false
): RosterEntry[] {
  return entries.map((e) => {
    const meta = SLOT_SQUARES[e.slot];
    return {
      slotId: e.slot,
      type: meta.type,
      rankLabel: meta.rankLabel,
      personName: e.name,
      roleTitle: e.role,
      frontImg: `./piezas/${folder}/${e.baseFile}_look.png`,
      backImg: `./piezas/${folder}/${e.baseFile}_espalda.png`,
      modelGlb: has3D ? `./modelos/${folder}/${e.baseFile}.glb` : undefined,
      whiteStartSquare: meta.white,
      blackStartSquare: meta.black,
    };
  });
}

export const RANK_LABEL_BY_TYPE: Record<PieceSymbol, string> = {
  k: 'Rey',
  q: 'Dama',
  r: 'Torre',
  b: 'Alfil',
  n: 'Caballo',
  p: 'Peón',
};

export const PIECE_UNICODE_BY_TYPE: Record<PieceSymbol, string> = {
  k: '♔',
  q: '♕',
  r: '♖',
  b: '♗',
  n: '♘',
  p: '♙',
};

export const PIECE_HEIGHT_BY_TYPE: Record<PieceSymbol, number> = {
  k: 2.08,
  q: 1.96,
  r: 1.72,
  b: 1.76,
  n: 1.72,
  p: 1.42,
};

export const TEAMS: Record<TeamId, TeamDefinition> = {
  ppd: {
    id: 'ppd',
    name: 'PPD',
    nickname: 'Los Populares',
    slogan: 'Pan, Tierra y Jaque',
    primaryColor: '#d62828',
    secondaryColor: '#9e1b1b',
    accentColor: '#ffd166',
    has3DModels: true,
    introVideo: './videos/ppd_intro.mp4',
    bono: {
      id: 'voto_mixto',
      name: 'Voto mixto',
      badge: '🔀',
      shortDesc: 'Intercambia dos piezas propias (sin Rey) como tu jugada.',
      fullDesc:
        'Intercambia de sitio dos piezas propias en el tablero que no sean el Rey, sin capturar (ni dejar a tu Rey en jaque). Cuenta como tu jugada del turno.',
    },
    roster: makeRoster('ppd', [
      {
        slot: 'rey',
        baseFile: 'ppd_rey_pablo_jose_hernandez',
        name: 'Pablo José Hernández Rivera',
        role: 'Presidente del PPD y Comisionado Residente',
      },
      {
        slot: 'dama',
        baseFile: 'ppd_dama_sila_calderon',
        name: 'Sila María Calderón Serra',
        role: 'Exgobernadora de Puerto Rico',
      },
      {
        slot: 'torre1',
        baseFile: 'ppd_torre1_hector_ferrer_santiago',
        name: 'Héctor Ferrer Santiago',
        role: 'Portavoz del PPD en la Cámara',
      },
      {
        slot: 'torre2',
        baseFile: 'ppd_torre2_luis_javier_hernandez_ortiz',
        name: 'Luis Javier Hernández Ortiz',
        role: 'Portavoz del PPD en el Senado',
      },
      {
        slot: 'alfil1',
        baseFile: 'ppd_alfil1_eduardo_bhatia',
        name: 'Eduardo Bhatia Gautier',
        role: 'Expresidente del Senado',
      },
      {
        slot: 'alfil2',
        baseFile: 'ppd_alfil2_carmen_yulin_cruz',
        name: 'Carmen Yulín Cruz Soto',
        role: 'Exalcaldesa de San Juan',
      },
      {
        slot: 'caballo1',
        baseFile: 'ppd_caballo1_anibal_jose_torres',
        name: 'Aníbal José Torres Torres',
        role: 'Alcalde de Dorado',
      },
      {
        slot: 'caballo2',
        baseFile: 'ppd_caballo2_juan_carlos_garcia_padilla',
        name: 'Juan Carlos «Tato» García Padilla',
        role: 'Alcalde de Coamo',
      },
      {
        slot: 'peon1',
        baseFile: 'ppd_peon1_hector_luis_acevedo',
        name: 'Héctor Luis Acevedo Pérez',
        role: 'Exalcalde de San Juan y expresidente PPD',
      },
      {
        slot: 'peon2',
        baseFile: 'ppd_peon2_alejandro_garcia_padilla',
        name: 'Alejandro García Padilla',
        role: 'Exgobernador de Puerto Rico',
      },
      {
        slot: 'peon3',
        baseFile: 'ppd_peon3_anibal_acevedo_vila',
        name: 'Aníbal Acevedo Vilá',
        role: 'Exgobernador de Puerto Rico',
      },
      {
        slot: 'peon4',
        baseFile: 'ppd_peon4_jesus_manuel_ortiz',
        name: 'Jesús Manuel Ortiz González',
        role: 'Excandidato a la gobernación 2024',
      },
      {
        slot: 'peon5',
        baseFile: 'ppd_peon5_carlos_delgado_altieri',
        name: 'Carlos «Charlie» Delgado Altieri',
        role: 'Exalcalde de Isabela',
      },
      {
        slot: 'peon6',
        baseFile: 'ppd_peon6_julia_nazario',
        name: 'Julia Nazario Fuentes',
        role: 'Alcaldesa de Loíza',
      },
      {
        slot: 'peon7',
        baseFile: 'ppd_peon7_ada_alvarez_conde',
        name: 'Ada Álvarez Conde',
        role: 'Senadora por acumulación',
      },
      {
        slot: 'peon8',
        baseFile: 'ppd_peon8_ramon_torres',
        name: 'Ramón Torres Cruz',
        role: 'Representante por acumulación',
      },
    ], true),
  },

  pnp: {
    id: 'pnp',
    name: 'PNP',
    nickname: 'Los Penepés',
    slogan: 'Maquinaria Azul en el Tablero',
    primaryColor: '#0b5ed7',
    secondaryColor: '#083d8c',
    accentColor: '#7dd3fc',
    has3DModels: true,
    introVideo: './videos/pnp_intro.mp4',
    bono: {
      id: 'voto_integro',
      name: 'Voto íntegro',
      badge: '🌴',
      shortDesc: 'Un peón avanza dos casillas aunque ya se haya movido.',
      fullDesc:
        'Un peón tuyo avanza dos casillas hacia adelante aunque ya se haya movido antes, siempre que ambas casillas al frente estén libres.',
    },
    roster: makeRoster('pnp', [
      {
        slot: 'rey',
        baseFile: 'pnp_rey_thomas_rivera_schatz',
        name: 'Thomas Rivera Schatz',
        role: 'Presidente del Senado',
      },
      {
        slot: 'dama',
        baseFile: 'pnp_dama_jenniffer_gonzalez',
        name: 'Jenniffer González Colón',
        role: 'Gobernadora de Puerto Rico',
      },
      {
        slot: 'torre1',
        baseFile: 'pnp_torre1_luis_fortuno',
        name: 'Luis Fortuño Burset',
        role: 'Exgobernador de Puerto Rico',
      },
      {
        slot: 'torre2',
        baseFile: 'pnp_torre2_jorge_santini',
        name: 'Jorge Santini Padilla',
        role: 'Exalcalde de San Juan',
      },
      {
        slot: 'alfil1',
        baseFile: 'pnp_alfil1_ricky_rossello',
        name: 'Ricardo «Ricky» Rosselló Nevares',
        role: 'Exgobernador de Puerto Rico',
      },
      {
        slot: 'alfil2',
        baseFile: 'pnp_alfil2_pedro_rossello',
        name: 'Pedro Rosselló González',
        role: 'Exgobernador de Puerto Rico',
      },
      {
        slot: 'caballo1',
        baseFile: 'pnp_caballo1_carlos_romero_barcelo',
        name: 'Carlos Romero Barceló',
        role: 'Exgobernador de Puerto Rico',
      },
      {
        slot: 'caballo2',
        baseFile: 'pnp_caballo2_pedro_pierluisi',
        name: 'Pedro Pierluisi Urrutia',
        role: 'Exgobernador de Puerto Rico',
      },
      {
        slot: 'peon1',
        baseFile: 'pnp_peon1_gregorio_matias',
        name: 'Gregorio Matías Rosario',
        role: 'Senador por acumulación',
      },
      {
        slot: 'peon2',
        baseFile: 'pnp_peon2_georgie_navarro',
        name: 'Georgie Navarro Suárez',
        role: 'Representante',
      },
      {
        slot: 'peon3',
        baseFile: 'pnp_peon3_ramon_luis_rivera',
        name: 'Ramón Luis Rivera Cruz',
        role: 'Alcalde de Bayamón',
      },
      {
        slot: 'peon4',
        baseFile: 'pnp_peon4_carmelo_rios',
        name: 'Carmelo Ríos Santiago',
        role: 'Vicepresidente del Senado',
      },
      {
        slot: 'peon5',
        baseFile: 'pnp_peon5_hiram_torres',
        name: 'Hiram Torres Montalvo',
        role: 'Alcalde de Cataño',
      },
      {
        slot: 'peon6',
        baseFile: 'pnp_peon6_migdalia_padilla',
        name: 'Migdalia Padilla Alvelo',
        role: 'Senadora por Bayamón',
      },
      {
        slot: 'peon7',
        baseFile: 'pnp_peon7_roxanna_soto_aguilu',
        name: 'Roxanna Soto Aguilú',
        role: 'Senadora por acumulación',
      },
      {
        slot: 'peon8',
        baseFile: 'pnp_peon8_juan_oscar_morales',
        name: 'Juan Oscar Morales Rodríguez',
        role: 'Senador por San Juan',
      },
    ], true),
  },

  pip: {
    id: 'pip',
    name: 'PIP',
    nickname: 'Los Independentistas',
    slogan: 'Patria Nueva jugada a jugada',
    primaryColor: '#16a34a',
    secondaryColor: '#0f6e32',
    accentColor: '#bbf7d0',
    has3DModels: true,
    introVideo: './videos/pip_intro.mp4',
    bono: {
      id: 'resistencia',
      name: 'Resistencia',
      badge: '✊',
      shortDesc: 'Un peón capturado regresa a su casilla inicial si está vacía.',
      fullDesc:
        'Un peón tuyo que haya sido capturado se levanta de la banca y regresa a su casilla inicial si está vacía (cuenta como tu jugada).',
    },
    roster: makeRoster('pip', [
      {
        slot: 'rey',
        baseFile: 'pip_rey_juan_dalmau',
        name: 'Juan Dalmau Ramírez',
        role: 'Presidente del PIP',
      },
      {
        slot: 'dama',
        baseFile: 'pip_dama_maria_de_lourdes_santiago',
        name: 'María de Lourdes Santiago Negrón',
        role: 'Senadora y Vicepresidenta del PIP',
      },
      {
        slot: 'torre1',
        baseFile: 'pip_torre1_adrian_gonzalez_costa',
        name: 'Adrián González Costa',
        role: 'Senador por acumulación PIP',
      },
      {
        slot: 'torre2',
        baseFile: 'pip_torre2_denis_marquez',
        name: 'Denis Márquez Lebrón',
        role: 'Representante y Portavoz PIP',
      },
      {
        slot: 'alfil1',
        baseFile: 'pip_alfil1_ruben_berrios',
        name: 'Rubén Berríos Martínez',
        role: 'Presidente histórico del PIP',
      },
      {
        slot: 'alfil2',
        baseFile: 'pip_alfil2_fernando_martin',
        name: 'Fernando Martín García',
        role: 'Presidente ejecutivo del PIP',
      },
      {
        slot: 'caballo1',
        baseFile: 'pip_caballo1_adriana_gutierrez',
        name: 'Adriana Gutiérrez Colón',
        role: 'Representante por acumulación PIP',
      },
      {
        slot: 'caballo2',
        baseFile: 'pip_caballo2_nelie_lebron',
        name: 'Nelie Lebrón Robles',
        role: 'Representante por acumulación PIP',
      },
      {
        slot: 'peon1',
        baseFile: 'pip_peon1_edwin_irizarry_mora',
        name: 'Edwin Irizarry Mora',
        role: 'Excandidato a la gobernación PIP',
      },
      {
        slot: 'peon2',
        baseFile: 'pip_peon2_eva_prados',
        name: 'Eva Prados Rodríguez',
        role: 'Coordinadora general MVC (Alianza)',
      },
      {
        slot: 'peon3',
        baseFile: 'pip_peon3_tito_kayak',
        name: 'Alberto «Tito Kayak» de Jesús',
        role: 'Activista independentista',
      },
      {
        slot: 'peon4',
        baseFile: 'pip_peon4_ana_irma_rivera_lassen',
        name: 'Ana Irma Rivera Lassén',
        role: 'Exsenadora MVC (Alianza)',
      },
      {
        slot: 'peon5',
        baseFile: 'pip_peon5_rafael_bernabe',
        name: 'Rafael Bernabe Riefkohl',
        role: 'Exsenador MVC (Alianza)',
      },
      {
        slot: 'peon6',
        baseFile: 'pip_peon6_mariana_nogales',
        name: 'Mariana Nogales Molinelli',
        role: 'Exrepresentante MVC (Alianza)',
      },
      {
        slot: 'peon7',
        baseFile: 'pip_peon7_roberto_ivan_aponte',
        name: 'Roberto Iván Aponte Berrios',
        role: 'Comisionado electoral del PIP',
      },
      {
        slot: 'peon8',
        baseFile: 'pip_peon8_manuel_natal',
        name: 'Manuel Natal Albelo',
        role: 'Coordinador general MVC (Alianza)',
      },
    ], true),
  },

  revolucionario: {
    id: 'revolucionario',
    name: 'Revolucionario',
    nickname: 'Los Revolucionarios',
    slogan: 'La Patria es Valor y Sacrificio',
    primaryColor: '#231f20',
    secondaryColor: '#b91c1c',
    accentColor: '#ef4444',
    has3DModels: true,
    introVideo: './videos/revolucionario_intro.mp4',
    bono: {
      id: 'emboscada',
      name: 'Emboscada',
      badge: '⚡',
      shortDesc: 'Un peón captura hacia atrás en diagonal una sola vez.',
      fullDesc:
        'Un peón tuyo sorprende al enemigo capturando una pieza rival hacia atrás en diagonal, una sola vez por partida.',
    },
    roster: makeRoster('revolucionario', [
      {
        slot: 'rey',
        baseFile: 'rev_rey_pedro_albizu_campos',
        name: 'Pedro Albizu Campos',
        role: 'Líder del Partido Nacionalista',
      },
      {
        slot: 'dama',
        baseFile: 'rev_dama_lolita_lebron',
        name: 'Dolores «Lolita» Lebrón',
        role: 'Líder Nacionalista (Capitolio 1954)',
      },
      {
        slot: 'torre1',
        baseFile: 'rev_torre1_andres_figueroa_cordero',
        name: 'Andrés Figueroa Cordero',
        role: 'Nacionalista (Capitolio 1954)',
      },
      {
        slot: 'torre2',
        baseFile: 'rev_torre2_juan_antonio_corretjer',
        name: 'Juan Antonio Corretjer',
        role: 'Poeta Nacional',
      },
      {
        slot: 'alfil1',
        baseFile: 'rev_alfil1_irving_flores',
        name: 'Irving Flores Rodríguez',
        role: 'Nacionalista (Capitolio 1954)',
      },
      {
        slot: 'alfil2',
        baseFile: 'rev_alfil2_rafael_cancel_miranda',
        name: 'Rafael Cancel Miranda',
        role: 'Nacionalista (Capitolio 1954)',
      },
      {
        slot: 'caballo1',
        baseFile: 'rev_caballo1_filiberto_ojeda',
        name: 'Filiberto Ojeda Ríos',
        role: 'Comandante de Los Macheteros',
      },
      {
        slot: 'caballo2',
        baseFile: 'rev_caballo2_oscar_lopez_rivera',
        name: 'Oscar López Rivera',
        role: 'Luchador independentista',
      },
      {
        slot: 'peon1',
        baseFile: 'rev_peon1_blanca_canales',
        name: 'Blanca Canales Torres',
        role: 'Líder del Grito de Jayuya (1950)',
      },
      {
        slot: 'peon2',
        baseFile: 'rev_peon2_griselio_torresola',
        name: 'Griselio Torresola Roura',
        role: 'Nacionalista (Blair House 1950)',
      },
      {
        slot: 'peon3',
        baseFile: 'rev_peon3_oscar_collazo',
        name: 'Oscar Collazo López',
        role: 'Nacionalista (Blair House 1950)',
      },
      {
        slot: 'peon4',
        baseFile: 'rev_peon4_isabel_rosado',
        name: 'Isabel Rosado Morales',
        role: 'Educadora y líder nacionalista',
      },
      {
        slot: 'peon5',
        baseFile: 'rev_peon5_doris_torresola',
        name: 'Doris Torresola Roura',
        role: 'Líder nacionalista',
      },
      {
        slot: 'peon6',
        baseFile: 'rev_peon6_william_morales',
        name: 'William Morales',
        role: 'Militante FALN',
      },
      {
        slot: 'peon7',
        baseFile: 'rev_peon7_victor_gerena',
        name: 'Víctor Manuel Gerena',
        role: 'Los Macheteros',
      },
      {
        slot: 'peon8',
        baseFile: 'rev_peon8_orlando_gonzalez_claudio',
        name: 'Orlando González Claudio',
        role: 'Los Macheteros',
      },
    ], true),
  },

  gringo: {
    id: 'gringo',
    name: 'Gringo',
    nickname: 'Los Gringos',
    slogan: 'Junta, Veto y Fondos Federales',
    primaryColor: '#1e3a8a',
    secondaryColor: '#991b1b',
    accentColor: '#f8fafc',
    has3DModels: true,
    introVideo: './videos/gringo_intro.mp4',
    bono: {
      id: 'veto_promesa',
      name: 'Veto PROMESA',
      badge: '🧊',
      shortDesc: 'Congela una pieza enemiga por un turno antes de mover.',
      fullDesc:
        'Impone el sello de la Junta (PROMESA) sobre una pieza enemiga (que no sea el Rey): queda congelada y no puede moverse en la próxima jugada rival. Luego realizas tu jugada normal.',
    },
    roster: makeRoster('gringo', [
      {
        slot: 'rey',
        baseFile: 'gringo_rey_donald_trump',
        name: 'Donald Trump',
        role: 'Presidente de EE. UU.',
      },
      {
        slot: 'dama',
        baseFile: 'gringo_dama_hillary_clinton',
        name: 'Hillary Clinton',
        role: 'Exsecretaria de Estado',
      },
      {
        slot: 'torre1',
        baseFile: 'gringo_torre1_mike_johnson',
        name: 'Mike Johnson',
        role: 'Presidente de la Cámara Federal',
      },
      {
        slot: 'torre2',
        baseFile: 'gringo_torre2_john_kennedy',
        name: 'John Kennedy',
        role: 'Senador de Louisiana',
      },
      {
        slot: 'alfil1',
        baseFile: 'gringo_alfil1_barack_obama',
        name: 'Barack Obama',
        role: 'Expresidente de EE. UU.',
      },
      {
        slot: 'alfil2',
        baseFile: 'gringo_alfil2_joe_biden',
        name: 'Joe Biden',
        role: 'Expresidente de EE. UU.',
      },
      {
        slot: 'caballo1',
        baseFile: 'gringo_caballo1_jd_vance',
        name: 'JD Vance',
        role: 'Vicepresidente de EE. UU.',
      },
      {
        slot: 'caballo2',
        baseFile: 'gringo_caballo2_marco_rubio',
        name: 'Marco Rubio',
        role: 'Secretario de Estado',
      },
      {
        slot: 'peon1',
        baseFile: 'gringo_peon1_arthur_gonzalez',
        name: 'Arthur J. Gonzalez',
        role: 'Presidente Junta PROMESA',
      },
      {
        slot: 'peon2',
        baseFile: 'gringo_peon2_andrew_biggs',
        name: 'Andrew G. Biggs',
        role: 'Integrante Junta PROMESA',
      },
      {
        slot: 'peon3',
        baseFile: 'gringo_peon3_john_nixon',
        name: 'John E. Nixon',
        role: 'Integrante Junta PROMESA',
      },
      {
        slot: 'peon4',
        baseFile: 'gringo_peon4_betty_rosa',
        name: 'Betty A. Rosa',
        role: 'Integrante Junta PROMESA',
      },
      {
        slot: 'peon5',
        baseFile: 'gringo_peon5_robert_mujica',
        name: 'Robert Mujica',
        role: 'Director Ejecutivo Junta PROMESA',
      },
      {
        slot: 'peon6',
        baseFile: 'gringo_peon6_mitch_mcconnell',
        name: 'Mitch McConnell',
        role: 'Senador de Kentucky',
      },
      {
        slot: 'peon7',
        baseFile: 'gringo_peon7_rand_paul',
        name: 'Rand Paul',
        role: 'Senador de Kentucky',
      },
      {
        slot: 'peon8',
        baseFile: 'gringo_peon8_ted_cruz',
        name: 'Ted Cruz',
        role: 'Senador de Texas',
      },
    ], true),
  },

  politologos: {
    id: 'politologos',
    name: 'Politólogos',
    nickname: 'Los Politólogos',
    slogan: 'Análisis, Primicia y Fuego Cruzado',
    primaryColor: '#7e22ce',
    secondaryColor: '#ca8a04',
    accentColor: '#fde047',
    has3DModels: true,
    introVideo: './videos/politologos_intro.mp4',
    bono: {
      id: 'primicia',
      name: 'Primicia',
      badge: '📺',
      shortDesc: 'La computadora analiza y te sugiere la mejor jugada una vez.',
      fullDesc:
        'Interrumpe la transmisión con una Primicia de TV: la computadora calcula y marca en el tablero la mejor jugada disponible en tu turno.',
    },
    roster: makeRoster('politologos', [
      {
        slot: 'rey',
        baseFile: 'politologo_rey_jay_fonseca',
        name: 'Jay Fonseca',
        role: 'Analista político y comentarista',
      },
      {
        slot: 'dama',
        baseFile: 'politologo_dama_alexandra_lugaro',
        name: 'Alexandra Lúgaro',
        role: 'Analista política y comentarista',
      },
      {
        slot: 'torre1',
        baseFile: 'politologo_torre1_jorge_colberg_toro',
        name: 'Jorge Colberg Toro',
        role: 'Analista político',
      },
      {
        slot: 'torre2',
        baseFile: 'politologo_torre2_zoe_laboy',
        name: 'Zoé Laboy',
        role: 'Analista política',
      },
      {
        slot: 'alfil1',
        baseFile: 'politologo_alfil1_ruben_sanchez',
        name: 'Rubén Sánchez',
        role: 'Comentarista radial y televisivo',
      },
      {
        slot: 'alfil2',
        baseFile: 'politologo_alfil2_milly_mendez',
        name: 'Milly Méndez',
        role: 'Periodista y analista política',
      },
      {
        slot: 'caballo1',
        baseFile: 'politologo_caballo1_marilu_guzman',
        name: 'Marilú Guzmán',
        role: 'Analista política',
      },
      {
        slot: 'caballo2',
        baseFile: 'politologo_caballo2_ferdinand_perez',
        name: 'Ferdinand Pérez',
        role: 'Moderador y analista político',
      },
      {
        slot: 'peon1',
        baseFile: 'politologo_peon1_luis_davila_pernas',
        name: 'Luis Dávila Pernas',
        role: 'Analista político',
      },
      {
        slot: 'peon2',
        baseFile: 'politologo_peon2_leo_diaz_urbina',
        name: 'Leo Díaz Urbina',
        role: 'Analista político',
      },
      {
        slot: 'peon3',
        baseFile: 'politologo_peon3_rafael_lenin_lopez',
        name: 'Rafael Lenín López',
        role: 'Periodista y analista político',
      },
      {
        slot: 'peon4',
        baseFile: 'politologo_peon4_jonathan_lebron',
        name: 'Jonathan Lebrón',
        role: 'Comentarista político',
      },
      {
        slot: 'peon5',
        baseFile: 'politologo_peon5_luis_herrero',
        name: 'Luis Herrero',
        role: 'Analista político',
      },
      {
        slot: 'peon6',
        baseFile: 'politologo_peon6_benjamin_torres_gotay',
        name: 'Benjamín Torres Gotay',
        role: 'Periodista y columnista',
      },
      {
        slot: 'peon7',
        baseFile: 'politologo_peon7_gary_rodriguez',
        name: 'Gary Rodríguez',
        role: 'Comentarista político',
      },
      {
        slot: 'peon8',
        baseFile: 'politologo_peon8_mayra_lopez_mulero',
        name: 'Mayra López Mulero',
        role: 'Abogada y analista política',
      },
    ], true),
  },
};

export const TEAM_ORDER: TeamId[] = [
  'ppd',
  'pnp',
  'pip',
  'revolucionario',
  'gringo',
  'politologos',
];

/**
 * Team uppercase codes matching JaqueMate/INDICE.md:
 * `Dama-<WINNER>-jaque-a-Rey-<LOSER>.mp4`
 */
export const JAQUEMATE_VIDEO_CODE: Record<TeamId, string> = {
  ppd: 'PPD',
  pnp: 'PNP',
  pip: 'PIP',
  revolucionario: 'REVOLUCIONARIO',
  gringo: 'GRINGO',
  politologos: 'POLITOLOGOS',
};

/**
 * Rook fatality videos from JaqueMate/indice_torres_60.md:
 * `Torre{1,2}-<WINNER>-jaque-a-Rey-<LOSER>.mp4`
 * (Torre 1 = embestida locomotora, Torre 2 = bulldozer)
 */
export function getRookCheckmateVideoUrl(
  slot: 'torre1' | 'torre2',
  winnerTeam: TeamId,
  loserTeam: TeamId
): string | null {
  if (winnerTeam === loserTeam) return null;
  const prefix = slot === 'torre1' ? 'Torre1' : 'Torre2';
  const winCode = JAQUEMATE_VIDEO_CODE[winnerTeam];
  const loseCode = JAQUEMATE_VIDEO_CODE[loserTeam];
  return `./videos/jaquemate/${prefix}-${winCode}-jaque-a-Rey-${loseCode}.mp4`;
}

export function getQueenCheckmateVideoUrl(
  winnerTeam: TeamId,
  loserTeam: TeamId
): string | null {
  if (winnerTeam === loserTeam) return null;
  const winCode = JAQUEMATE_VIDEO_CODE[winnerTeam];
  const loseCode = JAQUEMATE_VIDEO_CODE[loserTeam];
  return `./videos/jaquemate/Dama-${winCode}-jaque-a-Rey-${loseCode}.mp4`;
}
