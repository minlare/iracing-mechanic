import type { OverlayApi } from '../core/api';

declare global {
  interface Window {
    overlay: OverlayApi;
  }
}
