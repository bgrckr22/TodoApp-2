import { Injectable, NgZone, OnDestroy } from '@angular/core';
import * as signalR from '@microsoft/signalr';
import { BehaviorSubject, Subject } from 'rxjs';
import { MessageService } from 'primeng/api';

// ── Public types ─────────────────────────────────────────────────────────────

export interface NodeFocusInfo {
  nodeId:   string;
  userId:   string;
  userName: string;
  color:    string;
}

export interface RemoteNodeMove   { nodeId: string; x: number; y: number; }
export interface RemoteNodeUpdate { nodeId: string; title?: string; content?: string; color?: string; }

/** Single activity shown in the activity feed */
export interface CollabActivity {
  id:       string;
  icon:     string;   // emoji
  text:     string;   // e.g. "Hilal deleted a node"
  color:    string;   // user colour
  at:       Date;
}

/** Round-robin colours for collaborators */
const COLLAB_COLORS = [
  '#ef4444','#f97316','#eab308','#22c55e',
  '#3b82f6','#8b5cf6','#ec4899','#06b6d4',
];

@Injectable({ providedIn: 'root' })
export class CollaborationService implements OnDestroy {

  // ── Streams consumed by BoardComponent ───────────────────────────────────

  /** nodeId → focus info for all remotely-focused nodes */
  readonly focusedNodes$  = new BehaviorSubject<Map<string, NodeFocusInfo>>(new Map());

  readonly nodeMoved$    = new Subject<RemoteNodeMove>();
  readonly nodeCreated$  = new Subject<any>();
  readonly nodeDeleted$  = new Subject<string>();
  readonly nodeUpdated$  = new Subject<RemoteNodeUpdate>();

  /** Party mode: number of users currently in the board (including self = 1) */
  readonly onlineCount$  = new BehaviorSubject<number>(1);

  /** Activity feed: last 8 actions */
  readonly activities$   = new BehaviorSubject<CollabActivity[]>([]);

  /** userName map: userId → name (for display when we only have userId) */
  private userNames = new Map<string, string>();

  // ── Internal ──────────────────────────────────────────────────────────────

  private hub: signalR.HubConnection | null = null;
  currentBoardId: string | null = null;

  private colorMap  = new Map<string, string>();
  private colorIdx  = 0;

  constructor(
    private zone: NgZone,
    private msg: MessageService,
  ) {}

  // ── Connect ───────────────────────────────────────────────────────────────

  async connect(hubUrl: string): Promise<void> {
    if (this.hub?.state === signalR.HubConnectionState.Connected) return;

    const token = localStorage.getItem('sbToken') ?? '';

    this.hub = new signalR.HubConnectionBuilder()
      .withUrl(hubUrl, {
        accessTokenFactory: () => localStorage.getItem('sbToken') ?? '',
        // Do NOT set skipNegotiation or force WebSockets — let SignalR
        // negotiate and fall back to SSE / long-polling automatically.
      })
      .withAutomaticReconnect([0, 2000, 5000, 10000])
      .configureLogging(signalR.LogLevel.Information)
      .build();

    this.registerHandlers();

    // Reconnect: re-join board after any automatic reconnect
    this.hub.onreconnected(() => {
      console.log('[Collab] Reconnected — rejoining board', this.currentBoardId);
      if (this.currentBoardId) this.hub?.invoke('JoinBoard', this.currentBoardId).catch(console.warn);
    });

    try {
      await this.hub.start();
      console.log('[Collab] Connected ✓ state=', this.hub.state);
    } catch (err) {
      console.error('[Collab] Connection FAILED:', err);
    }
  }

  async disconnect(): Promise<void> {
    if (this.currentBoardId) await this.leaveBoard(this.currentBoardId);
    await this.hub?.stop();
    this.hub = null;
  }

  ngOnDestroy(): void { this.disconnect(); }

  // ── Board room ────────────────────────────────────────────────────────────

  async joinBoard(boardId: string): Promise<void> {
    // Wait up to 6 s if the hub is still in the initial Connecting phase
    if (this.hub && this.hub.state === signalR.HubConnectionState.Connecting) {
      let waited = 0;
      while (this.hub.state === signalR.HubConnectionState.Connecting && waited < 6000) {
        await new Promise(r => setTimeout(r, 300));
        waited += 300;
      }
    }

    if (this.hub?.state !== signalR.HubConnectionState.Connected) {
      console.warn('[Collab] joinBoard skipped — hub not connected, state:', this.hub?.state);
      return;
    }

    if (this.currentBoardId && this.currentBoardId !== boardId)
      await this.leaveBoard(this.currentBoardId);

    this.currentBoardId = boardId;
    this.focusedNodes$.next(new Map());
    this.resetPartyState();
    await this.hub.invoke('JoinBoard', boardId).catch(console.warn);
    console.log('[Collab] Joined board:', boardId);
  }

  async leaveBoard(boardId: string): Promise<void> {
    if (this.hub?.state !== signalR.HubConnectionState.Connected) return;
    await this.hub.invoke('LeaveBoard', boardId).catch(console.warn);
    this.currentBoardId = null;
    this.focusedNodes$.next(new Map());
  }

  // ── Party mode ────────────────────────────────────────────────────────────

  /** True only when at least one other user is in the same board. */
  get isPartyActive(): boolean { return this.onlineCount$.value > 1; }

  // ── Send events ───────────────────────────────────────────────────────────

  /** Replace old single FocusNode/BlurNode — sends the FULL selection atomically */
  updateFocus(nodeIds: string[]): void {
    if (!this.currentBoardId || !this.isPartyActive) return;
    this.hub?.invoke('UpdateFocus', this.currentBoardId, nodeIds).catch(() => {});
  }

  /** Convenience: clear all focus for this user */
  clearFocus(): void { this.updateFocus([]); }

  // Keep old names as aliases so existing call sites still compile temporarily
  sendFocusNode(nodeId: string): void { this.updateFocus([nodeId]); }
  sendBlurNode(_nodeId: string): void  { this.updateFocus([]); }

  sendNodeMoved(nodeId: string, x: number, y: number): void {
    if (!this.currentBoardId || !this.isPartyActive) return;
    this.hub?.invoke('NodeMoved', this.currentBoardId, nodeId, x, y).catch(() => {});
  }

  sendNodeCreated(nodeJson: string): void {
    if (!this.currentBoardId || !this.isPartyActive) return;
    this.hub?.invoke('NodeCreated', this.currentBoardId, nodeJson).catch(() => {});
  }

  sendNodeDeleted(nodeId: string): void {
    if (!this.currentBoardId || !this.isPartyActive) return;
    this.hub?.invoke('NodeDeleted', this.currentBoardId, nodeId).catch(() => {});
  }

  sendNodeUpdated(nodeId: string, title?: string, content?: string, color?: string): void {
    if (!this.currentBoardId || !this.isPartyActive) return;
    // Only send explicitly provided values — never send null/undefined content
    // (a null content would make Upload nodes on the receiver appear empty/deleted)
    const t = title   !== undefined ? title   : null;
    const c = (content !== undefined && content !== null && content.length > 0) ? content : null;
    const k = color   !== undefined ? color   : null;
    if (t === null && c === null && k === null) return; // nothing to broadcast
    this.hub?.invoke('NodeUpdated', this.currentBoardId, nodeId, t, c, k).catch(() => {});
  }

  // ── Incoming handlers ────────────────────────────────────────────────────

  private registerHandlers(): void {
    if (!this.hub) return;

    // ── Sent to new joiner: snapshot of who's already in the room ─────────
    this.hub.on('ExistingMembers',
      (members: Array<{ userId: string; userName: string }>) => {
        this.zone.run(() => {
          members.forEach(m => this.userNames.set(m.userId, m.userName));
          this.onlineCount$.next(1 + members.length); // self + existing
        });
      });

    // ── User presence ─────────────────────────────────────────────────────
    this.hub.on('UserJoined', (userId: string, userName: string) => {
      this.zone.run(() => {
        this.userNames.set(userId, userName);
        this.onlineCount$.next(this.onlineCount$.value + 1);
        // Activity feed notification only (no extra toast — avoids duplicate)
        this.pushActivity({ icon: '👋', text: `${userName} joined`, color: this.getColor(userId) });
      });
    });

    this.hub.on('UserLeft', (userId: string) => {
      this.zone.run(() => {
        const name = this.userNames.get(userId) ?? 'Someone';
        this.onlineCount$.next(Math.max(1, this.onlineCount$.value - 1));
        this.pushActivity({ icon: '🚪', text: `${name} left`, color: this.getColor(userId) });
        // Remove node focus for this user
        const map = new Map(this.focusedNodes$.value);
        let changed = false;
        map.forEach((info, nodeId) => {
          if (info.userId === userId) { map.delete(nodeId); changed = true; }
        });
        if (changed) this.focusedNodes$.next(map);
        this.colorMap.delete(userId);
        this.userNames.delete(userId);
      });
    });

    // ── Node focus (array-based — hub sends full selection delta) ─────────
    this.hub.on('RemoteNodeFocused',
      (nodeIds: string[], userId: string, userName: string) => {
        this.zone.run(() => {
          const map = new Map(this.focusedNodes$.value);
          const color = this.getColor(userId);
          nodeIds.forEach(nodeId =>
            map.set(nodeId, { nodeId, userId, userName, color }));
          this.focusedNodes$.next(map);
        });
      });

    this.hub.on('RemoteNodeBlurred', (nodeIds: string[], userId: string) => {
      this.zone.run(() => {
        const map = new Map(this.focusedNodes$.value);
        let changed = false;
        nodeIds.forEach(nodeId => {
          if (map.get(nodeId)?.userId === userId) { map.delete(nodeId); changed = true; }
        });
        if (changed) this.focusedNodes$.next(map);
      });
    });

    // ── Node change events ────────────────────────────────────────────────
    this.hub.on('RemoteNodeMoved', (nodeId: string, x: number, y: number, userId: string) => {
      this.zone.run(() => {
        this.nodeMoved$.next({ nodeId, x, y });
        // No activity feed for moves — too noisy
      });
    });

    this.hub.on('RemoteNodeCreated', (nodeJson: string, userId: string) => {
      this.zone.run(() => {
        try {
          const node = JSON.parse(nodeJson);
          this.nodeCreated$.next(node);
          const name = this.userNames.get(userId) ?? 'Someone';
          const type = this.nodeTypeLabel(node.type);
          this.pushActivity({ icon: '✨', text: `${name} created a ${type}`, color: this.getColor(userId) });
        } catch {}
      });
    });

    this.hub.on('RemoteNodeDeleted', (nodeId: string, userId: string) => {
      this.zone.run(() => {
        this.nodeDeleted$.next(nodeId);
        const name = this.userNames.get(userId) ?? 'Someone';
        this.pushActivity({ icon: '🗑️', text: `${name} deleted a node`, color: this.getColor(userId) });
      });
    });

    this.hub.on('RemoteNodeUpdated',
      (nodeId: string, title: string, content: string, color: string, userId: string) => {
        this.zone.run(() => {
          this.nodeUpdated$.next({ nodeId, title, content, color });
          const name = this.userNames.get(userId) ?? 'Someone';
          if (title) this.pushActivity({ icon: '✏️', text: `${name} renamed to "${title}"`, color: this.getColor(userId) });
        });
      });
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private getColor(userId: string): string {
    if (!this.colorMap.has(userId)) {
      this.colorMap.set(userId, COLLAB_COLORS[this.colorIdx++ % COLLAB_COLORS.length]);
    }
    return this.colorMap.get(userId)!;
  }

  /** Push to activity feed, keep last 8 */
  pushActivity(a: Omit<CollabActivity, 'id' | 'at'>): void {
    const act: CollabActivity = { ...a, id: crypto.randomUUID(), at: new Date() };
    const list = [act, ...this.activities$.value].slice(0, 8);
    this.activities$.next(list);
  }

  private nodeTypeLabel(type: number): string {
    const labels: Record<number, string> = { 0:'document', 1:'column', 2:'note', 3:'todo', 4:'image', 6:'drawing', 7:'link', 8:'file' };
    return labels[type] ?? 'node';
  }

  /** Reset party mode state when leaving a board */
  resetPartyState(): void {
    this.onlineCount$.next(1);
    this.activities$.next([]);
    this.userNames.clear();
  }
}
