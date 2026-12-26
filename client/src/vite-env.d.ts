/// <reference types="vite/client" />

declare module 'interestfor';
declare module '@oddbird/popover-polyfill';

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
}
