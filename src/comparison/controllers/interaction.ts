import { isSyncEvent } from '../../common/protocol';
import { previewNumber } from '../../preview/utils';

import type { MessageBridge } from '../../common/bridge';
import type { SyncAction, SyncCommand } from '../../common/protocol';

export interface InteractionState {
  enabled: boolean;
  error: string;
  paused: Record<number, string>;
  primaryId: number;
  revision: number;
  waiting: boolean;
}

interface PreviewLink {
  bridge: MessageBridge;
  ready: boolean;
}

export class InteractionController {
  private readonly links = new Map<number, PreviewLink>();
  private readonly pending: SyncAction[] = [];
  private readonly previews: Set<number>;

  private actionTimer?: number;
  private active?: { awaiting: Set<number>; id: number };
  private lastActionId = 0;

  constructor(
    previewIds: number[],
    private state: InteractionState,
    private readonly notifyAction: (action: SyncAction) => void,
    private readonly notifyConnectionsChange: (ids: number[], readyIds: number[], primaryId: number) => void,
    private readonly notifyStateChange: (state: InteractionState) => void,
  ) {
    this.previews = new Set(previewIds);
  }

  get busy() {
    return this.state.waiting || Boolean(this.active || this.pending.length);
  }

  private get allReady() {
    return [...this.previews].every(id => this.links.get(id)?.ready);
  }

  private get followers() {
    return [...this.previews].filter(id => id !== this.state.primaryId && this.links.get(id)?.ready && !this.state.paused[id]);
  }

  addPreview(previewId: number) {
    if (this.previews.has(previewId)) return;
    this.previews.add(previewId);
    if (this.state.enabled) this.restart();
    else this.refreshConnections();
  }

  attach(previewId: number, bridge: MessageBridge) {
    if (!this.previews.has(previewId)) {
      bridge.close();
      return () => {};
    }
    this.links.get(previewId)?.bridge.close();
    const link = { bridge, ready: false };
    this.links.set(previewId, link);
    this.refreshConnections();
    bridge.subscribe((data) => {
      if (this.links.get(previewId) !== link || !isSyncEvent(data)) return;
      if (data.type === 'ready') {
        link.ready = true;
        this.refreshConnections();
      } else if (data.type === 'action') {
        if (!this.allReady || previewId !== this.state.primaryId || !this.state.enabled || !this.followers.length) return;
        if (data.action.type === 'drag' && this.pending.at(-1)?.type === 'drag') this.pending[this.pending.length - 1] = data.action;
        else this.pending.push(data.action);
        this.advance();
      } else if (data.type === 'sync-error') {
        if (link.ready && previewId === this.state.primaryId && this.state.enabled) this.fail(`主面板同步失败：${data.error}`);
      } else if (this.active?.id === data.id && this.active.awaiting.delete(previewId)) {
        if (data.error) this.pause(previewId, data.error);
        if (this.active.awaiting.size === 0) this.completeAction();
      }
    });
    return () => {
      bridge.close();
      if (this.links.get(previewId) !== link) return;
      this.links.delete(previewId);
      this.refreshConnections();
    };
  }

  dispose() {
    this.clearPending();
    for (const { bridge } of this.links.values()) bridge.close();
    this.links.clear();
  }

  previewFailed(previewId: number) {
    const link = this.links.get(previewId);
    if (link) link.ready = false;
    this.refreshConnections();
  }

  removePreview(previewId: number) {
    if (this.previews.size <= 1 || !this.previews.has(previewId)) return false;
    this.links.get(previewId)?.bridge.close();
    this.links.delete(previewId);
    this.previews.delete(previewId);
    const previousPrimary = this.state.primaryId;
    const primaryId = this.previews.has(previousPrimary) ? previousPrimary : [...this.previews][0];
    const paused = { ...this.state.paused };
    delete paused[previewId];
    this.update({ primaryId, paused, error: '' });
    if (primaryId !== previousPrimary && Object.keys(paused).length) this.restart();
    else this.refreshConnections();
    return true;
  }

  restart() {
    for (const { bridge } of this.links.values()) bridge.close();
    this.links.clear();
    this.update({ revision: this.state.revision + 1, error: '', paused: {} });
    this.refreshConnections();
  }

  send(previewId: number, message: unknown) {
    this.links.get(previewId)?.bridge.send(message);
  }

  setEnabled(enabled: boolean) {
    if (enabled === this.state.enabled) return;
    this.update({ enabled, error: '', paused: {} });
    if (enabled) this.restart();
    else this.refreshConnections();
  }

  setPrimary(previewId: number) {
    if (!this.previews.has(previewId) || previewId === this.state.primaryId) return;
    this.update({ primaryId: previewId, error: '' });
    if (Object.keys(this.state.paused).length) this.restart();
    else this.refreshConnections();
  }

  private advance() {
    if (!this.state.enabled || this.active) return;
    const followers = this.followers;
    if (!followers.length) {
      this.configureSync();
      return;
    }
    const action = this.pending.shift();
    if (!action) return;
    const id = ++this.lastActionId;
    this.active = { id, awaiting: new Set(followers) };
    this.notifyAction(action);
    this.actionTimer = window.setTimeout(() => {
      for (const previewId of this.active?.awaiting ?? []) this.pause(previewId, '操作同步超时');
      this.completeAction();
    }, 7000);
    for (const previewId of followers) this.send(previewId, { type: 'apply', id, action });
  }

  private clearPending() {
    window.clearTimeout(this.actionTimer);
    this.active = undefined;
    this.pending.length = 0;
  }

  private completeAction() {
    window.clearTimeout(this.actionTimer);
    this.active = undefined;
    this.advance();
  }

  private configureSync() {
    this.clearPending();
    const enabled = this.state.enabled && this.allReady && this.followers.length > 0;
    for (const [previewId, link] of this.links) {
      const command: SyncCommand = { type: 'sync', enabled: enabled && link.ready && !this.state.paused[previewId], primary: previewId === this.state.primaryId };
      this.send(previewId, command);
    }
  }

  private fail(error: string) {
    this.update({ enabled: false, error, paused: {} });
    this.refreshConnections();
  }

  private pause(previewId: number, reason: string) {
    const position = [...this.previews].indexOf(previewId) + 1;
    this.send(previewId, { type: 'sync', enabled: false, primary: false });
    this.update({
      paused: { ...this.state.paused, [previewId]: reason },
      error: `预览面板 ${previewNumber(position)} 同步已暂停：${reason}`,
    });
  }

  private refreshConnections() {
    this.update({ waiting: this.state.enabled && !this.allReady });
    this.configureSync();
    this.notifyConnectionsChange([...this.previews], [...this.links].filter(([, link]) => link.ready).map(([id]) => id), this.state.primaryId);
  }

  private update(patch: Partial<InteractionState>) {
    this.state = { ...this.state, ...patch };
    this.notifyStateChange(this.state);
  }
}
