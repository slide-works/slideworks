import { api } from '../api/client';
import type { PreviewSetting, PreviewView } from './types';

// The person's own preview; anything else is a 404.
export const getPreview = (id: string) =>
  api.get<PreviewView>(`/api/previews/${encodeURIComponent(id)}`);

// Whether this server draws previews.
export const getPreviewSetting = () => api.get<PreviewSetting>('/api/preview-setting');
