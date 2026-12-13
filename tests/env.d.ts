declare module 'cloudflare:workers' {
  interface ProvidedEnv extends Env {
    ADMIN_PASSWORD: string;
    QURAN_UPLOAD_TOKEN: string;
  }
}

/* Vite's raw-text import, as the pages use it for the Qurʾān text. */
declare module '*?raw' {
  const text: string;
  export default text;
}
