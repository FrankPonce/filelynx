interface ImportMetaEnv {
  /** Origin of the private workspace, e.g. https://work.filelynx.app (dev: http://localhost:5173). */
  readonly PUBLIC_WORKSPACE_ORIGIN?: string;
  /** Ad provider for public pages: off (default) | house. Third-party networks need founder approval and a CMP. */
  readonly PUBLIC_AD_PROVIDER?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
