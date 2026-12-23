/* The 114 sūrahs: their names, how many āyāt each has (in the Kufan count
   of Ḥafṣ ʿan ʿĀṣim, as in the Madinah muṣḥaf), whether it is Makkī or
   Madanī, and the juzʾ it begins in. The counts are those of the King Fahd
   Complex's text (content/quran/kfgqpc-hafs.json), and each juzʾ starts at
   one of its rubʿ signs (۞) or at a sūrah's first āyah: tests/quran.test.ts
   checks both against it. The Makkī/Madanī classification is the Madinah
   muṣḥaf's, as its index gives it; the names are written in this site's
   transliteration and vowelling. */

export interface Surah {
  /** 1–114. */
  n: number;
  /** The name in Arabic, vowelled, without "sūrah". */
  ar: string;
  /** The name in this site's transliteration (al-Baqarah, Yā Sīn). */
  en: string;
  /** What the name means, in English. */
  meaning: string;
  /** How many āyāt it has. */
  ayat: number;
  /** Makkī (revealed before the Hijrah) or Madanī (after it). */
  revealed: 'Makkī' | 'Madanī';
  /** The juzʾ its first āyah is in. */
  juz: number;
}

type Row = [ar: string, en: string, meaning: string, ayat: number, revealed: 'm' | 'd', juz: number];
const ROWS: Row[] = [
  ['الْفَاتِحَة', 'al-Fātiḥah', 'The Opening', 7, 'm', 1],
  ['الْبَقَرَة', 'al-Baqarah', 'The Cow', 286, 'd', 1],
  ['آلِ عِمْرَان', 'Āl ʿImrān', 'The Family of ʿImrān', 200, 'd', 3],
  ['النِّسَاء', 'al-Nisāʾ', 'Women', 176, 'd', 4],
  ['الْمَائِدَة', 'al-Māʾidah', 'The Table Spread', 120, 'd', 6],
  ['الْأَنْعَام', 'al-Anʿām', 'Livestock', 165, 'm', 7],
  ['الْأَعْرَاف', 'al-Aʿrāf', 'The Heights', 206, 'm', 8],
  ['الْأَنْفَال', 'al-Anfāl', 'The Spoils of War', 75, 'd', 9],
  ['التَّوْبَة', 'al-Tawbah', 'Repentance', 129, 'd', 10],
  ['يُونُس', 'Yūnus', 'Jonah', 109, 'm', 11],
  ['هُود', 'Hūd', 'Hūd', 123, 'm', 11],
  ['يُوسُف', 'Yūsuf', 'Joseph', 111, 'm', 12],
  ['الرَّعْد', 'al-Raʿd', 'Thunder', 43, 'd', 13],
  ['إِبْرَاهِيم', 'Ibrāhīm', 'Abraham', 52, 'm', 13],
  ['الْحِجْر', 'al-Ḥijr', 'The Rocky Tract', 99, 'm', 14],
  ['النَّحْل', 'al-Naḥl', 'The Bee', 128, 'm', 14],
  ['الْإِسْرَاء', 'al-Isrāʾ', 'The Night Journey', 111, 'm', 15],
  ['الْكَهْف', 'al-Kahf', 'The Cave', 110, 'm', 15],
  ['مَرْيَم', 'Maryam', 'Mary', 98, 'm', 16],
  ['طه', 'Ṭā Hā', 'Ṭā Hā', 135, 'm', 16],
  ['الْأَنْبِيَاء', 'al-Anbiyāʾ', 'The Prophets', 112, 'm', 17],
  ['الْحَجّ', 'al-Ḥajj', 'The Pilgrimage', 78, 'd', 17],
  ['الْمُؤْمِنُون', 'al-Muʾminūn', 'The Believers', 118, 'm', 18],
  ['النُّور', 'al-Nūr', 'Light', 64, 'd', 18],
  ['الْفُرْقَان', 'al-Furqān', 'The Criterion', 77, 'm', 18],
  ['الشُّعَرَاء', 'al-Shuʿarāʾ', 'The Poets', 227, 'm', 19],
  ['النَّمْل', 'al-Naml', 'The Ants', 93, 'm', 19],
  ['الْقَصَص', 'al-Qaṣaṣ', 'The Story', 88, 'm', 20],
  ['الْعَنْكَبُوت', 'al-ʿAnkabūt', 'The Spider', 69, 'm', 20],
  ['الرُّوم', 'al-Rūm', 'The Romans', 60, 'm', 21],
  ['لُقْمَان', 'Luqmān', 'Luqmān', 34, 'm', 21],
  ['السَّجْدَة', 'al-Sajdah', 'Prostration', 30, 'm', 21],
  ['الْأَحْزَاب', 'al-Aḥzāb', 'The Confederates', 73, 'd', 21],
  ['سَبَأ', 'Sabaʾ', 'Sheba', 54, 'm', 22],
  ['فَاطِر', 'Fāṭir', 'The Originator', 45, 'm', 22],
  ['يس', 'Yā Sīn', 'Yā Sīn', 83, 'm', 22],
  ['الصَّافَّات', 'al-Ṣāffāt', 'Those Ranged in Rows', 182, 'm', 23],
  ['ص', 'Ṣād', 'Ṣād', 88, 'm', 23],
  ['الزُّمَر', 'al-Zumar', 'The Throngs', 75, 'm', 23],
  ['غَافِر', 'Ghāfir', 'The Forgiver', 85, 'm', 24],
  ['فُصِّلَت', 'Fuṣṣilat', 'Made Distinct', 54, 'm', 24],
  ['الشُّورَى', 'al-Shūrā', 'Consultation', 53, 'm', 25],
  ['الزُّخْرُف', 'al-Zukhruf', 'Ornaments of Gold', 89, 'm', 25],
  ['الدُّخَان', 'al-Dukhān', 'Smoke', 59, 'm', 25],
  ['الْجَاثِيَة', 'al-Jāthiyah', 'Kneeling', 37, 'm', 25],
  ['الْأَحْقَاف', 'al-Aḥqāf', 'The Sand Dunes', 35, 'm', 26],
  ['مُحَمَّد', 'Muḥammad', 'Muḥammad', 38, 'd', 26],
  ['الْفَتْح', 'al-Fatḥ', 'Victory', 29, 'd', 26],
  ['الْحُجُرَات', 'al-Ḥujurāt', 'The Private Rooms', 18, 'd', 26],
  ['ق', 'Qāf', 'Qāf', 45, 'm', 26],
  ['الذَّارِيَات', 'al-Dhāriyāt', 'The Scattering Winds', 60, 'm', 26],
  ['الطُّور', 'al-Ṭūr', 'The Mount', 49, 'm', 27],
  ['النَّجْم', 'al-Najm', 'The Star', 62, 'm', 27],
  ['الْقَمَر', 'al-Qamar', 'The Moon', 55, 'm', 27],
  ['الرَّحْمَٰن', 'al-Raḥmān', 'The Most Merciful', 78, 'd', 27],
  ['الْوَاقِعَة', 'al-Wāqiʿah', 'The Inevitable Event', 96, 'm', 27],
  ['الْحَدِيد', 'al-Ḥadīd', 'Iron', 29, 'd', 27],
  ['الْمُجَادِلَة', 'al-Mujādilah', 'She Who Disputes', 22, 'd', 28],
  ['الْحَشْر', 'al-Ḥashr', 'The Gathering', 24, 'd', 28],
  ['الْمُمْتَحَنَة', 'al-Mumtaḥanah', 'She Who Is Examined', 13, 'd', 28],
  ['الصَّفّ', 'al-Ṣaff', 'The Ranks', 14, 'd', 28],
  ['الْجُمُعَة', 'al-Jumuʿah', 'Friday', 11, 'd', 28],
  ['الْمُنَافِقُون', 'al-Munāfiqūn', 'The Hypocrites', 11, 'd', 28],
  ['التَّغَابُن', 'al-Taghābun', 'Mutual Loss and Gain', 18, 'd', 28],
  ['الطَّلَاق', 'al-Ṭalāq', 'Divorce', 12, 'd', 28],
  ['التَّحْرِيم', 'al-Taḥrīm', 'Prohibition', 12, 'd', 28],
  ['الْمُلْك', 'al-Mulk', 'Dominion', 30, 'm', 29],
  ['الْقَلَم', 'al-Qalam', 'The Pen', 52, 'm', 29],
  ['الْحَاقَّة', 'al-Ḥāqqah', 'The Inevitable Reality', 52, 'm', 29],
  ['الْمَعَارِج', 'al-Maʿārij', 'The Ascending Stairways', 44, 'm', 29],
  ['نُوح', 'Nūḥ', 'Noah', 28, 'm', 29],
  ['الْجِنّ', 'al-Jinn', 'The Jinn', 28, 'm', 29],
  ['الْمُزَّمِّل', 'al-Muzzammil', 'The Enwrapped One', 20, 'm', 29],
  ['الْمُدَّثِّر', 'al-Muddaththir', 'The Cloaked One', 56, 'm', 29],
  ['الْقِيَامَة', 'al-Qiyāmah', 'The Resurrection', 40, 'm', 29],
  ['الْإِنْسَان', 'al-Insān', 'Man', 31, 'd', 29],
  ['الْمُرْسَلَات', 'al-Mursalāt', 'Those Sent Forth', 50, 'm', 29],
  ['النَّبَأ', 'al-Nabaʾ', 'The Tidings', 40, 'm', 30],
  ['النَّازِعَات', 'al-Nāziʿāt', 'Those Who Pull Out', 46, 'm', 30],
  ['عَبَسَ', 'ʿAbasa', 'He Frowned', 42, 'm', 30],
  ['التَّكْوِير', 'al-Takwīr', 'The Folding Up', 29, 'm', 30],
  ['الِانْفِطَار', 'al-Infiṭār', 'The Splitting Open', 19, 'm', 30],
  ['الْمُطَفِّفِين', 'al-Muṭaffifīn', 'Those Who Give Short Measure', 36, 'm', 30],
  ['الِانْشِقَاق', 'al-Inshiqāq', 'The Splitting Asunder', 25, 'm', 30],
  ['الْبُرُوج', 'al-Burūj', 'The Constellations', 22, 'm', 30],
  ['الطَّارِق', 'al-Ṭāriq', 'The Night Visitor', 17, 'm', 30],
  ['الْأَعْلَى', 'al-Aʿlā', 'The Most High', 19, 'm', 30],
  ['الْغَاشِيَة', 'al-Ghāshiyah', 'The Overwhelming Event', 26, 'm', 30],
  ['الْفَجْر', 'al-Fajr', 'The Dawn', 30, 'm', 30],
  ['الْبَلَد', 'al-Balad', 'The City', 20, 'm', 30],
  ['الشَّمْس', 'al-Shams', 'The Sun', 15, 'm', 30],
  ['اللَّيْل', 'al-Layl', 'The Night', 21, 'm', 30],
  ['الضُّحَى', 'al-Ḍuḥā', 'The Morning Brightness', 11, 'm', 30],
  ['الشَّرْح', 'al-Sharḥ', 'The Expansion', 8, 'm', 30],
  ['التِّين', 'al-Tīn', 'The Fig', 8, 'm', 30],
  ['الْعَلَق', 'al-ʿAlaq', 'The Clinging Clot', 19, 'm', 30],
  ['الْقَدْر', 'al-Qadr', 'Power', 5, 'm', 30],
  ['الْبَيِّنَة', 'al-Bayyinah', 'The Clear Proof', 8, 'd', 30],
  ['الزَّلْزَلَة', 'al-Zalzalah', 'The Earthquake', 8, 'd', 30],
  ['الْعَادِيَات', 'al-ʿĀdiyāt', 'The Chargers', 11, 'm', 30],
  ['الْقَارِعَة', 'al-Qāriʿah', 'The Striking Calamity', 11, 'm', 30],
  ['التَّكَاثُر', 'al-Takāthur', 'Rivalry in Increase', 8, 'm', 30],
  ['الْعَصْر', 'al-ʿAṣr', 'Time', 3, 'm', 30],
  ['الْهُمَزَة', 'al-Humazah', 'The Slanderer', 9, 'm', 30],
  ['الْفِيل', 'al-Fīl', 'The Elephant', 5, 'm', 30],
  ['قُرَيْش', 'Quraysh', 'Quraysh', 4, 'm', 30],
  ['الْمَاعُون', 'al-Māʿūn', 'Small Kindnesses', 7, 'm', 30],
  ['الْكَوْثَر', 'al-Kawthar', 'Abundance', 3, 'm', 30],
  ['الْكَافِرُون', 'al-Kāfirūn', 'The Disbelievers', 6, 'm', 30],
  ['النَّصْر', 'al-Naṣr', 'Help', 3, 'd', 30],
  ['الْمَسَد', 'al-Masad', 'Palm Fibre', 5, 'm', 30],
  ['الْإِخْلَاص', 'al-Ikhlāṣ', 'Sincerity', 4, 'm', 30],
  ['الْفَلَق', 'al-Falaq', 'The Daybreak', 5, 'm', 30],
  ['النَّاس', 'al-Nās', 'Mankind', 6, 'm', 30],
];

export const SURAHS: readonly Surah[] = ROWS.map(([ar, en, meaning, ayat, revealed, juz], i) => (
  { n: i + 1, ar, en, meaning, ayat, revealed: revealed === 'm' ? 'Makkī' : 'Madanī', juz }));

/** Where each juzʾ begins: JUZ_STARTS[k-1] is juzʾ k's first [sūrah, āyah]. */
export const JUZ_STARTS: readonly (readonly [number, number])[] = [
  [1, 1], [2, 142], [2, 253], [3, 93], [4, 24], [4, 148], [5, 82], [6, 111], [7, 88], [8, 41],
  [9, 93], [11, 6], [12, 53], [15, 1], [17, 1], [18, 75], [21, 1], [23, 1], [25, 21], [27, 56],
  [29, 46], [33, 31], [36, 28], [39, 32], [41, 47], [46, 1], [51, 31], [58, 1], [67, 1], [78, 1],
];

/** The total number of āyāt: 6,236. */
export const AYAT_TOTAL = SURAHS.reduce((s, x) => s + x.ayat, 0);

export function surah(n: number): Surah | undefined {
  return Number.isInteger(n) ? SURAHS[n - 1] : undefined;
}

/** "Sūrat al-Baqarah". */
export function surahTitle(s: Surah): string {
  return `Sūrat ${s.en}`;
}

/** Where a sūrah is read and heard. */
export const QURAN_PATH = '/quran';
export function surahHref(n: number, ayah?: number): string {
  return `${QURAN_PATH}/${n}` + (ayah && ayah > 1 ? `#a${ayah}` : '');
}

/** Arabic-Indic digits, for āyah numbers in the text. */
export function arabicDigits(n: number): string {
  return String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]!);
}
