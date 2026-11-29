import { describe, expect, it } from 'vitest';
import type {
  AdminCleanupRow,
  AdminSpeechLatencyRow,
  AdminSpeechModel,
  AdminSpeechView,
} from '../../admin/speech/types';
import { adminSpeech } from './adminSpeech';

const keys = <T>(table: Record<keyof T, true>) => Object.keys(table).sort();
const sorted = (value: object) => Object.keys(value).sort();

const VIEW = keys<AdminSpeechView>({
  models: true,
  latency: true,
  cleanup: true,
  windowLabel: true,
});
const MODEL = keys<AdminSpeechModel>({
  id: true,
  purpose: true,
  languages: true,
  bytes: true,
  active: true,
  licence: true,
  addedLabel: true,
});
const ROW = keys<AdminSpeechLatencyRow>({
  sttModelId: true,
  translateModelId: true,
  lines: true,
  sttP50Ms: true,
  translateP50Ms: true,
  translateP95Ms: true,
  sendP50Ms: true,
  sendP95Ms: true,
  notTranslatedPercent: true,
});
const CLEANUP_ROW = keys<AdminCleanupRow>({
  modelId: true,
  lines: true,
  p50Ms: true,
  p95Ms: true,
  cleanedPercent: true,
  droppedPercent: true,
  fallbackPercent: true,
});

describe('admin-speech.json', () => {
  it('matches AdminSpeechView', () => {
    const view = adminSpeech();
    expect(sorted(view)).toEqual(VIEW);
    expect(view.windowLabel).toBe('Last 30 days');
    for (const model of view.models) {
      expect(sorted(model)).toEqual(MODEL);
      expect(['stt', 'vad']).toContain(model.purpose);
    }
    for (const row of view.latency) expect(sorted(row)).toEqual(ROW);
    expect(view.cleanup).toHaveLength(1);
    for (const row of view.cleanup) expect(sorted(row)).toEqual(CLEANUP_ROW);
  });

  it('has one active voice detector and a delivered-as-heard row', () => {
    const view = adminSpeech();
    expect(view.models.filter((m) => m.purpose === 'vad' && m.active)).toHaveLength(1);
    expect(view.models.find((m) => m.purpose === 'vad')?.languages).toEqual([]);
    expect(view.latency.some((row) => row.translateModelId === null)).toBe(true);
  });

  it('hands out copies a test may change', () => {
    adminSpeech().models[0].active = false;
    expect(adminSpeech().models[0].active).toBe(true);
  });
});
