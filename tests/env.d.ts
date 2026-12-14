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

/* Vite's inline-asset import: the file as a base64 data: URL. */
declare module '*?inline' {
  const dataUrl: string;
  export default dataUrl;
}
