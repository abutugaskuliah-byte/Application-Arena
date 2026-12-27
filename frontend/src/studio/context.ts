/** Kontrak antar-bagian studio supaya panel tidak saling bergantung. */

import type { LocalAsset } from '../lib/idb';
import type { Camera, ClipRecorder } from '../lib/camera';
import type { SessionStore, Mutator } from '../lib/state';
import type { AppSettings, EditorTab, Layout, SessionState } from '../lib/types';

export type Step = 'layout' | 'photos' | 'editor';
export type NotifyType = 'info' | 'success' | 'error';

export interface StudioCtx {
  readonly mode: 'booth' | 'manual';
  readonly root: HTMLElement;
  readonly store: SessionStore;
  settings: AppSettings;
  layouts: Layout[];
  readonly canvas: HTMLCanvasElement;
  readonly camera: Camera;
  readonly clip: ClipRecorder;
  images: Map<string, CanvasImageSource>;
  fonts: Map<number, string>;
  selection: { stickerId: string | null; textId: string | null };

  state(): SessionState;
  mutate(fn: Mutator, reason?: string): void;
  live(fn: Mutator, reason?: string): void;
  beginGesture(): void;
  endGesture(): void;
  renderPreview(): void;
  rerenderPanel(): void;
  render(): void;
  setTab(tab: EditorTab): void;
  setStep(step: Step): void;
  notify(message: string, type?: NotifyType): void;
  busy<T>(label: string, task: () => Promise<T>): Promise<T>;
  refreshAssetImages(urls: Array<string | null | undefined>): Promise<void>;
  reloadAssetList(): Promise<void>;
  select(kind: 'sticker' | 'text' | null, id?: string | null): void;
  saveLocalAsset(kind: LocalAsset['kind'], name: string, dataUrl: string, mime?: string): Promise<LocalAsset | null>;
  listLocalAssets(kind: LocalAsset['kind']): Promise<LocalAsset[]>;
  removeLocalAsset(id: string): Promise<void>;
  loadFont(fontId: number): Promise<void>;
  goDone(): void;
  requestNewSession(): void;
  markDownloaded(): void;
  updateSettings(settings: AppSettings): void;
}
