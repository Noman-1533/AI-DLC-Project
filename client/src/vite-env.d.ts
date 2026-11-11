/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "false" leaves the training simulation panel out of the build (story 007). */
  readonly VITE_TRAINING_PANEL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
