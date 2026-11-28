/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare const __FK_BUILD_ID__: string

interface ImportMetaEnv {
  readonly VITE_METERED_TURN_API_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
