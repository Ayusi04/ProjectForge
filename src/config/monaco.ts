import { loader } from '@monaco-editor/react';

export const MONACO_VS_PATH = '/monaco/vs';

let isConfigured = false;

/**
 * Configures @monaco-editor/react's AMD loader once to load Monaco assets
 * from the application's own origin (/monaco/vs) instead of the default CDN.
 */
export function configureMonacoLoader(): void {
  if (isConfigured) return;
  loader.config({
    paths: {
      vs: MONACO_VS_PATH,
    },
  });
  isConfigured = true;
}

configureMonacoLoader();
