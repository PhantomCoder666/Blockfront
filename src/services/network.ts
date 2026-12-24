import type { ClientMessage, LoadoutSelection, ServerMessage, SkinSelection } from '../shared/types';

type MessageListener = (msg: ServerMessage) => void;
type StatusListener = (status: 'connecting' | 'connected' | 'reconnecting' | 'disconnected') => void;

export class BlockfrontNetwork {
  private ws: WebSocket | null = null;
  private listeners = new Set<MessageListener>();
  private statusListeners = new Set<StatusListener>();
  private reconnectTimer: number | null = null;
  private intentionalClose = false;
  private lastIdentify: {
    playerId: string;
    callsign: string;
    loadout: LoadoutSelection;
    skins: SkinSelection;
    mmr?: number;
    prestige?: number;
  } | null = null;
  private reconnectToken: string | undefined;
  public status: 'connecting' | 'connected' | 'reconnecting' | 'disconnected' = 'disconnected';

  private setStatus(next: typeof this.status) {
    this.status = next;
    this.statusListeners.forEach((fn) => fn(next));
  }

  public onMessage(fn: MessageListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  public onStatus(fn: StatusListener): () => void {
    this.statusListeners.add(fn);
    fn(this.status);
    return () => this.statusListeners.delete(fn);
  }

  public connect(identity: {
    playerId: string;
    callsign: string;
    loadout: LoadoutSelection;
    skins: SkinSelection;
    mmr?: number;
    prestige?: number;
  }) {
    this.lastIdentify = identity;
    this.intentionalClose = false;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      this.sendIdentify();
      return;
    }
    this.openSocket();
  }

  private openSocket() {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const configuredUrl = (import.meta.env.VITE_WS_URL as string | undefined)?.trim();
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = configuredUrl || `${proto}//${window.location.host}/ws`;
    this.setStatus(this.reconnectToken ? 'reconnecting' : 'connecting');

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.setStatus('connected');
        this.sendIdentify();
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as ServerMessage;
          if (msg.type === 'auth:ok') {
            this.reconnectToken = msg.reconnectToken;
          }
          this.listeners.forEach((fn) => fn(msg));
        } catch {
          // ignore malformed packet
        }
      };

      ws.onclose = () => {
        if (this.ws === ws) this.ws = null;
        if (this.intentionalClose) {
          this.setStatus('disconnected');
          return;
        }
        this.setStatus('reconnecting');
        this.reconnectTimer = window.setTimeout(() => this.openSocket(), 1800);
      };

      ws.onerror = () => {
        ws.close();
      };
    } catch {
      this.setStatus('disconnected');
    }
  }

  private sendIdentify() {
    if (!this.lastIdentify) return;
    this.send({
      type: 'auth:identify',
      playerId: this.lastIdentify.playerId,
      callsign: this.lastIdentify.callsign,
      loadout: this.lastIdentify.loadout,
      skins: this.lastIdentify.skins,
      mmr: this.lastIdentify.mmr,
      prestige: this.lastIdentify.prestige,
      reconnectToken: this.reconnectToken,
    });
  }

  public send(msg: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  public disconnect() {
    this.intentionalClose = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
    this.setStatus('disconnected');
  }
}

export const gameNetwork = new BlockfrontNetwork();
