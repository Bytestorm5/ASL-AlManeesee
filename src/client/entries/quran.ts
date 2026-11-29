/* /quran, the list of sūrahs: the common scripts, "continue listening", the
   search box and the marks for sūrahs saved on this device. */
import * as theme from '../theme.ts';
import * as storageGuard from '../storage-guard.ts';
import * as list from '../quran/list.ts';
import '../sw-register.ts';

theme.init();
storageGuard.init();
list.init();
