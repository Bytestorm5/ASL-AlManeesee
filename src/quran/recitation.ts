/* The Shaykh's recitation: where each sūrah's audio is and when each of its
   āyāt is recited. content/quran/recitation.json is written by
   scripts/quran-timings.ts from the aligner's output (tools/quran-align);
   the audio itself is in R2, under the folder `audio` names, and served from
   /media/. A sūrah with no entry yet is shown as text alone.

   Read at build time by the pages, which put a sūrah's timings into its own
   page; no client bundle imports this. */
import { WITH_EXAMPLE } from '../config/example.ts';
import shaykh from '../../content/quran/recitation.json';
import fixture from '../../fixtures/quran-recitation.json';
import type { Recitation, SurahAudio } from './types.ts';

export type { Recitation, SurahAudio } from './types.ts';

/** The recitation this build plays: the Shaykh's, or the development fixture's. */
export const RECITATION: Recitation = (WITH_EXAMPLE ? fixture : shaykh) as unknown as Recitation;

export function surahAudio(n: number): SurahAudio | undefined {
  return RECITATION.surahs[String(n)];
}
export function audioUrl(a: SurahAudio): string {
  return RECITATION.audio + a.file;
}
/** How many sūrahs can be heard so far. */
export const RECITED = Object.keys(RECITATION.surahs).length;

/** "2 h 1 min", "7 min", "45 s". */
export function duration(sec: number): string {
  const m = Math.round(sec / 60);
  if (sec < 60) return `${Math.round(sec)} s`;
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}
