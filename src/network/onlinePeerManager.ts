import type { Color, PieceSymbol, Square } from 'chess.js';
import Peer, { type DataConnection } from 'peerjs';
import type { OnlineRole, TeamId } from '../types';

const ROOM_ID_PREFIX = 'jaque-en-pr-v1-';
const ROOM_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export type OnlineMessage =
  | {
      type: 'lobby_state';
      whiteTeam: TeamId;
      blackTeam: TeamId;
      bonoEnabled: boolean;
    }
  | {
      type: 'guest_hello';
      blackTeam: TeamId;
    }
  | {
      type: 'guest_team';
      blackTeam: TeamId;
    }
  | {
      type: 'start_match';
      whiteTeam: TeamId;
      blackTeam: TeamId;
      bonoEnabled: boolean;
    }
  | {
      type: 'standard_move';
      from: Square;
      to: Square;
      promotion: PieceSymbol;
    }
  | {
      type: 'bono_ppd_swap';
      sqA: Square;
      sqB: Square;
    }
  | {
      type: 'bono_pnp_double_pawn';
      from: Square;
      to: Square;
      promotion: PieceSymbol;
    }
  | {
      type: 'bono_pip_revive';
      targetSquare: Square;
    }
  | {
      type: 'bono_rev_capture';
      from: Square;
      to: Square;
    }
  | {
      type: 'bono_gringo_freeze';
      targetSquare: Square;
    }
  | {
      type: 'bono_politologos_primicia';
    }
  | {
      type: 'resign';
      color: Color;
    }
  | {
      type: 'rematch_request';
    }
  | {
      type: 'return_to_lobby';
    }
  | {
      type: 'ping';
    };

export type OnlineConnectionStatus =
  | 'idle'
  | 'creating'
  | 'waiting_guest'
  | 'joining'
  | 'connected'
  | 'disconnected'
  | 'error';

export function generateRoomCode(length = 5): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let code = '';
  for (let i = 0; i < length; i++) {
    code += ROOM_ALPHABET[bytes[i] % ROOM_ALPHABET.length];
  }
  return code;
}

export function normalizeRoomCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

export class OnlinePeerManager {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private pingTimer: number | null = null;

  public role: OnlineRole | null = null;
  public roomCode = '';
  public status: OnlineConnectionStatus = 'idle';
  public errorMessage = '';

  public onStatusChange?: (
    status: OnlineConnectionStatus,
    detail?: string
  ) => void;
  public onMessage?: (msg: OnlineMessage) => void;

  public get myColor(): Color {
    return this.role === 'guest' ? 'b' : 'w';
  }

  public isConnected(): boolean {
    return this.status === 'connected' && Boolean(this.conn?.open);
  }

  public getShareUrl(): string {
    const url = new URL(window.location.href);
    url.searchParams.set('sala', this.roomCode);
    url.hash = '';
    return url.toString();
  }

  public createRoom(preferredCode?: string, retryCount = 0): void {
    this.disconnect(true);

    const code =
      preferredCode && retryCount === 0
        ? normalizeRoomCode(preferredCode)
        : generateRoomCode(5);

    this.role = 'host';
    this.roomCode = code;
    this.setStatus('creating', 'Creando sala en línea…');

    const peerId = `${ROOM_ID_PREFIX}${code.toLowerCase()}`;
    const peer = new Peer(peerId);
    this.peer = peer;

    peer.on('open', () => {
      if (this.peer !== peer) return;
      this.setStatus(
        'waiting_guest',
        'Sala abierta. Comparte el código o enlace con tu rival.'
      );
    });

    peer.on('connection', (incoming) => {
      if (this.peer !== peer) return;
      // Only allow 1 opponent in a chess match
      if (this.conn && this.conn.open) {
        incoming.on('open', () => incoming.close());
        return;
      }
      this.attachConnection(incoming);
    });

    peer.on('disconnected', () => {
      if (this.peer === peer && !peer.destroyed) {
        try {
          peer.reconnect();
        } catch {
          // Ignore reconnect errors if peer is closing
        }
      }
    });

    peer.on('error', (err) => {
      if (this.peer !== peer) return;
      if (err.type === 'unavailable-id' && retryCount < 4) {
        this.createRoom(undefined, retryCount + 1);
        return;
      }
      this.errorMessage = this.translatePeerError(err.type);
      this.setStatus('error', this.errorMessage);
    });
  }

  public joinRoom(rawCode: string): void {
    const code = normalizeRoomCode(rawCode);
    if (code.length < 4) {
      this.errorMessage = 'Escribe un código de sala válido (mínimo 4 letras o números).';
      this.setStatus('error', this.errorMessage);
      return;
    }

    this.disconnect(true);

    this.role = 'guest';
    this.roomCode = code;
    this.setStatus('joining', `Conectando a la sala ${code}…`);

    const peer = new Peer();
    this.peer = peer;

    peer.on('open', () => {
      if (this.peer !== peer) return;
      const hostPeerId = `${ROOM_ID_PREFIX}${code.toLowerCase()}`;
      const outgoing = peer.connect(hostPeerId, {
        reliable: true,
        serialization: 'json',
      });
      this.attachConnection(outgoing);
    });

    peer.on('error', (err) => {
      if (this.peer !== peer) return;
      this.errorMessage = this.translatePeerError(err.type);
      this.setStatus('error', this.errorMessage);
    });
  }

  private attachConnection(conn: DataConnection): void {
    this.conn = conn;

    const joinWatchdog =
      this.role === 'guest'
        ? window.setTimeout(() => {
            if (this.conn === conn && !conn.open && this.status === 'joining') {
              this.errorMessage =
                'No hubo respuesta de la sala. Verifica el código y que el anfitrión tenga la sala abierta.';
              this.setStatus('error', this.errorMessage);
            }
          }, 12000)
        : null;

    conn.on('open', () => {
      if (joinWatchdog) clearTimeout(joinWatchdog);
      if (this.conn !== conn) return;
      this.startHeartbeat();
      this.setStatus(
        'connected',
        this.role === 'host'
          ? '¡Rival conectado en vivo! Ya puedes arrancar la partida.'
          : `¡Conectado a la sala ${this.roomCode}! Escoge tu equipo.`
      );
    });

    conn.on('data', (raw) => {
      if (this.conn !== conn) return;
      if (!raw || typeof raw !== 'object' || !('type' in raw)) return;
      const msg = raw as OnlineMessage;
      if (msg.type === 'ping') return;
      this.onMessage?.(msg);
    });

    conn.on('close', () => {
      if (joinWatchdog) clearTimeout(joinWatchdog);
      if (this.conn !== conn) return;
      this.stopHeartbeat();
      this.conn = null;
      if (this.role === 'host' && this.peer && !this.peer.destroyed) {
        this.setStatus(
          'disconnected',
          'Tu rival salió o perdió la conexión con la sala.'
        );
      } else {
        this.setStatus(
          'disconnected',
          'Se cerró la conexión con el anfitrión de la sala.'
        );
      }
    });

    conn.on('error', () => {
      if (joinWatchdog) clearTimeout(joinWatchdog);
      if (this.conn !== conn) return;
      this.stopHeartbeat();
      this.errorMessage = 'Ocurrió un error en la conexión directa con tu rival.';
      this.setStatus('error', this.errorMessage);
    });
  }

  public send(msg: OnlineMessage): boolean {
    if (!this.conn || !this.conn.open) return false;
    try {
      this.conn.send(msg);
      return true;
    } catch {
      return false;
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.pingTimer = window.setInterval(() => {
      this.send({ type: 'ping' });
    }, 5000);
  }

  private stopHeartbeat(): void {
    if (this.pingTimer !== null) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  public disconnect(silent = false): void {
    this.stopHeartbeat();
    const prevConn = this.conn;
    const prevPeer = this.peer;
    this.conn = null;
    this.peer = null;
    this.role = null;
    this.roomCode = '';
    this.errorMessage = '';

    try {
      prevConn?.close();
    } catch {
      // Ignore close error
    }
    try {
      prevPeer?.destroy();
    } catch {
      // Ignore destroy error
    }

    if (!silent) {
      this.setStatus('idle', '');
    } else {
      this.status = 'idle';
    }
  }

  private setStatus(status: OnlineConnectionStatus, detail?: string): void {
    this.status = status;
    this.onStatusChange?.(status, detail);
  }

  private translatePeerError(type: string): string {
    switch (type) {
      case 'peer-unavailable':
        return 'No encontramos esa sala. Verifica el código o pídele al anfitrión que la cree primero.';
      case 'network':
      case 'server-error':
      case 'socket-error':
      case 'socket-closed':
        return 'Sin conexión con el servidor de enlace. Revisa tu internet e inténtalo de nuevo.';
      case 'browser-incompatible':
        return 'Este navegador no soporta conexiones WebRTC para jugar en línea.';
      default:
        return `Error de conexión (${type}). Intenta crear o unirte a otra sala.`;
    }
  }
}
