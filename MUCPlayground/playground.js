// MUCPlayground page logic: editor, examples, attached files and audio plumbing.
// The engine itself runs in engine-worker.js; audio is played by pcm-worklet.js.

import { Highlighter, highlightLine, suggestionsAt, PART_LETTERS, PART_COLORS, opl4Color } from './editor-assist.js';
import { explain, readableText, tooDeep } from './diagnostics.js';
import { silentParts, shortMorphs, numberless, endlessMacro } from './silence-check.js';
import { waveAt, globalWave, drawWave } from './wave-preview.js';
import { voiceAt, writeBraceVoice, drawVoice, OP_COLORS, ALGS, FIELDS as FM_FIELDS } from './fm-preview.js';
import { WaveEditor } from './wave-editor.js';
import { FmEditor, formatVoice, INIT as INIT_VOICE } from './fm-editor.js';
import { noteLists, tableAt, writeTable, drawTable, drawSteps, ktStarts, clockMs, layout as tableLayout, valueRange as tableRange } from './opl4-table.js';
import { TableEditor, tableTitle, tableProblem, tableLength } from './opl4-table-editor.js';
import { StepsEditor, stepsInfo } from './opl4-steps-editor.js';
import { MacroMap, macroTrial, replacedMacros } from './macro-use.js';
import { MacroEditor, macroText, placeName } from './macro-editor.js';
import { MacroSheet } from './macro-sheet.js';
import { Keyboard } from './keyboard.js';
import { Tracker } from './tracker.js';
import { ScopeView } from './scope-view.js';
import { isOpl4RomName, loadOpl4Rom, saveOpl4Rom, removeOpl4Rom, opl4RomFault } from './opl4-rom.js';
import { BankView } from './bank-view.js';
import { Manual } from './manual.js';
import { targetAt } from './manual-lookup.js';
import { TipBox } from './tip-box.js';
import { QuickRef } from './quick-ref.js';
import { encodeSong, decodeSong, encodeFile, decodeFile, sharedRequest, pageBase, EMBED_LIMIT, FILE_LIMIT } from './share.js';
import { mubPcm, mubPcmName, mubWithPcm } from './mub-pcm.js';
import { takeSamplesOut, putSamplesIn, samplesOutside, madeOfBank } from './mub-outside.js';
import { leanMub } from './mub-lean.js';
import { eightMub, eightPack, eightName } from './mub-eight.js';
import { isMgs } from './mgs-file.js';
import { mgsToMuc } from './mgs-to-muc.js';
import { parseMdx } from './mdx-file.js';
import { mdxToMuc } from './mdx-to-muc.js';
import { zip } from './zip.js';
import { mucVoices, voiceLines, writeDat as writeDatSlot, newDat as newDatBytes, readDat, voiceKey, importVoices } from './voice-bank.js';
import { readScwd, writeScwd, isScwd, mucWaves, waveLine, waveKey, waveShape, importWaves } from './scc-bank.js';
import { readPcmBank, putPcm, mucPcms, pcmLine, mucSamples, pcmKey, importPcm, encodeAdpcm, decodeAdpcm, resample, readWav, writeWav, wavFitsCompiler, NATIVE_RATE, noteRate as pcmNoteRate, SLOTS as PCM_SLOTS, RAM_SIZE } from './pcm-bank.js';
import { PcmEditor } from './pcm-editor.js';
import { OplEditor, drawPreview as drawOplPreview, computeWave as oplWave } from './opl-editor.js';
import { voiceAt as oplVoiceAt, formatVoice as formatOplVoice, carriers as oplCarriers, parseVoices as parseOplVoices, readFui as readOplFui, writeFui as writeOplFui, newVoice as newOplVoice, FUI_TYPE_OPL } from './opl-voice.js';
import { Opl4WaveEditor } from './opl4-wave-editor.js';
import { wavTags, instrumentFromTags, listenWaveMub, writeFui as writeWaveFui, forChip as waveForChip, noteSample, isNoiseName, volumeTl, LFO_HZ, VIB_CENTS, AM_DB, FUI_TYPE_MULTIPCM } from './opl4-wave.js';
import { newPack, readPack, writePack, fitName, fitNames, packSamples, isPack, importWaves as importWaveInstruments, instrumentFile, instrumentLines, quieterRanges, MAX_TEXT, instrumentWhole, instrumentState, leftOut, fitSample, instrumentSize, keptBlock, plainInstrument, PACK_SLOTS, PACK_EXT } from './opl4-pack.js';
import { TABLE_KINDS, PACK_TOP, songTop, tableRows, tableDef, tableItem, withTable, newTable, songTables, tableKey, voiceDef, voiceItem, oplVoiceKey, picksIn, pickAt, songPicks, pickedWith,
  renumberLines, oneLine, copyPack, tableUsers, freeTable, renumberTable, carryTables, timerMs, clockTimer, LISTEN_FILE, listenSong } from './opl4-pack-edit.js';
import { moveToPack, op3Voices, openKinds, rowPicks, sameMub, tableLines, tagPicks } from './opl4-move.js';
import { PACK_TEXT } from './pack-texts.js';
import { placeText } from './edit-place.js';
import { applyTips, bankTip } from './tooltips.js';
import { pickFolder, fromDropEntries, findRef, findSong, openRemembered } from './local-folder.js';
import { timeline, oplVoiceSource } from './mml-timeline.js';
import { lineSnippet, playsSomething, partLine, isOwnRow } from './line-play.js';
import { ChannelView, PANELS, SCALES, DEFAULT_SCALE, gunzipIfNeeded } from './chview/channel-view.js';
import { installTouchTaps } from './touch-tap.js';
import { Playlist } from './playlist.js';
import { ChannelKeys } from './channel-keys.js';
import { tickOf } from './chip-notes.js';
import { albumSongs, packAlbum } from './opl4-album.js';
import { albumFolder, shareWaves } from './mub-share.js';

// iPad / iPhone: a tap on a button presses it even while the page is busy redrawing.
installTouchTaps();

const SAMPLE_RATE = 44100;
const STORE_SOURCE = 'mucplayground.source';
const STORE_SONG = 'mucplayground.song';      // { name, current }: what the editor holds
const STORE_LANG = 'mucplayground.lang';
const STORE_VOLUME = 'mucplayground.volume';
const STORE_FONT = 'mucplayground.fontSize';
const STORE_UI = 'mucplayground.uiSize';
const STORE_SPLIT = 'mucplayground.split';
const STORE_MANUAL = 'mucplayground.manualBook';
const STORE_MANUAL_FOLLOW = 'mucplayground.manualFollow';
const STORE_TIPS = 'mucplayground.tips';
const STORE_MANUAL_SIZE = 'mucplayground.manualFontSize';
const STORE_KEYS = 'mucplayground.keys';      // { open, octave, source }
const STORE_PLAYLIST = 'mucplayground.playlist';   // '1' while playlist mode is on
const STORE_PLAYLIST_W = 'mucplayground.playlistWidth';
// A file's name with the Korean particle for how its last letter is read (.o4w를, .BIN을).
const josa = (name, open, closed) => name + (/[lmnr013678]$/i.test(name) ? closed : open);
let playlist = null;   // playlist.js, made once the page is set up
let loadedText = null; // the text as last loaded: your song counts as changed when it differs

const T = {
  en: {
    back: '← MUCOMSX', tagline: 'Write MUCOM88 MML, hear it right away',
    prevSong: 'Previous song in the playlist (in Random, the one played before)', nextSong: 'Next song in the playlist (in Random, another song at random)',
    loopOff: 'The loop button works with a playlist of two songs or more; a single song plays once (1+1).',
    loopOnce: 'Once', loopLoop: 'Loop', loopRandom: 'Random',
    loopOnceTip: 'Once: the song plays through and, if it has a loop, the loop once more (1+1), then fades out and the next song of the playlist follows; after the last song it stops. Click for Loop.',
    loopLoopTip: 'Loop: the song plays over and over until you stop it (a song without a loop starts again). Click for Random.',
    loopRandomTip: 'Random: the playlist\'s songs one after another in random order, each once (1+1). A single song plays once. Click for Once.',
    play: '▶ Play', pause: '❚❚ Pause', resume: '▶ Resume', stop: '■ Stop', volume: 'Volume', speed: 'Speed', examples: 'Examples', open: 'Open…',
    addFiles: 'Add voice / PCM', save: 'Save', saveTip: 'Save the song to your computer as .muc, .mub, .vgm, .mp3 or .wav (Ctrl+S saves the .muc at once)', saveTitle: (n) => `Save “${n}” as`, saveAsMuc: 'The MML text (Shift-JIS), for MUCOM88, MUCOMSX and this page (this song only)', saveAsMub: 'The compiled song with its voices, for MDPlayer and other MUCOM88 players (this song only)', saveAsVgm: 'What the song writes to the chips, for any VGM player (1+1 for a song with a loop, up to 60 minutes)', saveAsMp3: 'The sound, compressed, for any music player (1+1 and a fade-out for a song with a loop, up to 60 minutes)', saveAsWav: 'The sound as it is, 44.1 kHz 16-bit stereo (about 10 MB a minute; this song only)', mp3Title: 'MP3 quality', mp3Q_cbr192: '192 kbps', mp3Qd_cbr192: 'Constant bitrate: good quality, about 1.4 MB a minute', mp3Q_cbr320: '320 kbps', mp3Qd_cbr320: 'Constant bitrate: the best, about 2.3 MB a minute', mp3Q_cbr128: '128 kbps', mp3Qd_cbr128: 'Constant bitrate: smaller, about 0.9 MB a minute', mp3Q_vbr0: 'VBR V0', mp3Qd_vbr0: 'Variable bitrate, highest quality (about 245 kbps on average)', mp3Q_vbr2: 'VBR V2', mp3Qd_vbr2: 'Variable bitrate, standard (about 190 kbps on average)', audioTitle: (n) => `Making ${n}`, audioStarting: 'Starting the engine…', audioProgress: (time, loop) => `Rendering: ${time}${loop ? ` (loop ${loop})` : ''}`, audioEncoding: (time) => `Finishing the file (${time})…`, audioSaved: (n, mb, time, looped, capped) => `Saved ${n}: ${time}, ${mb} MB${looped ? ' (1+1 with a fade-out)' : ''}${capped ? ', cut at 60 minutes' : ''}.`, audioCancelled: (n) => `${n}: cancelled.`, audioFileFailed: (n) => `${n} could not be made: `, saveScopeTitle: (k) => `Save as ${k}: which songs`, saveScopeOne: 'This song', saveScopeOneD: (n) => `${n}, as it is in the editor`, saveScopeAlbum: (n) => `The whole playlist as one OPL4 album (${n} songs)`, saveScopeAlbumD: 'The #opl4 stream MUBs in one .mua file, each wave several songs load kept once (this page opens it as a playlist, each song the .mub it was)', notOpl4Song: 'not an #opl4 song', albumSaved: (z, n, mb, less) => `Saved ${z}: ${n} songs, ${mb} (${less}).`, albumLess: (d) => `${d} less than the .mub files`, albumMore: (d) => `${d} more than the .mub files: they share too few samples for an album to save room`, albumEven: 'as large as the .mub files', saveScopeAll: (n) => `The whole playlist (${n} songs)`, saveScopeAllD: 'Every song of the playlist with its voice and PCM files, in one ZIP', batchTitle: (k, n) => `Saving ${n} songs as ${k}`, batchProgress: (i, n, name, extra) => `${i} / ${n}: ${name}${extra ? '\n' + extra : ''}`, batchZipping: (n) => `Putting ${n} files in the ZIP…`, batchSaved: (z, n, mb) => `Saved ${z}: ${n} files, ${mb} MB.`, batchSkipped: (n, list) => `Left out (${n}): ${list}.`, batchNothing: (k) => `No song of the playlist could be saved as ${k}.`, batchUnreadable: 'not readable', batchSongs: (n) => `${n} songs`, nowPlaying: 'Now playing', messages: 'Compiler messages',
    files: 'Voice / PCM files', filesHint: 'Files named by #voice, #sccvoice, #pcm, #@pcm, #opl4wav or #opl4wavs. Add them with the button, or drop them on the page. The bank buttons show and edit their voices, waves and samples.',
    share: 'Share', shareTip: 'Make a link to this song that opens it ready to play',
    docLink: 'Guide', docLinkTip: 'The user\'s guide: how to use MUCPlayground, the full MML reference and the messages explained (opens in a new tab)',
    playerMode: 'Player mode', playerModeTip: 'Player mode: MDPlayer4Web in place of the editor; the rest of the page is off until you press this again',
    playerModeOn: 'Player mode — MDPlayer4Web. Press Player mode again to go back to the editor.', shareTitle: 'Share this song', shareCopy: 'Copy', shareCopied: 'Copied ✓', shareNative: 'Share…',
    shareFileRepo: (n) => `A link to "${n}" in the repository: it opens in the channel view and plays.`,
    shareFileEmbedded: (n, kb) => `"${n}" is your own file: it travels inside the link (${kb} KB) and plays when opened.`,
    shareFileTooBig: (n, kb) => `"${n}" (${kb} KB) is too large to go inside a link (96 KB at most, packed). Commit it to the repository's Samples folder and share it from the samples list.`,
    sharePlaylistNow: (d) => `The playlist that is open: the folder ${d}.`,
    shareSample: (n) => `A link to the sample "${n}" in the repository; its voice and PCM files come with it.`,
    shareExample: 'A link to the built-in example.',
    shareText: (kb) => `The song text is inside the link (${kb} KB compressed); changes made after this are not.`,
    shareRepoFiles: (names) => `From the repository: ${names}`, shareEmbedded: (names) => `Inside the link: ${names}`,
    shareMissing: (names) => `Not in the link: ${names}. Too large or not attached; put them in the repository's Samples folder or send them separately.`,
    shareLong: (n) => `The link is ${n.toLocaleString()} characters long; some messengers cut long links.`,
    shareAutoPlay: 'The song is playing now, so the link starts it as soon as it is open (the browser may wait for a first tap before it lets sound out).',
    shareView: (v) => `Opens with ${v} beside the editor, as you have it now.`,
    shareHow: 'Whoever opens the link gets this song and its files in their own browser, ready for Play.',
    shareFailed: 'Could not make the link: ',
    sharedOpened: (n) => `Opened the shared song "${n}". Press Play to listen.`, sharedBad: 'This shared link could not be read: ',
    sharedKept: 'The song you had open was kept.', sharedRestore: 'Bring it back', sharedRestored: 'Your previous song is back.',
    reference: 'Quick reference',
   
   
    manual: 'Full MML guide:',
    credit1: "Compiler, driver and chip emulation are MDPlayer4Mac's, built for the browser: MDPlayer4Mac and MUCOMSX by ToughkidCST, mucomDotNET and MDSound by kuma4649. GPL-3.0.",
    credit2: 'MUCOM88 © Yuzo Koshiro, CC BY-NC-SA 4.0.', source: 'Source and licenses',
    drop: 'Drop .muc / .mgs / .mdx / .mub / .mua / .vgm / .vgz to play — voice and PCM files are attached; drop a folder to choose a song from it',
    loading: 'Loading the engine (about 11 MB, first time only)…', ready: 'Ready. Press Play or Ctrl+Enter.',
    loadFailed: 'The engine could not be loaded: ', compiling: 'Compiling…', playing: 'Playing',
    compiled: (ms, size) => `Compiled in ${ms} ms, ${size.toLocaleString()} bytes.`,
    compileFailed: 'Compile error. See the messages on the right.', stopped: 'Stopped.', paused: 'Paused. Press Resume (F8) to go on.', ended: 'Finished.',
    silentEnv: (p) => `Part ${p} has no @ or E before its first note, so its first notes make no sound.`,
    silentVol: (p) => `Part ${p} has no v before its first note, so its first notes make no sound.`,
    sjisLoss: (chars, n) => `${n} kind(s) of character cannot be written in Shift-JIS as they are and will be saved as "?" or a look-alike (é as e): ${chars}\nMUC files for the MSX can hold English and Japanese only. Save anyway?`,
    waveInfo: (n, e, lo, hi) => `${n}/${e} samples · min ${lo} · max ${hi}`, wave64: ' · played as 32 (averaged)',
    waveFromFile: (m, f) => ` · wave ${m} of ${f}`, waveCopyOf: (m) => ` · a copy of ?WD${m}`, waveNoSource_file: (m, f) => `${f} has no wave ${m}, or the file is not attached.`, waveNoSource_muc: (m) => `?WD${m} is not defined in this song.`, waveShareTip: 'Edit the wave this one takes, not this line',
    waveCount: (n, e) => `${e} samples are needed; this has ${n}.`, waveRange: 'Samples must be -128 to 127 (shown in red).',
    waveBad: 'Some samples are not numbers (shown in red).', waveOpen: 'The closing } is missing.', waveTail: 'Only a comment may follow the closing }.', waveEdit: '✎ Edit', waveEditTip: 'Edit this wave in the wave editor (Furnace style)', fmEditTip: 'Edit this voice in the FM voice editor (Furnace style)',
    bankTitle: 'Voice bank', bankTip: 'FM voice bank: the song\'s FM voices (voice file and MUC) next to the text', bankTo: 'To',
    bankFmButton: 'FM bank', bankSccButton: 'SCC bank', bankSccTip: 'SCC wave bank: the song\'s SCC waves (wave file and MUC) next to the text',
    bankWavButton: 'OPL4 waves', bankWavTip: 'OPL4 package: the song\'s wave instruments, OPL voices and tables (its own and those of the #opl4wavs .o4w package) next to the text',
    bankFile_wav: (name, n) => `${name} · ${n} of 1,024 instruments`, bankNoFile_wav: 'no wave package (.o4w)',
    bankEmpty_wav: 'No OPL4 waves yet: Import .wav / .fui files or Add a folder of them to make a package (.o4w), or Load one.', bankNotDat_wav: (name) => `${name} is not a package of OPL4 waves (.o4w)`,
    bankLoaded_wav: (name, n) => `${name}: ${n} instruments`, bankImported_wav: (n, to) => `${n} instruments added to the ${to}`, bankImportNone_wav: (names) => `no sound this can read in ${names}`,
    bankFolderNone_wav: 'No .wav or .fui file in that folder.',
    bankRenumber: 'No.', bankFolder: 'Folder', bankTakeOut: 'Take out', bankNewFile: 'New',
    bankRenumberFileOnly: (file) => `Only entries of the ${file} change their number here (a MUC definition: in the text)`, bankRenumberPrompt: (n, a, b) => `New number for ${n} (${a}-${b}). If it is taken, the two change places. Where this song takes it, you are asked.`,
    bankRenumberBad: (a, b) => `The number is ${a} to ${b}`, bankRenumbered: (a, b) => `${a} is now ${b}`, bankSwapped: (a, b) => `${a} and ${b} changed places`,
    bankNewFilePrompt: 'Name of the new package', bankNewFileKeeps: (name) => `(${name} stays among the attached files.)`, bankNewFileTaken: (name) => `${name} is attached already. Empty it?`, bankNewFileMade: (name) => `${name}: a new, empty package`,
    o4wNote: (samples, kb) => ` · ${samples}/1,024 samples · ${kb} KB`, o4wPick: (samples, kb) => `${samples} sample${samples === 1 ? '' : 's'}, ${kb} KB`, o4wFull: (n) => `The package would have ${n} different samples; it holds 1,024.`,
    o4wSlower: (n) => `${n} sample${n === 1 ? '' : 's'} longer than the OPL4 takes: made to fit at a lower rate`, o4wInPack: (n) => `@${n} is an instrument of the package already`,
    o4wLine: (n) => `@${n} has a #opl4wav line that is not right`, o4wTaken: (name) => `Saved ${name}`, o4wPackTitle: (name) => `in ${name}`, o4wLoop: 'loop',
    bankPcmButton: 'PCM bank', bankPcmTip: 'ADPCM sample bank: the song\'s PCM samples (#pcm bank file or #@pcm WAVs in the MUC) next to the text',
    bankFile_pcm: (name, n) => `${name} · ${n} samples`, bankNoFile_pcm: 'no PCM bank file', bankFileIgnored: (name) => `${name}: not used (the MUC's #@pcm lines replace it)`,
    bankEmpty_pcm: 'No PCM samples yet: Import a .wav (or a bank, .mub, .vgm), or Load a bank file (mucompcm.bin).', bankNotDat_pcm: (name) => `${name} is not a MUCOM88 PCM bank`,
    bankLoaded_pcm: (name, n) => `${name}: ${n} samples`, bankImported_pcm: (n, to) => `${n} samples added to the ${to}`, bankImportNone_pcm: (names) => `no PCM samples in ${names}`,
    bankCopiedAll: (n) => `${n} copied from the bank file into the MUC (with #@pcm the compiler uses only the MUC's)`, bankMovedAllToDat: (n, name) => `all ${n} #@pcm samples moved into ${name}`,
    pcmMissingWav: (name) => `${name}: not attached`, pcmBadWav: 'WAV must be 8 / 16-bit mono (Edit and Apply writes one)', pcmFileNote: (kb) => ` · ${kb} KB of 256`,
    bankShowEmpty: 'empty slots', bankAdd: 'Add', bankDel: 'Del', bankEdit: 'Edit', bankRename: 'Name', bankImport: 'Import', bankLoad: 'Load', bankSave: 'Save',
    bankAddTip: 'Add a voice (Furnace\'s default) at the first free number, to the voice file or the MUC (To)', bankDelTip: 'Delete the selected voice (Delete)', bankEditTip: 'Edit the selected voice in the FM voice editor (Enter)',
    bankRenameTip: 'Rename the selected voice (six characters, voice file only)', bankToDatTip: 'Move the selected MUC voice into the voice file (same number)', bankToMucTip: 'Copy the selected voice-file voice into the MUC as a definition',
    bankImportTip: 'Take voices from .dat, .muc, .mub, .vgm / .vgz files and add them after the ones there are', bankLoadTip: 'Use a .dat voice file for this song (#voice)', bankSaveTip: 'Download the voice file (made from the MUC\'s voices if there is none)', bankUndoTip: 'Undo the last change to the voice file',
    bankFile_fm: (name, n) => `${name} · ${n} voices`, bankFile_scc: (name, n) => `${name} · ${n} waves`, bankFileMissing: (name) => `${name}: not attached`, bankNoFile_fm: 'no voice file', bankNoFile_scc: 'no wave file',
    bankEmpty_fm: 'No FM voices yet: Add one, Import from a file, or Load a voice file.', bankEmpty_scc: 'No SCC waves yet: Add one, Import from a file (.dat, .muc, .vgm, Furnace), or Load a wave file (SCWD).', bankHint: 'Click an entry to hear it · Ctrl/⌘+click or Shift+click picks several · double-click (or @) writes @n at the caret · ? lists the keys',
    bankSrc_dat: 'DAT', bankSrc_muc: 'MUC', bankSrc_over: 'MUC▸DAT', bankOverTip: 'defined in the MUC too, which wins over the voice file', bankInline: '(in the MUC)',
    bankInMuc: (row) => `defined in the MUC, line ${row}`, bankInDat: (name) => `in ${name}`, bankUses: (n) => `${n} notes use it`, bankUnused: 'not used in the song',
    bankFull: (n) => `All ${n} numbers are taken`, bankAdded: (n, to) => `${n} added to the ${to}`, bankDelUsed: (n, k) => `${n} is used by ${k} notes. Delete it anyway?`,
    bankDeleted: (n) => `${n} deleted`, bankDelMucKeepDat: (n) => `${n}'s MUC definition deleted; the voice file's ${n} is used again`,
    bankPicked: (n, list, used) => `${n} picked: ${list}` + (used ? ` · ${used} of them used in the song` : '') + ' · Delete removes them, D / M move them',
    bankDelMany: (n, list, used) => `Delete these ${n}?\n${list}` + (used ? `\n${used} of them are used in the song.` : ''),
    bankDeletedN: (n) => `${n} deleted`, bankKeptDat: (n, file) => `${n} of them still in the ${file} (only the MUC definitions went)`,
    bankMovedN: (n, name) => `${n} moved into ${name}`, bankCopiedN: (n) => `${n} copied into the MUC`, bankTargetNow: (to) => `New entries now go to the ${to}`,
    bankKeys: (file) => `Keys: ↑↓ move · Shift+↑↓ / Shift+click pick a range · Ctrl/⌘+click pick more · Ctrl/⌘+A all · Esc one again · Space/P listen · Enter/E edit · Insert/N add · Delete del · F2/R name · D →${file} · M →MUC · I import · L load · S save · U or Ctrl/⌘+Z undo · Y redo · T To · B empty slots · @ write @n in the text · 1 2 3 4 tabs · in the OPL4 package: V copy · G number · 4 again: its next inner tab · F folder · X take out · C new · F6 text ⇄ bank`,
    bankFormText: 'This voice is written in the @% form: edit it in the text', bankRenameDatOnly: 'Only voice-file voices have names', bankRenamePrompt: (room) => `Name (${room || 'up to six letters or digits'})`, bankRoom_wav: 'up to 32 bytes', bankRoom_pcm: 'up to 16 characters',
    bankToDatNeedsMuc: 'Pick a voice defined in the MUC', bankToMucNeedsDat: 'Pick a voice from the voice file', bankAlreadyMuc: 'The MUC already defines this number',
    bankMovedToDat: (n, name) => `${n} moved into ${name}`, bankCopiedToMuc: (n) => `${n} copied into the MUC`, bankNotDat_fm: (name) => `${name} is not a voice file`, bankNotDat_scc: (name) => `${name} is not an SCC wave file (SCWD)`,
    bankLoaded_fm: (name, n) => `${name}: ${n} voices`, bankLoaded_scc: (name, n) => `${name}: ${n} waves`, bankSavedFromMuc: 'Saved a voice file made from the MUC\'s voices', bankNothingToUndo: 'Nothing to undo',
    bankImported_fm: (n, to) => `${n} voices added to the ${to}`, bankImported_scc: (n, to) => `${n} waves added to the ${to}`, bankImportSame: (n) => `${n} already in the bank`, bankImportFull: (n) => `${n} left out: no free numbers`, bankImportNone_fm: (names) => `no FM voices in ${names}`, bankImportNone_scc: (names) => `no SCC waves in ${names}`,
    manTitle: 'Manual', manTip: 'Manual mode: the MML guide (MUCOM88 and the mucomDotNET extensions) beside the editor; examples go into the song with Insert',
    scopeTitle: 'Scope', scopeTip: 'Oscilloscope mode: every channel\'s own waveform next to the text, while the song plays',
    scopeWindow: 'Time', scopeWindowTip: 'How much of each wave is shown (5–100 ms; double-click: 25 ms)',
    scopeMix: 'Mix', scopeMixTip: 'Under the channels, the whole width: the sound that goes out, every channel mixed at the volume set (shown for a VGM file too)', scopeMixLabel: 'MIX',
    scopeMeters: 'Levels', scopeMetersTip: 'A white bar at the bottom of each panel, as wide as the channel is loud (its peak against the chip\'s full output)',
    scopeAll: 'All channels', scopeAllTip: 'Show every channel of the song\'s chips, also those that have not sounded',
    scopeIdle: 'Play the song to see each channel\'s wave', scopeWaiting: 'No channel has sounded yet',
    scopeVgm: 'The chips of this file cannot be read channel by channel: only the mix is shown',
    scopeChannels: (n, list) => `Oscilloscope of ${n} channels: ${list}`, scopeCount: (n) => `${n} channels`,
    ckTitle: 'Keys', ckParts: (n) => `${n} parts, as they play`, ckIdle: 'Each part\'s keyboard shows here while a song plays',
    trkFile: 'Notes read from the chip registers of the file playing (1 row = Row × 1/60 s). Read-only.',
    trkView: 'View', trkViewPattern: 'Pattern', trkViewPatternTip: 'Rows and cells, as Furnace shows a pattern (edited here)', trkViewRoll: 'Roll', trkViewRollTip: 'The notes as coloured lines on a piano roll, time flowing past a fixed playing line; the wheel or ← → look around, a click on a note shows it in the text (view only)',
    trkViewMmlTip: 'The rows of the text that play now, one line a part, the note that plays marked (view only)', trkMmlColumns: 'Row / MML as written', trkMmlNote: 'note', trkMmlRest: 'rest', trkMmlWhere: (bar, all, beat) => `Bar ${bar} / ${all}   Beat ${beat}`, trkMmlEmpty: 'No part has notes yet.', trkMmlFile: 'A playing file has no MML: see it under Pattern or Roll.', trkMmlHint: 'A click on a note shows it in the text; while stopped, ← → move a beat',
    trkTitle: 'Tracker', trkTip: 'Tracker mode: the song as a tracker pattern next to the text, edited from either side', trkRow: 'Row',
    trkHint: 'Click a cell and type: Z S X … / Q 2 W … notes, Delete a rest, 1 a note off; hex digits in @ and v; ↑↓←→ PgUp PgDn move, numpad / * octave; Ctrl+Z undo, ? all keys',
    trkInput: 'Input', trkInputDisplay: 'As shown (C#4, OFF, 0F)', trkInputTracker: 'Quick keys (Z S X / Q 2 W)',
    trkHintDisplay: 'Click a cell and type it as shown: C#4 / D-5 (note, # or -, octave 1–8), OFF, ... (rest); two hex digits in @ and v (three in a WAV part\'s @); Enter edits what is there, Delete a rest; Ctrl+Z undo, ? all keys',
    trkTypeNote: 'Note: A–G, then # or -, then the octave 1–8 (C#4, D-5); OFF; ... for a rest. Enter takes C as C at the octave shown above', trkTypeHex: (k, n, low, high) => (n === 3 ? `${k}: three hex digits (${low.toString(16).toUpperCase().padStart(3, '0')}–${high.toString(16).toUpperCase()}: ${k}${low}–${k}${high}); Enter takes fewer` : `${k}: two hex digits (00–FF); Enter takes one`),
    trkRange: (k, low, high) => `${k} here is ${low} to ${high} (hex ${low.toString(16).toUpperCase()}–${high.toString(16).toUpperCase()}): the text stays as it was`,
    trkRest: 'Rest', trkRestTip: 'Make the note in this cell a rest (Delete)', trkOffTip: 'Note off: a rest from this row on', trkKeysTip: 'Open the keys mode piano: its keys write notes here',
    trkParamNote: 'Voice and volume go on a cell where a note starts', trkParamSet: (k, v) => `${k}${v} set`, trkParamNext: (k, v) => `${k}${v}: type another hex digit for a longer value`,
    trkEnded: 'This part ends with : here; write after it in the text', trkMulti: 'this line is written by several parts (e.g. BC): an edit changes all of them',
    trkWhere: (row, tick, len) => `line ${row} · clock ${tick} · length ${len}`, trkShared: 'written once for every repeat / macro use: edits change all of them',
    trkMacro: 'in a macro', trkPastEnd: 'After the end of this part: write more MML there first', trkCannot: 'Tied, portamento and echo notes are edited in the text',
    trkEmpty: 'no parts',
    trkStep: 'Step', trkStepTip: 'Rows the cursor moves down after a note, rest or value is entered (0: it stays)',
    trkUndoTip: 'Undo the tracker\'s last edit (Ctrl+Z)', trkRedoTip: 'Redo (Ctrl+Y or Ctrl+Shift+Z)', trkHelpTip: 'Keys of the tracker (?)',
    trkUndone: 'Undone', trkRedone: 'Redone', trkNothingUndo: 'Nothing of the tracker\'s to undo', trkNothingRedo: 'Nothing to redo',
    trkUndoStale: 'The text was changed since: undo it in the text (Ctrl+Z there)',
    trkHelpClose: 'Close', trkHelpTitle: 'Tracker keys',
    trkKeysDisplay: [['C#4 · D-5 · C4', 'a note: letter, # or -, octave (C alone + Enter: the octave above)'], ['OFF · ...', 'note off · rest'], ['00–FF', 'in the @ and v fields: voice and volume'], ['0–9 · XD3', 'on an effect (?XT4) track: the effect'], ['Enter · F2', 'edit what the cell shows'], ['Delete', 'make the note a rest']],
    trkKeysTracker: [['Z S X D C …', 'notes of the lower octave'], ['Q 2 W 3 E …', 'notes of the octave above'], ['1 · `', 'note off'], ['Delete', 'make the note a rest'], ['numpad / *', 'octave down / up'], ['0–F', 'in the @ and v fields: two hex digits']],
    trkKeysCommon: [['↑ ↓ ← →', 'move (← → across note, @, v and parts)'], ['PgUp · PgDn', '16 rows'], ['Home · End', 'top · bottom'], ['Ctrl+↑ · Ctrl+↓', 'previous · next note or rest of the part'], ['Ctrl+Z · Ctrl+Y', 'undo · redo the tracker\'s edits'], ['Step', 'rows moved after an entry'], ['?', 'this list'], ['Esc', 'close it']],
    trkSrHelp: 'Pattern of the song. Arrow keys move between rows and parts; type notes as shown (C#4, OFF), or digits in the @ and v fields; Ctrl+Z undoes; question mark lists the keys.',
    trkSayCell: (part, chip, row, what, field) => `${part} ${chip}, row ${row}: ${what}. ${field}`,
    trkSayNote: (n, inst, vol, len) => `${n}${inst ? `, voice ${inst}` : ''}, volume ${vol}, ${len} clocks`, trkSayRest: (len) => `rest, ${len} clocks`,
    trkSayHeld: (n) => `${n} held`, trkSayEmpty: 'empty', trkSayFieldNote: 'note field',
    trkFxUndefined: (n) => `?XD${n} is not defined in this song`, trkFxRange: () => 'Effect notes are XD0–XD9 (c to a): a+ and b start no effect',
    trkFxDef: 'Show this ?XD definition in the text', trkTypeFx: 'Effect: a digit 0–9 or XD0–XD9; OFF; ... for a rest',
    keysMode: 'Keys', keysTip: 'Keys mode: a piano under the editor, played with the mouse or the computer keyboard',
    keysSource: 'Sound', keysOctave: 'Octave', keysOctDown: 'Octave down (↓)', keysOctUp: 'Octave up (↑)', keysClose: 'Close keys mode',
    keysHintOn: 'Playing from the keyboard: Z S X D C … (lower), Q 2 W 3 E … (upper), ↑↓ octave',
    keysHintOff: 'Click the keys to play them from the computer keyboard',
    keysAuto: (what) => `Caret's part (${what})`, keysSsg: 'SSG / PSG (square)', keysSine: 'Sine', keysNoise: 'Noise (rhythm)',
    keysFm: (n) => `FM voice @${n}`, keysScc: (n) => `SCC wave @W${n}`, keysDefault: 'default FM voice',
    linePlay: 'Hear only this line (the parts before it are set up as the song has them, the rest is quiet); with several lines selected, those lines. Key: Ctrl+Shift+Enter', lineStop: 'Stop hearing the line (Esc)',
    macroSheetTitle: 'Macro sheet', macroSheetTip: 'Macro sheet: every macro of the song by its number, right of the text, to edit and hear in place',
    macroUsed: (n) => (n ? `called at ${n} place${n === 1 ? '' : 's'}` : 'not called'), macroNone: 'not defined', macroAlso: (x) => `elsewhere ${x}`, macroPlay: '▶ Listen', macroStop: '■ Stop', macroPlayTip: 'Plays this macro alone, with the voice, volume and octave the song has at this call (one without a note: with what follows it on the line)', macroEditTip: 'Edit this macro and hear it before it is written into the song', macroMake: '+ Make', macroMakeTip: 'Write this macro, which the song does not define yet', playingMacro: (n) => `Playing macro *${n}`,
    playingLines: (a, b) => (a === b ? `Playing line ${a}` : `Playing lines ${a}–${b}`),
    fmInfo: (alg, fb, car) => `ALG ${alg} · FB ${fb} · carriers ${car}`, fmLegend: 'solid: carrier (heard) · dashed: modulator · envelopes include TL',
    op3File: (file, k, count) => ` ${file} · voice ${k} of ${count}`, op3Prev: 'The voice before this one in the file', op3Next: 'The next voice in the file', op3EditTip: 'Edit this voice of the attached file in the OPL voice editor: Apply writes it back into the file',
    oplInfo: (ops, alg, fb, car, name) => ` OPL ${ops}-op · ALG ${alg} · FB ${fb} · carriers ${car}${name ? ` · ${name}` : ''}`, stepsEditTip: 'Edit this table as a bar a note: drag, draw across, listen', tableEditTip: 'Edit this table on a graph: drag its points, L and /, listen', oplEditTip: 'Edit this OPL voice in the OPL voice editor (Furnace style; Listen plays the OPL4)', oplBroken: ' OPL voice (FB,ALG then 12 values for each of 2 or 4 operators)', oplCount: (n) => `26 values (2 operators) or 50 (4 operators) are needed; this has ${n}.`, oplNumber: (row, x) => `Line ${row}: ${x} is not a number.`,
    wavInfo: (k, name, vol) => ` OPL4 wave · ${k} sample${k === 1 ? '' : 's'} · volume ${vol}${name ? ` · ${name}` : ''}`, wavEditTip: 'Edit this instrument in the OPL4 wave editor (Furnace MultiPCM style; Listen plays the OPL4)',
    fuiSave: 'Save .fui', wavFuiTip: 'Save this instrument as a Furnace MultiPCM instrument (.fui), its samples included', oplFuiTip: 'Save this voice as a Furnace OPL instrument (.fui)', fuiSaved: (name, n) => `Saved ${name} (${n.toLocaleString()} bytes).`,
    wavMissing: (l) => `Not attached: ${l}.`, wavBadFile: (l) => `Cannot read: ${l}.`, wavLineBad: { count: 'Write #opl4wav number, name, file, volume.', number: 'The number is 1 to 1024.', volume: 'The volume is 0 to 100.', base: 'The base note is written like o4c.', range: 'The range is written like o1c-o4b.' },
    fmCount: (w, n, need) => `${w}: ${need} values are needed; this has ${n}.`, fmRange: (w, f, v, max) => `${w} ${f} ${v} is outside 0–${max}.`,
    noMessages: 'No messages.', messagesOf: (song, file) => `These are of the song in the editor (${song}), not of the opened file ${file}.`, loop: (n) => `loop ${n}`, missing: 'not attached', remove: 'Remove this file from the song\'s attached files (and from this browser)',
    demo: 'Demo (FM + SSG + rhythm)', template: 'Template (OPNA + MSX chips)', yourSong: 'Your song (autosaved)', samples: 'Samples',
    loadingSample: (n) => `Loading ${n}…`, sampleFailed: 'Could not load the sample: ',
    openFolder: 'Folder…', folderOther: 'Another folder…', folderFailed: 'Could not read the folder: ',
    folderTitle: (n) => `Folder: ${n}`, folderSource: (songs, all) => `${songs} songs among ${all} files. Opening one attaches the voice / PCM files it names from the folder.`,
    folderOpened: (n) => `Opened ${n} from the folder`, opl4RomSaved: (n, b) => `OPL4 sample ROM ${n} (${(b / 1048576).toFixed(1)} MB) kept in this browser: OPL4 songs play their ROM tones with it`, opl4RomNotKept: (n, b) => `OPL4 sample ROM ${n} (${(b / 1048576).toFixed(1)} MB) taken for this visit only (this browser does not keep site data)`, opl4RomBad: (n, why) => `${n} is not taken: ${why === 'size' ? 'a YRW801 sample ROM is 2 MB (4 MB at most)' : 'its waves are damaged or missing, so it is not a whole YRW801 sample ROM'}. The ROM in use stays`,
    opl4RomDropped: (n) => `The OPL4 sample ROM ${n} kept in this browser was damaged and has been removed: the built-in free GM wave set plays instead. Open your yrw801.rom again to use it`, opl4RomFree: 'OPL4 ROM tones from the built-in free GM wave set (FluidR3Mono), not Yamaha\'s: open your yrw801.rom (Open… or drop it) to hear the original', attachedFiles: (list) => `attached ${list}`, stillMissing: (list) => `still missing: ${list}`,
    missingFile_pcm: (f) => `${f} (#pcm) is not attached. Like MucoMSX, a song whose #pcm file is missing is not compiled.`, missingFile_voice: (f) => `${f} (#voice) is not attached, so voices the MUC does not define itself cannot be found.`,
    shortMorph: (n, k) => `?WM${n}: the morph reads about 31 waves from wave ${n} on; ${k} are defined, so it wraps to the first ones.`,
    numberless: (c, n, lost) => `${c} without a number is ${c}${n}, and the compiler does not read the "${lost}" after it. Write the number: ${c}${n}.`,
    numberlessKept: (c, n) => `${c} without a number is the last one written, ${c}${n}. On the A–K and MSX rows the character after it is lost, so write the number: ${c}${n}.`,
    numberlessEnd: (c, n) => `${c} without a number at the end of a macro: the compiler does not come back from the macro and goes on with the row below it. Write the number: ${c}${n}.`,
    macroOpen: 'The compiler finds no end of this macro and goes on with the row below it. Close it with } on its row, before any comment.',
    sharpLost: (lost) => `# is no sharp on the A–K and MSX rows: write + for it.${lost ? ` The compiler also does not read the "${lost}" after it.` : ''}`,
    macroTwice: (n, row) => `Macro *${n} is defined again on row ${row}. That one is played everywhere, and this one is not used. (MUC2MUB on the MSX plays the first.)`,
    endlessO: (c, n, row) => `${c} without a number at the end of a macro: the compiler does not come back from the macro and reads row ${row}, which calls it, without end. Write the number: ${c}${n}.`,
    endlessOpen: (row) => `The compiler finds no end of this macro, so it reads row ${row}, which calls it, without end. Close the macro with } on its row, before any comment.`,
    endlessSelf: (row) => `This call is met inside the macro that it calls (row ${row} starts it), so the compiler would read it without end. A macro cannot call itself.`,
    endlessSharp: (row) => `# at the end of a macro: the compiler does not come back from the macro and reads row ${row}, which calls it, without end. Write + for a sharp.`,
    engineRestarted: 'The engine stopped on this song and was started again. Change the song before you play it again.',
    missingFile_sccvoice: (f) => `${f} (#sccvoice) is not attached, so SCC waves the MUC does not define itself cannot be found.`, missingFile_atpcm: (f, n) => `${f} (#@pcm ${n}) is not attached, so PCM sample @${n} is silent.`,
    missingAttach: 'Attach file…', missingAttachTip: (f) => `Pick ${f} (and any other files the song needs) from your computer; several can be picked at once`,
    missingFolder: 'Find in folder', missingFolderTip: (f) => `Look for ${f} in the song's folder: the folder opened with Folder… (or the one remembered), else pick the folder the song is in; every file the song names is attached from there`,
    pcmNotFound: (n) => `PCM file not found: ${n}. Playing without the ADPCM part (put the file next to the .mub, or drop it on the page with it).`,
    underrun: 'Playback is catching up; this device renders slowly.', row: (r, c) => c > 0 ? `${r}:${c}` : `${r}`,
    guardTitle: 'Your song has changes', guardText: (n) => `${n} in the editor has changes that are not saved to a file. Save it before it is replaced?\n(Either way it is also kept aside: "Bring it back" returns it.)`, guardSave: 'Save as .muc, then go on', guardDiscard: 'Go on without saving', guardCancel: 'Cancel',
    guardNoBackup: (n) => `${n} cannot be kept aside in this browser (it stores no site data, or has no room left). If you go on without saving, it is lost.`, guardFiles: (n) => `Files were attached to ${n} while the other song was being read. Opening it takes them away with the song.\n(Both are kept aside: "Bring it back" returns them.)`, guardLose: 'Go on and lose it',
    restoreNotKept: (n) => `${n} in the editor has changes and could not be kept aside, so the previous song was not brought back. Save it as a file first.`,
    sharedSwapped: 'Your previous song is back. The song it replaced was kept: "Bring it back" returns it.',
    saveWaiting: (n) => `Saving ${n} once the engine has loaded…`, saveFailed: (n) => `${n} could not be saved: `,
    opl4RomFailed: 'The built-in OPL4 ROM (the free GM wave set) could not be loaded, so OPL4 ROM tones are silent. Check the connection and try again, or open your yrw801.rom',
    plAskTitle: 'The playlist has songs', plAskText: (n, m) => `The playlist has ${n} songs. Replace them with the ${m} new ones, or add these at the end?`, plAskReplace: 'New playlist', plAskAppend: 'Add at the end',
    newSong: 'New', newSongTip: 'Start a new MUC from a template', newStarted: (name) => `New song from the template ${name}, with comments on each part. Save it as .muc when you are done.`,
    newTitle: 'New song from a template', newHint: 'Every template plays as it is and explains itself in comments (English and Japanese).', newGroupStd: 'MUCOM88 MML', newGroupExt: 'MucoMSX chip extension (? commands, MDPlayer4Mac v0.2.6 or later)',
    tplOption: (name) => `Template (${name})`,
    tplName_template: 'OPNA + MSX chips', tplDesc_template: 'OPNA FM, SSG and rhythm with MSX-MUSIC, the MSX PSG and the five SCC parts, in ordinary MML.',
    tplName_extAll: 'MSX chips, chip extension', tplDesc_extAll: 'SCC, MSX-MUSIC and the PSG together: shared phrases, envelopes, vibrato, effect hi-hats and ?ID drums.',
    tplName_extOpna: 'OPNA + MSX chips, chip extension', tplDesc_extOpna: 'OPNA FM and rhythm beside SCC, MSX-MUSIC and PSG parts written with the ? commands, kept in step with C112 and t198.',
    tplName_extScc: 'SCC, chip extension', tplDesc_extScc: 'The five SCC/SCC+ parts: ?WD waves, ?EP envelopes, vibrato, a detuned chorus, ?FD phrases and ?FB repeats.',
    tplName_extPsg: 'MSX PSG, chip extension', tplDesc_extPsg: 'Lead, bass and a drum part made of ?XD effects on the three PSG channels.',
    tplName_extOpll: 'MSX-MUSIC, chip extension', tplDesc_extOpll: 'YM2413 parts with built-in and custom (?IU) instruments, ?QP gate, sustain, and ?ID drums with a kit.',
    audioFailed: 'Audio could not start: ', bytes: (n) => `${n.toLocaleString()} bytes`,
    saveMub: 'Save .mub', saveVgm: 'Save .vgm', follow: 'Follow playback', tips: 'Cursor tooltips', tipOpen: 'Open the MML guide here', exporting: (k) => `Writing .${k}…`,
    mubO4wTitle: 'The samples of the .mub',
    mubO4wText: (file, n, kb) => `The song plays ${n} sample${n === 1 ? '' : 's'} (${kb} KB) of its wave package ${file} (#opl4wavs). Put them inside the .mub, or leave them in ${file}: opening such a .mub takes just those samples from the ${file} beside it, before the song starts.`,
    mubBankText: (file, n, kb) => `The song plays ${kb} KB of the ADPCM samples of its PCM bank ${file} (#pcm). Put them inside the .mub, or leave them in ${file}: opening such a .mub takes just those samples from the ${file} beside it, before the song starts.`,
    mubBankWaveText: (file, kb) => `The song plays ${kb} KB of the ADPCM samples of its PCM bank ${file} (#pcm). Those the OPL4 plays are made into OPL4 waves, and ${file} is not needed to play the .mub. Put the waves inside the .mub, or in an .o4w file beside it?`,
    mubO4wEmbed: 'Inside the .mub', mubO4wEmbedD: (kb) => `One file that plays by itself (${kb} KB)`,
    mubO4wZip: (file) => `Separate (ZIP with ${file})`, mubO4wZipD: (kb, file, had) => `The .mub (${kb} KB) and ${file} (${had} KB); keep the two in the same folder`,
    mubO4wAlone: 'The .mub only', mubO4wAloneD: (kb, file) => `${kb} KB, for a folder that has ${file} already (several songs that share it)`,
    exportedO4wOut: (z, name, n, file, k) => `Saved ${z ? `${z}: ${name}` : name} (${n.toLocaleString()} bytes) without the ${k} sample${k === 1 ? '' : 's'} of ${file}${z ? `, and ${file}` : ''}. Keep the .mub in the same folder as ${file}.`,
    o4wNotFound: (file, n, all) => `${file} not found: ${n === all ? '' : `${n} of `}${all} sample${all === 1 ? '' : 's'} of the song are silent. Open or drop ${file} (or its folder) to hear them.`,
    o4wChanged: (file, n, all) => `${file} no longer has ${n} of the ${all} sample${all === 1 ? '' : 's'} this .mub was made with (changed or taken out): those are silent. Save the .mub again from its MUC, or open the ${file} of that time.`,
    pcmDamaged: (n) => `${n} is not a PCM bank, or is damaged. Playing without the ADPCM part.`,
    pcmLeftBad: (file) => `its PCM file ${file} is not a PCM bank`,
    pcmLeft: (file) => `its PCM file ${file} was not found`,
    o4wLeft: (file, n) => `${n} of its samples not in ${file}`,
    o4wListBad: (name) => `${name} cannot be played: its list of the samples outside it is damaged. Save it again from its MUC.`,
    saveScopeMubs: (n) => `Every song in the playlist (${n}) as .mub files`, saveScopeMubsD: 'One ZIP; every .mub holds its samples',
    saveScopeMubsOut: (n) => `Every song (${n}) as .mub files, samples separate`, saveScopeMubsOutD: 'One ZIP. The wave packages of #opl4wavs songs (.o4w) and the PCM banks (#pcm) of #mucomsx songs go in once, beside the .mub files that use them. Bank samples made into OPL4 waves (#opl4 songs, ADPB) go into one new .o4w, without the bank. Any other .mub holds its samples',
    saveScopeMubsO4w: (n) => `Every song (${n}) as .mub files, OPL4 waves in one .o4w`, saveScopeMubsO4wD: 'One ZIP. The waves of the #opl4 and OPL4 MML songs, ready for the chip, once each in one .O4W beside the .MUB files. 8.3 names for MSX-DOS; a YM2608’s ADPCM stays in its .mub',
    o4wShared: (z, n, packs, kept, all, kb, was) => `Saved ${z}: ${n} .mub file${n === 1 ? '' : 's'} and ${packs}, ${kept.toLocaleString()} wave${kept === 1 ? '' : 's'} (${kb}) in place of ${all.toLocaleString()} (${was}). Every .mub was checked: with its waves put in again it is the same as one that holds them. Keep the files in one folder.`,
    o4wNone: (z, n) => `Saved ${z}: ${n} .mub file${n === 1 ? '' : 's'}. None of the songs has OPL4 waves (only #opl4 and OPL4 MML songs do), so there is no .o4w.`,
    o4wWhole: (names) => `These hold their waves themselves: ${names}.`,
    mubLean: 'MUB optimized for an MSX', mubLeanD: 'The volume and pitch curves of the WAV rows are drawn by the chip itself (its envelope and LFO), and steps too small to hear are left out. The samples are stored in 8 bits. The file is smaller and lighter to play; the sound is close to the other MUB, not identical: 8 bits add a little noise.',
    mubLeanBusy: (n) => `Optimizing… ${n}%`, mubLeanDone: (a, b, c, d) => `The song's data: ${a} KB → ${b} KB, its samples: ${c} KB → ${d} KB. Saved with _MSX after its name.`, mubLeanNone: 'Nothing becomes smaller in this song, so it is saved as it is.',
    mubLeanFile: (name, n) => `Saved ${name} (${n.toLocaleString()} bytes). Open it here to hear it as it plays; Play plays the other MUB.`,
    mubLeanSaved: (a, b, c, d) => ` Optimized for an MSX: the song's data ${a} KB → ${b} KB, its samples ${c} KB → ${d} KB (8 bits).`,
    mubO4wShare: (file) => `As OPL4 waves (ZIP with ${file})`, mubO4wShareD: (kb, file, had) => `The .mub (${kb} KB) and ${file} (${had} KB) with the waves; keep the two in the same folder. Names are 8.3, for MSX-DOS`,
    batchPacks: (names) => `With the files of their samples, once each: ${names}.`, notMubSong: 'a VGM file, no .mub',
    mubPcmTitle: 'Save the PCM bank with the .mub',
    mubPcmText: (file) => `The song has a #pcm tag (${file}). Put the PCM inside the .mub (one file, like MUC2MUB /P), or save ${file} as its own file beside the .mub (like MUC2MUB without /P: the player reads it from the .mub's folder)? Separately, the .mub and ${file} come together in a ZIP.`,
    mubPcmEmbed: 'Inside the .mub', mubPcmZip: (file) => `Separate file (ZIP with ${file})`,
    mubPcmCancelled: 'The .mub was not saved.',
    mubPcmZipped: (zipName, mub, file) => `Saved ${zipName}: ${mub} without the PCM bank, and ${file}. Keep the two files in the same folder.`,
    exported: (name, n) => `Saved ${name} (${n.toLocaleString()} bytes).`, exportFailed: 'Could not export: ',
    mubMsxData: (n, max) => `It plays here, but MucoMSX v1.6.1 does not make this MUB: OPNA and compact MSX parts together have ${n.toLocaleString()} bytes of DATA and its limit is ${max.toLocaleString()} (error 18, Mix >=16KiB). Shorten the song to use it on an MSX.`,
    mubMsxPages: 'It plays here, but MucoMSX v1.6.1 does not make this MUB: numbered OPNA parts (B1, D2 …) cannot be used together with compact MSX parts (error 18).',
    exportedOpl4: (name, n) => `Saved ${name} (${n.toLocaleString()} bytes): the #opl4 stream MUB (msPs) for the OPL4, the PSG and the SCC. Play, and this MUB opened here, sound as it does.`,
    exportingMucomsx: 'Writing the #mucomsx stream .mub: the song is played through first, which takes a while…',
    exportedMucomsx: (name, n, chips, adpcm) => `Saved ${name} (${n.toLocaleString()} bytes): the #mucomsx stream MUB (msPs 0200) for ${chips}, the song's own chip writes tick by tick for a player without a sequencer.` + (adpcm ? ` Its ADPCM block holds the ${adpcm.toLocaleString()} bytes of samples the song plays.` : '') + ' Play still plays the song itself; this MUB opened here plays as the stream does.',
    exportedOpl4Other: (name, n, chips) => `Saved ${name} (${n.toLocaleString()} bytes): a stream MUB (msPs 0102) for the OPL4 together with ${chips}, the chips of the song's other rows. Play, and this MUB opened here, sound as it does.`,
    opl4Ram: (kb) => ` Its samples take ${kb.toLocaleString()} KB of the OPL4's RAM.`, opl4RamBig: (kb) => ` ⚠ Its samples take ${kb.toLocaleString()} KB of the OPL4's RAM, more than 640 KB: a MoonSound with 640 KB or less cannot play it.`,
    followPart: (p) => `Part ${p} and what it plays now. Click: while playing, the text follows this part; click again to follow every part`, hintSuggest: 'suggestions', fontSize: 'Text', fontSizeTip: 'Editor text size',
    uiSize: 'Menus', uiSizeTip: 'Size of the menus, buttons and panels (100–200%; a narrow window allows less)',
    browse: 'Samples…', samplesTitle: 'Samples on GitHub', refresh: 'Refresh', search: 'Search songs…',
    liveSource: (time) => `Live from github.com/ToughkidDev/MUCOMSX (Samples, main branch) · read at ${time}. New files appear as soon as they are committed.`,
    bundledSource: 'GitHub could not be reached, so this is the list built into the page; it may be missing the newest files.',
    loadingList: 'Reading the Samples folder…', noMatch: 'No files match.',
    error: 'Error', warning: 'Warning', counts: (e, w) => `${e} error${e === 1 ? '' : 's'} · ${w} warning${w === 1 ? '' : 's'}`,
    opl4Stream: (f) => `OPL4 stream MUB: ${f.bytes.toLocaleString('en')} bytes · ${f.ticks.toLocaleString('en')} ticks, ${f.loopTick >= 0 ? `repeats from tick ${f.loopTick.toLocaleString('en')}` : 'ends'} · ${f.notes.toLocaleString('en')} notes`,
    opl4InPlace: (x) => `?${x.table}: the song's own table is played in place of the package's (its instrument @${x.instrument} picks ?${x.table})`,
    opl4Load: (f) => `Heaviest tick: about ${f.heaviest}% of a tick on an MSX (Z80, 3.58 MHz; an estimate), at tick ${f.heaviestTick.toLocaleString('en')}` + (f.over ? ` · ${f.over} tick(s) over 100%` : '') + (f.moved ? ` · ${f.moved.toLocaleString('en')} update(s) of sounding WAV notes moved to the next tick (from ${f.movedTicks.toLocaleString('en')} full tick(s))` : ''),
    opl4Mix: (f) => `FM mix: ${f.fmMix ? '−' + f.fmMix : '0'} dB, chosen so that RHTM and ADPB are as loud against the FM as on a YM2608` + (f.fmShort ? ` (the loudest is still ${f.fmShort} dB short)` : ''),
    opl4SilentEnd: (f) => (f.silentEnd === 2 ? 'The repeat of the other chips\' rows has no sound in it' : f.silentEnd === 3 ? 'The repeats (L) of these rows and of the other chips\' rows have no sound in them' : 'The repeat (L) of the OP3, WAV, RHTM and ADPB rows has no sound in it (rests only)') + ': taken as the end, so the song ends instead of repeating in silence',
    opl4Adpcm: (f) => `YM2608 ADPCM block: ${f.adpcm.toLocaleString('en')} bytes` + (f.adpcmWhole ? `, only the samples the K part plays (the whole bank is ${f.adpcmWhole.toLocaleString('en')} bytes)` : f.adpcmNotFollowed ? ', the whole #pcm bank: a row other than K writes the ADPCM\'s address registers, so the samples\' addresses cannot be followed' : ''),
    opl4Echo: (e) => `${e.row} echoes ${e.source} ${e.clocks} clocks late (${e.ms} ms${e.firstTempo ? ' at the first tempo' : ''})`,
    where: (r, c, part, located) => `line ${r}${c > 0 ? `, column ${c}` : ''}${part ? ` · part ${part}` : ''}${located ? ' · found by the playground' : ''}`,
    whatLabel: 'What it means:', fixLabel: 'How to fix:', formLabel: 'Correct form:',
    compileFailedN: (n) => `Could not compile: ${n} error${n === 1 ? '' : 's'}. Details are on the right.`,
    loadingVgm: 'Loading the VGM player (about 20 MB, first time only)…', vgmFailed: 'The VGM player could not be loaded: ',
    clickToStart: 'Click anywhere on the page to start the sound (the browser needs a click first).',
    unsupported: (n) => `${n} is not a file this player opens.`,
    mgsFailed: (n) => `${n} (MGS) could not be converted: `,
    mdxFailed: (n) => `${n} (MDX) could not be converted: `,
    mdxConverted: (n, parts, note) => `Converted ${n} (MXDRV) to a MUC for the OPNA, ${parts} parts${note ? `; ${note}` : ''}. It is an arrangement: voices and levels are approximations, and what could not be carried over is listed at the top of the MUC.`,
    mdxNoPdx: (f) => `the ADPCM track is left out, as ${f || 'the PDX file'} was not with it (open or drop it together with the MDX)`, mdxScc: (n) => `${n} FM track${n > 1 ? 's' : ''} on the SCC`, mdxOpll: (n) => `${n} FM track${n > 1 ? 's' : ''} on the MSX-MUSIC with a voice of its own`,
    mdxClock: (d) => `one clock for ${d} ticks`, mdxPcm: (n, kb) => `${n} samples as a PCM bank (${kb} KB)`, mdxDrums: (n) => `${n} drum sample${n > 1 ? 's' : ''} on the OPNA's own rhythm part`, mdxPcmLeft: (n, kb) => `PCM FAILED IN PART: ${n} sample${n > 1 ? 's' : ''} did not fit the PCM bank (the song needs ${kb} KB; a bank holds 256 KB, 32 samples, 64 KB each) and ${n > 1 ? 'are' : 'is'} silent. ${n > 1 ? 'They are' : 'It is'} attached as WAV: make room in the PCM tab (Edit: Trim, Resample) and Import ${n > 1 ? 'them' : 'it'}; the MUC's top comment lists the numbers`,
    mgsConverted: (n, parts, left) => `Converted ${n} (MGSDRV) to a MUC for the OPNA, ${parts} parts${left ? `; not carried over: ${left}` : ''}. It is an arrangement: voices and envelopes are approximations.`,
    mgsNoY: (n) => `${n} register writes (y; mostly drum pitch)`, mgsNoHardEnv: 'the PSG hardware envelope', mgsNoOpllEnv: 'envelopes on the MSX-MUSIC parts',
    mgsDrift: 'a repeat that changes from pass to pass', mgsTracksDropped: 'FM tracks beyond nine', mgsUnknown: 'a command this reader does not know', playingFile: (n) => `Playing ${n}`,
    channelView: '▦ Channels', channelViewTip: 'Channel view (MDPlayer4Mac style) / editor',
    plButton: '☰ Playlist', plTip: 'Playlist mode: a list of songs on the right. Dropped songs are added to it; dropped on the list they are only added, dropped anywhere else they are added and played. A dropped folder opens it with every song in the folder.',
    plTitle: (n) => `Playlist · ${n} ${n === 1 ? 'song' : 'songs'}`, plClear: 'Clear', plClearTip: 'Take every song off the list', plRemove: 'Take off the list',
    plHint: 'Click a song to play it. Drop songs or a folder here to add them; drop them elsewhere to add and play.',
    plShare: '🔗 Share', plShareTip: 'Make a link that opens this playlist (a folder of samples) with the song chosen in it', plShareOnlyFolder: 'Only a playlist of one sample folder (its 📂 button) can be shared as a link.', plShareInfo: (d, n) => `The folder ${d}: ${n} songs, from the repository (songs added to it later are listed too).`, plShareSong: (n) => `Opens with ${n}.`, plSharedOpened: (d, n) => `Opened the shared playlist ${d} (${n} songs). Press Play to listen, or pick a song.`,
    plAdded: (n) => `Added ${n} ${n === 1 ? 'song' : 'songs'} to the playlist`, folderToPlaylist: (d) => `Open the songs of ${d} in the playlist, to pick, hear and edit them`, plNoSongs: (n) => `No .muc / .mub / .vgm / .vgz in ${n}`,
    dropPlaylist: 'Drop on the playlist to add · anywhere else to add and play · a folder adds all its songs', split: 'Split', splitOff: 'One view', splitSide: 'Two views, side by side',
    splitStack: 'Two views, one above the other', zoom: 'Size', zoomFit: 'Fit',
    cvEmpty: 'Play a song to see its chips here, as in MDPlayer.', cvOther: 'No channel view for: ',
    cvMixerTip: 'Channel volume (MUC and .mub), in MDPlayer4Mac\'s mixer units (0.5 dB steps): from -32 (-16 dB) to +20 (+10 dB), with OFF below -32; 0 is the song\'s own level, 35/43 of the way along as in MDPlayer. Drag a fader along its channel row: it rests at 0 for a moment on the way through. The key at the right puts that fader back to 0; the wheel moves it 0.5 dB; click the number to switch the channel off and on; double-click a fader for 0, or VOL for every channel of the chip. It works on the registers the song writes (FM: the carriers\' TL; SSG / PSG / OPLL / SCC: their volume; rhythm, ADPCM: their level; a #opl4 song or stream MUB: the OPL4\'s FM and wave channels, the PSG and the SCC it plays on), so louder goes only as far as a register can and a channel on the SSG hardware envelope can only be switched off. Kept for the next songs; saved .mub / .vgm files are not changed.',
    cvMixerResetTip: 'RESET VOL: every channel volume of every chip back to 0, the song\'s own level, including channels switched OFF. The Volume slider in the toolbar is not changed.',
    recovered: (n) => `Attached ${n} again from the Samples folder.`,
  },
  ko: {
    back: '← MUCOMSX', tagline: 'MUCOM88 MML을 쓰고 바로 들어보기',
    prevSong: '플레이리스트의 이전 곡 (랜덤에서는 바로 전에 들은 곡)', nextSong: '플레이리스트의 다음 곡 (랜덤에서는 무작위로 다른 곡)',
    loopOff: '루프 버튼은 2곡 이상인 플레이리스트에서 쓸 수 있습니다. 곡이 하나면 한 번(1+1) 연주합니다.',
    loopOnce: '한 번', loopLoop: '반복', loopRandom: '랜덤',
    loopOnceTip: '한 번: 곡을 끝까지 연주하고, 루프가 있으면 루프를 한 번 더(1+1) 연주한 뒤 페이드아웃하고 플레이리스트의 다음 곡으로 넘어갑니다. 마지막 곡이 끝나면 멈춥니다. 누르면 반복.',
    loopLoopTip: '반복: 정지할 때까지 곡을 계속 반복합니다(루프가 없는 곡은 처음부터 다시). 누르면 랜덤.',
    loopRandomTip: '랜덤: 플레이리스트의 곡을 무작위 순서로 하나씩, 각각 한 번(1+1) 연주합니다. 곡이 하나뿐이면 한 번만. 누르면 한 번.',
    play: '▶ 재생', pause: '❚❚ 일시정지', resume: '▶ 계속', stop: '■ 정지', volume: '음량', speed: '속도', examples: '예제', open: '열기…',
    addFiles: '음색 / PCM 추가', save: '저장', saveTip: '곡을 내 컴퓨터에 .muc, .mub, .vgm, .mp3, .wav 중 하나로 저장 (Ctrl+S는 바로 .muc로 저장)', saveTitle: (n) => `“${n}” 저장 형식`, saveAsMuc: 'MML 텍스트(Shift-JIS). MUCOM88, MUCOMSX, 이 페이지에서 엽니다 (지금 곡만)', saveAsMub: '음색을 포함한 컴파일된 곡. MDPlayer 등 MUCOM88 플레이어용 (지금 곡만)', saveAsVgm: '곡이 칩에 쓰는 레지스터 기록. 어떤 VGM 플레이어로도 재생 (루프가 있으면 1+1, 최대 60분)', saveAsMp3: '압축한 소리. 어떤 음악 플레이어로도 재생 (루프가 있으면 1+1 후 페이드아웃, 최대 60분)', saveAsWav: '압축하지 않은 소리, 44.1 kHz 16비트 스테레오 (1분에 약 10 MB, 지금 곡만)', mp3Title: 'MP3 음질', mp3Q_cbr192: '192 kbps', mp3Qd_cbr192: '고정 비트레이트: 좋은 음질, 1분에 약 1.4 MB', mp3Q_cbr320: '320 kbps', mp3Qd_cbr320: '고정 비트레이트: 최고 음질, 1분에 약 2.3 MB', mp3Q_cbr128: '128 kbps', mp3Qd_cbr128: '고정 비트레이트: 작은 파일, 1분에 약 0.9 MB', mp3Q_vbr0: 'VBR V0', mp3Qd_vbr0: '가변 비트레이트, 최고 음질 (평균 약 245 kbps)', mp3Q_vbr2: 'VBR V2', mp3Qd_vbr2: '가변 비트레이트, 표준 (평균 약 190 kbps)', audioTitle: (n) => `${n} 만드는 중`, audioStarting: '엔진을 준비하는 중…', audioProgress: (time, loop) => `렌더링: ${time}${loop ? ` (루프 ${loop})` : ''}`, audioEncoding: (time) => `파일 마무리 중 (${time})…`, audioSaved: (n, mb, time, looped, capped) => `${n} 저장: ${time}, ${mb} MB${looped ? ' (1+1 후 페이드아웃)' : ''}${capped ? ', 60분에서 자름' : ''}.`, audioCancelled: (n) => `${n}: 취소했습니다.`, audioFileFailed: (n) => `${n}을(를) 만들지 못했습니다: `, saveScopeTitle: (k) => `${k} 저장: 어떤 곡을`, saveScopeOne: '지금 곡만', saveScopeOneD: (n) => `${n}, 편집기에 있는 그대로`, saveScopeAlbum: (n) => `플레이리스트 전체를 OPL4 앨범 하나로 (${n}곡)`, saveScopeAlbumD: '#opl4 스트림 MUB를 .mua 파일 하나에. 여러 곡이 올리는 같은 웨이브는 한 번만 넣습니다 (이 페이지에서 열면 플레이리스트가 되고, 곡마다 원래의 .mub 그대로)', notOpl4Song: '#opl4 곡이 아님', albumSaved: (z, n, mb, less) => `${z} 저장: ${n}곡, ${mb} (${less}).`, albumLess: (d) => `.mub 파일들보다 ${d} 작음`, albumMore: (d) => `.mub 파일들보다 ${d} 큼. 함께 쓰는 샘플이 적어 앨범으로 줄지 않습니다`, albumEven: '.mub 파일들과 같은 크기', saveScopeAll: (n) => `플레이리스트 전체 (${n}곡)`, saveScopeAllD: '플레이리스트의 모든 곡을 각자의 음색·PCM 파일과 함께 변환해 ZIP 하나로', batchTitle: (k, n) => `${n}곡을 ${k}로 저장하는 중`, batchProgress: (i, n, name, extra) => `${i} / ${n}: ${name}${extra ? '\n' + extra : ''}`, batchZipping: (n) => `파일 ${n}개를 ZIP으로 묶는 중…`, batchSaved: (z, n, mb) => `${z} 저장: 파일 ${n}개, ${mb} MB.`, batchSkipped: (n, list) => `빠진 곡 (${n}): ${list}.`, batchNothing: (k) => `플레이리스트에서 ${k}로 저장할 수 있는 곡이 없습니다.`, batchUnreadable: '읽을 수 없음', batchSongs: (n) => `${n}곡`, nowPlaying: '재생 중', messages: '컴파일 메시지',
    files: '음색 / PCM 파일', filesHint: '#voice, #sccvoice, #pcm, #@pcm, #opl4wav, #opl4wavs로 지정한 파일입니다. 버튼으로 추가하거나 페이지에 끌어다 놓으세요. 뱅크 버튼에서 음색·파형·샘플을 보고 편집합니다.',
    share: '공유', shareTip: '이 곡을 바로 재생할 수 있는 링크로 만듭니다',
    docLink: '사용 설명서', docLinkTip: '사용 설명서: MUCPlayground 사용법, MML 문법 레퍼런스 전체, 메시지 설명 (새 탭으로 열림)',
    playerMode: '플레이어 모드', playerModeTip: '플레이어 모드: 편집기 자리에 MDPlayer4Web을 띄웁니다. 다시 누를 때까지 나머지 화면은 꺼집니다',
    playerModeOn: '플레이어 모드 — MDPlayer4Web. 플레이어 모드를 다시 누르면 편집기로 돌아갑니다.', shareTitle: '이 곡 공유하기', shareCopy: '복사', shareCopied: '복사됨 ✓', shareNative: '공유…',
    shareFileRepo: (n) => `저장소의 "${n}" 링크입니다. 채널 뷰로 열리고 재생됩니다.`,
    shareFileEmbedded: (n, kb) => `"${n}"은(는) 내 파일이라 링크 안에 담겨 갑니다(${kb} KB). 열면 재생됩니다.`,
    shareFileTooBig: (n, kb) => `"${n}"(${kb} KB)은(는) 링크에 담기에 너무 큽니다(압축 후 최대 96 KB). 저장소 Samples 폴더에 올린 뒤 샘플 목록에서 공유하세요.`,
    sharePlaylistNow: (d) => `지금 열려 있는 플레이리스트: ${d} 폴더입니다.`,
    shareSample: (n) => `저장소의 샘플 "${n}" 링크입니다. 음색·PCM 파일도 함께 열립니다.`,
    shareExample: '내장 예제 링크입니다.',
    shareText: (kb) => `곡 텍스트가 링크 안에 들어 있습니다(압축 ${kb} KB). 이후에 고친 내용은 들어가지 않습니다.`,
    shareRepoFiles: (names) => `저장소에서 가져올 파일: ${names}`, shareEmbedded: (names) => `링크 안에 든 파일: ${names}`,
    shareMissing: (names) => `링크에 없는 파일: ${names}. 너무 크거나 첨부되지 않았습니다. 저장소의 Samples 폴더에 넣거나 따로 보내 주세요.`,
    shareLong: (n) => `링크 길이가 ${n.toLocaleString()}자입니다. 일부 메신저는 긴 링크를 자를 수 있습니다.`,
    shareAutoPlay: '지금 연주 중이므로, 링크를 열면 곡을 연 뒤 바로 연주를 시작합니다 (브라우저에 따라 첫 탭을 한 번 해야 소리가 납니다).',
    shareView: (v) => `지금처럼 편집기 옆에 ${v}을(를) 연 상태로 엽니다.`,
    shareHow: '링크를 연 사람의 브라우저에 이 곡과 파일이 그대로 열리고, 재생만 누르면 됩니다.',
    shareFailed: '링크를 만들지 못했습니다: ',
    sharedOpened: (n) => `공유된 곡 "${n}"을(를) 열었습니다. 재생을 눌러 들어 보세요.`, sharedBad: '공유 링크를 읽지 못했습니다: ',
    sharedKept: '열려 있던 내 곡은 따로 보관했습니다.', sharedRestore: '되돌리기', sharedRestored: '이전에 쓰던 곡을 되돌렸습니다.',
    reference: '빠른 참조',
   
   
    manual: 'MML 전체 설명:',
    credit1: '컴파일러, 드라이버, 칩 에뮬레이션은 MDPlayer4Mac의 것을 브라우저용으로 빌드했습니다: ToughkidCST의 MDPlayer4Mac과 MUCOMSX, kuma4649의 mucomDotNET과 MDSound. GPL-3.0.',
    credit2: 'MUCOM88 © 古代祐三, CC BY-NC-SA 4.0.', source: '소스와 라이선스',
    drop: '.muc / .mgs / .mdx / .mub / .mua / .vgm / .vgz를 놓으면 재생합니다 — 음색·PCM 파일은 첨부되고, 폴더를 놓으면 그 안의 곡을 고를 수 있습니다',
    loading: '엔진을 불러오는 중 (약 11 MB, 처음 한 번만)…', ready: '준비됐습니다. 재생 또는 Ctrl+Enter를 누르세요.',
    loadFailed: '엔진을 불러오지 못했습니다: ', compiling: '컴파일 중…', playing: '재생 중',
    compiled: (ms, size) => `${ms} ms에 컴파일, ${size.toLocaleString()} 바이트.`,
    compileFailed: '컴파일 오류입니다. 오른쪽 메시지를 확인하세요.', stopped: '정지했습니다.', paused: '일시정지했습니다. 계속(F8)을 누르면 이어서 연주합니다.', ended: '끝났습니다.',
    silentEnv: (p) => `${p} 파트는 첫 음표 앞에 @나 E가 없어서 첫 음들의 소리가 나지 않습니다.`,
    silentVol: (p) => `${p} 파트는 첫 음표 앞에 v가 없어서 첫 음들의 소리가 나지 않습니다.`,
    sjisLoss: (chars, n) => `Shift-JIS로 그대로 쓸 수 없는 문자 ${n}종류가 "?"나 비슷한 다른 문자(é는 e)로 저장됩니다: ${chars}\nMSX용 MUC에는 영어와 일본어만 쓸 수 있습니다. 그래도 저장할까요?`,
    waveInfo: (n, e, lo, hi) => `샘플 ${n}/${e} · 최소 ${lo} · 최대 ${hi}`, wave64: ' · 평균 내어 32개로 연주',
    waveFromFile: (m, f) => ` · ${f}의 파형 ${m}`, waveCopyOf: (m) => ` · ?WD${m}의 복사`, waveNoSource_file: (m, f) => `${f}에 파형 ${m}이 없거나 파일이 첨부되지 않았습니다.`, waveNoSource_muc: (m) => `이 곡에 ?WD${m}이 정의되어 있지 않습니다.`, waveShareTip: '이 줄이 아니라 가져오는 원래 파형을 편집',
    waveCount: (n, e) => `샘플이 ${e}개 필요한데 ${n}개입니다.`, waveRange: '샘플은 -128~127이어야 합니다(빨간색).',
    waveBad: '숫자가 아닌 샘플이 있습니다(빨간색).', waveOpen: '닫는 }가 없습니다.', waveTail: '닫는 } 뒤에는 주석만 올 수 있습니다.', waveEdit: '✎ 편집', waveEditTip: '이 파형을 파형 편집기에서 편집 (Furnace 방식)', fmEditTip: '이 음색을 FM 음색 편집기에서 편집 (Furnace 방식)',
    bankTitle: '음색 뱅크', bankTip: 'FM 음색 뱅크: 곡의 FM 음색(음색 파일과 MUC)을 텍스트 옆에 표시', bankTo: '대상',
    bankFmButton: 'FM 뱅크', bankSccButton: 'SCC 뱅크', bankSccTip: 'SCC 파형 뱅크: 곡의 SCC 파형(파형 파일과 MUC)을 텍스트 옆에 표시',
    bankWavButton: 'OPL4 웨이브', bankWavTip: 'OPL4 패키지: 곡의 웨이브 악기, OPL 음색, 표(곡의 것과 #opl4wavs의 .o4w 패키지의 것)를 텍스트 옆에 표시',
    bankFile_wav: (name, n) => `${name} · 악기 ${n}/1024`, bankNoFile_wav: '웨이브 패키지(.o4w) 없음',
    bankEmpty_wav: '아직 OPL4 웨이브가 없습니다. .wav / .fui를 가져오거나 폴더째 추가하면 패키지(.o4w)가 만들어집니다. 있는 패키지는 로드하세요.', bankNotDat_wav: (name) => `${name}은 OPL4 웨이브 패키지(.o4w)가 아닙니다`,
    bankLoaded_wav: (name, n) => `${name}: 악기 ${n}개`, bankImported_wav: (n, to) => `${to}에 악기 ${n}개 추가`, bankImportNone_wav: (names) => `${names}에 읽을 수 있는 소리 없음`,
    bankFolderNone_wav: '그 폴더에 .wav나 .fui 파일이 없습니다.',
    bankRenumber: '번호', bankFolder: '폴더', bankTakeOut: '꺼내기', bankNewFile: '새로',
    bankRenumberFileOnly: (file) => `번호는 ${file}에 든 것만 여기서 바꿉니다 (MUC 정의는 텍스트에서)`, bankRenumberPrompt: (n, a, b) => `${n}의 새 번호 (${a}~${b}). 이미 쓰는 번호면 둘이 자리를 바꿉니다. 이 곡이 쓰는 곳은 물어 봅니다.`,
    bankRenumberBad: (a, b) => `번호는 ${a}~${b}입니다`, bankRenumbered: (a, b) => `${a} → ${b}`, bankSwapped: (a, b) => `${a}와 ${b}의 자리를 바꿈`,
    bankNewFilePrompt: '새 패키지의 이름', bankNewFileKeeps: (name) => `(${name}은 첨부 파일에 그대로 남습니다.)`, bankNewFileTaken: (name) => `${name}이 이미 첨부되어 있습니다. 비우고 새로 만들까요?`, bankNewFileMade: (name) => `${name}: 빈 패키지를 만들었습니다`,
    o4wNote: (samples, kb) => ` · 샘플 ${samples}/1024 · ${kb} KB`, o4wPick: (samples, kb) => `샘플 ${samples}개, ${kb} KB`, o4wFull: (n) => `서로 다른 샘플이 ${n}개가 됩니다. 패키지에는 1024개까지 들어갑니다.`,
    o4wSlower: (n) => `OPL4가 받는 길이보다 긴 샘플 ${n}개는 레이트를 낮춰 맞춤`, o4wInPack: (n) => `@${n}은 이미 패키지의 악기입니다`,
    o4wLine: (n) => `@${n}의 #opl4wav 줄에 고칠 것이 있습니다`, o4wTaken: (name) => `${name} 저장`, o4wPackTitle: (name) => `${name}에 있음`, o4wLoop: '루프',
    bankPcmButton: 'PCM 뱅크', bankPcmTip: 'ADPCM 샘플 뱅크: 곡의 PCM 샘플(#pcm 뱅크 파일 또는 MUC의 #@pcm WAV)을 텍스트 옆에 표시',
    bankFile_pcm: (name, n) => `${name} · 샘플 ${n}개`, bankNoFile_pcm: 'PCM 뱅크 파일 없음', bankFileIgnored: (name) => `${name}: 사용 안 됨 (MUC의 #@pcm이 대신함)`,
    bankEmpty_pcm: '아직 PCM 샘플이 없습니다. .wav(또는 뱅크, .mub, .vgm)를 가져오거나, 뱅크 파일(mucompcm.bin)을 로드하세요.', bankNotDat_pcm: (name) => `${name}은 MUCOM88 PCM 뱅크가 아닙니다`,
    bankLoaded_pcm: (name, n) => `${name}: 샘플 ${n}개`, bankImported_pcm: (n, to) => `${to}에 샘플 ${n}개 추가`, bankImportNone_pcm: (names) => `${names}에 PCM 샘플 없음`,
    bankCopiedAll: (n) => `뱅크 파일의 ${n}개를 MUC로 복사 (#@pcm이 있으면 컴파일러는 MUC 것만 씀)`, bankMovedAllToDat: (n, name) => `#@pcm 샘플 ${n}개를 모두 ${name}로 옮김`,
    pcmMissingWav: (name) => `${name}: 첨부 안 됨`, pcmBadWav: 'WAV는 8 / 16비트 모노여야 함 (편집 후 적용하면 맞춰 씀)', pcmFileNote: (kb) => ` · ${kb} KB / 256`,
    bankShowEmpty: '빈 칸', bankAdd: '추가', bankDel: '삭제', bankEdit: '편집', bankRename: '이름', bankImport: '가져오기', bankLoad: '로드', bankSave: '저장',
    bankAddTip: '첫 빈 번호에 음색 추가 (Furnace 기본 음색). 대상: 음색 파일 또는 MUC', bankDelTip: '선택한 음색 삭제 (Delete)', bankEditTip: '선택한 음색을 FM 음색 편집기에서 편집 (Enter)',
    bankRenameTip: '선택한 음색 이름 바꾸기 (6자, 음색 파일만)', bankToDatTip: '선택한 MUC 음색을 음색 파일로 옮기기 (같은 번호)', bankToMucTip: '선택한 음색 파일의 음색을 MUC 정의로 복사',
    bankImportTip: '.dat, .muc, .mub, .vgm / .vgz 파일에서 음색을 가져와 뒤에 추가', bankLoadTip: '이 곡에 .dat 음색 파일 사용 (#voice)', bankSaveTip: '음색 파일 내려받기 (없으면 MUC 음색으로 만들어서)', bankUndoTip: '음색 파일의 마지막 변경 되돌리기',
    bankFile_fm: (name, n) => `${name} · 음색 ${n}개`, bankFile_scc: (name, n) => `${name} · 파형 ${n}개`, bankFileMissing: (name) => `${name}: 첨부 안 됨`, bankNoFile_fm: '음색 파일 없음', bankNoFile_scc: '파형 파일 없음',
    bankEmpty_fm: '아직 FM 음색이 없습니다. 추가하거나, 파일에서 가져오거나, 음색 파일을 로드하세요.', bankEmpty_scc: '아직 SCC 파형이 없습니다. 추가하거나, 파일(.dat, .muc, .vgm, Furnace)에서 가져오거나, 파형 파일(SCWD)을 로드하세요.', bankHint: '항목을 클릭하면 들립니다 · Ctrl/⌘+클릭이나 Shift+클릭으로 여러 개 선택 · 더블클릭(또는 @)하면 커서 위치에 @n을 씀 · ? 키로 단축키 목록',
    bankSrc_dat: 'DAT', bankSrc_muc: 'MUC', bankSrc_over: 'MUC▸DAT', bankOverTip: 'MUC에도 정의되어 있어 음색 파일보다 우선합니다', bankInline: '(MUC 정의)',
    bankInMuc: (row) => `MUC ${row}행에 정의`, bankInDat: (name) => `${name}에 있음`, bankUses: (n) => `음표 ${n}개가 사용`, bankUnused: '곡에서 사용 안 함',
    bankFull: (n) => `${n}개 번호를 모두 쓰고 있습니다`, bankAdded: (n, to) => `${n}을 ${to}에 추가`, bankDelUsed: (n, k) => `${n}은 음표 ${k}개가 사용합니다. 그래도 삭제할까요?`,
    bankDeleted: (n) => `${n} 삭제`, bankDelMucKeepDat: (n) => `${n}의 MUC 정의를 삭제했습니다. 이제 음색 파일의 ${n}이 쓰입니다`,
    bankPicked: (n, list, used) => `${n}개 선택: ${list}` + (used ? ` · 그중 ${used}개는 곡에서 사용 중` : '') + ' · Delete로 한꺼번에 삭제, D / M으로 옮기기',
    bankDelMany: (n, list, used) => `이 ${n}개를 삭제할까요?\n${list}` + (used ? `\n그중 ${used}개는 곡에서 사용 중입니다.` : ''),
    bankDeletedN: (n) => `${n}개 삭제`, bankKeptDat: (n, file) => `그중 ${n}개는 ${file}에 남아 있음 (MUC 정의만 삭제)`,
    bankMovedN: (n, name) => `${n}개를 ${name}로 옮김`, bankCopiedN: (n) => `${n}개를 MUC로 복사`, bankTargetNow: (to) => `이제 새 항목은 ${to}에 들어갑니다`,
    bankKeys: (file) => `단축키: ↑↓ 이동 · Shift+↑↓ / Shift+클릭 범위 선택 · Ctrl/⌘+클릭 추가 선택 · Ctrl/⌘+A 전체 · Esc 하나만 · Space/P 듣기 · Enter/E 편집 · Insert/N 추가 · Delete 삭제 · F2/R 이름 · D →${file} · M →MUC · I 가져오기 · L 로드 · S 저장 · U 또는 Ctrl/⌘+Z 되돌리기 · Y 다시 · T 대상 전환 · B 빈 칸 · @ 텍스트에 @n 쓰기 · 1 2 3 4 탭 · OPL4 패키지에서: V 복제 · G 번호 · 4를 다시: 다음 하위 탭 · F 폴더 · X 꺼내기 · C 새로 · F6 텍스트 ⇄ 뱅크`,
    bankFormText: '이 음색은 @% 형식이라 텍스트에서 편집하세요', bankRenameDatOnly: '이름은 음색 파일의 음색에만 있습니다', bankRenamePrompt: (room) => `이름 (${room || '영문·숫자 6자까지'})`, bankRoom_wav: '32바이트까지, 한글은 10자까지', bankRoom_pcm: '16자까지',
    bankToDatNeedsMuc: 'MUC에 정의된 음색을 고르세요', bankToMucNeedsDat: '음색 파일의 음색을 고르세요', bankAlreadyMuc: 'MUC에 이미 이 번호가 정의되어 있습니다',
    bankMovedToDat: (n, name) => `${n}을 ${name}로 옮김`, bankCopiedToMuc: (n) => `${n}을 MUC로 복사`, bankNotDat_fm: (name) => `${name}은 음색 파일이 아닙니다`, bankNotDat_scc: (name) => `${name}은 SCC 파형 파일(SCWD)이 아닙니다`,
    bankLoaded_fm: (name, n) => `${name}: 음색 ${n}개`, bankLoaded_scc: (name, n) => `${name}: 파형 ${n}개`, bankSavedFromMuc: 'MUC 음색으로 만든 음색 파일을 저장했습니다', bankNothingToUndo: '되돌릴 것이 없습니다',
    bankImported_fm: (n, to) => `${to}에 음색 ${n}개 추가`, bankImported_scc: (n, to) => `${to}에 파형 ${n}개 추가`, bankImportSame: (n) => `${n}개는 이미 있음`, bankImportFull: (n) => `${n}개는 빈 번호가 없어 제외`, bankImportNone_fm: (names) => `${names}에 FM 음색 없음`, bankImportNone_scc: (names) => `${names}에 SCC 파형 없음`,
    manTitle: '문법', manTip: '문법 설명서 모드: 에디터 옆에 MML 설명서(MUCOM88, mucomDotNET 확장 명령)를 띄우고, 예제는 넣기로 곡에 넣습니다',
    scopeTitle: '스코프', scopeTip: '오실로스코프 모드: 곡이 재생되는 동안 채널마다 파형을 텍스트 옆에 보여 줌',
    scopeWindow: '시간폭', scopeWindowTip: '각 파형을 얼마나 길게 보여 줄지 (5–100 ms, 더블클릭하면 25 ms)',
    scopeMix: '믹스', scopeMixTip: '채널들 아래에 전체 폭으로: 실제로 나가는 소리, 모든 채널을 설정한 음량으로 합친 파형 (VGM 파일도 표시)', scopeMixLabel: 'MIX',
    scopeMeters: '레벨', scopeMetersTip: '각 패널 아래쪽 가운데의 흰 막대, 채널이 클수록 넓어짐 (칩의 최대 출력에 대한 최고점)',
    scopeAll: '모든 채널', scopeAllTip: '아직 소리가 나지 않은 채널까지 곡이 쓰는 칩의 모든 채널을 보여 줌',
    scopeIdle: '곡을 재생하면 채널마다 파형이 보입니다', scopeWaiting: '아직 소리가 난 채널이 없습니다',
    scopeVgm: '이 파일의 칩은 채널별로 읽을 수 없어 믹스만 보여 줍니다',
    scopeChannels: (n, list) => `채널 ${n}개의 오실로스코프: ${list}`, scopeCount: (n) => `채널 ${n}개`,
    ckTitle: '건반', ckParts: (n) => `${n}개 파트, 연주하는 대로`, ckIdle: '곡을 연주하면 파트마다 건반이 여기에 나옵니다',
    trkFile: '재생 중인 파일의 칩 레지스터에서 읽은 음표입니다(행 = Row × 1/60초). 읽기 전용.',
    trkView: '보기', trkViewPattern: '패턴', trkViewPatternTip: 'Furnace 패턴처럼 행과 칸으로 보기 (여기서 편집)', trkViewRoll: '롤', trkViewRollTip: '음을 피아노 롤 위의 색깔 선으로 보기. 고정된 재생선 옆으로 시간이 흐릅니다. 휠이나 ← →로 둘러보고, 음을 누르면 텍스트에서 그 위치를 보여 줍니다 (보기 전용)',
    trkViewMmlTip: '지금 연주되는 MML 줄만 파트마다 한 줄씩 보기. 연주 중인 음을 표시합니다 (보기 전용)', trkMmlColumns: '행 번호 / 원본 MML', trkMmlNote: '노란색은 음표', trkMmlRest: '파란색은 쉼표', trkMmlWhere: (bar, all, beat) => `${bar} / ${all} 마디   ${beat} 박`, trkMmlEmpty: '아직 음표가 있는 파트가 없습니다.', trkMmlFile: '연주 중인 파일에는 MML이 없습니다. 패턴이나 롤로 보세요.', trkMmlHint: '음을 누르면 텍스트에서 그 위치를 보여 줍니다. 정지 중에는 ← →로 한 박자씩 옮깁니다',
    trkTitle: '트래커', trkTip: '트래커 모드: 곡을 텍스트 옆에 트래커 패턴으로 보여 주고 양쪽 어디서든 편집', trkRow: '행',
    trkHint: '셀을 클릭하고 입력: Z S X … / Q 2 W …는 음, Delete는 쉼표, 1은 노트 오프, @·v 칸은 16진 숫자. ↑↓←→ PgUp PgDn 이동, 숫자패드 / * 옥타브. Ctrl+Z 되돌리기, ? 전체 키',
    trkInput: '입력', trkInputDisplay: '표시 형식대로 (C#4, OFF, 0F)', trkInputTracker: '빠른 키 (Z S X / Q 2 W)',
    trkHintDisplay: '셀을 클릭하고 표시된 형식대로 입력: C#4 / D-5 (음, # 또는 -, 옥타브 1–8), OFF, ... (쉼표). @·v 칸은 16진 두 자리(WAV의 @는 세 자리). Enter는 지금 값을 편집, Delete는 쉼표. Ctrl+Z 되돌리기, ? 전체 키',
    trkTypeNote: '음: A–G, # 또는 -, 옥타브 1–8 (C#4, D-5). OFF는 노트 오프, ...는 쉼표. Enter로 C만 넣으면 위의 옥타브로', trkTypeHex: (k, n, low, high) => (n === 3 ? `${k}: 16진 세 자리 (${low.toString(16).toUpperCase().padStart(3, '0')}–${high.toString(16).toUpperCase()}, 곧 ${k}${low}–${k}${high}). 짧으면 Enter` : `${k}: 16진 두 자리 (00–FF). 한 자리는 Enter`),
    trkRange: (k, low, high) => `이 칸의 ${k}는 ${low}–${high}입니다(16진 ${low.toString(16).toUpperCase()}–${high.toString(16).toUpperCase()}). 원문은 그대로 두었습니다`,
    trkRest: '쉼표', trkRestTip: '이 칸의 음을 쉼표로 (Delete)', trkOffTip: '노트 오프: 이 행부터 쉼표', trkKeysTip: '건반 모드 열기: 건반을 누르면 여기에 음이 입력됩니다',
    trkParamNote: '음색과 볼륨은 음이 시작하는 칸에 넣습니다', trkParamSet: (k, v) => `${k}${v} 설정`, trkParamNext: (k, v) => `${k}${v}: 더 긴 값이면 16진 숫자를 이어서 입력하세요`,
    trkEnded: '이 파트는 여기서 :로 끝납니다. 텍스트에서 그 뒤에 써 주세요', trkMulti: '여러 파트(예: BC)가 함께 쓰는 줄입니다. 고치면 모두 바뀝니다',
    trkWhere: (row, tick, len) => `${row}행 · ${tick}클록 · 길이 ${len}`, trkShared: '반복/매크로에서 한 번 쓴 음: 고치면 모든 반복에 적용됩니다',
    trkMacro: '매크로 안', trkPastEnd: '이 파트가 끝난 뒤입니다. 먼저 텍스트에 MML을 더 써 주세요', trkCannot: '타이, 포르타멘토, 에코 음은 텍스트에서 고쳐 주세요',
    trkEmpty: '파트 없음',
    trkStep: '간격', trkStepTip: '음·쉼표·값을 넣은 뒤 커서가 내려가는 행 수 (0이면 그대로)',
    trkUndoTip: '트래커의 마지막 편집 되돌리기 (Ctrl+Z)', trkRedoTip: '다시 하기 (Ctrl+Y 또는 Ctrl+Shift+Z)', trkHelpTip: '트래커 단축키 (?)',
    trkUndone: '되돌렸습니다', trkRedone: '다시 했습니다', trkNothingUndo: '되돌릴 트래커 편집이 없습니다', trkNothingRedo: '다시 할 편집이 없습니다',
    trkUndoStale: '그 뒤에 텍스트가 바뀌었습니다. 텍스트에서 되돌려 주세요 (텍스트에서 Ctrl+Z)',
    trkHelpClose: '닫기', trkHelpTitle: '트래커 단축키',
    trkKeysDisplay: [['C#4 · D-5 · C4', '음: 글자, # 또는 -, 옥타브 (C만 넣고 Enter면 위의 옥타브)'], ['OFF · ...', '노트 오프 · 쉼표'], ['00–FF', '@·v 칸: 음색과 음량'], ['0–9 · XD3', '효과(?XT4) 트랙: 효과 번호'], ['Enter · F2', '칸에 보이는 값 편집'], ['Delete', '음을 쉼표로']],
    trkKeysTracker: [['Z S X D C …', '아래 옥타브의 음'], ['Q 2 W 3 E …', '위 옥타브의 음'], ['1 · `', '노트 오프'], ['Delete', '음을 쉼표로'], ['숫자패드 / *', '옥타브 내림 · 올림'], ['0–F', '@·v 칸: 16진 두 자리']],
    trkKeysCommon: [['↑ ↓ ← →', '이동 (← →는 음·@·v 칸과 파트 사이)'], ['PgUp · PgDn', '16행'], ['Home · End', '맨 위 · 맨 아래'], ['Ctrl+↑ · Ctrl+↓', '파트의 이전 · 다음 음이나 쉼표'], ['Ctrl+Z · Ctrl+Y', '트래커 편집 되돌리기 · 다시 하기'], ['간격', '입력 뒤 내려가는 행 수'], ['?', '이 목록'], ['Esc', '닫기']],
    trkSrHelp: '곡의 패턴입니다. 화살표로 행과 파트 사이를 이동하고, 표시된 형식(C#4, OFF)으로 음을, @·v 칸에는 숫자를 입력합니다. Ctrl+Z는 되돌리기, 물음표는 단축키 목록입니다.',
    trkSayCell: (part, chip, row, what, field) => `${part} ${chip}, ${row}행: ${what}. ${field}`,
    trkSayNote: (n, inst, vol, len) => `${n}${inst ? `, 음색 ${inst}` : ''}, 음량 ${vol}, ${len}클록`, trkSayRest: (len) => `쉼표, ${len}클록`,
    trkSayHeld: (n) => `${n} 이어짐`, trkSayEmpty: '빈 칸', trkSayFieldNote: '음 칸',
    trkFxUndefined: (n) => `이 곡에는 ?XD${n} 정의가 없습니다`, trkFxRange: () => '효과 음표는 XD0–XD9(c–a)입니다. a+와 b는 효과가 없습니다',
    trkFxDef: '이 ?XD 정의를 텍스트에서 보기', trkTypeFx: '효과: 숫자 0–9 또는 XD0–XD9, OFF는 노트 오프, ...는 쉼표',
    keysMode: '건반', keysTip: '건반 모드: 에디터 아래에 건반을 표시하고 마우스나 키보드로 연주',
    keysSource: '음원', keysOctave: '옥타브', keysOctDown: '옥타브 내림 (↓)', keysOctUp: '옥타브 올림 (↑)', keysClose: '건반 모드 닫기',
    keysHintOn: '키보드로 연주 중: Z S X D C … (아래), Q 2 W 3 E … (위), ↑↓ 옥타브',
    keysHintOff: '건반을 클릭하면 키보드로 연주할 수 있습니다',
    keysAuto: (what) => `커서 위치 파트 (${what})`, keysSsg: 'SSG / PSG (사각파)', keysSine: '사인파', keysNoise: '노이즈 (리듬)',
    keysFm: (n) => `FM 음색 @${n}`, keysScc: (n) => `SCC 파형 @W${n}`, keysDefault: '기본 FM 음색',
    linePlay: '이 행만 들어 봅니다 (앞부분의 설정은 곡 그대로 적용하고 나머지는 조용히). 여러 행을 선택하면 그 행들을 듣습니다. 단축키: Ctrl+Shift+Enter', lineStop: '행 듣기 멈춤 (Esc)',
    macroSheetTitle: '매크로시트', macroSheetTip: '매크로시트: 곡의 매크로를 텍스트 오른쪽에 번호순으로 늘어놓고 그 자리에서 고치고 듣습니다',
    macroUsed: (n) => (n ? `${n}곳에서 부름` : '부르는 곳 없음'), macroNone: '정의가 없습니다', macroAlso: (x) => `다른 자리에서는 ${x}`, macroPlay: '▶ 듣기', macroStop: '■ 정지', macroPlayTip: '이 매크로만, 부르는 자리에서 곡이 가진 음색, 음량, 옥타브로 들어 봅니다 (음이 없는 매크로는 행에서 뒤따르는 것까지)', macroEditTip: '이 매크로를 고치고, 곡에 적기 전에 들어 봅니다', macroMake: '+ 만들기', macroMakeTip: '곡에 아직 없는 이 매크로를 만듭니다', playingMacro: (n) => `매크로 *${n} 재생 중`,
    playingLines: (a, b) => (a === b ? `${a}행 재생 중` : `${a}–${b}행 재생 중`),
    fmInfo: (alg, fb, car) => `ALG ${alg} · FB ${fb} · 캐리어 ${car}`, fmLegend: '실선: 캐리어(들리는 음) · 점선: 모듈레이터 · 엔벨로프는 TL 포함',
    op3File: (file, k, count) => ` ${file} · 음색 ${k}/${count}`, op3Prev: '파일의 앞 음색', op3Next: '파일의 다음 음색', op3EditTip: '첨부 파일의 이 음색을 OPL 음색 편집기에서 편집: 적용하면 파일에 다시 씀',
    oplInfo: (ops, alg, fb, car, name) => ` OPL ${ops}오퍼레이터 · ALG ${alg} · FB ${fb} · 캐리어 ${car}${name ? ` · ${name}` : ''}`, stepsEditTip: '이 표를 음마다 막대로 고칩니다: 끌기, 긋기, 듣기', tableEditTip: '이 표를 그래프로 고칩니다: 점 끌기, L과 /, 듣기', oplEditTip: '이 OPL 음색을 OPL 음색 편집기에서 편집 (Furnace 방식. 듣기는 OPL4로 울림)', oplBroken: ' OPL 음색 (FB,ALG 다음 오퍼레이터 2개 또는 4개마다 값 12개)', oplCount: (n) => `값이 26개(2오퍼레이터) 또는 50개(4오퍼레이터) 필요한데 ${n}개입니다.`, oplNumber: (row, x) => `${row}행: ${x}은(는) 숫자가 아닙니다.`,
    wavInfo: (k, name, vol) => ` OPL4 웨이브 · 샘플 ${k}개 · 음량 ${vol}${name ? ` · ${name}` : ''}`, wavEditTip: '이 악기를 OPL4 웨이브 편집기에서 편집 (Furnace MultiPCM 방식. 듣기는 OPL4로 울림)',
    fuiSave: '.fui 저장', wavFuiTip: '이 악기를 Furnace의 MultiPCM 악기(.fui)로 저장 (샘플 포함)', oplFuiTip: '이 음색을 Furnace의 OPL 악기(.fui)로 저장', fuiSaved: (name, n) => `${name} 저장 (${n.toLocaleString()} 바이트).`,
    wavMissing: (l) => `첨부되지 않음: ${l}.`, wavBadFile: (l) => `읽을 수 없음: ${l}.`, wavLineBad: { count: '#opl4wav 번호, 이름, 파일, 음량으로 씁니다.', number: '번호는 1~1024입니다.', volume: '음량은 0~100입니다.', base: '기준음은 o4c처럼 씁니다.', range: '음역은 o1c-o4b처럼 씁니다.' },
    fmCount: (w, n, need) => `${w}: 값이 ${need}개 필요한데 ${n}개입니다.`, fmRange: (w, f, v, max) => `${w} ${f} ${v}: 0–${max} 범위를 벗어났습니다.`,
    noMessages: '메시지 없음.', messagesOf: (song, file) => `편집기에 있는 곡(${song})의 메시지입니다. 지금 연 파일 ${file}의 것이 아닙니다.`, loop: (n) => `루프 ${n}`, missing: '첨부 안 됨', remove: '이 파일을 곡의 첨부 파일에서 뺍니다 (이 브라우저에서도 지워짐)',
    demo: '데모 (FM + SSG + 리듬)', template: '템플릿 (OPNA + MSX 칩)', yourSong: '내 곡 (자동 저장)', samples: '샘플',
    loadingSample: (n) => `${n} 불러오는 중…`, sampleFailed: '샘플을 불러오지 못했습니다: ',
    openFolder: '폴더…', folderOther: '다른 폴더…', folderFailed: '폴더를 읽지 못했습니다: ',
    folderTitle: (n) => `폴더: ${n}`, folderSource: (songs, all) => `파일 ${all}개 중 곡 ${songs}개. 곡을 열면 그 곡이 쓰는 음색·PCM 파일을 폴더에서 찾아 함께 첨부합니다.`,
    folderOpened: (n) => `폴더에서 ${n}을 열었습니다`, opl4RomSaved: (n, b) => `OPL4 샘플 ROM ${n}(${(b / 1048576).toFixed(1)} MB)을 이 브라우저에 저장했습니다. OPL4 곡의 ROM 음색에 쓰입니다`, opl4RomNotKept: (n, b) => `OPL4 샘플 ROM ${n}(${(b / 1048576).toFixed(1)} MB)을 이번 방문에만 씁니다(이 브라우저가 사이트 데이터를 저장하지 않음)`, opl4RomBad: (n, why) => `${n}을 받지 않았습니다. ${why === 'size' ? 'YRW801 샘플 ROM은 2MB입니다(4MB까지)' : '웨이브가 깨졌거나 빠져 있어 온전한 YRW801 샘플 ROM이 아닙니다'}. 쓰던 ROM은 그대로입니다`,
    opl4RomDropped: (n) => `이 브라우저에 저장된 OPL4 샘플 ROM ${n}이 손상되어 지웠습니다. 이제 내장 무료 GM 웨이브 세트로 연주합니다. 원래 소리로 들으려면 yrw801.rom을 다시 여세요`, opl4RomFree: 'OPL4 ROM 음색을 내장 무료 GM 웨이브 세트(FluidR3Mono)로 냅니다. 야마하 원본이 아닙니다. 가지고 있는 yrw801.rom을 열거나(열기…) 끌어다 놓으면 원래 소리로 들을 수 있습니다', attachedFiles: (list) => `첨부: ${list}`, stillMissing: (list) => `아직 없음: ${list}`,
    missingFile_pcm: (f) => `${f}(#pcm)가 첨부되지 않았습니다. MucoMSX와 같이 #pcm 파일이 없는 곡은 컴파일하지 않습니다.`, missingFile_voice: (f) => `${f}(#voice)가 첨부되지 않아 MUC에 정의되지 않은 음색을 찾을 수 없습니다.`,
    shortMorph: (n, k) => `?WM${n}: 모핑은 파형 ${n}부터 약 31개 파형을 읽는데 ${k}개만 정의되어 있어 처음 파형으로 돌아가 읽습니다.`,
    numberless: (c, n, lost) => `번호 없는 ${c}(= ${c}${n}) 바로 뒤의 글자 "${lost}"를 컴파일러가 읽지 않습니다. ${c}${n}처럼 번호를 적으세요.`,
    numberlessKept: (c, n) => `번호 없는 ${c}(= ${c}${n})는 마지막에 적은 번호를 씁니다. A~K와 MSX 파트에서는 바로 뒤의 글자를 잃으므로 ${c}${n}처럼 번호를 적으세요.`,
    numberlessEnd: (c, n) => `매크로 끝에 번호 없는 ${c}(= ${c}${n})가 있습니다. 컴파일러가 매크로에서 돌아오지 않고 매크로 다음 줄부터 읽습니다. ${c}${n}처럼 번호를 적으세요.`,
    macroOpen: '컴파일러가 이 매크로의 끝을 찾지 못하고 다음 줄부터 읽습니다. 같은 줄에서, 주석보다 앞에 }를 적어 닫으세요.',
    sharpLost: (lost) => `A~K와 MSX 파트에서 #은 샤프가 아닙니다. +로 적으세요.${lost ? ` 컴파일러는 바로 뒤의 글자 "${lost}"도 읽지 않습니다.` : ''}`,
    macroTwice: (n, row) => `매크로 *${n}이(가) ${row}줄에서 다시 정의되었습니다. 곡 전체에서 ${row}줄의 것이 연주되고, 이 정의는 쓰이지 않습니다. (MSX의 MUC2MUB은 첫 정의를 씁니다.)`,
    endlessO: (c, n, row) => `매크로 끝에 번호 없는 ${c}(= ${c}${n})가 있습니다. 컴파일러가 매크로에서 돌아오지 못하고, 매크로를 부르는 ${row}줄을 끝없이 다시 읽습니다. ${c}${n}처럼 번호를 적으세요.`,
    endlessOpen: (row) => `컴파일러가 이 매크로의 끝을 찾지 못해, 매크로를 부르는 ${row}줄을 끝없이 다시 읽습니다. 같은 줄에서, 주석보다 앞에 }를 적어 닫으세요.`,
    endlessSelf: (row) => `이 호출이 부른 매크로 안에서 같은 호출을 다시 만나 컴파일러가 끝없이 읽게 됩니다 (${row}줄에서 시작). 매크로는 자기 자신을 부를 수 없습니다.`,
    endlessSharp: (row) => `매크로 끝에 #이 있습니다. 컴파일러가 매크로에서 돌아오지 못하고, 매크로를 부르는 ${row}줄을 끝없이 다시 읽습니다. 샤프는 +로 적으세요.`,
    engineRestarted: '엔진이 이 곡에서 멈춰서 다시 시작했습니다. 곡을 고친 뒤 재생하세요.',
    missingFile_sccvoice: (f) => `${f}(#sccvoice)가 첨부되지 않아 MUC에 정의되지 않은 SCC 파형을 찾을 수 없습니다.`, missingFile_atpcm: (f, n) => `${f}(#@pcm ${n})가 첨부되지 않아 PCM 샘플 @${n}이 소리 나지 않습니다.`,
    missingAttach: '파일 첨부…', missingAttachTip: (f) => `내 컴퓨터에서 ${f}(와 곡에 필요한 다른 파일)를 고릅니다. 여러 개를 한 번에 고를 수 있습니다`,
    missingFolder: '폴더에서 찾기', missingFolderTip: (f) => `곡의 폴더에서 ${f}를 찾습니다. 폴더…로 연 폴더(또는 기억된 폴더)를 쓰고, 없으면 곡이 있는 폴더를 고르게 합니다. 곡이 쓰는 파일을 모두 거기서 첨부합니다`,
    pcmNotFound: (n) => `PCM 파일을 찾지 못했습니다: ${n}. ADPCM 파트 없이 연주합니다(.mub과 함께 그 파일을 열거나 끌어다 놓으세요).`,
    underrun: '렌더링이 재생을 따라잡는 중입니다. 이 기기에서는 느릴 수 있습니다.', row: (r, c) => c > 0 ? `${r}:${c}` : `${r}`,
    guardTitle: '고친 곡이 있습니다', guardText: (n) => `에디터의 ${n}에 파일로 저장하지 않은 변경이 있습니다. 바꾸기 전에 저장할까요?\n(어느 쪽이든 따로 보관해 두므로 "되돌리기"로 되돌릴 수 있습니다.)`, guardSave: '.muc로 저장하고 계속', guardDiscard: '저장하지 않고 계속', guardCancel: '취소',
    guardNoBackup: (n) => `이 브라우저에서는 ${n}을(를) 따로 보관할 수 없습니다(사이트 데이터를 저장하지 않거나 공간이 없음). 저장하지 않고 계속하면 사라집니다.`, guardFiles: (n) => `다른 곡을 읽는 동안 ${n}에 첨부한 파일이 바뀌었습니다. 그대로 열면 지금 곡과 함께 치워집니다.\n(곡과 파일을 따로 보관해 두므로 "되돌리기"로 되돌릴 수 있습니다.)`, guardLose: '보관 없이 계속',
    restoreNotKept: (n) => `에디터의 ${n}에 변경이 있는데 따로 보관하지 못해 이전 곡을 되돌리지 않았습니다. 먼저 파일로 저장하세요.`,
    sharedSwapped: '이전에 쓰던 곡을 되돌렸습니다. 방금 곡은 따로 보관했으니 "되돌리기"로 다시 돌아갈 수 있습니다.',
    saveWaiting: (n) => `엔진을 불러오는 대로 ${n}을(를) 저장합니다…`, saveFailed: (n) => `${n}을(를) 저장하지 못했습니다: `,
    opl4RomFailed: '내장 OPL4 ROM(무료 GM 웨이브 세트)을 불러오지 못해 OPL4 ROM 음색이 소리 나지 않습니다. 연결을 확인하고 다시 시도하거나 가지고 있는 yrw801.rom을 여세요',
    plAskTitle: '플레이리스트에 곡이 있습니다', plAskText: (n, m) => `플레이리스트에 ${n}곡이 있습니다. 새 ${m}곡으로 바꿀까요, 아니면 목록 끝에 추가할까요?`, plAskReplace: '새 목록으로 바꾸기', plAskAppend: '끝에 추가',
    newSong: '새로', newSongTip: '템플릿으로 새 MUC 작성 시작', newStarted: (name) => `템플릿 ${name}(으)로 새 곡을 시작했습니다. 파트마다 설명이 있습니다. 다 쓰면 .muc로 저장하세요.`,
    newTitle: '템플릿으로 새 곡', newHint: '모든 템플릿은 그대로 연주되며 주석(영어·일본어)으로 설명되어 있습니다.', newGroupStd: 'MUCOM88 MML', newGroupExt: 'MucoMSX 칩 확장 (? 명령, MDPlayer4Mac v0.2.6 이상)',
    tplOption: (name) => `템플릿 (${name})`,
    tplName_template: 'OPNA + MSX 칩', tplDesc_template: 'OPNA FM·SSG·리듬과 MSX-MUSIC, MSX PSG, SCC 5파트를 일반 MML로.',
    tplName_extAll: 'MSX 칩, 칩 확장', tplDesc_extAll: 'SCC, MSX-MUSIC, PSG를 함께: 공유 구절, 엔벨로프, 비브라토, 효과 하이햇, ?ID 드럼.',
    tplName_extOpna: 'OPNA + MSX 칩, 칩 확장', tplDesc_extOpna: 'OPNA FM과 리듬 옆에 ? 명령으로 쓴 SCC, MSX-MUSIC, PSG 파트. C112와 t198로 박자를 맞춥니다.',
    tplName_extScc: 'SCC, 칩 확장', tplDesc_extScc: 'SCC/SCC+ 5파트: ?WD 파형, ?EP 엔벨로프, 비브라토, 디튠 코러스, ?FD 구절, ?FB 반복.',
    tplName_extPsg: 'MSX PSG, 칩 확장', tplDesc_extPsg: 'PSG 3채널로 리드, 베이스, ?XD 효과로 만든 드럼.',
    tplName_extOpll: 'MSX-MUSIC, 칩 확장', tplDesc_extOpll: 'YM2413 파트: 내장·사용자(?IU) 음색, ?QP 게이트, 서스테인, 키트를 쓰는 ?ID 드럼.',
    audioFailed: '오디오를 시작하지 못했습니다: ', bytes: (n) => `${n.toLocaleString()} 바이트`,
    saveMub: '.mub 저장', saveVgm: '.vgm 저장', follow: '재생 위치 따라가기', tips: '커서 툴팁', tipOpen: '설명서의 이 항목 열기', exporting: (k) => `.${k} 만드는 중…`,
    mubO4wTitle: '.mub의 샘플을 둘 곳',
    mubO4wText: (file, n, kb) => `이 곡은 웨이브 패키지 ${file}(#opl4wavs)의 샘플 ${n}개(${kb} KB)를 연주합니다. .mub 안에 넣을까요, ${file}에 그대로 둘까요? 그대로 두면 .mub를 열 때 옆에 있는 ${file}에서 그 샘플들만 읽어 연주 전에 올립니다.`,
    mubBankText: (file, n, kb) => `이 곡은 PCM 뱅크 ${file}(#pcm)의 ADPCM 샘플 ${kb} KB를 연주합니다. .mub 안에 넣을까요, ${file}에 그대로 둘까요? 그대로 두면 .mub를 열 때 옆에 있는 ${file}에서 그 샘플들만 읽어 연주 전에 올립니다.`,
    mubBankWaveText: (file, kb) => `이 곡은 PCM 뱅크 ${file}(#pcm)의 ADPCM 샘플 ${kb} KB를 연주합니다. OPL4에서 나는 샘플은 OPL4 웨이브로 변환하므로 .mub를 연주할 때 ${josa(file, '는', '은')} 필요 없습니다. 웨이브를 .mub 안에 넣을까요, .o4w 파일로 따로 둘까요?`,
    mubO4wEmbed: '.mub 안에 넣기', mubO4wEmbedD: (kb) => `파일 하나로 연주됩니다 (${kb} KB)`,
    mubO4wZip: (file) => `따로 두기 (${josa(file, '와', '과')} 함께 ZIP)`, mubO4wZipD: (kb, file, had) => `.mub(${kb} KB)와 ${file}(${had} KB). 두 파일을 같은 폴더에 두세요`,
    mubO4wAlone: '.mub만 저장', mubO4wAloneD: (kb, file) => `${kb} KB. ${josa(file, '가', '이')} 이미 있는 폴더용 (여러 곡이 함께 쓸 때)`,
    exportedO4wOut: (z, name, n, file, k) => `${z ? `${z} 저장: ${name}` : `${name} 저장`} (${n.toLocaleString()} 바이트). ${file}의 샘플 ${k}개는 넣지 않았습니다${z ? ` (${file}도 ZIP에 있음)` : ''}. .mub를 ${josa(file, '와', '과')} 같은 폴더에 두세요.`,
    o4wNotFound: (file, n, all) => `${josa(file, '를', '을')} 찾지 못해 곡의 샘플 ${all}개${n === all ? '가' : ` 중 ${n}개가`} 소리 나지 않습니다. ${file}(또는 그것이 든 폴더)를 열거나 끌어다 놓으면 들립니다.`,
    o4wChanged: (file, n, all) => `이 .mub를 만들 때의 샘플 ${all}개 중 ${n}개가 ${file}에 없어(고쳤거나 뺐음) 소리 나지 않습니다. MUC에서 .mub를 다시 저장하거나, 그때의 ${josa(file, '를', '을')} 여세요.`,
    pcmDamaged: (n) => `PCM 뱅크가 아니거나 손상된 파일입니다: ${n}. ADPCM 파트 없이 연주합니다.`,
    pcmLeftBad: (file) => `PCM 뱅크가 아니거나 손상됨: ${file}`,
    pcmLeft: (file) => `PCM 파일(${file})을 찾지 못함`,
    o4wLeft: (file, n) => `샘플 ${n}개가 ${file}에 없음`,
    o4wListBad: (name) => `${name}: 파일 밖의 어느 샘플을 쓰는지 적은 목록이 깨져 연주할 수 없습니다. MUC에서 다시 저장하세요.`,
    saveScopeMubs: (n) => `플레이리스트 전체 (${n}곡)를 .mub로`, saveScopeMubsD: 'ZIP 하나. .mub마다 샘플을 안에 담습니다',
    saveScopeMubsOut: (n) => `전체 (${n}곡)를 .mub로, 샘플은 따로`, saveScopeMubsOutD: 'ZIP 하나. #opl4wavs 곡의 웨이브 패키지(.o4w)와 #mucomsx 곡의 PCM 뱅크(#pcm)는 .mub들 옆에 한 번만 넣습니다. 뱅크의 샘플을 OPL4 웨이브로 변환하는 곡(#opl4, ADPB)의 웨이브는 새 .o4w 하나에 모으고 뱅크는 넣지 않습니다. 나머지 .mub는 샘플을 안에 담습니다',
    saveScopeMubsO4w: (n) => `전체 (${n}곡)를 .mub로, OPL4 웨이브는 .o4w 하나로`, saveScopeMubsO4wD: 'ZIP 하나. #opl4, OPL4 MML 곡의 웨이브를 변환이 끝난 채로 .O4W 하나에 한 번씩만 담습니다. 파일 이름은 MSX-DOS의 8.3이고, YM2608의 ADPCM은 .mub 안에 남습니다',
    o4wShared: (z, n, packs, kept, all, kb, was) => `${z} 저장: .mub ${n}개와 ${packs}. 웨이브 ${all.toLocaleString()}개(${was})를 ${kept.toLocaleString()}개(${kb})로 함께 씁니다. .mub마다 웨이브를 도로 넣으면 안에 담은 .mub와 같은 것을 확인했습니다. 파일들을 한 폴더에 두세요.`,
    o4wNone: (z, n) => `${z} 저장: .mub ${n}개. OPL4 웨이브가 있는 곡이 없어(#opl4 곡과 OPL4 MML 곡에만 있음) .o4w는 만들지 않았습니다.`,
    o4wWhole: (names) => `웨이브를 안에 담은 곡: ${names}.`,
    mubLean: 'MSX에 최적화 MUB', mubLeanD: 'WAV 줄의 음량과 음높이 곡선을 칩의 기능(엔벨로프와 LFO)이 그리게 하고, 들리지 않을 만큼 작은 변화는 뺍니다. 샘플은 모두 8비트로 저장합니다. 파일이 작아지고 연주 부하가 줄어듭니다. 소리는 보통의 MUB와 비슷하지만 똑같지는 않습니다 (8비트라 잡음이 조금 늘어납니다).',
    mubLeanBusy: (n) => `최적화하는 중… ${n}%`, mubLeanDone: (a, b, c, d) => `연주 데이터: ${a} KB → ${b} KB, 샘플: ${c} KB → ${d} KB. 이름 뒤에 _MSX를 붙여 저장합니다.`, mubLeanNone: '이 곡에는 줄어드는 것이 없어 보통의 MUB로 저장합니다.',
    mubLeanFile: (name, n) => `${name} 저장 (${n.toLocaleString()} 바이트). 이 MUB의 소리는 여기서 파일을 열면 들립니다 (재생 버튼은 보통의 MUB 소리).`,
    mubLeanSaved: (a, b, c, d) => ` MSX에 최적화: 연주 데이터 ${a} KB → ${b} KB, 샘플 ${c} KB → ${d} KB(8비트).`,
    mubO4wShare: (file) => `OPL4 웨이브로 따로 두기 (${josa(file, '와', '과')} 함께 ZIP)`, mubO4wShareD: (kb, file, had) => `.mub(${kb} KB)와 ${file}(${had} KB). 두 파일을 같은 폴더에 두세요. 파일 이름은 MSX-DOS의 8.3입니다`,
    batchPacks: (names) => `샘플이 든 파일도 한 번씩 넣었습니다: ${names}.`, notMubSong: 'VGM 파일이라 .mub가 아님',
    mubPcmTitle: '.mub와 PCM 뱅크 저장',
    mubPcmText: (file) => `이 곡에는 #pcm 태그(${file})가 있습니다. PCM을 .mub 안에 넣을까요(한 파일, MUC2MUB /P와 같음), 아니면 ${file}을 .mub 옆에 따로 저장할까요(MUC2MUB에서 /P를 뺀 것과 같음: 플레이어가 .mub와 같은 폴더에서 읽음)? 따로 저장하면 .mub와 ${file}을 ZIP 하나로 묶어 받습니다.`,
    mubPcmEmbed: '.mub 안에 넣기', mubPcmZip: (file) => `따로 저장 (.mub + ${file}, ZIP)`,
    mubPcmCancelled: '.mub를 저장하지 않았습니다.',
    mubPcmZipped: (zipName, mub, file) => `${zipName} 저장: PCM 뱅크를 뺀 ${mub}와 ${file}. 두 파일을 같은 폴더에 두세요.`,
    exported: (name, n) => `${name} 저장 (${n.toLocaleString()} 바이트).`, exportFailed: '내보내지 못했습니다: ',
    mubMsxData: (n, max) => `여기서는 연주되지만 MucoMSX v1.6.1은 이 MUB를 만들지 않습니다. OPNA와 압축형 MSX 파트를 합친 DATA가 ${n.toLocaleString()}바이트로 한도 ${max.toLocaleString()}바이트를 넘습니다(오류 18, Mix >=16KiB). MSX에서 쓰려면 곡을 줄이세요.`,
    mubMsxPages: '여기서는 연주되지만 MucoMSX v1.6.1은 이 MUB를 만들지 않습니다. 번호 붙은 OPNA 파트(B1, D2 …)는 압축형 MSX 파트와 함께 쓸 수 없습니다(오류 18).',
    exportedOpl4: (name, n) => `${name} 저장 (${n.toLocaleString()} 바이트): OPL4, PSG, SCC용 #opl4 스트림 MUB(msPs)입니다. 재생 버튼과, 이 MUB를 여기서 열었을 때 모두 이 MUB가 내는 소리로 들립니다.`,
    exportingMucomsx: '#mucomsx 스트림 .mub 만드는 중: 먼저 곡을 끝까지 연주해 보므로 시간이 걸립니다…',
    exportedMucomsx: (name, n, chips, adpcm) => `${name} 저장 (${n.toLocaleString()} 바이트): ${chips}용 #mucomsx 스트림 MUB(msPs 0200)입니다. 곡이 칩에 쓰는 값을 틱 단위로 담은 것으로, 시퀀서가 없는 재생기용입니다.` + (adpcm ? ` ADPCM 블록에는 곡이 연주하는 샘플 ${adpcm.toLocaleString()} 바이트만 들어 있습니다.` : '') + ' 재생 버튼은 그대로 곡 자체를 연주하고, 이 MUB를 여기서 열면 스트림대로 연주됩니다.',
    exportedOpl4Other: (name, n, chips) => `${name} 저장 (${n.toLocaleString()} 바이트): OPL4와, 곡의 다른 줄이 쓰는 ${chips}용 스트림 MUB(msPs 0102)입니다. 재생 버튼과, 이 MUB를 여기서 열었을 때 모두 이 MUB가 내는 소리로 들립니다.`,
    opl4Ram: (kb) => ` 샘플이 OPL4 RAM을 ${kb.toLocaleString()} KB 씁니다.`, opl4RamBig: (kb) => ` ⚠ 샘플이 OPL4 RAM을 ${kb.toLocaleString()} KB 써서 640 KB를 넘습니다: RAM이 640 KB 이하인 MoonSound에서는 재생할 수 없습니다.`,
    followPart: (p) => `${p} 파트와 지금 연주하는 내용. 클릭하면 재생 중 텍스트가 이 파트를 따라가고, 다시 클릭하면 모든 파트를 따라갑니다`, hintSuggest: '명령 제안', fontSize: '글자', fontSizeTip: '에디터 글자 크기',
    uiSize: '메뉴', uiSizeTip: '메뉴, 버튼, 패널의 크기 (100–200%, 좁은 창에서는 덜 커짐)',
    browse: '샘플…', samplesTitle: 'GitHub의 샘플', refresh: '새로 고침', search: '곡 검색…',
    liveSource: (time) => `github.com/ToughkidDev/MUCOMSX의 Samples 폴더(main)를 ${time}에 직접 읽었습니다. 새 파일은 커밋하는 즉시 나타납니다.`,
    bundledSource: 'GitHub에 접속하지 못해 페이지에 들어 있는 목록을 보여 줍니다. 최신 파일이 빠져 있을 수 있습니다.',
    loadingList: 'Samples 폴더를 읽는 중…', noMatch: '맞는 파일이 없습니다.',
    error: '오류', warning: '경고', counts: (e, w) => `오류 ${e} · 경고 ${w}`,
    opl4Stream: (f) => `OPL4 스트림 MUB: ${f.bytes.toLocaleString('en')}바이트 · ${f.ticks.toLocaleString('en')}틱, ${f.loopTick >= 0 ? `${f.loopTick.toLocaleString('en')}틱부터 반복` : '끝남'} · 음 ${f.notes.toLocaleString('en')}개`,
    opl4InPlace: (x) => `?${x.table}: 패키지의 표 대신 곡에 적은 표를 씁니다 (패키지의 악기 @${x.instrument}이(가) ?${x.table}을(를) 고름)`,
    opl4Load: (f) => `가장 무거운 틱: MSX(Z80, 3.58 MHz)에서 한 틱의 약 ${f.heaviest}% (어림값), ${f.heaviestTick.toLocaleString('en')}틱` + (f.over ? ` · 100%를 넘는 틱 ${f.over}개` : '') + (f.moved ? ` · 울리는 WAV 음의 갱신 ${f.moved.toLocaleString('en')}개를 다음 틱으로 미룸 (꽉 찬 틱 ${f.movedTicks.toLocaleString('en')}개에서)` : ''),
    opl4Mix: (f) => `FM 믹스: ${f.fmMix ? '−' + f.fmMix : '0'} dB (RHTM과 ADPB가 FM에 대해 YM2608에서만큼 크게 들리도록 컴파일러가 정함)` + (f.fmShort ? ` (가장 큰 소리가 아직 ${f.fmShort} dB 모자람)` : ''),
    opl4SilentEnd: (f) => (f.silentEnd === 2 ? '다른 칩의 줄의 반복에 소리가 없습니다' : f.silentEnd === 3 ? '이 줄들과 다른 칩의 줄의 반복(L)에 소리가 없습니다' : 'OP3·WAV·RHTM·ADPB 줄의 반복(L)에 소리가 없습니다 (쉼표뿐)') + '. 그래서 반복을 끝으로 봅니다: 곡이 소리 없이 되풀이하지 않고 끝납니다',
    opl4Adpcm: (f) => `YM2608 ADPCM 블록: ${f.adpcm.toLocaleString('en')}바이트` + (f.adpcmWhole ? ` (K 파트가 연주하는 샘플만. 뱅크 전체는 ${f.adpcmWhole.toLocaleString('en')}바이트)` : f.adpcmNotFollowed ? ' (#pcm 뱅크 전체: K가 아닌 줄이 ADPCM의 주소 레지스터를 써서 샘플의 주소를 따라갈 수 없음)' : ''),
    opl4Echo: (e) => `${e.row}는 ${e.source}를 ${e.clocks}클럭 늦게 울림 (${e.ms} ms${e.firstTempo ? ', 첫 템포에서' : ''})`,
    where: (r, c, part, located) => `${r}줄${c > 0 ? ` ${c}칸` : ''}${part ? ` · ${part} 파트` : ''}${located ? ' · 플레이그라운드가 찾은 위치' : ''}`,
    whatLabel: '무슨 뜻:', fixLabel: '고치는 법:', formLabel: '올바른 형태:',
    compileFailedN: (n) => `컴파일하지 못했습니다: 오류 ${n}개. 자세한 내용은 오른쪽에 있습니다.`,
    loadingVgm: 'VGM 플레이어를 불러오는 중 (약 20 MB, 처음 한 번만)…', vgmFailed: 'VGM 플레이어를 불러오지 못했습니다: ',
    clickToStart: '페이지 아무 곳이나 클릭하면 소리가 나옵니다 (브라우저가 먼저 클릭을 요구합니다).',
    unsupported: (n) => `${n}은(는) 열 수 없는 파일입니다.`,
    mgsFailed: (n) => `${n}(MGS)을 변환하지 못했습니다: `,
    mdxFailed: (n) => `${n}(MDX)을 변환하지 못했습니다: `,
    mdxConverted: (n, parts, note) => `${n}(MXDRV)을 OPNA용 MUC로 변환했습니다, ${parts}개 파트${note ? `. ${note}` : ''}. 편곡이므로 음색과 음량은 근사치이고, 옮기지 못한 것은 MUC 머리의 주석에 적혀 있습니다.`,
    mdxNoPdx: (f) => `${f || 'PDX 파일'}이 함께 없어서 ADPCM 트랙은 빠졌습니다(MDX와 함께 열거나 놓으세요)`, mdxScc: (n) => `FM ${n}트랙은 SCC로`, mdxOpll: (n) => `FM ${n}트랙은 MSX-MUSIC 사용자 음색으로`,
    mdxClock: (d) => `${d}틱에 한 클럭`, mdxPcm: (n, kb) => `샘플 ${n}개를 PCM 뱅크로(${kb}KB)`, mdxDrums: (n) => `드럼 샘플 ${n}개는 OPNA 리듬 파트로`, mdxPcmLeft: (n, kb) => `PCM 일부 실패: 샘플 ${n}개가 PCM 뱅크에 들어가지 못해 무음입니다(곡은 ${kb}KB가 필요하고, 뱅크는 256KB·32개·개당 64KB까지). WAV로 첨부했으니 PCM 탭에서 자리를 만들고(편집: 자르기, 리샘플) 가져오세요. 번호는 MUC 머리 주석에 있습니다`,
    mgsConverted: (n, parts, left) => `${n}(MGSDRV)을 OPNA용 MUC로 변환했습니다, ${parts}개 파트${left ? `. 옮기지 못한 것: ${left}` : ''}. 편곡에 해당합니다: 음색과 엔벨로프는 근사입니다.`,
    mgsNoY: (n) => `레지스터 직접 쓰기 ${n}회(y, 대부분 드럼 음높이)`, mgsNoHardEnv: 'PSG 하드웨어 엔벨로프', mgsNoOpllEnv: 'MSX-MUSIC 파트의 엔벨로프',
    mgsDrift: '회차마다 달라지는 반복', mgsTracksDropped: '9개를 넘는 FM 트랙', mgsUnknown: '알 수 없는 명령', playingFile: (n) => `${n} 재생 중`,
    channelView: '▦ 채널 뷰', channelViewTip: '채널 뷰(MDPlayer4Mac 방식) / 에디터 전환',
    plButton: '☰ 플레이리스트', plTip: '플레이리스트 모드: 오른쪽에 곡 목록을 띄웁니다. 곡을 끌어다 놓으면 목록에 추가되며, 목록 위에 놓으면 추가만, 다른 곳에 놓으면 추가하고 바로 연주합니다. 폴더를 놓으면 그 폴더의 곡이 모두 목록에 들어갑니다.',
    plTitle: (n) => `플레이리스트 · ${n}곡`, plClear: '비우기', plClearTip: '목록의 곡을 모두 뺍니다', plRemove: '목록에서 빼기',
    plHint: '곡을 누르면 연주합니다. 곡이나 폴더를 여기에 놓으면 추가만, 다른 곳에 놓으면 추가하고 연주합니다.',
    plShare: '🔗 공유', plShareTip: '이 플레이리스트(샘플 폴더)를 지금 고른 곡과 함께 여는 링크를 만듭니다', plShareOnlyFolder: '샘플 폴더 하나(📂 버튼)로 만든 플레이리스트만 링크로 공유할 수 있습니다.', plShareInfo: (d, n) => `${d} 폴더: ${n}곡, 저장소에서 불러옴 (나중에 폴더에 추가된 곡도 함께 나옴).`, plShareSong: (n) => `${n}을(를) 연 상태로 엽니다.`, plSharedOpened: (d, n) => `공유된 플레이리스트 ${d} (${n}곡)를 열었습니다. 재생을 누르거나 곡을 고르세요.`,
    plAdded: (n) => `플레이리스트에 ${n}곡을 추가했습니다`, folderToPlaylist: (d) => `${d}의 곡을 플레이리스트로 엽니다 (골라서 듣고 편집)`, plNoSongs: (n) => `${n}에 .muc / .mub / .vgm / .vgz 파일이 없습니다`,
    dropPlaylist: '플레이리스트 위에 놓으면 추가 · 다른 곳에 놓으면 추가하고 연주 · 폴더는 안의 곡을 모두 추가', split: '분할', splitOff: '하나로 보기', splitSide: '좌우로 나눠 보기',
    splitStack: '위아래로 나눠 보기', zoom: '크기', zoomFit: '화면 맞춤',
    cvEmpty: '곡을 재생하면 MDPlayer처럼 칩별 채널이 여기에 표시됩니다.', cvOther: '채널 뷰가 없는 칩: ',
    cvMixerTip: '채널 볼륨 (MUC, .mub), MDPlayer4Mac 믹서 단위(0.5 dB): -32(-16 dB) ~ +20(+10 dB), -32 아래는 OFF. 0이 곡 원래 음량이고 MDPlayer처럼 이동 거리의 35/43 지점에 있습니다. 채널 행의 페이더를 좌우로 끌면 0을 지날 때 살짝 걸립니다. 오른쪽 버튼은 그 페이더를 0으로 되돌립니다. 휠로 0.5 dB씩, 숫자를 클릭하면 그 채널을 끄고 켭니다. 페이더를 더블클릭하면 0, VOL을 더블클릭하면 그 칩의 모든 채널이 0으로 돌아갑니다. 곡이 쓰는 레지스터에 적용되므로 (FM은 캐리어 TL, SSG / PSG / OPLL / SCC는 볼륨, 리듬·ADPCM은 레벨. #opl4 곡과 스트림 MUB는 실제로 울리는 OPL4의 FM·웨이브 채널과 PSG, SCC) 키우는 쪽은 레지스터가 허용하는 만큼만 커지고, SSG 하드웨어 엔벨로프 채널은 끄기만 됩니다. 다음 곡에도 유지되고, 저장하는 .mub / .vgm 파일은 바뀌지 않습니다.',
    cvMixerResetTip: 'RESET VOL: 모든 칩의 모든 채널 볼륨을 곡 원래 음량인 0으로 되돌립니다. OFF로 끈 채널도 다시 켜집니다. 툴바의 음량 슬라이더는 바뀌지 않습니다.',
    recovered: (n) => `${n}을(를) Samples 폴더에서 다시 첨부했습니다.`,
  },
  ja: {
    back: '← MUCOMSX', tagline: 'MUCOM88のMMLを書いて、すぐに聴く',
    prevSong: 'プレイリストの前の曲（ランダムでは直前に聴いた曲）', nextSong: 'プレイリストの次の曲（ランダムでは別の曲をランダムに）',
    loopOff: 'ループボタンは2曲以上のプレイリストで使えます。1曲だけなら1回（1+1）演奏します。',
    loopOnce: '1回', loopLoop: 'ループ', loopRandom: 'ランダム',
    loopOnceTip: '1回: 曲を最後まで演奏し、ループがあればループをもう1回（1+1）演奏してからフェードアウトし、プレイリストの次の曲へ進みます。最後の曲が終わると止まります。押すとループ。',
    loopLoopTip: 'ループ: 停止するまで曲を繰り返します（ループのない曲は最初から）。押すとランダム。',
    loopRandomTip: 'ランダム: プレイリストの曲をランダムな順で1曲ずつ、それぞれ1回（1+1）演奏します。1曲だけなら1回。押すと1回。',
    play: '▶ 再生', pause: '❚❚ 一時停止', resume: '▶ 再開', stop: '■ 停止', volume: '音量', speed: '速度', examples: 'サンプル', open: '開く…',
    addFiles: '音色 / PCMを追加', save: '保存', saveTip: '曲を自分のパソコンに.muc・.mub・.vgm・.mp3・.wavのいずれかで保存（Ctrl+Sはすぐに.mucで保存）', saveTitle: (n) => `「${n}」の保存形式`, saveAsMuc: 'MMLテキスト（Shift-JIS）。MUCOM88・MUCOMSX・このページで開きます（この曲だけ）', saveAsMub: '音色を含むコンパイル済みの曲。MDPlayerなどMUCOM88プレイヤー用（この曲だけ）', saveAsVgm: '曲がチップに書くレジスタの記録。どのVGMプレイヤーでも再生（ループがあれば1+1、最大60分）', saveAsMp3: '圧縮した音。どの音楽プレイヤーでも再生（ループがあれば1+1のあとフェードアウト、最大60分）', saveAsWav: '圧縮しない音、44.1 kHz 16ビットステレオ（1分で約10 MB、この曲だけ）', mp3Title: 'MP3の音質', mp3Q_cbr192: '192 kbps', mp3Qd_cbr192: '固定ビットレート: 良い音質、1分で約1.4 MB', mp3Q_cbr320: '320 kbps', mp3Qd_cbr320: '固定ビットレート: 最高音質、1分で約2.3 MB', mp3Q_cbr128: '128 kbps', mp3Qd_cbr128: '固定ビットレート: 小さいファイル、1分で約0.9 MB', mp3Q_vbr0: 'VBR V0', mp3Qd_vbr0: '可変ビットレート、最高音質（平均約245 kbps）', mp3Q_vbr2: 'VBR V2', mp3Qd_vbr2: '可変ビットレート、標準（平均約190 kbps）', audioTitle: (n) => `${n}を作成中`, audioStarting: 'エンジンを準備中…', audioProgress: (time, loop) => `レンダリング: ${time}${loop ? `（ループ${loop}）` : ''}`, audioEncoding: (time) => `ファイルを仕上げ中（${time}）…`, audioSaved: (n, mb, time, looped, capped) => `${n}を保存: ${time}、${mb} MB${looped ? '（1+1のあとフェードアウト）' : ''}${capped ? '、60分で切りました' : ''}。`, audioCancelled: (n) => `${n}: キャンセルしました。`, audioFileFailed: (n) => `${n}を作成できませんでした: `, saveScopeTitle: (k) => `${k}で保存: どの曲を`, saveScopeOne: 'この曲だけ', saveScopeOneD: (n) => `${n}、エディタにあるとおり`, saveScopeAlbum: (n) => `プレイリスト全体を OPL4 アルバム1つに（${n}曲）`, saveScopeAlbumD: '#opl4ストリームMUBを.muaファイル1つに。複数の曲が読み込む同じウェーブは一度だけ入れます（このページで開くとプレイリストになり、各曲は元の.mubのまま）', notOpl4Song: '#opl4の曲ではありません', albumSaved: (z, n, mb, less) => `${z}を保存: ${n}曲、${mb}（${less}）。`, albumLess: (d) => `.mubファイルより${d}小さい`, albumMore: (d) => `.mubファイルより${d}大きい。共有するサンプルが少なく、アルバムにしても小さくなりません`, albumEven: '.mubファイルと同じ大きさ', saveScopeAll: (n) => `プレイリスト全体（${n}曲）`, saveScopeAllD: 'プレイリストのすべての曲をそれぞれの音色・PCMファイルとともに変換し、ZIP1つに', batchTitle: (k, n) => `${n}曲を${k}で保存中`, batchProgress: (i, n, name, extra) => `${i} / ${n}: ${name}${extra ? '\n' + extra : ''}`, batchZipping: (n) => `${n}個のファイルをZIPにまとめています…`, batchSaved: (z, n, mb) => `${z}を保存: ${n}ファイル、${mb} MB。`, batchSkipped: (n, list) => `除外した曲（${n}）: ${list}。`, batchNothing: (k) => `プレイリストに${k}で保存できる曲がありません。`, batchUnreadable: '読み込めません', batchSongs: (n) => `${n}曲`, nowPlaying: '再生中', messages: 'コンパイルメッセージ',
    files: '音色 / PCMファイル', filesHint: '#voice・#sccvoice・#pcm・#@pcm・#opl4wav・#opl4wavsで指定したファイルです。ボタンで追加するか、ページにドロップしてください。バンクのボタンで音色・波形・サンプルを表示・編集します。',
    share: '共有', shareTip: 'この曲をすぐ再生できるリンクにします',
    docLink: 'ガイド', docLinkTip: 'ユーザーガイド: MUCPlaygroundの使い方、MML文法リファレンス全体、メッセージの説明（新しいタブで開きます）',
    playerMode: 'プレイヤーモード', playerModeTip: 'プレイヤーモード: エディタの場所にMDPlayer4Webを表示します。もう一度押すまでほかの部分は使えません',
    playerModeOn: 'プレイヤーモード — MDPlayer4Web。プレイヤーモードをもう一度押すとエディタに戻ります。', shareTitle: 'この曲を共有', shareCopy: 'コピー', shareCopied: 'コピーしました ✓', shareNative: '共有…',
    shareFileRepo: (n) => `リポジトリの「${n}」へのリンクです。チャンネルビューで開いて再生します。`,
    shareFileEmbedded: (n, kb) => `「${n}」は自分のファイルなのでリンクの中に入れて送ります（${kb} KB）。開くと再生します。`,
    shareFileTooBig: (n, kb) => `「${n}」（${kb} KB）はリンクに入れるには大きすぎます（圧縮後最大96 KB）。リポジトリのSamplesフォルダに置いてからサンプル一覧で共有してください。`,
    sharePlaylistNow: (d) => `いま開いているプレイリスト: ${d}フォルダです。`,
    shareSample: (n) => `リポジトリのサンプル「${n}」へのリンクです。音色・PCMファイルも一緒に開きます。`,
    shareExample: '内蔵の例へのリンクです。',
    shareText: (kb) => `曲のテキストがリンクの中に入っています（圧縮 ${kb} KB）。この後の変更は入りません。`,
    shareRepoFiles: (names) => `リポジトリから読み込むファイル: ${names}`, shareEmbedded: (names) => `リンクに入っているファイル: ${names}`,
    shareMissing: (names) => `リンクに入っていないファイル: ${names}。大きすぎるか添付されていません。リポジトリのSamplesフォルダに入れるか、別に送ってください。`,
    shareLong: (n) => `リンクの長さは${n.toLocaleString()}文字です。長いリンクを切るメッセンジャーもあります。`,
    shareAutoPlay: '今演奏中なので、リンクを開くと曲を開いてすぐ演奏を始めます（ブラウザによっては最初に一度タップすると音が出ます）。',
    shareView: (v) => `今と同じくエディタの横に${v}を開いた状態で開きます。`,
    shareHow: 'リンクを開いた人のブラウザにこの曲とファイルがそのまま開き、再生を押すだけで聴けます。',
    shareFailed: 'リンクを作れませんでした: ',
    sharedOpened: (n) => `共有された曲「${n}」を開きました。再生を押して聴いてください。`, sharedBad: '共有リンクを読めませんでした: ',
    sharedKept: '開いていた自分の曲は別に保管しました。', sharedRestore: '元に戻す', sharedRestored: '前の曲に戻しました。',
    reference: 'クイックリファレンス',
   
   
    manual: 'MMLの詳しい説明:',
    credit1: 'コンパイラ・ドライバ・チップエミュレーションはMDPlayer4Macのものをブラウザ向けにビルドしています: ToughkidCST氏のMDPlayer4MacとMUCOMSX、kuma4649氏のmucomDotNETとMDSound。GPL-3.0。',
    credit2: 'MUCOM88 © 古代祐三, CC BY-NC-SA 4.0。', source: 'ソースとライセンス',
    drop: '.muc / .mgs / .mdx / .mub / .mua / .vgm / .vgzをドロップすると再生します — 音色・PCMファイルは添付され、フォルダをドロップするとその中の曲を選べます',
    loading: 'エンジンを読み込み中（約11 MB、初回のみ）…', ready: '準備完了。再生またはCtrl+Enterを押してください。',
    loadFailed: 'エンジンを読み込めませんでした: ', compiling: 'コンパイル中…', playing: '再生中',
    compiled: (ms, size) => `${ms} msでコンパイル、${size.toLocaleString()}バイト。`,
    compileFailed: 'コンパイルエラーです。右のメッセージを確認してください。', stopped: '停止しました。', paused: '一時停止しました。再開（F8）で続きから演奏します。', ended: '再生が終わりました。',
    silentEnv: (p) => `${p}パートは最初の音符の前に@もEも無いため、最初の音が鳴りません。`,
    silentVol: (p) => `${p}パートは最初の音符の前にvが無いため、最初の音が鳴りません。`,
    sjisLoss: (chars, n) => `Shift-JISでそのまま書けない文字${n}種類が「?」か似た別の文字（éはe）として保存されます: ${chars}\nMSX用のMUCに使えるのは英語と日本語だけです。それでも保存しますか？`,
    waveInfo: (n, e, lo, hi) => `サンプル ${n}/${e} · 最小 ${lo} · 最大 ${hi}`, wave64: ' · 平均して32個で演奏',
    waveFromFile: (m, f) => ` · ${f}の波形${m}`, waveCopyOf: (m) => ` · ?WD${m}のコピー`, waveNoSource_file: (m, f) => `${f}に波形${m}がないか、ファイルが添付されていません。`, waveNoSource_muc: (m) => `この曲に?WD${m}が定義されていません。`, waveShareTip: 'この行ではなく取り込む元の波形を編集',
    waveCount: (n, e) => `サンプルが${e}個必要ですが、${n}個です。`, waveRange: 'サンプルは-128~127にします（赤）。',
    waveBad: '数でないサンプルがあります（赤）。', waveOpen: '閉じる}がありません。', waveTail: '閉じる}の後にはコメントしか書けません。', waveEdit: '✎ 編集', waveEditTip: 'この波形を波形エディタで編集（Furnace風）', fmEditTip: 'この音色をFM音色エディタで編集（Furnace風）',
    bankTitle: '音色バンク', bankTip: 'FM音色バンク: 曲のFM音色（音色ファイルとMUC）をテキストの横に表示', bankTo: '追加先',
    bankFmButton: 'FMバンク', bankSccButton: 'SCCバンク', bankSccTip: 'SCC波形バンク: 曲のSCC波形（波形ファイルとMUC）をテキストの横に表示',
    bankWavButton: 'OPL4ウェーブ', bankWavTip: 'OPL4パッケージ: 曲のウェーブ楽器、OPL音色、表（曲のものと#opl4wavsの.o4wパッケージのもの）をテキストの横に表示',
    bankFile_wav: (name, n) => `${name} · 楽器${n}/1024`, bankNoFile_wav: 'ウェーブパッケージ（.o4w）なし',
    bankEmpty_wav: 'OPL4ウェーブがまだありません。.wav / .fuiをインポートするかフォルダごと追加するとパッケージ（.o4w）ができます。あるものはロードしてください。', bankNotDat_wav: (name) => `${name}はOPL4ウェーブのパッケージ（.o4w）ではありません`,
    bankLoaded_wav: (name, n) => `${name}: 楽器${n}個`, bankImported_wav: (n, to) => `${to}に楽器${n}個を追加`, bankImportNone_wav: (names) => `${names}に読める音がありません`,
    bankFolderNone_wav: 'そのフォルダに.wavや.fuiがありません。',
    bankRenumber: '番号', bankFolder: 'フォルダ', bankTakeOut: '取り出し', bankNewFile: '新規',
    bankRenumberFileOnly: (file) => `番号をここで変えられるのは${file}のものだけです（MUCの定義はテキストで）`, bankRenumberPrompt: (n, a, b) => `${n}の新しい番号（${a}〜${b}）。使用中の番号なら入れ替えます。この曲が使っている所は確認します。`,
    bankRenumberBad: (a, b) => `番号は${a}〜${b}です`, bankRenumbered: (a, b) => `${a} → ${b}`, bankSwapped: (a, b) => `${a}と${b}を入れ替え`,
    bankNewFilePrompt: '新しいパッケージの名前', bankNewFileKeeps: (name) => `（${name}は添付ファイルに残ります。）`, bankNewFileTaken: (name) => `${name}は既に添付されています。空にして作り直しますか？`, bankNewFileMade: (name) => `${name}: 空のパッケージを作りました`,
    o4wNote: (samples, kb) => ` · サンプル${samples}/1024 · ${kb} KB`, o4wPick: (samples, kb) => `サンプル${samples}個、${kb} KB`, o4wFull: (n) => `異なるサンプルが${n}個になります。パッケージは1024個までです。`,
    o4wSlower: (n) => `OPL4の上限より長いサンプル${n}個はレートを下げて収めました`, o4wInPack: (n) => `@${n}は既にパッケージの楽器です`,
    o4wLine: (n) => `@${n}の#opl4wav行に直すところがあります`, o4wTaken: (name) => `${name}を保存`, o4wPackTitle: (name) => `${name}にあり`, o4wLoop: 'ループ',
    bankPcmButton: 'PCMバンク', bankPcmTip: 'ADPCMサンプルバンク: 曲のPCMサンプル（#pcmバンクファイルまたはMUCの#@pcm WAV）をテキストの横に表示',
    bankFile_pcm: (name, n) => `${name} · ${n}サンプル`, bankNoFile_pcm: 'PCMバンクファイルなし', bankFileIgnored: (name) => `${name}: 未使用（MUCの#@pcmが代わりに使われる）`,
    bankEmpty_pcm: 'PCMサンプルがまだありません。.wav（またはバンク、.mub、.vgm）をインポートするか、バンクファイル（mucompcm.bin）をロードしてください。', bankNotDat_pcm: (name) => `${name}はMUCOM88 PCMバンクではありません`,
    bankLoaded_pcm: (name, n) => `${name}: ${n}サンプル`, bankImported_pcm: (n, to) => `${to}に${n}サンプルを追加`, bankImportNone_pcm: (names) => `${names}にPCMサンプルなし`,
    bankCopiedAll: (n) => `バンクファイルの${n}個をMUCへコピー（#@pcmがあるとコンパイラはMUCのものだけを使う）`, bankMovedAllToDat: (n, name) => `#@pcmサンプル${n}個をすべて${name}へ移動`,
    pcmMissingWav: (name) => `${name}: 未添付`, pcmBadWav: 'WAVは8 / 16ビットモノラルが必要（編集して適用すると書き直す）', pcmFileNote: (kb) => ` · ${kb} KB / 256`,
    bankShowEmpty: '空き', bankAdd: '追加', bankDel: '削除', bankEdit: '編集', bankRename: '名前', bankImport: 'インポート', bankLoad: 'ロード', bankSave: '保存',
    bankAddTip: '最初の空き番号に音色を追加（Furnaceの初期音色）。追加先: 音色ファイルかMUC', bankDelTip: '選んだ音色を削除（Delete）', bankEditTip: '選んだ音色をFM音色エディタで編集（Enter）',
    bankRenameTip: '選んだ音色の名前を変える（6文字、音色ファイルのみ）', bankToDatTip: '選んだMUCの音色を音色ファイルへ移す（同じ番号）', bankToMucTip: '選んだ音色ファイルの音色をMUCの定義としてコピー',
    bankImportTip: '.dat, .muc, .mub, .vgm / .vgz から音色を取り込み、後ろに追加', bankLoadTip: 'この曲に .dat 音色ファイルを使う（#voice）', bankSaveTip: '音色ファイルをダウンロード（なければMUCの音色から作成）', bankUndoTip: '音色ファイルの最後の変更を元に戻す',
    bankFile_fm: (name, n) => `${name} · ${n}音色`, bankFile_scc: (name, n) => `${name} · ${n}波形`, bankFileMissing: (name) => `${name}: 未添付`, bankNoFile_fm: '音色ファイルなし', bankNoFile_scc: '波形ファイルなし',
    bankEmpty_fm: 'FM音色がまだありません。追加、ファイルからインポート、または音色ファイルをロードしてください。', bankEmpty_scc: 'SCC波形がまだありません。追加、ファイル（.dat, .muc, .vgm, Furnace）からインポート、または波形ファイル（SCWD）をロードしてください。', bankHint: '項目をクリックで試聴 · Ctrl/⌘+クリックやShift+クリックで複数選択 · ダブルクリック（または@）でカーソル位置に@nを書く · ?でキー一覧',
    bankSrc_dat: 'DAT', bankSrc_muc: 'MUC', bankSrc_over: 'MUC▸DAT', bankOverTip: 'MUCにも定義があり、音色ファイルより優先されます', bankInline: '（MUC定義）',
    bankInMuc: (row) => `MUC ${row}行目で定義`, bankInDat: (name) => `${name}内`, bankUses: (n) => `${n}音符が使用`, bankUnused: '曲では未使用',
    bankFull: (n) => `${n}個の番号がすべて使われています`, bankAdded: (n, to) => `${n}を${to}に追加`, bankDelUsed: (n, k) => `${n}は${k}音符が使っています。削除しますか？`,
    bankDeleted: (n) => `${n}を削除`, bankDelMucKeepDat: (n) => `${n}のMUC定義を削除しました。音色ファイルの${n}が使われます`,
    bankPicked: (n, list, used) => `${n}個を選択: ${list}` + (used ? ` · うち${used}個は曲で使用中` : '') + ' · Deleteでまとめて削除、D / Mで移動',
    bankDelMany: (n, list, used) => `この${n}個を削除しますか？\n${list}` + (used ? `\nうち${used}個は曲で使われています。` : ''),
    bankDeletedN: (n) => `${n}個を削除`, bankKeptDat: (n, file) => `うち${n}個は${file}に残っています（MUCの定義だけ削除）`,
    bankMovedN: (n, name) => `${n}個を${name}へ移動`, bankCopiedN: (n) => `${n}個をMUCへコピー`, bankTargetNow: (to) => `新しい項目は${to}に入ります`,
    bankKeys: (file) => `キー: ↑↓ 移動 · Shift+↑↓ / Shift+クリック 範囲選択 · Ctrl/⌘+クリック 追加選択 · Ctrl/⌘+A 全部 · Esc 1つに戻す · Space/P 試聴 · Enter/E 編集 · Insert/N 追加 · Delete 削除 · F2/R 名前 · D →${file} · M →MUC · I インポート · L ロード · S 保存 · U または Ctrl/⌘+Z 元に戻す · Y やり直し · T 追加先切替 · B 空き番号 · @ テキストに@nを書く · 1 2 3 4 タブ · OPL4パッケージ: V 複製 · G 番号 · 4をもう一度: 次の内側のタブ · F フォルダ · X 取り出し · C 新規 · F6 テキスト ⇄ バンク`,
    bankFormText: 'この音色は@%形式なのでテキストで編集してください', bankRenameDatOnly: '名前は音色ファイルの音色にだけあります', bankRenamePrompt: (room) => `名前（${room || '英数字6文字まで'}）`, bankRoom_wav: '32バイトまで、かな・漢字は10文字まで', bankRoom_pcm: '16文字まで',
    bankToDatNeedsMuc: 'MUCで定義された音色を選んでください', bankToMucNeedsDat: '音色ファイルの音色を選んでください', bankAlreadyMuc: 'MUCにすでにこの番号の定義があります',
    bankMovedToDat: (n, name) => `${n}を${name}へ移動`, bankCopiedToMuc: (n) => `${n}をMUCへコピー`, bankNotDat_fm: (name) => `${name}は音色ファイルではありません`, bankNotDat_scc: (name) => `${name}はSCC波形ファイル（SCWD）ではありません`,
    bankLoaded_fm: (name, n) => `${name}: ${n}音色`, bankLoaded_scc: (name, n) => `${name}: ${n}波形`, bankSavedFromMuc: 'MUCの音色から作った音色ファイルを保存しました', bankNothingToUndo: '元に戻すものがありません',
    bankImported_fm: (n, to) => `${to}に${n}音色を追加`, bankImported_scc: (n, to) => `${to}に${n}波形を追加`, bankImportSame: (n) => `${n}個はすでにあり`, bankImportFull: (n) => `${n}個は空き番号がなく除外`, bankImportNone_fm: (names) => `${names}にFM音色なし`, bankImportNone_scc: (names) => `${names}にSCC波形なし`,
    manTitle: '文法', manTip: '文法説明書モード: エディタの横にMML説明書（MUCOM88、mucomDotNET拡張コマンド）を表示し、例は挿入で曲に入れます',
    scopeTitle: 'スコープ', scopeTip: 'オシロスコープモード: 曲の再生中、チャンネルごとの波形をテキストの横に表示',
    scopeWindow: '時間幅', scopeWindowTip: '各波形をどれだけの長さ表示するか（5–100 ms、ダブルクリックで25 ms）',
    scopeMix: 'ミックス', scopeMixTip: 'チャンネルの下に全幅で: 実際に出ていく音、全チャンネルを設定した音量で合わせた波形（VGMファイルも表示）', scopeMixLabel: 'MIX',
    scopeMeters: 'レベル', scopeMetersTip: '各パネル下端中央の白い棒、チャンネルが大きいほど広がる（チップの最大出力に対するピーク）',
    scopeAll: '全チャンネル', scopeAllTip: 'まだ鳴っていないチャンネルも含め、曲が使うチップの全チャンネルを表示',
    scopeIdle: '曲を再生するとチャンネルごとの波形が表示されます', scopeWaiting: 'まだ鳴ったチャンネルがありません',
    scopeVgm: 'このファイルのチップはチャンネル別に読めないため、ミックスだけを表示します',
    scopeChannels: (n, list) => `${n}チャンネルのオシロスコープ: ${list}`, scopeCount: (n) => `${n}チャンネル`,
    ckTitle: '鍵盤', ckParts: (n) => `${n}パート、演奏のとおりに`, ckIdle: '曲を演奏するとパートごとの鍵盤がここに出ます',
    trkFile: '再生中のファイルのチップレジスタから読んだ音符です（行 = Row × 1/60秒）。読み取り専用。',
    trkView: '表示', trkViewPattern: 'パターン', trkViewPatternTip: 'Furnaceのパターンのように行とセルで表示（ここで編集）', trkViewRoll: 'ロール', trkViewRollTip: '音をピアノロール上の色の線で表示。固定された再生線の横を時間が流れます。ホイールや← →で見回し、音をクリックするとテキストのその位置を表示（表示のみ）',
    trkViewMmlTip: '今演奏しているMMLの行だけを、パートごとに1行で表示。演奏中の音に印がつきます（表示のみ）', trkMmlColumns: '行番号 / 元のMML', trkMmlNote: '黄色は音符', trkMmlRest: '青は休符', trkMmlWhere: (bar, all, beat) => `${bar} / ${all} 小節   ${beat} 拍`, trkMmlEmpty: '音符のあるパートはまだありません。', trkMmlFile: '演奏中のファイルにはMMLがありません。パターンかロールで表示してください。', trkMmlHint: '音をクリックするとテキストのその位置を表示。停止中は← →で1拍ずつ移動',
    trkTitle: 'トラッカー', trkTip: 'トラッカーモード: 曲をテキストの横にトラッカーのパターンとして表示し、どちらからでも編集', trkRow: '行',
    trkHint: 'セルをクリックして入力: Z S X … / Q 2 W … で音、Deleteで休符、1でノートオフ、@・v欄は16進数字。↑↓←→ PgUp PgDnで移動、テンキー / * でオクターブ。Ctrl+Zで元に戻す、?で全キー',
    trkInput: '入力', trkInputDisplay: '表示どおり (C#4, OFF, 0F)', trkInputTracker: 'クイックキー (Z S X / Q 2 W)',
    trkHintDisplay: 'セルをクリックして表示どおりに入力: C#4 / D-5（音、# か -、オクターブ1–8）、OFF、...（休符）。@・v欄は16進2桁（WAVの@は3桁）。Enterで今の値を編集、Deleteで休符。Ctrl+Zで元に戻す、?で全キー',
    trkTypeNote: '音: A–G、# か -、オクターブ1–8（C#4, D-5）。OFFはノートオフ、...は休符。EnterでCだけなら上のオクターブで', trkTypeHex: (k, n, low, high) => (n === 3 ? `${k}: 16進3桁（${low.toString(16).toUpperCase().padStart(3, '0')}–${high.toString(16).toUpperCase()}、つまり${k}${low}–${k}${high}）。短ければEnter` : `${k}: 16進2桁（00–FF）。1桁はEnter`),
    trkRange: (k, low, high) => `ここの${k}は${low}–${high}です（16進${low.toString(16).toUpperCase()}–${high.toString(16).toUpperCase()}）。原文はそのままです`,
    trkRest: '休符', trkRestTip: 'このセルの音を休符に（Delete）', trkOffTip: 'ノートオフ: この行から休符', trkKeysTip: '鍵盤モードを開く: 鍵盤を押すとここに音が入ります',
    trkParamNote: '音色と音量は音が始まるセルに入れます', trkParamSet: (k, v) => `${k}${v} を設定`, trkParamNext: (k, v) => `${k}${v}: 長い値なら16進数字を続けて入力`,
    trkEnded: 'このパートはここで : で終わります。テキストでその後に書いてください', trkMulti: '複数のパート（例: BC）が共有する行です。直すとすべて変わります',
    trkWhere: (row, tick, len) => `${row}行目 · ${tick}クロック · 長さ ${len}`, trkShared: '繰り返し/マクロで一度だけ書かれた音: 直すとすべての繰り返しに反映されます',
    trkMacro: 'マクロ内', trkPastEnd: 'このパートの終わりより後です。先にテキストにMMLを書いてください', trkCannot: 'タイ、ポルタメント、エコーの音はテキストで直してください',
    trkEmpty: 'パートなし',
    trkStep: '間隔', trkStepTip: '音・休符・値を入れた後にカーソルが下がる行数（0ならそのまま）',
    trkUndoTip: 'トラッカーの最後の編集を元に戻す (Ctrl+Z)', trkRedoTip: 'やり直し (Ctrl+Y か Ctrl+Shift+Z)', trkHelpTip: 'トラッカーのキー (?)',
    trkUndone: '元に戻しました', trkRedone: 'やり直しました', trkNothingUndo: '元に戻すトラッカーの編集がありません', trkNothingRedo: 'やり直す編集がありません',
    trkUndoStale: 'その後テキストが変わりました。テキストで元に戻してください（テキストでCtrl+Z）',
    trkHelpClose: '閉じる', trkHelpTitle: 'トラッカーのキー',
    trkKeysDisplay: [['C#4 · D-5 · C4', '音: 文字、# か -、オクターブ（Cだけ入れてEnterなら上のオクターブ）'], ['OFF · ...', 'ノートオフ · 休符'], ['00–FF', '@・v欄: 音色と音量'], ['0–9 · XD3', 'エフェクト(?XT4)トラック: エフェクト番号'], ['Enter · F2', '欄の値を編集'], ['Delete', '音を休符に']],
    trkKeysTracker: [['Z S X D C …', '下のオクターブの音'], ['Q 2 W 3 E …', '上のオクターブの音'], ['1 · `', 'ノートオフ'], ['Delete', '音を休符に'], ['テンキー / *', 'オクターブ下げ · 上げ'], ['0–F', '@・v欄: 16進2桁']],
    trkKeysCommon: [['↑ ↓ ← →', '移動（← →は音・@・v欄とパートの間）'], ['PgUp · PgDn', '16行'], ['Home · End', '先頭 · 末尾'], ['Ctrl+↑ · Ctrl+↓', 'パートの前 · 次の音か休符'], ['Ctrl+Z · Ctrl+Y', 'トラッカー編集の元に戻す · やり直し'], ['間隔', '入力後に下がる行数'], ['?', 'この一覧'], ['Esc', '閉じる']],
    trkSrHelp: '曲のパターンです。矢印キーで行とパートを移動し、表示どおりの形（C#4、OFF）で音を、@・v欄には数字を入力します。Ctrl+Zで元に戻し、疑問符でキーの一覧です。',
    trkSayCell: (part, chip, row, what, field) => `${part} ${chip}、${row}行: ${what}。${field}`,
    trkSayNote: (n, inst, vol, len) => `${n}${inst ? `、音色 ${inst}` : ''}、音量 ${vol}、${len}クロック`, trkSayRest: (len) => `休符、${len}クロック`,
    trkSayHeld: (n) => `${n} 継続`, trkSayEmpty: '空', trkSayFieldNote: '音の欄',
    trkFxUndefined: (n) => `この曲には?XD${n}の定義がありません`, trkFxRange: () => 'エフェクト音符はXD0–XD9（c–a）です。a+とbはエフェクトを始めません',
    trkFxDef: 'この?XD定義をテキストで表示', trkTypeFx: 'エフェクト: 数字0–9かXD0–XD9、OFFはノートオフ、...は休符',
    keysMode: '鍵盤', keysTip: '鍵盤モード: エディタの下に鍵盤を出し、マウスやキーボードで演奏',
    keysSource: '音源', keysOctave: 'オクターブ', keysOctDown: 'オクターブ下げ (↓)', keysOctUp: 'オクターブ上げ (↑)', keysClose: '鍵盤モードを閉じる',
    keysHintOn: 'キーボードで演奏中: Z S X D C …（下）、Q 2 W 3 E …（上）、↑↓ オクターブ',
    keysHintOff: '鍵盤をクリックするとキーボードで演奏できます',
    keysAuto: (what) => `カーソル位置のパート（${what}）`, keysSsg: 'SSG / PSG（矩形波）', keysSine: 'サイン波', keysNoise: 'ノイズ（リズム）',
    keysFm: (n) => `FM音色 @${n}`, keysScc: (n) => `SCC波形 @W${n}`, keysDefault: '既定のFM音色',
    linePlay: 'この行だけを試聴します（前の部分の設定は曲どおり、他は鳴らさない）。複数行を選ぶとその行を試聴します。キー: Ctrl+Shift+Enter', lineStop: '行の試聴を停止（Esc）',
    macroSheetTitle: 'マクロシート', macroSheetTip: 'マクロシート: 曲のマクロをテキストの右に番号順に並べ、その場で編集して試聴します',
    macroUsed: (n) => (n ? `${n}か所で呼び出し` : '呼び出しなし'), macroNone: '定義がありません', macroAlso: (x) => `他の場所では${x}`, macroPlay: '▶ 試聴', macroStop: '■ 停止', macroPlayTip: 'このマクロだけを、呼び出す場所で曲が持つ音色、音量、オクターブで試聴します（音符のないマクロは行で後に続くものまで）', macroEditTip: 'このマクロを編集し、曲に書く前に試聴します', macroMake: '+ 作る', macroMakeTip: '曲にまだないこのマクロを作ります', playingMacro: (n) => `マクロ*${n}を再生中`,
    playingLines: (a, b) => (a === b ? `${a}行目を再生中` : `${a}–${b}行目を再生中`),
    fmInfo: (alg, fb, car) => `ALG ${alg} · FB ${fb} · キャリア ${car}`, fmLegend: '実線: キャリア（聞こえる音）・点線: モジュレータ・エンベロープはTL込み',
    op3File: (file, k, count) => ` ${file} · 音色 ${k}/${count}`, op3Prev: 'ファイルの前の音色', op3Next: 'ファイルの次の音色', op3EditTip: '添付ファイルのこの音色をOPL音色エディタで編集：適用するとファイルに書き戻す',
    oplInfo: (ops, alg, fb, car, name) => ` OPL ${ops}オペ · ALG ${alg} · FB ${fb} · キャリア ${car}${name ? ` · ${name}` : ''}`, stepsEditTip: 'この表を音ごとの棒で編集: ドラッグ、なぞり描き、試聴', tableEditTip: 'この表をグラフで編集: 点のドラッグ、Lと/、試聴', oplEditTip: 'このOPL音色をOPL音色エディタで編集（Furnace風。試聴はOPL4で鳴らす）', oplBroken: ' OPL音色（FB,ALGの後に2個または4個の各オペレータの値12個）', oplCount: (n) => `値が26個（2オペ）または50個（4オペ）必要ですが、${n}個です。`, oplNumber: (row, x) => `${row}行: ${x}は数ではありません。`,
    wavInfo: (k, name, vol) => ` OPL4ウェーブ · サンプル${k}個 · 音量 ${vol}${name ? ` · ${name}` : ''}`, wavEditTip: 'この楽器をOPL4ウェーブエディタで編集（Furnace MultiPCM風。試聴はOPL4で鳴らす）',
    fuiSave: '.fui保存', wavFuiTip: 'この楽器をFurnaceのMultiPCM楽器（.fui）として保存（サンプル込み）', oplFuiTip: 'この音色をFurnaceのOPL楽器（.fui）として保存', fuiSaved: (name, n) => `${name}を保存しました（${n.toLocaleString()}バイト）。`,
    wavMissing: (l) => `添付されていません: ${l}。`, wavBadFile: (l) => `読めません: ${l}。`, wavLineBad: { count: '#opl4wav 番号, 名前, ファイル, 音量 と書きます。', number: '番号は1〜1024です。', volume: '音量は0〜100です。', base: '基準音はo4cのように書きます。', range: '音域はo1c-o4bのように書きます。' },
    fmCount: (w, n, need) => `${w}: 値が${need}個必要ですが、${n}個です。`, fmRange: (w, f, v, max) => `${w} ${f} ${v}は0–${max}の範囲外です。`,
    noMessages: 'メッセージなし。', messagesOf: (song, file) => `エディターの曲（${song}）のメッセージです。開いているファイル${file}のものではありません。`, loop: (n) => `ループ ${n}`, missing: '未添付', remove: 'このファイルを曲の添付ファイルから外します（このブラウザからも消える）',
    demo: 'デモ（FM + SSG + リズム）', template: 'テンプレート（OPNA + MSXチップ）', yourSong: '自分の曲（自動保存）', samples: 'サンプル曲',
    loadingSample: (n) => `${n}を読み込み中…`, sampleFailed: 'サンプルを読み込めませんでした: ',
    openFolder: 'フォルダ…', folderOther: '別のフォルダ…', folderFailed: 'フォルダを読めませんでした: ',
    folderTitle: (n) => `フォルダ: ${n}`, folderSource: (songs, all) => `${all}ファイル中${songs}曲。曲を開くと、その曲が使う音色・PCMファイルをフォルダから探して一緒に添付します。`,
    folderOpened: (n) => `フォルダから${n}を開きました`, opl4RomSaved: (n, b) => `OPL4サンプルROM ${n}（${(b / 1048576).toFixed(1)} MB）をこのブラウザに保存しました。OPL4の曲のROM音色に使います`, opl4RomNotKept: (n, b) => `OPL4サンプルROM ${n}（${(b / 1048576).toFixed(1)} MB）を今回の訪問だけ使います（このブラウザはサイトデータを保存しません）`, opl4RomBad: (n, why) => `${n}は受け付けません。${why === 'size' ? 'YRW801のサンプルROMは2MBです（4MBまで）' : 'ウェーブが壊れているか欠けていて、完全なYRW801サンプルROMではありません'}。使用中のROMはそのままです`,
    opl4RomDropped: (n) => `このブラウザに保存されていたOPL4サンプルROM ${n}は壊れていたため削除しました。内蔵の無料GMウェーブセットで演奏します。元の音で聴くにはyrw801.romをもう一度開いてください`, opl4RomFree: 'OPL4のROM音色を内蔵の無料GMウェーブセット（FluidR3Mono）で鳴らしています。ヤマハのオリジナルではありません。お持ちのyrw801.romを開くか（開く…）ドロップすると元の音で聴けます', attachedFiles: (list) => `添付: ${list}`, stillMissing: (list) => `まだない: ${list}`,
    missingFile_pcm: (f) => `${f}（#pcm）が添付されていません。MucoMSXと同じく#pcmファイルがない曲はコンパイルしません。`, missingFile_voice: (f) => `${f}（#voice）が添付されていないため、MUCで定義していない音色が見つかりません。`,
    shortMorph: (n, k) => `?WM${n}: モーフィングは波形${n}から約31個の波形を読みますが、${k}個しか定義されていないため最初の波形に戻って読みます。`,
    numberless: (c, n, lost) => `番号のない${c}は${c}${n}になり、コンパイラはすぐ後の文字「${lost}」を読みません。${c}${n}のように番号を書いてください。`,
    numberlessKept: (c, n) => `番号のない${c}は最後に書いた${c}${n}になります。A〜KとMSXのパートではすぐ後の文字が失われるので、${c}${n}のように番号を書いてください。`,
    numberlessEnd: (c, n) => `マクロの最後に番号のない${c}があります。コンパイラはマクロから戻らず、マクロの次の行から読みます。${c}${n}のように番号を書いてください。`,
    macroOpen: 'コンパイラはこのマクロの終わりを見つけられず、次の行から読みます。同じ行の、コメントより前に}を書いて閉じてください。',
    sharpLost: (lost) => `A〜KとMSXのパートで#はシャープではありません。+と書いてください。${lost ? `コンパイラはすぐ後の文字「${lost}」も読みません。` : ''}`,
    macroTwice: (n, row) => `マクロ*${n}は${row}行目で再び定義されています。曲全体で${row}行目のものが演奏され、この定義は使われません。（MSXのMUC2MUBは最初の定義を使います。）`,
    endlessO: (c, n, row) => `マクロの最後に番号のない${c}があります。コンパイラはマクロから戻れず、マクロを呼ぶ${row}行目を終わりなく読み直します。${c}${n}のように番号を書いてください。`,
    endlessOpen: (row) => `コンパイラはこのマクロの終わりを見つけられず、マクロを呼ぶ${row}行目を終わりなく読み直します。同じ行の、コメントより前に}を書いて閉じてください。`,
    endlessSelf: (row) => `この呼び出しは、呼んだマクロの中でまた同じ呼び出しに出会い、コンパイラが終わりなく読むことになります（${row}行目から）。マクロは自分自身を呼べません。`,
    endlessSharp: (row) => `マクロの最後に#があります。コンパイラはマクロから戻れず、マクロを呼ぶ${row}行目を終わりなく読み直します。シャープは+と書いてください。`,
    engineRestarted: 'エンジンがこの曲で止まったため、もう一度起動しました。曲を直してから再生してください。',
    missingFile_sccvoice: (f) => `${f}（#sccvoice）が添付されていないため、MUCで定義していないSCC波形が見つかりません。`, missingFile_atpcm: (f, n) => `${f}（#@pcm ${n}）が添付されていないため、PCMサンプル@${n}が鳴りません。`,
    missingAttach: 'ファイルを添付…', missingAttachTip: (f) => `自分のパソコンから${f}（と曲に必要な他のファイル）を選びます。複数まとめて選べます`,
    missingFolder: 'フォルダから探す', missingFolderTip: (f) => `曲のフォルダで${f}を探します。フォルダ…で開いたフォルダ（または記憶したフォルダ）を使い、なければ曲のあるフォルダを選びます。曲が使うファイルをすべてそこから添付します`,
    pcmNotFound: (n) => `PCMファイルが見つかりません: ${n}。ADPCMパートなしで演奏します（.mubと一緒にそのファイルを開くかドロップしてください）。`,
    underrun: 'レンダリングが再生に追いつこうとしています。この端末では遅い場合があります。', row: (r, c) => c > 0 ? `${r}:${c}` : `${r}`,
    guardTitle: '変更した曲があります', guardText: (n) => `エディタの${n}にファイルへ保存していない変更があります。置き換える前に保存しますか？\n（どちらでも別に保管するので「元に戻す」で戻せます。）`, guardSave: '.mucで保存して続ける', guardDiscard: '保存せずに続ける', guardCancel: 'キャンセル',
    guardNoBackup: (n) => `このブラウザでは${n}を別に保管できません（サイトデータを保存しないか、空きがありません）。保存せずに続けると失われます。`, guardFiles: (n) => `別の曲を読んでいる間に${n}の添付ファイルが変わりました。このまま開くと、今の曲と一緒に片付けられます。\n（曲とファイルは別に保管するので「元に戻す」で戻せます。）`, guardLose: '保管せずに続ける',
    restoreNotKept: (n) => `エディタの${n}に変更がありますが別に保管できなかったため、前の曲には戻していません。先にファイルへ保存してください。`,
    sharedSwapped: '前の曲に戻しました。置き換えた曲は別に保管したので「元に戻す」で戻れます。',
    saveWaiting: (n) => `エンジンを読み込みしだい${n}を保存します…`, saveFailed: (n) => `${n}を保存できませんでした: `,
    opl4RomFailed: '内蔵のOPL4 ROM（無料GMウェーブセット）を読み込めなかったため、OPL4のROM音色は鳴りません。接続を確認してやり直すか、お持ちのyrw801.romを開いてください',
    plAskTitle: 'プレイリストに曲があります', plAskText: (n, m) => `プレイリストに${n}曲あります。新しい${m}曲に置き換えますか、それとも最後に追加しますか？`, plAskReplace: '新しいリストにする', plAskAppend: '最後に追加',
    newSong: '新規', newSongTip: 'テンプレートで新しいMUCを書き始める', newStarted: (name) => `テンプレート「${name}」で新しい曲を始めました。パートごとに説明があります。書き終えたら.mucで保存してください。`,
    newTitle: 'テンプレートで新しい曲', newHint: 'どのテンプレートもそのまま演奏でき、コメント（英語・日本語）で説明しています。', newGroupStd: 'MUCOM88 MML', newGroupExt: 'MucoMSXチップ拡張（?コマンド、MDPlayer4Mac v0.2.6以降）',
    tplOption: (name) => `テンプレート（${name}）`,
    tplName_template: 'OPNA + MSXチップ', tplDesc_template: 'OPNAのFM・SSG・リズムとMSX-MUSIC、MSX PSG、SCC 5パートを普通のMMLで。',
    tplName_extAll: 'MSXチップ、チップ拡張', tplDesc_extAll: 'SCC、MSX-MUSIC、PSGを一緒に: 共有フレーズ、エンベロープ、ビブラート、エフェクトのハイハット、?IDドラム。',
    tplName_extOpna: 'OPNA + MSXチップ、チップ拡張', tplDesc_extOpna: 'OPNAのFMとリズムの横で、?コマンドで書いたSCC、MSX-MUSIC、PSGのパート。C112とt198で拍をそろえます。',
    tplName_extScc: 'SCC、チップ拡張', tplDesc_extScc: 'SCC/SCC+の5パート: ?WD波形、?EPエンベロープ、ビブラート、デチューンのコーラス、?FDフレーズ、?FB繰り返し。',
    tplName_extPsg: 'MSX PSG、チップ拡張', tplDesc_extPsg: 'PSG 3チャンネルでリード、ベース、?XDエフェクトで作るドラム。',
    tplName_extOpll: 'MSX-MUSIC、チップ拡張', tplDesc_extOpll: 'YM2413のパート: 内蔵とユーザー(?IU)の音色、?QPゲート、サステイン、キットを使う?IDドラム。',
    audioFailed: 'オーディオを開始できませんでした: ', bytes: (n) => `${n.toLocaleString()}バイト`,
    saveMub: '.mubを保存', saveVgm: '.vgmを保存', follow: '再生位置を追う', tips: 'カーソルのツールチップ', tipOpen: '説明書のこの項目を開く', exporting: (k) => `.${k}を作成中…`,
    mubO4wTitle: '.mubのサンプルの置き場所',
    mubO4wText: (file, n, kb) => `この曲はウェーブパッケージ${file}（#opl4wavs）のサンプル${n}個（${kb} KB）を演奏します。.mubの中に入れますか、${file}に置いたままにしますか？置いたままなら、.mubを開くときに隣の${file}からそのサンプルだけを読み、演奏の前に転送します。`,
    mubBankText: (file, n, kb) => `この曲はPCMバンク${file}（#pcm）のADPCMサンプル${kb} KBを演奏します。.mubの中に入れますか、${file}に置いたままにしますか？置いたままなら、.mubを開くときに隣の${file}からそのサンプルだけを読み、演奏の前に転送します。`,
    mubBankWaveText: (file, kb) => `この曲はPCMバンク${file}（#pcm）のADPCMサンプル${kb} KBを演奏します。OPL4で鳴るサンプルはOPL4ウェーブに変換するので、.mubの演奏に${file}は要りません。ウェーブを.mubの中に入れますか、.o4wファイルに分けますか？`,
    mubO4wEmbed: '.mubの中に入れる', mubO4wEmbedD: (kb) => `ファイル1つで演奏できます（${kb} KB）`,
    mubO4wZip: (file) => `別々にする（${file}と一緒にZIP）`, mubO4wZipD: (kb, file, had) => `.mub（${kb} KB）と${file}（${had} KB）。2つを同じフォルダに置いてください`,
    mubO4wAlone: '.mubだけ保存', mubO4wAloneD: (kb, file) => `${kb} KB。${file}がすでにあるフォルダ用（複数の曲で一緒に使うとき）`,
    exportedO4wOut: (z, name, n, file, k) => `${z ? `${z}を保存: ${name}` : `${name}を保存`}（${n.toLocaleString()}バイト）。${file}のサンプル${k}個は入れていません${z ? `（${file}もZIPにあります）` : ''}。.mubを${file}と同じフォルダに置いてください。`,
    o4wNotFound: (file, n, all) => `${file}が見つからず、曲のサンプル${all}個${n === all ? '' : `のうち${n}個`}が鳴りません。${file}（またはそのフォルダ）を開くかドロップすると鳴ります。`,
    o4wChanged: (file, n, all) => `この.mubを作ったときのサンプル${all}個のうち${n}個が${file}になく（変更または削除）、鳴りません。MUCから.mubを保存し直すか、そのときの${file}を開いてください。`,
    pcmDamaged: (n) => `PCMバンクではないか、壊れています: ${n}。ADPCMパートなしで演奏します。`,
    pcmLeftBad: (file) => `PCMバンクではないか壊れている: ${file}`,
    pcmLeft: (file) => `PCMファイル${file}が見つからない`,
    o4wLeft: (file, n) => `サンプル${n}個が${file}にない`,
    o4wListBad: (name) => `${name}: ファイルの外のどのサンプルを使うかのリストが壊れていて演奏できません。MUCから保存し直してください。`,
    saveScopeMubs: (n) => `プレイリスト全体（${n}曲）を.mubで`, saveScopeMubsD: 'ZIP1つ。どの.mubもサンプルを中に持ちます',
    saveScopeMubsOut: (n) => `全曲（${n}曲）を.mubで、サンプルは別に`, saveScopeMubsOutD: 'ZIP1つ。#opl4wavsの曲のウェーブパッケージ（.o4w）と#mucomsxの曲のPCMバンク（#pcm）は.mubの隣に一度だけ入れます。バンクのサンプルをOPL4ウェーブに変換する曲（#opl4、ADPB）のウェーブは新しい.o4w1つにまとめ、バンクは入れません。ほかの.mubはサンプルを中に持ちます',
    saveScopeMubsO4w: (n) => `全曲（${n}曲）を.mubで、OPL4ウェーブは.o4w1つに`, saveScopeMubsO4wD: 'ZIP1つ。#opl4とOPL4 MMLの曲のウェーブを、変換が済んだ状態で.O4W1つに一度ずつ入れます。ファイル名はMSX-DOSの8.3、YM2608のADPCMは.mubの中に残ります',
    o4wShared: (z, n, packs, kept, all, kb, was) => `${z}を保存: .mub ${n}個と${packs}。ウェーブ${all.toLocaleString()}個（${was}）を${kept.toLocaleString()}個（${kb}）で共有します。どの.mubも、ウェーブを戻すと中に持つ.mubと同じになることを確認しました。ファイルは1つのフォルダに置いてください。`,
    o4wNone: (z, n) => `${z}を保存: .mub ${n}個。OPL4ウェーブのある曲がないので（#opl4の曲とOPL4 MMLの曲だけにあります）、.o4wは作りませんでした。`,
    o4wWhole: (names) => `ウェーブを中に持つ曲: ${names}。`,
    mubLean: 'MSXに最適化したMUB', mubLeanD: 'WAV行の音量と音程のカーブをチップの機能（エンベロープとLFO）に描かせ、聞こえないほど小さい変化は省きます。サンプルはすべて8ビットで保存します。ファイルが小さくなり、演奏の負荷も減ります。音は普通のMUBに近いですが、同じではありません（8ビットなのでノイズが少し増えます）。',
    mubLeanBusy: (n) => `最適化しています… ${n}%`, mubLeanDone: (a, b, c, d) => `演奏データ: ${a} KB → ${b} KB、サンプル: ${c} KB → ${d} KB。名前の後に_MSXを付けて保存します。`, mubLeanNone: 'この曲では小さくなるものがないので、普通のMUBで保存します。',
    mubLeanFile: (name, n) => `${name}を保存しました（${n.toLocaleString()}バイト）。このMUBの音は、ここでファイルを開くと聞けます（再生ボタンは普通のMUBの音）。`,
    mubLeanSaved: (a, b, c, d) => ` MSXに最適化: 演奏データ ${a} KB → ${b} KB、サンプル ${c} KB → ${d} KB（8ビット）。`,
    mubO4wShare: (file) => `OPL4ウェーブとして別にする（${file}と一緒にZIP）`, mubO4wShareD: (kb, file, had) => `.mub（${kb} KB）と${file}（${had} KB）。2つのファイルを同じフォルダに置いてください。ファイル名はMSX-DOSの8.3です`,
    batchPacks: (names) => `サンプルの入ったファイルも一度ずつ入れました: ${names}。`, notMubSong: 'VGMファイルで.mubではありません',
    mubPcmTitle: '.mubとPCMバンクの保存',
    mubPcmText: (file) => `この曲には#pcmタグ（${file}）があります。PCMを.mubの中に入れますか（1ファイル、MUC2MUB /Pと同じ）、それとも${file}を.mubの隣に別ファイルで保存しますか（MUC2MUBで/Pを付けないのと同じ: プレーヤーが.mubと同じフォルダから読みます）？別ファイルなら.mubと${file}をZIPにまとめて受け取ります。`,
    mubPcmEmbed: '.mubの中に入れる', mubPcmZip: (file) => `別ファイル（${file}とZIPで）`,
    mubPcmCancelled: '.mubを保存しませんでした。',
    mubPcmZipped: (zipName, mub, file) => `${zipName}を保存: PCMバンクを除いた${mub}と${file}。2つのファイルを同じフォルダに置いてください。`,
    exported: (name, n) => `${name}を保存しました（${n.toLocaleString()}バイト）。`, exportFailed: '書き出せませんでした: ',
    mubMsxData: (n, max) => `ここでは演奏できますが、MucoMSX v1.6.1はこのMUBを作りません。OPNAと圧縮形式のMSXパートを合わせたDATAが${n.toLocaleString()}バイトで、上限${max.toLocaleString()}バイトを超えています（エラー18、Mix >=16KiB）。MSXで使うには曲を短くしてください。`,
    mubMsxPages: 'ここでは演奏できますが、MucoMSX v1.6.1はこのMUBを作りません。番号付きのOPNAパート（B1、D2 …）は圧縮形式のMSXパートと一緒に使えません（エラー18）。',
    exportedOpl4: (name, n) => `${name}を保存しました（${n.toLocaleString()}バイト）：OPL4、PSG、SCC用の#opl4ストリームMUB（msPs）です。再生ボタンでも、このMUBをここで開いても、このMUBの音で鳴ります。`,
    exportingMucomsx: '#mucomsxストリーム.mubを作成中：まず曲を最後まで演奏するため時間がかかります…',
    exportedMucomsx: (name, n, chips, adpcm) => `${name}を保存しました（${n.toLocaleString()}バイト）：${chips}用の#mucomsxストリームMUB（msPs 0200）です。曲がチップに書く値をティック単位で収めたもので、シーケンサーを持たないプレイヤー用です。` + (adpcm ? `ADPCMブロックには曲が演奏するサンプル${adpcm.toLocaleString()}バイトだけが入っています。` : '') + '再生ボタンは曲そのものを演奏し、このMUBをここで開くとストリームのとおりに鳴ります。',
    exportedOpl4Other: (name, n, chips) => `${name}を保存しました（${n.toLocaleString()}バイト）：OPL4と、曲の他の行が使う${chips}用のストリームMUB（msPs 0102）です。再生ボタンでも、このMUBをここで開いても、このMUBの音で鳴ります。`,
    opl4Ram: (kb) => ` サンプルはOPL4のRAMを${kb.toLocaleString()} KB使います。`, opl4RamBig: (kb) => ` ⚠ サンプルがOPL4のRAMを${kb.toLocaleString()} KB使い、640 KBを超えます：RAMが640 KB以下のMoonSoundでは再生できません。`,
    followPart: (p) => `${p}パートと今演奏している内容。クリックすると再生中テキストがこのパートを追い、もう一度クリックで全パートを追います`, hintSuggest: 'コマンド候補', fontSize: '文字', fontSizeTip: 'エディタの文字サイズ',
    uiSize: 'メニュー', uiSizeTip: 'メニュー・ボタン・パネルの大きさ（100–200%、狭いウィンドウでは控えめ）',
    browse: 'サンプル…', samplesTitle: 'GitHubのサンプル', refresh: '再読み込み', search: '曲を検索…',
    liveSource: (time) => `github.com/ToughkidDev/MUCOMSXのSamplesフォルダー（main）を${time}に直接読み込みました。新しいファイルはコミットするとすぐ表示されます。`,
    bundledSource: 'GitHubに接続できないため、ページ内蔵の一覧を表示しています。最新のファイルがない場合があります。',
    loadingList: 'Samplesフォルダーを読み込み中…', noMatch: '該当するファイルがありません。',
    error: 'エラー', warning: '警告', counts: (e, w) => `エラー ${e} · 警告 ${w}`,
    opl4Stream: (f) => `OPL4ストリームMUB: ${f.bytes.toLocaleString('en')}バイト · ${f.ticks.toLocaleString('en')}ティック、${f.loopTick >= 0 ? `${f.loopTick.toLocaleString('en')}ティックから繰り返し` : '終了'} · 音符${f.notes.toLocaleString('en')}個`,
    opl4InPlace: (x) => `?${x.table}: パッケージの表の代わりに曲に書いた表を使います（パッケージの楽器@${x.instrument}が?${x.table}を選択）`,
    opl4Load: (f) => `最も重いティック: MSX（Z80, 3.58 MHz）で1ティックの約${f.heaviest}%（見積もり）、${f.heaviestTick.toLocaleString('en')}ティック` + (f.over ? ` · 100%を超えるティック${f.over}個` : '') + (f.moved ? ` · 鳴っているWAV音の更新${f.moved.toLocaleString('en')}個を次のティックへ送りました（満杯のティック${f.movedTicks.toLocaleString('en')}個から）` : ''),
    opl4Mix: (f) => `FMミックス: ${f.fmMix ? '−' + f.fmMix : '0'} dB（RHTMとADPBがFMに対してYM2608と同じ大きさになるようコンパイラが決定）` + (f.fmShort ? `（最大の音がまだ${f.fmShort} dB不足）` : ''),
    opl4SilentEnd: (f) => (f.silentEnd === 2 ? '他のチップの行の繰り返しに音がありません' : f.silentEnd === 3 ? 'これらの行と他のチップの行の繰り返し(L)に音がありません' : 'OP3・WAV・RHTM・ADPB行の繰り返し(L)に音がありません（休符のみ）') + '。そのため繰り返しを終わりとみなします：曲は無音で繰り返さずに終わります',
    opl4Adpcm: (f) => `YM2608 ADPCMブロック: ${f.adpcm.toLocaleString('en')}バイト` + (f.adpcmWhole ? `（Kパートが演奏するサンプルのみ。バンク全体は${f.adpcmWhole.toLocaleString('en')}バイト）` : f.adpcmNotFollowed ? '（#pcmバンク全体：K以外の行がADPCMのアドレスレジスタに書くため、サンプルのアドレスを追えません）' : ''),
    opl4Echo: (e) => `${e.row}は${e.source}を${e.clocks}クロック遅れで鳴らす（${e.ms} ms${e.firstTempo ? '、最初のテンポで' : ''}）`,
    where: (r, c, part, located) => `${r}行${c > 0 ? ` ${c}桁` : ''}${part ? ` · ${part}パート` : ''}${located ? ' · プレイグラウンドが特定' : ''}`,
    whatLabel: '意味:', fixLabel: '直し方:', formLabel: '正しい形:',
    compileFailedN: (n) => `コンパイルできません: エラー${n}件。詳細は右側にあります。`,
    loadingVgm: 'VGMプレーヤーを読み込み中（約20 MB、初回のみ）…', vgmFailed: 'VGMプレーヤーを読み込めませんでした: ',
    clickToStart: 'ページのどこかをクリックすると音が出ます（ブラウザが最初のクリックを必要とします）。',
    unsupported: (n) => `${n}は開けないファイルです。`,
    mgsFailed: (n) => `${n}（MGS）を変換できませんでした: `,
    mdxFailed: (n) => `${n}（MDX）を変換できませんでした: `,
    mdxConverted: (n, parts, note) => `${n}（MXDRV）をOPNA用のMUCに変換しました、${parts}パート${note ? `。${note}` : ''}。編曲なので音色と音量は近似で、移せなかったものはMUC冒頭のコメントにあります。`,
    mdxNoPdx: (f) => `${f || 'PDXファイル'}が一緒にないため、ADPCMトラックは省かれました（MDXと一緒に開くかドロップしてください）`, mdxScc: (n) => `FM ${n}トラックはSCCへ`, mdxOpll: (n) => `FM ${n}トラックはMSX-MUSICのユーザー音色へ`,
    mdxClock: (d) => `${d}ティックで1クロック`, mdxPcm: (n, kb) => `サンプル${n}個をPCMバンクに（${kb}KB）`, mdxDrums: (n) => `ドラムサンプル${n}個はOPNAのリズムパートへ`, mdxPcmLeft: (n, kb) => `PCMは一部失敗: サンプル${n}個がPCMバンクに入らず無音です（曲は${kb}KB必要で、バンクは256KB・32個・1個64KBまで）。WAVで添付したので、PCMタブで空きを作り（編集: トリム、リサンプル）インポートしてください。番号はMUC冒頭のコメントにあります`,
    mgsConverted: (n, parts, left) => `${n}（MGSDRV）をOPNA用のMUCに変換しました、${parts}パート${left ? `。移せなかったもの: ${left}` : ''}。アレンジに当たります: 音色とエンベロープは近似です。`,
    mgsNoY: (n) => `レジスタ直接書き込み${n}回（y、ほとんどはドラムの音程）`, mgsNoHardEnv: 'PSGのハードウェアエンベロープ', mgsNoOpllEnv: 'MSX-MUSICパートのエンベロープ',
    mgsDrift: '回ごとに変わる繰り返し', mgsTracksDropped: '9本を超えるFMトラック', mgsUnknown: '不明なコマンド', playingFile: (n) => `${n}を再生中`,
    channelView: '▦ チャンネル', channelViewTip: 'チャンネルビュー（MDPlayer4Mac風）/ エディタの切り替え',
    plButton: '☰ プレイリスト', plTip: 'プレイリストモード: 右側に曲の一覧を出します。ドロップした曲は一覧に追加され、一覧の上なら追加だけ、ほかの場所なら追加してすぐ演奏します。フォルダをドロップするとその中の曲がすべて入ります。',
    plTitle: (n) => `プレイリスト · ${n}曲`, plClear: '空にする', plClearTip: '一覧の曲をすべて外します', plRemove: '一覧から外す',
    plHint: '曲をクリックすると演奏します。曲やフォルダをここにドロップすると追加だけ、ほかの場所なら追加して演奏します。',
    plShare: '🔗 共有', plShareTip: 'このプレイリスト（サンプルフォルダ）を選んだ曲と一緒に開くリンクを作ります', plShareOnlyFolder: 'サンプルフォルダ1つ（📂ボタン）で作ったプレイリストだけをリンクで共有できます。', plShareInfo: (d, n) => `${d}フォルダ: ${n}曲、リポジトリから読み込み（後でフォルダに追加された曲も出ます）。`, plShareSong: (n) => `${n}を開いた状態で開きます。`, plSharedOpened: (d, n) => `共有されたプレイリスト${d}（${n}曲）を開きました。再生を押すか曲を選んでください。`,
    plAdded: (n) => `プレイリストに${n}曲を追加しました`, folderToPlaylist: (d) => `${d}の曲をプレイリストで開きます（選んで聴いて編集）`, plNoSongs: (n) => `${n}に.muc / .mub / .vgm / .vgzがありません`,
    dropPlaylist: 'プレイリストの上なら追加 · ほかの場所なら追加して演奏 · フォルダは中の曲をすべて追加', split: '分割', splitOff: '1画面', splitSide: '左右に分割',
    splitStack: '上下に分割', zoom: 'サイズ', zoomFit: '画面に合わせる',
    cvEmpty: '曲を再生すると、MDPlayerのようにチップごとのチャンネルがここに表示されます。', cvOther: 'チャンネルビューのないチップ: ',
    cvMixerTip: 'チャンネル音量（MUC、.mub）、MDPlayer4Macのミキサー単位（0.5 dB）: -32（-16 dB）〜+20（+10 dB）、-32の下はOFF。0が曲本来の音量で、MDPlayerと同じく移動幅の35/43の位置です。チャンネル行のフェーダーを左右にドラッグすると0で少し引っかかります。右のボタンでそのフェーダーを0に戻します。ホイールで0.5 dBずつ、数字をクリックでそのチャンネルをオフ・オン。フェーダーのダブルクリックで0、VOLのダブルクリックでそのチップの全チャンネルが0に戻ります。曲が書くレジスタに効くため（FMはキャリアのTL、SSG / PSG / OPLL / SCCは音量、リズム・ADPCMはレベル。#opl4の曲とストリームMUBは実際に鳴るOPL4のFM・ウェーブチャンネルとPSG、SCC）、大きくする方はレジスタが許す分だけで、SSGハードウェアエンベロープのチャンネルはオフだけできます。次の曲にも残り、保存する.mub / .vgmファイルは変わりません。',
    cvMixerResetTip: 'RESET VOL: 全チップの全チャンネル音量を曲本来の音量である0に戻します。OFFにしたチャンネルも戻ります。ツールバーの音量スライダーは変わりません。',
    recovered: (n) => `${n}をSamplesフォルダーから再び添付しました。`,
  },
};

const $ = (id) => document.getElementById(id);

// iOS zooms the whole page into any text field under 16px when it is tapped (the editor
// included). maximum-scale stops that automatic zoom; iOS still lets you pinch to zoom.
if (/iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) {
  document.querySelector('meta[name="viewport"]')?.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1');
}
const statusEl = $('status'), clockEl = $('clock');

// ---------- small helpers ----------
// A worker's file under the version of index.html's import map (src/import-map.mjs); without one, as it is.
function asset(file, query = '') {
  let url = file;
  try { url = import.meta.resolve(`./${file}`); } catch { /* an older browser */ }
  return query ? `${url}${url.includes('?') ? '&' : '?'}${query}` : url;
}
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode or blocked */ } },
};

// ?lang=ko|en|ja (a link from the user's guide) wins, and is kept as the setting.
const pageParams = new URLSearchParams(location.search);
const mucomHeadroom = pageParams.get('mucomHeadroom') === '1';
const urlLang = pageParams.get('lang');
if (['en', 'ko', 'ja'].includes(urlLang)) store.set(STORE_LANG, urlLang);
let lang = store.get(STORE_LANG)
  || ((navigator.language || '').startsWith('ko') ? 'ko' : (navigator.language || '').startsWith('ja') ? 'ja' : 'en');
for (const l of Object.keys(PACK_TEXT)) Object.assign(T[l], PACK_TEXT[l]);
const t = (key, ...args) => { const v = T[lang][key] ?? T.en[key]; return typeof v === 'function' ? v(...args) : v; };

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle('err', isError);
}

function decodeText(buffer) {
  const bytes = new Uint8Array(buffer);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, ''); }
  catch { return new TextDecoder('shift_jis').decode(bytes); }
}

function download(name, bytes, type) {
  const url = URL.createObjectURL(bytes instanceof Blob ? bytes : new Blob([bytes], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- language ----------
// What a screen reader says of the page's own controls that have no text.
const LABELS = [['.lang', 'language'], ['.editor-wrap', 'editor'], ['#code', 'source'], ['#code2', 'source2'], ['#ac ul', 'suggestions'], ['#playlist', 'playlist'], ['#parts', 'parts'],
  ['#sampleSearch, #folderSearch', 'search'], ['#sampleClose, #newClose, #shareClose, #folderClose, #sharedDismiss', 'close']];
function applyLanguage() {
  document.documentElement.lang = lang;
  if (typeof waveEditor !== 'undefined') for (const ed of [waveEditor, fmEditor, pcmEditor, oplEditor, wavEditor, tableEditor, stepsEditor, macroEditor]) if (ed.isOpen) { ed.build(); ed.render(); }
  if (bankReady) { bank.build(); if (bank.isOpen) bank.refresh(); if (!macroSheet.commit(false)) macroSheet.cancel(); macroSheet.build(); macroSheet.refresh(); }
  if (manualReady) { manual.setLang(lang); quickRef.setLang(lang); }
  if (typeof keyboard !== 'undefined') { keyboard.build(); refreshKeySources(); }
  playlist?.render();
  if ($('loopMode').dataset.ready) showLoopMode();
  $('docLink').href = `Manual/?lang=${lang}`;
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); el.setAttribute('aria-label', el.title); });
  for (const [where, key] of LABELS) for (const el of document.querySelectorAll(where)) el.setAttribute('aria-label', placeText(lang, key));
  $('chview').dataset.empty = t('cvEmpty');
  if (SCALES[zoomIndex] === 'fit') $('cvZoom').textContent = t('zoomFit');
  $('chview').dataset.other = t('cvOther');
  $('chview').dataset.mixer = t('cvMixerTip');
  $('chview').dataset.mixerReset = t('cvMixerResetTip');
  channelView.retitle();
  if (!channelView.panels.length && !$('chview').querySelector('canvas')) channelView.empty();
  document.querySelectorAll('.lang button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
  buildExamples();
  renderFiles();
  if (lastResult) renderMessages(lastResult);
  applyTips(document, lang);
}
// The editors, the tracker and the keys build their controls when they open: those get
// their tooltips then.
for (const id of ['waveEditor', 'fmEditor', 'pcmEditor', 'oplEditor', 'wavEditor', 'tableEditor', 'stepsEditor', 'macroEditor', 'tracker', 'keys']) {
  new MutationObserver(() => applyTips($(id), lang)).observe($(id), { childList: true });
}
document.querySelectorAll('.lang button').forEach((b) => b.addEventListener('click', () => {
  lang = b.dataset.lang;
  store.set(STORE_LANG, lang);
  applyLanguage();
  if (engineReady) worker.postMessage({ type: 'language', language: lang === 'ja' ? 'ja' : 'en' });
  tracker.build(); tracker.markUndo(); tracker.showInfo(null); chanKeys.build(); chanKeys.draw(); scopeView.build(); scopeView.describe();
  // What was said in the other language: the status, the bank's line, and the compiler's messages by a new check.
  for (const x of Object.values(bank.state)) x.message = null;
  if (bank.isOpen) bank.info();
  if (!playing) { const missing = missingFiles(); setStatus(!engineReady ? t('loading') : missing.length ? t('stillMissing', missing.join(', ')) : t('ready')); }
  scheduleCheck();
}));

// ---------- editor ----------
// The editor can show the text twice (side by side or one above the other) to work on two
// places of a long song at once. Each pane draws its own line numbers, colouring, marks
// and playback highlights; typing in either changes both. `pane` is the one last used.
class Pane {
  constructor(root) {
    this.root = root;
    this.code = root.querySelector('textarea');
    this.gutter = root.querySelector('.gutter');
    this.marks = root.querySelector('.marks');
    this.trace = root.querySelector('.trace');
    this.area = root.querySelector('.code-area');
    this.highlighter = new Highlighter(root.querySelector('.hl code'));
    this.holdUntil = 0;     // playback following waits while you scroll or type here
  }
  get visible() { return !this.root.hidden; }
}
const panes = [new Pane($('paneA')), new Pane($('paneB'))];
let pane = panes[0];
const code = panes[0].code;   // both panes hold the same text; this one always exists
// The text from `from` to `to` put anew by an editor of the page (the voice, wave and table editors,
// the banks, a tag): as if it were typed, so that Ctrl+Z takes it back and the undo before it stays.
// setRangeText, which has no undo, where the text cannot be typed in: not shown, or a touch screen
// (the keyboard would come up). The caret and the focus stay where they are.
function writeText(text, from, to) {
  const { selectionStart: a, selectionEnd: b } = code, had = document.activeElement;
  let typed = false;
  if (!matchMedia('(pointer: coarse)').matches) {
    // (An editor stands in the text's place: the text is back for this, before anything is drawn.)
    const away = $('panes').hidden;
    $('panes').hidden = false;
    const { scrollTop, scrollLeft } = code;
    code.focus({ preventScroll: true });
    if (document.activeElement === code) {
      const hush = (e) => e.stopImmediatePropagation();      // (told once, below)
      window.addEventListener('input', hush, true);
      code.setSelectionRange(from, to);
      try { typed = text ? document.execCommand('insertText', false, text) : from === to || document.execCommand('delete'); } finally { window.removeEventListener('input', hush, true); }
      const move = (x, on) => (x > to ? x + text.length - (to - from) : x > from ? from + on : x);
      if (typed) code.setSelectionRange(move(a, 0), move(b, text.length)); else code.setSelectionRange(a, b);
    }
    if (had !== code) had?.focus?.({ preventScroll: true });
    if (document.activeElement !== had && document.activeElement === code) code.blur();
    code.scrollTop = scrollTop; code.scrollLeft = scrollLeft;
    $('panes').hidden = away;
  }
  if (!typed) code.setRangeText(text, from, to, 'preserve');
  code.dispatchEvent(new Event('input'));
}
const shownPanes = () => panes.filter((p) => p.visible);
let splitMode = 'off';

let markRows = new Map();   // row -> 'err' | 'warn'
let markSpots = [];         // { row, col, kind } for the wavy underline
let pickedMark = null;      // { row, kind }: the message last clicked, drawn as a red / yellow line
let playingRows = null;     // [from, to] while only those rows play (line-play.js)
let playingTrial = null;    // { id, text, row, failed } while a macro plays alone (macro-use.js): text is the song made for it
let sharedStatus = null;  // what opening a share link said, kept until the engine is ready
let manualReady = false;   // the manual and the quick reference exist (made further down)
let bankReady = false;      // the voice bank view exists (it is made further down)
let waveEdit = null;        // { row, fm } of the definition open in the wave / FM editor

function lineCount() { let n = 1; for (let i = 0; i < code.value.length; i++) if (code.value.charCodeAt(i) === 10) n++; return n; }

function renderGutter() {
  const n = lineCount();
  let html = '';
  for (let i = 1; i <= n; i++) {
    const m = markRows.get(i);
    html += m ? `<span class="${m}">${i}</span>` : `<span>${i}</span>`;
  }
  for (const p of shownPanes()) p.gutter.innerHTML = html;
  renderMarks();
}

function renderMarks() {
  for (const p of shownPanes()) {
    const style = getComputedStyle(p.code);
    const lh = parseFloat(style.lineHeight) || 20;
    const pad = parseFloat(style.paddingTop) || 12;
    let html = '';
    for (const [row, kind] of markRows) {
      html += `<div class="${kind}" style="top:${pad + (row - 1) * lh - p.code.scrollTop}px"></div>`;
    }
    if (pickedMark) {
      html += `<div class="picked ${pickedMark.kind}" style="top:${pad + (pickedMark.row - 1) * lh - p.code.scrollTop}px"></div>`;
    }
    // A wavy underline under the word the compiler points at (its column counts characters).
    for (const m of markSpots) {
      const line = lines[m.row - 1];
      if (line === undefined) continue;
      const start = Math.min(line.length, Math.max(0, m.col - 1));
      const word = /^\S*/.exec(line.slice(start))[0] || ' ';
      const pt = textPoint(m.row, start, p);
      const w = Math.max(measure.measureText(word).width, 8);
      html += `<span class="squiggle ${m.kind}" style="left:${pt.x}px;top:${pt.y + lh - 4}px;width:${w}px"></span>`;
    }
    p.marks.innerHTML = html;
    p.gutter.scrollTop = p.code.scrollTop;
  }
}

// Pixel position of a character in a pane, relative to its code area.
function textPoint(row, charIdx, p = pane) {
  const style = getComputedStyle(p.code);
  measure.font = style.font;
  const lh = parseFloat(style.lineHeight) || 20;
  const line = lines[row - 1] || '';
  return {
    x: (parseFloat(style.paddingLeft) || 14) + measure.measureText(expandTabs(line.slice(0, charIdx))).width - p.code.scrollLeft,
    y: (parseFloat(style.paddingTop) || 12) + (row - 1) * lh - p.code.scrollTop,
    lh,
  };
}

let tips = null;            // the box that explains the word at the caret or the pointer (made with the manual)
function updateCursor() {
  const code = pane.code;
  const before = code.value.slice(0, code.selectionStart);
  const row = before.split('\n').length;
  const col = before.length - before.lastIndexOf('\n');
  $('cursor').textContent = `Ln ${row}, Col ${col}`;
  updateWave(row);
  if (keysOpen) refreshKeySources();
  if (splitMode === 'tracker' && document.activeElement === code) tracker.caretAt(row, col - 1);
  if (manualReady) pointManual();
  tips?.caret(pane, row, col - 1);
  pointSheet();
}

// Definition previews: with the caret on an SCC wave (@Wn) the wave is drawn under it;
// on an FM voice (@n and its five lines) the algorithm, output wave and envelopes; on an
// OPL4 envelope table (?KEn={…}, ?VE, ?PE) its shape, on a tuning table of cents (?KTn={…}) a bar a note.
function cssColor(name, alpha = 1) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const m = /^#([0-9a-f]{6})$/i.exec(v);
  if (!m || alpha === 1) return v;
  const n = parseInt(m[1], 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`;
}
function hideWave() { $('wave').hidden = true; }
function updateWave(row) {
  const box = $('wave');
  const code = pane.code;
  if (row === undefined) row = code.value.slice(0, code.selectionStart).split('\n').length;
  updateLinePlay(row);
  const active = document.activeElement === code && !suggest.open && viewMode !== 'channels';
  const col = code.selectionStart - code.value.lastIndexOf('\n', code.selectionStart - 1) - 1;
  const macro = active && /\*[ \t]*[\d$]/.test(lines[row - 1] || '') || macroRow(row) ? active && macroMap().at(row, col) : null;
  box.classList.remove('mac');
  if (macro?.call) { showMacroPreview(box, macro, row, col); return; }
  const def = active ? waveDef(row) || voiceAt(lines, row) : null;
  const opl = active && !def ? oplPreviewAt(row) : null;
  const op3 = active && !def && !opl ? op3FileAt(row) : null;
  const wav = active && !def && !opl && !op3 ? wavPreviewAt(row) : null;
  const table = active && !def && !opl && !op3 && !wav ? tableAt(lines, row, col) : null;
  // What a row takes at the caret: ?VE3 (a table), @5 (an instrument or an OPL voice); a #opl3voice the song does not use.
  const show = active && !def && !opl && !table ? pickPreviewAt(row, col) || (op3 ? null : unusedVoicesAt(row)) : null;
  if (!def && !opl && !wav && !op3 && !table && !show && macro) { showMacroPreview(box, macro, row, col); return; }
  if (!def && !opl && !wav && !op3 && !table && !show) { hideWave(); return; }
  if (box.parentElement !== pane.area) pane.area.appendChild(box);
  box.classList.toggle('tbl', !!table);
  box.classList.remove('note');
  if (table) { showTablePreview(box, table); return; }
  if (show) { show(box); return; }
  if (opl) { showOplPreview(box, opl); return; }
  if (op3) { showOp3FilePreview(box, op3); return; }
  if (wav) { showWavPreview(box, wav); return; }
  const fm = def.ops !== undefined;
  box.classList.toggle('fm', fm);
  const head = box.querySelector('.wave-head');
  head.innerHTML = '<b></b><span></span>';
  const edit = document.createElement('button');
  edit.type = 'button';
  edit.className = 'btn small wave-edit';
  edit.textContent = t('waveEdit');
  edit.title = t(fm ? 'fmEditTip' : 'waveEditTip');
  // Keep the caret (and so the preview) in the text while the button is pressed.
  edit.addEventListener('pointerdown', (e) => e.preventDefault());
  edit.addEventListener('mousedown', (e) => e.preventDefault());
  edit.addEventListener('click', () => (fm ? openFmEditor(def) : openWaveEditor(def.form === 'ws' ? globalWave(lines, def.source) : def)));
  if (def.form === 'ws') edit.title = t('waveShareTip');
  // The FM editor writes the usual form; a 25-byte @% voice is shown but edited in the text.
  // A ?WSn,m line edits the ?WDm it copies; one taking a #sccvoice wave is edited in the SCC bank.
  if (def.format !== 25 && !(def.form === 'ws' && (def.bank || !def.values.length))) head.prepend(edit);
  const notes = [];
  const colors = {
    line: cssColor('--accent2'), fill: cssColor('--accent2', 0.22), axis: cssColor('--muted'), grid: cssColor('--line'),
    bad: cssColor('--err-line'), badFill: cssColor('--err-line', 0.25), muted: cssColor('--muted'), panel: cssColor('--panel'), bg: cssColor('--code-bg'),
  };
  if (fm) {
    const carriers = { 0: '4', 1: '4', 2: '4', 3: '4', 4: '2, 4', 5: '2, 3, 4', 6: '2, 3, 4', 7: '1, 2, 3, 4' }[def.alg] ?? '?';
    head.querySelector('b').textContent = `@${def.id}`;
    head.querySelector('span').textContent = t('fmInfo', def.alg ?? '?', def.fb ?? '?', carriers) + (def.name ? ` · ${def.name}` : '');
    const legend = document.createElement('span');
    legend.className = 'fm-legend';
    legend.innerHTML = OP_COLORS.map((c, k) => `<i style="color:${c}">OP${k + 1}</i>`).join(' ') + ' · ';
    legend.append(t('fmLegend'));
    head.appendChild(legend);
    for (const p of def.problems) {
      const where = p.op < 0 ? 'FB,ALG' : `OP${p.op + 1}`;
      notes.push(p.count !== undefined ? t('fmCount', where, p.count, p.need) : t('fmRange', where, p.field, p.value, p.max ?? 7));
    }
  } else {
    const nums = def.values.filter(Number.isFinite);
    head.querySelector('b').textContent = `${{ wd: '?WD', ws: '?WS' }[def.form] || '@W'}${def.id}`;
    head.querySelector('span').textContent = t('waveInfo', def.values.length, def.expected,
      nums.length ? Math.min(...nums) : '-', nums.length ? Math.max(...nums) : '-') + (def.expected === 64 ? t('wave64') : '')
      + (def.form === 'ws' ? (def.bank ? t('waveFromFile', def.source, def.file) : t('waveCopyOf', def.source)) : '');
    if (def.form === 'ws' && !def.values.length) notes.push(def.bank ? t('waveNoSource_file', def.source, def.file) : t('waveNoSource_muc', def.source));
    else if (def.values.length !== def.expected) notes.push(t('waveCount', def.values.length, def.expected));
    if (def.values.some((v) => !Number.isFinite(v))) notes.push(t('waveBad'));
    if (nums.some((v) => v < -128 || v > 127)) notes.push(t('waveRange'));
    if (def.expected === 32 && !def.closed && def.values.length <= 32 && /\{/.test(lines[def.row - 1])) notes.push(t('waveOpen'));
    if (def.form === 'wd' && def.values.length === 32 && /\}[ \t]*[^ \t;]/.test(lines[def.row - 1])) notes.push(t('waveTail'));
  }
  box.querySelector('.wave-note').textContent = notes.join(' ');
  box.hidden = false;
  if (fm) drawVoice(box.querySelector('canvas'), def, colors);
  else drawWave(box.querySelector('canvas'), def.values, def.expected, colors);
  placeWave(box, def.row, def.endRow, def.col);
}
// ---------- macros (macro-use.js, macro-editor.js) ----------
let macroMemo = null;
const macroMap = () => (macroMemo?.lines === lines ? macroMemo : (macroMemo = new MacroMap(lines)));
// Whether a row may be one of a macro over several lines.
const macroRow = (row) => !partLine(lines[row - 1]) && (macroMemo?.lines === lines || lines.some((l) => /^#[ \t]*\*/.test(l))) && macroMap().defs.some((d) => d.row <= row && row <= d.endRow);
// The macro of a call under the caret, or the definition the caret is in: its text, Edit and Listen.
function showMacroPreview(box, { id, def, call, also }, row, col) {
  if (box.parentElement !== pane.area) pane.area.appendChild(box);
  box.classList.remove('fm', 'tbl', 'note');
  box.classList.add('mac');
  const map = macroMap(), places = map.places(id), place = places.find((p) => p.row === row && call && p.at === call.at) || places[0] || (def && map.trials(id)[0]) || null;
  const head = box.querySelector('.wave-head');
  head.innerHTML = '<b></b><span></span>';
  head.querySelector('b').textContent = `*${id}`;
  head.querySelector('span').textContent = def ? t('macroUsed', places.length) + (!call && place ? ` · ${placeName(lang, place)}` : '') : t('macroNone');
  if (also?.length) head.querySelector('span').textContent += ` · ${t('macroAlso', also.map((x) => `*${x}`).join(' '))}`;
  const button = (text, tip, go) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn small wave-edit'; b.textContent = text; b.title = tip;
    b.addEventListener('pointerdown', (e) => e.preventDefault());
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', go);
    head.prepend(b);
    return b;
  };
  if (def && place) {
    const b = button(t(playingTrial ? 'macroStop' : 'macroPlay'), t('macroPlayTip'), () => {
      if (playing && playingTrial) { stopByUser(); return; }
      play([place.row, place.row], { id, text: macroTrial(map, id, place).text, row: place.row });
    });
    b.classList.add('macro-play');
  }
  button(t(def ? 'waveEdit' : 'macroMake'), t(def ? 'macroEditTip' : 'macroMakeTip'), () => openMacroEditor(id, row, col, call && { row, at: call.at }));
  box.querySelector('.wave-text').innerHTML = def && call ? def.body.split('\n').map((l) => highlightLine(l, true)).join('\n') : '';
  box.querySelector('.wave-note').textContent = '';
  box.hidden = false;
  if (call) placeWave(box, row, row, call.at); else placeWave(box, def.row, def.endRow, 0);
}
function openMacroEditor(id, row, col, at = null) {
  startEdit({ row }, false);
  Object.assign(waveEdit, { macro: { id }, col });
  macroEditor.open(id, at);
  macroEditor.root.querySelector('.me-text').focus();
}
// Into the song: in place of the definition in force, or by its number among the others (none: before the music).
function putMacro(id, body) {
  const map = macroMap(), d = map.def(id), text = macroText(body, map.own), start = (row) => lines.slice(0, row - 1).reduce((n, l) => n + l.length + 1, 0);
  if (d) {
    if (d.body !== text) writeText(text, start(d.row) + d.col, start(d.endRow) + d.end);
    return;
  }
  const rows = `#*${id}{${text}}`.split('\n'), under = map.defs.filter((x) => x.n < id), low = Math.max(...under.map((x) => x.n));
  if (map.defs.length && !under.length) { const at = start(map.defs[0].row); writeText(`${rows.join('\n')}\n`, at, at); }
  else addDefinition(rows, under.filter((x) => x.n === low), true);
}
function writeMacro({ id, body }) {
  if (!waveEdit?.macro) return;
  const d = macroMap().def(id), rows = lines.length;
  putMacro(id, body);
  // (the caret goes back to the call it came from)
  const at = macroMap().def(id).row;
  if (d ? at < waveEdit.row : at <= waveEdit.row) waveEdit.row += lines.length - rows;
}
const tableColors = () => ({
  line: cssColor('--accent2'), rel: '#2a9d8f', ghost: cssColor('--accent2', 0.45), accent: cssColor('--accent'), loop: cssColor('--accent', 0.1),
  grid: cssColor('--line'), muted: cssColor('--muted'), bg: cssColor('--code-bg'), key: cssColor('--muted', 0.13),
});
// at: { row, from, edit } for a table shown where a row takes it (from: whose it is, and its name).
function showTablePreview(box, d, at = null) {
  box.classList.remove('fm');
  const head = box.querySelector('.wave-head');
  head.innerHTML = '<b></b><span></span>';
  head.querySelector('b').textContent = `?${d.kind}${d.n}`;
  const shown = d.table.main.length > 0, steps = d.kind === 'KT', starts = steps ? ktStarts(lines, d.n) : [];
  head.querySelector('span').textContent = tableTitle(d.kind, lang) + (shown ? ' · ' + (steps ? stepsInfo(d.table, lang, starts) : tableLength(d.table, lang, clockMs(lines))) : '') + (at ? ` · ${at.from}` : '');
  if (d.fixed) {
    const edit = document.createElement('button');
    edit.type = 'button'; edit.className = 'btn small wave-edit'; edit.textContent = t('waveEdit'); edit.title = t(steps ? 'stepsEditTip' : 'tableEditTip');
    edit.addEventListener('pointerdown', (e) => e.preventDefault());
    edit.addEventListener('mousedown', (e) => e.preventDefault());
    edit.addEventListener('click', at ? at.edit : () => openTableEditor(d));
    head.prepend(edit);
  }
  box.querySelector('.wave-note').textContent = d.problems.map((p) => tableProblem(p, lang)).join(' ');
  box.hidden = false;
  const canvas = box.querySelector('canvas');
  if (shown && steps) drawSteps(canvas, d.table, tableColors(), { focus: at ? -1 : d.focus, start: starts[0] });
  else if (shown) drawTable(canvas, d.table, tableColors(), { focus: at ? -1 : d.focus });
  else canvas.width = canvas.clientWidth;
  if (at) placeWave(box, at.row, at.row, at.col); else placeWave(box, d.row, d.endRow, 0);
}
function openTableEditor(d) {
  startEdit(d, false);
  showTableEditor(d, { kind: 'table', pack: null });
}
// The editor of its kind on a table: of the song, or of the package (waveEdit.ptable), or a new one (waveEdit.fresh).
function showTableEditor(d, place) {
  const ed = waveEdit.table = d.kind === 'KT' ? stepsEditor : tableEditor, pack = packNow();
  // (the commands of the package's instruments say too how the table is taken)
  const said = pack ? tableUsers(pack, d.kind, d.n).map((n) => `WAVA ${oneLine(pack.instruments.get(n).commands)}`) : [];
  ed.open(d, [...lines, ...said], { place, instruments: listenWith(d.kind, d.n) });
  ed.root.querySelector('.te-canvas').focus();
}
// Table n of a kind in the song's package. row: where to go back to in the text (0: the bank).
function openPackTable(kind, n, row = 0, back = null) {
  const x = packNow()?.tables.get(kind + n);
  if (!x) return;
  const d = tableDef(x);
  if (!d?.fixed) { bank.info(t('packTableBad', `?${kind}${n}`)); return; }
  if (!back) startEdit({ row }, false);
  Object.assign(waveEdit, { ptable: { kind, n }, toBank: !row });
  showTableEditor(d, tablePlace(x));
}
const tablePlace = (x) => ({ kind: 'table', pack: packFile().name, name: x.name, over: !!songTable(x.kind, x.n), users: tableUsers(packNow() || newPack(), x.kind, x.n).map((k) => `@${k} ${packNow().instruments.get(k).name || ''}`.trim()) });
// What a table can be listened to with: the instruments and OPL voices the song can take.
function listenWith(kind, n) {
  const uses = pickedWith(lines).get(kind + n) || new Set(), pack = packNow(), out = [], seen = new Set();
  const takes = (inst) => picksIn(inst.commands || '').some((p) => p.kind === kind && p.n === n);
  for (const m of mucWaveInstruments()) {
    if (!m.data.samples.length || m.data.problem) continue;
    seen.add(m.n);
    const inst = { ...m.data, commands: songCommands(m) };
    out.push({ id: `w${m.n}`, label: `@${m.n} ${m.name || ''}`.trim(), opl: false, uses: uses.has(`w${m.n}`) || takes(inst), inst });
  }
  for (const [k, inst] of pack?.instruments || []) if (!seen.has(k) && inst.samples.length) out.push({ id: `w${k}`, label: `@${k} ${inst.name || ''}`.trim(), opl: false, uses: uses.has(`w${k}`) || takes(inst), inst });
  if (kind === 'VE' || kind === 'KE') for (const [k, voice] of oplVoices()) out.push({ id: `o${k}`, label: `OP3 @${k} ${voice.name || ''}`.trim(), opl: true, uses: uses.has(`o${k}`), voice });
  return out.sort((a, b) => a.opl - b.opl || +a.id.slice(1) - +b.id.slice(1));
}
// The commands an instrument of the song's own lines runs: the package's first, then the line's.
const songCommands = (m) => [oneLine(m.data.commands), keptBlock(m.tags).slice(1, -1)].filter(Boolean).join(' ');
function writeTableDef({ table, name = '' }) {
  const e = waveEdit;
  if (!e?.table) return;
  if (e.ptable) {
    const { kind, n } = e.ptable, key = kind + n;
    let made = null;
    try {
      changePack('tbl', (pack) => {
        const old = pack.tables.get(key);
        made = withTable(old || newTable(kind, n), table, name);
        if (old && ['text', 'speed', 'depth', 'name'].every((f) => old[f] === made[f])) return false;
        pack.tables.set(key, made);
      });
    } catch (err) { e.table.say(String(err.message || err)); return false; }
    e.table.def = tableDef(made);
  } else if (e.fresh) {
    e.row = putSongTable(withTable(newTable(e.fresh.kind, e.fresh.n), table));
    e.table.def = tableAt(lines, e.row);
  } else {
    const d = tableAt(lines, e.row);
    if (!d || d.row !== e.row || !d.fixed) return;
    const put = writeTable(d, table).join('\n');
    if (put !== d.src) {
      const from = lines.slice(0, d.row - 1).reduce((n, l) => n + l.length + 1, 0);
      writeText(put, from, from + d.src.length);
      e.table.def = tableAt(lines, d.row);
    }
  }
  // (a new table the wave editor asked for is taken by its instrument)
  if (e.fresh) { const { kind, n } = e.fresh; e.fresh = null; if (e.back) wavEditor.picked(kind, n); }
}
// A table of the package written into the song, under the same number: the song's wins.
function writeTableOnly({ table }) {
  const { kind, n } = waveEdit.ptable, x = packNow()?.tables.get(kind + n);
  const row = putSongTable(withTable(x || newTable(kind, n), table));
  if (!waveEdit.back) Object.assign(waveEdit, { row, toBank: false });
  closeWaveEditor();
}
// A definition in the song: in place of the one of its number, or after the last. -> its row
function putSongTable(x) {
  const all = songTables(lines), own = all.find((y) => y.kind === x.kind && y.n === x.n), rows = tableRows(x);
  if (own) { replaceRows(own.row, own.endRow, rows); return own.row; }
  addDefinition(tableLines(x), all, true);
  return songTables(lines).find((y) => y.kind === x.kind && y.n === x.n)?.row ?? 1;
}
// The wave editor's Edit and New of a table: the table's editor over it, and back.
function tableFromWave(kind, n) {
  const back = waveEdit, inPack = back.pack !== undefined, own = n !== null && songTable(kind, n);
  let fresh = null;
  if (n === null) {
    const have = new Set(songTables(lines).map((x) => x.kind + x.n)), top = inPack ? PACK_TOP : songTop(lines, kind), free = freeTable(packNow() || newPack(), kind, have, top);
    if (free < 0) { wavEditor.say(t('bankFull', top + 1)); return; }
    fresh = { kind, n: free };
  } else if (!own && !packNow()?.tables.has(kind + n)) return;
  wavEditor.aside();
  waveEdit = { row: back.row, fm: false, back };
  if (own) { waveEdit.row = own.row; showTableEditor(own.def, { kind: 'table', pack: null }); return; }
  if (!fresh) { openPackTable(kind, n, back.row, back); return; }
  waveEdit.fresh = fresh;
  if (inPack) waveEdit.ptable = fresh;
  const name = `?${kind}${fresh.n}`;
  showTableEditor(tableDef(newTable(kind, fresh.n)), inPack ? { kind: 'table', pack: packFile().name, name: '' } : { kind: 'table', pack: null });
  waveEdit.table.say(inPack ? t('packNewIn', name, packFile().name) : t('packNewInSong', name));
}
// Under the definition, or above it when there is no room below; hidden while the
// definition is scrolled out of view.
function placeWave(box, row, endRow, col) {
  const area = box.parentElement;
  const first = textPoint(row, 0), last = textPoint(endRow, 0);
  if (last.y + last.lh < 0 || first.y > area.clientHeight) { hideWave(); return; }
  const below = last.y + last.lh + 4;
  const above = first.y - box.offsetHeight - 4;
  const x = textPoint(row, col).x;
  box.style.left = `${Math.max(4, Math.min(x, area.clientWidth - box.offsetWidth - 4))}px`;
  box.style.top = `${below + box.offsetHeight > area.clientHeight && above >= 4 ? above : below}px`;
}

// ---------- OPL3 voices (the brace form of docs/OPL4_MML.TXT section 4: 26 or 50 values) ----------
// The OPL voice under the caret, or null. A 38-value brace voice is MUCOM88's OPN voice:
// not ours (voiceAt in fm-preview.js has it).
function oplPreviewAt(row) {
  const near = lines.slice(Math.max(0, row - 8), row).some((l) => /@\d+[ \t]*:[ \t]*\{/.test(l.split(';')[0]));
  if (!near) return null;
  const d = oplVoiceAt(code.value, row);
  if (!d) return null;
  if (!d.voice && d.errors.some((e) => e.kind === 'count' && e.got === 38)) return null;
  if (!d.voice && !d.errors.length) return null;
  return d;
}
// at: as for a table, for a voice shown where an OP3 row takes it.
function showOplPreview(box, d, at = null) {
  box.classList.add('fm');
  const head = box.querySelector('.wave-head');
  head.innerHTML = '<b></b><span></span>';
  head.querySelector('b').textContent = `@${d.n}`;
  const col = (lines[d.line - 1] || '').indexOf('@');
  if (d.voice) {
    const v = d.voice;
    head.querySelector('span').textContent = t('oplInfo', v.ops, v.alg, v.fb, oplCarriers(v).map((k) => k + 1).join(', '), v.name || '') + (at ? ` · ${at.from}` : '');
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'btn small wave-edit';
    edit.textContent = t('waveEdit');
    edit.title = t('oplEditTip');
    edit.addEventListener('pointerdown', (e) => e.preventDefault());
    edit.addEventListener('mousedown', (e) => e.preventDefault());
    edit.addEventListener('click', at ? at.edit : () => openOplEditor(d));
    head.prepend(edit, fuiButton(t('oplFuiTip'), () => ({ name: (v.name || '').replace(/["\x00-\x1f\x7f]/g, '').trim() || `opl3voice_${d.n}`, bytes: writeOplFui(v) })));
    box.querySelector('.wave-note').textContent = '';
  } else {
    head.querySelector('span').textContent = t('oplBroken');
    box.querySelector('.wave-note').textContent = d.errors.map((e) => oplProblem(e)).join(' ');
  }
  box.hidden = false;
  drawOplPreview(box.querySelector('canvas'), d.voice, {
    line: cssColor('--accent2'), axis: cssColor('--muted'), grid: cssColor('--line'), muted: cssColor('--muted'),
    panel: cssColor('--panel'), bg: cssColor('--code-bg'),
  });
  if (at) placeWave(box, at.row, at.row, at.col); else placeWave(box, d.line, d.endLine, Math.max(0, col));
}
function oplProblem(e) {
  switch (e.kind) {
    case 'count': return t('oplCount', e.got);
    case 'value': return t('fmRange', e.op < 0 ? 'FB,ALG' : `OP${e.op + 1}`, e.field, e.value, e.max);
    case 'number': return t('oplNumber', e.line, e.text);
    case 'brace': return t('waveOpen');
    default: return e.kind;
  }
}
// ---------- the voices of a #opl3voice file ----------
// The #opl3voice line at the row, with the voices of its attached file, or null:
// { line, file, fui (the voice's number when the file is one Furnace instrument, else null), list: [{ n, voice }] }.
function op3FileAt(row) {
  const m = /^#opl3voice[ \t]+([^;\n]+)/i.exec(lines[row - 1] || '');
  if (!m) return null;
  const p = m[1].split(',').map((x) => x.trim().replace(/^"|"$/g, ''));
  const f = files.get((p.at(-1) || '').split(/[\\/]/).pop().toLowerCase());
  if (!f) return null;
  try {
    if (p.length > 1) {
      const n = Number(p[0]);
      return Number.isInteger(n) ? { line: row, file: f.name, fui: n, list: [{ n, voice: readOplFui(new Uint8Array(f.data)).voice }] } : null;
    }
    const list = parseOplVoices(fileText(f.data).text).list.filter((x) => x.voice);
    return list.length ? { line: row, file: f.name, fui: null, list } : null;
  } catch { return null; }
}
// A voice file's text: UTF-8, or (a file that is not) its bytes one to a character, so that
// what is not changed is written back as it was.
function fileText(data) {
  try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(data), utf8: true }; }
  catch { return { text: Array.from(new Uint8Array(data), (b) => String.fromCharCode(b)).join(''), utf8: false }; }
}
let op3Pick = { key: '', at: 0 };       // which voice of the file the preview shows
function showOp3FilePreview(box, d) {
  box.classList.add('fm');
  const key = d.file.toLowerCase();
  if (op3Pick.key !== key) op3Pick = { key, at: 0 };
  const at = Math.min(op3Pick.at, d.list.length - 1), hit = d.list[at], v = hit.voice;
  const head = box.querySelector('.wave-head');
  head.innerHTML = '<b></b><span></span>';
  head.querySelector('b').textContent = `@${hit.n}`;
  head.querySelector('span').textContent = t('op3File', d.file, at + 1, d.list.length) + ' ·' + t('oplInfo', v.ops, v.alg, v.fb, oplCarriers(v).map((k) => k + 1).join(', '), v.name || '');
  const button = (text, tip, act, off = false) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn small wave-edit'; b.textContent = text; b.title = tip; b.disabled = off;
    // Keep the caret (and so the preview) in the text while the button is pressed.
    b.addEventListener('pointerdown', (e) => e.preventDefault());
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', act);
    return b;
  };
  const step = (by) => () => { op3Pick = { key, at: at + by }; showOp3FilePreview(box, d); };
  const edit = button(t('waveEdit'), t('op3EditTip'), () => openOplEditor({ line: d.line, n: hit.n, voice: hit.voice }, { file: d.file, fui: d.fui, n: hit.n }));
  if (d.list.length > 1) head.prepend(button('◀', t('op3Prev'), step(-1), at === 0), button('▶', t('op3Next'), step(1), at === d.list.length - 1));
  head.prepend(edit, fuiButton(t('oplFuiTip'), () => ({ name: (v.name || '').replace(/["\x00-\x1f\x7f]/g, '').trim() || `opl3voice_${hit.n}`, bytes: writeOplFui(v) })));
  // A song with a package takes no voices from this file (docs/OPL4_MML.TXT 3.6 (3)).
  const pack = packFile();
  if (pack.name) head.prepend(button(t('op3ToPack'), t('op3ToPackTip'), () => voicesToPack(d)));
  box.querySelector('.wave-note').textContent = pack.name ? t('op3Unused', pack.name) : '';
  box.hidden = false;
  drawOplPreview(box.querySelector('canvas'), v, {
    line: cssColor('--accent2'), axis: cssColor('--muted'), grid: cssColor('--line'), muted: cssColor('--muted'),
    panel: cssColor('--panel'), bg: cssColor('--code-bg'),
  });
  placeWave(box, d.line, d.line, 0);
}
// The voice back into its file (attached again): a text file keeps everything else it holds,
// a Furnace instrument is written anew.
function writeOp3File(voice) {
  const { file, fui, n } = waveEdit.op3file;
  const f = files.get(file.toLowerCase());
  if (!f) return;
  let bytes;
  if (fui !== null) bytes = writeOplFui(voice);
  else {
    const { text, utf8 } = fileText(f.data);
    const hit = parseOplVoices(text).list.find((x) => x.n === n && x.voice);
    if (!hit) return;
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const ls = text.replace(/\r\n?/g, '\n').split('\n');
    const first = ls[hit.line - 1], last = ls[hit.endLine - 1];
    const put = formatOplVoice(n, voice, { indent: first.slice(0, Math.max(0, first.indexOf('@'))) });
    put[put.length - 1] += last.slice(last.lastIndexOf('}') + 1);
    ls.splice(hit.line - 1, hit.endLine - hit.line + 1, ...put);
    const out = ls.join(eol);
    bytes = utf8 ? new TextEncoder().encode(out) : Uint8Array.from(out, (c) => (c.charCodeAt(0) < 256 ? c.charCodeAt(0) : 63));
  }
  const old = new Uint8Array(f.data);
  if (old.length === bytes.length && old.every((b, i) => b === bytes[i])) return;
  attach(f.name, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), true, f.origin);
  scheduleCheck();
}
function openOplEditor(d, file = null) {
  startEdit({ row: d.line }, false);
  waveEdit.opl = true;
  if (file) waveEdit.op3file = file;
  oplEditor.open({ n: d.n, voice: d.voice, place: { kind: 'voice', pack: null, file: file?.file ?? null } });
  $('oplEditor').querySelector('.we-bar button')?.focus?.();
}
// OPL voice n of the song's package. row: where to go back to in the text (0: the bank).
function openPackVoice(n, row = 0) {
  const x = packNow()?.voices.get(n), voice = x && voiceDef(x);
  if (!voice) { if (x) bank.info(t('packVoiceBad', n)); return; }
  startEdit({ row }, false);
  Object.assign(waveEdit, { opl: true, pvoice: n, toBank: !row });
  oplEditor.open({ n, voice, place: { kind: 'voice', pack: packFile().name, over: !!songVoice(n) } });
  $('oplEditor').querySelector('.we-bar button')?.focus?.();
}
// The voice back into the text, in place of its old lines (the text before @ on the first
// line and after } on the last stay).
function writeOplVoice(voice) {
  if (!waveEdit?.opl) return;
  if (waveEdit.op3file) { writeOp3File(voice); return; }
  if (waveEdit.pvoice !== undefined) {
    const n = waveEdit.pvoice;
    try {
      changePack('opl', (pack) => {
        const old = pack.voices.get(n), made = packVoiceItem(n, voice, voice.name, old);
        if (old && old.text === made.text && old.name === made.name) return false;
        pack.voices.set(n, made);
      });
    } catch (err) { oplEditor.say(String(err.message || err)); return false; }
    return;
  }
  const d = oplVoiceAt(code.value, waveEdit.row);
  if (!d || d.line !== waveEdit.row) return;
  putSongVoice(d.n, voice, d);
}
// (the text a voice has, comments and layout, stays while its values do)
const packVoiceItem = (n, voice, name, old) => {
  const had = old && voiceDef(old);
  return had && oplVoiceKey(had) === oplVoiceKey(voice) ? { ...old, n, name: voiceItem(n, voice, name).name } : voiceItem(n, voice, name);
};
const songVoice = (n) => songVoices().find((x) => x.n === n) || null;
const songVoices = () => parseOplVoices(code.value).list.filter((x) => x.voice);
// A voice in the song's text: in place of d, or after the last one. -> its row
function putSongVoice(n, voice, d = songVoice(n)) {
  if (!d) {
    addDefinition(formatOplVoice(n, voice), songVoices().map((x) => ({ endRow: x.endLine })), true);
    return songVoice(n)?.line ?? 1;
  }
  const first = lines[d.line - 1], last = lines[d.endLine - 1];
  const before = first.slice(0, Math.max(0, first.indexOf('@')));
  const after = last.slice(last.lastIndexOf('}') + 1);
  const put = formatOplVoice(d.n, voice, { indent: before }).join('\n') + after;
  const starts = [0];
  for (let i = 0; i < lines.length; i++) starts.push(starts[i] + lines[i].length + 1);
  const from = starts[d.line - 1], to = starts[d.endLine - 1] + last.length;
  if (code.value.slice(from, to) !== put) writeText(put, from, to);
  return d.line;
}
function writeVoiceOnly(voice) {
  const row = putSongVoice(waveEdit.pvoice, voice);
  Object.assign(waveEdit, { row, toBank: false });
  closeWaveEditor();
}
// Listening: a few notes rendered by an engine of its own (made when first needed), so a song playing
// in the page goes on. The OPL editor's are a short song of an OP3 row, whose o4a is 220 Hz.
let oplListenWorker = null, oplListenQueue = Promise.resolve();
const oplListen = (voice, notes) => songListen({ voice, ...inClocks(notes.map((x) => ({ ...x, midi: x.midi + 12 }))) });
// The OPL4 wave editor's notes; the #opl4wav volume as the wave's TL (0.375 dB a step).
// An instrument with {commands} is played by the song's compiler, with the tables they take.
function wavListen(inst, notes, volume) {
  if (!inst.commands?.trim()) return renderListen(() => listenWaveMub(inst, notes, { tl: volumeTl(volume) }));
  return songListen({ inst: { ...inst, volume }, find: findTable, ...inClocks(notes) });
}
// Notes of so many ms, in clocks of the song's tempo.
function inClocks(notes) {
  const ms = clockMs(lines), one = timerMs(clockTimer(ms));
  return { ms, notes: notes.map((x) => ({ midi: x.midi, clocks: x.ms / one, gap: (x.gap || 0) / one, at: x.at })) };
}
// The short song of opl4-pack-edit.js's listenSong, compiled and played by that engine.
const songListen = (what) => renderListen(() => {
  const { text, pack } = listenSong(what);
  return { text, files: [{ name: LISTEN_FILE, data: writePack(pack) }] };
});
// A table in its editor, with an instrument or an OPL voice of listenWith().
function tableListen({ with: id, table, ...what }) {
  const x = listenWith(table.kind, table.n).find((y) => y.id === id);
  if (!x) throw new Error(id);
  const item = withTable(newTable(table.kind, table.n), table);
  return songListen({ inst: x.inst, voice: x.voice, find: (kind, n) => (kind === table.kind && n === table.n ? item : findTable(kind, n)), ...what });
}
function listenWorker() {
  if (oplListenWorker?.dead) { oplListenWorker.terminate(); oplListenWorker = null; }
  if (!oplListenWorker) {
    oplListenWorker = new Worker(asset('engine-worker.js'), { type: 'module' });
    oplListenWorker.postMessage({ type: 'boot', language: 'en' });
  }
  return oplListenWorker;
}
// A song's .mub made there, with these files: { mub } or { error }.
function mubOf(text, list) {
  const never = endlessFault(text);
  if (never) return Promise.resolve({ error: never });
  const job = oplListenQueue.then(async () => {
    const w = listenWorker(), done = workerReply(w, ['exported']);
    sendFiles(w, list);
    w.postMessage({ type: 'export', id: 1, kind: 'mub', text });
    const m = await done;
    return m.data ? { mub: new Uint8Array(m.data) } : { error: m.error || '?' };
  });
  oplListenQueue = job.catch(() => {});
  return job.catch((err) => ({ error: String(err.message || err) }));
}
function renderListen(make) {
  const job = oplListenQueue.then(async () => {
    const w = listenWorker(), pieces = [];
    const done = workerReply(w, ['renderDone'], (m) => { if (m.type === 'pcm') pieces.push(new Int16Array(m.data)); });
    const what = make();
    if (what.text !== undefined) { sendFiles(w, what.files); w.postMessage({ type: 'renderSong', id: 1, text: what.text, maxSeconds: 20 }); }
    else w.postMessage({ type: 'renderFile', id: 1, data: what.buffer, maxSeconds: 20 });
    const end = await done;
    if (end.error) throw new Error(end.error);
    const pcm = new Int16Array(pieces.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of pieces) { pcm.set(p, at); at += p.length; }
    return { pcm };
  });
  oplListenQueue = job.catch(() => {});
  return job;
}

// ---------- OPL4 wave instruments (#opl4wav lines, docs/OPL4_MML.TXT 3.2) ----------
// The song's package (#opl4wavs, 3.5): { tagged, name, file }.
function packNameIn(text) {
  const m = /^#opl4wavs[ \t]+([^;\n]*)/im.exec(text);
  return m ? m[1].trim().replace(/^"|"$/g, '').split(/[\\/]/).pop() : null;
}
function packFile() {
  const name = packNameIn(code.value);
  return { tagged: name !== null, name: name || '', file: name ? files.get(name.toLowerCase()) : undefined };
}
// What is in a package's bytes, read once (a package is not changed in place). null: not one.
const packsRead = new WeakMap();   // ArrayBuffer -> package | null
function packOf(data) {
  if (!packsRead.has(data)) { let p = null; try { p = readPack(new Uint8Array(data)); } catch { /* the compiler says what is wrong */ } packsRead.set(data, p); }
  return packsRead.get(data);
}
const packNow = () => { const f = packFile().file; return (f && packOf(f.data)) || null; };
// The song's tables (kept while the text stays the same), and a table by its number as the song
// finds it: its own, then the package's.
let tableMemo = { text: null, list: [] };
function songTableList() {
  if (tableMemo.text !== code.value) tableMemo = { text: code.value, list: songTables(lines) };
  return tableMemo.list;
}
const songTable = (kind, n) => songTableList().find((x) => x.kind === kind && x.n === n) || null;
const findTable = (kind, n) => { const own = songTable(kind, n); return own ? own.item : packNow()?.tables.get(kind + n) || null; };
// The tables of a kind a song can take: its own first, then the package's.
function tableList(kind) {
  const own = songTableList().filter((x) => x.kind === kind), have = new Set(own.map((x) => x.n));
  return [...own.map((x) => ({ n: x.n, name: '', song: true, speed: x.item?.speed })), ...[...packNow()?.tables.values() || []].filter((x) => x.kind === kind && !have.has(x.n)).sort((a, b) => a.n - b.n).map((x) => ({ n: x.n, name: x.name, song: false, speed: x.speed }))];
}
const getPack = (n) => { const f = packFile().file; return (f && packOf(f.data)?.instruments.get(n)) || null; };
const wavFile = (name) => { const f = files.get(name.split(/[\\/]/).pop().toLowerCase()); return f ? new Uint8Array(f.data) : null; };
// The instrument of the #opl4wav line under the caret, made from its attached files.
let wavMemo = { key: null, refs: [], value: null };
function wavInstrument(n, tags) {
  const mine = tags.filter((x) => x.n === n && !x.error);
  const refs = [...mine.map((x) => files.get(x.file.split(/[\\/]/).pop().toLowerCase())?.data ?? null), packFile().file?.data ?? null];
  const key = n + '\n' + mine.map((x) => [x.name, x.file, x.volume, x.base, x.lo, x.hi].join(',')).join('\n');
  if (wavMemo.key === key && wavMemo.refs.length === refs.length && wavMemo.refs.every((r, i) => r === refs[i])) return wavMemo.value;
  const getFile = (name) => { const f = files.get(name.split(/[\\/]/).pop().toLowerCase()); return f ? new Uint8Array(f.data) : null; };
  const value = instrumentFromTags(tags, n, getFile, { getPack, perRange: true });
  wavMemo = { key, refs, value };
  return value;
}
function wavPreviewAt(row) {
  if (!/^#opl4wav\b/i.test(lines[row - 1] || '')) return null;
  const tags = wavTags(code.value);
  const tag = tags.find((x) => x.line === row);
  if (!tag) return null;
  return { tag, made: tag.error ? null : wavInstrument(tag.n, tags) };
}
// What the row under the caret takes there, as a function that shows it in the box; null: nothing.
const OPL4_KIND = /^[ \t]*(WAV|OP3)(?:[A-X][0-9]*)+(?=[ \t;]|$)/;
function pickPreviewAt(row, col) {
  const line = lines[row - 1] || '', head = OPL4_KIND.exec(line);
  const from = (name) => [name ? t('packFrom', packFile().name) : t('packFromSong'), name?.trim()].filter(Boolean).join(' · ');
  if (head || /^#opl4wav(?![A-Za-z0-9_])/i.test(line) || /^#[ \t]*\*/.test(line)) {
    const p = pickAt(line, col), own = p && songTable(p.kind, p.n), x = p && !own && packNow()?.tables.get(p.kind + p.n);
    if (own) return (box) => { box.classList.add('tbl'); showTablePreview(box, own.def, { row, col: p.from, from: from(null), edit: () => openTableEditor(own.def) }); };
    const d = x && tableDef(x);
    if (d) return (box) => { box.classList.add('tbl'); showTablePreview(box, d, { row, col: p.from, from: from(x.name || ' '), edit: () => openPackTable(p.kind, p.n, row) }); };
  }
  if (!head) return null;
  if (head[1] === 'OP3') {
    const p = op3Voices([line]).picks.find((x) => x.at - 1 <= col && col <= x.end);
    if (!p) return null;
    const own = songVoice(p.n);
    if (own) return (box) => showOplPreview(box, own, { row, col: p.from, from: from(null), edit: () => openOplEditor(own) });
    if (packFile().name) {
      const x = packNow()?.voices.get(p.n), voice = x && voiceDef(x);
      return voice ? (box) => showOplPreview(box, { n: p.n, line: row, endLine: row, voice }, { row, col: p.from, from: t('packFrom', packFile().name), edit: () => openPackVoice(p.n, row) }) : null;
    }
    for (let r = 1; r <= lines.length; r++) {
      const d = op3FileAt(r), hit = d?.list.find((y) => y.n === p.n);
      if (hit) return (box) => showOplPreview(box, { n: p.n, line: row, endLine: row, voice: hit.voice }, { row, col: p.from, from: t('packFrom', d.file), edit: () => openOplEditor({ line: row, n: hit.n, voice: hit.voice }, { file: d.file, fui: d.fui, n: hit.n }) });
    }
    return null;
  }
  const body = line.replace(/;.*$/, '').replace(/"[^"]*"/g, (x) => ' '.repeat(x.length));
  for (const m of body.matchAll(/@[ \t]*(\d+)/g)) {
    if (m.index > col || col > m.index + m[0].length) continue;
    const n = +m[1], tags = wavTags(code.value), mine = tags.filter((x) => x.n === n);
    if (!mine.length && !getPack(n)) return null;
    if (mine.some((x) => x.error)) return null;
    const made = wavInstrument(n, tags), commands = [oneLine(made.inst.commands), keptBlock(mine).slice(1, -1)].filter(Boolean).join(' ');
    return (box) => showWavPreview(box, { tag: mine[0] || { n, line: row, file: '', volume: 100 }, made }, { row, col: m.index, from: mine.length ? from(null) : t('packFrom', packFile().name), commands });
  }
  return null;
}
// The #opl3voice line of a song with a package, when its file is not there: only that it is not used.
function unusedVoicesAt(row) {
  const pack = packFile().name;
  if (!pack || !/^#opl3voice(?![A-Za-z0-9_])/i.test(lines[row - 1] || '')) return null;
  return (box) => {
    box.classList.remove('fm');
    box.classList.add('note');
    box.querySelector('.wave-head').innerHTML = '<b>#opl3voice</b>';
    box.querySelector('.wave-note').textContent = t('op3Unused', pack);
    box.hidden = false;
    placeWave(box, row, row, 0);
  };
}
// The voices of a #opl3voice file into the package, each under its own number, and then the line,
// which the song does not use, out of the text when you say so.
function voicesToPack(d) {
  const other = [];
  let put = 0, same = 0;
  try {
    changePack('opl', (pack) => {
      for (const { n, voice } of d.list) {
        const have = pack.voices.get(n), had = have && voiceDef(have);
        if (!have) { pack.voices.set(n, voiceItem(n, voice)); put++; }
        else if (had && oplVoiceKey(had) === oplVoiceKey(voice)) same++;
        else other.push(`@${n}`);
      }
      return put > 0;
    });
  } catch (err) { setStatus(String(err.message || err), true); return; }
  setStatus([t('op3Moved', put, same, packFile().name), other.length ? t('op3Clash', other.join(' ')) : ''].filter(Boolean).join(' · '), other.length > 0);
  if (!other.length && confirm(t('op3RemoveLine'))) replaceRows(d.line, d.line, null);
  updateWave();
}
// "Save .fui" beside a preview's Edit: the instrument of the line under the caret as a Furnace
// instrument file, without opening its editor (the editors' own Save .fui writes the same file).
function fuiButton(tip, make, off = false) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'btn small wave-edit'; b.textContent = t('fuiSave'); b.title = tip; b.disabled = off;
  b.addEventListener('pointerdown', (e) => e.preventDefault());
  b.addEventListener('mousedown', (e) => e.preventDefault());
  b.addEventListener('click', () => {
    try {
      const { name, bytes } = make();
      const file = name.replace(/[\\/:*?"<>|]/g, '_') + '.fui';
      download(file, bytes, 'application/octet-stream');
      setStatus(t('fuiSaved', file, bytes.length));
    } catch (e) { setStatus(t('exportFailed') + (e.message || e), true); }
  });
  return b;
}
// at: as for a table, for an instrument shown where a WAV row takes it.
function showWavPreview(box, d, at = null) {
  box.classList.remove('fm');
  const head = box.querySelector('.wave-head');
  head.innerHTML = '<b></b><span></span>';
  head.querySelector('b').textContent = Number.isFinite(d.tag.n) ? `@${d.tag.n}` : '#opl4wav';
  const notes = [];
  let samples = [];
  if (d.tag.error) notes.push(t('wavLineBad')[d.tag.error]);
  else {
    const { inst, volume, missing, bad } = d.made;
    samples = inst.samples;
    head.querySelector('span').textContent = t('wavInfo', samples.length, inst.name, inst.map?.some((r) => r.volume !== undefined) ? d.tag.volume : volume) + (at ? ` · ${at.from}` : '');
    if (at?.commands) notes.push(t('packCommands', `{${at.commands}}`));
    if (missing.length) notes.push(t('wavMissing', missing.join(', ')));
    if (bad.length) notes.push(t('wavBadFile', bad.join(', ')));
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'btn small wave-edit';
    edit.textContent = t('waveEdit');
    edit.title = t('wavEditTip');
    edit.addEventListener('pointerdown', (e) => e.preventDefault());
    edit.addEventListener('mousedown', (e) => e.preventDefault());
    const wrong = at ? '' : notes.join(' ');
    edit.addEventListener('click', () => openWavEditor(d.tag.n, wrong, at?.row));
    // (as the wave editor's Save .fui: the samples as the chip takes them)
    head.prepend(edit, fuiButton(t('wavFuiTip'), () => ({ name: inst.name || `opl4wav_${d.tag.n}`, bytes: writeWaveFui(waveForChip(quieterRanges(inst).inst)) }), !samples.length || missing.length > 0 || bad.length > 0));
  }
  box.querySelector('.wave-note').textContent = notes.join(' ');
  box.hidden = false;
  // The line's own wav (or the instrument's first sample, for a .fui).
  const base = d.tag.file.split(/[\\/]/).pop().replace(/\.[^.]*$/, '');
  drawWavSample(box.querySelector('canvas'), samples.find((s) => s.name === base) || samples[0]);
  if (at) placeWave(box, at.row, at.row, at.col); else placeWave(box, d.tag.line, d.tag.line, 0);
}
function drawWavSample(canvas, s) {
  const dpr = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = cssColor('--code-bg'); g.fillRect(0, 0, w, h);
  g.strokeStyle = cssColor('--line'); g.beginPath(); g.moveTo(0, h / 2 + .5); g.lineTo(w, h / 2 + .5); g.stroke();
  if (!s?.data.length) return;
  const n = s.data.length, X = (i) => (i / n) * w;
  if (s.loopStart >= 0) { g.fillStyle = cssColor('--accent', 0.16); g.fillRect(X(s.loopStart), 0, X(s.loopEnd) - X(s.loopStart), h); }
  g.fillStyle = cssColor('--accent2');
  for (let x = 0; x < w; x++) {
    const a = Math.floor((x / w) * n), b = Math.max(a + 1, Math.floor(((x + 1) / w) * n));
    let lo = 0, hi = 0;
    for (let i = a; i < b && i < n; i++) { const v = s.data[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    const y0 = h / 2 - (hi / 32768) * (h / 2 - 1), y1 = h / 2 - (lo / 32768) * (h / 2 - 1);
    g.fillRect(x, y0, 1, Math.max(1, y1 - y0));
  }
}
function openWavEditor(n, message, row = 0) {
  const tags = wavTags(code.value);
  const first = tags.find((x) => x.n === n && !x.error);
  if (!first) { if (getPack(n)) bankEditPack(n, row); return; }
  const made = wavInstrument(n, tags);
  // (a line that names an instrument of the package: the package's is edited)
  if (made.pack !== null) { bankEditPack(made.pack, row || first.line); return; }
  startEdit({ row: first.line }, false);
  waveEdit.wav = { n };
  // (its {commands}, as the line has them)
  wavEditor.open({ n, inst: { ...made.inst, commands: keptBlock(tags.filter((x) => x.n === n)).slice(1, -1) }, volume: made.volume, message });
  $('wavEditor').querySelector('.we-bar button')?.focus?.();
}
// The instrument becomes a .fui file of the song (attached), and the number's #opl4wav
// lines become one line naming it.
// The .fui an edited instrument of number n is written to: another number's file of that name stays.
function editedFile(file, n) {
  const others = new Set(wavTags(code.value).filter((x) => x.n !== n).map((x) => x.file.split(/[\\/]/).pop().toLowerCase()));
  return others.has(file.toLowerCase()) ? file.replace(/\.fui$/i, `_${n}.fui`) : file;
}
function writeWavInstrument({ inst, volume }) {
  if (waveEdit?.pack !== undefined) return bankWritePack(waveEdit.pack, { ...inst, volume });
  const n = waveEdit?.wav?.n;
  if (!n) return;
  const tags = wavTags(code.value).filter((x) => x.n === n && !x.error);
  if (!tags.length) return;
  // (one .fui; a line and a .wav for each range when the ranges have volumes of their own)
  const keep = tags.length === 1 && /\.fui$/i.test(tags[0].file) ? tags[0].file.split(/[\\/]/).pop() : '';
  const made = instrumentLines(n, { ...inst, volume }, (ext, bytes, sample) => (sample ? waveFileName(n, sample.name || inst.name, ext, bytes) : editedFile(keep || `${fileSafe(inst.name) || `opl4wav${n}`}.fui`, n)), { block: oneLine(inst.commands) ? `{${oneLine(inst.commands)}}` : '', fui: true });
  for (const f of made.files) attach(f.name, f.bytes.slice().buffer);
  wavMemo = { key: null, refs: [], value: null };
  const first = tags[0].line, last = tags.at(-1).line;
  const drop = new Set(tags.slice(1).map((x) => x.line));
  const comment = /;.*$/.exec(lines[first - 1])?.[0];
  const put = [];
  for (let r = first; r <= last; r++) {
    if (r === first) put.push(made.lines[0] + (comment ? ' ' + comment : ''), ...made.lines.slice(1));
    else if (!drop.has(r)) put.push(lines[r - 1]);
  }
  const starts = [0];
  for (let i = 0; i < lines.length; i++) starts.push(starts[i] + lines[i].length + 1);
  const from = starts[first - 1], to = starts[last - 1] + lines[last - 1].length;
  const text = put.join('\n');
  if (code.value.slice(from, to) !== text) {
    writeText(text, from, to);
  }
  waveEdit.row = first;
  scheduleCheck();
}

function updateBytes() { $('bytes').textContent = t('bytes', new Blob([code.value]).size); }

// `kind` ('err' / 'warn') also marks the row with a red or yellow line, as when a
// compiler message is clicked; the line stays until the text is edited.
function goToRow(row, col = 1, kind = null) {
  if (viewMode === 'channels') setView('editor');
  pickedMark = kind ? { row, kind } : null;
  document.querySelectorAll('#messages li.picked').forEach((li) => li.classList.remove('picked'));
  const code = pane.visible ? pane.code : panes[0].code;
  const lines = code.value.split('\n');
  let pos = 0;
  for (let i = 0; i < row - 1 && i < lines.length; i++) pos += lines[i].length + 1;
  pos += Math.max(0, Math.min((col || 1) - 1, (lines[row - 1] || '').length));
  code.focus();
  code.setSelectionRange(pos, pos);
  const lh = parseFloat(getComputedStyle(code).lineHeight) || 20;
  code.scrollTop = Math.max(0, (row - 1) * lh - code.clientHeight / 3);
  updateCursor();
  renderMarks();
}

let saveTimer = 0, scanTimer = 0;
function onInput(p, e) {
  // Keep the other pane's text, caret and scroll position as they were.
  for (const o of panes) {
    if (o === p || !o.visible || o.code.value === p.code.value) continue;   // a hidden pane catches up in setSplit
    const { scrollTop, scrollLeft, selectionStart, selectionEnd } = o.code;
    o.code.value = p.code.value;
    o.code.setSelectionRange(selectionStart, selectionEnd);
    o.code.scrollTop = scrollTop;
    o.code.scrollLeft = scrollLeft;
  }
  lines = code.value.split('\n');
  scheduleHighlight();
  scheduleCheck();
  updateWave();
  if (!suppressSuggest) {
    if (suggest.open) refreshSuggest(false);
    else if (e.inputType === 'insertText' && /^[A-Za-z@*#]$/.test(e.data || '')) refreshSuggest(false);
  }
  tips?.typed();
  traceStale = true;
  clearTrace();
  if (pickedMark) { pickedMark = null; document.querySelectorAll('#messages li.picked').forEach((li) => li.classList.remove('picked')); }
  holdFollow(p);
  renderGutter();
  updateBytes();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { store.set(STORE_SOURCE, code.value); saveSong(); }, 400);
  clearTimeout(scanTimer);
  scanTimer = setTimeout(renderFiles, 400);
  if (current !== 'mine') { current = 'mine'; $('examples').value = 'mine'; }
}
for (const p of panes) {
  p.code.addEventListener('input', (e) => onInput(p, e));
  p.code.addEventListener('scroll', () => {
    renderMarks();
    traceDirty = true;
    p.highlighter.scroll(p.code.scrollLeft, p.code.scrollTop);
    if (p === pane) { closeSuggest(); updateWave(); }
  });
  ['wheel', 'keydown', 'pointerdown'].forEach((ev) => p.code.addEventListener(ev, () => holdFollow(p)));
  ['keyup', 'click', 'select'].forEach((ev) => p.code.addEventListener(ev, updateCursor));
  p.code.addEventListener('focus', () => {
    if (pane !== p) closeSuggest();
    pane = p;
    for (const o of panes) o.root.classList.toggle('focused', o === p && !panes[1].root.hidden);
    updateCursor();
  });
}
// Don't lose the last keystrokes to the autosave delay when the tab closes.
const saveSong = () => store.set(STORE_SONG, JSON.stringify({ name: sourceName, current, place: songPlace?.repo || null }));
const flushSave = () => { clearTimeout(saveTimer); store.set(STORE_SOURCE, code.value); saveSong(); };
window.addEventListener('pagehide', flushSave);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushSave(); });
window.addEventListener('resize', renderMarks);

function setSource(text) {
  // The textarea turns CRLF into LF; the line list must match it, or a CRLF file's lines
  // all end in \r until the first edit (and voice definitions are not recognised).
  text = text.replace(/\r\n?/g, '\n');
  loadedText = text;
  // The text is what Play plays now, not a .mub / .vgm opened before it (a playlist that
  // went from a .mub to a MUC): the channel view that file opened goes back to the editor.
  if (openFile) {
    openFile = null;
    playingName = '';
    fileNotes = null;
    if (autoChannels && viewMode === 'channels') setView('editor');
  }
  if (waveEdit) { waveEdit = null; pcmEditor.close(); waveEditor.close(); fmEditor.close(); oplEditor.close(); wavEditor.close(); tableEditor.close(); stepsEditor.close(); macroEditor.close(); $('panes').hidden = false; }
  for (const p of panes) {
    p.code.value = text;
    p.code.scrollTop = 0;
    p.code.scrollLeft = 0;
    p.highlighter.scroll(0, 0);
  }
  lines = text.split('\n');
  macroSheet.reset();
  scheduleSheet();
  renderHighlight();
  markSpots = [];
  scheduleCheck();
  scheduleTracker();
  markRows = new Map();
  // The last song's messages and the line picked from them point into the old text:
  // gone until the new text is checked.
  pickedMark = null;
  lastResult = null;
  $('messages').innerHTML = '';
  $('msgCount').textContent = '';
  $('msgCount').className = 'count';
  tellMessagesOf();
  renderGutter();
  updateBytes();
  updateCursor();
  store.set(STORE_SOURCE, text);
  renderFiles();
}

// ---------- messages ----------
let lastResult = null;
// English "[row:4 column:13]" / "row:4 col:13", Japanese "[行:4 桁:13]" / "row:4 col:13".
const POS = /(?:row|行):\s*(-?\d+)\s*(?:col(?:umn)?|桁):\s*(-?\d+)/i;

function messagePosition(m) {
  if (m.row > 0) return { row: m.row, col: m.col };
  const p = POS.exec(m.text);
  return p && +p[1] > 0 ? { row: +p[1], col: +p[2] } : null;
}

// Compiler messages plus the page's own warnings about parts that cannot sound.
function withSilenceWarnings(result) {
  const extra = silentParts(code.value).flatMap((s) => s.missing.map((what) => ({
    row: s.row, col: s.col, code: what === 'env' ? 'PG01' : 'PG02',
    text: t(what === 'env' ? 'silentEnv' : 'silentVol', s.part),
  })));
  // Files the song names that are not attached.
  for (const m of missingFileRefs()) extra.push({ row: m.row, col: 0, code: 'PG03', text: t('missingFile_' + m.tag, m.file, m.n), missingFile: m.file });
  for (const m of shortMorphs(code.value)) extra.push({ row: m.row, col: m.col, code: 'PG04', text: t('shortMorph', m.wave, m.have) });
  for (const m of numberless(code.value)) if (!m.endless) extra.push(m.cmd === '{' ? { row: m.row, col: m.col, code: 'PG06', text: t('macroOpen') }
    : m.cmd === '#' ? { row: m.row, col: m.col, code: 'PG07', text: t('sharpLost', m.lost) }
    : { row: m.row, col: m.col, code: 'PG05', text: t(m.end ? 'numberlessEnd' : m.lost ? 'numberless' : 'numberlessKept', m.cmd, m.last, m.lost) });
  for (const m of replacedMacros(code.value.split('\n'))) extra.push({ row: m.row, col: m.col, code: 'PG08', text: t('macroTwice', m.n, m.used) });
  return extra.length ? { ...result, warnings: [...result.warnings, ...extra] } : result;
}
// The macros a song's rows go round in: ' (*1 → *2 → *1)', or ''.
const circleText = (text) => { const ids = new MacroMap(text.split('\n')).circle(); return ids ? ` (${ids.map((x) => `*${x}`).join(' → ')})` : ''; };
// A song whose macro the compiler never comes back from: it reads the row of the call again and again, for half a minute,
// until its runtime ends. Such a song is not given to an engine: its error (as the compiler's are), or null.
function endlessError(text) {
  const m = endlessMacro(text.split('\x1a')[0]);
  return m && { row: m.row, col: m.col, code: 'PG06', text: m.cmd === '*' ? t('endlessSelf', m.endless) + circleText(text) : m.cmd === '{' ? t('endlessOpen', m.endless) : m.cmd === '#' ? t('endlessSharp', m.endless) : t('endlessO', m.cmd, m.last, m.endless) };
}
const endlessFault = (text) => { const m = endlessError(text); return m && `[row:${m.row} column:${m.col}] ${m.text}`; };
// What the engine is asked about a text (check, compile, export): answered here when it is such a song.
function askEngine(m) {
  const error = endlessError(m.text);
  if (!error) { engineText = m.text; worker.postMessage(m); }
  else if (m.type === 'export') onEngineMessage({ type: 'exported', id: m.id, kind: m.kind, error: endlessFault(m.text) }, 'muc');
  else onEngineMessage({ type: m.type === 'check' ? 'checked' : 'compiled', id: m.id, result: { ok: false, errors: [error], warnings: [], locatedRow: 0 } }, 'muc');
}
// Attached under its name, or under the 8.3 name MSX-DOS (and the engine) reads it as.
function isAttached(name) {
  const base = name.split(/[\\/]/).pop();
  return files.has(base.toLowerCase()) || (!!shortName83(base) && files.has(shortName83(base).toLowerCase()));
}
function missingFileRefs() {
  const out = [];
  lines.forEach((line, i) => {
    let m = /^#(voice|pcm|sccvoice)[ \t]+([^\s;]+)/i.exec(line);
    if (m) {
      const file = m[2].replace(/^"|"$/g, '');
      if (!isAttached(file)) out.push({ row: i + 1, tag: m[1].toLowerCase(), file });
      return;
    }
    // a #pcm without a name: MUCOMPCM.BIN
    if (/^#pcm[ \t]*(;.*)?$/i.test(line)) {
      if (!isAttached('MUCOMPCM.BIN')) out.push({ row: i + 1, tag: 'pcm', file: 'MUCOMPCM.BIN' });
      return;
    }
    if (/^#@pcm[ \t]/i.test(line)) {
      const d = mucPcms(line)[0];
      if (d?.file && !isAttached(d.file)) out.push({ row: i + 1, tag: 'atpcm', file: d.file, n: d.n });
    }
  });
  return out;
}

const NOT_THERE = /^#\S+: the file '(.*)' is not there\.$/;   // (an OPL4 MML song's file: an error)
function renderMessages(result) {
  result = withSilenceWarnings(result);
  const list = $('messages');
  list.innerHTML = '';
  markRows = new Map();
  markSpots = [];
  const counts = $('msgCount');
  counts.textContent = result.errors.length || result.warnings.length
    ? t('counts', result.errors.length, result.warnings.length) : '';
  counts.className = 'count' + (result.errors.length ? ' err' : result.warnings.length ? ' warn' : '');

  // Each message: severity, code, where, the source line with a caret, the compiler's
  // own words, then what it means and how to fix it.
  const add = (m, kind, index) => {
    const li = document.createElement('li');
    li.className = kind;
    let pos = messagePosition(m);
    let located = false;
    if (!pos && kind === 'err' && index === 0 && result.locatedRow > 0) { pos = { row: result.locatedRow, col: 0 }; located = true; }
    if (!pos && m.code === 'E0519') {
      const row = lines.findIndex((l) => /^#voice\b/i.test(l)) + 1;
      if (row > 0) pos = { row, col: 0 };
    }
    if (!pos) {
      // Voice messages name the voice number but no line: point at the voice.
      const voice = /instrument number:\s*(\d+)|FM音色番号\s*(\d+)/i.exec(m.text);
      if (voice) { pos = voiceRow(Number(voice[1] ?? voice[2])); located = !!pos; }
    }
    const text = m.text.replace(/^\[(?:row|行):\s*-?\d+\s*(?:column|桁):\s*-?\d+\]\s*/i, '');
    const info = explain({ ...m, text }, lang, kind !== 'err');
    const head = document.createElement('div');
    head.className = 'm-head';
    head.innerHTML = '<span class="badge"></span><code></code><span class="where"></span>';
    head.querySelector('.badge').textContent = t(kind === 'err' ? 'error' : 'warning');
    head.querySelector('code').textContent = m.code || '';
    if (pos) {
      const line = lines[pos.row - 1] ?? '';
      const part = /^((?:MSX)?[A-K][A-K0-9]*|SCC(?:[A-E][0-9]?)+)[ \t]/.exec(line);
      head.querySelector('.where').textContent = t('where', pos.row, pos.col, part ? part[1] : '', located);
      li.dataset.row = pos.row;
      li.addEventListener('click', () => { goToRow(pos.row, pos.col || 1, kind); li.classList.add('picked'); });
      if (pickedMark && pickedMark.row === pos.row && pickedMark.kind === kind) li.classList.add('picked');
      if (kind === 'err' || !markRows.has(pos.row)) markRows.set(pos.row, kind);
      if (pos.col > 0) markSpots.push({ row: pos.row, col: pos.col, kind });
    }
    li.appendChild(head);
    const original = document.createElement('p');
    original.className = 'm-text';
    original.textContent = readableText(text) + (tooDeep({ ...m, text }) ? circleText(code.value) : '');
    li.appendChild(original);
    if (pos) {
      const line = lines[pos.row - 1] ?? '';
      const src = document.createElement('pre');
      src.className = 'm-src';
      const shown = expandTabs(line);
      const caret = pos.col > 0 ? expandTabs(line.slice(0, pos.col - 1)).length : -1;
      // Long lines: keep the part around the caret in view.
      const from = caret > 48 ? caret - 40 : 0;
      const gutterText = `${pos.row} │ `;
      src.textContent = gutterText + (from ? '…' : '') + shown.slice(from, from + 72) +
        (caret >= 0 ? '\n' + ' '.repeat(gutterText.length + (from ? 1 : 0) + caret - from) + '^' : '');
      li.appendChild(src);
    }
    for (const [label, body] of [['what', info.what], ['fix', info.fix], ['form', info.form]]) {
      if (!body) continue;
      const p = document.createElement('p');
      p.className = 'm-' + label;
      p.innerHTML = '<b></b> <span></span>';
      p.querySelector('b').textContent = t(label + 'Label');
      p.querySelector('span').textContent = body;
      li.appendChild(p);
    }
    const absent = m.missingFile || NOT_THERE.exec(text)?.[1];
    if (absent) {
      // What to do about it, right here.
      const actions = document.createElement('div');
      actions.className = 'm-actions';
      actions.innerHTML = '<button type="button" class="btn small" data-a="attach"></button><button type="button" class="btn small" data-a="folder"></button>';
      const [attachBtn, folderBtn] = actions.querySelectorAll('button');
      attachBtn.textContent = t('missingAttach');
      attachBtn.title = t('missingAttachTip', absent);
      folderBtn.textContent = t('missingFolder');
      folderBtn.title = t('missingFolderTip', absent);
      attachBtn.addEventListener('click', (ev) => { ev.stopPropagation(); $('filesInput').click(); });
      folderBtn.addEventListener('click', (ev) => { ev.stopPropagation(); findMissingInFolder(); });
      li.appendChild(actions);
    }
    list.appendChild(li);
  };
  result.errors.forEach((m, i) => add(m, 'err', i));
  result.warnings.forEach((m, i) => add(m, 'warn', i));
  if (!result.errors.length && !result.warnings.length && !result.opl4) {
    const li = document.createElement('li');
    li.className = 'ok';
    li.textContent = t('noMessages');
    list.appendChild(li);
  }
  // An OPL4 MML song: what the compiler made of it (the stream, the load on an MSX, the FM mix, the echo rows).
  if (result.opl4 && !result.errors.length) {
    const f = result.opl4;
    for (const text of [t('opl4Stream', f), ...(f.silentEnd ? [t('opl4SilentEnd', f)] : []), t('opl4Load', f), ...(f.fmMix >= 0 ? [t('opl4Mix', f)] : []), ...(f.adpcm ? [t('opl4Adpcm', f)] : []), ...f.echoes.map((e) => t('opl4Echo', e)), ...(f.inPlace || []).map((x) => t('opl4InPlace', x))]) {
      const li = document.createElement('li');
      li.className = 'ok opl4-fact';
      li.textContent = text;
      list.appendChild(li);
    }
  }
  tellMessagesOf();
  renderGutter();
}
// While a file is open, the messages are still those of the song in the editor: said above them.
function tellMessagesOf() {
  const other = !!playingName && !!openFile && !!$('messages').children.length;
  $('messagesOf').hidden = !other;
  $('messagesOf').textContent = other ? t('messagesOf', sourceName, playingName) : '';
}
// Where voice `n` is defined in the song (a line starting with spaces and @n), else the
// first part line that selects it.
function voiceRow(n) {
  const code = (line) => line.replace(/;.*$/, '');
  const at = new RegExp(`@%?${n}(?!\\d)`);
  let i = lines.findIndex((l) => new RegExp(`^\\s+@%?${n}(?!\\d)`).test(code(l)));
  if (i < 0) i = lines.findIndex((l) => /^(?:(?:MSX)?[A-K][A-K0-9]*|SCC(?:[A-E][0-9]?)+)[ \t]/.test(l) && at.test(code(l)));
  if (i < 0) return null;
  const col = code(lines[i]).search(at);
  return { row: i + 1, col: col + 1 };
}


// ---------- attached files ----------
const files = new Map();   // lower-case name -> { name, data:ArrayBuffer }

const BARE_PCM = /^#pcm[ \t]*(;.*)?$/im;
// all: also those the song names and does not use (the #opl3voice files of a song with a package).
function referencedFiles(text = code.value, all = false) {
  const names = [];
  const re = /^#(voice|pcm|sccvoice)[ \t]+([^\s;]+)/gim;
  let m;
  while ((m = re.exec(text))) names.push(m[2].replace(/^"|"$/g, ''));
  // MucoMSX (MDPlayer4Mac 0.3.2): a #pcm tag without a name means MUCOMPCM.BIN.
  if (BARE_PCM.test(text) && !/^#pcm[ \t]+[^\s;]/im.test(text)) names.push('MUCOMPCM.BIN');
  for (const d of mucPcms(text)) if (d.file) names.push(d.file);
  // OPL4 (docs/OPL4_MML.TXT 3.1, 3.2): #opl3voice [n,] file and the file of each #opl4wav line
  const op3 = /^#opl3voice[ \t]+([^;\n]+)/gim;
  if (all || !packNameIn(text)) while ((m = op3.exec(text))) { const f = m[1].split(',').pop().trim().replace(/^"|"$/g, ''); if (f) names.push(f); }
  for (const w of wavTags(text)) if (w.file && w.pack === undefined && !isNoiseName(w.file)) names.push(w.file);
  const packs = /^#opl4wavs[ \t]+([^;\n]+)/gim;
  while ((m = packs.exec(text))) { const f = m[1].trim().replace(/^"|"$/g, ''); if (f) names.push(f); }
  return names;
}

// A kept record holds at most 127 MB of plain bytes (Chrome), a Blob in it any size: a big file (a
// package of OPL4 waves can be 134 MB) goes in as one.
const toKeep = (f) => (f.data.byteLength > 32 << 20 ? { ...f, data: new Blob([f.data]) } : f);
const fromKept = async (f) => (f?.data instanceof Blob ? { ...f, data: await f.data.arrayBuffer() } : f);
// Attached files are also kept in the browser (IndexedDB), so a song restored on the next
// visit comes back with its voice / PCM files and plays as before.
const fileStore = (() => {
  let db = null;
  const open = () => (db ||= new Promise((resolve, reject) => {
    const r = indexedDB.open('mucplayground', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }));
  const run = async (mode, op) => {
    const store = (await open()).transaction('files', mode).objectStore('files');
    return new Promise((resolve, reject) => {
      const req = op(store);
      store.transaction.oncomplete = () => resolve(req.result);
      store.transaction.onerror = store.transaction.onabort = () => reject(store.transaction.error);
    });
  };
  // Storage can be unavailable (private windows, blocked site data): then files just aren't kept.
  return {
    put: (key, value) => run('readwrite', (s) => s.put(toKeep(value), key)).catch(() => {}),
    delete: (key) => run('readwrite', (s) => s.delete(key)).catch(() => {}),
    clear: () => run('readwrite', (s) => s.clear()).catch(() => {}),
    all: () => run('readonly', (s) => s.getAll()).then((list) => Promise.all(list.map(fromKept))).catch(() => []),
  };
})();
let fileGeneration = 0;   // bumps when the attached set is replaced, so a late restore stands down

// origin: the file's path in the repository when it was fetched from there (a share link
// then names the path instead of carrying the bytes).
function attach(name, data, keep = true, origin = null) {
  const base = name.split(/[\\/]/).pop();
  files.set(base.toLowerCase(), { name: base, data, origin });
  if (packSaved.delete(base.toLowerCase())) markPacks();
  unwanted.delete(base.toLowerCase());
  worker.postMessage({ type: 'setFile', name: base, data: data.slice(0) });
  if (keep) fileStore.put(base.toLowerCase(), { name: base, data: data.slice(0), origin });
  renderFiles();
}

function detach(key) {
  const f = files.get(key);
  if (!f) return;
  files.delete(key);
  if (packSaved.delete(key)) markPacks();
  worker.postMessage({ type: 'removeFile', name: f.name });
  fileStore.delete(key);
  renderFiles();
}

function clearFiles() {
  fileGeneration++;
  files.clear();
  if (packSaved.size) { packSaved.clear(); markPacks(); }
  if (bankReady) for (const f of Object.values(bank.files)) f.place = undefined;   // (its Undo was the song's before)
  songPlace = null;
  unwanted.clear();
  worker.postMessage({ type: 'clearFiles' });
  fileStore.clear();
  renderFiles();
}

// Files a restored song names but that were not kept (for example from before files were
// saved): fetched from the song's Samples folder, or, if exactly one file in Samples has
// that name, from there.
async function recoverMissingFiles() {
  const missing = referencedFiles().filter((n) => !files.has(n.toLowerCase().split(/[\\/]/).pop()));
  if (!missing.length) return;
  const generation = fileGeneration;
  const dir = songPlace?.repo || null;
  // (a song of a folder on this computer: from there, when it may be read without asking)
  if (!dir && (await attachFromKnownFolder(sourceName, () => generation === fileGeneration)).length) scheduleCheck();
  if (generation !== fileGeneration || !missingFiles().length) return;
  const tree = await readSampleTree(false);
  const found = [];
  for (const ref of missing) {
    if (isAttached(ref)) continue;
    const base = ref.split(/[\\/]/).pop().toLowerCase();
    const named = tree.files.filter((f) => f.slice(f.lastIndexOf('/') + 1).toLowerCase() === base);
    const paths = [];
    if (dir) paths.push(tree.files.find((f) => f.toLowerCase() === (dir + ref).toLowerCase()) || dir + ref);
    if (named.length === 1) paths.push(named[0]);
    for (const path of paths) {
      try {
        const data = await fetchRepoFile(path);
        if (generation !== fileGeneration) return;
        if (isAttached(ref)) break;
        attach(ref, data, true, path);
        found.push(ref);
        break;
      } catch { /* try the next place */ }
    }
  }
  if (found.length) { setStatus(t('recovered', found.join(', '))); scheduleCheck(); }
}

function renderFiles() {
  if (bankReady) scheduleBank();
  const list = $('files');
  list.innerHTML = '';
  const shown = new Set();
  for (const [key, f] of files) {
    shown.add(key);
    const li = document.createElement('li');
    li.innerHTML = '<span class="name"></span><span class="size"></span><button type="button">×</button>';
    li.querySelector('.name').textContent = f.name;
    li.querySelector('.size').textContent = t('bytes', f.data.byteLength);
    const b = li.querySelector('button');
    b.title = t('remove');
    b.setAttribute('aria-label', `${t('remove')} ${f.name}`);
    b.addEventListener('click', async () => {
      if (!(await guardPackFiles([f.name], 'packDropText')) || files.get(key) !== f) return;
      dropEditOf(f.name);
      bank.forget(f.name);
      detach(key);
      unwanted.add(key);
      scheduleCheck();
    });
    list.appendChild(li);
  }
  const named = referencedFiles();
  for (const key of unwanted) if (!named.some((n) => n.split(/[\\/]/).pop().toLowerCase() === key)) unwanted.delete(key);
  for (const name of named) {
    // (there under the 8.3 name the engine reads it as: not missing)
    if (shown.has(name.toLowerCase()) || isAttached(name)) continue;
    shown.add(name.toLowerCase());
    const li = document.createElement('li');
    li.className = 'missing';
    li.innerHTML = '<span class="name"></span><span class="size"></span>';
    li.querySelector('.name').textContent = name;
    li.querySelector('.size').textContent = t('missing');
    list.appendChild(li);
  }
}

$('addFiles').addEventListener('click', () => $('filesInput').click());
$('filesInput').addEventListener('change', async (e) => {
  const picked = [];
  for (const f of e.target.files) picked.push({ name: f.name, data: await f.arrayBuffer() });
  e.target.value = '';
  if (!(await guardPackFiles(picked))) return;
  for (const f of picked) attachGiven(f);
  scheduleCheck();
  if (playingName && openFile?.lack && isAttached(openFile.lack.name)) replayFile();
});

// ---------- songs from a folder on this computer ----------
// Folder… (or a folder dropped on the page) lists the folder's songs; opening one attaches
// the files it names (#voice, #sccvoice, #pcm, #@pcm, and voice.dat / mucompcm.bin /
// SCCVOICE.DAT next to it when it names none), found by name, whatever their case.
let currentFolder = null;     // the folder last opened (this visit)
// Where the song in the editor came from: { repo: 'Samples/…/' } (a folder of the repository), or
// { folder, path } (a folder on this computer, and the song in it); null when that is not known.
// Editing the song does not change it: a file it names from then on is looked for there as well.
let songPlace = null;
const unwanted = new Set();   // files taken off the list with × (lower case): while the song goes on naming them, only Play and a save fetch them again
// (No PCM default: since MDPlayer4Mac 0.3.2, as in MucoMSX, the compiler opens a PCM file
// only for a #pcm tag, MUCOMPCM.BIN for one without a name.)
const DEFAULT_FILES = [['voice', 'voice.dat'], ['sccvoice', 'SCCVOICE.DAT']];

// The attached file the engine reads for a name the song gives: the one of that name, else
// the one named as MSX-DOS reads it, 8.3 (QUARTET01.DAT: QUARTET0.DAT). (Interop.cs Open.)
function attachedFor(ref) {
  const base = ref.split(/[\\/]/).pop(), short = /^mucompcm_/i.test(base) ? null : shortName83(base);
  return files.get(base.toLowerCase()) || (short && files.get(short.toLowerCase())) || null;
}
// The default files a song reads without naming them (no #voice: voice.dat …).
const defaultRefs = (text = code.value) => DEFAULT_FILES.filter(([tag]) => !new RegExp(`^#${tag}[ \\t]`, 'im').test(text)).map(([, name]) => name);

// (A long name also counts as there under the name MSX-DOS reads, 8.3, as the engine finds it.)
function missingFiles() {
  return [...new Set(referencedFiles())].filter((n) => !isAttached(n));
}
function shortName83(name) {
  const dot = name.indexOf('.');
  let stem = dot < 0 ? name : name.slice(0, dot), ext = dot < 0 ? '' : name.slice(dot + 1);
  const next = ext.indexOf('.');
  if (next >= 0) ext = ext.slice(0, next);
  if (stem.length <= 8 && ext.length <= 3 && next < 0) return null;
  return ext ? `${stem.slice(0, 8)}.${ext.slice(0, 3)}` : stem.slice(0, 8);
}

// Attaches what the song needs from the folder; returns the names attached.
// live: whether the open these files are for is still the newest (a song opened after it has
// its own files).
// only: just these names.
async function attachRefs(folder, songPath, live = () => true, only = null) {
  const found = [];
  const wanted = (only || missingFiles()).map((ref) => [ref, false]);
  if (!only) for (const name of defaultRefs()) if (!files.has(name.toLowerCase())) wanted.push([name, true]);
  if (!only && packNameIn(code.value)) for (const name of referencedFiles(code.value, true)) if (!isAttached(name) && !wanted.some((w) => w[0] === name)) wanted.push([name, true]);
  for (const [ref, optional] of wanted) {
    const entry = findRef(folder, songPath, ref);
    // A default file only from the song's own folder.
    if (!entry || (optional && songPath !== null && entry.path.slice(0, entry.path.lastIndexOf('/') + 1) !== songPath.slice(0, songPath.lastIndexOf('/') + 1))) continue;
    try {
      const data = await (await entry.get()).arrayBuffer();
      if (!live()) break;
      if (files.has(ref.split(/[\\/]/).pop().toLowerCase())) continue;
      attach(ref.split(/[\\/]/).pop(), data);
      found.push(ref.split(/[\\/]/).pop());
    } catch { /* unreadable: stays missing */ }
  }
  return found;
}

// A song opened by itself: its files from the folder opened before (or the remembered one,
// if it may be read without asking), when the song is in there.
async function attachFromKnownFolder(songName, live = () => true) {
  if (!missingFiles().length) return [];
  const folder = currentFolder || await openRemembered(false).catch(() => null);
  if (!folder || !live()) return [];
  const path = findSong(folder, songName);
  if (path === null) return [];
  currentFolder = folder;
  songPlace = { folder, path };
  return attachRefs(folder, path, live);
}

// A file of the repository for a name the song gives, in the song's folder: whatever the case,
// also as MSX-DOS reads the name (8.3). Its path, or null.
function inRepoFolder(dir, ref) {
  const at = (name) => name && (sampleTree?.files || []).find((f) => f.toLowerCase() === (dir + name).toLowerCase());
  const base = ref.split(/[\\/]/).pop();
  return at(ref.replace(/\\/g, '/')) || at(base) || at(shortName83(base)) || null;
}

// Files the song names that are not attached, from where the song came from: the name of a tag
// changed to another file of its folder (#opl4wavs, #pcm, #voice …) is found like the first one.
// Before a check (while you type) only what the folder's list has is fetched; full (Play, a save):
// also a file too new for the list. One at a time, so nothing is fetched twice.
// Returns the names attached.
let seeking = Promise.resolve([]);
const soughtAt = new Map();   // a path that is not in the list and was not there -> when it was asked for
function findSongFiles(full = false) {
  seeking = seeking.then(() => seekFiles(full)).catch(() => []);
  return seeking;
}
async function seekFiles(full) {
  await filesRestored;
  const refs = missingFiles().filter((n) => full || !unwanted.has(n.split(/[\\/]/).pop().toLowerCase()));
  if (!refs.length) return [];
  // (another song opened meanwhile: these are not its files)
  const generation = fileGeneration, open = openSeq, live = () => generation === fileGeneration && open === openSeq;
  let found = [], asked = false;
  if (songPlace?.repo) {
    const dir = songPlace.repo;
    if (!safePath(dir)) return [];
    await readSampleTree(false);
    const take = async (ref, path, listed = true) => {
      if (!safePath(path) || !listed && Date.now() - (soughtAt.get(path) || 0) < 30000) return false;
      if (!playing) { asked = true; setStatus(t('loadingSample', path.slice(path.lastIndexOf('/') + 1))); }
      let data;
      try { data = await fetchRepoFile(path); } catch { soughtAt.set(path, Date.now()); return false; }
      if (live() && !isAttached(ref)) { attach(ref, data, true, path); found.push(ref.split(/[\\/]/).pop()); }
      return true;
    };
    for (const ref of refs) {
      if (!live()) return found;
      const listed = inRepoFolder(dir, ref);
      if (listed ? await take(ref, listed) : (full || !sampleTree.live) && await take(ref, dir + ref.replace(/\\/g, '/'), false)) continue;
      // Not under that very name: a list read a while ago may lack it.
      if (listed || !full || Date.now() - sampleTree.at < 180000) continue;
      const before = sampleTree;
      await readSampleTree(true);
      if (!sampleTree.live && before.live) sampleTree = { ...before, at: Date.now() };
      const now = inRepoFolder(dir, ref);
      if (now) await take(ref, now);
    }
    if (asked && !found.length && live() && !playing) setStatus(t('ready'));
  } else if (songPlace) found = await attachRefs(songPlace.folder, songPlace.path, live, refs);
  else if (full) found = await attachFromKnownFolder(sourceName, live);
  if (found.length && live() && !playing) setStatus(t('attachedFiles', found.join(', ')));
  return found;
}

async function chooseFolder() {
  try { return await pickFolder($('folderInput')); }
  catch (e) { setStatus(t('folderFailed') + (e.message || e), true); return null; }
}

$('openFolder').addEventListener('click', async () => {
  if (currentFolder) { showFolder(currentFolder); return; }
  const folder = await openRemembered(true).catch(() => null) || await chooseFolder();
  if (folder) showFolder(folder);
});
$('folderPick').addEventListener('click', async () => {
  const folder = await chooseFolder();
  if (folder) showFolder(folder);
});
$('folderClose').addEventListener('click', () => $('folderDlg').close());
$('folderSearch').addEventListener('input', () => renderFolderList());

function renderFolderList() {
  if (!currentFolder) return;
  fillSongList($('folderList'), currentFolder.entries.map((e) => e.path), $('folderSearch').value, 0, (d) => d,
    (path) => { $('folderDlg').close(); loadFolderSong(currentFolder, path); },
    (paths) => { $('folderDlg').close(); openInPlaylist(folderItems(currentFolder, paths)); });
}

// A folder's songs to choose from; a folder with one song opens it at once.
function showFolder(folder) {
  if (!folder) return;
  currentFolder = folder;
  const songs = folder.entries.filter((e) => PLAYABLE.test(e.path));
  if (songs.length === 1) { loadFolderSong(folder, songs[0].path); return; }
  const dlg = $('folderDlg');
  $('folderTitle').textContent = t('folderTitle', folder.name || '');
  $('folderSource').textContent = t('folderSource', songs.length, folder.entries.length);
  $('folderSearch').value = '';
  renderFolderList();
  if (!dlg.open) dlg.showModal();
  if (!matchMedia('(pointer: coarse)').matches) $('folderSearch').focus();
}

// A song of the folder: a MUC into the editor, a .mub / .vgm played. Your changed song is
// asked about once the new one is read and known to open, so nothing changes when it cannot
// be read or you cancel. True: in the editor; 'played': a file that plays; false: not opened
// (unreadable, cancelled, or another song was asked for while this one was read).
async function loadFolderSong(folder, path, live = newOpen()) {
  const name = path.slice(path.lastIndexOf('/') + 1);
  try {
    setStatus(t('loadingSample', name));
    const entry = folder.entries.find((e) => e.path === path);
    const data = await (await entry.get()).arrayBuffer();
    if (!live()) return false;
    if (kindOf(name, data) !== 'muc') { playFile(name, data, null, { folder, path }); return 'played'; }
    const song = readSong(name, data, await mdxSideFiles(name, data, { folder, path }));
    if (!song || !live()) return false;
    if (!(await guardEditor(live)) || !live()) { if (live()) setStatus(engineReady ? t('ready') : t('loading')); return false; }
    clearFiles();
    openMuc(song);
    songPlace = { folder, path };
    const found = await attachRefs(folder, path, live);
    if (!live()) return false;
    const missing = missingFiles();
    setStatus([openedStatus(t('folderOpened', name)), found.length ? t('attachedFiles', found.join(', ')) : '', missing.length ? t('stillMissing', missing.join(', ')) : ''].filter(Boolean).join(' · '));
    scheduleCheck();
    return true;
  } catch (e) {
    if (live()) setStatus(t('sampleFailed') + (e.message || e), true);
    return false;
  }
}

// The missing-file warning's "Find in folder": the song's folder (asking for the
// remembered one, or picking one), then its files from there.
async function findMissingInFolder() {
  unwanted.clear();
  // (a sample's own folder in the repository first)
  if (songPlace?.repo && (await findSongFiles(true)).length && !missingFiles().length) { scheduleCheck(); return; }
  let folder = songPlace?.folder || currentFolder || await openRemembered(true).catch(() => null);
  let path = folder ? (folder === songPlace?.folder && songPlace.path) || findSong(folder, sourceName) : null;
  if (!folder || path === null) {
    folder = await chooseFolder();
    if (!folder) return;
    path = findSong(folder, sourceName);
  }
  currentFolder = folder;
  songPlace = { folder, path };
  const found = await attachRefs(folder, path);
  const missing = missingFiles();
  setStatus([found.length ? t('attachedFiles', found.join(', ')) : '', missing.length ? t('stillMissing', missing.join(', ')) : ''].filter(Boolean).join(' · ') || t('ready'));
  scheduleCheck();
}

// ---------- examples ----------
let samples = [];
let current = 'mine';   // what the editor holds: 'mine', a BUILT_IN key or 'repo:<path>'
// The demo and the templates New offers: a file next to the page, or one in the repository
// (fetched like a sample).
const EXT_TEMPLATES = 'Samples/Muc/Templates/7_MSX_Extension/';
const BUILT_IN = {
  demo: ['demo.muc', 'DEMO.MUC'],
  template: ['template.muc', 'SONG.MUC'],
  extAll: [EXT_TEMPLATES + 'MSX_Ext_All_Chips.muc', 'SONG.MUC', true],
  extOpna: [EXT_TEMPLATES + 'OPNA_and_MSX_Ext.muc', 'SONG.MUC', true],
  extScc: [EXT_TEMPLATES + 'MSX_Ext_SCC.muc', 'SONG.MUC', true],
  extPsg: [EXT_TEMPLATES + 'MSX_Ext_PSG.muc', 'SONG.MUC', true],
  extOpll: [EXT_TEMPLATES + 'MSX_Ext_MSX_MUSIC.muc', 'SONG.MUC', true],
};
const TEMPLATES = ['template', 'extAll', 'extOpna', 'extScc', 'extPsg', 'extOpll'];
async function builtInText(id) {
  const [file, , repo] = BUILT_IN[id];
  return decodeText(repo ? await fetchRepoFile(file) : await (await fetch(file)).arrayBuffer());
}

function buildExamples() {
  const sel = $('examples');
  sel.innerHTML = '';
  const opt = (value, label) => { const o = document.createElement('option'); o.value = value; o.textContent = label; sel.appendChild(o); };
  opt('mine', t('yourSong'));
  opt('demo', t('demo'));
  for (const id of TEMPLATES) opt(id, id === 'template' ? t('template') : t('tplOption', t('tplName_' + id)));
  if (current.startsWith('repo:')) opt(current, current.slice(current.lastIndexOf('/') + 1).replace(/\.muc$/i, ''));
  sel.value = [...sel.options].some((o) => o.value === current) ? current : 'mine';
  $('sampleSearch').placeholder = t('search');
}
async function loadExample(value, live = newOpen()) {
  if (value === current) return;
  if (value === 'mine' || value.startsWith('repo:')) { $('examples').value = current; return; }
  const text = await fetchBuiltIn(value, live);
  if (text === null) { if (live()) $('examples').value = current; return; }
  stop();
  clearFiles();
  setSource(text);
  sourceName = BUILT_IN[value][1];
  current = value;
  saveSong();
  buildExamples();
  setStatus(engineReady ? t('ready') : t('loading'));
}
// The text of a template or the demo, to take the song's place now; null: it does not (another open
// came after it, you cancelled, or it could not be read). Your changed song is asked about first,
// and again when you wrote or attached something while the text was on its way.
async function fetchBuiltIn(id, live) {
  try {
    if (!(await guardEditor(live)) || !live()) return null;
    const file = BUILT_IN[id][0];
    setStatus(t('loadingSample', file.slice(file.lastIndexOf('/') + 1)));
    const text = await builtInText(id);
    if (!live()) return null;
    if (await guardEditor(live) && live()) return text;
    if (live()) setStatus(engineReady ? t('ready') : t('loading'));
  } catch (e) {
    if (live()) setStatus(t('sampleFailed') + e.message, true);
  }
  return null;
}
$('examples').addEventListener('change', (e) => loadExample(e.target.value));

// New: a template (commented, see TEMPLATES) and no attached files. It counts as an unedited
// example until the first keystroke makes it 'mine'.
async function newSong(id = 'template') {
  const text = await fetchBuiltIn(id, newOpen());
  if (text === null) return;
  stopByUser();
  clearFiles();
  setSource(text);
  sourceName = BUILT_IN[id][1];
  current = id;
  saveSong();
  buildExamples();
  lastResult = null;
  renderMessages({ errors: [], warnings: [] });
  $('nowTitle').textContent = '—';
  $('nowMeta').textContent = '';
  setView('editor');
  if (!matchMedia('(pointer: coarse)').matches) panes[0].code.focus();
  setStatus(t('newStarted', t('tplName_' + id)));
}
// The New dialog: the templates, ordinary MML first, then the chip extension ones.
function openNewDialog() {
  const list = $('newList');
  list.innerHTML = '';
  for (const [group, ids] of [['newGroupStd', ['template']], ['newGroupExt', TEMPLATES.filter((id) => id !== 'template')]]) {
    const head = document.createElement('li');
    head.className = 'new-group';
    head.textContent = t(group);
    list.appendChild(head);
    for (const id of ids) {
      const li = document.createElement('li');
      li.innerHTML = '<button type="button"><b></b><span></span></button>';
      li.querySelector('b').textContent = t('tplName_' + id);
      li.querySelector('span').textContent = t('tplDesc_' + id);
      li.querySelector('button').addEventListener('click', () => { $('newDlg').close(); newSong(id); });
      list.appendChild(li);
    }
  }
  $('newDlg').showModal();
  list.querySelector('button').focus();
}
$('newSong').addEventListener('click', openNewDialog);
$('newClose').addEventListener('click', () => $('newDlg').close());

// ---------- open / save / drop ----------
$('open').addEventListener('click', () => $('openInput').click());
$('openInput').addEventListener('change', async (e) => {
  const picked = [...e.target.files];
  e.target.value = '';
  await openPicked(picked, false);
});

// Files picked or dropped together: voice / PCM files are attached first, then the song
// (the first .muc / .mub / .vgm) opens; a song with files still missing looks for them in
// the folder opened with Folder…, when it is there.
async function openPicked(list, playMuc) {
  const asked = openSeq;
  let playable = null, songs = 0;
  const attached = [], others = [], albums = [];
  for (const f of list) {
    let data;
    try { data = await f.arrayBuffer(); } catch { continue; }
    if (isOpl4RomName(f.name)) { await takeOpl4Rom(f.name, data); continue; }
    const kind = kindOf(f.name, data);
    if (kind === 'other') others.push({ name: f.name, data });
    else if (kind === 'album') albums.push(...albumItems(f.name, data));
    else if (++songs === 1) playable = { name: f.name, data, kind };
  }
  // Several songs with the playlist open go to its end, as songs dropped on the page do.
  if (songs > 1 && playlistMode) { await openInPlaylist(await fileItems(list)); return; }
  // An album opens its songs in the playlist (the files with it are attached).
  if (albums.length) {
    if (!(await guardPackFiles(others))) return;
    for (const f of others) attachGiven(f);
    await openInPlaylist(albums);
    return;
  }
  // A MUC replaces your song in the editor: ask first (nothing changes when you cancel).
  // (A song asked for while these were read goes first; files only attached do not end an open.)
  if (playable && asked !== openSeq) return;
  const live = playable ? newOpen() : Object.assign(() => true, { asked: newAsked() });
  const song = playable?.kind === 'muc' ? readSong(playable.name, playable.data, others) : null;
  if (playable?.kind === 'muc' && (!song || !(await guardEditor(live)) || !live())) return;
  // The package or bank of a .mub (given with it, or after one that lacked it) is the .mub's: it does
  // not go over one of the same name that the song in the editor has.
  const lacking = !playable && openFile?.lack && playingName ? openFile.lack : null;
  let packName = lacking?.name;
  if (playable?.kind === 'mub') try { packName = samplesOutside(playable.data)?.name || mubPcmName(new Uint8Array(playable.data)); } catch { /* playFile says so */ }
  const given = [], forMub = others.filter((f) => packName && f.name.toLowerCase() === packName.toLowerCase());
  for (const f of others) {
    if (forMub.includes(f) && !([packFile().name, pcmNameIn(code.value)].some((n) => n?.toLowerCase() === packName.toLowerCase()) && !isAttached(packName))) continue;
    given.push(f);
  }
  // (a package of the same name with changes that are in no file: asked before it goes)
  if (!(await guardPackFiles(given, 'packReplaceText', live.asked)) || !live()) return;
  for (const f of given) { attachGiven(f); attached.push(f.name); }
  if (!playable) {
    if (lacking && forMub.length) { lacking.from = { ...lacking.from, files: [...forMub, ...(lacking.from.files || [])] }; replayFile(); return; }
    if (attached.length) { setStatus(t('attachedFiles', attached.join(', '))); scheduleCheck(); }
    return;
  }
  if (playable.kind !== 'muc') { playFile(playable.name, playable.data, null, { files: others }); return; }
  openMuc(song);
  songPlace = null;
  const found = await attachFromKnownFolder(playable.name, live);
  if (!live()) return;
  const missing = missingFiles();
  setStatus(openedStatus(attached.length || found.length ? t('attachedFiles', [...attached, ...found].join(', ')) : '', missing.length ? t('stillMissing', missing.join(', ')) : '') || (engineReady ? t('ready') : t('loading')));
  scheduleCheck();
  if (playMuc) play();
}

// The OPL4's sample ROM (yrw801.rom), opened like any file: kept in this browser for the
// engines (opl4-rom.js), never attached to the song or shared.
let opl4Rom = null;   // { name, size } of the ROM the engines have, or null
let romHere = null;   // its bytes, where the browser could not keep it
let romDropped = '';  // the name of a kept one that was damaged, for the status when the engine is ready
// (Builds before 2026-12-28 kept any file of that name: a damaged one goes, and the free set plays.)
loadOpl4Rom().then(async (r) => {
  if (!r || opl4Rom) return;
  if (!opl4RomFault(r.data)) { opl4Rom = { name: r.name, size: r.size }; return; }
  await removeOpl4Rom();
  romDropped = r.name;
  if (engineReady) setStatus(t('opl4RomDropped', r.name), true);
});
async function takeOpl4Rom(name, data) {
  const base = name.split(/[\\/]/).pop();
  const why = opl4RomFault(data);
  if (why) { setStatus(t('opl4RomBad', base, why), true); return; }
  const kept = await saveOpl4Rom(base, data.slice(0));
  opl4Rom = { name: base, size: data.byteLength };
  romHere = kept ? null : data.slice(0);
  for (const w of [worker, vgmWorker]) w?.postMessage({ type: 'opl4Rom', data: data.slice(0) });
  setStatus(t(kept ? 'opl4RomSaved' : 'opl4RomNotKept', base, data.byteLength));
}

// What a file is, by its first bytes where they are distinctive, else by its extension.
// An MGS file (MGSDRV) counts as a MUC: it is converted when it is opened (readSong).
function kindOf(name, data) {
  const b = new Uint8Array(data, 0, Math.min(4, data.byteLength));
  const magic = String.fromCharCode(...b);
  if (/\.mgs$/i.test(name) || (magic.startsWith('MGS') && isMgs(new Uint8Array(data)))) return 'muc';
  if (/\.mdx$/i.test(name)) return 'muc';
  if (magic === 'Vgm ' || (b[0] === 0x1f && b[1] === 0x8b)) return 'vgm';
  if (magic === 'msPa') return 'album';
  if (/^(MUB8|MUC8|muPb|msPb|msPs)$/.test(magic)) return 'mub';
  if (/\.muc$/i.test(name)) return 'muc';
  if (/\.(vgm|vgz)$/i.test(name)) return 'vgm';
  if (/\.mub$/i.test(name)) return 'mub';
  return 'other';
}

// A song file as MUC text: { name, text }. A MUC is read as it is. An MGS file (MGSDRV's
// music data for the MSX's PSG, SCC and MSX-MUSIC) is converted to a MUC for the OPNA
// (mgs-to-muc.js) and gets the name NAME.MUC; `converted` then says what the conversion did.
// Returns null, with the reason in the status line, for an MGS that cannot be converted.
let converted = null;       // { from, report } of the MGS the editor's song came from, else null
function readSong(name, buffer, side = []) {
  const bytes = new Uint8Array(buffer);
  if (/\.mdx$/i.test(name)) return readMdx(name, bytes, side);
  if (!isMgs(bytes) && !/\.mgs$/i.test(name)) return { name, text: decodeText(buffer), mgs: null };
  try {
    const r = mgsToMuc(bytes, { fileName: name });
    return { name: name.replace(/\.[^.]*$/, '') + '.MUC', text: r.text, mgs: { from: name, report: r.report } };
  } catch (e) {
    setStatus(t('mgsFailed', name) + (e.message || e), true);
    return null;
  }
}
// An MDX file (MXDRV, Sharp X68000) as a MUC (mdx-to-muc.js). Its ADPCM samples are in the
// PDX file it names: that is looked for among `side` (files that came with the song) and the
// files attached, and becomes a PCM bank the song's #pcm names (song.files, attached by
// attachSongFiles once the song is the editor's).
// Names are compared in lower case and one Unicode form (a Mac spells a Japanese name's
// voiced kana in two characters, the MDX in one).
const sameCase = (s) => s.normalize('NFC').toLowerCase();
const pdxWanted = (pdx) => (pdx ? sameCase(pdx.replace(/\.pdx$/i, '')) + '.pdx' : '');
function readMdx(name, bytes, side) {
  try {
    const want = pdxWanted(parseMdx(bytes).pdx);
    const found = want ? side.find((f) => sameCase(f.name.split(/[\\/]/).pop()) === want) || files.get(want) || [...files].find(([n]) => sameCase(n) === want)?.[1] : null;
    // ?spare=opll (or scc) in the page's address asks for the MSX-MUSIC (or the SCC) for the
    // FM tracks the OPNA has no channel for; otherwise the converter chooses
    const asked = new URLSearchParams(location.search).get('spare');
    // ?drums=always (or never): the ADPCM samples that sound like the OPNA's drums on its rhythm
    // part whenever there are any (or never); otherwise only where the song gains by it
    const drums = new URLSearchParams(location.search).get('drums');
    const r = mdxToMuc(bytes, { fileName: name, pdx: found ? new Uint8Array(found.data) : null, spare: asked === 'opll' || asked === 'scc' ? asked : 'auto', drums: drums === 'always' || drums === 'never' ? drums : 'auto' });
    return {
      name: name.replace(/\.[^.]*$/, '') + '.MUC', text: r.text, mgs: { from: name, report: r.report, mdx: true },
      // the bank, and the samples that are not in it as WAV files (to be cut and imported in the PCM tab)
      files: r.pcm ? [r.pcm, ...r.pcm.leftOut].map((f) => ({ name: f.name, data: f.bytes.buffer.slice(f.bytes.byteOffset, f.bytes.byteOffset + f.bytes.byteLength) })) : [],
      // the audio the bank's samples were made of: the PCM editor starts from it, not from the ADPCM
      pcmSources: r.pcm ? r.pcm.sources : [],
    };
  } catch (e) {
    setStatus(t('mdxFailed', name) + (e.message || e), true);
    return null;
  }
}
// The PDX file an MDX names, from where the song came from: files given with it, the folder
// it is in, the repository folder it is in. [] when it is not an MDX or there is none.
async function mdxSideFiles(name, data, where = {}) {
  if (!/\.mdx$/i.test(name)) return [];
  let want = '';
  try { want = pdxWanted(parseMdx(new Uint8Array(data)).pdx); } catch { return []; }
  if (!want) return [];
  const base = (p) => sameCase(p.split(/[\\/]/).pop()), dirOfPath = (p) => p.slice(0, p.lastIndexOf('/') + 1);
  const given = (where.files || []).find((f) => base(f.name) === want);
  if (given) return [given];
  if (where.folder && where.path) {
    const e = where.folder.entries.find((x) => dirOfPath(x.path) === dirOfPath(where.path) && base(x.path) === want) || where.folder.entries.find((x) => base(x.path) === want);
    if (e) { try { return [{ name: base(e.path), data: await (await e.get()).arrayBuffer() }]; } catch { /* unreadable: the song opens without it */ } }
  }
  if (where.repo) {
    for (const n of [want.toUpperCase(), want, want.replace(/\.pdx$/, '.PDX')]) {
      try { return [{ name: n, data: await fetchRepoFile(dirOfPath(where.repo) + n) }]; } catch { /* not there under this name */ }
    }
  }
  return [];
}
function attachSongFiles(song) {
  for (const f of song.files || []) attach(f.name, f.data);
  for (const s of song.pcmSources || []) pcmSources.set(pcmKey(s.adpcm), { samples: s.samples, rate: s.rate });
}
function mdxNote(report) {
  const out = [];
  const scc = report.parts.filter((p) => p.part.startsWith('SCC')).length;
  if (scc) out.push(t('mdxScc', scc));
  const opll = report.parts.filter((p) => p.part.startsWith('MSX')).length;
  if (opll) out.push(t('mdxOpll', opll));
  if (report.pcm) out.push(t('mdxPcm', report.pcm.samples, Math.round(report.pcm.bytes / 1024)));
  if (report.pcm?.drums) out.push(t('mdxDrums', report.pcm.drums));
  if (report.pcm?.leftOut?.length || report.pcm?.noSlot) out.push(t('mdxPcmLeft', (report.pcm.leftOut?.length || 0) + (report.pcm.noSlot || 0), Math.round(report.pcm.bytes / 1024)));
  if (report.warnings.includes('noPdx')) out.push(t('mdxNoPdx', report.pdx));
  if (report.clock.div > 1) out.push(t('mdxClock', report.clock.div));
  return out.join(', ');
}
// The status line after a song was opened: what an MGS or MDX conversion did comes first.
function openedStatus(...parts) {
  const note = !converted ? '' : converted.mdx ? t('mdxConverted', converted.from, converted.report.parts.length, mdxNote(converted.report))
    : t('mgsConverted', converted.from, converted.report.parts.length, mgsLeftOut(converted.report));
  return [note, ...parts].filter(Boolean).join(' · ');
}
// What a conversion could not carry over and what it had to guess, in a few words.
function mgsLeftOut(report) {
  const out = [];
  const n = (...names) => names.reduce((sum, k) => sum + (report.skipped[k] || 0), 0);
  if (n('y')) out.push(t('mgsNoY', n('y')));
  if (n('s', 'm')) out.push(t('mgsNoHardEnv'));
  if (n('@e (MSX-MUSIC part)')) out.push(t('mgsNoOpllEnv'));
  if (report.warnings.includes('repeatDrifts')) out.push(t('mgsDrift'));
  if (report.warnings.includes('fmTracksDropped')) out.push(t('mgsTracksDropped'));
  if (report.warnings.includes('unknownCommand')) out.push(t('mgsUnknown'));
  return out.join(', ');
}

let sourceName = 'SONG.MUC';
// song: what readSong returned
function openMuc(song) {
  stop();
  sourceName = song.name;
  converted = song.mgs;
  setSource(song.text);
  attachSongFiles(song);
  current = 'mine';
  saveSong();
  $('examples').value = 'mine';
}

let encodeId = 0;
const pendingEncodes = new Map();
// (ASCII is the same bytes in Shift-JIS: it needs no engine.)
const encodeSjis = (text) => new Promise((resolve, reject) => {
  if (/^[\x00-\x7f]*$/.test(text)) { resolve(new TextEncoder().encode(text)); return; }
  if (engineFailed) { reject(new Error(engineFailed)); return; }
  const id = ++encodeId;
  pendingEncodes.set(id, { resolve, reject });
  worker.postMessage({ type: 'encode', id, text });
});
// The engine did not load: what waited for it to encode text will not get it.
let engineFailed = '';
function failEngine(message) {
  engineFailed = t('loadFailed') + message;
  for (const p of pendingEncodes.values()) p.reject(new Error(engineFailed));
  pendingEncodes.clear();
  setStatus(engineFailed, true);
}

// Characters Shift-JIS cannot hold are saved as "?" (Hangul, emoji …) or as a look-alike
// (é as e, © as c). Each distinct non-ASCII character is encoded on its own line; the ones
// that do not come back as themselves are not saved as written. (¥ and ‾ are the bytes 5Ch
// and 7Eh, which is what they are on the MSX.)
const SJIS_SAME = { '¥': '\\', '‾': '~' };
async function sjisLosses(text) {
  const chars = [...new Set(text)].filter((c) => c.codePointAt(0) > 0x7f);
  if (!chars.length) return [];
  const back = new TextDecoder('shift_jis').decode(await encodeSjis(chars.join('\n'))).split('\n');
  return chars.filter((c, i) => back[i] !== c && back[i] !== SJIS_SAME[c]);
}

// The song as a .muc file, always Shift-JIS (the engine encodes it: before it has loaded the
// text as it is now waits for it). True when the file was handed to the browser; false when
// you cancelled at the question about characters, or it could not be made.
async function saveMuc() {
  const name = sourceName, text = code.value.replace(/\r?\n/g, '\r\n');
  if (!engineReady) setStatus(t('saveWaiting', name));
  try {
    const lost = await sjisLosses(text);
    if (lost.length && !confirm(t('sjisLoss', lost.slice(0, 12).join(' ') + (lost.length > 12 ? ' …' : ''), lost.length))) return false;
    download(name, await encodeSjis(text), 'application/octet-stream');
    return true;
  } catch (e) {
    setStatus(t('saveFailed', name) + (e.message || e), true);
    return false;
  }
}
// Save: which form, in a dialog (the one chosen last comes first). Ctrl+S saves the .muc at once.
const STORE_SAVE_KIND = 'mucplayground.saveKind';
async function chooseSave() {
  const last = ['muc', 'mub', 'vgm', 'mp3', 'wav'].includes(store.get(STORE_SAVE_KIND)) ? store.get(STORE_SAVE_KIND) : 'muc';
  const kind = await ask(t('saveTitle', sourceName.replace(/\.[^.]*$/, '')), '', [
    ['muc', '.muc', last === 'muc', t('saveAsMuc')],
    ['mub', '.mub', last === 'mub', t('saveAsMub')],
    ['vgm', '.vgm', last === 'vgm', t('saveAsVgm')],
    ['mp3', '.mp3', last === 'mp3', t('saveAsMp3')],
    ['wav', '.wav', last === 'wav', t('saveAsWav')],
    ['cancel', t('guardCancel')],
  ], { choices: true });
  if (kind === 'cancel') return;
  store.set(STORE_SAVE_KIND, kind);
  // With a playlist of two songs or more, for a .vgm or an .mp3: this song, or every song of the
  // playlist (in one ZIP). The other forms save this song only.
  // For a .mub: this song, the playlist's songs as .mub files in one ZIP (their samples inside, or
  // the .o4w packages and #pcm banks beside them once, or the OPL4 waves of all of them in one new
  // .o4w), or its #opl4 songs as one album (.mua).
  let all = false;
  if (manySongs() && (kind === 'vgm' || kind === 'mp3' || kind === 'mub')) {
    const had = store.get(STORE_SAVE_SCOPE), mubs = ['mubs', 'mubsOut', 'mubsO4w'].includes(had), lastScope = mubs && kind !== 'mub' ? 'all' : mubs || had === 'all' ? had : 'one';
    const scope = await ask(t('saveScopeTitle', '.' + kind), '', [
      ['one', t('saveScopeOne'), lastScope === 'one', t('saveScopeOneD', sourceName)],
      ...kind === 'mub' ? [['mubs', t('saveScopeMubs', playlist.items.length), lastScope === 'mubs', t('saveScopeMubsD')],
        ['mubsOut', t('saveScopeMubsOut', playlist.items.length), lastScope === 'mubsOut', t('saveScopeMubsOutD')],
        ['mubsO4w', t('saveScopeMubsO4w', playlist.items.length), lastScope === 'mubsO4w', t('saveScopeMubsO4wD')],
        ['all', t('saveScopeAlbum', playlist.items.length), lastScope === 'all', t('saveScopeAlbumD')]]
        : [['all', t('saveScopeAll', playlist.items.length), lastScope === 'all', t('saveScopeAllD')]],
      ['cancel', t('guardCancel')],
    ], { choices: true });
    if (scope === 'cancel') return;
    store.set(STORE_SAVE_SCOPE, scope);
    if (['mubs', 'mubsOut', 'mubsO4w'].includes(scope)) { saveAll(scope); return; }
    all = scope === 'all';
  }
  if (all) { saveAll(kind === 'mub' ? 'mua' : kind); return; }
  if (kind !== 'muc' && missingFiles().length) await findSongFiles(true);
  if (kind === 'muc') saveMuc();
  else if (kind === 'mp3' || kind === 'wav') saveAudio(kind);
  else exportAs(kind);
}
const STORE_SAVE_SCOPE = 'mucplayground.saveScope';

// ---------- the song as audio: .mp3 / .wav ----------
// A third engine worker renders the song in the editor (with its files, the chip levels and
// the channel faders of the channel view, at speed 100%) as fast as it goes: to its end, or
// 1+1 with the 3-second fade for a song with a loop, at most 60 minutes. audio-encoder.js
// makes the file from the pieces (an MP3 with LAME, at the quality asked; a WAV as it is).
// The song playing is not stopped. Both workers go when the file is made or cancelled.
const STORE_MP3 = 'mucplayground.mp3Quality';
const MP3_QUALITIES = { cbr192: { bitrate: 192 }, cbr320: { bitrate: 320 }, cbr128: { bitrate: 128 }, vbr0: { vbr: 0 }, vbr2: { vbr: 2 } };
let audioJob = null;
async function askMp3Quality() {
  const last = MP3_QUALITIES[store.get(STORE_MP3)] ? store.get(STORE_MP3) : 'cbr192';
  const q = await ask(t('mp3Title'), '', [
    ...Object.keys(MP3_QUALITIES).map((k) => [k, t('mp3Q_' + k), last === k, t('mp3Qd_' + k)]),
    ['cancel', t('guardCancel')],
  ], { choices: true });
  if (q === 'cancel') return null;
  store.set(STORE_MP3, q);
  return MP3_QUALITIES[q];
}
const tagOf = (text, tag) => (text.match(new RegExp(`^#${tag}[ \\t]+(.*)$`, 'mi')) || [])[1]?.trim() || '';

// The workers a save uses, made when first needed and all gone with the job: an engine for
// MUC / .mub songs (with the channel view's faders), one for .vgm / .vgz songs, the encoder.
// race(p): p, or a rejection as soon as the job is cancelled (a worker that was stopped never answers).
class SaveJob {
  constructor() {
    this.workers = {}; this.cancelled = false; this.id = 0;
    this.stopped = new Promise((_, reject) => { this.stop = () => reject(new Error('cancelled')); });
    this.stopped.catch(() => {});
  }
  engine(vgm = false) {
    const key = vgm ? 'vgm' : 'muc';
    if (this.workers[key]?.dead) { this.workers[key].terminate(); delete this.workers[key]; }
    if (!this.workers[key]) {
      const w = this.workers[key] = new Worker(asset('engine-worker.js', vgm ? 'engine=vgm' : ''), { type: 'module' });
      w.postMessage({ type: 'boot', language: 'en', mucomHeadroom: !vgm && mucomHeadroom });
      if (!vgm) sendVolumes(w);
    }
    return this.workers[key];
  }
  encoder() { return this.workers.enc || (this.workers.enc = new Worker(asset('audio-encoder.js'))); }
  race(p) { return Promise.race([p, this.stopped]); }
  cancel() { this.cancelled = true; this.stop(); this.close(); }
  close() { for (const w of Object.values(this.workers)) w.terminate(); this.workers = {}; }
}
// The channel view's faders, to a new engine.
function sendVolumes(w) {
  for (const [k, vol] of channelView.volumes) {
    if (!vol) continue;
    const [chip, id, ch] = k.split(':');
    w.postMessage({ type: 'channelVolume', chip, id: +id, ch: +ch, vol });
  }
}
// Messages from a worker until one of `types` comes (resolves with it) or an error. (dead: another is made for the next job.)
function workerReply(w, types, onOther) {
  return new Promise((resolve, reject) => {
    w.onmessage = (e) => {
      const m = e.data;
      if (m.dead) w.dead = true;
      if (types.includes(m.type)) resolve(m);
      else if (m.type === 'error') reject(new Error(m.message));
      else onOther?.(m);
    };
    w.onerror = (e) => { e.preventDefault?.(); reject(new Error(e.message || 'worker')); };
  });
}
const sendFiles = (w, list) => { w.postMessage({ type: 'clearFiles' }); for (const f of list) w.postMessage({ type: 'setFile', name: f.name, data: new Uint8Array(f.data).slice().buffer }); };
// A song as an MP3 / WAV. src: { text, files } (a MUC) or { data, vgm } (a .mub, or a .vgm / .vgz).
async function renderAudio(job, src, kind, quality, title, composer, onProgress) {
  const never = src.text != null && endlessFault(src.text);
  if (never) throw new Error(never);
  const w = job.engine(!!src.vgm), enc = job.encoder(), id = ++job.id;
  if (src.text != null) sendFiles(w, src.files || []);
  enc.postMessage({ type: 'start', kind, ...(quality || {}), title, composer });
  const file = workerReply(enc, ['file']);
  file.catch(() => {});
  const rendered = workerReply(w, ['renderDone'], (m) => {
    if (m.type !== 'pcm') return;
    enc.postMessage({ type: 'pcm', data: m.data }, [m.data]);
    onProgress?.(m);
  });
  w.postMessage(src.text != null ? { type: 'renderSong', id, text: src.text }
    : { type: 'renderFile', id, data: new Uint8Array(src.data).slice().buffer });
  const done = await job.race(rendered);
  enc.postMessage({ type: 'end' });
  // An error is not a finished file, however much was rendered before it.
  if (done.error) { await job.race(file).catch(() => {}); throw new Error(done.error === 'opl4RomMissing' ? t('opl4RomFailed') : readableText(done.error)); }
  const f = await job.race(file);
  return { data: f.data instanceof Blob ? f.data : new Uint8Array(f.data), bytes: f.bytes, seconds: done.seconds, loops: done.loops, capped: done.capped };
}
// A MUC as a .mub / .vgm, compiled with its own files (not the editor's).
async function exportText(job, src, kind) {
  const never = endlessFault(src.text);
  if (never) throw new Error(never);
  const w = job.engine(false), id = ++job.id;
  sendFiles(w, src.files || []);
  const reply = workerReply(w, ['exported']);
  w.postMessage({ type: 'export', id, kind, text: src.text });
  const m = await job.race(reply);
  if (!m.data) throw new Error(m.error || 'export');
  return new Uint8Array(m.data);
}
async function exportMubVgm(job, data) {
  const w = job.engine(false), id = ++job.id;
  const reply = workerReply(w, ['exportedFile']);
  w.postMessage({ type: 'exportFile', id, data: new Uint8Array(data).slice().buffer });
  const m = await job.race(reply);
  if (!m.data) throw new Error('vgm');
  return new Uint8Array(m.data);
}

// The song in the editor as .mp3 / .wav: with its files, the chip levels and the faders, speed 100%,
// to its end or 1+1 with the 3-second fade for a song with a loop, at most 60 minutes; beside the
// song playing, which is not stopped.
async function saveAudio(kind) {
  if (!engineReady) { setStatus(t('loading')); return; }
  if (audioJob) return;
  const quality = kind === 'mp3' ? await askMp3Quality() : null;
  if (kind === 'mp3' && !quality) return;
  const base = sourceName.replace(/\.[^.]*$/, ''), name = `${base}.${kind.toUpperCase()}`;
  const job = audioJob = new SaveJob();
  const box = progressBox(t('audioTitle', name), () => { job.cancel(); });
  box.set(t('audioStarting'));
  try {
    const r = await renderAudio(job, { text: code.value, files: [...files.values()] }, kind, quality,
      tagOf(code.value, 'title') || base, tagOf(code.value, 'composer'),
      (m) => box.set(t('audioProgress', clockText(m.seconds), m.loop)));
    download(name, r.data, kind === 'mp3' ? 'audio/mpeg' : 'audio/wav');
    setStatus(t('audioSaved', name, (r.bytes / 1048576).toFixed(1), clockText(r.seconds), r.loops > 0, r.capped));
  } catch (e) {
    setStatus(job.cancelled ? t('audioCancelled', name) : t('audioFileFailed', name) + e.message, !job.cancelled);
  } finally {
    job.close(); box.close();
    if (audioJob === job) audioJob = null;
  }
}

// A playlist item, read for saving without opening it in the editor: { name, kind, text | data,
// files (the voice / PCM files the MUC names, found as opening it finds them; an MDX's PCM bank) }.
async function songOfItem(item) {
  const data = await item.load();
  if (item.kind !== 'muc') {
    const made = kindOf(item.name, data) === 'mub' ? await completeMub(item.name, data, { files: item.files, folder: item.folder, path: item.folderPath, repoPath: item.repoPath }) : { data };
    if (made.lack) throw new Error(made.lack.bank ? t(made.lack.there ? 'pcmLeftBad' : 'pcmLeft', made.lack.name) : t('o4wLeft', made.lack.name, made.lack.missing));      // (not saved with samples left out)
    return { name: item.name, kind: item.kind, data: made.data, pack: made.pack };
  }
  const side = await mdxSideFiles(item.name, data, { files: item.files, folder: item.folder, path: item.folderPath, repo: item.repoPath });
  const song = readSong(item.name, data, side);
  if (!song) throw new Error(t('batchUnreadable'));
  const got = new Map();
  const put = (f) => { if (f && !got.has(f.name.toLowerCase())) got.set(f.name.toLowerCase(), { name: f.name, data: f.data }); };
  (song.files || []).forEach(put);
  (item.files || []).forEach(put);
  // (The default voice files, read without a tag, only from the song's own folder, as opening it does.)
  const dirOfPath = (p) => (p || '').slice(0, (p || '').lastIndexOf('/') + 1);
  for (const [ref, optional] of [...[...new Set(referencedFiles(song.text))].map((r) => [r, false]), ...defaultRefs(song.text).map((r) => [r, true])]) {
    const base = ref.split(/[\\/]/).pop();
    if (got.has(base.toLowerCase())) continue;
    try {
      if (item.repoPath) {
        const dir = dirOfPath(item.repoPath);
        const match = inRepoFolder(dir, ref) || (optional ? null : dir + ref);
        if (match) put({ name: base, data: await fetchRepoFile(match) });
      } else if (item.folder) {
        const entry = findRef(item.folder, item.folderPath, ref);
        if (entry && !(optional && dirOfPath(entry.path) !== dirOfPath(item.folderPath))) put({ name: base, data: await (await entry.get()).arrayBuffer() });
      }
    } catch { /* missing: the compiler says so */ }
  }
  return { name: song.name, kind: 'muc', text: song.text, files: [...got.values()] };
}

// The file a MUC's MUB can leave its samples in, among the song's files: { name, data } or null.
// For a #mucomsx stream (msPs 0200) its #pcm bank, else its package (#opl4wavs) or its bank.
// (out: the MUB without them)
const ownStream = (mub) => String.fromCharCode(...mub.subarray(0, 8)) === 'msPs0200';
function samplesFileOf(song, mub) {
  const has = (n) => (song.files || []).find((f) => f.name.toLowerCase() === n?.toLowerCase());
  for (const name of ownStream(mub) ? [pcmNameIn(song.text)] : [packNameIn(song.text), pcmNameIn(song.text)]) {
    const f = name && (has(name) || has(shortName83(name)));
    const out = f && name && takeSamplesOut(mub, f.data, name);
    if (out) return { name, data: f.data, out };
  }
  return null;
}

// Every song of the playlist as a .vgm, an .mp3 or a .mub ('mubs'; 'mubsOut': with the packages and
// banks of their samples beside them, and the waves made of a bank in one .o4w made for them; 'mubsO4w': with the OPL4 waves of all of them in one .o4w made
// for them, mub-share.js), in one ZIP; 'mua': one album. A
// song that fails is left out and named afterwards.
async function saveAll(kind) {
  if (!engineReady) { setStatus(t('loading')); return; }
  if (audioJob) return;
  const quality = kind === 'mp3' ? await askMp3Quality() : null;
  if (kind === 'mp3' && !quality) return;
  const items = [...playlist.items], asO4w = kind === 'mubsO4w', asMubs = kind === 'mubs' || kind === 'mubsOut' || asO4w;
  const folder = playlistFolder() || localFolderOf(items);
  const zipName = kind === 'mua' ? `${(folder ? folder.split('/').filter(Boolean).pop() : 'playlist') || 'playlist'}.mua`
    : `${(folder ? folder.split('/').filter(Boolean).pop() : 'playlist') || 'playlist'}_${asO4w ? 'o4w' : asMubs ? 'mub' : kind}.zip`;
  const ext = '.' + (asMubs ? 'mub' : kind), packs = new Map();     // file name -> { name, data }: the packages and banks of 'mubsOut'
  const job = audioJob = new SaveJob();
  const box = progressBox(t('batchTitle', ext, items.length), () => { job.cancel(); });
  const out = [], skipped = [], names = new Set(), ofBank = [];     // ofBank: those of `out` whose waves are made of a bank
  const add = (name, data) => {
    let n = name, k = 2;
    while (names.has(n.toLowerCase())) n = name.replace(/(\.[^.]*)?$/, (ext) => ` (${k++})${ext || ''}`);
    names.add(n.toLowerCase());
    out.push({ name: n, data: data instanceof Uint8Array ? data : new Uint8Array(data) });
    return out.at(-1);
  };
  if (items.some((x) => x.repoPath)) await readSampleTree(false);
  try {
    for (let i = 0; i < items.length; i++) {
      const item = items[i], step = (extra) => box.set(t('batchProgress', i + 1, items.length, item.name, extra || ''));
      step();
      try {
        const song = await job.race(songOfItem(item));
        const base = song.name.replace(/\.[^.]*$/, ''), upper = kind.toUpperCase();
        if (kind === 'mua') {
          // an #opl4 song's MUB (msPs); a .mub that is one as it is
          const mub = song.kind === 'muc' ? await exportText(job, song, 'mub') : song.kind === 'mub' ? new Uint8Array(song.data) : null;
          if (!mub || String.fromCharCode(...mub.subarray(0, 4)) !== 'msPs' || mub[5] === 0x32) throw new Error(t('notOpl4Song'));   // (0200: a #mucomsx stream)
          add(`${base}.mub`, mub);
        } else if (asMubs) {
          if (song.kind === 'vgm') throw new Error(t('notMubSong'));
          const mub = song.kind === 'muc' ? await exportText(job, song, 'mub') : new Uint8Array(song.data), pack = kind !== 'mubsOut' ? null : song.kind === 'muc' ? samplesFileOf(song, mub) : song.pack;
          const key = pack?.name.toLowerCase();
          let out = pack ? pack.out || takeSamplesOut(mub, pack.data, pack.name) : null;
          // (OPL4 waves made of its bank: together with the other songs', below)
          if (out && madeOfBank(out.mub)) { ofBank.push(add(`${base}.mub`, mub)); continue; }
          // (another file of the same name: what it does not share with the first stays in the .mub)
          if (out && packs.has(key)) out = takeSamplesOut(mub, packs.get(key).data, pack.name);
          if (out && !packs.has(key)) packs.set(key, pack);
          add(`${base}.mub`, out ? out.mub : mub);
        } else if (kind === 'vgm') {
          if (song.kind === 'muc') add(`${base}.VGM`, await exportText(job, song, 'vgm'));
          else if (song.kind === 'mub') add(`${base}.VGM`, await exportMubVgm(job, song.data));
          else add(song.name, song.data);
        } else {
          const src = song.kind === 'muc' ? { text: song.text, files: song.files } : { data: song.data, vgm: song.kind === 'vgm' };
          const title = song.kind === 'muc' ? tagOf(song.text, 'title') || base : base;
          const r = await renderAudio(job, src, kind, quality, title, song.kind === 'muc' ? tagOf(song.text, 'composer') : '',
            (m) => step(t('audioProgress', clockText(m.seconds), m.loop)));
          add(`${base}.${upper}`, r.data);
        }
      } catch (e) {
        if (job.cancelled) throw e;
        skipped.push({ name: item.name, why: e.message });
      }
    }
    // the songs left out, by why: their names only when there are a few
    const why = [...new Set(skipped.map((x) => x.why))].map((w) => {
      const these = skipped.filter((x) => x.why === w);
      return `${w}: ${these.length <= 3 ? these.map((x) => x.name).join(', ') : t('batchSongs', these.length)}`;
    }).join('; ');
    if (!out.length) { setStatus(t('batchNothing', ext) + (why ? ' ' + why : ''), true); return; }
    if (kind === 'mua') {
      const album = packAlbum(out);
      const before = out.reduce((n, f) => n + f.data.length, 0);
      download(zipName, album, 'application/octet-stream');
      setStatus(t('albumSaved', zipName, out.length, sizeText(album.length), t(before === album.length ? 'albumEven' : before > album.length ? 'albumLess' : 'albumMore', sizeText(Math.abs(before - album.length)))) + (skipped.length ? ' ' + t('batchSkipped', skipped.length, why) : ''), skipped.length > 0);
      return;
    }
    box.set(t('batchZipping', out.length));
    const album = (folder?.split('/').filter(Boolean).pop() || 'ALBUM').replace(/\./g, '_');
    if (asO4w) {
      const name = album, made = albumFolder(out.map((f) => ({ name: f.name, mub: f.data })), name), dir = made.packs[0]?.name.replace(/\.O4W$/, '') || 'ALBUM';
      download(zipName, zip(made.files.map((f) => ({ name: `${dir}/${f.name}`, data: f.data }))), 'application/zip');
      setStatus((made.packs.length ? t('o4wShared', zipName, out.length, made.packs.map((p) => p.name).join(', '), made.kept, made.waves, sizeText(made.after), sizeText(made.before)) : t('o4wNone', zipName, out.length))
        + (made.whole.length ? ' ' + t('o4wWhole', made.whole.join(', ')) : '') + (skipped.length ? ' ' + t('batchSkipped', skipped.length, why) : ''), skipped.length > 0 || made.whole.length > 0);
      return;
    }
    const shared = shareWaves(ofBank.map((f) => ({ name: f.name, mub: f.data })), album, new Set([...packs.values()].map((p) => p.name.replace(/\.[^.]*$/, '').toUpperCase())));
    shared.songs.forEach((x, i) => { ofBank[i].data = x.mub; });
    for (const p of shared.packs) packs.set(p.name.toLowerCase(), p);
    const blob = zip([...out, ...[...packs.values()].map((p) => ({ name: p.name, data: new Uint8Array(p.data) }))]);
    download(zipName, blob, 'application/zip');
    setStatus(t('batchSaved', zipName, out.length, (blob.length / 1048576).toFixed(1)) + (packs.size ? ' ' + t('batchPacks', [...packs.values()].map((p) => p.name).join(', ')) : '') + (shared.whole.length ? ' ' + t('o4wWhole', shared.whole.join(', ')) : '') + (skipped.length ? ' ' + t('batchSkipped', skipped.length, why) : ''), skipped.length > 0);
  } catch (e) {
    setStatus(job.cancelled ? t('audioCancelled', zipName) : t('audioFileFailed', zipName) + e.message, !job.cancelled);
  } finally {
    job.close(); box.close();
    if (audioJob === job) audioJob = null;
  }
}
const clockText = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
// A dialog that shows how a job goes, with Cancel (the ask dialog's box, not answered: closed by the job).
function progressBox(title, onCancel) {
  const dlg = $('askDlg'), box = $('askButtons');
  $('askTitle').textContent = title;
  $('askText').textContent = '';
  $('askText').hidden = false;
  box.innerHTML = '';
  box.classList.remove('choices');
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn';
  b.textContent = t('guardCancel');
  let open = true;
  const cancel = () => { if (open) onCancel(); };
  b.addEventListener('click', cancel);
  box.appendChild(b);
  const onEsc = (e) => { e.preventDefault(); cancel(); };
  dlg.addEventListener('cancel', onEsc);
  dlg.showModal();
  b.focus();
  return { set: (text) => { $('askText').textContent = text; }, close: () => { open = false; dlg.removeEventListener('cancel', onEsc); if (dlg.open) dlg.close(); } };
}
$('save').addEventListener('click', chooseSave);

let exportId = 0;
const pendingExports = new Map();
function exportAs(kind) {
  if (!engineReady) { setStatus(t('loading')); return; }
  const id = ++exportId;
  const name = sourceName.replace(/\.[^.]*$/, '') + (kind === 'vgm' ? '.VGM' : '.MUB');
  pendingExports.set(id, name);
  // a #mucomsx song's MUB is made from the song played through (as far as an hour): it takes longer
  const text = kind === 'mub' ? code.value.split('\x1a')[0] : '';
  setStatus(/^[ \t]*#mucomsx(?![\p{L}\p{Nd}_])/imu.test(text) ? t('exportingMucomsx') : t('exporting', kind));
  askEngine({ type: 'export', id, kind, text: code.value });
}
// A .mub of a song with a #pcm tag: the bank inside the MUB (one file, as MucoMSX's MUC2MUB
// /P), or beside it (MUC2MUB without /P): the MUB without its PCM block and the #pcm file,
// saved together in a ZIP. Without a #pcm tag the MUB is saved as compiled. The last choice
// is the default.
const STORE_MUB_PCM = 'mucplayground.mubPcm';
// What MucoMSX v1.6.1's MUC2MUB refuses in a song that has both OPNA and compact MSX parts (msPb 0104,
// 0106, 0108, 010A), though it plays here; '' when it makes the same MUB. Measured with it: the DATA
// is what is before the tags without 257 bytes of the file's directory, 16,383 at most; and
// each part has one page (12 with the MSX parts' own).
const MSX_MIX_MAX = 16383;
function msxRefuses(bytes) {
  if (bytes.length < 0x20 || !/^msPb01(04|06|08|0A)$/.test(String.fromCharCode(...bytes.subarray(0, 8)))) return '';
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), data = view.getUint32(18, true) - 257;
  return view.getUint16(12, true) > 12 ? t('mubMsxPages') : data > MSX_MIX_MAX ? t('mubMsxData', data, MSX_MIX_MAX) : '';
}
async function saveMub(name, bytes) {
  // 'msPs': a #opl4 song's register stream; its samples are inside, so there is no PCM file to ask about
  // (or, the package's and the bank's, beside it: saveStreamMub)
  // msPs 0200: a #mucomsx song's stream of its own chips (docs/MUCOMSX_STREAM_MUB.TXT); header 09h
  // its chips, 08h bit 3 SCC+, 3Ch the size of its ADPCM block (a 16-byte head, the data, the range table)
  if (bytes.length > 0x40 && String.fromCharCode(...bytes.subarray(0, 8)) === 'msPs0200') {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), at = view.getUint32(0x38, true);
    const adpcm = at && view.getUint32(0x3c, true) >= 16 && at + 16 <= bytes.length ? view.getUint32(at + 8, true) : 0;
    const chips = [bytes[9] & 8 && 'YM2608 (OPNA)', bytes[9] & 0x10 && 'MSX-MUSIC', bytes[9] & 4 && 'PSG', bytes[9] & 0x20 && (bytes[8] & 8 ? 'SCC+' : 'SCC')].filter(Boolean).join(', ');
    if (await saveSamplesOut(name, bytes, pcmNameIn(code.value), 'mubBankText')) return;
    download(name, bytes, 'application/octet-stream');
    setStatus(t('exportedMucomsx', name, bytes.length, chips, adpcm));
    return;
  }
  if (bytes.length > 4 && bytes[0] === 0x6d && bytes[1] === 0x73 && bytes[2] === 0x50 && bytes[3] === 0x73) {
    await saveStreamMub(name, bytes);
    return;
  }
  const tag = attachedTagFile('pcm', 'MUCOMPCM.BIN');
  const refused = msxRefuses(bytes), saved = () => setStatus(t('exported', name, bytes.length) + (refused && ' ' + refused), !!refused);
  if (!tag.tagged) { download(name, bytes, 'application/octet-stream'); saved(); return; }
  const last = store.get(STORE_MUB_PCM) === 'zip' ? 'zip' : 'embed';
  const choice = await ask(t('mubPcmTitle'), t('mubPcmText', tag.name), [
    ['embed', t('mubPcmEmbed'), last === 'embed'],
    ['zip', t('mubPcmZip', tag.name), last === 'zip'],
    ['cancel', t('guardCancel')],
  ]);
  if (choice === 'cancel') { setStatus(t('mubPcmCancelled')); return; }
  store.set(STORE_MUB_PCM, choice);
  if (choice === 'embed') { download(name, bytes, 'application/octet-stream'); saved(); return; }
  // the #pcm file as attached (by its name, or the 8.3 name it was found under)
  const file = tag.file || files.get((shortName83(tag.name) || '').toLowerCase());
  const pcm = file ? new Uint8Array(file.data) : mubPcm(bytes)?.pcm;
  const zipName = name.replace(/\.mub$/i, '') + '.zip';
  const entries = [{ name, data: mubPcm(bytes)?.withoutPcm() ?? bytes }];
  if (pcm) entries.push({ name: tag.name, data: pcm });
  download(zipName, zip(entries), 'application/zip');
  setStatus(t('mubPcmZipped', zipName, name, tag.name) + (refused && ' ' + refused), !!refused);
}

// A stream MUB that plays samples of a file of the song's (the #opl4wavs package of an OPL4 song, the
// #pcm bank of a #mucomsx, #opl4 or OPL4 one) can leave those there, as a #pcm song its bank: inside, a ZIP of the
// two, or the .mub alone (the file is there already, as for the songs that share one). The waves made of a
// bank's ADPCM (#opl4, ADPB) do not stay in the bank: inside, or a ZIP with them in a package of their own
// (a .mub that leaves them in its bank, saved so before, still opens). The last choice is the default. -> false: nothing of that file in it, or inside: save it as compiled.
const STORE_MUB_WAVES = 'mucplayground.mubWaves';
async function saveSamplesOut(name, bytes, own, text, note = '', warn = false) {
  const file = own ? attachedFor(own) : null;
  let out = file ? takeSamplesOut(bytes, file.data, own) : null;
  if (!out) return false;
  const had = store.get(STORE_MUB_WAVES), size = (n) => Math.max(1, Math.round(n / 1024));
  // The waves an OPL4 song has of its #pcm bank can also go beside it as they are made, in a package.
  let alone = readPcmBank(new Uint8Array(file.data)) ? albumFolder([{ name, mub: bytes }], name) : null;
  const share = alone?.packs[0];
  const made = share && madeOfBank(out.mub);
  const last = (['zip', 'mub'].includes(had) && !made) || (had === 'o4w' && share) ? had : 'embed';
  // An OPL4 song with a package: one more choice, the MUB for an MSX (mub-lean.js, mub-eight.js: with its
  // samples in 8 bits, as the package it leaves them in), for any of the places.
  const plain = { mub: bytes, out, own, pack: new Uint8Array(file.data) };
  const lean = text === 'mubO4wText' ? leanBox(plain, size, (x) => {
    for (const b of $('askButtons').querySelectorAll('[data-id]')) if (detail[b.dataset.id]) b.querySelector('small').textContent = detail[b.dataset.id](x);
    const two = $('askButtons').querySelector('[data-id="zip"] b');
    if (two) two.textContent = t('mubO4wZip', x.own);
  }) : null;
  const detail = {       // what each choice says; x: what it would save
    embed: (x) => t('mubO4wEmbedD', size(x.mub.length)),
    zip: (x) => t('mubO4wZipD', size(x.out.mub.length), x.own, size(x.pack.length)),
    mub: (x) => t('mubO4wAloneD', size(x.out.mub.length), x.own),
    o4w: () => t('mubO4wShareD', size(alone.songs[0].mub.length), share.name, size(share.data.length)),
  };
  const choice = await ask(t('mubO4wTitle'), made ? t('mubBankWaveText', own, size(out.bytes)) : t(text, own, out.pieces, size(out.bytes)), [
    ['embed', t('mubO4wEmbed'), last === 'embed', detail.embed(plain)],
    ...made ? [] : [['zip', t('mubO4wZip', own), last === 'zip', detail.zip(plain)],
      ['mub', t('mubO4wAlone'), last === 'mub', detail.mub(plain)]],
    ...share ? [['o4w', t('mubO4wShare', share.name), last === 'o4w', detail.o4w(plain)]] : [],
    ['cancel', t('guardCancel')],
  ], { choices: true, extra: lean?.box });
  if (choice === 'cancel') { lean?.stop(); setStatus(t('mubPcmCancelled')); return true; }
  store.set(STORE_MUB_WAVES, choice);
  const less = await lean?.result();
  if (less) {
    name = name.replace(/(\.mub)?$/i, '_MSX.mub');
    ({ mub: bytes, out, own } = less);
    const ram = ramNote(bytes);
    note = ram.text + t('mubLeanSaved', ...less.sizes.map(size)); warn = ram.warn;
  }
  if (choice === 'embed') {
    if (!less) return false;
    download(name, bytes, 'application/octet-stream');
    setStatus(t('mubLeanFile', name, bytes.length) + note, warn);
    return true;
  }
  if (choice === 'o4w') {
    const share = alone.packs[0];
    const zipped = `${name.replace(/\.mub$/i, '')}.zip`;
    download(zipped, zip(alone.files), 'application/zip');
    setStatus(t('exportedO4wOut', zipped, alone.names[0], alone.songs[0].mub.length, share.name, alone.songs[0].shared) + note, warn);
    return true;
  }
  const zipName = choice === 'zip' ? name.replace(/\.mub$/i, '') + '.zip' : '';
  if (zipName) download(zipName, zip([{ name, data: out.mub }, { name: own, data: (less || plain).pack }]), 'application/zip');
  else download(name, out.mub, 'application/octet-stream');
  setStatus(t('exportedO4wOut', zipName, name, out.mub.length, own, out.pieces) + note, warn);
  return true;
}
// The choice "MUB for an MSX" of that window: made as soon as it is ticked, its size shown (plain: what is
// saved without it). result(): the same of the MUB for an MSX, and sizes: the song's data and its samples
// before and after; or null (not ticked, or nothing smaller).
function leanBox(plain, size, show) {
  const box = document.createElement('label'), tick = document.createElement('input'), words = document.createElement('span'), name = document.createElement('b'), small = document.createElement('small'), says = document.createElement('small');
  box.className = 'ask-check';
  tick.type = 'checkbox';
  name.textContent = t('mubLean'); small.textContent = t('mubLeanD');
  says.className = 'says'; says.setAttribute('aria-live', 'polite');
  words.append(name, small, says);
  box.append(tick, words);
  let job = null, gone = false;
  const make = () => job ||= (async () => {
    const less = await leanMub(plain.mub, { pause: async (done) => {
      if (tick.checked) says.textContent = t('mubLeanBusy', Math.round(done * 100));
      await new Promise((next) => { setTimeout(next); });
      if (gone) throw new Error('stopped');
    } });
    const eight = eightMub(less?.mub || plain.mub), pack = eight && eightPack(plain.pack);
    if (!less && !eight) return null;
    const x = { mub: (eight || less).mub, pack: pack || plain.pack, own: pack ? eightName(plain.own) : plain.own }, u32 = (at) => new DataView(plain.mub.buffer, plain.mub.byteOffset).getUint32(at, true);
    x.out = takeSamplesOut(x.mub, x.pack, x.own);
    x.sizes = [less?.before ?? u32(0x1c), less?.after ?? u32(0x1c), eight?.before ?? u32(0x24), eight?.after ?? u32(0x24)];
    return x.out && x;
  })().catch(() => null);
  tick.addEventListener('change', async () => {
    if (!tick.checked) { says.textContent = ''; show(plain); return; }
    const x = await make();
    if (!tick.checked) return;
    show(x || plain);
    says.textContent = x ? t('mubLeanDone', ...x.sizes.map(size)) : t('mubLeanNone');
  });
  return { box, stop: () => { gone = true; }, result: () => (tick.checked ? make() : null) };
}
// The OPL4 RAM an OPL4 song's MUB needs: the size of its samples (header 24h; docs/OPL4_STREAM_MUB.TXT 4).
function ramNote(bytes) {
  const kb = Math.ceil(new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0x24, true) / 1024);
  return { text: kb > 640 ? t('opl4RamBig', kb) : kb ? t('opl4Ram', kb) : '', warn: kb > 640 };
}
// The .mub of an OPL4 song.
async function saveStreamMub(name, bytes) {
  const { text: ram, warn } = ramNote(bytes);
  // 0102: an OPL4 MML song with rows of the YM2608 or MSX-MUSIC (header 09h, bits 3 and 4)
  const other = bytes[6] === 0x30 && bytes[7] === 0x32 ? [bytes[9] & 8 && 'YM2608 (OPNA)', bytes[9] & 0x10 && 'MSX-MUSIC', bytes[9] & 4 && 'PSG', bytes[9] & 0x20 && 'SCC'].filter(Boolean).join(', ') : '';
  // (a song that plays samples of both a package and a #pcm bank: the package's are the ones asked about)
  const pack = packFile().name, bank = pcmNameIn(code.value), has = (own) => own && attachedFor(own) && takeSamplesOut(bytes, attachedFor(own).data, own);
  if (has(pack) ? await saveSamplesOut(name, bytes, pack, 'mubO4wText', ram, warn) : await saveSamplesOut(name, bytes, bank, 'mubBankText', ram, warn)) return;
  download(name, bytes, 'application/octet-stream');
  setStatus((other ? t('exportedOpl4Other', name, bytes.length, other) : t('exportedOpl4', name, bytes.length)) + ram, warn);
}

let dragDepth = 0;
window.addEventListener('dragenter', (e) => { e.preventDefault(); if (playerMode) return; dragDepth++; $('drop').classList.add('on'); });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('drop').classList.remove('on'); } });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  if (playerMode) return;   // drops belong to the player (on it) in player mode
  dragDepth = 0;
  $('drop').classList.remove('on');
  // The drop's items can only be read now, before anything is awaited.
  const dirs = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry?.()).filter((en) => en?.isDirectory);
  const list = [...e.dataTransfer.files];
  const onList = !$('playlist').hidden && $('playlist').contains(e.target);
  // On a tab of the wave package in the bank: as its Import.
  if (!$('bank').hidden && $('bank').contains(e.target) && bank.k.group && list.length && !dirs.length) {
    const own = new RegExp(`(?:${bank.k.accept.replace(/\./g, '\\.').replace(/,/g, '|')})$`, 'i');
    if (list.every((f) => own.test(f.name))) { await bank.importFiles(list); return; }
  }
  // A folder: playlist mode, with every song in it, to choose from.
  if (dirs.length) {
    const folder = await fromDropEntries(dirs);
    const items = [...folderItems(folder), ...await fileItems(list.filter((f) => !dirs.some((d) => d.name === f.name)))];
    if (!items.length) { setStatus(t('plNoSongs', folder.name), true); return; }
    await openInPlaylist(items);
    return;
  }
  // Playlist mode: songs go to the end of the list; dropped elsewhere, the first one plays.
  if (playlistMode) {
    const items = await fileItems(list);
    if (!items.length) { await openPicked(list, false); return; }
    // Dropped elsewhere a MUC is opened too: ask about your changed song first (cancel: no change).
    const live = onList ? null : newOpen();
    if (live && items[0].kind === 'muc' && !(await guardEditor(live))) return;
    playlist.add(items);
    if (onList) setStatus(t('plAdded', items.length));
    else playItem(items[0], { asked: live.asked });
    return;
  }
  // Attach voice / PCM files first, so a song dropped together with them finds them.
  if (list.some((f) => PLAYABLE.test(f.name))) playlist.setCurrent(null);
  await openPicked(list, true);
});

// ---------- keeping your song safe ----------
// A question with buttons ([id, label, primary]); resolves to the id pressed, 'cancel' when
// the dialog is closed (Esc).
// choices: the buttons one under another, each [id, label, primary, detail] with the label
// in bold and the detail beside it (the Save dialog); the one with id 'cancel' stays a plain button.
// extra: an element between the text and the buttons.
function ask(title, text, buttons, { choices = false, extra = null } = {}) {
  return new Promise((resolve) => {
    const dlg = $('askDlg'), box = $('askButtons');
    $('askTitle').textContent = title;
    $('askText').textContent = text;
    $('askText').hidden = !text;
    box.innerHTML = '';
    box.classList.toggle('choices', choices);
    let answer = 'cancel';
    for (const [id, label, primary, detail] of buttons) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.id = id;
      b.className = 'btn' + (primary ? ' primary' : '') + (id === 'cancel' ? ' cancel' : '');
      if (detail) { b.innerHTML = '<b></b><small></small>'; b.querySelector('b').textContent = label; b.querySelector('small').textContent = detail; }
      else b.textContent = label;
      b.addEventListener('click', () => { answer = id; dlg.close(); });
      box.appendChild(b);
    }
    if (extra) box.before(extra);
    dlg.addEventListener('close', () => { extra?.remove(); resolve(answer); }, { once: true });
    dlg.showModal();
    box.querySelector('.primary')?.focus();
  });
}
// Your song is about to leave the editor. Changed since it was loaded (or your own text from
// an earlier visit): save it as a file, go on without, or cancel. Going on always keeps it
// aside too, with "Bring it back" (the note a share link shows).
// Saving comes first: cancelled or failed, the song stays. When it cannot be kept aside (a
// browser that stores no site data, or no room), that is said and asked about again.
// The answers hold for one open (its live, below) and what they were given for: an open that asks
// when it begins and again just before it replaces the song asks once, unless you typed, changed
// the package or attached a file in between. The next open asks anew.
const editorChanged = () => current === 'mine' && !!code.value.trim() && code.value !== loadedText;
const songToKeep = () => ({ text: code.value, name: sourceName, place: songPlace?.repo || null,
  files: [...files].map(([key, f]) => ({ name: f.name, data: f.data, origin: f.origin || null, ...(packOpen(key) ? { unsaved: true } : {}) })) });
// What was asked about in one open: the text, the packages, and the files there were as it began.
// (settled: all of it, for a share link, which keeps the song aside itself)
const newAsked = (settled = false) => ({ text: settled ? code.value : null, packs: new Set(settled ? [...packSaved.keys()].filter(packOpen).map((key) => packOf(files.get(key).data)) : []), files: [...files.values()], keep: false, lose: false, saved: false, draft: '' });
const filesSame = (list) => list.length === files.size && list.every((f) => files.get(f.name.toLowerCase()) === f);
// Your song cannot be kept aside: save what is not saved, go on and lose it, or stay.
async function askWithoutBackup(text = editorChanged()) {
  const pack = packUnsaved(), name = [text || !pack ? sourceName : '', pack].filter(Boolean).join(', ');
  const a = await ask(t('guardTitle'), t('guardNoBackup', name), [['save', text || !pack ? t('guardSave') : t('packGuardSave', pack), true], ['discard', t('guardLose')], ['cancel', t('guardCancel')]]);
  if (a !== 'save') return a === 'discard';
  if (text || !pack) { if (!(await saveMuc())) return false; }
  for (const key of [...packSaved.keys()]) if (packOpen(key)) savePack(files.get(key).name);
  return true;
}
// The song and its files kept aside once something of them was asked about.
async function keepAside(asked) {
  const { keep, lose } = asked;
  asked.keep = asked.lose = false;
  if (!keep) return true;
  if (await backupStore.put(songToKeep())) { showSharedNote(true); return true; }
  return !lose || askWithoutBackup(editorChanged() && !asked.saved);
}
async function guardEditor(live) {
  const asked = live.asked;
  if (!(await guardDraft(asked))) return false;
  if (!(await guardPack(asked))) return false;
  if (editorChanged() && code.value !== asked.text) {
    const text = code.value;
    const a = await ask(t('guardTitle'), t('guardText', sourceName), [['save', t('guardSave'), true], ['discard', t('guardDiscard')], ['cancel', t('guardCancel')]]);
    if (a === 'cancel') return false;
    asked.saved = a === 'save';
    if (asked.saved) { if (!(await saveMuc())) return false; } else asked.lose = true;
    asked.text = text;
    asked.keep = true;
  } else if (!filesSame(asked.files) && !asked.keep) {
    // A file attached (or taken out) while the open waited: it would go with the song.
    if (await ask(t('guardTitle'), t('guardFiles', sourceName), [['go', t('packGuardGo'), true], ['cancel', t('guardCancel')]]) === 'cancel') return false;
    asked.keep = asked.lose = true;
  }
  asked.files = [...files.values()];
  return keepAside(asked);
}

// Songs being opened: only the one asked for last goes into the editor (a slow one that
// arrives after it is dropped). newOpen() as an open begins; what it returns says whether
// that open is still the newest.
let openSeq = 0;
const newOpen = (asked = newAsked()) => { const id = ++openSeq; return Object.assign(() => id === openSeq, { asked }); };
// Songs coming into a playlist that has songs: a new list, or at the end of this one.
async function askPlaylist(count) {
  if (!playlist.items.length) return 'replace';
  const a = await ask(t('plAskTitle'), t('plAskText', playlist.items.length, count), [['replace', t('plAskReplace'), true], ['append', t('plAskAppend')], ['cancel', t('guardCancel')]]);
  return a === 'cancel' ? null : a;
}

// ---------- player mode ----------
// MDPlayer4Web where the editor is (like the channel view), and the rest of the page inert
// (no clicks, focus or keys) until Player mode is pressed again. Leaving unloads the player,
// so it stops playing; the editor comes back as it was.
const PLAYER_URL = 'https://toughkiddev.github.io/MDPlayer4Mac/MDPlayer4Web/';
let playerMode = false;
function playerLocked() {
  const top = document.querySelector('header.top');
  return [top.querySelector('.back'), $('shareBtn'), top.querySelector('.sizes'), top.querySelector('.lang'),
    document.querySelector('.toolbar'), $('playlist'), $('plSplitter'), document.querySelector('.editor-foot'),
    document.querySelector('main > aside.side'), document.querySelector('body > footer')].filter(Boolean);
}
function setPlayerMode(on) {
  playerMode = !!on;
  if (playerMode) { stopByUser(); closeSuggest(); }
  const frame = $('playerFrame');
  if (playerMode) frame.src = PLAYER_URL; else frame.removeAttribute('src');
  frame.hidden = !playerMode;
  document.body.classList.toggle('player-mode', playerMode);
  for (const el of playerLocked()) el.inert = playerMode;
  $('playerModeBtn').setAttribute('aria-pressed', String(playerMode));
  setStatus(playerMode ? t('playerModeOn') : t('ready'));
  if (!playerMode) { renderGutter(); renderHighlight(); traceDirty = true; }
}
$('playerModeBtn').addEventListener('click', () => setPlayerMode(!playerMode));

// ---------- playlist ----------
// Playlist mode shows the list on the right of the editor / channel view (playlist.js).
let playlistMode = false;
function setPlaylistMode(on) {
  playlistMode = !!on;
  $('playlist').hidden = !playlistMode;
  $('plSplitter').hidden = !playlistMode;
  $('playlistToggle').setAttribute('aria-pressed', String(playlistMode));
  $('drop').dataset.i18n = playlistMode ? 'dropPlaylist' : 'drop';
  $('drop').textContent = t($('drop').dataset.i18n);
  store.set(STORE_PLAYLIST, playlistMode ? '1' : '');
  updateSongButtons();
  // The editor and the channel view are narrower or wider now.
  renderGutter();
  traceDirty = true;
}
$('playlistToggle').addEventListener('click', () => setPlaylistMode(!playlistMode));

const sizeText = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);
const songKind = (name) => (/\.(muc|mgs|mdx)$/i.test(name) ? 'muc' : /\.mub$/i.test(name) ? 'mub' : 'vgm');
// The songs of a folder (only: these paths of it), in path order; each finds its voice / PCM files
// in the folder.
function folderItems(folder, only = null) {
  return folder.entries.filter((e) => PLAYABLE.test(e.path) && (!only || only.includes(e.path)))
    .sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: 'base' }))
    .map((e) => Playlist.item({
      name: e.path.slice(e.path.lastIndexOf('/') + 1), path: (folder.name ? folder.name + '/' : '') + e.path,
      kind: songKind(e.path), folder, folderPath: e.path, load: async () => (await e.get()).arrayBuffer(),
    }));
}
// Dropped files: the songs, each keeping the voice / PCM files dropped with them.
async function fileItems(list) {
  const songs = [], files = [];
  for (const f of list) {
    let data;
    try { data = await f.arrayBuffer(); } catch { continue; }   // a folder among the files
    const kind = kindOf(f.name, data);
    if (kind === 'other') files.push({ name: f.name, data });
    else songs.push({ f, data, kind });
  }
  return songs.flatMap(({ f, data, kind }) => kind === 'album' ? albumItems(f.name, data)
    : [Playlist.item({ name: f.name, path: f.name, kind, files, load: async () => data })]);
}
// The songs of an album (.mua, opl4-album.js): each a stream MUB, read out of it when it plays.
function albumItems(albumName, data) {
  let songs = [];
  try { songs = albumSongs(data) || []; } catch (e) { setStatus(`${t('sampleFailed')}${albumName}: ${e.message || e}`, true); }
  return songs.map((s) => Playlist.item({
    name: s.name.slice(s.name.lastIndexOf('/') + 1), path: `${albumName}/${s.name}`, kind: 'mub', files: [],
    load: async () => s.get(),
  }));
}

// Repository samples (the samples list's folder button): fetched like a picked sample.
function repoItems(paths) {
  return paths.map((path) => Playlist.item({
    name: path.slice(path.lastIndexOf('/') + 1), path: path.slice(SAMPLES_ROOT.length),
    kind: songKind(path), repoPath: path, load: () => fetchRepoFile(path),
  }));
}
// A folder's songs into the playlist: asks whether they replace the list or join it, and
// what to do with your changed song, then shows the first MUC among them in the editor (not
// playing), so the song left from before does not stay there. quiet: no questions (a share
// link, which keeps your song aside itself, and opens the song it names).
async function openInPlaylist(items, { quiet = false } = {}) {
  if (!items.length) return false;
  const mode = quiet ? 'replace' : await askPlaylist(items.length);
  if (!mode) return false;
  const live = newOpen();
  if (!quiet && !(await guardEditor(live))) return false;
  setPlaylistMode(true);
  if (mode === 'replace') playlist.clear();
  playlist.add(items);
  playlist.list.children[playlist.items.length - items.length]?.scrollIntoView({ block: 'start' });
  const first = items.find((x) => x.kind === 'muc');
  if (!quiet && first) await playItem(first, { play: false, asked: live.asked });
  setStatus(t('plAdded', items.length));
  return true;
}

// A playlist song: a MUC into the editor (after asking about your changed song) and played
// unless play is false; a .mub / .vgm played (the editor keeps its song).
// The song becomes the list's current one, and plays, only once it has opened: one that
// cannot be read leaves the list, the editor and what plays as they were. Asked for again
// while it is read (another song clicked), the earlier one is dropped. Your changed song is
// asked about as the open begins and, when you typed while the song was read, again before
// it is replaced (asked: the caller has put the question, and what was answered).
async function playItem(item, { play: start = true, asked = null } = {}) {
  const live = newOpen(asked || undefined);
  if (item.kind === 'muc' && !asked && !(await guardEditor(live))) return;
  if (!live()) return;
  if (item.kind !== 'muc' && !start) return;
  if (item.repoPath) {
    // A sample: into the editor with its voice / PCM files.
    const opened = await loadRepoFile(item.repoPath, { live });
    // (a .mub / .vgm that plays is this open's: playing a file ends the opens before it)
    if (!opened || (opened === true && !live())) return;
    playlist.setCurrent(item);
    if (opened === true && start) play();
    return;
  }
  if (item.folder && item.kind === 'muc') {
    const opened = await loadFolderSong(item.folder, item.folderPath, live);
    if (!opened || (opened === true && !live())) return;
    playlist.setCurrent(item);
    currentFolder = item.folder;
    if (opened === true && start) play();
    return;
  }
  let data;
  try { data = await item.load(); } catch (e) { if (live()) setStatus(t('sampleFailed') + (e.message || e), true); return; }
  if (!live()) return;
  if (item.kind !== 'muc') { playlist.setCurrent(item); playFile(item.name, data, null, { files: item.files, folder: item.folder, path: item.folderPath }); return; }
  const song = readSong(item.name, data, await mdxSideFiles(item.name, data, { files: item.files, folder: item.folder, path: item.folderPath, repo: item.repoPath }));
  if (!song || !live()) return;
  if (!(await guardEditor(live)) || !live()) return;
  playlist.setCurrent(item);
  clearFiles();
  for (const f of item.files || []) attach(f.name, f.data);
  openMuc(song);
  songPlace = null;
  const found = await attachFromKnownFolder(item.name, live);
  if (!live()) return;
  const missing = missingFiles();
  setStatus(openedStatus(found.length ? t('attachedFiles', found.join(', ')) : '', missing.length ? t('stillMissing', missing.join(', ')) : '') || t('ready'));
  scheduleCheck();
  if (start) play();
}

playlist = new Playlist($('playlist'), { t, onPlay: playItem, onShare: () => sharePlaylist(), onChange: () => updateSongButtons() });

// Drag the bar left of the playlist to make it wider or narrower.
$('plSplitter').addEventListener('pointerdown', (e) => {
  const bar = e.currentTarget, work = $('work');
  bar.setPointerCapture(e.pointerId);
  bar.classList.add('drag');
  const move = (ev) => {
    const box = work.getBoundingClientRect();
    const w = Math.round(Math.min(box.width * 0.7, Math.max(180, box.right - ev.clientX)));
    work.style.setProperty('--plw', `${w}px`);
    traceDirty = true;
  };
  const up = () => {
    bar.classList.remove('drag');
    bar.removeEventListener('pointermove', move);
    bar.removeEventListener('pointerup', up);
    store.set(STORE_PLAYLIST_W, work.style.getPropertyValue('--plw'));
    renderGutter();
  };
  bar.addEventListener('pointermove', move);
  bar.addEventListener('pointerup', up);
});

// ---------- engine ----------
let engineReady = false;
let pendingPlay = false;
let engineText = '', engineEnder = null;   // the text the engine was last given; the one its runtime ended on
let worker = startEngine();

function startEngine() {
  const w = new Worker(asset('engine-worker.js'), { type: 'module' });
  w.onmessage = (e) => onEngineMessage(e.data, 'muc');
  w.onerror = (e) => { if (engineReady) setStatus(t('loadFailed') + (e.message || 'worker error'), true); else failEngine(e.message || 'worker error'); };
  w.postMessage({ type: 'boot', language: lang === 'ja' ? 'ja' : 'en', mucomHeadroom });
  return w;
}
// The engine's runtime has ended (out of memory, on a song it could not finish) and would refuse every song from now on:
// another takes its place, with the files and settings this one had. The song it ended on is not checked again by itself.
function restartEngine() {
  halt();
  worker.onmessage = worker.onerror = null;
  worker.terminate();
  engineReady = false;
  engineEnder = engineText;
  pendingExports.clear();
  for (const p of pendingEncodes.values()) p.reject(new Error(t('engineRestarted')));
  pendingEncodes.clear();
  worker = startEngine();
  for (const f of files.values()) worker.postMessage({ type: 'setFile', name: f.name, data: f.data.slice(0) });
  if (romHere) worker.postMessage({ type: 'opl4Rom', data: romHere.slice(0) });
  sendVolumes(worker);
  worker.postMessage({ type: 'speed', value: +$('speed').value / 100 });
  if (sentLoops !== null) worker.postMessage({ type: 'loops', value: sentLoops });
  worker.postMessage({ type: 'scope', on: splitMode === 'scope' });
  if (node) { connectAudio(); worker.postMessage({ type: 'stop' }); }     // (what the old one had still sent ahead goes)
  sharedStatus = { text: t('engineRestarted'), err: true };
  setStatus(sharedStatus.text, true);
}

function onEngineMessage(m, source) {
  switch (m.type) {
    case 'ready':
      if (source === 'vgm') {
        vgmReady = true;
        if (pendingVgm) { connectVgmAudio(); vgmWorker.postMessage({ type: 'playFile', data: pendingVgm }); pendingVgm = null; setStatus(t('playingFile', playingName)); }
        break;
      }
      engineReady = true;
      // A share link's message (opened, or not readable) outlasts the engine's start.
      if (sharedStatus) setStatus(sharedStatus.text, sharedStatus.err); else if (romDropped) setStatus(t('opl4RomDropped', romDropped), true); else setStatus(t('ready'));
      sharedStatus = null;
      if (pendingPlay) { pendingPlay = false; play(); }
      else scheduleCheck();   // (what was opened while the engine loaded has not been checked)
      if (pendingFile) { const f = pendingFile; pendingFile = null; openFile = f; replayFile(); }
      break;
    case 'compiled':
      // A line being played is checked as part of the whole song; keep its messages. And once the
      // text has changed (another song opened, say) this result is not of it: its own check follows.
      const ofThis = m.id === compileId && compileOf === code.value;
      if (ofThis && !(playingRows && m.result.ok) && !playingTrial?.failed) { lastResult = m.result; renderMessages(m.result); }
      if (!m.result.ok && playingTrial?.failed) {
        const { failed } = playingTrial;
        playingTrial = playingRows = null;
        setStatus(t('compileFailedN', m.result.errors.length), true);
        failed(m.result.errors.map((e) => ({ ...messagePosition(e), text: [readableText(e.text.replace(/^\[(?:row|行):\s*-?\d+\s*(?:column|桁):\s*-?\d+\]\s*/i, '')), /^(?:E\d|MSX)/.test(e.code || '') ? explain(e, lang).what : ''].filter(Boolean).join(' — ') })));
        updateLinePlay();
        break;
      }
      if (!m.result.ok) {
        setStatus(failedStatus = t('compileFailedN', m.result.errors.length), true);
        $('nowTitle').textContent = '—';
        $('nowMeta').textContent = '';
        const first = m.result.errors.map(messagePosition).find(Boolean)
          || (m.result.locatedRow > 0 ? { row: m.result.locatedRow, col: 1 } : null);
        if (first && ofThis) goToRow(first.row, first.col, 'err');
      } else {
        setStatus(t('compiled', m.result.ms, m.result.size));
      }
      break;
    case 'started':
      if (source !== active) break;
      $('nowTitle').textContent = m.info.title || playingName || sourceName;
      $('nowMeta').textContent = [m.info.composer, (m.info.chips || '').replace(/=\d+Hz/g, ''), playingName].filter(Boolean).join(' · ');
      if (!playingName) setStatus(`${playingTrial ? t('playingMacro', playingTrial.id) : playingRows ? t('playingLines', ...playingRows) : t('playing')} · ${statusEl.textContent}`);
      // (of a .mub file, completeMub knows: the engine also misses a bank that the song does not play)
      if (m.info.missingPcm && !playingName) setStatus(t('pcmNotFound', m.info.missingPcm), true);
      // (the MUC engine says whether a #opl4 song plays tones of the ROM; a VGM is not looked into)
      // The built-in ROM could not be fetched: said so, not played as if nothing were missing.
      if (m.info.opl4RomMissing) setStatus(t('opl4RomFailed'), true);
      else if (!opl4Rom && (source === 'vgm' ? /YMF278B|OPL4/i.test(m.info.chips || '') : m.info.opl4RomTones)) setStatus(t('opl4RomFree'));
      // a .mub whose package (.o4w) or #pcm bank is not there, or no longer has all of its samples: it plays
      // without them (as MucoMSX's MUBPLAY)
      if (playingName && openFile?.lack) setStatus(lackText(openFile.lack), true);
      if (ctx && ctx.state !== 'running') waitForClick();
      playing = true;
      updateLinePlay();
      updatePause();
      loopCount = 0;
      loopMarks.length = 0;
      traceSession = m.session;
      traceMsx = !!m.info.msx;
      trkPlay.clear();
      fileClock = { f0: 0, p0: 0, speed: +$('speed').value / 100 };
      refreshNoteViews();
      packedTracks = null;
      packedAt.clear();
      playTracks = null;
      playAt.clear();
      traceEvents = [];
      traceIndex = 0;
      traceStale = false;
      clockFrames = 0;
      clockAt = ctx ? ctx.currentTime : 0;
      clearTrace();
      songParts = source === 'muc' ? partsOf(playedText) : [];
      renderParts();
      startChannelView(m, source);
      break;
    case 'loop':
      // The engine renders ahead. Advance the displayed count only once the
      // audio worklet has played this block in the same playback session.
      if (source === active && m.session === traceSession) loopMarks.push(m);
      break;
    case 'checked':
      // Only the newest check counts; an older one describes text that has since changed.
      if (m.id === checkId) { lastResult = m.result; renderMessages(m.result); if (m.result.ok) clearFailed(); }
      break;
    case 'exported': {
      const name = pendingExports.get(m.id);
      pendingExports.delete(m.id);
      if (m.error !== undefined) setStatus(t('exportFailed') + readableText(m.error), true);
      else if (m.kind === 'mub') saveMub(name, new Uint8Array(m.data));
      else {
        download(name, new Uint8Array(m.data), 'application/octet-stream');
        setStatus(t('exported', name, m.data.byteLength));
      }
      break;
    }
    case 'trace':
      if (m.session === traceSession) for (const v of m.events) traceEvents.push(v);
      break;
    case 'scopeChannels':
      if (source === active && m.session === traceSession) {
        // A VGM file's channels, and the OPL4's in a stream .mub on its own, are named by chip
        // (FM1, OPNA SSG2, WAV3 …): coloured one by one.
        scopeColors = new Map((m.channels || []).map((c, i) => [c.name, PART_COLORS[i % PART_COLORS.length]])
          .filter(([name]) => source === 'vgm' || /^(FM|WAV)\d+$|^RHY$/.test(name)));
        if (m.channels?.length) scopeView.setChannels(m.channels); else scopeView.setUnsupported();
      }
      break;
    case 'scope':
      if (source === active && m.session === traceSession) scopeView.push(m.data);
      break;
    case 'chips':
      if (source === cvSource && m.session === cvSession) channelView.push(m.events);
      break;
    case 'levels':
      if (source === cvSource && m.session === cvSession) channelView.pushLevels(m.events);
      break;
    case 'encoded':
      pendingEncodes.get(m.id)?.resolve(new Uint8Array(m.data));
      pendingEncodes.delete(m.id);
      break;
    case 'error':
      if (source === 'vgm' && !vgmReady) setStatus(t('vgmFailed') + m.message, true);
      else if (source === 'muc' && !engineReady) failEngine(m.message);
      else setStatus(readableText(m.message), true);
      break;
  }
  if (m.dead && source === 'muc' && engineReady) restartEngine();
}

// ---------- audio ----------
let ctx = null, node = null, gain = null, analyser = null;
let mixAnalyser = null, mixData = null;   // the output for the scope's mix wave (about 186 ms)
let playing = false, paused = false, loopCount = 0, underruns = 0;
const loopMarks = [];

// iPhone / iPad: Web Audio is silenced by the ringer switch (or iPad's silent mode) unless
// the page declares it plays media, and sound may only start inside a tap. unlockAudio runs
// synchronously at the start of every tap that plays something: it marks the page as a
// media player (navigator.audioSession on Safari 17+, else a silent looping <audio>, which
// moves older iOS to the playback session), then creates or resumes the audio context.
let silentAudio = null;
function silentWavUrl() {
  const frames = 4410, bytes = new Uint8Array(44 + frames);
  const v = new DataView(bytes.buffer);
  const str = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + frames, true); str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 44100, true); v.setUint32(28, 44100, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  str(36, 'data'); v.setUint32(40, frames, true); bytes.fill(128, 44);
  return URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
}
const isAppleTouch = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

function unlockAudio() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* older Safari */ }
  if (isAppleTouch && !navigator.audioSession) {
    if (!silentAudio) { silentAudio = new Audio(silentWavUrl()); silentAudio.loop = true; silentAudio.setAttribute('playsinline', ''); }
    silentAudio.play().catch(() => {});
  }
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: SAMPLE_RATE, latencyHint: 'playback' });
  // 'suspended' before the first tap; iOS also uses 'interrupted' (calls, other apps).
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}

// The audio path, set up once: calls made while it is being set up wait for the same one.
let audioSetup = null;
function ensureAudio() {
  unlockAudio();
  return (audioSetup ||= setUpAudio().catch((e) => { audioSetup = null; throw e; }));
}
async function setUpAudio() {
  // Not awaiting resume(): outside a tap it waits for one, and 'started' asks for it instead.
  if (node) return;
  await ctx.audioWorklet.addModule(asset('pcm-worklet.js'));
  node = new AudioWorkletNode(ctx, 'pcm-player', { numberOfInputs: 0, outputChannelCount: [2] });
  gain = ctx.createGain();
  analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  node.connect(gain).connect(analyser).connect(ctx.destination);
  mixAnalyser = ctx.createAnalyser();
  mixAnalyser.fftSize = 8192;
  gain.connect(mixAnalyser);
  setVolume();
  connectAudio();
  node.port.onmessage = (e) => onAudioMessage(e.data, 'muc');
  drawScope();
}

function connectAudio() {
  const channel = new MessageChannel();
  node.port.postMessage({ type: 'enginePort', port: channel.port1 }, [channel.port1]);
  worker.postMessage({ type: 'audioPort', port: channel.port2 }, [channel.port2]);
}

function onAudioMessage(m, source) {
  if (source !== active || m.session !== traceSession) return;
  {
    if (m.type === 'progress') {
      clockFrames = m.frames;
      clockAt = m.at ?? ctx.currentTime;
      showClock(m.frames);
      if (m.underruns > underruns + 3 && m.playing) setStatus(t('underrun'));
      underruns = m.underruns;
    } else if (m.type === 'ended') {
      showClock(m.frames);
      const rows = playingRows;
      playing = false;
      playingRows = playingTrial = null;
      clearTrace();
      channelView.stop();
      silentAudio?.pause();
      setStatus(t('ended'));
      updateLinePlay();
      updatePause();
      afterSongEnded(rows);
    }
  }
}

function showClock(frames) {
  while (loopMarks.length && loopMarks[0].at <= frames) loopCount = loopMarks.shift().loop;
  const s = frames / SAMPLE_RATE;
  const text = `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
  clockEl.textContent = loopCount > 0 ? `${text} · ${t('loop', loopCount)}` : text;
}

function setVolume() {
  const v = +$('volume').value / 100;
  if (gain) gain.gain.value = v * v;
  keysNode?.port.postMessage({ type: 'gain', value: 0.35 * v * v });
  store.set(STORE_VOLUME, $('volume').value);
}
$('volume').addEventListener('input', setVolume);

// Playback speed, 25–200 %: the tempo changes, the pitch does not (the engines run the
// driver faster or slower). Dragging rests at 100 % for a moment (a detent): while the
// pointer is within SPEED_DETENT pixels of it the slider stays on 100, then moves on.
// Double-click: back to 100 %. Arrow keys step 1 % with no detent.
const SPEED_DETENT = 4;   // px
let speedDragging = false, speedHeld = false;
function setSpeed(percent) {
  const v = Math.max(25, Math.min(200, Math.round(percent)));
  $('speed').value = v;
  $('speedOut').textContent = `${v}%`;
  $('speed').closest('.vol').classList.toggle('off', v !== 100);
  worker.postMessage({ type: 'speed', value: v / 100 });
  vgmWorker?.postMessage({ type: 'speed', value: v / 100 });
}
$('speed').addEventListener('pointerdown', () => { speedDragging = true; });
window.addEventListener('pointerup', () => { speedDragging = false; });
window.addEventListener('pointercancel', () => { speedDragging = false; });
$('speed').addEventListener('input', () => {
  const el = $('speed');
  let v = +el.value;
  const perPx = (+el.max - +el.min) / Math.max(1, el.getBoundingClientRect().width - 16);
  const near = Math.abs(v - 100) <= SPEED_DETENT * perPx;
  if (speedDragging && near) {
    v = 100;
    if (!speedHeld) navigator.vibrate?.(8);   // a small tick where the phone can
  }
  speedHeld = speedDragging && near;
  setSpeed(v);
});
$('speed').addEventListener('dblclick', () => setSpeed(100));

// Editor text size. Everything drawn over the text (line numbers, colouring, error marks,
// playback highlights, suggestions) reads the editor's font, so it all follows.
function setFontSize(value) {
  const size = Math.min(24, Math.max(10, Number(value) || 13.5));
  const editor = $('panes');
  editor.style.fontSize = `${size}px`;
  editor.style.setProperty('--lh', `${Math.round(size * 1.48)}px`);
  $('fontSize').value = size;
  $('fontSizeOut').textContent = size.toFixed(1);
  closeSuggest();
  renderMarks();
  traceDirty = true;
  if (typeof tracker !== 'undefined') tracker.setFontSize(size);
  store.set(STORE_FONT, String(size));
}
$('fontSize').addEventListener('input', (e) => setFontSize(e.target.value));

// Menus size: scales the header, toolbar, side panel, editor footer, footer and the
// samples dialog (CSS --ui). Applied when the slider is released, so the slider does not
// move away from under the pointer while it is dragged.
// A narrow window gets less, so the panels still fit: 100% per 640 px of width (a phone
// stays at 100%, 1280 px and wider allow 200%). The output shows what is applied.
let uiSize = 100;
function applyUiSize() {
  const fits = Math.max(100, Math.floor(window.innerWidth / 640 * 10) * 10);
  const pct = Math.min(uiSize, fits);
  if (document.documentElement.style.getPropertyValue('--ui') !== String(pct / 100)) {
    document.documentElement.style.setProperty('--ui', String(pct / 100));
    // The editor and the channel view get a different width: let them measure again.
    window.dispatchEvent(new Event('resize'));
  }
  $('uiSizeOut').textContent = `${pct}%`;
}
function setUiSize(value) {
  uiSize = Math.min(200, Math.max(100, Math.round((Number(value) || 100) / 10) * 10));
  $('uiSize').value = uiSize;
  store.set(STORE_UI, String(uiSize));
  applyUiSize();
}
$('uiSize').addEventListener('input', (e) => { $('uiSizeOut').textContent = `${e.target.value}%`; });
$('uiSize').addEventListener('change', (e) => setUiSize(e.target.value));
window.addEventListener('resize', applyUiSize);

// rows: [from, to] to play only those rows of the song (see line-play.js).
// playSeq bumps on every Play, file played and Stop: one that is still getting ready (the
// audio path on the first Play, the files of the last visit) when it bumps does not start.
let playSeq = 0;
async function play(rows = null, trial = null) {
  if (!Array.isArray(rows)) rows = trial = null;   // a click event when bound to the button
  const mine = ++playSeq;
  unlockAudio();   // in the tap itself, even while the engine is still loading
  // The channel view a .mub / .vgm opened is showing: Play plays that file (▦ back to the
  // editor, and Play plays the text).
  if (!rows && autoChannels && viewMode === 'channels' && openFile) { replayFile(); return; }
  if (!trial?.failed) { writeEdit(); macroSheet.commit(false); }   // hear what is being edited
  if (!engineReady) { pendingPlay = true; setStatus(t('loading')); return; }
  await filesRestored;
  try {
    await ensureAudio();
  } catch (e) {
    if (mine === playSeq) setStatus(t('audioFailed') + e.message, true);
    return;
  }
  if (mine !== playSeq) return;
  if (missingFiles().length) { await findSongFiles(true); if (mine !== playSeq) return; }
  flushSave();
  halt();
  if (autoChannels) setView('editor');
  active = 'muc';
  playingName = '';
  tellMessagesOf();
  underruns = 0;
  loopCount = 0;
  showClock(0);
  setStatus(t('compiling'));
  playingRows = rows;
  playingTrial = trial;
  updateLinePlay();
  playedText = trial ? trial.text : rows ? lineSnippet(code.value, rows[0], rows[1]) : code.value;
  compileOf = code.value;
  askEngine({ type: 'compile', id: ++compileId, text: playedText, play: true });
}

// ---------- playing a line ----------
// A ▶ at the end of the part line the caret is on plays that line, or the selected lines,
// with the settings the part has there (line-play.js); while it plays it stops instead.
function caretRows() {
  const c = pane.code;
  const from = c.value.slice(0, c.selectionStart).split('\n').length;
  let end = c.selectionEnd;
  // A selection that ends at the start of a line does not include that line.
  if (end > c.selectionStart && c.value[end - 1] === '\n') end--;
  return [from, Math.max(from, c.value.slice(0, end).split('\n').length)];
}
function playLines() {
  const [from, to] = caretRows();
  if (!lines.slice(from - 1, to).some(playsSomething)) return;
  play([from, to]);
}
function updateLinePlay(row) {
  macroEditor.state(!!playingTrial);
  macroSheet.state(playingTrial?.id ?? null);
  const box = $('wave').querySelector('.macro-play');
  if (box) box.textContent = t(playingTrial ? 'macroStop' : 'macroPlay');
  const btn = $('linePlay');
  const code = pane.code;
  if (row === undefined) row = code.value.slice(0, code.selectionStart).split('\n').length;
  const focused = document.activeElement === code || btn.matches(':hover') || document.activeElement === btn;
  const show = focused && viewMode !== 'channels' && !waveEdit && playsSomething(lines[row - 1]);
  if (!show) { btn.hidden = true; return; }
  if (btn.parentElement !== pane.area) pane.area.appendChild(btn);
  const stop = playing && !!playingRows;
  btn.textContent = stop ? '■' : '▶';
  btn.title = stop ? t('lineStop') : t('linePlay');
  btn.setAttribute('aria-label', btn.title);
  btn.classList.toggle('stop', stop);
  const area = btn.parentElement;
  const pt = textPoint(row, (lines[row - 1] || '').length);
  btn.hidden = false;
  if (pt.y + pt.lh < 0 || pt.y > area.clientHeight) { btn.hidden = true; return; }
  btn.style.left = `${Math.max(4, Math.min(pt.x + 10, area.clientWidth - btn.offsetWidth - 6))}px`;
  btn.style.top = `${pt.y + (pt.lh - btn.offsetHeight) / 2}px`;
}
$('linePlay').addEventListener('pointerdown', (e) => e.preventDefault());   // keep the caret in the text
$('linePlay').addEventListener('mousedown', (e) => e.preventDefault());
$('linePlay').addEventListener('click', () => {
  if (playing && playingRows) stopByUser();
  else playLines();
});

// Stop, as asked for: also ends a Play that has not started yet.
function stop() {
  playSeq++;
  halt();
}
function halt() {
  pendingPlay = false;
  pendingFile = null;
  pendingVgm = null;
  if (vgmWorker && vgmReady) vgmWorker.postMessage({ type: 'stop' });
  if (!engineReady) return;
  worker.postMessage({ type: 'stop' });
  traceSession = -1;
  loopMarks.length = 0;
  loopCount = 0;
  showClock(0);
  if (playing) setStatus(t('stopped'));
  playing = false;
  playingRows = playingTrial = null;
  clearTrace();
  channelView.stop();
  cvSession = -1;
  updateLinePlay();
  // A stopped song is not paused any more; the next one finds the audio running.
  if (paused) { paused = false; ctx?.resume().catch(() => {}); }
  updatePause();
}

// ---------- loop button ----------
// once: a song with a loop plays 1+1 (through, then its loop again) and fades out, and the
// playlist's next song follows (after the last one it stops); loop: the song over and over;
// random: the same 1+1, then another song of the playlist at random. Without a playlist of
// two songs or more a song plays 1+1 and stops.
const LOOP_MODES = ['once', 'loop', 'random'];
const LOOP_ICONS = {
  // an arrow up to a bar, with a 1: play through, then stop
  once: '<path d="M3 12h11"/><path d="M10 7.5 14.5 12 10 16.5"/><path d="M19 5v14"/>',
  // two arrows chasing round: again and again
  loop: '<path d="M4 11V9a3 3 0 0 1 3-3h12"/><path d="M16 3l3 3-3 3"/><path d="M20 13v2a3 3 0 0 1-3 3H5"/><path d="M8 21l-3-3 3-3"/>',
  // crossing arrows: shuffled
  random: '<path d="M3 7h3.5c1.6 0 3 .8 3.9 2.1l3.2 5.8c.9 1.3 2.3 2.1 3.9 2.1H20"/><path d="M3 17h3.5c1.4 0 2.7-.7 3.6-1.8"/><path d="M14 8.8c.9-1.1 2.2-1.8 3.6-1.8H20"/><path d="M17.5 4.5 20 7l-2.5 2.5"/><path d="M17.5 14.5 20 17l-2.5 2.5"/>',
};
const STORE_LOOP = 'mucplayground.loopMode';
let loopMode = LOOP_MODES.includes(store.get(STORE_LOOP)) ? store.get(STORE_LOOP) : 'once';
const loopsFor = (mode) => (mode === 'loop' ? 0 : 2);
// Previous, next and the loop button work with a playlist of two songs or more (shown);
// otherwise a song plays once (1+1), whatever the loop button was set to.
const manySongs = () => playlistMode && playlist.items.length > 1;
const playMode = () => (manySongs() ? loopMode : 'once');
let sentLoops = null;
function sendLoops() {
  const n = loopsFor(playMode());
  if (n === sentLoops) return;
  sentLoops = n;
  // the engines end a song after its loops (none: never), from its next loop point
  worker.postMessage({ type: 'loops', value: n });
  vgmWorker?.postMessage({ type: 'loops', value: n });
}
function setLoopMode(mode) {
  loopMode = LOOP_MODES.includes(mode) ? mode : 'once';
  store.set(STORE_LOOP, loopMode);
  $('loopMode').dataset.ready = '1';
  showLoopMode();
  sendLoops();
}
function showLoopMode() {
  const b = $('loopMode'), key = { once: 'loopOnce', loop: 'loopLoop', random: 'loopRandom' }[loopMode];
  b.dataset.mode = loopMode;
  b.disabled = !manySongs();
  b.querySelector('.lm-icon').innerHTML = LOOP_ICONS[loopMode];
  b.querySelector('.lm-label').textContent = t(key);
  b.title = b.disabled ? t('loopOff') : t(key + 'Tip');
  b.setAttribute('aria-label', `${t(key)}: ${b.title}`);
  for (const [id, k] of [['prevSong', 'prevSong'], ['nextSong', 'nextSong']]) {
    $(id).disabled = b.disabled;
    $(id).title = t(k);
    $(id).setAttribute('aria-label', t(k));
  }
}
// The playlist's songs or its mode changed.
function updateSongButtons() {
  if (!$('loopMode').dataset.ready) return;
  showLoopMode();
  sendLoops();
}
$('loopMode').addEventListener('click', () => setLoopMode(LOOP_MODES[(LOOP_MODES.indexOf(loopMode) + 1) % LOOP_MODES.length]));
// A song came to its end by itself (not stopped): what the loop button says comes next.
let randomBag = [];   // ids of the playlist songs not played yet in this round
let playedIds = [];   // the songs played in Random, for Previous
function randomItem() {
  const now = playlist.current?.id;
  randomBag = randomBag.filter((id) => id !== now && playlist.items.some((x) => x.id === id));
  if (!randomBag.length) randomBag = playlist.items.map((x) => x.id).filter((id) => id !== now);
  const id = randomBag.splice(Math.floor(Math.random() * randomBag.length), 1)[0];
  return playlist.items.find((x) => x.id === id) || null;
}
function afterSongEnded(rows) {
  if (playerMode) return;
  const mode = playMode();
  if (mode === 'loop') {
    // the same again: the file, the lines, or the song in the editor
    if (playingName && openFile) replayFile();
    else play(rows);
    return;
  }
  if (rows) return;   // lines played with a line's own button: nothing follows them
  if (mode === 'random') { stepSong(1); return; }
  // once: on to the next song of the playlist, and after its last song it stops
  const at = manySongs() ? playlist.items.indexOf(playlist.current) : -1;
  if (at >= 0 && at < playlist.items.length - 1) stepSong(1);
}
// Previous (-1) / next (1): in the playlist's order, round from the end to the start; in
// Random, another song at random, and back through the ones played.
function stepSong(dir) {
  if (!manySongs()) return;
  const items = playlist.items, now = playlist.current;
  let item;
  if (playMode() === 'random') {
    if (dir < 0) {
      while (playedIds.length && !item) { const id = playedIds.pop(); if (id !== now?.id) item = items.find((x) => x.id === id); }
      if (!item) return;
    } else {
      item = randomItem();
      if (now) playedIds.push(now.id);
    }
  } else {
    const at = now ? items.indexOf(now) : (dir > 0 ? -1 : 0);
    item = items[(at + dir + items.length) % items.length];
  }
  if (item) playItem(item);
}
$('prevSong').addEventListener('click', () => stepSong(-1));
$('nextSong').addEventListener('click', () => stepSong(1));

// ---------- pause ----------
// Pause holds the audio clock: the worklet stops asking for sound, so the engine stops
// rendering ahead, and the playing marks, channel view and clock stay where they are.
// Resume goes on from there; Play compiles and starts again from the top.
function updatePause() {
  const btn = $('pause');
  btn.disabled = !playing;
  btn.setAttribute('aria-pressed', String(paused));
  const label = btn.querySelector('span');
  label.dataset.i18n = paused ? 'resume' : 'pause';   // so a language change keeps it
  label.textContent = t(label.dataset.i18n);
  updatePlayKeys();   // (called at every start and stop of a song)
}
function togglePause() {
  if (!playing || !ctx) return;
  paused = !paused;
  if (paused) {
    ctx.suspend().catch(() => {});
    silentAudio?.pause();
    setStatus(t('paused'));
  } else {
    unlockAudio();   // in the tap: resumes the audio (and the iOS media session)
    setStatus(playingName ? t('playingFile', playingName) : playingTrial ? t('playingMacro', playingTrial.id) : playingRows ? t('playingLines', ...playingRows) : t('playing'));
  }
  updatePause();
}
$('pause').addEventListener('click', togglePause);

// ---------- playing .mub / .vgm files ----------
// A .mub plays on the editor's engine; a .vgm/.vgz on a second engine that is only
// downloaded the first time it is needed. Only one plays at a time.
let vgmWorker = null, vgmReady = false, vgmNode = null, pendingVgm = null;
let active = 'muc';          // which engine's audio the clock and status follow
let playingName = '';

function bootVgm() {
  if (vgmWorker) return;
  setStatus(t('loadingVgm'));
  vgmWorker = new Worker(asset('engine-worker.js', 'engine=vgm'), { type: 'module' });
  vgmWorker.onmessage = (e) => onEngineMessage(e.data, 'vgm');
  vgmWorker.onerror = (e) => setStatus(t('vgmFailed') + (e.message || 'worker error'), true);
  vgmWorker.postMessage({ type: 'boot', language: 'en' });
  vgmWorker.postMessage({ type: 'speed', value: +$('speed').value / 100 });
  vgmWorker.postMessage({ type: 'loops', value: loopsFor(playMode()) });
  vgmWorker.postMessage({ type: 'scope', on: splitMode === 'scope' });
}

function connectVgmAudio() {
  if (vgmNode || !ctx) return;
  vgmNode = new AudioWorkletNode(ctx, 'pcm-player', { numberOfInputs: 0, outputChannelCount: [2] });
  vgmNode.connect(gain);
  const channel = new MessageChannel();
  vgmNode.port.postMessage({ type: 'enginePort', port: channel.port1 }, [channel.port1]);
  vgmWorker.postMessage({ type: 'audioPort', port: channel.port2 }, [channel.port2]);
  vgmNode.port.onmessage = (e) => onAudioMessage(e.data, 'vgm');
}

// The .vgm / .mub file last opened (the channel view shows it): what Share links to.
// data: with its samples (completeMub); lack: what of its package (.o4w) or bank (#pcm) was not there, or null.
let openFile = null;   // { name, data, repoPath, lack }

// ---------- a .mub whose samples stay in the song's package (.o4w) or #pcm bank: mub-outside.js ----------
// Looks for that file where the .mub came from and puts the samples in, so that everything
// after it (playing, .vgm, .mp3, albums) has the .mub as it was compiled.
// from: { files: [{ name, data }] given with it, folder, path (its own in the folder), repoPath }.
// -> { data, pack: { name, data } | null, lack: null | { name, missing, pieces, raw, from } }
// Any other file comes back as it is. Throws when the .mub is damaged.
async function completeMub(name, data, from = {}) {
  let need;
  try { need = samplesOutside(data); } catch { throw new Error(t('o4wListBad', name)); }
  // Any other .mub without the bank its #pcm tag names (MUC2MUB without /P): that is put in whole.
  const plain = need ? null : mubPcmName(new Uint8Array(data));
  if (plain) need = { name: plain };
  if (!need) return { data, pack: null, lack: null };
  const put = plain ? (banks) => {
    const bank = banks.length ? new Uint8Array(banks.at(-1)) : null, mub = readPcmBank(bank) ? mubWithPcm(new Uint8Array(data), bank) : null;
    return { mub: mub || new Uint8Array(data.slice(0)), missing: mub ? 0 : 1, pieces: 1 };
  } : (packs) => putSamplesIn(data, packs);
  const packs = [];
  let made = null;
  const tryPack = (d) => {
    if (!d || made?.missing === 0) return;
    packs.push(d);
    made = put(packs);
  };
  const short = shortName83(need.name)?.toLowerCase(), named = (n) => n.toLowerCase() === need.name.toLowerCase() || n.toLowerCase() === short;
  const inFolder = async (folder, path) => {
    const entry = findRef(folder, path, need.name);
    if (entry) try { tryPack(await (await entry.get()).arrayBuffer()); } catch { /* unreadable: as if not there */ }
  };
  for (const f of from.files || []) if (named(f.name)) tryPack(f.data);
  if (from.folder) await inFolder(from.folder, from.path);
  if (from.repoPath && made?.missing !== 0) {
    const want = from.repoPath.slice(0, from.repoPath.lastIndexOf('/') + 1) + need.name;
    const match = (sampleTree?.files || []).find((f) => f.toLowerCase() === want.toLowerCase()) || want;
    if (safePath(match)) try { tryPack(await fetchRepoFile(match)); } catch { /* not there */ }
  }
  // The files of the song in the editor (it may be the song this .mub was made from).
  if (made?.missing !== 0) tryPack(attachedFor(need.name)?.data);
  // A .mub opened by itself: from the folder opened before, when it is in there.
  if (made?.missing !== 0 && !from.folder && !from.repoPath) {
    const folder = currentFolder || await openRemembered(false).catch(() => null), path = folder && findSong(folder, name);
    if (path) await inFolder(folder, path);
  }
  const pack = packs.length ? { name: need.name, data: packs.at(-1) } : null;
  made ||= put([]);
  return { data: made.mub.buffer, pack, lack: made.missing ? { name: need.name, missing: made.missing, pieces: made.pieces, there: !!pack, bank: !!plain, raw: data, from } : null };
}
const lackText = (lack) => lack.bank ? t(lack.there ? 'pcmDamaged' : 'pcmNotFound', lack.name) : t(lack.there ? 'o4wChanged' : 'o4wNotFound', lack.name, lack.missing, lack.pieces);
// The file last opened once more: one that lacked its package looks for it again.
function replayFile() {
  const f = openFile;
  return f.lack ? playFile(f.name, f.lack.raw, f.repoPath, f.lack.from) : playFile(f.name, f.data, f.repoPath);
}
// A .mub / .vgm opened for Play without playing it yet: the channel view, empty until it plays.
function openFileOnly(name, data, repoPath = null, lack = null) {
  stop();
  playingName = name;
  openFile = { name, data, repoPath, lack };
  tellMessagesOf();
  fileNotes = null;
  setView('channels', true);
  channelView.start([]);
  showClock(0);
  $('nowTitle').textContent = name;
  $('nowMeta').textContent = '';
}
// from: where its package or bank may be, for a .mub without its samples (completeMub).
async function playFile(name, data, repoPath = null, from = {}) {
  openSeq++;   // a song still being opened does not come in over this file
  const mine = ++playSeq;
  unlockAudio();
  const kind = kindOf(name, data);
  if (kind !== 'mub' && kind !== 'vgm') { setStatus(t('unsupported', name), true); return; }
  try { await ensureAudio(); } catch (e) { if (mine === playSeq) setStatus(t('audioFailed') + e.message, true); return; }
  if (mine !== playSeq) return;
  let lack = null;
  if (kind === 'mub') {
    try { ({ data, lack } = await completeMub(name, data, { repoPath, ...from })); }
    catch (e) { if (mine === playSeq) setStatus(e.message || String(e), true); return; }
    if (mine !== playSeq) return;
  }
  halt();
  playedText = '';   // (the editor's song is not what plays: none of its parts are shown)
  playingName = name;
  openFile = { name, data, repoPath, lack };
  tellMessagesOf();
  fileNotes = null;
  underruns = 0;
  loopCount = 0;
  showClock(0);
  setView('channels', true);
  if (kind === 'mub') {
    if (!engineReady) { pendingPlay = false; pendingFile = openFile; setStatus(t('loading')); return; }
    engineText = '';
    active = 'muc';
    worker.postMessage({ type: 'playFile', data: data.slice(0) });
  } else {
    let unpacked = null;
    try { unpacked = await gunzipIfNeeded(new Uint8Array(data)); } catch { /* shown without its notes */ }
    if (mine !== playSeq) return;
    vgmForView = unpacked;
    bootVgm();
    active = 'vgm';
    if (!vgmReady) { pendingVgm = data.slice(0); return; }
    connectVgmAudio();
    vgmWorker.postMessage({ type: 'playFile', data: data.slice(0) });
  }
  setStatus(t('playingFile', name));
  if (ctx.state !== 'running') waitForClick();
}
let pendingFile = null;

// Autoplay rules: a page that has not been clicked yet cannot start sound, and a drop
// does not count as a click. Start on the next click or key instead.
// iOS Safari only counts touchend / click as a tap that may start sound, not pointerdown.
const TAP_EVENTS = ['touchend', 'click', 'keydown'];
function waitForClick() {
  setStatus(t('clickToStart'));
  const resume = () => {
    unlockAudio();
    ctx.resume().then(() => {
      if (ctx.state !== 'running') return;
      setStatus(t('playingFile', playingName || sourceName));
      TAP_EVENTS.forEach((ev) => window.removeEventListener(ev, resume, true));
    });
  };
  TAP_EVENTS.forEach((ev) => window.addEventListener(ev, resume, true));
}

$('play').addEventListener('click', play);
// Stopping by hand also releases the iOS media session (play() starts a new one).
function stopByUser() { stop(); silentAudio?.pause(); }
$('stop').addEventListener('click', stopByUser);

// ---------- colouring, suggestions and checking while typing ----------
let highlightQueued = false;
function renderHighlight() {
  for (const p of shownPanes()) p.highlighter.render(code.value);
}
function scheduleHighlight() {
  if (highlightQueued) return;
  highlightQueued = true;
  requestAnimationFrame(() => { highlightQueued = false; renderHighlight(); });
}

// The text has changed: a check still on its way describes the old text and is not shown
// (the id moves on at once). With nothing in the editor there is nothing to say.
let checkTimer = 0, checkId = 0;
const NO_MESSAGES = { ok: true, errors: [], warnings: [], locatedRow: 0 };
// The status line that a song did not compile goes once the text does, or is empty.
let failedStatus = '';
function clearFailed() {
  if (failedStatus && statusEl.textContent === failedStatus) setStatus(t('ready'));
  failedStatus = '';
}
function scheduleCheck() {
  clearTimeout(checkTimer);
  checkId++;
  if (!code.value.trim()) {
    if (lastResult !== NO_MESSAGES) { lastResult = NO_MESSAGES; renderMessages(NO_MESSAGES); }
    clearFailed();
    return;
  }
  checkTimer = setTimeout(async () => {
    if (!engineReady || !code.value.trim()) return;
    const id = ++checkId;
    if (missingFiles().length) {
      // (a file that takes long to come: the song is checked without it, and again with it)
      const found = findSongFiles();
      if (await Promise.race([found.then(() => false), new Promise((ok) => setTimeout(ok, 3000, true))])) found.then((f) => { if (f.length) scheduleCheck(); });
      if (id !== checkId) return;
    }
    if (code.value !== engineEnder) askEngine({ type: 'check', id, text: code.value });
  }, 700);
}

const suggest = { open: false, items: [], index: 0, prefix: '' };
let suppressSuggest = false;

// After ?VE on a row of OPL4 MML (or in an instrument's {commands}), the tables the song can take by
// number and name, its own first; after @, the instruments or OPL voices. null: none of these.
function ownSuggestions(code) {
  const at = code.selectionStart, before = code.value.slice(code.value.lastIndexOf('\n', at - 1) + 1, at), head = OPL4_KIND.exec(before);
  if (before.includes(';') || !(head || /^#opl4wav(?![A-Za-z0-9_])[^{]*\{[^}]*$/i.test(before) || /^#[ \t]*\*/.test(before))) return null;
  const from = (song) => (song ? t('packFromSong') : t('packFrom', packFile().name));
  const list = (prefix, digits, items) => { const got = items.filter((x) => String(x.n).startsWith(digits)); return got.length ? { prefix, items: got.map((x) => ({ label: x.label, insert: x.label, sig: x.name || from(x.song), desc: [x.name, from(x.song)].filter(Boolean).join(' · ') })) } : null; };
  const m = /\?(VE|KE|PE|KT)(\d*)$/.exec(before);
  if (m) return list(m[0], m[2], tableList(m[1]).map((x) => ({ ...x, label: `?${m[1]}${x.n}` })));
  // ?VL ?PL: the song's lists, by number, with what they hold.
  const l = !/^#opl4wav/i.test(before) && head?.[1] !== 'OP3' && /\?(VL|PL)(\d*)$/.exec(before);
  if (l) {
    const got = noteLists(code.value.split('\n')).filter((x) => x.kind === l[1] && String(x.n).startsWith(l[2])).sort((a, b) => a.n - b.n);
    if (got.length) return { prefix: l[0], items: got.map((x) => { const name = `?${x.kind}${x.n}`, all = x.items.map((y) => y.text).join(' '); return { label: name, insert: name, sig: all.length > 40 ? all.slice(0, 40) + ' …' : all, desc: all }; }) };
  }
  const v = head && /@(\d*)$/.exec(before.slice(head[0].length));
  if (!v) return null;
  if (head[1] === 'OP3') { const own = new Set(songVoices().map((x) => x.n)); return list(v[0], v[1], [...oplVoices()].map(([n, x]) => ({ n, name: x.name, song: own.has(n), label: `@${n}` }))); }
  const mine = new Map(wavTags(code.value).filter((x) => !x.error).map((x) => [x.n, x.name]));
  return list(v[0], v[1], [...[...mine].map(([n, name]) => ({ n, name, song: true })), ...[...packNow()?.instruments || []].filter(([n]) => !mine.has(n)).map(([n, x]) => ({ n, name: x.name, song: false }))].map((x) => ({ ...x, label: `@${x.n}` })));
}
function refreshSuggest(force) {
  const code = pane.code;
  const r = ownSuggestions(code) || suggestionsAt(code.value, code.selectionStart, lang, force);
  if (!r || !r.items.length) { closeSuggest(); return; }
  Object.assign(suggest, { open: true, items: r.items, index: 0, prefix: r.prefix });
  renderSuggest();
}

function closeSuggest() {
  if (!suggest.open) return;
  suggest.open = false;
  $('ac').hidden = true;
}

function renderSuggest() {
  const code = pane.code;
  const box = $('ac');
  if (box.parentElement !== pane.area) pane.area.appendChild(box);
  const list = box.querySelector('ul');
  list.innerHTML = '';
  suggest.items.slice(0, 40).forEach((item, i) => {
    const li = document.createElement('li');
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', String(i === suggest.index));
    li.innerHTML = '<b></b><span></span>';
    li.querySelector('b').textContent = item.label;
    li.querySelector('span').textContent = item.sig || item.desc;
    li.addEventListener('mousedown', (e) => { e.preventDefault(); suggest.index = i; acceptSuggest(); });
    list.appendChild(li);
  });
  box.querySelector('p').textContent = suggest.items[suggest.index].desc || '';
  hideWave();
  // Under the caret, or above it when there is no room below.
  const before = code.value.slice(0, code.selectionStart);
  const row = before.split('\n').length;
  const col = before.length - before.lastIndexOf('\n') - 1 - suggest.prefix.length;
  const pt = textPoint(row, Math.max(0, col));
  box.hidden = false;
  const area = box.parentElement;
  const below = pt.y + pt.lh + 4;
  box.style.left = `${Math.max(4, Math.min(pt.x, area.clientWidth - box.offsetWidth - 4))}px`;
  box.style.top = `${below + box.offsetHeight > area.clientHeight ? Math.max(4, pt.y - box.offsetHeight - 4) : below}px`;
  list.children[suggest.index]?.scrollIntoView({ block: 'nearest' });
}

function acceptSuggest() {
  const code = pane.code;
  const item = suggest.items[suggest.index];
  closeSuggest();
  if (!item) return;
  const end = code.selectionStart;
  const start = end - suggest.prefix.length;
  const caretAt = item.insert.indexOf('$0');
  const text = item.insert.replace('$0', '');
  suppressSuggest = true;
  code.setSelectionRange(start, end);
  // execCommand keeps the browser's own undo history; setRangeText is the fallback.
  if (!document.execCommand('insertText', false, text)) {
    code.setRangeText(text, start, end, 'end');
    code.dispatchEvent(new Event('input'));
  }
  suppressSuggest = false;
  if (caretAt >= 0) code.setSelectionRange(start + caretAt, start + caretAt);
  updateCursor();
}

function onEditorKey(e) {
  if ((e.ctrlKey || e.metaKey) && e.code === 'Space') { e.preventDefault(); refreshSuggest(true); return; }
  if (!suggest.open) return;
  const n = Math.min(suggest.items.length, 40);
  if (e.key === 'ArrowDown') { e.preventDefault(); suggest.index = (suggest.index + 1) % n; renderSuggest(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); suggest.index = (suggest.index + n - 1) % n; renderSuggest(); }
  else if (e.key === 'Tab') { e.preventDefault(); acceptSuggest(); }
  else if (e.key === 'Enter') {
    // Nothing to add (the command is already typed in full): let Enter make a new line.
    const item = suggest.items[suggest.index];
    if (item && item.insert === suggest.prefix) { closeSuggest(); return; }
    e.preventDefault();
    acceptSuggest();
  }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSuggest(); }
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') closeSuggest();
}
for (const p of panes) {
  p.code.addEventListener('keydown', onEditorKey);
  p.code.addEventListener('blur', () => { closeSuggest(); if (!$('wave').matches(':hover')) hideWave(); updateLinePlay(); });
  p.code.addEventListener('click', closeSuggest);
}
document.addEventListener('keydown', (e) => {
  if (playerMode) return;   // the page's keys are off in player mode
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === 'Enter') { e.preventDefault(); playLines(); }
  else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); play(); }
  else if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) { e.preventDefault(); if (macroSheet.commit()) saveMuc(); }
  // (Esc that closed something, or closes a dialog, is not Stop)
  else if (e.key === 'Escape') { if (!e.defaultPrevented && !document.querySelector('dialog[open]')) stopByUser(); }
  else if (e.key === 'F8') { e.preventDefault(); togglePause(); }
  else if (e.key === 'F6' && splitMode === 'bank' && bankReady) {
    // F6: between the text and the bank.
    e.preventDefault();
    if (bank.root.contains(document.activeElement)) pane.code.focus(); else bank.focus();
  } else if (e.key === 'F6' && splitMode === 'macros') {
    e.preventDefault();
    if (macroSheet.root.contains(document.activeElement)) pane.code.focus(); else macroSheet.focus();
  }
});

function drawScope() {
  const canvas = $('scope');
  const g = canvas.getContext('2d');
  const data = new Float32Array(analyser.fftSize);
  const frame = () => {
    const w = canvas.width, h = canvas.height;
    g.clearRect(0, 0, w, h);
    analyser.getFloatTimeDomainData(data);
    g.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--scope').trim() || '#1f5f7a';
    g.lineWidth = 2;
    g.beginPath();
    for (let i = 0; i < w; i++) {
      const v = data[Math.floor(i * data.length / w)];
      const y = h / 2 - v * h * 0.9;
      if (i === 0) g.moveTo(i, y); else g.lineTo(i, y);
    }
    g.stroke();
    updateTrace();
    if (splitMode === 'tracker') updateTrackerPlayhead();
    if (playKeysOn) updateChanKeys();
    // (a VGM file's writes are read from the file: at the song position, which runs at the speed)
    if (viewMode === 'channels') channelView.update(cvSource === 'vgm' ? fileFrame() : playedFrame());
    requestAnimationFrame(frame);
  };
  frame();
}

// ---------- playback position highlighting ----------
// The engine reports, per part, which command in the source it is playing and at which
// audio frame. Those are applied when that frame is actually heard.
let lines = [];
let traceSession = -1, traceEvents = [], traceIndex = 0, traceStale = false, traceDirty = false, traceMsx = false;
let clockFrames = 0, clockAt = 0;
const positions = new Map();     // channel key -> { row, col, len, at }: at, where the text shows it (shownAt)
let songParts = [];              // channel keys of every part the playing song has
let followKey = null;
const measure = document.createElement('canvas').getContext('2d');

function partInfo(key) {
  const chip = Math.floor(key / 1000), ch = key % 1000, part = Math.floor(ch / 10), page = ch % 10;
  // The rows of OPL4 MML (Opl4Mml.cs, Track.TraceKey): 7 OP3A–OP3L, 8 WAVA–WAVX, 9 RHTM and ADPB.
  if (chip >= 7 && chip <= 9) {
    const name = chip === 7 ? 'OP3' + String.fromCharCode(65 + part) : chip === 8 ? 'WAV' + String.fromCharCode(65 + part) : part ? 'ADPB' : 'RHTM';
    return { label: name + (page ? page : ''), color: PART_COLORS[(part + chip) % PART_COLORS.length] };
  }
  const letter = PART_LETTERS[part] || '?';
  // A MUCOMSX song plays its second chip's parts on MSX-MUSIC / PSG and its third's on SCC.
  const prefix = !chip ? '' : traceMsx ? (chip === 1 ? 'MSX' : 'SCC') : `${chip + 1}`;
  return {
    label: prefix + letter + (page ? page : ''),
    color: PART_COLORS[(part + chip * 4) % PART_COLORS.length],
  };
}

// The name a part has in the text (L–V: the second YM2608's).
function partName(key) {
  const name = partInfo(key).label;
  return /^2[A-K]/.test(name) ? String.fromCharCode(name.charCodeAt(1) + 11) + name.slice(2) : name;
}

function holdFollow(p = pane) { p.holdUntil = performance.now() + 4000; }

function clearTrace() {
  positions.clear();
  songParts = [];
  for (const p of panes) p.trace.innerHTML = '';
  renderParts();
}

function expandTabs(text) {
  let out = '';
  for (const ch of text) out += ch === '\t' ? ' '.repeat(4 - (out.length % 4)) : ch;
  return out;
}

function tokenAt(p) {
  const line = lines[p.row - 1] || '';
  const start = Math.min(line.length, p.col - 1), end = start + Math.max(1, p.len);
  return { line, start, end, text: line.slice(start, end) };
}

function playedFrame() {
  if (!ctx) return 0;
  const latency = ctx.outputLatency || ctx.baseLatency || 0;
  const ahead = (ctx.currentTime - clockAt - latency) * SAMPLE_RATE;
  return clockFrames + Math.min(ahead, SAMPLE_RATE * 0.25);
}

function updateTrace() {
  if (!playing || traceStale) return;
  const now = playedFrame();
  const changed = [];
  while (traceIndex + 4 < traceEvents.length && traceEvents[traceIndex] <= now) {
    const key = traceEvents[traceIndex + 1], row = traceEvents[traceIndex + 2];
    traceIndex += 5;
    if (key === -1) { packedTick(row, traceEvents[traceIndex - 5] / SAMPLE_RATE, changed); continue; }
    // Playing some lines: the other part rows only set things up, so they are not shown.
    if (playingRows && (row < playingRows[0] || row > playingRows[1]) && partLine(lines[row - 1])) continue;
    const place = { row, col: traceEvents[traceIndex - 2], len: traceEvents[traceIndex - 1] };
    positions.set(key, { ...place, at: shownAt(key, place) });
    if (splitMode === 'tracker') trackerTrace(key, row, traceEvents[traceIndex - 2], traceEvents[traceIndex - 5] / SAMPLE_RATE);
    changed.push(key);
  }
  if (traceIndex > 50000) { traceEvents = traceEvents.slice(traceIndex); traceIndex = 0; }
  if (changed.length) { follow(changed); renderParts(); traceDirty = true; }
  if (traceDirty) { traceDirty = false; renderTrace(); }
}

// Where the text shows a part that plays `p`: a note inside a macro at the macro's call (*n) on the
// part's own row, not in the macro's definition. Which call it is, the timeline of the played text
// tells: its events are in the order they are played, each with its call. null: not known yet.
let playTracks = null;           // the timeline (partsOf)
const playAt = new Map();        // channel key -> { track, places, index } of the last event met
function shownAt(key, p) {
  if (playingTrial) return p;    // (a macro played alone: in the macro)
  let t = playAt.get(key);
  if (!t) {
    const name = partName(key);
    const track = (playTracks || []).find((x) => x.name === name), places = new Map();
    track?.events.forEach((e, i) => {
      const k = `${e.src.row}:${e.src.col + 1}`;
      if (places.has(k)) places.get(k).push(i); else places.set(k, [i]);
    });
    playAt.set(key, t = { track, places, index: -1 });
  }
  const list = t.places.get(`${p.row}:${p.col}`);
  if (list) t.index = list.find((i) => i > t.index) ?? list[0];
  if (partLine(lines[p.row - 1])) return p;
  const call = list ? t.track.events[t.index].src.call : null;
  if (!call) return list || !macroRow(p.row) ? p : positions.get(key)?.at ?? null;     // (a command in a macro: still at its call)
  return callPlace(call);
}
const callPlace = (call) => ({ row: call.row, col: call.col + 1, len: call.len, macros: call.macros });

// A packed MucoMSX score (?XU, ?FD …) reports its tick instead of source positions: the
// note or rest each part plays at that tick is found in the played text's timeline
// (mml-timeline.js), which counts in the same ticks; a part past its end goes round its
// loop (L, or ?FJ back to a label).
let playedText = '';
let compileId = 0, compileOf = '';   // the last compile for playing, and the editor's text then
let packedTracks = null;
const packedAt = new Map();   // channel key -> index of the event shown
function packedKey(name) {
  const m = /^(MSX|SCC)?([A-K])(\d?)$/.exec(name);
  if (!m) return null;
  return (m[1] === 'MSX' ? 1000 : m[1] === 'SCC' ? 2000 : 0) + PART_LETTERS.indexOf(m[2]) * 10 + (+m[3] || 0);
}
function packedTick(tick, at, changed) {
  if (!packedTracks) {
    try { packedTracks = timeline(playedText).map((tr) => ({ ...tr, key: packedKey(tr.name) })).filter((tr) => tr.key !== null && tr.events.length); } catch { packedTracks = []; }
  }
  for (const tr of packedTracks) {
    let t = tick;
    if (t >= tr.end) {
      if (tr.loopTick === null || tr.end <= tr.loopTick) continue;
      t = tr.loopTick + ((t - tr.end) % (tr.end - tr.loopTick));
    }
    // The last event starting at or before t.
    let lo = 0, hi = tr.events.length - 1, k = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (tr.events[mid].tick <= t) { k = mid; lo = mid + 1; } else hi = mid - 1; }
    if (k < 0 || packedAt.get(tr.key) === k) continue;
    packedAt.set(tr.key, k);
    const src = tr.events[k].src;
    if (playingRows && (src.row < playingRows[0] || src.row > playingRows[1])) continue;
    const place = { row: src.row, col: src.col + 1, len: src.len };
    positions.set(tr.key, { ...place, at: src.call && !playingTrial ? callPlace(src.call) : place });
    if (splitMode === 'tracker') trackerTrace(tr.key, src.row, place.col, at);
    changed.push(tr.key);
  }
}

// With the editor split, the pane you are working in stays put and the other one follows.
function follow(changed) {
  if (!$('follow').checked || playingTrial || !positions.size) return;
  const key = followKey !== null && positions.has(followKey) ? followKey : Math.min(...positions.keys());
  if (!changed.includes(key)) return;
  const now = performance.now();
  for (const p of panes[1].root.hidden ? [panes[0]] : panes.filter((o) => o !== pane)) {
    if (now < p.holdUntil) continue;
    const code = p.code;
    const lh = parseFloat(getComputedStyle(code).lineHeight) || 20;
    const at = positions.get(key).at;
    if (!at) continue;
    const y = (at.row - 1) * lh;
    if (y < code.scrollTop || y > code.scrollTop + code.clientHeight - lh * 2) {
      code.scrollTop = Math.max(0, y - code.clientHeight / 3);
    }
  }
}

function renderTrace() {
  for (const pn of shownPanes()) {
    const code = pn.code;
    const style = getComputedStyle(code);
    measure.font = style.font;
    const lh = parseFloat(style.lineHeight) || 20;
    const padTop = parseFloat(style.paddingTop) || 12, padLeft = parseFloat(style.paddingLeft) || 14;
    let html = '';
    // Following: the definitions of the macros that play, whole. (The view does not go to them.)
    const ids = $('follow').checked ? new Set([...positions.values()].flatMap((p) => (p.at?.macros || []).map((n) => macroMap().resolve(n, isOwnRow(lines[p.at.row - 1]))))) : [];
    for (const id of ids) {
      const d = macroMap().def(id);
      for (let row = d?.row; row <= d?.endRow; row++) {
        const y = padTop + (row - 1) * lh - code.scrollTop;
        if (y < -lh || y > code.clientHeight) continue;
        const line = lines[row - 1], w = measure.measureText(expandTabs(row === d.endRow ? line.slice(0, d.end + 1) : line + ' ')).width;
        html += `<div class="mac" style="left:${padLeft - code.scrollLeft}px;top:${y}px;width:${w}px"></div>`;
      }
    }
    for (const [key, { at: p }] of positions) {
      if (!p || p.row > lines.length) continue;   // (a macro heard before it is written: macroSong)
      const tok = tokenAt(p);
      const x = padLeft + measure.measureText(expandTabs(tok.line.slice(0, tok.start))).width - code.scrollLeft;
      const w = Math.max(measure.measureText(tok.text).width, 6);
      const y = padTop + (p.row - 1) * lh - code.scrollTop;
      if (y < -lh || y > code.clientHeight) continue;
      html += `<div style="--c:${partInfo(key).color};left:${x - 1}px;top:${y}px;width:${w + 2}px"></div>`;
    }
    pn.trace.innerHTML = html;
  }
}

// Every part the song plays, read from its text before it starts, so the row of parts
// has its final size from the first note: parts that have not played yet are shown
// empty instead of being added (and the panels below jumping) while the song plays.
function partsOf(text) {
  // Playing some lines: only the parts written on them.
  const shown = (ev) => !playingRows || (ev.src && ev.src.row >= playingRows[0] && ev.src.row <= playingRows[1]);
  try {
    playTracks = timeline(text);
    return playTracks.filter((tr) => tr.events.some(shown)).map((tr) => packedKey(tr.name)).filter((key) => key !== null);
  } catch { return []; }
}

function renderParts() {
  const list = $('parts');
  list.innerHTML = '';
  for (const key of [...new Set([...songParts, ...positions.keys()])].sort((a, b) => a - b)) {
    const info = partInfo(key);
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.style.setProperty('--c', info.color);
    b.setAttribute('aria-pressed', String(key === followKey));
    b.title = t('followPart', info.label);
    b.innerHTML = '<b></b><code></code>';
    b.querySelector('b').textContent = info.label;
    b.querySelector('code').textContent = positions.has(key) ? tokenAt(positions.get(key)).text.trim() : '';
    b.addEventListener('click', () => {
      followKey = followKey === key ? null : key;
      for (const p of panes) p.holdUntil = 0;
      renderParts();
    });
    li.appendChild(b);
    list.appendChild(li);
  }
}
window.addEventListener('resize', () => { traceDirty = true; });
$('follow').addEventListener('change', () => { traceDirty = true; });

// ---------- samples, read live from the repository ----------
// The Samples folder is listed through the GitHub API and files come from
// raw.githubusercontent.com, so songs appear as soon as they are committed, without
// waiting for the Pages build. The list is cached for 10 minutes (the API allows about
// 60 anonymous requests an hour); samples.json is the fallback when GitHub is unreachable.
const REPO = 'ToughkidDev/MUCOMSX', BRANCH = 'main', SAMPLES_ROOT = 'Samples/';
const TREE_URL = `https://api.github.com/repos/${REPO}/git/trees/${BRANCH}?recursive=1`;
const rawUrl = (path) => `https://raw.githubusercontent.com/${REPO}/${BRANCH}/${path.split('/').map(encodeURIComponent).join('/')}`;
const PLAYABLE = /\.(muc|mgs|mdx|mub|vgm|vgz)$/i;
let sampleTree = null;   // { live, at, files: [path] }

async function readSampleTree(force) {
  if (!force && sampleTree) return sampleTree;
  if (!force) {
    try {
      const cached = JSON.parse(sessionStorage.getItem('mucplayground.tree') || 'null');
      if (cached && Date.now() - cached.at < 10 * 60 * 1000) return (sampleTree = cached);
    } catch { /* storage unavailable */ }
  }
  try {
    const res = await fetch(TREE_URL, { headers: { Accept: 'application/vnd.github+json' } });
    if (!res.ok) throw new Error(res.status);
    const tree = await res.json();
    const files = tree.tree.filter((e) => e.type === 'blob' && e.path.startsWith(SAMPLES_ROOT)).map((e) => e.path);
    sampleTree = { live: true, at: Date.now(), files };
    try { sessionStorage.setItem('mucplayground.tree', JSON.stringify(sampleTree)); } catch { /* ignore */ }
  } catch {
    const files = [];
    for (const g of samples) for (const song of g.songs) files.push(g.dir.replace(/^\.\.\//, '') + song);
    sampleTree = { live: false, at: Date.now(), files };
  }
  return sampleTree;
}

function renderSampleList() {
  if (!sampleTree) return;      // typed in the search box while the list is still being read: it is drawn, with this text, when it comes
  // Templates come first: they are where a new song usually starts.
  fillSongList($('sampleList'), sampleTree.files, $('sampleSearch').value, SAMPLES_ROOT.length,
    (d) => (d.startsWith('Muc/Templates') ? '0' : '1') + d, (path) => { $('samplesDlg').close(); loadRepoFile(path); },
    (paths) => { $('samplesDlg').close(); openInPlaylist(repoItems(paths)); });
}

// The playable files among `paths` as a tree of folders (the path after its first `skip`
// characters), the ones matching `query`; onPick(path) when a song is clicked, and
// onFolder(paths) for the folder button of a folder that holds songs (its songs to the
// playlist). A folder shows its name, not its path, and how many songs are in it and under it;
// one that holds a single folder and nothing else is shown on one row with it ("VGMs/Game").
// Folders start closed but for the first row of ones that only hold folders; what is opened
// and closed is remembered for the list while the page is open, and a search opens all it finds.
function fillSongList(list, paths, query, skip, order, onPick, onFolder = null) {
  query = query.trim().toLowerCase();
  list.innerHTML = '';
  const byName = (a, b) => a.localeCompare(b, undefined, { numeric: true });
  const root = { path: '', dirs: new Map(), songs: [], count: 0 };
  for (const path of paths) {
    if (!PLAYABLE.test(path) || (query && !path.toLowerCase().includes(query))) continue;
    const dir = path.slice(skip, Math.max(skip, path.lastIndexOf('/')));
    let node = root;
    root.count++;
    for (const name of dir ? dir.split('/') : []) {
      if (!node.dirs.has(name)) node.dirs.set(name, { path: node.path ? `${node.path}/${name}` : name, name, dirs: new Map(), songs: [], count: 0 });
      node = node.dirs.get(name);
      node.count++;
    }
    node.songs.push(path);
  }
  if (!root.count) { list.innerHTML = `<p class="s-empty">${t('noMatch')}</p>`; return; }
  const opened = list.openFolders || (list.openFolders = new Map());   // folder path -> open or not, as the user left it
  const songs = (node, into) => {
    if (!node.songs.length) return;
    const ul = document.createElement('ul');
    for (const path of node.songs.sort(byName)) {
      const name = path.slice(path.lastIndexOf('/') + 1);
      const li = document.createElement('li');
      li.innerHTML = '<button type="button"><span></span><span class="ext"></span></button>';
      li.querySelector('span').textContent = name.replace(PLAYABLE, '');
      li.querySelector('.ext').textContent = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
      li.querySelector('button').addEventListener('click', () => onPick(path));
      ul.appendChild(li);
    }
    into.appendChild(ul);
  };
  const folders = (node, into, depth) => {
    for (const first of [...node.dirs.values()].sort((a, b) => byName(order(a.path), order(b.path)))) {
      let dir = first, label = first.name;
      while (!dir.songs.length && dir.dirs.size === 1) { dir = [...dir.dirs.values()][0]; label += '/' + dir.name; }
      const d = document.createElement('details');
      d.open = !!query || (opened.has(dir.path) ? opened.get(dir.path) : depth === 0 && !dir.songs.length);
      d.innerHTML = '<summary><span></span><small></small></summary>';
      d.querySelector('summary span').textContent = label;
      d.querySelector('summary small').textContent = dir.count;
      if (!query) d.addEventListener('toggle', () => opened.set(dir.path, d.open));
      if (onFolder && dir.songs.length) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 's-folder';
        b.textContent = '📂';
        b.title = t('folderToPlaylist', dir.path);
        b.setAttribute('aria-label', b.title);
        // In the summary: open the playlist instead of folding the folder.
        b.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          onFolder([...dir.songs].sort(byName));
        });
        d.querySelector('summary').appendChild(b);
      }
      folders(dir, d, depth + 1);
      songs(dir, d);
      into.appendChild(d);
    }
  };
  folders(root, list, 0);
  songs(root, list);
}

async function openSamples(force) {
  const dlg = $('samplesDlg');
  if (!dlg.open) {
    dlg.showModal();
    // A dialog focuses its first field, the search box; on a touch screen that brings up
    // the keyboard over the list, so start on the close button there instead.
    if (matchMedia('(pointer: coarse)').matches) $('sampleClose').focus();
  }
  $('sampleSource').textContent = t('loadingList');
  if (force) sampleTree = null;
  await readSampleTree(force);
  $('sampleSource').textContent = sampleTree.live
    ? t('liveSource', new Date(sampleTree.at).toLocaleTimeString()) : t('bundledSource');
  renderSampleList();
  // Not on touch screens: the on-screen keyboard would cover most of the list.
  if (!matchMedia('(pointer: coarse)').matches) $('sampleSearch').focus();
}
$('browse').addEventListener('click', () => openSamples(false));
$('sampleRefresh').addEventListener('click', () => openSamples(true));
$('sampleClose').addEventListener('click', () => $('samplesDlg').close());
$('sampleSearch').addEventListener('input', renderSampleList);

async function fetchRepoFile(path) {
  // Latest commit first; the Pages copy is the fallback.
  for (const url of [rawUrl(path), '../' + path.split('/').map(encodeURIComponent).join('/')]) {
    try { const r = await fetch(url, { cache: 'no-cache' }); if (r.ok) return await r.arrayBuffer(); } catch { /* next */ }
  }
  throw new Error(path);
}

// openOnly: a .mub / .vgm is opened in the channel view for Play, not played (a share link
// that does not ask to play).
// live: whether this open is still the newest (another song asked for meanwhile: false, and
// nothing is changed).
async function loadRepoFile(path, { openOnly = false, live = newOpen() } = {}) {
  const name = path.slice(path.lastIndexOf('/') + 1);
  try {
    setStatus(t('loadingSample', name));
    const data = await fetchRepoFile(path);
    if (!live()) return false;
    if (kindOf(name, data) !== 'muc') {
      if (openOnly) {
        const made = await completeMub(name, data, { repoPath: path });
        if (!live()) return false;
        openFileOnly(name, made.data, path, made.lack);
        return 'opened';
      }
      playFile(name, data, path);
      return 'played';
    }
    const song = readSong(name, data, await mdxSideFiles(name, data, { repo: path }));
    if (!song || !live()) return false;
    if (!(await guardEditor(live))) { if (live()) setStatus(engineReady ? t('ready') : t('loading')); return false; }
    if (!live()) return false;
    stop();
    clearFiles();
    converted = song.mgs;
    setSource(song.text);
    attachSongFiles(song);
    sourceName = song.name;
    current = 'repo:' + path;
    const dir = path.slice(0, path.lastIndexOf('/') + 1);
    songPlace = { repo: dir };
    saveSong();
    buildExamples();
    // #voice / #pcm files from the same folder, matched without regard to case.
    // (And the default voice files the song reads without a tag, when the folder has them.)
    for (const [ref, optional] of [...referencedFiles().map((r) => [r, false]), ...defaultRefs().map((r) => [r, true])]) {
      const match = inRepoFolder(dir, ref) || (optional ? null : dir + ref);
      if (!match || (optional && files.has(ref.toLowerCase()))) continue;
      let file = null;
      try { file = await fetchRepoFile(match); } catch { /* listed as missing */ }
      if (!live()) return false;
      // (one you attached under that name meanwhile stays)
      if (file && !isAttached(ref)) attach(ref, file, true, match);
    }
    setStatus(openedStatus() || (engineReady ? t('ready') : t('loading')));
    return true;
  } catch (e) {
    if (live()) setStatus(t('sampleFailed') + e.message, true);
    return false;
  }
}

// ---------- split editor ----------
// transient: a split the page opens by itself for a while (the keys while playing), not kept.
function setSplit(mode, transient = false) {
  splitMode = ['side', 'stack', 'tracker', 'bank', 'manual', 'scope', 'keys', 'macros'].includes(mode) ? mode : 'off';
  // Another split chosen while the keys show for a playing song: they make way until the next song.
  if (!transient && playKeysOn && splitMode !== 'keys') { playKeysOn = false; splitBeforeKeys = null; showKeysPiano(); }
  const box = $('panes');
  const right = ['tracker', 'bank', 'manual', 'scope', 'keys', 'macros'].includes(splitMode);
  // Beside the channel view only the right frame's views split; a second text does not.
  const cv = viewMode === 'channels';
  box.classList.toggle('split-side', (splitMode === 'side' && !cv) || right);
  box.classList.toggle('split-stack', splitMode === 'stack' && !cv);
  box.classList.toggle('split-tracker', right);
  // Tracker / voice bank: the text on the left, the tracker (tracker.js) or the voice bank
  // (bank-view.js) on the right.
  panes[1].root.hidden = splitMode === 'off' || right || cv;
  $('tracker').hidden = splitMode !== 'tracker';
  $('bank').hidden = splitMode !== 'bank';
  $('manual').hidden = splitMode !== 'manual';
  if (splitMode === 'macros') { macroSheet.open(); pointSheet(); } else if (macroSheet.isOpen) macroSheet.close();
  $('macroToggle').setAttribute('aria-pressed', String(splitMode === 'macros'));
  $('manualToggle').setAttribute('aria-pressed', String(splitMode === 'manual'));
  $('trackerToggle').setAttribute('aria-pressed', String(splitMode === 'tracker'));
  // The oscilloscope (scope-view.js): the engine keeps each channel's samples only while it shows.
  $('scopeView').hidden = splitMode !== 'scope';
  $('chanKeys').hidden = splitMode !== 'keys';
  $('scopeToggle').setAttribute('aria-pressed', String(splitMode === 'scope'));
  if (splitMode === 'scope') scopeView.open(); else scopeView.close();
  worker.postMessage({ type: 'scope', on: splitMode === 'scope' });
  vgmWorker?.postMessage({ type: 'scope', on: splitMode === 'scope' });
  markBankButtons();
  if (splitMode === 'tracker') { if (fileMode()) { ensureFileNotes(); tracker.setTracks(fileNotes?.tracks || []); } else tracker.setText(code.value); tracker.layout(); }
  if (splitMode === 'bank') bank.refresh();
  $('splitter').hidden = splitMode === 'off' || (cv && !right);
  $('splitter').setAttribute('aria-orientation', splitMode === 'stack' ? 'horizontal' : 'vertical');
  $('splitModes').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.split === splitMode)));
  if (panes[1].root.hidden && pane === panes[1]) { closeSuggest(); pane = panes[0]; }
  for (const o of panes) o.root.classList.toggle('focused', o === pane && !panes[1].root.hidden);
  if (panes[1].code.value !== code.value) panes[1].code.value = code.value;
  renderGutter();
  renderHighlight();
  for (const p of panes) p.highlighter.scroll(p.code.scrollLeft, p.code.scrollTop);
  traceDirty = true;
  if (!transient) store.set(STORE_SPLIT, splitMode);
  if (splitMode === 'keys') chanKeys.draw();
  if (cv) channelView.applyScale();
}
$('splitModes').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setSplit(b.dataset.split); });

// Drag the bar between the panes to share the space differently; double-click to even it.
$('splitter').addEventListener('pointerdown', (e) => {
  const bar = e.currentTarget;
  bar.setPointerCapture(e.pointerId);
  bar.classList.add('drag');
  const box = $('panes').getBoundingClientRect();
  const move = (ev) => {
    const across = getComputedStyle($('panes')).flexDirection !== 'column';
    const f = across ? (ev.clientX - box.left) / box.width : (ev.clientY - box.top) / box.height;
    $('panes').style.setProperty('--split', `${Math.round(Math.min(0.85, Math.max(0.15, f)) * 1000) / 10}%`);
    renderMarks();
    traceDirty = true;
  };
  const up = () => {
    bar.classList.remove('drag');
    bar.removeEventListener('pointermove', move);
    bar.removeEventListener('pointerup', up);
  };
  bar.addEventListener('pointermove', move);
  bar.addEventListener('pointerup', up);
});
$('splitter').addEventListener('dblclick', () => { $('panes').style.setProperty('--split', '50%'); renderMarks(); traceDirty = true; });

// ---------- channel view ----------
// MDPlayer4Mac's channel view in place of the editor. Playing a .mub or .vgm switches to
// it; while a MUC plays, the button switches between it and the editor.
const channelView = new ChannelView($('chview'));
// The channel faders talk to the MUC engine (MUC and .mub playback).
channelView.onVolume = (chip, id, ch, vol) => worker.postMessage({ type: 'channelVolume', chip, id, ch, vol });
let viewMode = 'editor';
let autoChannels = false;          // opened by playing a file, so a MUC play returns to the editor
let cvSource = null, cvSession = -1;
let vgmForView = null;             // the (decompressed) VGM that is playing, read for the view

// ---------- SCC wave editor and FM voice editor ----------
// Open in place of the text; Apply / Done write the definition back (as one @Wn:{…}
// line, or @Wn and four rows for a 64-sample #SSGExtend wave; the five value lines of an
// FM voice).
const waveEditor = new WaveEditor($('waveEditor'), {
  lang: () => lang,
  onApply: (values) => writeWave(values),
  onClose: () => closeWaveEditor(),
  audio: () => { unlockAudio(); return ctx; },
  volume: () => (+$('volume').value / 100) ** 2,
});

const fmEditor = new FmEditor($('fmEditor'), {
  lang: () => lang,
  onApply: (voice) => writeVoice(voice),
  onClose: () => closeWaveEditor(),
  audio: () => { unlockAudio(); return ctx; },
  volume: () => (+$('volume').value / 100) ** 2,
  colors: () => ({
    line: cssColor('--accent2'), axis: cssColor('--muted'), grid: cssColor('--line'), muted: cssColor('--muted'),
    panel: cssColor('--panel'), bg: cssColor('--code-bg'),
  }),
});

const oplEditor = new OplEditor($('oplEditor'), {
  lang: () => lang,
  onApply: (voice) => writeOplVoice(voice),
  onOnly: (voice) => writeVoiceOnly(voice),
  onClose: () => closeWaveEditor(),
  audio: () => { unlockAudio(); return ctx; },
  volume: () => (+$('volume').value / 100) ** 2,
  listen: oplListen,
  colors: () => ({
    line: cssColor('--accent2'), axis: cssColor('--muted'), grid: cssColor('--line'), muted: cssColor('--muted'),
    panel: cssColor('--panel'), bg: cssColor('--code-bg'),
  }),
});

const wavEditor = new Opl4WaveEditor($('wavEditor'), {
  lang: () => lang,
  onApply: (r) => writeWavInstrument(r),
  tables: () => Object.fromEntries(TABLE_KINDS.map((k) => [k, tableList(k)])),
  onTable: (kind, n) => tableFromWave(kind, n),
  long: (s, many) => askLong(s, many),
  saveFile: (inst, n) => saveEditedFui(inst, n),
  onClose: () => closeWaveEditor(),
  audio: () => { unlockAudio(); return ctx; },
  volume: () => (+$('volume').value / 100) ** 2,
  listen: wavListen,
  colors: () => ({
    line: cssColor('--accent2'), grid: cssColor('--line'), bg: cssColor('--code-bg'), accent: cssColor('--accent'),
    loop: cssColor('--accent', 0.16), bad: cssColor('--err-line', 0.25),
  }),
});

const [tableEditor, stepsEditor] = [[TableEditor, 'tableEditor'], [StepsEditor, 'stepsEditor']].map(([Editor, id]) => new Editor($(id), {
  lang: () => lang,
  onApply: (r) => writeTableDef(r),
  onOnly: (r) => writeTableOnly(r),
  listen: tableListen,
  onClose: () => closeWaveEditor(),
  audio: () => { unlockAudio(); return ctx; },
  volume: () => (+$('volume').value / 100) ** 2,
  colors: tableColors,
}));

const pcmEditor = new PcmEditor($('pcmEditor'), {
  lang: () => lang,
  onApply: (r) => writePcm(r),
  onClose: () => closeWaveEditor(),
  audio: () => { unlockAudio(); return ctx; },
  volume: () => (+$('volume').value / 100) ** 2,
});

const macroEditor = new MacroEditor($('macroEditor'), {
  lang: () => lang,
  song: () => macroMap(),
  onApply: (r) => writeMacro(r),
  onClose: () => closeWaveEditor(),
  listen: (trial) => play([trial.row, trial.row], trial),
  stopListen: () => { if (playingTrial) stopByUser(); },
  length: (text) => Math.max(...timeline(text).map((x) => x.end)) || null,
  openOther: (id) => { const { row, col } = waveEdit; startEdit({ row }, false); Object.assign(waveEdit, { macro: { id }, col }); macroEditor.open(id); macroEditor.root.querySelector('.me-text').focus(); },
});

// The sheet of all macros, right of the text (macro-sheet.js).
const macroSheet = new MacroSheet($('macroSheet'), {
  lang: () => lang,
  song: () => macroMap(),
  write: (id, body) => bySheet(() => putMacro(id, body)),
  remove: (d) => bySheet(() => replaceRows(d.row, d.endRow, null)),
  hear: (id, body, failed) => {
    const map = macroMap(), at = caretMacro(), places = map.places(id), place = places.find((p) => at?.call && p.row === at.row && p.at === at.call.at) || places[0] || map.trials(id)[0];
    if (!place) return;
    const song = macroTrial(map, id, place, body);
    play([place.row, place.row], { id, text: song.text, row: place.row, failed: (errors) => failed(errors, song.at) });
  },
  stop: () => { if (playingTrial) stopByUser(); },
  goTo: (row, col) => { bySheet(() => goToRow(row, col + 1)); pointSheet(false); },
  openFull: (id) => { const d = macroMap().def(id), p = macroMap().places(id)[0]; if (viewMode === 'channels') setView('editor'); openMacroEditor(id, d?.row ?? p.row, d?.col ?? p.at); },
  undo: (redo) => bySheet(() => {
    const had = document.activeElement;
    code.focus({ preventScroll: true });
    undoText(redo);
    had?.focus?.({ preventScroll: true });
  }),
  onClose: () => setSplit('off'),
});
// One step back (or forth) of the song's text. A browser keeps one list for all fields of the page: what was
// typed in the sheet's cells, gone since, is in it too, and is gone over until the text changes.
function undoText(redo) {
  const was = code.value, find = macroSheet.root.querySelector('.ms-find'), said = find?.value;
  for (let i = 0; i < 500 && code.value === was && document.execCommand(redo ? 'redo' : 'undo'); i++);
  if (find && find.value !== said) find.value = said;
}
for (const p of panes) p.code.addEventListener('keydown', (e) => {
  if (!macroSheet.typed || !(e.ctrlKey || e.metaKey) || e.altKey || !/^[zy]$/i.test(e.key)) return;
  e.preventDefault();
  undoText(e.key.toLowerCase() === 'y' || e.shiftKey);
});
// The macro at the caret of the text: { id, def, call, row }, or null.
function caretMacro() {
  const c = (pane.visible ? pane : panes[0]).code, before = c.value.slice(0, c.selectionStart), row = before.split('\n').length;
  if (!/\*/.test(lines[row - 1] || '') && !macroRow(row)) return null;
  const x = macroMap().at(row, before.length - before.lastIndexOf('\n') - 1);
  return x && { ...x, row };
}
let sheetTimer = 0;
function scheduleSheet() {
  if (splitMode !== 'macros') return;
  clearTimeout(sheetTimer);
  sheetTimer = setTimeout(() => { macroSheet.refresh(); pointSheet(); }, 200);
}
// The sheet follows the caret of the text, but not where the sheet itself moves it.
let sheetActs = false;
function bySheet(act) { sheetActs = true; try { act(); } finally { sheetActs = false; } }
function pointSheet(show = true) {
  if (splitMode === 'macros' && !sheetActs && !macroSheet.root.contains(document.activeElement)) macroSheet.point(caretMacro()?.id ?? null, (pane.visible ? pane : panes[0]).code.selectionStart, show);
}
$('macroToggle').addEventListener('click', () => setSplit(splitMode === 'macros' ? 'off' : 'macros'));

function startEdit(def, fm) {
  if (viewMode === 'channels') setView('editor');
  hideWave();
  closeSuggest();
  waveEdit = { row: def.row, fm };
  $('panes').hidden = true;
  document.querySelectorAll('.editor-foot .ed').forEach((el) => { el.hidden = true; });
}
// The wave definition at `row` (waveAt), with the wave a ?WS line takes filled in.
function waveDef(row) {
  const def = waveAt(lines, row, code.value);
  if (def?.form !== 'ws') return def;
  if (def.bank) {
    const f = attachedTagFile('sccvoice', 'SCCVOICE.DAT');
    const bytes = f.file ? new Uint8Array(f.file.data) : null;
    const w = bytes && isScwd(bytes) ? (readScwd(bytes) || []).find((x) => x.n === def.source) : null;
    def.file = f.name;
    if (w) def.values = w.wave.slice();
  } else {
    const src = globalWave(lines, def.source);
    if (src) def.values = src.values;
  }
  return def;
}
function openWaveEditor(def) {
  startEdit(def, false);
  const header = lines[def.row - 1] || '';
  waveEditor.open({ ...def, indent: header.slice(0, def.col) || (def.form === 'wd' ? '' : '  ') });
  $('waveEditor').querySelector('.we-canvas').focus?.();
}
function openFmEditor(def) {
  startEdit(def, true);
  fmEditor.open({ ...def, oldLines: lines.slice(def.row, def.row + 5) });
  $('fmEditor').querySelector('.we-bar button')?.focus?.();
}
// ---------- what an editor holds that is not applied ----------
// (docs/OPL4_MML.TXT 3.6, stage 37) state(): all of it as text; base: as it was opened or last applied; write(): Apply.
let pcmIds = new WeakMap(), pcmIdLast = 0;
const pcmId = (x) => pcmIds.get(x) || (pcmIds.set(x, ++pcmIdLast), pcmIdLast);
const DRAFT = new Map([
  [waveEditor, { name: () => t('draftName').wave, state: () => waveEditor.values.join(), get: () => waveEditor.values.slice() }],
  [fmEditor, { name: () => t('draftName').fm, state: () => JSON.stringify(fmEditor.voice), get: () => fmEditor.voice }],
  [oplEditor, { name: () => t('draftName').opl, state: () => JSON.stringify(oplEditor.voice), get: () => oplEditor.voice }],
  [wavEditor, { name: () => t('draftName').wav(`@${wavEditor.n}`), state: () => `${wavEditor.vol} ${wavEditor.inst.commands?.trim() || ''} ${instrumentState(wavEditor.inst)}`, get: () => wavEditor.result() }],
  ...[tableEditor, stepsEditor].map((ed) => [ed, { name: () => t('draftName').table(`?${ed.table.kind}${ed.table.n}`), state: () => JSON.stringify(ed.result()), get: () => ed.result() }]),
  [macroEditor, { name: () => t('draftName').macro(macroEditor.id), state: () => `${macroEditor.id} ${macroEditor.body}`, get: () => macroEditor.result() }],
  [pcmEditor, { name: () => t('draftName').pcm, state: () => [pcmId(pcmEditor.samples), pcmEditor.rate, pcmEditor.vol, pcmEditor.name].join(), get: () => pcmEditor.result() }],
]);
// Why the last Apply could not be written, in the bank, the editor and the status line until the next one.
let fault = null;
function forgetFault() {
  if (!fault) return;
  const { ed, s, why } = fault;
  fault = null;
  if (s.message === why) { s.message = null; if (bank.isOpen) bank.info(); }
  if (statusEl.textContent === why) setStatus('');
  if (ed.isOpen) ed.say?.('');
}
for (const [ed, d] of DRAFT) {
  const open = ed.open, apply = ed.onApply;
  ed.open = (...a) => { open.apply(ed, a); d.base = d.state(); };
  // (false: it could not be written, and the editor stays as it is)
  ed.onApply = (r) => {
    forgetFault();
    try { if (apply(r) === false) { fault = { ed, s: bank.s, why: bank.s.message }; return false; } } catch (err) {
      const why = String(err.message || err);
      ed.say?.(why); bank.info(why); setStatus(why, true);
      fault = { ed, s: bank.s, why };
      return false;
    }
    d.base = d.state();
    return true;
  };
}
const editorOf = (e) => (e.macro ? macroEditor : e.pcm ? pcmEditor : e.table ? e.table : e.opl ? oplEditor : e.wav || e.pack !== undefined ? wavEditor : e.fm ? fmEditor : waveEditor);
// The editors open (a table's over the instrument's) with something not applied, the uppermost first.
function draftsNow() {
  const out = [];
  for (let e = waveEdit; e; e = e.back) { const ed = editorOf(e); if (DRAFT.get(ed).state() !== DRAFT.get(ed).base) out.push(ed); }
  return out;
}
const draftKey = (list = draftsNow()) => list.map((ed) => DRAFT.get(ed).state()).join('\n');
// Something is about to take the place of what is being edited: apply it, drop it or stay. asked: one open's answers.
async function guardDraft(asked) {
  const el = document.activeElement, inside = waveEdit && [...DRAFT.keys()].some((ed) => ed.root.contains(el));
  if (inside) el.blur();     // (what was typed and not entered counts)
  // A cell of the macro sheet is written; what cannot be is dropped only when asked.
  if (!macroSheet.commit(false)) {
    if (await ask(t('draftTitle'), t('draftText', t('draftName').sheet(macroSheet.edit.id)), [['drop', t('draftDrop')], ['cancel', t('guardCancel'), true]]) !== 'drop') { if (splitMode !== 'macros') setSplit('macros'); macroSheet.commit(); return false; }
    macroSheet.cancel();
  }
  const list = draftsNow(), key = draftKey(list);
  if (!list.length || key === asked.draft) return true;
  const a = await ask(t('draftTitle'), t('draftText', list.map((ed) => DRAFT.get(ed).name()).join(', ')), [['apply', t('draftApply'), true], ['drop', t('draftDrop')], ['cancel', t('guardCancel')]]);
  if (a === 'cancel') { if (inside && el.isConnected) el.focus(); return false; }
  if (a === 'drop') { asked.draft = draftKey(); return true; }
  const had = filesSame(asked.files);
  while (waveEdit) {
    if (!writeEdit()) return false;
    if (!waveEdit.back) break;
    closeWaveEditor();
  }
  // (written into a file of the song: it is kept aside with the song, and not asked about again)
  if (had && !filesSame(asked.files)) asked.keep = asked.lose = true;
  return true;
}
// The file (lower case) the open editor writes to, '': the song's text.
function editFile() {
  const e = waveEdit;
  if (!e) return '';
  if (e.back && e.back.pack !== undefined || e.pack !== undefined || e.ptable || e.pvoice !== undefined) return packFile().name.toLowerCase();
  if (e.op3file) return e.op3file.file.toLowerCase();
  const kind = e.dat ? 'fm' : e.scc !== undefined ? 'scc' : e.pcm && !e.pcm.def ? 'pcm' : '';
  return kind ? (bank.o.kinds[kind].file().name || '').toLowerCase() : '';
}
// That file goes, or another takes its name: the editor of what was in it closes.
function dropEditOf(name) {
  if (waveEdit && editFile() === name.toLowerCase()) while (waveEdit) closeWaveEditor();
}
// Writes what the open editor holds into the song. -> whether it was
function writeEdit() {
  if (!waveEdit) return true;
  const ed = editorOf(waveEdit);
  return ed.onApply(DRAFT.get(ed).get());
}

function writeVoice(voice) {
  if (!waveEdit) return;
  if (waveEdit.dat) { bankWriteVoice(waveEdit.dat, voice, waveEdit.name); return; }
  const def = voiceAt(lines, waveEdit.row);
  if (!def || def.row !== waveEdit.row) return;
  if (def.format === 'brace') {
    const put = writeBraceVoice(def, voice).join('\n'), had = def.brace.src.join('\n');
    const from = lines.slice(0, def.row - 1).reduce((n, l) => n + l.length + 1, 0);
    if (put === had) return;
    writeText(put, from, from + had.length);
    return;
  }
  const old = lines.slice(def.row, def.row + 5);
  const text = formatVoice(voice, old).join('\n');
  const starts = [0];
  for (let i = 0; i < lines.length; i++) starts.push(starts[i] + lines[i].length + 1);
  // The five value lines; a song that ends early gets the missing lines added.
  let from, to, put = text;
  if (def.row < lines.length) {
    const last = Math.min(lines.length, def.row + 5);
    from = starts[def.row];
    to = starts[last - 1] + lines[last - 1].length;
  } else {
    from = to = code.value.length;
    put = '\n' + text;
  }
  if (code.value.slice(from, to) === put) return;
  writeText(put, from, to);
}

function writeWave(values) {
  if (!waveEdit) return;
  if (waveEdit.scc !== undefined) { bankWriteWave(waveEdit.scc, values); return; }
  const def = waveAt(lines, waveEdit.row, code.value);
  if (!def) return;
  // Keep a comment after the definition's last value.
  const last = lines[def.endRow - 1] || '';
  const comment = /;.*$/.exec(last.replace(/^[^;]*?\}/, ''))?.[0] || '';
  const indent = (lines[def.row - 1] || '').slice(0, def.col) || (def.form === 'wd' ? '' : '  ');
  const text = waveEditor.serialize(indent) + (comment ? ' ' + comment : '');
  const starts = [0];
  for (let i = 0; i < lines.length; i++) starts.push(starts[i] + lines[i].length + 1);
  const from = starts[def.row - 1], to = starts[def.endRow - 1] + last.length;
  if (code.value.slice(from, to) === text) return;
  writeText(text, from, to);
}

function closeWaveEditor() {
  if (!waveEdit) return;
  forgetFault();
  // (a table opened from the wave editor: back to it)
  if (waveEdit.back) {
    waveEdit = waveEdit.back;
    for (const ed of [tableEditor, stepsEditor]) if (ed.isOpen) ed.close();
    wavEditor.back();
    return;
  }
  const { row, col = 0 } = waveEdit, wasDat = !!waveEdit.dat || waveEdit.scc !== undefined || !!waveEdit.pcm || !!waveEdit.toBank;
  if (!wasDat && splitMode === 'bank') scheduleBank();
  waveEdit = null;
  if (waveEditor.isOpen) waveEditor.close();
  if (fmEditor.isOpen) fmEditor.close();
  if (oplEditor.isOpen) oplEditor.close();
  if (wavEditor.isOpen) wavEditor.close();
  if (pcmEditor.isOpen) pcmEditor.close();
  if (tableEditor.isOpen) tableEditor.close();
  if (stepsEditor.isOpen) stepsEditor.close();
  if (macroEditor.isOpen) macroEditor.close();
  $('panes').hidden = false;
  showFoot();
  renderGutter();
  renderHighlight();
  traceDirty = true;
  if (wasDat) { bank.refresh(); bank.root.querySelector('.bank-list').focus(); return; }
  if (viewMode !== 'channels') {
    const at = lines.slice(0, row - 1).reduce((n, l) => n + l.length + 1, 0) + Math.min(col, (lines[row - 1] || '').length);
    code.focus();
    code.setSelectionRange(at, at);
    updateCursor();
  }
}
// Leaving the editor any other way keeps what was drawn. -> false: it could not be written, and stays open
function leaveWaveEditor() {
  while (waveEdit) {
    const now = waveEdit;
    if (!writeEdit()) return false;
    closeWaveEditor();
    if (waveEdit === now) return true;
  }
  return true;
}

function setView(mode, auto = false) {
  if (mode === 'channels' && !leaveWaveEditor()) return;
  // The channel view always opens fitted to the frame; Size changes it from there.
  if (mode === 'channels' && viewMode !== 'channels') setZoom(DEFAULT_SCALE);
  viewMode = mode === 'channels' ? 'channels' : 'editor';
  autoChannels = viewMode === 'channels' && auto;
  const channels = viewMode === 'channels';
  if (channels) closeSuggest();
  // The channel view takes the text's place on the left; the right frame (tracker, scope,
  // keys, manual) stays beside it.
  $('panes').hidden = false;
  $('panes').classList.toggle('cv-mode', channels);
  $('paneA').hidden = channels;
  $('chview').hidden = !channels;
  setSplit(splitMode, true);
  showKeysPiano();
  updatePlayKeys();
  refreshNoteViews();
  $('viewToggle').setAttribute('aria-pressed', String(channels));
  showFoot();
  if (!channels) {
    renderGutter();
    renderHighlight();
    traceDirty = true;
  }
}
$('viewToggle').addEventListener('click', () => setView(viewMode === 'channels' ? 'editor' : 'channels'));
// The editor's tools under the frame; with the channel view only the right frame's views.
function showFoot() {
  const channels = viewMode === 'channels';
  document.querySelectorAll('.editor-foot .ed').forEach((el) => { el.hidden = channels && !el.classList.contains('both'); });
  document.querySelector('.editor-foot .cv').hidden = !channels;
}

let zoomIndex = DEFAULT_SCALE;
function setZoom(index) {
  zoomIndex = index >= 0 && index < SCALES.length ? index : DEFAULT_SCALE;
  channelView.setScale(SCALES[zoomIndex]);
  $('cvZoom').textContent = SCALES[zoomIndex] === 'fit' ? t('zoomFit') : `${SCALES[zoomIndex]}%`;
}
$('cvZoom').addEventListener('click', () => setZoom((zoomIndex + 1) % SCALES.length));

// "YM2608:0:7987200;AY8910:0:1789773" from the MUC engine.
const parseChipList = (text) => (text || '').split(';').filter(Boolean).map((entry) => {
  const [type, id, clock] = entry.split(':');
  return { type, id: Number(id) || 0, clock: Number(clock) || 0 };
});

function startChannelView(m, source) {
  cvSource = source;
  cvSession = m.session;
  if (source === 'vgm') channelView.start([], [], vgmForView);
  else {
    // The MUC engine names SCC+ in its description; the chip list says K051649 either way.
    const plus = /SCC\+/.test(m.info.chips || '');
    const list = parseChipList(m.info.chipList);
    // A chip without a panel is named beside the others. The faders are for the chips that
    // sound: a #opl4 song's or stream MUB's OPL4, PSG and SCC.
    channelView.start(list.map((c) => (c.type === 'K051649' && plus ? { ...c, label: 'K052539' } : c)),
      list.filter((c) => !PANELS[c.type]).map((c) => c.type));
  }
}

// ---------- keys mode ----------
// A piano under the editor (keyboard.js), sounding through its own low-latency
// AudioContext and synthesizer (keys-worklet.js). The sound follows the part the caret is
// in: its FM voice (inline definition), SCC wave, the SSG square or noise for rhythm; or
// pick a voice / wave of the song.
let keysOpen = false, keysCtx = null, keysNode = null, keysReady = null, keysSource = 'auto';
const keyboard = new Keyboard($('keys'), {
  t,
  onNote: (on, midi) => keyNote(on, midi),
  onClose: () => setKeys(false),
  onSource: (v) => { keysSource = v; saveKeys(); },
  onFocus: (focused) => { if (focused) keysCtx?.resume().catch(() => {}); },
});

function saveKeys() { store.set(STORE_KEYS, JSON.stringify({ open: keysOpen, octave: keyboard.octave, source: keysSource })); }

function ensureKeysAudio() {
  if (keysReady) return keysReady;
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* older Safari */ }
  keysCtx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
  keysReady = keysCtx.audioWorklet.addModule(asset('keys-worklet.js')).then(() => {
    keysNode = new AudioWorkletNode(keysCtx, 'keys-synth', { numberOfInputs: 0, outputChannelCount: [2] });
    keysNode.connect(keysCtx.destination);
    keysSent = new WeakMap();
    setVolume();
  }).catch((e) => { keysReady = null; setStatus(t('audioFailed') + e.message, true); });
  return keysReady;
}

function setKeys(open) {
  keysOpen = open;
  $('keysToggle').setAttribute('aria-pressed', String(open));
  showKeysPiano();
  updatePlayKeys();
  if (open) {
    ensureKeysAudio();
    keysCtx?.resume().catch(() => {});
    refreshKeySources();
    keyboard.focus();
  } else {
    keyboard.releaseAll();
    keysNode?.port.postMessage({ type: 'allOff' });
  }
  saveKeys();
  // The editor got shorter or taller.
  renderMarks();
  traceDirty = true;
  updateWave();
}
$('keysToggle').addEventListener('click', () => setKeys(!keysOpen));

// The parts a part name plays (as silence-check.js reads them): 'A', 'MSXD', 'SCCB' …
function partTokens(name) {
  // (an OPL4 MML row is one part, whatever its page: OP3A, WAVC, RHTM, ADPB)
  const own = /^(OP3[A-L]|WAV[A-X]|RHTM|ADPB)[0-9]?$/.exec(name);
  if (own) return [own[1]];
  if (name.startsWith('SCC')) return [...name.slice(3).replace(/[0-9]/g, '')].map((l) => 'SCC' + l);
  if (name.startsWith('MSX')) return [...name.slice(3).replace(/[0-9]/g, '')].map((l) => 'MSX' + l);
  return [...name.replace(/[0-9]/g, '')];
}

function inlineVoices() {
  const found = new Map();
  lines.forEach((l, i) => {
    if (!/^ .@\d+[ \t]*(?:;.*)?$/.test(l)) return;
    const v = voiceAt(lines, i + 1);
    if (v && !v.problems.length && !found.has(v.id)) found.set(v.id, { fb: v.fb, alg: v.alg, ops: v.ops });
  });
  // MUCOM88's brace voices too (@n:{ FB,ALG, nine values x 4 [,"name"] }: 38 values; the OP3
  // rows that play YM2608 voices pick these). 26 or 50 values are an OPL voice: not here.
  const text = lines.join('\n');
  for (const m of text.matchAll(/@(\d+)[ \t]*:[ \t]*\{([^}]*)\}/g)) {
    if (text.slice(text.lastIndexOf('\n', m.index) + 1, m.index).includes(';')) continue;
    const v = m[2].split('\n').map((l) => l.replace(/"[^"]*"/g, '').split(';')[0]).join(',').split(',').map((x) => x.trim()).filter((x) => x !== '').map(Number);
    if (v.length !== 38 || v.some((x) => !Number.isInteger(x) || x < 0) || found.has(+m[1])) continue;
    found.set(+m[1], { fb: v[0], alg: v[1], ops: [0, 1, 2, 3].map((k) => Object.fromEntries(FM_FIELDS.map((f, i) => [f, v[2 + k * 9 + i]]))) });
  }
  return found;
}

function songWaves() {
  const found = new Map();
  lines.forEach((l, i) => {
    if (!/^[ \t]+@W\d+|^[ \t]*\?W[DS]/.test(l)) return;
    const w = waveDef(i + 1);
    if (!w || found.has(w.id) || w.values.length !== w.expected || !w.values.every(Number.isFinite)) return;
    // A 64-sample #SSGExtend wave is played as 32, averaging pairs like the player.
    const v = w.expected === 64 ? Array.from({ length: 32 }, (_, k) => (w.values[2 * k] + w.values[2 * k + 1]) / 2) : w.values;
    found.set(w.id, v.map((x) => Math.max(-128, Math.min(127, x)) / 128));
  });
  return found;
}

const SQUARE = Array.from({ length: 32 }, (_, i) => (i < 16 ? 0.6 : -0.6));

// What the caret's part sounds like: { inst, label }.
function caretInstrument(voices, waves) {
  const c = pane.code;
  let row = c.value.slice(0, c.selectionStart).split('\n').length;
  let p = null;
  for (; row >= 1 && !p; row--) p = partLine(lines[row - 1]);
  if (!p) return { inst: { kind: 'fm', voice: INIT_VOICE }, label: t('keysDefault') };
  return partInstrument(partTokens(p.name)[0], row + 1, voices, waves);
}

// What a part (token: 'A', 'MSXD', 'SCCB' …) sounds like at a row: { inst, label }.
// Sample n of the song's attached #pcm bank (n as the K part and ADPB count it: readPcmBank's n),
// or null. Kept while the file stays the same.
let bankMemo = { data: null, entries: [] };
function bankSample(n) {
  if (n === null) return null;
  const f = attachedTagFile('pcm', 'MUCOMPCM.BIN');
  if (!f.file) return null;
  if (bankMemo.data !== f.file.data) {
    let entries = [];
    try { entries = (readPcmBank(new Uint8Array(f.file.data))?.entries || []).filter((e) => e.adpcm && e.adpcm.length); } catch { /* not a bank: the compiler will say so */ }
    bankMemo = { data: f.file.data, entries };
  }
  return bankMemo.entries.find((e) => e.n === n) || null;
}
function partInstrument(token, at, voices, waves) {  // The last @n this part used up to the caret's line.
  let id = null;
  for (let r = 1; r <= at; r++) {
    const q = partLine(lines[r - 1]);
    if (!q || !partTokens(q.name).includes(token)) continue;
    for (const m of q.body.split(';')[0].matchAll(/@(\d+)/g)) id = +m[1];
  }
  // The OPL4 MML rows: an OP3 row sounds with the OPL voice it picks (a sketch of it, as the FM
  // voices are), or the YM2608 voice of a compat row, or the default one; a WAV row with its
  // #opl4wav instrument's samples (a ROM tone, or a file that is not there: a sine); ADPB as a
  // sine and RHTM as noise.
  if (token === 'RHTM') return { inst: { kind: 'noise' }, label: `${token} · ${t('keysNoise')}` };
  if (token.startsWith('WAV') && id !== null) {
    const tags = wavTags(code.value);
    if (tags.some((x) => x.n === id && !x.error) || getPack(id)) {
      const made = wavInstrument(id, tags);
      if (made.inst.samples.length) return { inst: { kind: 'opl4wav', made }, label: `${token} · @${id}${made.inst.name ? ' ' + made.inst.name : ''}` };
    }
  }
  if (token === 'ADPB') { const hit = bankSample(id); if (hit) return { inst: { kind: 'adpcm', adpcm: hit.adpcm }, label: `${token} · @${id}${hit.name ? ' ' + hit.name : ''}` }; }
  if (token === 'ADPB' || token.startsWith('WAV')) return { inst: { kind: 'sine' }, label: `${token} · ${t('keysSine')}` };
  if (token.startsWith('OP3')) {
    const opl = id !== null ? oplVoices().get(id) : null;
    if (opl) return { inst: { kind: 'opl', voice: opl }, label: `${token} · OPL @${id}${opl.name ? ' ' + opl.name : ''}` };
    const voice = id !== null ? voices.get(id) : null;
    return voice ? { inst: { kind: 'fm', voice }, label: `${token} · FM @${id}` } : { inst: { kind: 'fm', voice: INIT_VOICE }, label: `${token} · ${t('keysDefault')}` };
  }
  const letter = token.startsWith('SCC') || token.startsWith('MSX') ? token[3] : token;
  if (token.startsWith('SCC')) {
    const wave = id !== null ? waves.get(id) : null;
    return wave ? { inst: { kind: 'wave', table: wave }, label: `${token} · @W${id}` } : { inst: { kind: 'wave', table: SQUARE }, label: `${token} · ${t('keysSsg')}` };
  }
  if ('DEF'.includes(letter)) return { inst: { kind: 'wave', table: SQUARE }, label: `${token} · SSG` };
  if (letter === 'G') return { inst: { kind: 'noise' }, label: `${token} · ${t('keysNoise')}` };
  if (letter === 'K') {
    const hit = bankSample(id);
    return hit ? { inst: { kind: 'adpcm', adpcm: hit.adpcm }, label: `${token} · @${id}${hit.name ? ' ' + hit.name : ''}` } : { inst: { kind: 'sine' }, label: `${token} · ${t('keysSine')}` };
  }
  // FM; MSX-MUSIC's built-in voices are not modelled, so they get the default voice too.
  const voice = !token.startsWith('MSX') && id !== null ? voices.get(id) : null;
  return voice ? { inst: { kind: 'fm', voice }, label: `${token} · FM @${id}` } : { inst: { kind: 'fm', voice: INIT_VOICE }, label: `${token} · ${t('keysDefault')}` };
}

// The song's OPL voices by number: the brace voices written in it, then those of its #opl3voice
// files (a text of voices, or with a number one Furnace instrument). Kept while the text and
// the files stay the same.
let oplMemo = { text: null, files: null, value: new Map() };
function oplVoices() {
  const text = code.value, pack = packFile();
  // (a song with a package takes them from it, and not from #opl3voice files)
  const tags = pack.name ? [] : [...text.matchAll(/^#opl3voice[ \t]+([^;\n]+)/gim)].map((m) => m[1].split(',').map((x) => x.trim().replace(/^"|"$/g, '')));
  const refs = tags.map((p) => files.get((p.at(-1) || '').split(/[\\/]/).pop().toLowerCase())?.data ?? null);
  if (pack.name) refs.push(pack.file?.data ?? null);
  if (oplMemo.text === text && oplMemo.files.length === refs.length && oplMemo.files.every((r, i) => r === refs[i])) return oplMemo.value;
  const value = new Map(parseOplVoices(text).voices);
  if (pack.name) for (const [n, x] of packNow()?.voices || []) { const v = value.has(n) ? null : voiceDef(x); if (v) value.set(n, v); }
  tags.forEach((p, i) => {
    if (!refs[i]) return;
    try {
      if (p.length > 1) { const n = Number(p[0]); if (Number.isInteger(n) && !value.has(n)) value.set(n, readOplFui(new Uint8Array(refs[i])).voice); }
      else for (const [n, v] of parseOplVoices(new TextDecoder().decode(refs[i])).voices) if (!value.has(n)) value.set(n, v);
    } catch { /* a file the compiler will speak of */ }
  });
  oplMemo = { text, files: refs, value };
  return value;
}
// (for the tracker and ▶ a row: a number that is none of them plays a voice of the YM2608. Of a file that is not here
// nothing is known: its numbers count as OPL voices.)
oplVoiceSource((n) => oplVoices().has(n) || oplMemo.files.includes(null));
// A note on the keys' synthesizer. A WAV row's instrument becomes the sample of the note
// (its key ranges choose), handed to the synthesizer once.
let keysSent = new WeakMap(), keysSampleId = 0;
function keysNoteOn(id, midi, inst) {
  if (inst.kind === 'opl4wav') {
    const hit = noteSample(inst.made.inst, midi);
    if (!hit || !hit.sample.data.length) inst = { kind: 'sine' };
    else {
      const s = hit.sample;
      let key = keysSent.get(s.data);
      if (!key) {
        key = ++keysSampleId;
        keysSent.set(s.data, key);
        keysNode.port.postMessage({ type: 'sample', key, data: Int16Array.from(s.data) });
      }
      const made = inst.made.inst, lfo = made.lfo || {};
      inst = { kind: 'sample', key, rate: hit.rate, loopStart: s.loopStart ?? -1, loopEnd: s.loopEnd ?? -1, gain: Math.min(1, ((inst.made.volume ?? 100) * hit.volume) / 10000),
        env: made.env ? { AR: made.env.AR, D1R: made.env.D1R, DL: made.env.DL, D2R: made.env.D2R, RR: made.env.RR } : null,
        lfoHz: LFO_HZ[lfo.LFO & 7], vibCents: VIB_CENTS[lfo.VIB & 7], amDb: AM_DB[lfo.AM & 7] };
    }
  }
  if (inst.kind === 'adpcm') {
    // A sample of the #pcm bank, decoded once: the YM2608 plays it at the note's delta-N (the K
    // part's table: o1c is the rate it was made for, each octave above halves it).
    let key = keysSent.get(inst.adpcm);
    if (!key) {
      key = ++keysSampleId;
      keysSent.set(inst.adpcm, key);
      keysNode.port.postMessage({ type: 'sample', key, data: Int16Array.from(decodeAdpcm(inst.adpcm), (x) => Math.max(-32768, Math.min(32767, Math.round(x * 32768)))) });
    }
    const oct = Math.max(1, Math.min(8, Math.floor(midi / 12) - 1));
    inst = { kind: 'sample', key, rate: pcmNoteRate(oct, ((midi % 12) + 12) % 12), loopStart: -1, loopEnd: -1, gain: 1 };
  }
  keysNode.port.postMessage({ type: 'on', id, freq: 440 * 2 ** ((midi - 69) / 12), inst });
}

let keysInstruments = new Map();
function refreshKeySources() {
  const voices = inlineVoices(), waves = songWaves();
  const auto = caretInstrument(voices, waves);
  keysInstruments = new Map([['auto', auto.inst]]);
  const options = [['auto', t('keysAuto', auto.label)]];
  for (const [id, voice] of [...voices].sort((a, b) => a[0] - b[0])) { keysInstruments.set(`fm${id}`, { kind: 'fm', voice }); options.push([`fm${id}`, t('keysFm', id)]); }
  for (const [id, table] of [...waves].sort((a, b) => a[0] - b[0])) { keysInstruments.set(`scc${id}`, { kind: 'wave', table }); options.push([`scc${id}`, t('keysScc', id)]); }
  keysInstruments.set('ssg', { kind: 'wave', table: SQUARE }); options.push(['ssg', t('keysSsg')]);
  keysInstruments.set('sine', { kind: 'sine' }); options.push(['sine', t('keysSine')]);
  keysInstruments.set('noise', { kind: 'noise' }); options.push(['noise', t('keysNoise')]);
  keysSource = keyboard.setSources(options, keysSource);
}

function keyNote(on, midi) {
  // With the tracker the last place written in, the piano writes notes there too.
  if (on && splitMode === 'tracker' && tracker.armed) tracker.enterNote(midi);
  if (!keysNode) { ensureKeysAudio(); return; }
  if (keysCtx.state !== 'running') keysCtx.resume().catch(() => {});
  if (!on) { keysNode.port.postMessage({ type: 'off', id: midi }); return; }
  const inst = keysInstruments.get(keysSource) || keysInstruments.get('auto');
  keysNoteOn(midi, midi, inst);
}

{
  let saved = {};
  try { saved = JSON.parse(store.get(STORE_KEYS) || '{}'); } catch { /* ignore */ }
  if (saved.octave) keyboard.octave = Math.max(1, Math.min(6, saved.octave));
  if (saved.source) keysSource = saved.source;
  keyboard.drawKeys();
  // Reopened without a tap: the audio starts on the first key.
  if (saved.open) { keysOpen = true; $('keysToggle').setAttribute('aria-pressed', 'true'); $('keys').hidden = viewMode === 'channels'; refreshKeySources(); }
}

// ---------- tracker mode ----------
// The text on the left, the song as a tracker pattern on the right (tracker.js); an edit on
// either side shows on the other, and while a song plays the rows follow it.
const TRACK_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUV';
// A part's colour in the tracker and the oscilloscope (A, MSXD, SCCB, 2A on a second chip …).
function partColor(name) {
  // the rows of OPL4 MML: the colours of their play positions (partInfo)
  const own = opl4Color(name);
  if (own) return own;
  name = name.replace(/^\d/, '');
  const prefix = name.startsWith('SCC') ? 2 : name.startsWith('MSX') ? 1 : 0;
  return PART_COLORS[(TRACK_LETTERS.indexOf(name[prefix ? 3 : 0]) + prefix * 4) % PART_COLORS.length];
}
const tracker = new Tracker($('tracker'), {
  t,
  colors: partColor,
  sourceText: (row, col, len) => (lines[row - 1] || '').slice(col, col + len),
  text: () => code.value,
  // Undo / redo of the tracker's edits: the whole text put back, the view kept where it is.
  restore: (text) => {
    const { scrollTop, scrollLeft } = code;
    code.setRangeText(text, 0, code.value.length, 'start');
    code.scrollTop = scrollTop;
    code.scrollLeft = scrollLeft;
    code.dispatchEvent(new Event('input'));
    tracker.setText(code.value);
  },
  edit: (edits) => {
    // Right to left, so earlier positions stay valid.
    edits.sort((a, b) => b.row - a.row || b.col - a.col);
    const starts = [0];
    for (let i = 0; i < lines.length; i++) starts.push(starts[i] + lines[i].length + 1);
    for (const e of edits) {
      // > and < next to each other cancel: <g8.>< becomes <g8. (also across the edit's ends).
      const line = lines[e.row - 1] || '';
      let { text, col, len } = e;
      for (let again = true; again;) {
        again = false;
        const before = text;
        text = text.replace(/><|<>/g, '');
        if (/[<>]$/.test(text) && line[col + len] === (text.endsWith('>') ? '<' : '>')) { text = text.slice(0, -1); len++; }
        if (/^[<>]/.test(text) && col > 0 && line[col - 1] === (text.startsWith('>') ? '<' : '>')) { text = text.slice(1); col--; len++; }
        again = text !== before;
      }
      const at = starts[e.row - 1] + col;
      code.setRangeText(text, at, at + len, 'end');
    }
    code.dispatchEvent(new Event('input'));
    tracker.setText(code.value);
    const first = edits[edits.length - 1];
    if (first) revealSource({ row: first.row, col: first.col, len: first.text.length });
  },
  reveal: (src) => revealSource(src),
  keys: () => setKeys(true),
  preview: (on, midi, name, fx) => trackerPreview(on, midi, name, fx),
});
// A note typed in the tracker, on the keys' synthesizer. fx: an effect note of a ?XT4 track,
// which starts a drum-like effect: a noise burst. The first note, while the keys' audio is
// still starting, is played once it is ready, as a short tap (its release may already
// have gone by).
function trackerPreview(on, midi, name, fx = false, tap = false) {
  const ready = ensureKeysAudio();
  if (!keysNode) {
    if (on) ready?.then(() => { if (keysNode) trackerPreview(true, midi, name, fx, true); });
    return;
  }
  if (!on) { keysNode.port.postMessage({ type: 'off', id: 1000 + midi }); return; }
  if (tap) setTimeout(() => trackerPreview(false, midi), 300);
  keysCtx.resume().catch(() => {});
  const token = name ? name.replace(/[0-9]/g, '') : 'A';
  const row = tracker.tracks[tracker.cursor.track]?.events[0]?.src.row || 1;
  const inst = fx ? { kind: 'noise' } : partInstrument(token, Math.max(row, linkRow || row), inlineVoices(), songWaves()).inst;
  keysNoteOn(1000 + midi, midi, inst);
}
tracker.setFontSize(Number($('fontSize').value) || 13.5);
let trackerTimer = 0, linkRow = 0;
function scheduleTracker() {
  if (splitMode !== 'tracker' || fileMode()) return;
  clearTimeout(trackerTimer);
  trackerTimer = setTimeout(() => tracker.setText(code.value), 150);
}
// Shows where a tracker cell is written in the text: the row scrolled into view and the
// token marked, without taking the focus from the tracker.
function revealSource(src) {
  const p = panes[0];
  p.root.querySelector('.tlink')?.remove();
  if (!src) return;
  linkRow = src.row;
  const lh = parseFloat(getComputedStyle(p.code).lineHeight) || 20;
  const y = (src.row - 1) * lh;
  if (y < p.code.scrollTop || y > p.code.scrollTop + p.code.clientHeight - lh * 2) {
    p.code.scrollTop = Math.max(0, y - p.code.clientHeight / 3);
    p.code.dispatchEvent(new Event('scroll'));
  }
  const line = lines[src.row - 1] || '';
  const a = textPoint(src.row, src.col, p), b = textPoint(src.row, Math.min(line.length, src.col + Math.max(1, src.len)), p);
  const mark = document.createElement('div');
  mark.className = 'tlink';
  mark.style.cssText = `left:${a.x - 1}px;top:${a.y}px;width:${Math.max(6, b.x - a.x) + 2}px;height:${a.lh}px`;
  p.root.querySelector('.code-area').appendChild(mark);
  // Gone when you scroll the text; not on the scroll above, whose event comes a moment later.
  const shown = performance.now();
  const drop = () => { if (performance.now() - shown < 250) p.code.addEventListener('scroll', drop, { once: true }); else mark.remove(); };
  p.code.addEventListener('scroll', drop, { once: true });
}
// Where each playing part is in the tracker, from the engine's trace: the event with that
// source (the next one after the last, for repeats), and how fast clocks go by.
const trkPlay = new Map();   // trace key -> { track, index, tick, len, at }
let trkRate = 0;             // clocks per second
function trackerTrace(key, row, col, at) {
  const list = tracker.bySource?.get(`${row}:${col}`);
  if (!list) return;
  const prev = trkPlay.get(key);
  let pick = null;
  if (prev) pick = list.find(([k, i]) => k === prev.track && i > prev.index) || list.find(([k]) => k === prev.track);
  // (a row of several parts is written once for all of them: the part's own notes)
  if (!pick) { const name = partName(key); pick = list.find(([k]) => tracker.tracks[k].name === name) || list[0]; }
  const ev = tracker.tracks[pick[0]].events[pick[1]];
  if (prev && pick[0] === prev.track && ev.tick > prev.tick && at > prev.at) {
    const rate = (ev.tick - prev.tick) / (at - prev.at);
    trkRate = trkRate ? trkRate * 0.8 + rate * 0.2 : rate;
  }
  trkPlay.set(key, { track: pick[0], index: pick[1], tick: ev.tick, len: ev.len, at });
}
let trkShown = null;
function updateTrackerPlayhead() {
  if (fileMode()) {
    const tick = playing && fileNotes ? fileTick() : null;
    if (tick !== trkShown) { trkShown = tick; tracker.setPlayhead(tick); }
    return;
  }
  let tick = null;
  if (playing && !traceStale && trkPlay.size) {
    const now = playedFrame() / SAMPLE_RATE;
    for (const p of trkPlay.values()) {
      const at = Math.min(p.tick + p.len, p.tick + Math.max(0, now - p.at) * trkRate);
      tick = tick === null ? at : Math.max(tick, at);
    }
  }
  if (!playing && trkPlay.size) { trkPlay.clear(); trkRate = 0; }
  if (tick !== trkShown) { trkShown = tick; tracker.setPlayhead(tick); }
  if (tick !== null && tracker.view === 'mml') tracker.mml.play([...trkPlay.values()], playedFrame() / SAMPLE_RATE, trkRate, !playingRows && !playingTrial);
}
$('trackerToggle').addEventListener('click', () => setSplit(splitMode === 'tracker' ? 'off' : 'tracker'));

// ---------- notes of a playing file ----------
// A .vgm / .mub has no MML: its notes are read from its chip writes (chip-notes.js; a .mub's
// from the VGM the engine writes for it) for the tracker and the keys beside the channel view.
let fileNotes = null;        // chipNotes() of the open file, once read
let fileNotesFor = null;     // the openFile they are (being) read for
let fileNotesId = 0;
// The song position (frames at normal speed) from the heard frame: since the last speed
// change, pos = p0 + (heard - f0) × speed.
let fileClock = { f0: 0, p0: 0, speed: 1 };
const fileMode = () => viewMode === 'channels' && !!playingName;
// Read only when a view shows them (the tracker or the keys beside the channel view), and
// off the main thread: notes-worker.js, and for a .mub a second engine worker that writes
// its VGM (the one playing is not held up).
let notesWorker = null, exportWorker = null, exportIdle = 0;
const workerJobs = new Map();   // id -> resolve
let jobId = 0;
function workerJob(w, message, transfer) {
  return new Promise((resolve) => { const id = ++jobId; workerJobs.set(id, resolve); w.postMessage({ ...message, id }, transfer); });
}
function settleJob(m) { workerJobs.get(m.id)?.(m); workerJobs.delete(m.id); }
async function mubVgm(data) {
  if (!exportWorker) {
    exportWorker = new Worker(asset('engine-worker.js'), { type: 'module' });
    exportWorker.onmessage = (e) => { if (e.data.type === 'exportedFile') settleJob(e.data); };
    exportWorker.postMessage({ type: 'boot', language: 'en' });
  }
  clearTimeout(exportIdle);
  const copy = data.slice(0);
  const r = await workerJob(exportWorker, { type: 'exportFile', data: copy }, [copy]);
  // let it go after a while unused (it holds a whole engine)
  exportIdle = setTimeout(() => { exportWorker?.terminate(); exportWorker = null; }, 120000);
  return r.data ? new Uint8Array(r.data) : null;
}
async function readNotes(vgm) {
  if (!notesWorker) {
    notesWorker = new Worker(asset('notes-worker.js'), { type: 'module' });
    notesWorker.onmessage = (e) => settleJob(e.data);
  }
  const copy = vgm.slice().buffer;
  const r = await workerJob(notesWorker, { data: copy }, [copy]);
  if (r.error) throw new Error(r.error);
  return r.notes;
}
function ensureFileNotes() {
  if (!openFile || !fileMode() || !(splitMode === 'tracker' || playKeysOn) || fileNotesFor === openFile) return;
  const file = openFile, id = ++fileNotesId;
  fileNotesFor = file;
  fileNotes = null;
  (async () => {
    const vgm = kindOf(file.name, file.data) === 'mub' ? await mubVgm(file.data) : await gunzipIfNeeded(new Uint8Array(file.data));
    if (!vgm) return;
    const notes = await readNotes(vgm);
    if (id !== fileNotesId) return;
    notes.tracks.forEach((tr, i) => { tr.color = PART_COLORS[i % PART_COLORS.length]; });
    fileNotes = notes;
    refreshNoteViews();
  })().catch(() => { /* no notes for this file */ });
}
// The heard frame moves at the playback speed; the song position at normal speed. Worked
// out from the audio clock each time (not added up frame by frame: the clock is corrected
// back and forth as the audio reports in, and adding only its steps forward drifted ahead).
function fileFrame() {
  const f = playedFrame(), speed = +$('speed').value / 100;
  if (speed !== fileClock.speed) fileClock = { f0: f, p0: fileClock.p0 + (f - fileClock.f0) * fileClock.speed, speed };
  return Math.max(0, fileClock.p0 + (f - fileClock.f0) * fileClock.speed);
}
const fileTick = () => tickOf(fileNotes, fileFrame());
function eventAtTick(evs, tick) {
  let lo = 0, hi = evs.length - 1, found = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (evs[mid].tick <= tick) { found = mid; lo = mid + 1; } else hi = mid - 1; }
  const ev = evs[found];
  return ev && tick < ev.tick + ev.len ? ev : null;
}
// A song started, or its notes came: the tracker and the keys show its notes.
function refreshNoteViews() {
  ensureFileNotes();
  if (splitMode === 'tracker') {
    if (fileMode()) tracker.setTracks(fileNotes?.tracks || []);
    else if (tracker.external) tracker.setText(code.value);
  }
  if (playKeysOn) startKeysSong();
}

// ---------- keys while playing ----------
// With the keys mode on, a playing MUC song shows every part's keyboard in the right frame
// (channel-keys.js), the keys pressed as they play; the piano for writing notes, under the
// editor, comes back when the song stops. The note a part plays is the timeline event behind
// the MML token the engine reports for it.
let playKeysOn = false, splitBeforeKeys = null;
let keysSong = null;   // { tracks, bySrc: name -> Map('row:col' -> event indices), last: name -> { pos, index } }
const chanKeys = new ChannelKeys($('chanKeys'), { t });
const PERC_CHIPS = ['RHY', 'DRUM'];
function keyChip(name) {
  // the rows of OPL4 MML
  if (name.startsWith('OP3')) return 'OPL3';
  if (name.startsWith('WAV')) return 'OPL4';
  if (name.startsWith('RHTM')) return 'RHY';
  if (name.startsWith('ADPB')) return 'ADPCM';
  if (name.startsWith('SCC')) return 'SCC';
  const msx = /^MSX([A-K])/.exec(name);
  if (msx) return msx[1] === 'G' ? 'DRUM' : 'DEF'.includes(msx[1]) ? 'PSG' : 'OPLL';
  const l = name[0];
  return 'ABCHIJ'.includes(l) ? 'FM' : 'DEF'.includes(l) ? 'SSG' : l === 'G' ? 'RHY' : l === 'K' ? 'ADPCM' : '';
}
function showKeysPiano() { $('keys').hidden = !keysOpen || viewMode === 'channels' || playKeysOn; }
function updatePlayKeys() {
  // Beside the channel view the keys mode is always the keyboards (a file's notes, or the
  // MUC's); in the editor only while a MUC plays (the piano for writing otherwise).
  const want = keysOpen && !playerMode && (viewMode === 'channels' || (playing && active === 'muc' && !playingName));
  if (want === playKeysOn) return;
  playKeysOn = want;
  if (want) {
    startKeysSong();
    splitBeforeKeys = splitMode;
    setSplit('keys', true);
  } else {
    chanKeys.stop();
    const back = splitBeforeKeys ?? 'off';
    splitBeforeKeys = null;
    if (splitMode === 'keys') setSplit(back, true);
  }
  showKeysPiano();
  renderMarks();
  traceDirty = true;
}
// A drum part's pads, and which of them an event hits: the G part's @ mask (1 BD, 2 SD, 4 TOP,
// 8 HH, 16 TOM, 32 RIM), MSXG's the same without the rim shot, and ?ID's own order (16 BD,
// 8 SD, 4 TOM, 2 TOP, 1 HH); an effect track's notes start ?XD effects 0–9.
const DRUM_PADS = {
  RHY: [['BD', 1], ['SD', 2], ['TOP', 4], ['HH', 8], ['TOM', 16], ['RIM', 32]],
  DRUM: [['BD', 1, 16], ['SD', 2, 8], ['TOM', 16, 4], ['TOP', 4, 2], ['HH', 8, 1]],
};
function drumPads(tr, chip) {
  const fx = [...new Set(tr.events.filter((ev) => ev.fx !== undefined).map((ev) => ev.fx))].sort((a, b) => a - b);
  if (fx.length) return { pads: fx.map((n) => `XD${n}`), hits: (ev) => (ev.fx === undefined ? [] : [fx.indexOf(ev.fx)]) };
  const table = DRUM_PADS[chip] || DRUM_PADS.RHY;
  return {
    pads: table.map((x) => x[0]),
    hits: (ev) => {
      const mask = typeof ev.inst === 'number' ? ev.inst : 0;
      return table.flatMap((x, i) => (mask & (ev.drumHit ? x[2] ?? 0 : x[1]) ? [i] : []));
    },
  };
}
function startKeysSong() {
  if (fileMode()) {
    // a .vgm / .mub: its chips' channels (chip-notes.js)
    ensureFileNotes();
    const tracks = fileNotes?.tracks || [];
    let lo = Infinity, hi = -Infinity;
    for (const tr of tracks) if (!tr.drum) for (const ev of tr.events) if (ev.midi !== undefined) { lo = Math.min(lo, ev.midi); hi = Math.max(hi, ev.midi); }
    keysSong = { file: true, tracks };
    chanKeys.start(tracks.map((tr) => ({ name: tr.name, chip: tr.chip, color: tr.color, perc: !!tr.drum, pads: tr.pads })), lo, hi);
    return;
  }
  let tracks = [];
  try { tracks = timeline(playedText).filter((tr) => tr.events.length); } catch { /* none */ }
  const bySrc = new Map(), hitsOf = new Map();
  let lo = Infinity, hi = -Infinity;
  const parts = tracks.map((tr) => {
    const map = new Map();
    tr.events.forEach((ev, i) => {
      // (a slide { } of an OPL4 MML row is reported at its brace)
      for (const col of ev.src.brace === undefined ? [ev.src.col] : [ev.src.col, ev.src.brace]) { const k = `${ev.src.row}:${col + 1}`; if (!map.has(k)) map.set(k, []); map.get(k).push(i); }
    });
    bySrc.set(tr.name, map);
    const chip = keyChip(tr.name);
    const perc = PERC_CHIPS.includes(chip) || tr.events.some((ev) => ev.fx !== undefined);
    const part = { name: tr.name, chip: perc && chip !== 'RHY' && chip !== 'DRUM' ? `${chip} · FX` : chip, color: partColor(tr.name), perc };
    if (perc) {
      const d = drumPads(tr, chip);
      part.pads = d.pads;
      hitsOf.set(tr.name, d.hits);
    } else {
      for (const ev of tr.events) if (ev.kind === 'note' && ev.midi !== undefined) { lo = Math.min(lo, ev.midi); hi = Math.max(hi, ev.midi); }
    }
    return part;
  });
  // the drum parts under all the others
  parts.sort((a, b) => a.perc - b.perc);
  keysSong = { tracks, bySrc, last: new Map(), hitsOf };
  chanKeys.start(parts, lo, hi);
}
// Each frame: what every part sounds now, from the positions the trace reports.
function updateChanKeys() {
  if (!playKeysOn || !keysSong) return;
  if (!playing) { if (keysSong.shown) { keysSong.shown = false; chanKeys.stop(); } return; }
  keysSong.shown = true;
  const notes = new Map();
  if (keysSong.file) {
    const tick = fileTick();
    for (const tr of keysSong.tracks) {
      const ev = eventAtTick(tr.events, tick);
      if (!ev || ev.kind !== 'note') continue;
      notes.set(tr.name, tr.drum ? { ev, hits: ev.pads } : ev.midi);
    }
    chanKeys.update(notes);
    return;
  }
  for (const [key, pos] of positions) {
    const name = partInfo(key).label;
    const list = keysSong.bySrc.get(name)?.get(`${pos.row}:${pos.col}`);
    if (!list) continue;
    const tr = keysSong.tracks.find((x) => x.name === name);
    // A token a repeat plays again: the next of its events after the last one shown.
    let seen = keysSong.last.get(name);
    if (!seen || seen.pos !== pos) {
      const index = list.find((i) => i > (seen?.index ?? -1)) ?? list[0];
      seen = { pos, index };
      keysSong.last.set(name, seen);
    }
    const ev = tr.events[seen.index];
    if (ev?.kind !== 'note') continue;
    const hits = keysSong.hitsOf.get(name);
    notes.set(name, hits ? { ev, hits: hits(ev) } : ev.midi ?? null);
  }
  chanKeys.update(notes);
}

// ---------- oscilloscope mode ----------
// noteOf: the MML token a part plays now, from the playback positions (its label: A, MSXD …).
let scopeColors = new Map();
const scopeView = new ScopeView($('scopeView'), {
  t, colors: (name) => scopeColors.get(name) ?? partColor(name), now: () => (playing ? playedFrame() : null),
  // The sound going out, all channels mixed (a VGM file's too).
  mix: () => {
    if (!mixAnalyser) return null;
    if (!mixData) mixData = new Float32Array(mixAnalyser.fftSize);
    mixAnalyser.getFloatTimeDomainData(mixData);
    return { data: mixData, rate: ctx.sampleRate };
  },
  noteOf: (name) => {
    // (the pages of a part, A1 or OP3A1, sound on the part's own channel)
    let page = null;
    for (const [key, p] of positions) {
      const { label } = partInfo(key);
      if (label === name) return tokenAt(p).text.trim();
      if (key % 10 && label.slice(0, -1) === name) page ??= p;
    }
    return page ? tokenAt(page).text.trim() : '';
  },
});
$('scopeToggle').addEventListener('click', () => setSplit(splitMode === 'scope' ? 'off' : 'scope'));

// ---------- manual mode ----------
// The MML guide beside the editor (manual.js). Insert puts an example into the song: a
// one-line command at the caret, whole lines (a part line, a tag, a voice) below the
// caret's line.
const manual = new Manual($('manual'), {
  lang,
  book: store.get(STORE_MANUAL) || 'mucom88',
  follow: store.get(STORE_MANUAL_FOLLOW) !== 'off',
  fontSize: Number(store.get(STORE_MANUAL_SIZE)) || null,
  onFontSize: (px) => store.set(STORE_MANUAL_SIZE, px ? String(px) : ''),
  onBook: (book) => store.set(STORE_MANUAL, book),
  onFollow: (on) => { store.set(STORE_MANUAL_FOLLOW, on ? 'on' : 'off'); if (on) pointManual(); },
  onClose: () => setSplit('off'),
  onInsert: insertSnippet,
});
function insertSnippet(text) {
  if (viewMode === 'channels') setView('editor');
  const code = pane.visible ? pane.code : panes[0].code;
  code.focus();
  const value = code.value;
  let at = code.selectionStart, end = code.selectionEnd;
  const lineStart = value.lastIndexOf('\n', at - 1) + 1;
  let lineEnd = value.indexOf('\n', at);
  if (lineEnd < 0) lineEnd = value.length;
  const wholeLines = text.includes('\n') || /^(#|\s+@|(?:MSX|SCC)?[A-K][A-K0-9]*[ \t])/.test(text);
  if (wholeLines) {
    const line = value.slice(lineStart, lineEnd);
    if (line.trim()) { at = end = lineEnd; text = '\n' + text; }
    else { at = lineStart; end = lineEnd; }
  } else {
    const before = value[at - 1];
    if (before && !/\s/.test(before)) text = ' ' + text;
  }
  code.setSelectionRange(at, end);
  if (!document.execCommand('insertText', false, text)) {
    code.setRangeText(text, at, end, 'end');
    code.dispatchEvent(new Event('input'));
  }
  updateCursor();
}
manualReady = true;
$('manualToggle').addEventListener('click', () => { setSplit(splitMode === 'manual' ? 'off' : 'manual'); pointManual(); });
// The quick reference in the side panel: every command; a click opens it in the manual.
const quickRef = new QuickRef($('quickRef'), {
  lang,
  onOpen: (target) => { if (splitMode !== 'manual') setSplit('manual'); manual.point(target, true); },
});
// The box that explains the word under the mouse or at the caret (tip-box.js), in every language of the page.
$('tips').checked = store.get(STORE_TIPS) !== 'off';
$('tips').addEventListener('change', () => { store.set(STORE_TIPS, $('tips').checked ? 'on' : 'off'); tips.hide(); });
let tipTracks = null;       // { lines, tracks }: the timeline of the text, read when a note is asked about
tips = new TipBox($('mmlTip'), {
  panes, t, measure, expand: expandTabs, point: textPoint,
  lang: () => lang, lines: () => lines, busy: () => suggest.open,
  on: () => $('tips').checked && viewMode === 'editor' && !$('panes').hidden && !document.querySelector('dialog[open]'),
  avoid: () => [$('wave')],
  timing: () => {
    if (tipTracks?.lines !== lines) { let tracks = []; try { tracks = timeline(lines.join('\n')); } catch { /* a text the reading cannot follow */ } tipTracks = { lines, tracks }; }
    return tipTracks.tracks;
  },
  onOpen: (target) => { if (splitMode !== 'manual') setSplit('manual'); manual.point(target, true); quickRef.point(target); },
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') tips.close(); }, true);
// The entry for the command at the caret (manual-lookup.js), shortly after the caret
// stops: marked in the quick reference, and shown in the manual when it is open.
let manualTimer = 0;
function pointManual() {
  clearTimeout(manualTimer);
  manualTimer = setTimeout(() => {
    const code = pane.visible ? pane.code : panes[0].code;
    const before = code.value.slice(0, code.selectionStart);
    const row = before.split('\n').length;
    const col = before.length - before.lastIndexOf('\n') - 1;
    const target = targetAt(code.value.split('\n'), row, col);
    quickRef.point(target);
    if (splitMode === 'manual') manual.point(target);
  }, 120);
}
for (const p of panes) {
  p.code.addEventListener('input', scheduleTracker);
  p.code.addEventListener('focus', () => { if (tracker.armed) { tracker.armed = false; tracker.draw(); } });
}

// ---------- voice bank ----------
// The song's FM voices and SCC waves next to the text (bank-view.js), on two tabs: the file
// the song uses (#voice / VOICE.DAT, #sccvoice / SCCVOICE.DAT) and the MUC's own
// definitions; changes go to the attached file or the text.
function attachedTagFile(tag, fallback) {
  const own = tagFileIn(tag, code.value), name = own ?? fallback;
  return { tagged: own !== null, name, file: files.get(name.toLowerCase()) };
}
// The file a tag of a MUC names, or null.
function tagFileIn(tag, text) {
  const m = new RegExp(`^#${tag}[ \\t]+([^\\s;]+)`, 'im').exec(text);
  // a bare #pcm names MUCOMPCM.BIN
  if (!m) return tag === 'pcm' && BARE_PCM.test(text) ? 'MUCOMPCM.BIN' : null;
  return m[1].replace(/^"|"$/g, '').split(/[\\/]/).pop();
}
const pcmNameIn = (text) => tagFileIn('pcm', text);
function usageFor(parts) {
  // Notes per @n in the parts the bank is for.
  const count = new Map();
  try {
    for (const tr of timeline(code.value)) {
      if (!parts.test(tr.name)) continue;
      for (const ev of tr.events) if (ev.kind === 'note' && ev.inst !== null && ev.inst !== undefined) count.set(ev.inst, (count.get(ev.inst) || 0) + 1);
    }
  } catch { /* a song the reading cannot follow: no counts */ }
  return count;
}
async function previewInst(inst) {
  await ensureKeysAudio();
  if (!keysNode) return;
  keysCtx.resume().catch(() => {});
  keysNode.port.postMessage({ type: 'on', id: 2000, freq: 261.63, inst });
  setTimeout(() => keysNode.port.postMessage({ type: 'off', id: 2000 }), 450);
}
function setupMini(canvas) {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = 44 * dpr; canvas.height = 20 * dpr;
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return g;
}
function drawAlgMini(canvas, v) {
  const g = setupMini(canvas), w = 44, h = 20;
  const alg = ALGS[v.alg] || ALGS[0];
  const cols = Math.max(...alg.pos.map((p) => p[0])) + 1, rows = Math.max(...alg.pos.map((p) => p[1])) + 1;
  const at = (k) => ({ x: 4 + (alg.pos[k][0] + 0.5) * ((w - 10) / cols), y: (alg.pos[k][1] + 0.5) * (h / rows) });
  g.strokeStyle = cssColor('--muted'); g.lineWidth = 1;
  for (const [a, b] of alg.edges) { const A = at(a), B = at(b); g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke(); }
  for (const k of alg.out) { const A = at(k); g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(w - 1, A.y); g.stroke(); }
  const box = Math.min(6, h / rows - 1);
  for (let k = 0; k < 4; k++) {
    const A = at(k);
    g.fillStyle = alg.out.includes(k) ? OP_COLORS[k] : cssColor('--panel');
    g.strokeStyle = OP_COLORS[k];
    g.fillRect(A.x - box / 2, A.y - box / 2, box, box);
    g.strokeRect(A.x - box / 2 + .5, A.y - box / 2 + .5, box - 1, box - 1);
  }
}
function drawWaveMini(canvas, wave) {
  const g = setupMini(canvas), w = 44, h = 20;
  g.strokeStyle = cssColor('--line');
  g.beginPath(); g.moveTo(0, h / 2 + .5); g.lineTo(w, h / 2 + .5); g.stroke();
  g.strokeStyle = cssColor('--accent2'); g.lineWidth = 1.4;
  g.beginPath();
  wave.forEach((v, i) => { const x = (i / 32) * w, y = h / 2 - (v / 128) * (h / 2 - 1); if (i) g.lineTo(x, y); else g.moveTo(x, y); g.lineTo(((i + 1) / 32) * w, y); });
  g.stroke();
}
// ADPCM samples: the audio an entry was made from this visit (ADPCM-B loses detail, so
// edits start from it rather than from the decoded data), decoded data for drawing and
// hearing, and the #@pcm WAVs read as the compiler reads them.
const pcmSources = new Map();     // pcmKey(adpcm) -> { samples, rate }
const pcmDecoded = new Map();     // pcmKey(adpcm) -> Float32Array
const pcmFromWav = new WeakMap(); // the WAV's ArrayBuffer -> Map('volume|R' -> data)
const PCM_FILE_VOLUME = 32;       // what MUCOM88's bank tools put in a new entry
function decodedPcm(adpcm) {
  const key = pcmKey(adpcm);
  let x = pcmDecoded.get(key);
  if (!x) {
    x = decodeAdpcm(adpcm);
    if (pcmDecoded.size > 200) pcmDecoded.clear();
    pcmDecoded.set(key, x);
  }
  return x;
}
// { samples, rate } for editing an entry.
function pcmAudio(d) {
  if (d.source) return d.source;
  if (!d.adpcm) return null;
  return pcmSources.get(pcmKey(d.adpcm)) || { samples: decodedPcm(d.adpcm), rate: NATIVE_RATE };
}
function pcmEntry(samples, rate, volume) {
  const adpcm = encodeAdpcm(samples), source = { samples, rate };
  pcmSources.set(pcmKey(adpcm), source);
  return { adpcm, volume, source };
}
function mucPcmData(def) {
  const f = files.get(def.file.split(/[\\/]/).pop().toLowerCase());
  if (!f) return { missing: true, wav: def.file, volume: def.volume };
  let byDef = pcmFromWav.get(f.data);
  if (!byDef) pcmFromWav.set(f.data, (byDef = new Map()));
  const key = `${def.volume}|${def.reverse}`;
  if (!byDef.has(key)) {
    const bytes = new Uint8Array(f.data);
    const got = mucSamples(def, bytes);
    // The compiler encodes the WAV as it is: its samples at its own rate.
    byDef.set(key, got
      ? { adpcm: encodeAdpcm(got.samples), volume: def.volume, wav: f.name, source: got, bad: !wavFitsCompiler(bytes) }
      : { missing: true, bad: true, wav: f.name, volume: def.volume });
  }
  return byDef.get(key);
}
// Audio the browser can decode (mp3, ogg, flac, ...), mixed to mono.
async function decodeAudioFile(bytes) {
  const c = new OfflineAudioContext(1, 1, 44100);
  const buf = await c.decodeAudioData(bytes.slice().buffer);
  const out = new Float32Array(buf.length);
  for (let ch = 0; ch < buf.numberOfChannels; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < d.length; i++) out[i] += d[i] / buf.numberOfChannels; }
  return { samples: out, rate: buf.sampleRate };
}
// A WAV for #@pcm named after the sample, not overwriting another file (one with the very
// same bytes can stay).
function pcmWavName(n, name, bytes) {
  const base = (name || '').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 12) || `pcm${n}`;
  const taken = new Set(mucPcms(code.value).map((d) => d.file.toLowerCase()));
  const same = (f) => f.data.byteLength === bytes.length && new Uint8Array(f.data).every((x, i) => x === bytes[i]);
  for (let k = 0; k < 100; k++) {
    const cand = k ? `${base}_${k + 1}.wav` : `${base}.wav`;
    const f = files.get(cand.toLowerCase());
    if (!taken.has(cand.toLowerCase()) && (!f || same(f))) return cand;
  }
  return `pcm${n}_${Date.now() % 100000}.wav`;
}
let pcmPreview = null;
function previewPcm(d) {
  if (!d.adpcm) return;
  unlockAudio();
  if (!ctx) return;
  try { pcmPreview?.stop(); } catch { /* ended */ }
  const data = decodedPcm(d.adpcm), rate = d.source?.rate ?? NATIVE_RATE;
  const buf = ctx.createBuffer(1, data.length, Math.max(3000, Math.min(384000, rate)));
  buf.copyToChannel(data, 0);
  const src = ctx.createBufferSource(), gain = ctx.createGain();
  src.buffer = buf;
  src.playbackRate.value = rate / buf.sampleRate;
  gain.gain.value = 0.6 * (+$('volume').value / 100) ** 2;
  src.connect(gain).connect(ctx.destination);
  src.onended = () => gain.disconnect();
  src.start();
  pcmPreview = src;
}
function drawPcmMini(canvas, d) {
  const g = setupMini(canvas), w = 44, h = 20;
  g.strokeStyle = cssColor('--line');
  g.beginPath(); g.moveTo(0, h / 2 + .5); g.lineTo(w, h / 2 + .5); g.stroke();
  if (!d.adpcm) return;
  const s = d.source?.samples || decodedPcm(d.adpcm);
  g.fillStyle = cssColor('--accent2');
  for (let x = 0; x < w; x++) {
    const from = Math.floor((x / w) * s.length), to = Math.max(from + 1, Math.floor(((x + 1) / w) * s.length));
    let peak = 0;
    for (let i = from; i < to && i < s.length; i++) peak = Math.max(peak, Math.abs(s[i]));
    const y = Math.max(0.5, peak * (h / 2 - 1));
    g.fillRect(x, h / 2 - y, 1, y * 2);
  }
}
function describePcm(d) {
  if (d.missing) return d.bad ? t('pcmBadWav') : t('pcmMissingWav', d.wav);
  const rate = d.source?.rate ?? NATIVE_RATE, n = d.adpcm.length * 2;
  return `${(Math.min(n, d.source?.samples.length ?? n) / rate).toFixed(2)}s ${(d.adpcm.length / 1024).toFixed(1)}K` + (d.bad ? ' ⚠' : '');
}
function openPcmEditor(target, n, d, name) {
  const audio = pcmAudio(d);
  if (!audio) { bank.info(t('pcmMissingWav', d.wav)); return; }
  startEdit({ row: target.def?.row || 0 }, false);
  waveEdit.pcm = { ...target, n, extra: d.extra };
  pcmEditor.open({ title: `@${n}`, name, volume: d.volume ?? (target.def ? 100 : PCM_FILE_VOLUME), samples: audio.samples, rate: audio.rate, nameMax: 16 });
  $('pcmEditor').querySelector('.pe-canvas')?.focus?.();
}
// What the PCM editor holds, into the bank file entry or the #@pcm WAV and line.
function writePcm(r) {
  const p = waveEdit?.pcm;
  if (!p) return;
  const adpcm = encodeAdpcm(r.samples);
  if (adpcm.length > 65536) throw new Error(t('pcmTooLong'));
  pcmSources.set(pcmKey(adpcm), { samples: r.samples, rate: r.rate });
  if (p.def) {
    const def = mucPcms(code.value).find((x) => x.row === p.def.row && x.n === p.def.n) || p.def;
    // The WAV holds the audio as it is; the line keeps its volume (a % of it) and R.
    const wav = writeWav(def.reverse ? r.samples.slice().reverse() : r.samples, r.rate);
    const file = def.file || pcmWavName(def.n, r.name, wav);
    attach(file, wav.buffer);
    replaceRows(def.row, def.row, [pcmLine(def.n, r.name, file, r.volume, def.reverse)]);
    p.def = { ...def, file, row: def.row };
    scheduleCheck();
    return;
  }
  bank.kind = 'pcm';
  bank.put(p.n, { adpcm, volume: r.volume, extra: p.extra }, r.name);
  bank.refresh();
}
// The bank's file for the FM editor / wave editor writing a file entry.
function bankWriteVoice(n, voice, name) {
  const s = bank.state.fm;
  bank.kind = 'fm';
  bank.put(n, voice, name);
  bank.refresh();
}
function bankWriteWave(n, values) {
  bank.kind = 'scc';
  bank.put(n, values.slice());
  bank.refresh();
}
// ---------- the package of OPL4 waves (#opl4wavs, .o4w) ----------
const PACK_DEFAULT = 'waves' + PACK_EXT;
// The package's bytes, with what is in them kept as it is.
function packBytes(pack) {
  let made;
  try { made = writePack(fitNames(pack)); } catch (err) { throw err.code === 'samples' ? new Error(t('o4wFull', err.count)) : err.bytes ? new Error(t('packTextLong', err.table, err.bytes.toLocaleString('en-US'), MAX_TEXT.toLocaleString('en-US'))) : err; }
  packsRead.set(made.buffer, pack);
  return made;
}
// A package that cannot be read is not written over.
function writablePack() {
  const f = packFile(), pack = packNow();
  if (f.file && !pack) throw new Error(t('packBroken', f.name));
  return pack ? copyPack(pack) : newPack(f.name.replace(/\.o4w$/i, '') || PACK_DEFAULT.replace(PACK_EXT, ''));
}
// Changes the song's package (made, with its tag, when there is none) by change(pack); false from it:
// nothing changed. One step of the bank's Undo.
function changePack(kind, change) {
  const pack = writablePack();
  if (change(pack) === false) return;
  bank.change(kind, packBytes(pack));
}
function bankWritePack(n, inst) {
  try {
    changePack('wav', (pack) => {
      const old = pack.instruments.get(n);
      if (old && instrumentState(old) === instrumentState(inst)) return false;
      pack.instruments.set(n, inst);
    });
    return true;
  } catch (err) { bank.info(String(err.message || err)); wavEditor.say(String(err.message || err)); return false; }
}
// The wave editor on instrument n of the package. row: where to go back to in the text (0: the bank).
function bankEditPack(n, row = 0) {
  const inst = getPack(n);
  if (!inst) return;
  startEdit({ row }, false);
  waveEdit.pack = n;
  waveEdit.toBank = !row;
  wavEditor.open({ n, inst, volume: inst.volume, message: '', pack: packFile().name });
  $('wavEditor').querySelector('.we-bar button')?.focus?.();
}
// ---------- a package changed and not saved to a file ----------
// The .o4w on the disk changes only when it is saved (docs/OPL4_MML.TXT 3.6 (5)): what each package
// held when it came in or was last saved (null: not known), for the mark and the question.
const packSaved = new Map();       // lower-case name -> package | null
const STORE_PACKS = 'mucplayground.o4wUnsaved';
const packOpen = (key) => packSaved.has(key) && files.has(key) && packSaved.get(key) !== packOf(files.get(key).data);
const packUnsaved = () => { for (const key of packSaved.keys()) if (packOpen(key)) return files.get(key).name; return ''; };
function markPacks() {
  const name = packUnsaved(), b = $('wavBankToggle');
  store.set(STORE_PACKS, JSON.stringify([...packSaved.keys()].filter(packOpen)));
  b.classList.toggle('unsaved', !!name);
  b.title = name ? t('packUnsavedTip', name) : t('bankWavTip');
}
function packWasSaved(name = packFile().name) {
  const key = name.toLowerCase(), f = files.get(key);
  if (f) packSaved.set(key, packOf(f.data));
  markPacks();
}
function savePack(name) {
  const f = files.get(name.toLowerCase());
  if (!f) return;
  download(f.name, new Uint8Array(f.data), 'application/octet-stream');
  packWasSaved(f.name);
}
// Another song is about to take this one's place: save the package, go on (the song and its files
// are kept aside) or stay. Asked once for the same changes in one open (asked).
async function askPack(name, text, asked) {
  const pack = packOf(files.get(name.toLowerCase()).data);
  if (asked.packs.has(pack)) return true;
  const a = await ask(t('packGuardTitle'), t(text, name), [['save', t('packGuardSave', name), true], ['discard', t('packGuardGo')], ['cancel', t('guardCancel')]]);
  if (a === 'cancel') return false;
  if (a === 'save') savePack(name);
  else { asked.packs.add(pack); asked.keep = asked.lose = true; }
  return true;
}
async function guardPack(asked) {
  for (const key of [...packSaved.keys()]) if (packOpen(key) && !(await askPack(files.get(key).name, 'packGuardText', asked))) return false;
  return true;
}
const sameBytes = (a, b) => a.byteLength === b.byteLength && new Uint8Array(a).every((x, i) => x === b[i]);
// The same before a package is taken away, or another file comes in under its name (list: names, or { name, data };
// the same bytes again change nothing).
async function guardPackFiles(list, text = 'packReplaceText', asked = newAsked()) {
  const same = sameBytes, edited = editFile();
  if (edited && list.some((x) => { const key = (x.name ?? x).split(/[\\/]/).pop().toLowerCase(); return key === edited && !(x.data && files.has(key) && same(x.data, new Uint8Array(files.get(key).data))); }) && !(await guardDraft(asked))) return false;
  for (const x of list) {
    const base = (x.name ?? x).split(/[\\/]/).pop(), key = base.toLowerCase();
    if (!packOpen(key) || (x.data && same(x.data, new Uint8Array(files.get(key).data)))) continue;
    if (!(await askPack(files.get(key).name, text, asked))) return false;
  }
  return keepAside(asked);
}
// A file you opened, attached: what the bank's Undo kept was of the one before it.
function attachGiven(f) {
  const name = f.name.split(/[\\/]/).pop(), old = files.get(name.toLowerCase());
  if (!old || !sameBytes(f.data, new Uint8Array(old.data))) dropEditOf(name);
  bank.forget(name);
  attach(f.name, f.data);
}
window.addEventListener('beforeunload', (e) => { if (packUnsaved() || draftsNow().length || macroSheet.dirty) { e.preventDefault(); e.returnValue = ''; } });
// The numbers the song's #opl4wav lines define, each with the instrument its lines make.
function mucWaveInstruments() {
  const tags = wavTags(code.value), out = [];
  for (const n of new Set(tags.map((x) => x.n))) {
    const mine = tags.filter((x) => x.n === n);
    if (!(n >= 1 && n <= PACK_SLOTS)) continue;
    const made = wavInstrument2(n, tags), bad = mine.find((x) => x.error);
    out.push({ n, row: mine[0].line, endRow: mine[0].line, rows: mine.map((x) => x.line), tags: mine, name: mine[0].name, editable: !bad && !made.missing.length,
      pack: made.pack, data: { ...made.inst, volume: made.volume, problem: bad ? t('o4wLine', n) : made.missing.length ? t('wavMissing', made.missing.join(', ')) : made.bad.length ? t('wavBadFile', made.bad.join(', ')) : '' } });
  }
  return out;
}
// (As wavInstrument, for all of them: each kept while its lines and files stay the same.)
const wavMemos = new Map();
function wavInstrument2(n, tags) {
  wavMemo = wavMemos.get(n) || { key: null, refs: [], value: null };
  const value = wavInstrument(n, tags);
  wavMemos.set(n, wavMemo);
  return value;
}
function drawInstMini(canvas, inst) {
  const g = setupMini(canvas), w = 44, h = 20, s = inst.samples[inst.init] || inst.samples[0];
  g.strokeStyle = cssColor('--line');
  g.beginPath(); g.moveTo(0, h / 2 + .5); g.lineTo(w, h / 2 + .5); g.stroke();
  if (!s) return;
  const n = s.data.length;
  if (s.loopStart >= 0) { g.fillStyle = cssColor('--accent', 0.2); g.fillRect((s.loopStart / n) * w, 0, Math.max(1, ((s.loopEnd - s.loopStart) / n) * w), h); }
  g.fillStyle = cssColor('--accent2');
  const step = Math.max(1, Math.floor(n / (w * 64)));
  for (let x = 0; x < w; x++) {
    const from = Math.floor((x / w) * n), to = Math.max(from + 1, Math.floor(((x + 1) / w) * n));
    let peak = 0;
    for (let i = from; i < to && i < n; i += step) peak = Math.max(peak, Math.abs(s.data[i]));
    const y = Math.max(0.5, (peak / 32768) * (h / 2 - 1));
    g.fillRect(x, h / 2 - y, 1, y * 2);
  }
}
// A note of the instrument: the one its first sample was made for (within the sample's range).
async function previewWave(inst) {
  const s = inst.samples[inst.init] || inst.samples[0];
  if (!s) return;
  await ensureKeysAudio();
  if (!keysNode) return;
  keysCtx.resume().catch(() => {});
  let midi = Math.max(24, Math.min(108, Math.round(60 - 12 * Math.log2(s.rate / (s.fileRate || s.rate)))));
  const r = inst.map?.find((x) => inst.samples[x.sample] === s);
  if (r) midi = Math.max(r.lo, Math.min(r.hi, midi - r.shift));
  keysNode.port.postMessage({ type: 'off', id: 2000 });
  keysNoteOn(2000, midi, { kind: 'opl4wav', made: { inst, volume: inst.volume ?? 100 } });
  clearTimeout(previewWave.timer);
  previewWave.timer = setTimeout(() => keysNode.port.postMessage({ type: 'off', id: 2000 }), Math.min(1500, Math.max(300, (1000 * s.data.length) / (s.fileRate || s.rate))));
}
const kb = (bytes) => (bytes / 1024 < 100 ? (bytes / 1024).toFixed(1) : String(Math.round(bytes / 1024)));
const fileSafe = (name) => String(name || '').replace(/[\\/:*?"<>|,;\s]+/g, '_').replace(/^_+|_+$/g, '');
// The file for an instrument's sound: an attached one that holds the same, else a name no file or
// line has.
function waveFileName(n, title, ext, bytes) {
  for (const f of files.values()) if (f.name.toLowerCase().endsWith(ext) && f.data.byteLength === bytes.length && new Uint8Array(f.data).every((x, i) => x === bytes[i])) return f.name;
  const base = fileSafe(title) || `opl4wav${n}`;
  const taken = new Set(wavTags(code.value).map((x) => x.file.split(/[\\/]/).pop().toLowerCase()));
  for (let k = 1; ; k++) {
    const name = (k > 1 ? `${base}_${k}` : base) + ext;
    if (!files.has(name.toLowerCase()) && !taken.has(name.toLowerCase())) return name;
  }
}
// #opl4wav lines for an instrument, its files attached.
function ownWaveLines(n, inst, block = '') {
  const inside = [oneLine(inst.commands), block.replace(/^\{|\}$/g, '')].filter(Boolean).join(' ');
  block = inside ? `{${inside}}` : '';
  return instrumentLines(n, inst, (ext, bytes, sample) => { const f = waveFileName(n, sample?.name || inst.name, ext, bytes); attach(f, bytes.slice().buffer); return f; }, { block }).lines;
}
// What the package's tabs have in common: one file, its Undo and whether it is saved.
const PACK_KIND = {
  label: 'OPL4', group: 'o4w', hasNames: true, toFile: true, fileLabel: 'O4W', loadAccept: '.o4w', duplicate: true, renumber: true,
  // (a new package leaves another song's of that name alone)
  get defaultFile() { for (let k = 1; ; k++) { const name = `waves${k > 1 ? k : ''}${PACK_EXT}`; if (!files.has(name)) return name; } },
  file: () => {
    const f = packFile();
    return { name: f.name, bytes: f.file && packOf(f.file.data) ? new Uint8Array(f.file.data) : null };
  },
  setFile: (bytes, { name, link }) => {
    const file = fileSafe(name) || PACK_DEFAULT, key = file.toLowerCase(), old = files.get(key);
    // A song's first package: with it the #opl3voice files are not read any more. Their voices go in, if you say so.
    const own = link && !packFile().tagged && packOf(bytes.slice().buffer), made = own && askVoiceFiles() ? moveToPack(code.value, own, { file, getFile: wavFile }) : null;
    if (made?.tagged) {
      attach(file, packBytes(made.pack).buffer);
      packSaved.set(key, own);
      markPacks();
      writeLines(made.text.split('\n'));
      scheduleCheck();
      return true;
    }
    const was = packSaved.has(key) ? packSaved.get(key) : old ? packOf(old.data) : null;
    attach(file, bytes.length === bytes.buffer.byteLength ? bytes.buffer : bytes.slice().buffer);
    packSaved.set(key, was);
    markPacks();
    if (link || packFile().name.toLowerCase() !== key) setPackTag(file);
    scheduleCheck();
    return false;
  },
  fileNameOf: (name) => (fileSafe(name.replace(/\.o4w$/i, '')) || 'waves') + PACK_EXT,
  taken: (name) => files.has(name.toLowerCase()),
  newFile: (name) => writePack(newPack(name.replace(/\.o4w$/i, ''))),
  validFile: (b) => isPack(b) && !!packOf(b.buffer),
  keep: (bytes) => packOf(bytes.buffer),
  back: (pack) => packBytes(pack),
  held: (pack) => [...pack.instruments.values()].flatMap((x) => x.samples.map((s) => s.data.buffer)),
  dropFile: (name) => { detach(name.toLowerCase()); scheduleCheck(); },
  mayReplace: async (name, bytes, asked = newAsked()) => {
    const now = packFile().name;
    if (!(await guardPackFiles([now].filter(Boolean), 'packLeaveText', asked)) || !(await guardPackFiles([{ name, data: bytes.buffer }], 'packReplaceText', asked))) return false;
    dropEditOf(now); dropEditOf(name);
    return true;
  },
  fitName,
  unsaved: () => { const key = packFile().name.toLowerCase(); return packOpen(key); },
  saved: () => packWasSaved(),
  watch: watchSong,
};
// Whether the voices of the song's #opl3voice files go into the package it gets. (No such files: nothing is asked.)
function askVoiceFiles() {
  const names = [...code.value.matchAll(/^#opl3voice[ \t]+([^;\n]+)/gim)].map((m) => m[1].split(',').at(-1).trim().replace(/^"|"$/g, '')).filter(Boolean);
  return names.length > 0 && names.some((x) => wavFile(x)) && confirm(t('packVoiceFiles', names.join(', ')));
}
// The song before and after a move: '' the same, 'unsure' it cannot be compared (it does not compile as it was), or
// what is another way.
async function comparedSongs(before, after) {
  const [a, b] = await Promise.all([mubOf(...before), mubOf(...after)]);
  if (a.error) return 'unsure';
  if (b.error) return b.error.split('\n')[0];
  return sameMub(a.mub, b.mub) ? '' : 'other';
}
// →O4W: the picked instruments, OPL voices or tables of the song into its package. Written only when the song plays as before.
let moving = false;
async function moveIntoPack(kind, list) {
  if (moving) return { text: t('packChecking') };
  moving = true;
  try {
    const text = code.value, f = packFile(), numbers = new Set(list.map((x) => (kind === 'tbl' ? TABLE_KINDS[x.n >> 10] + (x.n & 1023) : x.n)));
    const file = f.name || PACK_KIND.defaultFile, all = [...files.values()], keepFiles = !f.tagged && !askVoiceFiles();
    const made = moveToPack(text, writablePack(), { [{ tbl: 'tables', opl: 'voices', wav: 'waves' }[kind]]: numbers, file, getFile: wavFile, keepFiles });
    const names = t('packWhy'), stay = made.left.map((x) => `${x.what} (${names[x.why]})`).join(', ');
    const done = [...made.waves.map((n) => `@${n}`), ...made.tables.map((x) => `?${x.key}`), ...made.voices.map((x) => `@${x.n}`)];
    if (!done.length) return { text: t('packStayed', stay) };
    const bytes = packBytes(made.pack);
    bank.info(t('packChecking'));
    const said = await comparedSongs([text, all], [made.text, [...all.filter((x) => x.name.toLowerCase() !== file.toLowerCase()), { name: file, data: bytes.buffer }]]);
    if (code.value !== text || packFile().file?.data !== f.file?.data) return { text: t('packMoveStale') };
    if (said && said !== 'unsure') return { text: t('packMoveOther', said === 'other' ? '' : said) };
    if (said && (await ask(t('packUnsureTitle'), t('packUnsureText'), [['go', t('packUnsureGo')], ['cancel', t('guardCancel'), true]])) !== 'go') return { text: t('packMoveLeft') };
    bank.together(() => { writeLines(made.text.split('\n')); bank.change(kind, bytes); });
    const other = [...made.tables.filter((x) => x.key !== x.to).map((x) => `?${x.key}→?${x.to}`), ...made.voices.filter((x) => x.to !== null && x.n !== x.to).map((x) => `@${x.n}→@${x.to}`)];
    return {
      text: [t('packMoved', done.length > 12 ? `${done.slice(0, 12).join(' ')} … (${done.length})` : done.join(' '), file), other.length && t('packMovedOther', other.join(' '), made.picks), stay && t('packStayed', stay),
        made.missing.length && t('wavMissing', made.missing.join(', ')), said === 'unsure' ? t('packUnsure') : t('packSame'), t('packMoveUndo')].filter(Boolean).join(' · '),
      numbers: kind === 'wav' ? made.waves : kind === 'opl' ? made.voices.filter((x) => numbers.has(x.n)).map((x) => x.to) : made.tables.filter((x) => numbers.has(x.key)).map((x) => tableId({ kind: x.to.slice(0, 2), n: +x.to.slice(2) })),
    };
  } catch (err) { return { text: String(err.message || err) }; } finally { moving = false; }
}
// →MUC: the song as it is now, and a check for when the definitions are in it. One that plays another way goes back;
// an instrument's lines stay (a wav file does not hold all that one of a package may).
function watchSong() {
  const text = code.value, list = [...files.values()], waves = bank.kind === 'wav';
  return async () => {
    const now = code.value, have = [...files.values()], said = await comparedSongs([text, list], [now, have]);
    if (!said || said === 'unsure') return said ? { text: t('packUnsure') } : null;
    if (waves || code.value !== now) return { text: t('packOutOther') };
    writeLines(text.split('\n'));
    return { text: t('packOutBack', said === 'other' ? '' : said), undone: true };
  };
}
const FUI_TYPE_OPNA = 1;       // Furnace: FM (OPN)
// The kind of a Furnace instrument, null: not one.
function fuiType(name, bytes) {
  const head = String.fromCharCode(...bytes.subarray(0, 16));
  if (/^FIN[SB]/.test(head)) return bytes[6] | (bytes[7] << 8);
  if (head !== '-Furnace instr.-') return null;
  try { readOplFui(bytes); return FUI_TYPE_OPL; } catch (err) { return err.type ?? null; }
}
const oplFromFui = (name, bytes) => { const { voice } = readOplFui(bytes); return [{ data: voice, name: voice.name || name.replace(/\.fui$/i, '') }]; };
const voiceEntry = (x) => { const v = voiceDef(x); return { n: x.n, name: x.name, data: v ? { ...v, item: x } : { problem: t('packVoiceBad', x.n), item: x, ops: 2, alg: 0, fb: 0, op: [] } }; };
// The highest number of a table or an OPL voice ('@') that can go where the bank puts one.
const bankTop = (kind) => (bank.s.target === 'dat' ? PACK_TOP : songTop(lines, kind));
const tableId = (x) => TABLE_KINDS.indexOf(x.kind) * 1024 + x.n;
const tableEntry = (x) => ({ n: tableId(x), name: x.name, data: x });
// What takes a table: the package's instruments, and the rows of the song.
const tableUse = (id) => {
  const kind = TABLE_KINDS[id >> 10], n = id & 1023;
  return { inst: tableUsers(packNow(), kind, n), rows: songPicks(lines).filter((p) => p.kind === kind && p.n === n).map((p) => p.row) };
};
// The question before entries are deleted, with what takes each: '' when nothing need be asked.
// open: the rows with a number that a macro makes, which may be one of these.
function askDelete(list, use, open = []) {
  const some = (xs, mark) => (xs.length > 8 ? `${xs.slice(0, 8).map((x) => mark + x).join(' ')} …` : xs.map((x) => mark + x).join(' '));
  // (one in the MUC over the package's: the package's is there after it)
  const used = list.filter((e) => !(e.muc && e.file)).map((e) => [e, use(e)]).filter(([, u]) => u.inst.length || u.rows.length);
  const maybe = open.length && list.some((e) => !(e.muc && e.file)) ? t('packOpenRows', some([...new Set(open)], '')) : '';
  if (used.length) return t('packDelUsed', used.slice(0, 20).map(([e, u]) => t('packUsedBy', bank.label(e.n), some(u.inst, '@'), some([...new Set(u.rows)], ''))).join('\n') + (used.length > 20 ? '\n…' : '') + (maybe && `\n${maybe}`));
  if (maybe) return t('packDelMaybe', bank.marks(list), maybe);
  return list.length > 1 ? t('packDelMany', list.length, bank.marks(list)) : '';
}
// Where a definition's number is on its line.
const numberAt = (line, before) => { before.lastIndex = 0; const m = before.exec(line), at = m.index + m[0].length; return { at, end: at + /^\d+/.exec(line.slice(at))[0].length }; };
// The text with other lines, as one change of the lines that differ.
function writeLines(to) {
  const now = code.value, want = to.join('\n'), short = Math.min(now.length, want.length);
  if (now === want) return;
  let a = 0, b = 0;
  while (a < short && now[a] === want[a]) a++;
  a = a ? now.lastIndexOf('\n', a - 1) + 1 : 0;
  while (b < short - a && now[now.length - 1 - b] === want[want.length - 1 - b]) b++;
  // (what stays after it begins at a line's end)
  const end = b ? now.indexOf('\n', now.length - b) : -1;
  b = end < 0 ? 0 : now.length - end;
  writeText(want.slice(a, want.length - b), a, now.length - b);
}
// The rows (each once) where a number is taken (rowPicks).
const rowsOf = (found, n) => [...new Set([...found.picks, ...found.stuck].filter((p) => p.n === n).map((p) => p.row))].sort((x, y) => x - y);
// A table, a voice or an instrument gets another number (one that has it gets this one). In the package the
// instruments' commands follow by themselves and the song's rows when you say so; one of the
// song's own takes its rows with it. found: where the song takes them, { picks, stuck: in a macro that rows of
// another kind call too, openRows: rows with a number a macro makes }. -> what to say of it ('': given up)
async function renumberIn(kind, a, b, { name, inPack, inSong, found, at, change }) {
  const pack = packNow(), pa = !!pack && inPack(pack, a), pb = !!pack && inPack(pack, b), sa = inSong(a), sb = inSong(b);
  const to = (p) => (p.n === a ? b : a);
  if (pa) {
    if (sa || sb) throw new Error(t('packNumberInSong', name(sa ? a : b)));
    if (moving) return t('packChecking');
    const mine = (p) => p.n === a || (pb && p.n === b), hits = found.picks.filter(mine), stuck = found.stuck.filter(mine);
    const rows = (list) => { const x = [...new Set(list)].sort((p, q) => p - q); return x.length > 12 ? `${x.slice(0, 12).join(', ')} …` : x.join(', '); };
    const one = name(a), two = name(b), held = [...stuck.map((p) => p.row), ...found.openRows], cancel = ['cancel', t('guardCancel')];
    let follow = false;
    if (held.length) {
      const said = [t('packNumberStuck', one, two, pb, rows(held)), hits.length && t('packNumberRows', rows(hits.map((p) => p.row)))].filter(Boolean).join(' ');
      if (await ask(t('packNumberTitle', one, two, pb), said, [['only', t('packNumberOnly')], [...cancel, true]]) !== 'only') return '';
    } else if (hits.length) {
      const said = await ask(t('packNumberTitle', one, two, pb), t('packNumberText', one, two, pb, hits.length, rows(hits.map((p) => p.row))), [['follow', t('packNumberFollow'), true], ['only', t('packNumberOnly')], cancel]);
      if (said === 'cancel') return '';
      follow = said === 'follow';
    }
    const next = writablePack(), moved = change(next), bytes = packBytes(next), text = code.value, file = packFile().file, all = [...files.values()];
    if (!follow) {
      bank.change(kind, bytes);
      return [t('packRenumbered', one, two, pb, moved, 0), (hits.length || stuck.length) && t('packNumberLeft', rows([...hits, ...stuck].map((p) => p.row)))].filter(Boolean).join(' · ');
    }
    // (the song with the new numbers is written only when it plays as before)
    const made = renumberLines(lines, hits, to);
    let said;
    moving = true;
    bank.info(t('packChecking'));
    try { said = await comparedSongs([text, all], [made.join('\n'), all.map((x) => (x === file ? { name: x.name, data: bytes.buffer } : x))]); } finally { moving = false; }
    if (code.value !== text || packFile().file !== file) return t('packNumberStale');
    if (said && said !== 'unsure') return t('packNumberOther', said === 'other' ? '' : said);
    bank.together(() => { writeLines(made); bank.change(kind, bytes); });
    return [t('packRenumbered', one, two, pb, moved, hits.length), said ? t('packNumberUnsure') : t('packNumberSame')].join(' · ');
  }
  if (pb) throw new Error(t('packNumberInPack', name(b), packFile().name));
  const defs = [[sa, a], [sb, b]].filter(([d]) => d).map(([d, n]) => ({ ...at(d), n })), hits = found.picks.filter((p) => p.n === a || (sb && p.n === b));
  writeLines(renumberLines(lines, [...defs, ...hits], to));
  return t('packRenumbered', name(a), name(b), !!sb, 0, hits.length);
}
// The tables an instrument's commands take into the song, for one that goes into its text. From the
// song's own package they keep their numbers; from another (find) they come as they do into a package.
function tablesToSong(inst, find = null) {
  if (!inst.commands) return inst;
  const own = songTableList(), pack = packNow();
  if (!find) {
    for (const p of picksIn(inst.commands)) { const x = p.n !== null && !songTable(p.kind, p.n) && pack?.tables.get(p.kind + p.n); if (x) putSongTable(x); }
    return inst;
  }
  const all = pack ? copyPack(pack) : newPack();
  for (const x of own) all.tables.set(x.kind + x.n, x.item || { ...newTable(x.kind, x.n), text: x.def.src });
  const had = new Set(all.tables.keys()), c = carryTables(all, find, inst, (kind) => songTop(lines, kind));
  for (const [key, x] of all.tables) if (!had.has(key)) putSongTable(x);
  if (c.added || c.short.length) bank.o.kinds.wav.note = [c.added && t('packTables', c.added), c.short.length && t('packShort', c.short.join(' '))].filter(Boolean).join(' · ');
  return c.inst;
}
// A sample longer than the OPL4 takes: 'fit' (a lower rate), 'cut' or null. many: others may follow.
async function askLong(s, many = false) {
  const own = Math.round(s.fileRate || s.rate), fit = fitSample(s).sample, cut = fitSample(s, true).sample, sec = (n, rate = own) => (n / rate).toFixed(2);
  const loop = (x, rate) => (x.loopStart >= 0 ? t('longLoop', sec(x.loopStart, rate), sec(x.loopEnd, rate)) : ''), hz = (x) => Math.round(x.fileRate || x.rate).toLocaleString('en-US');
  const a = await ask(t('longTitle', s.name || '-'), t('longText', s.data.length.toLocaleString('en-US'), sec(s.data.length), loop(s, own), many), [
    ['fit', t('longFit'), true, t('longFitTip', hz(fit), sec(fit.data.length, fit.fileRate), loop(fit, fit.fileRate))],
    ['cut', t('longCut'), false, t('longCutTip', hz(cut), sec(cut.data.length), s.loopStart >= 0 ? t('longNoLoop') : '')],
    ['cancel', t('guardCancel')]], { choices: true });
  return a === 'cancel' ? null : a;
}
// (asked once for the files of one import)
let longAsked = {};
const askLongOnce = async (s) => { if (longAsked.how === undefined) longAsked.how = await askLong(s, longAsked.many); return longAsked.how; };
// Instruments about to be saved as .fui or .wav: what those do not hold is said first. pack: the package's name
// when it can be saved instead ('': there is none). -> whether to go on
async function askLeftOut(list, pack, savePackNow = () => savePack(pack)) {
  const some = list.map((inst) => ({ inst, out: leftOut(inst) })).filter((x) => x.out);
  if (!some.length) return true;
  const say = ({ inst, out }) => [out.volume !== 100 && t('leftVolume', out.volume), out.ranges && t('leftRanges'), out.commands && t('leftCommands', out.commands.length > 80 ? `${out.commands.slice(0, 80)} …` : out.commands)].filter(Boolean).map((x) => `· ${some.length > 1 ? `@${inst.n}: ` : ''}${x}`).join('\n');
  const title = some.length === 1 ? `@${some[0].inst.n} ${some[0].inst.name || ''}`.trim() : some.slice(0, 6).map((x) => `@${x.inst.n}`).join(', ') + (some.length > 6 ? ' …' : '');
  const text = some.slice(0, 6).map(say).join('\n') + (some.length > 6 ? '\n…' : '');
  const a = await ask(t('leftTitle', title), t(pack ? 'leftText' : 'leftLine', text), [...pack ? [['pack', t('leftPack', pack), true]] : [], ['go', t('leftGo'), !pack], ['cancel', t('guardCancel')]]);
  if (a === 'pack') savePackNow();
  return a === 'go';
}
// Save .fui of the wave editor: the instrument as it is there, or the package with it applied.
async function saveEditedFui(inst, n) {
  const pack = waveEdit?.pack !== undefined ? packFile().name : '';
  if (!(await askLeftOut([{ ...inst, n }], pack, () => { if (writeEdit()) savePack(pack); }))) return;
  download(`${(inst.name || `opl4wav_${n}`).replace(/[\\/:*?"<>|]/g, '_')}.fui`, writeWaveFui(quieterRanges(inst).inst), 'application/octet-stream');
}
function takeFiles(out, tail = '') {
  if (!out.length) return '';
  if (out.length === 1) { download(out[0].name, out[0].data, 'application/octet-stream'); return t('o4wTaken', out[0].name); }
  const name = `${packFile().name.replace(/\.o4w$/i, '') || 'waves'}${tail}.zip`;
  download(name, zip(out), 'application/zip');
  return t('o4wTaken', `${name} (${out.length})`);
}
// ---------- small pictures and sounds of the package's tabs ----------
function drawVoiceMini(canvas, v) {
  const g = setupMini(canvas), w = 44, h = 20;
  if (v.problem) return;
  const wave = oplWave(v, 88), top = Math.max(1e-6, ...wave.map(Math.abs));
  g.strokeStyle = cssColor('--accent2');
  g.beginPath();
  for (let i = 0; i < 88; i++) { const y = h / 2 - (wave[i] / top) * (h / 2 - 1); if (i) g.lineTo((i / 88) * w, y); else g.moveTo(0, y); }
  g.stroke();
}
function drawTableMini(canvas, x) {
  const g = setupMini(canvas), w = 44, h = 20, d = x.problem ? null : tableDef(x);
  if (!d?.table.main.length) return;
  const T = d.table;
  if (x.kind === 'KT') {
    const top = Math.max(1, ...T.main.map((p) => Math.abs(p.v))), one = w / T.main.length;
    g.strokeStyle = cssColor('--line'); g.beginPath(); g.moveTo(0, h / 2 + .5); g.lineTo(w, h / 2 + .5); g.stroke();
    g.fillStyle = cssColor('--accent2');
    T.main.forEach((p, i) => { const y = (p.v / top) * (h / 2 - 1); g.fillRect(i * one, h / 2 - Math.max(0, y), Math.max(1, one - 1), Math.max(1, Math.abs(y))); });
    return;
  }
  const L = tableLayout(T), [lo, hi] = tableRange(T), X = (c) => (c / L.total) * w, Y = (v) => h - 1 - ((v - lo) / (hi - lo)) * (h - 2);
  const path = (points, color) => { g.strokeStyle = color; g.beginPath(); points.forEach(([c, v], i) => (i ? g.lineTo(X(c), Y(v)) : g.moveTo(X(c), Y(v)))); g.stroke(); };
  for (const k of L.ghosts) path(k, cssColor('--accent2', 0.4));
  if (T.rel.length) path(L.rel, '#2a9d8f');
  path(L.line, cssColor('--accent2'));
}
// What an engine of its own played (renderListen), out loud; another takes its place.
let listening = null, listenSeq = 0;
async function playListen(job) {
  const id = ++listenSeq;
  unlockAudio();
  try { listening?.stop(); } catch { /* ended */ }
  listening = null;
  let pcm;
  try { ({ pcm } = await job); } catch (err) { if (id === listenSeq) bank.info(String(err.message || err)); return; }
  if (id !== listenSeq || !pcm.length) return;
  const frames = pcm.length >> 1, buffer = ctx.createBuffer(2, frames, 44100);
  for (let c = 0; c < 2; c++) { const d = buffer.getChannelData(c); for (let i = 0; i < frames; i++) d[i] = pcm[2 * i + c] / 32768; }
  const src = listening = ctx.createBufferSource(), gain = ctx.createGain();
  gain.gain.value = (+$('volume').value / 100) ** 2;
  src.buffer = buffer;
  src.connect(gain).connect(ctx.destination);
  src.start();
}
// A table with the first instrument that takes it, or on a plain looped tone.
function hearTable(x) {
  const hit = listenWith(x.kind, x.n).find((y) => y.uses), ms = clockMs(lines), one = timerMs(clockTimer(ms)), pick = `?${x.kind}${x.n}`;
  const rate = 26163, tone = plainInstrument({ name: 'tone', bits: 16, rate, fileRate: rate, loopStart: 0, loopEnd: 1000, data: Int16Array.from({ length: 1000 }, (_, i) => Math.round(9000 * (Math.sin((2 * Math.PI * i) / 100) + 0.3 * Math.sin((4 * Math.PI * i) / 100)))) });
  const notes = x.kind === 'KT' ? [0, 2, 4, 5, 7, 9, 11, 12].map((d) => ({ midi: 60 + d, clocks: 240 / one })) : [{ midi: 60, clocks: 1200 / one }];
  return songListen({ inst: hit?.inst || (hit ? null : tone), voice: hit?.voice, find: (kind, n) => (kind === x.kind && n === x.n ? x : findTable(kind, n)), pick, notes, ms });
}
const bank = new BankView($('bank'), {
  t,
  text: () => code.value,
  setText: (text) => writeLines(text.split('\n')),
  insertAt: (text) => {
    const c = pane.code;
    c.focus();
    if (document.execCommand('insertText', false, text)) return;
    c.setRangeText(text, c.selectionStart, c.selectionEnd, 'end');
    c.dispatchEvent(new Event('input'));
  },
  download: (name, bytes) => download(name, bytes, 'application/octet-stream'),
  onKind: () => markBankButtons(),
  place: () => fileGeneration,
  tip: (what, kind) => bankTip(lang, what, kind),
  kinds: {
    fm: {
      id: 'fm', label: 'FM', first: 1, mark: '@', hasNames: true, defaultFile: 'VOICE.DAT', accept: '.dat,.muc,.mub,.vgm,.vgz,.txt',
      file: () => {
        const f = attachedTagFile('voice', 'voice.dat');
        const bytes = f.file ? new Uint8Array(f.file.data) : null;
        return { name: f.tagged ? f.name : f.file ? f.file.name : '', bytes: bytes && !isScwd(bytes) ? bytes : null };
      },
      setFile: (bytes, { name, link }) => {
        attach(name, bytes.slice().buffer);
        if (link) setFileTag('voice', name);
        scheduleCheck();
      },
      read: (bytes) => readDat(bytes).map((d) => ({ n: d.n, data: d.voice, name: d.name })),
      put: (bytes, n, data, name) => writeDatSlot(bytes || newDatBytes(), n, data, name),
      validFile: (b) => b.length % 32 === 0 && b.length >= 64 && b.length <= 8192 && !isScwd(b),
      muc: () => mucVoices(code.value).map((m) => ({ ...m, data: m.voice, editable: m.form !== '%' })),
      key: voiceKey,
      usage: () => usageFor(/^(?:[ABCHIJLMNQRS]|OP3[A-F])[0-9]?$/),
      describe: (v) => `ALG ${v.alg} FB ${v.fb}`,
      drawMini: drawAlgMini,
      preview: (v) => previewInst({ kind: 'fm', voice: v }),
      initData: () => JSON.parse(JSON.stringify(INIT_VOICE)),
      removeMuc: (m) => replaceRows(m.row, m.endRow, null),
      addMuc: (n, v, name) => addDefinition(voiceLines(n, v, name), mucVoices(code.value)),
      editMuc: (m) => { const def = voiceAt(lines, m.row); if (def) openFmEditor(def); },
      editFile: (n, v, name) => {
        startEdit({ row: 0 }, true);
        waveEdit.dat = n;
        waveEdit.name = name;
        fmEditor.open({ id: n, fb: v.fb, alg: v.alg, ops: v.ops, row: 0, endRow: 0, col: 0, focus: -1, problems: [], oldLines: [] });
      },
      importFile: async (name, bytes) => (await importVoices(name, bytes)).voices.map((x) => ({ data: x.voice, name: x.name })),
    },
    scc: {
      id: 'scc', label: 'SCC', first: 0, mark: '@W', hasNames: false, defaultFile: 'SCCVOICE.DAT', accept: '.dat,.muc,.vgm,.vgz,.fur,.fuw,.txt',
      file: () => {
        const f = attachedTagFile('sccvoice', 'SCCVOICE.DAT');
        const bytes = f.file ? new Uint8Array(f.file.data) : null;
        return { name: f.tagged ? f.name : f.file ? f.file.name : '', bytes: bytes && isScwd(bytes) ? bytes : null };
      },
      // A wave file holds at least one wave: with none left, it and its tag go.
      setFile: (bytes, { name, link }) => {
        if (bytes) { attach(name, bytes.slice().buffer); if (link) setFileTag('sccvoice', name); }
        else { detach(name.toLowerCase()); removeFileTag('sccvoice'); }
        scheduleCheck();
      },
      read: (bytes) => (readScwd(bytes) || []).map((w) => ({ n: w.n, data: w.wave, name: '' })),
      put: (bytes, n, data) => {
        const list = ((bytes && readScwd(bytes)) || []).filter((w) => w.n !== n);
        if (data) list.push({ n, wave: data });
        return writeScwd(list);
      },
      validFile: (b) => !!readScwd(b),
      muc: () => mucWaves(code.value).map((m) => ({ ...m, data: m.wave, editable: true })),
      key: waveKey,
      usage: () => usageFor(/^SCC[A-E][0-9]?$/),
      describe: (w) => waveShape(w) || `${Math.min(...w)}…${Math.max(...w)}`,
      drawMini: drawWaveMini,
      preview: (w) => previewInst({ kind: 'wave', table: w.map((x) => x / 128) }),
      initData: () => Array.from({ length: 32 }, (_, i) => Math.round(127 * Math.sin((2 * Math.PI * (i + 0.5)) / 32))),
      removeMuc: (m) => replaceRows(m.row, m.endRow, null),
      addMuc: (n, w) => addDefinition([waveLine(n, w, /^[ \t]*\?W[DS]/m.test(code.value) ? 'wd' : '')], mucWaves(code.value), true),
      editMuc: (m) => { const def = waveAt(lines, m.row, code.value); if (def) openWaveEditor(def); },
      editFile: (n, w) => {
        startEdit({ row: 0 }, false);
        waveEdit.scc = n;
        waveEditor.open({ id: n, values: w.slice(), expected: 32, row: 0, endRow: 0, col: 2, closed: true, indent: '  ' });
      },
      importFile: async (name, bytes) => (await importWaves(name, bytes)).waves.map((x) => ({ data: x.wave })),
    },
    pcm: {
      id: 'pcm', label: 'PCM', first: 1, last: PCM_SLOTS, mark: '@', hasNames: true, get nameRoom() { return t('bankRoom_pcm'); }, whole: true, fileLabel: 'BIN', defaultFile: 'mucompcm.bin',
      accept: '.wav,.bin,.pcm,.mub,.vgm,.vgz,.mp3,.ogg,.flac,.aif,.aiff,.m4a', loadAccept: '.bin,.pcm',
      file: () => {
        const f = attachedTagFile('pcm', 'mucompcm.bin');
        const bytes = f.file ? new Uint8Array(f.file.data) : null;
        return { name: f.tagged ? f.name : f.file ? f.file.name : '', bytes: bytes && readPcmBank(bytes) ? bytes : null };
      },
      setFile: (bytes, { name, link }) => {
        if (bytes) { attach(name, bytes.slice().buffer); if (link) setFileTag('pcm', name); }
        else { detach(name.toLowerCase()); removeFileTag('pcm'); }
        scheduleCheck();
      },
      fileNote: (bytes) => t('pcmFileNote', Math.ceil(Math.max(0, bytes.length - 0x400) / 1024)),
      read: (bytes) => (readPcmBank(bytes)?.entries || []).map((e) => ({ n: e.n, name: e.name, data: { adpcm: e.adpcm, volume: e.volume, extra: e.extra, source: pcmSources.get(pcmKey(e.adpcm)) } })),
      put: (bytes, n, d, name) => {
        if (d && !d.adpcm) throw new Error(t('pcmMissingWav', d.wav));
        return putPcm(bytes, n, d ? { name, volume: d.volume ?? PCM_FILE_VOLUME, adpcm: d.adpcm, extra: d.extra } : null);
      },
      validFile: (b) => !!readPcmBank(b),
      muc: () => mucPcms(code.value).map((def) => ({ ...def, data: mucPcmData(def), editable: true })),
      key: (d) => (d.adpcm ? pcmKey(d.adpcm) : `wav:${d.wav}`),
      usage: () => usageFor(/^K$/),
      describe: describePcm,
      drawMini: drawPcmMini,
      preview: previewPcm,
      initData: () => {
        // A short blip to start from (Import brings real samples).
        const s = new Float32Array(Math.round(NATIVE_RATE * 0.15));
        for (let i = 0; i < s.length; i++) s[i] = 0.7 * Math.sin((2 * Math.PI * 880 * i) / NATIVE_RATE) * Math.exp(-i / (s.length / 4));
        return pcmEntry(s, NATIVE_RATE, PCM_FILE_VOLUME);
      },
      removeMuc: (m) => replaceRows(m.row, m.endRow, null),
      addMuc: (n, d, name) => {
        const audio = pcmAudio(d);
        if (!audio) return;
        const wav = writeWav(audio.samples, audio.rate);
        const file = pcmWavName(n, name, wav);
        attach(file, wav.buffer);
        // The WAV is the sample itself: 100 % (the volume also scales it).
        addDefinition([pcmLine(n, name || file.replace(/\.wav$/, ''), file, 100)], mucPcms(code.value), true);
      },
      editMuc: (m) => {
        const f = files.get(m.file.split(/[\\/]/).pop().toLowerCase());
        const w = f && readWav(new Uint8Array(f.data));
        if (!w) { bank.info(t('pcmMissingWav', m.file)); return; }
        openPcmEditor({ def: m }, m.n, { source: { samples: m.reverse ? w.samples.slice().reverse() : w.samples, rate: w.rate }, volume: m.volume }, m.name);
      },
      editFile: (n, d, name) => openPcmEditor({}, n, d, name),
      importFile: async (name, bytes) => (await importPcm(name, bytes, decodeAudioFile)).samples.map((x) => {
        if (x.adpcm) return { data: { adpcm: x.adpcm, volume: x.volume ?? PCM_FILE_VOLUME, extra: x.extra }, name: x.name };
        // Audio: down to o1 c's rate when it is above it, and at most one entry long.
        let { samples, rate } = x;
        if (rate > NATIVE_RATE * 1.02) { samples = resample(samples, rate, NATIVE_RATE); rate = NATIVE_RATE; }
        if (samples.length > 131072) samples = samples.slice(0, 131072);
        return { data: pcmEntry(samples, rate, PCM_FILE_VOLUME), name: x.name.slice(0, 16) };
      }),
    },
    // The OPL4's waves: the package of #opl4wavs, and the song's #opl4wav lines (they win).
    wav: {
      ...PACK_KIND, id: 'wav', get sub() { return t('bankSub_wav'); }, duplicate: true, first: 1, last: PACK_SLOTS, mark: '@', hasNames: true, get nameRoom() { return t('bankRoom_wav'); }, renumber: true,
      accept: '.wav,.fui,.o4w,.mp3,.ogg,.flac,.aif,.aiff,.m4a', folder: /\.(wav|fui)$/i,
      fileNote: (bytes) => t('o4wNote', packSamples(bytes), kb(Math.max(0, bytes.length - new DataView(bytes.buffer, bytes.byteOffset).getUint32(0x18, true)))),
      read: (bytes) => [...(packOf(bytes.buffer)?.instruments || [])].map(([n, inst]) => ({ n, name: inst.name, data: inst })),
      put: (bytes, n, data, name) => bank.o.kinds.wav.putAll(bytes, [{ n, data, name }]),
      // find: where the tables are that its commands take, for an instrument of another package: they come along.
      putAll: (bytes, list) => {
        const bad = list.find((x) => x.data?.problem);
        if (bad) throw new Error(bad.data.problem);
        const pack = bytes && packOf(bytes.buffer) ? copyPack(packOf(bytes.buffer)) : writablePack(), short = [];
        let came = 0;
        for (const { n, data: d, name, find } of list) {
          if (!d) { pack.instruments.delete(n); continue; }
          let inst = { ...d, name: name ?? d.name };
          delete inst.problem;
          if (find) { const c = carryTables(pack, find, inst); inst = c.inst; came += c.added; short.push(...c.short); }
          pack.instruments.set(n, inst);
        }
        const made = packBytes(pack);
        if (came || short.length) bank.o.kinds.wav.note = [came && t('packTables', came), short.length && t('packShort', short.join(' '))].filter(Boolean).join(' · ');
        return made;
      },
      muc: mucWaveInstruments,
      key: instrumentWhole,
      usage: () => usageFor(/^WAV[A-X][0-9]?$/),
      describe: (x) => {
        if (x.problem) return `⚠ ${x.problem}`;
        const s = x.samples[x.init] || x.samples[0];
        if (!s) return '—';
        return x.samples.length > 1 ? t('o4wPick', x.samples.length, kb(instrumentSize(x).bytes)) : `${(s.data.length / (s.fileRate || s.rate)).toFixed(2)}s ${kb(instrumentSize(x).bytes)}K ${s.bits}b${s.loopStart >= 0 ? ` ${t('o4wLoop')}` : ''}`;
      },
      pick: (list) => { let samples = 0, bytes = 0; for (const x of list) { const z = instrumentSize(x.data); samples += z.samples; bytes += z.bytes; } return t('o4wPick', samples, kb(bytes)); },
      drawMini: drawInstMini,
      preview: previewWave,
      // (with its tables, as the song's compiler plays it)
      listen: (x, e) => { const inst = e.muc && !e.muc.data.problem ? { ...x, commands: songCommands(e.muc) } : x; if (inst.commands?.trim()) playListen(wavListen(inst, [{ midi: 60, ms: 1200, gap: 200 }], x.volume ?? 100)); else previewWave(x); },
      initData: () => {
        // A short sine that falls (Import brings real samples).
        const rate = 22050, n = Math.round(rate * 0.3);
        return plainInstrument({ name: 'sine', bits: 8, rate, fileRate: rate, loopStart: -1, loopEnd: -1, data: Int16Array.from({ length: n }, (_, i) => Math.round(90 * Math.exp((-4 * i) / n) * Math.sin((2 * Math.PI * 440 * i) / rate)) * 256) });
      },
      moveIn: (list) => moveIntoPack('wav', list),
      usedText: (list) => { const u = rowPicks(lines, 'WAV'), tags = tagPicks(lines); return askDelete(list, (e) => ({ inst: [], rows: [...rowsOf(u, e.n), ...e.muc ? [] : tags.filter((p) => p.n === e.n).map((p) => p.row)].sort((x, y) => x - y) }), u.openRows); },
      // (a number the song has a #opl4wav line for is the song's: its rows stay, the lines that name the package's follow)
      renumberTo: (a, b) => {
        const u = rowPicks(lines, 'WAV'), own = new Set(wavTags(code.value).map((x) => x.n)), names = tagPicks(lines), theirs = (p) => !own.has(p.n), swap = getPack(b);
        const picks = u.picks.filter(theirs), stuck = u.stuck.filter(theirs), hit = (n) => [...picks, ...stuck].some((p) => p.n === n);
        for (const [n, to] of swap ? [[a, b], [b, a]] : [[a, b]]) if (own.has(to) && hit(n)) throw new Error(t('packNumberInSong', `@${to}`));
        return renumberIn('wav', a, b, {
          name: (n) => `@${n}`, inPack: (pack, n) => pack.instruments.has(n), inSong: () => null, found: { picks: [...picks, ...names], stuck, openRows: u.openRows },
          change: (pack) => { const x = pack.instruments.get(a), y = pack.instruments.get(b); pack.instruments.set(b, x); if (y) pack.instruments.set(a, y); else pack.instruments.delete(a); return 0; },
        });
      },
      dropMuc: (list) => {
        const drop = new Set(list.flatMap((m) => m.rows)), from = Math.min(...drop), to = Math.max(...drop), text = [];
        for (let r = from; r <= to; r++) if (!drop.has(r)) text.push(lines[r - 1]);
        replaceRows(from, to, text.length ? text : null);
      },
      // (its commands go into the { } of its line, with the tables they take)
      addMuc: (n, inst, name, find) => {
        inst = tablesToSong(inst, find);
        addDefinition(ownWaveLines(n, { ...inst, name: name || inst.name }), wavTags(code.value).map((w) => ({ endRow: w.line })), true);
      },
      namesFile: (m) => m.pack !== null,
      ownMuc: (m) => {
        const rows = ownWaveLines(m.n, m.data, keptBlock(m.tags));
        replaceRows(m.row, m.row, rows);
        tablesToSong(m.data);
      },
      editMuc: (m) => openWavEditor(m.n, ''),
      editFile: (n) => bankEditPack(n),
      importBegin: (count) => { longAsked = { many: count > 1 }; },
      importFile: async (name, bytes) => {
        const kind = fuiType(name, bytes), from = isPack(bytes) ? packOf(bytes.slice().buffer) : null;
        if (kind === FUI_TYPE_OPL) return Object.assign([], { other: { opl: oplFromFui(name, bytes) } });
        if (kind !== null && kind !== FUI_TYPE_MULTIPCM) return Object.assign([], { note: kind === FUI_TYPE_OPNA ? t('packOpna', name) : t('packFuiType', name, kind) });
        const got = await importWaveInstruments(name, bytes, decodeAudioFile, askLongOnce);
        const list = got.list.map((x) => ({ n: x.n, data: x.inst, name: x.name, find: from ? (k, n) => from.tables.get(k + n) : undefined }));
        if (got.left) list.note = t('longLeft', name);
        else if (got.slower || got.cut) list.note = `${name}: ${t(got.cut ? 'o4wCut' : 'o4wSlower', got.cut || got.slower)}`;
        return list;
      },
      takeOut: async (list) => {
        if (!(await askLeftOut(list.map((x) => ({ ...x.data, n: x.n, name: x.name || x.data.name })), list.some((x) => x.file) ? packFile().name : ''))) return '';
        const out = list.filter((x) => x.data.samples.length).map((x) => { const { ext, bytes } = instrumentFile({ ...x.data, name: x.name || x.data.name }); return { name: `${String(x.n).padStart(3, '0')}_${fileSafe(x.name || x.data.name) || 'wave'}${ext}`, data: bytes }; });
        return takeFiles(out);
      },
    },
    // The package's OPL voices (OP3 rows), and those in the song's text (they win).
    opl: {
      ...PACK_KIND, id: 'opl', get sub() { return t('bankSub_opl'); }, get nameRoom() { return t('bankRoom_opl'); }, first: 0, get last() { return bankTop('@'); }, fits: (n) => n <= bankTop('@'), freeFrom: 1, mark: '@',
      get choices() { return [['2', t('packOps', 2)], ['4', t('packOps', 4)]]; },
      accept: '.fui,.txt,.muc,.dat,.o4w',
      read: (bytes) => [...(packOf(bytes.buffer)?.voices.values() || [])].map(voiceEntry),
      put: (bytes, n, data, name) => bank.o.kinds.opl.putAll(bytes, [{ n, data, name }]),
      putAll: (bytes, list) => {
        const pack = bytes && packOf(bytes.buffer) ? copyPack(packOf(bytes.buffer)) : writablePack();
        for (const { n, data: d, name } of list) {
          if (d?.problem && !d.item) throw new Error(d.problem);
          if (!d) pack.voices.delete(n);
          else pack.voices.set(n, d.problem ? { ...d.item, n, name: name ?? d.item.name } : packVoiceItem(n, d, name ?? d.name, d.item));
        }
        return packBytes(pack);
      },
      muc: () => songVoices().map((x) => ({ n: x.n, row: x.line, endRow: x.endLine, name: x.voice.name || '', editable: true, data: x.voice })),
      key: (v) => (v.problem ? `?${v.item?.text}` : oplVoiceKey(v)),
      usage: () => usageFor(/^OP3[A-R][0-9]?$/),
      describe: (v) => (v.problem ? `⚠ ${v.problem}` : `${v.ops}OP ALG ${v.alg} FB ${v.fb}`),
      drawMini: drawVoiceMini,
      preview: (v) => { if (!v.problem) previewInst({ kind: 'opl', voice: v }); },
      listen: (v) => { if (!v.problem) playListen(oplListen(v, [{ midi: 60, ms: 1000, gap: 100 }])); },
      initData: (choice) => newOplVoice(+choice),
      removeMuc: (m) => replaceRows(m.row, m.endRow, null),
      addMuc: (n, v, name) => { if (!v.problem) putSongVoice(n, { ...v, name: name || v.name || '' }); },
      editMuc: (m) => { const d = songVoice(m.n); if (d) openOplEditor(d); },
      editFile: (n) => openPackVoice(n),
      moveIn: (list) => moveIntoPack('opl', list),
      usedText: (list) => { const u = op3Voices(lines); return askDelete(list, (e) => ({ inst: [], rows: rowsOf(u, e.n) }), u.openRows); },
      renumberTo: (a, b) => renumberIn('opl', a, b, {
        name: (n) => `@${n}`, inPack: (pack, n) => pack.voices.has(n), inSong: songVoice, found: op3Voices(lines), at: (d) => ({ row: d.line, ...numberAt(lines[d.line - 1], /@[ \t]*/g) }),
        change: (pack) => { const x = pack.voices.get(a), y = pack.voices.get(b); pack.voices.delete(a); pack.voices.set(b, { ...x, n: b }); if (y) pack.voices.set(a, { ...y, n: a }); return 0; },
      }),
      importFile: async (name, bytes) => {
        if (isPack(bytes)) return [...(packOf(bytes.slice().buffer)?.voices.values() || [])].map(voiceEntry);
        const kind = fuiType(name, bytes);
        if (kind === FUI_TYPE_OPL) return oplFromFui(name, bytes);
        if (kind === FUI_TYPE_MULTIPCM) {
          const got = await importWaveInstruments(name, bytes, null);
          return Object.assign([], { other: { wav: got.list.map((x) => ({ n: x.n, data: x.inst, name: x.name })) } });
        }
        if (kind !== null) return Object.assign([], { note: kind === FUI_TYPE_OPNA ? t('packOpna', name) : t('packFuiType', name, kind) });
        const text = decodeText(bytes), list = parseOplVoices(text).list.filter((x) => x.voice).map((x) => ({ n: x.n, data: x.voice, name: x.voice.name || '' }));
        if (list.length) return list;
        // (an FM voice file, or a song with FM voices: not these)
        let fm = false;
        try { fm = (await importVoices(name, bytes)).voices.length > 0; } catch { /* neither */ }
        return fm ? Object.assign([], { note: t('packOpna', name) }) : [];
      },
      takeOut: (list) => takeFiles(list.filter((x) => !x.data.problem).map((x) => ({ name: `${String(x.n).padStart(3, '0')}_${fileSafe(x.name || x.data.name) || 'opl'}.fui`, data: writeOplFui({ ...x.data, name: x.name || x.data.name || '' }) })), '_opl'),
      takeText: (list) => {
        const text = list.filter((x) => !x.data.problem).flatMap((x) => [...formatOplVoice(x.n, { ...x.data, name: x.name || x.data.name || '' }), '']).join('\n');
        if (!text) return '';
        const file = `${packFile().name.replace(/\.o4w$/i, '') || 'opl'}_${t('packVoicesText')}.txt`;
        download(file, new TextEncoder().encode(text), 'text/plain');
        return t('o4wTaken', file);
      },
    },
    // The package's tables (?VE ?KE ?PE ?KT), and those the song defines (they win). Their numbers here:
    // 1,024 for each kind, in the order of TABLE_KINDS.
    tbl: {
      ...PACK_KIND, id: 'tbl', get sub() { return t('bankSub_tbl'); }, get nameRoom() { return t('bankRoom_tbl'); }, first: 0, last: 4 * 1024 - 1, mark: '?',
      numberText: (n) => `?${TABLE_KINDS[n >> 10]}${n & 1023}`, has: (n) => (n & 1023) <= bankTop(TABLE_KINDS[n >> 10]), fits: (n) => (n & 1023) <= bankTop(TABLE_KINDS[n >> 10]),
      get choices() { return TABLE_KINDS.map((k) => [k, t('packKind')[k]]); }, choiceOf: (n) => TABLE_KINDS[n >> 10],
      range: (k) => { const i = TABLE_KINDS.indexOf(k); return i < 0 ? null : [i * 1024, i * 1024 + bankTop(k)]; },
      accept: '.muc,.txt,.o4w',
      read: (bytes) => [...(packOf(bytes.buffer)?.tables.values() || [])].map(tableEntry),
      put: (bytes, n, data, name) => bank.o.kinds.tbl.putAll(bytes, [{ n, data, name }]),
      putAll: (bytes, list) => {
        const pack = bytes && packOf(bytes.buffer) ? copyPack(packOf(bytes.buffer)) : writablePack();
        for (const { n, data: d, name } of list) {
          if (d?.problem) throw new Error(d.problem);
          const kind = TABLE_KINDS[n >> 10], key = kind + (n & 1023);
          if (d) pack.tables.set(key, { ...d, kind, n: n & 1023, name: name ?? d.name }); else pack.tables.delete(key);
        }
        return packBytes(pack);
      },
      renumbered: (x, n) => ({ ...x, n: n & 1023 }),
      muc: () => songTableList().map((x) => ({ n: tableId(x), row: x.row, endRow: x.endRow, name: '', editable: !!x.item, data: x.item || { problem: t('packTableBad', `?${x.kind}${x.n}`), kind: x.kind, n: x.n, text: x.def.src } })),
      badText: (m) => m.data.problem,
      key: (x) => (x.problem ? `!${x.text}` : tableKey(x)),
      usage: () => {
        const count = new Map(), pack = packNow();
        for (const p of songPicks(lines)) { const id = tableId(p); count.set(id, (count.get(id) || 0) + 1); }
        for (const x of pack?.tables.values() || []) { const k = tableUsers(pack, x.kind, x.n).length; if (k) count.set(tableId(x), (count.get(tableId(x)) || 0) + k); }
        return count;
      },
      usesTip: (e) => { const u = tableUse(e.n); return t('packUses', u.inst.length, u.rows.length); },
      describe: (x) => {
        if (x.problem) return `⚠ ${x.problem}`;
        const d = tableDef(x);
        if (!d) return '—';
        const base = x.kind === 'KE' && (x.speed !== 100 || x.depth !== 100) ? ` · ${x.speed},${x.depth}` : '';
        // (its clocks, those of the part that repeats, and those after the key off)
        const T = d.table, L = tableLayout(T);
        return (x.kind === 'KT' ? `${T.main.length}` : `${L.end}%${T.loop >= 0 ? ` L${L.end - L.loopX}%` : ''}${T.rel.length ? ` /${T.rel.reduce((k, p) => k + p.n, 0)}%` : ''}`) + base;
      },
      drawMini: drawTableMini,
      listen: (x) => { if (!x.problem) playListen(hearTable(x)); },
      initData: (kind, n) => newTable(kind, n & 1023),
      removeMuc: (m) => replaceRows(m.row, m.endRow, null),
      addMuc: (n, x, name) => { putSongTable({ ...x, kind: TABLE_KINDS[n >> 10], n: n & 1023, name: name || x.name }); },
      editMuc: (m) => { const d = tableAt(lines, m.row); if (d?.fixed) openTableEditor(d); },
      editFile: (n) => openPackTable(TABLE_KINDS[n >> 10], n & 1023),
      moveIn: (list) => moveIntoPack('tbl', list),
      usedText: (list) => { const open = []; openKinds(lines, open); return askDelete(list, (e) => tableUse(e.n), open.filter((x) => list.some((e) => TABLE_KINDS[e.n >> 10] === x.kind)).map((x) => x.row)); },
      renumberTo: (a, b) => {
        const kind = TABLE_KINDS[a >> 10], open = [];
        openKinds(lines, open);
        return renumberIn('tbl', a & 1023, b & 1023, {
          name: (n) => `?${kind}${n}`, inPack: (pack, n) => pack.tables.has(kind + n), inSong: (n) => songTable(kind, n), found: { picks: songPicks(lines).filter((p) => p.kind === kind), stuck: [], openRows: open.filter((x) => x.kind === kind).map((x) => x.row) }, at: (d) => ({ row: d.row, ...numberAt(lines[d.row - 1], /^\?[A-Z]{2}[ \t]*/g) }),
          change: (pack) => {
            const made = renumberTable(pack, kind, a & 1023, b & 1023);
            const follow = [...made.instruments].filter(([n, x]) => x !== pack.instruments.get(n)).length;
            Object.assign(pack, made);
            return follow;
          },
        });
      },
      importFile: (name, bytes) => (isPack(bytes) ? [...(packOf(bytes.slice().buffer)?.tables.values() || [])].map(tableEntry)
        : songTables(decodeText(bytes).replace(/\r\n?/g, '\n').split('\n')).filter((x) => x.item).map((x) => ({ n: tableId(x), data: x.item, name: '' }))),
    },
  },
});
bankReady = true;
let bankTimer = 0;
function scheduleBank() {
  if (splitMode !== 'bank') return;
  clearTimeout(bankTimer);
  bankTimer = setTimeout(() => bank.refresh(), 200);
}
// Replaces rows from..to (1-based) of the text with `rows` (null: removes them).
function replaceRows(from, to, rows) {
  const starts = [0];
  for (let i = 0; i < lines.length; i++) starts.push(starts[i] + lines[i].length + 1);
  const a = starts[from - 1];
  let b = to < lines.length ? starts[to] : code.value.length;
  const text = rows ? rows.join('\n') + '\n' : '';
  // Removing a definition takes the blank line after it too.
  if (!rows && lines[to] === '' && to < lines.length) b = starts[to + 1] ?? code.value.length;
  writeText(text, a, b);
}
// A new definition: after the last one of its kind, or (waves) before the first part line,
// or at the end.
function addDefinition(rows, defs, beforeMusic = false) {
  let after = defs.length ? defs[defs.length - 1].endRow : lines.length;
  if (!defs.length && beforeMusic) {
    const first = lines.findIndex((l) => partLine(l));
    if (first >= 0) after = first;
  }
  const starts = [0];
  for (let i = 0; i < lines.length; i++) starts.push(starts[i] + lines[i].length + 1);
  const at = after < lines.length ? starts[after] : code.value.length;
  // A first definition gets a blank line around it, unless one is there already.
  const blankBefore = after === 0 || !lines[after - 1].trim();
  const text = (at === code.value.length && !code.value.endsWith('\n') ? '\n' : '') + (defs.length || blankBefore ? '' : '\n') + rows.join('\n') + '\n' + (defs.length || at === code.value.length ? '' : '\n');
  writeText(text, at, at);
}
// #voice / #sccvoice: the existing tag gets the new name, or one is added after the first
// header tags (before the music, where MUCOMSX wants #sccvoice).
function setFileTag(tag, name) {
  const m = new RegExp(`^#${tag}[ \\t]+([^\\s;]+)`, 'im').exec(code.value);
  if (m) {
    const at = m.index + m[0].length - m[1].length;
    if (m[1] !== name) { writeText(name, at, at + m[1].length); }
    return;
  }
  let row = 0;
  while (row < lines.length && /^#/.test(lines[row]) && !/^#\s*\*/.test(lines[row])) row++;
  const starts = [0];
  for (let i = 0; i < lines.length; i++) starts.push(starts[i] + lines[i].length + 1);
  const at = row < lines.length ? starts[row] : code.value.length;
  writeText(`#${tag} ${name}\n`, at, at);
}
// #opl4wavs: as setFileTag, with a name that may hold blanks when it is written by hand.
function setPackTag(name) {
  const m = /^#opl4wavs(?![A-Za-z0-9_])([ \t]*)([^;\n]*)/im.exec(code.value);
  if (!m) { setFileTag('opl4wavs', name); return; }
  const from = m.index + '#opl4wavs'.length, to = m.index + m[0].trimEnd().length, text = ' ' + name;
  if (code.value.slice(from, Math.max(from, to)) === text) return;
  writeText(text, from, Math.max(from, to));
}
function removeFileTag(tag) {
  const m = new RegExp(`^#${tag}[ \\t]+[^\\n]*\\n?`, 'im').exec(code.value);
  if (!m) return;
  writeText('', m.index, m.index + m[0].length);
}
// FM bank / SCC bank, in the voice / PCM files card: each opens the bank on its tab (and
// closes it when that tab is showing); from the channel view it goes back to the editor.
function markBankButtons() {
  for (const id of ['bankToggle', 'sccBankToggle', 'pcmBankToggle', 'wavBankToggle']) { const kind = $(id).dataset.kind; $(id).setAttribute('aria-pressed', String(splitMode === 'bank' && (bank.kind === kind || bank.k.group === bank.o.kinds[kind].group && !!bank.k.group))); }
}
for (const id of ['bankToggle', 'sccBankToggle', 'pcmBankToggle', 'wavBankToggle']) {
  $(id).addEventListener('click', () => {
    const kind = $(id).dataset.kind;
    if (splitMode === 'bank' && bank.kind === kind) { setSplit('off'); return; }
    if (viewMode === 'channels') setView('editor');
    bank.kind = kind;
    if (splitMode !== 'bank') setSplit('bank'); else bank.refresh();
    markBankButtons();
    bank.focus();   // so the bank's keys work at once
  });
}
for (const p of panes) p.code.addEventListener('input', (e) => {
  // (the text's Undo and Redo go over what the bank changed in it: its file goes along)
  if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') bank.followText(e.inputType === 'historyUndo');
  scheduleBank();
  scheduleSheet();
});

// ---------- start ----------
{
  const savedVolume = store.get(STORE_VOLUME);
  if (savedVolume !== null) $('volume').value = savedVolume;
  const savedFont = store.get(STORE_FONT);
  if (savedFont !== null) setFontSize(savedFont);
  const savedUi = store.get(STORE_UI);
  if (savedUi !== null) setUiSize(savedUi);
  setZoom(DEFAULT_SCALE);
  // Restore your text synchronously so nothing loaded later can overwrite what you type.
  // An empty editor stays empty (New); only a first visit gets the demo.
  const saved = store.get(STORE_SOURCE);
  if (saved !== null) {
    setSource(saved);
    try {
      const song = JSON.parse(store.get(STORE_SONG) || 'null');
      if (song?.name) sourceName = song.name;
      if (typeof song?.current === 'string' && song.current !== 'demo') current = song.current;
      const from = typeof song?.place === 'string' ? song.place : current.startsWith('repo:') ? current.slice(5, current.lastIndexOf('/') + 1) : null;
      if (from) songPlace = { repo: from };
    } catch { /* keep the defaults */ }
    // Your own text from an earlier visit may never have been saved to a file.
    if (current === 'mine') loadedText = null;
  } else renderGutter();
  setSplit(store.get(STORE_SPLIT) || 'off');
  setLoopMode(loopMode);
  if (store.get(STORE_PLAYLIST_W)) $('work').style.setProperty('--plw', store.get(STORE_PLAYLIST_W));
  setPlaylistMode(store.get(STORE_PLAYLIST) === '1');
  applyLanguage();
  if (!engineReady) setStatus(t('loading'));
  (async () => {
    try { samples = await (await fetch('samples.json')).json(); } catch { samples = []; }
    if (saved === null && !code.value) {
      const demo = decodeText(await (await fetch('demo.muc')).arrayBuffer());
      if (!code.value) {   // still untouched while the demo was loading
        setSource(demo);
        sourceName = 'DEMO.MUC';
        current = 'demo';
      }
    }
    buildExamples();
  })();
}

// The voice / PCM files that went with the restored song. Play waits for this.
const filesRestored = (async () => {
  const generation = fileGeneration;
  const kept = await fileStore.all();
  if (generation !== fileGeneration) return;
  for (const f of kept) if (f && f.name && f.data && !files.has(f.name.toLowerCase())) attach(f.name, f.data, false, f.origin || null);
  // (a package changed on the last visit, and not saved since)
  try { for (const key of JSON.parse(store.get(STORE_PACKS) || '[]')) if (files.has(key)) packSaved.set(key, null); } catch { /* none */ }
  markPacks();
  if (kept.length) scheduleCheck();
  try { await recoverMissingFiles(); } catch { /* listed as not attached */ }
})();


// ---------- share links (share.js) ----------
const safePath = (p) => typeof p === 'string' && p.startsWith(SAMPLES_ROOT) && !p.split('/').includes('..');

$('shareBtn').addEventListener('click', async () => {
  const info = [];
  const li = (text, warn = false) => info.push({ text, warn });
  let url;
  // Whether what the link opens is what plays now (then it starts playing too).
  let sharesPlaying = playing && !playingName;
  try {
    const base = pageBase(location);
    const folder = playlistMode ? playlistFolder() : null;
    const now = playlist.current;
    const fileOpen = viewMode === 'channels' && !!playingName && openFile;
    // What is open now: the playlist of a sample folder (while its song, or none, is what is
    // open), a .vgm / .mub in the channel view, else the text.
    const nowIsPlaylists = !now || (fileOpen ? openFile.repoPath === now.repoPath : current === 'repo:' + now.repoPath);
    if (folder && nowIsPlaylists) {
      sharePlaylist();
      return;
    }
    if (fileOpen && openFile.repoPath && safePath(openFile.repoPath)) {
      url = `${base}?sample=${openFile.repoPath.slice(SAMPLES_ROOT.length).split('/').map(encodeURIComponent).join('/')}`;
      li(t('shareFileRepo', openFile.name));
      sharesPlaying = playing;
    } else if (fileOpen) {
      if (openFile.lack) { setStatus(lackText(openFile.lack), true); return; }   // (not a link to a song with samples left out)
      // the limit is on what the link carries (packed): a plain .vgm packs well
      const payload = await encodeFile(openFile);
      const kb = (payload.length * 3 / 4 / 1024).toFixed(1);
      if (payload.length * 3 / 4 > FILE_LIMIT) { setStatus(t('shareFileTooBig', openFile.name, kb), true); return; }
      url = `${base}#f=${payload}`;
      li(t('shareFileEmbedded', openFile.name, kb));
      sharesPlaying = playing;
    } else if (current.startsWith('repo:') && safePath(current.slice(5))) {
      url = `${base}?sample=${current.slice(5 + SAMPLES_ROOT.length).split('/').map(encodeURIComponent).join('/')}`;
      li(t('shareSample', sourceName));
    } else if (Object.hasOwn(BUILT_IN, current)) {
      url = `${base}?ex=${current}`;
      li(t('shareExample'));
    } else {
      // The files the song names: from the repository by path, small ones of yours inside
      // the link, the rest listed as missing.
      const repoFiles = [], embedded = [], missing = [];
      let room = EMBED_LIMIT;
      // (Found as the engine finds them: by name or its 8.3 form, and the default voice files
      // the song reads without a tag, when they are attached.)
      const names = [...new Set(referencedFiles().map((r) => r.split(/[\\/]/).pop()))];
      const taken = new Set();
      for (const ref of [...names, ...defaultRefs().filter((d) => attachedFor(d))]) {
        const f = attachedFor(ref);
        if (!f) { missing.push(ref); continue; }
        if (taken.has(f.name.toLowerCase())) continue;
        taken.add(f.name.toLowerCase());
        if (f.origin && safePath(f.origin)) repoFiles.push({ name: f.name, path: f.origin });
        else if (f.data.byteLength <= room) { embedded.push({ name: f.name, data: f.data }); room -= f.data.byteLength; }
        else missing.push(ref);
      }
      const payload = await encodeSong({ name: sourceName, text: code.value, repoFiles, embedded });
      url = `${base}#s=${payload}`;
      li(t('shareText', (payload.length * 3 / 4 / 1024).toFixed(1)));
      if (repoFiles.length) li(t('shareRepoFiles', repoFiles.map((f) => f.name).join(', ')));
      if (embedded.length) li(t('shareEmbedded', embedded.map((f) => f.name).join(', ')));
      if (missing.length) li(t('shareMissing', missing.join(', ')), true);
    }
  } catch (e) {
    setStatus(t('shareFailed') + e.message, true);
    return;
  }
  if (url.length > 8000) li(t('shareLong', url.length), true);
  showShareDialog(url, info, sharesPlaying);
});
// The share dialog with a link and what it carries.
function showShareDialog(url, info, startsPlaying = playing) {
  // A query parameter, before a #s= payload.
  const param = (u, kv) => {
    const hash = u.indexOf('#');
    const [head, tail] = hash < 0 ? [u, ''] : [u.slice(0, hash), u.slice(hash)];
    return `${head}${head.includes('?') ? '&' : '?'}${kv}${tail}`;
  };
  // The tracker or the oscilloscope, when one is open, opens with the link too.
  if (splitMode === 'tracker' || splitMode === 'scope') {
    url = param(url, `view=${splitMode}`);
    info.push({ text: t('shareView', t(splitMode === 'tracker' ? 'trkTitle' : 'scopeTitle')) });
  }
  // Playing or paused now: the link starts the song; stopped: it only opens it.
  if (startsPlaying) {
    url = param(url, 'play=1');
    info.push({ text: t('shareAutoPlay') });
  }
  info.push({ text: t('shareHow') });
  $('shareUrl').value = url;
  $('shareInfo').innerHTML = '';
  for (const x of info) { const el = document.createElement('li'); el.textContent = x.text; if (x.warn) el.className = 'warn'; $('shareInfo').appendChild(el); }
  $('shareCopy').textContent = t('shareCopy');
  $('shareNative').hidden = !navigator.share;
  $('shareDlg').showModal();
  $('shareUrl').focus();
  $('shareUrl').select();
}

// The playlist's link: a playlist of one repository folder's samples (what its 📂 opens)
// is shared as ?playlist=<folder>, with &song= for the song chosen in it.
const dirOf = (path) => path.slice(0, path.lastIndexOf('/'));
// The repository folder the playlist is made of, or null (songs of yours, or several folders).
function playlistFolder() {
  const items = playlist.items;
  const dir = items.length && items.every((x) => x.repoPath) ? dirOf(items[0].repoPath) : null;
  return dir && safePath(dir + '/') && items.every((x) => dirOf(x.repoPath) === dir) ? dir : null;
}
// The name of the folder of the computer that all the songs are from, or null.
function localFolderOf(items) {
  const dirs = new Set(items.map((x) => (x.folder ? dirOf(x.folderPath || '') || x.folder.name || '' : '')));
  return dirs.size === 1 ? [...dirs][0] || null : null;
}
function sharePlaylist() {
  const items = playlist.items;
  const dir = playlistFolder();
  if (!dir) { setStatus(t('plShareOnlyFolder'), true); return; }
  const enc = (s) => s.split('/').map(encodeURIComponent).join('/');
  const now = playlist.current;
  const url = `${pageBase(location)}?playlist=${enc(dir.slice(SAMPLES_ROOT.length))}` + (now ? `&song=${encodeURIComponent(now.name)}` : '');
  const info = [{ text: t('plShareInfo', dir.slice(SAMPLES_ROOT.length), items.length) }];
  if (now) info.push({ text: t('plShareSong', now.name) });
  showShareDialog(url, info);
}
$('shareCopy').addEventListener('click', async () => {
  const url = $('shareUrl').value;
  try { await navigator.clipboard.writeText(url); }
  catch { $('shareUrl').select(); document.execCommand('copy'); }
  $('shareCopy').textContent = t('shareCopied');
});
$('shareNative').addEventListener('click', () => navigator.share({ title: sourceName, url: $('shareUrl').value }).catch(() => {}));
$('shareClose').addEventListener('click', () => $('shareDlg').close());

// The song you had open, kept while a shared one is looked at (IndexedDB, one record).
const backupStore = {
  db: null,
  open() {
    return (this.db ||= new Promise((resolve, reject) => {
      const r = indexedDB.open('mucplayground-backup', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('b');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    }));
  },
  async run(mode, op) {
    const st = (await this.open()).transaction('b', mode).objectStore('b');
    return new Promise((resolve, reject) => {
      const q = op(st);
      st.transaction.oncomplete = () => resolve(q.result);
      st.transaction.onerror = () => reject(st.transaction.error);
      st.transaction.onabort = () => reject(st.transaction.error || new Error('aborted'));
    });
  },
  // true when the song is kept (false: no storage here, or no room)
  put(v) { return this.run('readwrite', (st) => st.put({ ...v, files: v.files.map(toKeep) }, 'song')).then(() => true, () => { this.db = null; return false; }); },
  get() { return this.run('readonly', (st) => st.get('song')).then(async (b) => b && { ...b, files: await Promise.all((b.files || []).map(fromKept)) }).catch(() => null); },
  clear() { return this.run('readwrite', (st) => st.delete('song')).catch(() => {}); },
};
function showSharedNote(kept) {
  $('sharedNoteText').textContent = t('sharedKept');
  $('sharedRestore').textContent = t('sharedRestore');
  $('sharedNote').hidden = !kept;
}
$('sharedDismiss').addEventListener('click', () => { $('sharedNote').hidden = true; });
// The kept song comes back. A changed song it replaces is kept in its place (the two swap,
// and "Bring it back" returns that one); when that cannot be done, nothing changes.
$('sharedRestore').addEventListener('click', async () => {
  const live = newOpen();
  const b = await backupStore.get();
  if (!live()) return;
  if (!b) { $('sharedNote').hidden = true; return; }
  if (!(await guardDraft(live.asked)) || !live()) return;
  const swapped = editorChanged() || !!packUnsaved();
  if (swapped) {
    const name = sourceName;
    if (!(await backupStore.put(songToKeep())) || !live()) { if (live()) setStatus(t('restoreNotKept', name), true); return; }
  }
  $('sharedNote').hidden = !swapped;
  stop();
  clearFiles();
  setSource(b.text);
  loadedText = null;   // your song again: asked about before it is replaced
  sourceName = b.name || 'SONG.MUC';
  songPlace = b.place ? { repo: b.place } : null;
  current = 'mine';
  saveSong();
  buildExamples();
  for (const f of b.files || []) {
    attach(f.name, f.data, true, f.origin || null);
    if (f.unsaved) packSaved.set(f.name.toLowerCase(), null);   // (still in no file of yours)
  }
  markPacks();
  if (!swapped) backupStore.clear();
  setStatus(t(swapped ? 'sharedSwapped' : 'sharedRestored'));
});

// Opening a share link: the address is cleaned at once (a reload keeps what you do next),
// your own song is kept aside, then the shared one is loaded. A link that cannot be opened
// leaves your song where it was, says what was not found, and plays nothing.
(async () => {
  let fileStarted = false;   // a shared .mub / .vgm (with &play=1) already plays once opened
  const req = sharedRequest(location);
  if (!req) return;
  history.replaceState(null, '', pageBase(location));
  await filesRestored;
  let kept = false;
  const before = { text: code.value, current };
  if ((current === 'mine' && code.value.trim()) || packUnsaved()) {
    kept = await backupStore.put(songToKeep());
    // It cannot be kept aside here: a changed song is asked about (cancel: the link is not opened).
    if (!kept && (editorChanged() || packUnsaved()) && !(await askWithoutBackup())) { setStatus(engineReady ? t('ready') : t('loading')); return; }
  }
  // (kept aside: asked about only when you change something while the link's song is on its way)
  const live = newOpen(newAsked(true));
  // "Bring it back" is offered when the link has taken your song's place.
  const showKept = () => showSharedNote(kept && (code.value !== before.text || current !== before.current));
  try {
    if (req.playlist) {
      // A folder of samples in playlist mode; the song named, else the first, in the editor.
      const dir = SAMPLES_ROOT + req.playlist;
      if (!safePath(dir + '/')) throw new Error(req.playlist);
      await readSampleTree(false);
      if (!live()) return;   // (you opened another song meanwhile)
      const paths = sampleTree.files.filter((f) => PLAYABLE.test(f) && dirOf(f) === dir)
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      if (!paths.length) throw new Error(t('plNoSongs', req.playlist));
      const items = repoItems(paths);
      await openInPlaylist(items, { quiet: true });
      const pick = items.find((x) => x.name.toLowerCase() === (req.song || '').toLowerCase()) || items[0];
      const opened = await loadRepoFile(pick.repoPath, { openOnly: !req.play, live: newOpen(live.asked) });
      if (!opened) throw new Error(pick.name);
      playlist.setCurrent(pick);
      if (opened === 'played') fileStarted = true;
      showKept();
      if (req.view) setSplit(req.view);
      sharedStatus = { text: t('plSharedOpened', req.playlist, items.length), err: false };
      setStatus(sharedStatus.text);
      if (engineReady) sharedStatus = null;
      if (req.play && !fileStarted && current === 'repo:' + pick.repoPath) play();
      return;
    }
    if (req.sample) {
      const path = SAMPLES_ROOT + req.sample;
      if (!safePath(path)) throw new Error(req.sample);
      const opened = await loadRepoFile(path, { openOnly: !req.play, live });
      if (!opened && !live()) return;
      if (!opened) throw new Error(req.sample);
      fileStarted = opened === 'played';
    } else if (req.file) {
      const f = await decodeFile(req.file);
      if (kindOf(f.name, f.data) === 'muc') throw new Error(f.name);
      fileStarted = true;
      playFile(f.name, f.data);
      showKept();
      sharedStatus = { text: t('sharedOpened', f.name), err: false };
      setStatus(sharedStatus.text);
      if (engineReady) sharedStatus = null;
      if (req.view) setSplit(req.view);
      return;
    } else if (req.example) {
      current = 'shared';   // (not your text: loadExample does not ask)
      await loadExample(req.example, live);
      if (!live()) return;
      if (current !== req.example) { if (current === 'shared') current = before.current; throw new Error(req.example); }
    } else {
      const song = await decodeSong(req.payload);
      if (!live() || !(await guardEditor(live)) || !live()) return;
      stop();
      clearFiles();
      setSource(song.text);
      sourceName = song.name;
      const near = song.repoFiles.find((f) => safePath(f.path))?.path;
      if (near) songPlace = { repo: dirOf(near) + '/' };
      current = 'mine';
      saveSong();
      buildExamples();
      for (const f of song.embedded) attach(f.name, f.data);
      for (const f of song.repoFiles) {
        if (!safePath(f.path)) continue;
        try {
          const data = await fetchRepoFile(f.path);
          if (!live()) return;
          if (!isAttached(f.name)) attach(f.name, data, true, f.path);
        } catch { /* listed as missing */ }
      }
    }
    showKept();
    // a .mub / .vgm sample is the file opened, not the text
    sharedStatus = { text: t('sharedOpened', req.sample && openFile?.repoPath === SAMPLES_ROOT + req.sample ? openFile.name : sourceName), err: false };
  } catch (e) {
    showKept();
    sharedStatus = { text: t('sharedBad') + e.message, err: true };
  }
  if (req.view) setSplit(req.view);
  setStatus(sharedStatus.text, sharedStatus.err);
  const failed = sharedStatus.err;
  if (engineReady) sharedStatus = null;
  // The link asks for the song to play (a .mub / .vgm sample already plays once opened).
  if (req.play && !failed && !fileStarted) play();
})();

window.mucStarted = true;   // (index.html: all the modules came, and fit)
