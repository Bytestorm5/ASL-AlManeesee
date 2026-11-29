/* A sūrah's page: the common scripts and the recitation player. */
import * as theme from '../theme.ts';
import * as storageGuard from '../storage-guard.ts';
import * as player from '../quran/player.ts';
import '../sw-register.ts';

theme.init();
storageGuard.init();
player.init();
