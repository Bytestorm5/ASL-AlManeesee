/* The shape of a recitation's data (content/quran/recitation.json), shared by
   the pages and scripts/quran-timings.ts. */

export interface SurahAudio {
  /** The file in the recitation's audio folder, e.g. "002.m4a". */
  file: string;
  /** Its size in bytes, so a reader knows what saving it will cost. */
  bytes: number;
  /** Its length in seconds. */
  dur: number;
  /** The opening before āyah 1 (the istiʿādhah, the basmalah): [start, end] in seconds. */
  intro?: [number, number] | null;
  /** Each āyah's [start, end] in seconds: where his voice begins and where it stops. */
  ayat: [number, number][];
}

export interface Recitation {
  /** Who recites, as the pages name him. */
  reciter: string;
  /** "Ḥafṣ ʿan ʿĀṣim". */
  riwayah: string;
  /** "Murattal". */
  style: string;
  /** The folder the audio is served from: /media/quran/<id>/v<k>/. A new
      encoding of the files goes to a new v<k>, so a cached file is never stale. */
  audio: string;
  /** By sūrah number. */
  surahs: Record<string, SurahAudio>;
}
