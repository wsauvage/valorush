/// <reference types="vite/client" />

// Typage des variables VITE_ consommées par la synchro borne → API
// (voir game/.env.example, main.ts, docs/serveur.md). Toutes optionnelles :
// leur absence désactive simplement la synchro (no-op), cf. main.ts.
interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_API_KEY?: string;
  readonly VITE_BORNE_ID?: string;
  readonly VITE_EVENT_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
