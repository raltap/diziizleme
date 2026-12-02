import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidVideoCandidateTitle,
  hasForbiddenForeignLanguageSignal,
  scoreDailymotionEpisodeMatch,
  partitionPrimaryAndBackupStreams,
  rewriteHlsMasterDefaultAudio,
  getBilingualTitleVariants,
  isAnimeOrCartoonTitle,
  isAnimationMovieTitle,
  type NativeStreamOption,
  type DirectEmbedSource,
} from './streamLogic';

test('isValidVideoCandidateTitle rejects gaming, Minecraft, 7DS Grand Cross, streamers, reactions & reviews', () => {
  assert.equal(isValidVideoCandidateTitle('Nanatsu no Taizai Grand Cross 7DS Boss Fight Gameplay'), false);
  assert.equal(isValidVideoCandidateTitle('Sürekli Dizi Minecraft Haritası Oynuyoruz!'), false);
  assert.equal(isValidVideoCandidateTitle('Regular Show Roblox Map Walkthrough'), false);
  assert.equal(isValidVideoCandidateTitle('Nanatsu no Taizai Chapter 346 Live Reaction Twitch Yayını'), false);
  assert.equal(isValidVideoCandidateTitle('Bakugan Oyuncak Kutu Açılımı Unboxing'), false);
  assert.equal(isValidVideoCandidateTitle('Game of Thrones 1. Bölüm İnceleme ve Analiz'), false);
  assert.equal(isValidVideoCandidateTitle('Nanatsu no Taizai AMV Opening Nightcore'), false);

  // Genuine episodes & movies must pass
  assert.equal(isValidVideoCandidateTitle('Bakugan 1. Sezon 1. Bölüm Türkçe Dublaj'), true);
  assert.equal(isValidVideoCandidateTitle('SÜREKLİ DİZİ | Birinci Bölüm | Güç | TAM BÖLÜM'), true);
  assert.equal(isValidVideoCandidateTitle('Pulsar 1. Bölüm - FULL HD'), true);
  assert.equal(isValidVideoCandidateTitle('Aslan Ailem 5. Bölüm'), true);
  assert.equal(isValidVideoCandidateTitle('Harry Potter ve Felsefe Taşı 1080p Türkçe Dublaj'), true);
});

test('hasForbiddenForeignLanguageSignal hard-rejects Hindi/Devanagari/Tamil/Urdu/Brazilian dubs while allowing TR/EN', () => {
  assert.equal(hasForbiddenForeignLanguageSignal('बकुगन एपिसोड 1 हिंदी में'), true);
  assert.equal(hasForbiddenForeignLanguageSignal('Bakugan Episode 1 in Hindi Dubbed'), true);
  assert.equal(hasForbiddenForeignLanguageSignal('Bakugan Battle Brawlers Ep 1', 'hi'), true);
  assert.equal(hasForbiddenForeignLanguageSignal('Regular Show Episode 1 Tamil Dub'), true);
  assert.equal(hasForbiddenForeignLanguageSignal('Aslan Ailem Capitulo 1 En Espanol'), true);
  assert.equal(hasForbiddenForeignLanguageSignal('Nanatsu no Taizai Dublado No Brasil'), true);

  // Turkish & English allowed
  assert.equal(hasForbiddenForeignLanguageSignal('Bakugan 1. Sezon 1. Bölüm Türkçe Dublaj', 'tr'), false);
  assert.equal(hasForbiddenForeignLanguageSignal('Regular Show Season 1 Episode 1 Full', 'en'), false);
  assert.equal(hasForbiddenForeignLanguageSignal('Pulsar 1. Bölüm - FULL HD', 'tr'), false);
});

test('scoreDailymotionEpisodeMatch accepts 10m Sürekli Dizi & 21m Bakugan TR, rejects Hindi & 21m Spanish Aslan Ailem', () => {
  const surekliScore = scoreDailymotionEpisodeMatch(
    'SÜREKLİ DİZİ | Birinci Bölüm | Güç | TAM BÖLÜM',
    ['Sürekli Dizi', 'Regular Show'],
    1,
    613,
    { isCartoonOrAnime: true, langCode: 'tr' }
  );
  assert.ok(surekliScore >= 200, `Expected high score for Turkish Sürekli Dizi ep 1, got ${surekliScore}`);

  const bakuganTrScore = scoreDailymotionEpisodeMatch(
    'Bakugan 1. Sezon 1. Bölüm Türkçe Dublaj',
    ['Bakugan', 'Bakugan Battle Brawlers'],
    1,
    1282,
    { isCartoonOrAnime: true, langCode: 'tr' }
  );
  const bakuganEnScore = scoreDailymotionEpisodeMatch(
    'Bakugan Battle Brawlers Episode 1',
    ['Bakugan', 'Bakugan Battle Brawlers'],
    1,
    1282,
    { isCartoonOrAnime: true, langCode: 'en' }
  );
  const bakuganHindiScore = scoreDailymotionEpisodeMatch(
    'Bakugan Episode 1 Hindi Dubbed',
    ['Bakugan', 'Bakugan Battle Brawlers'],
    1,
    1282,
    { isCartoonOrAnime: true, langCode: 'hi' }
  );
  assert.ok(bakuganTrScore > bakuganEnScore, `Expected TR (${bakuganTrScore}) > EN (${bakuganEnScore})`);
  assert.equal(bakuganHindiScore, -1);

  // Aslan Ailem: 21-min Spanish Capitulo 1 must be rejected (-1), while 76-min/2h full episode wins
  const aslanShortSpanish = scoreDailymotionEpisodeMatch(
    'Aslan Ailem (Mi familia) Capitulo 1',
    ['Aslan Ailem', 'My Lion Family'],
    1,
    1271,
    { isTurkishShow: true }
  );
  const aslanFullTr = scoreDailymotionEpisodeMatch(
    'Aslan Ailem 1. Bölüm Tek Parça Full HD',
    ['Aslan Ailem', 'My Lion Family'],
    1,
    7800,
    { isTurkishShow: true, langCode: 'tr' }
  );
  const aslanLongArchive = scoreDailymotionEpisodeMatch(
    'Aslan Ailem Capitulo 1',
    ['Aslan Ailem', 'My Lion Family'],
    1,
    4563,
    { isTurkishShow: true }
  );
  assert.equal(aslanShortSpanish, -1);
  assert.ok(aslanFullTr > aslanLongArchive && aslanLongArchive > 0);
});

test('partitionPrimaryAndBackupStreams locks onto ONE best 1080p/4K H.264 TR Dublaj source and moves 480p/incompatible HEVC to backups', () => {
  const nativeStreams: NativeStreamOption[] = [
    {
      id: 'hevc-1080',
      label: 'VidSpark 1080p HEVC',
      url: '/api/dash-proxy?url=test',
      quality: '1080p',
      kind: 'dash',
      actualHeight: 1080,
      isHevc: true,
    },
    {
      id: 'sd-480',
      label: 'Mirror 480p',
      url: '/api/hls-proxy?url=sd',
      quality: '480p',
      kind: 'hls',
      actualHeight: 480,
    },
    {
      id: 'sinemacc-4k-tr',
      label: 'TR Dublaj · SinemaCC 4K',
      url: '/api/hls-proxy?url=4k&preferLang=tur',
      quality: '4K',
      kind: 'hls',
      actualHeight: 2160,
      isTurkishDub: true,
      isHevc: false,
    },
    {
      id: 'sinemacc-4k-en',
      label: 'Orijinal · SinemaCC 4K',
      url: '/api/hls-proxy?url=4k&preferLang=eng',
      quality: '4K',
      kind: 'hls',
      actualHeight: 2160,
      isTurkishDub: false,
      isHevc: false,
    },
  ];
  const embedSources: DirectEmbedSource[] = [
    {
      id: 'vidrame-1080',
      label: 'Vidrame 1080p · TR Dublaj',
      url: 'https://vidrame.live/vr/123?ap=1',
      quality: '1080p',
      kind: 'embed',
      isTurkishDub: true,
    },
  ];

  const { primary, backups } = partitionPrimaryAndBackupStreams({
    nativeStreams,
    embedSources,
    supportsHevcMse: false,
  });

  assert.ok(primary);
  assert.equal(primary.id, 'sinemacc-4k-tr');
  assert.equal(backups.length, 4);
  assert.equal(backups[backups.length - 1].id, 'hevc-1080');
});

test('rewriteHlsMasterDefaultAudio forces Turkish audio track to DEFAULT=YES when preferLang=tur', () => {
  const sampleMaster = [
    '#EXTM3U',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="English",LANGUAGE="eng",DEFAULT=NO,AUTOSELECT=NO,URI="eng.m3u8"',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="Turkish",LANGUAGE="tur",DEFAULT=NO,AUTOSELECT=NO,URI="tur.m3u8"',
    '#EXT-X-STREAM-INF:BANDWIDTH=4500000,RESOLUTION=1920x1080,AUDIO="aud"',
    '1080p.m3u8',
  ].join('\n');

  const trPreferred = rewriteHlsMasterDefaultAudio(sampleMaster, 'tur');
  assert.match(trPreferred, /LANGUAGE="tur",DEFAULT=YES,AUTOSELECT=YES/);
  assert.match(trPreferred, /LANGUAGE="eng",DEFAULT=NO,AUTOSELECT=NO/);

  const enPreferred = rewriteHlsMasterDefaultAudio(sampleMaster, 'eng');
  assert.match(enPreferred, /LANGUAGE="eng",DEFAULT=YES,AUTOSELECT=YES/);
  assert.match(enPreferred, /LANGUAGE="tur",DEFAULT=NO,AUTOSELECT=NO/);
});

test('getBilingualTitleVariants & isAnimeOrCartoonTitle map cartoons/anime & series accurately', () => {
  const surekli = getBilingualTitleVariants('Sürekli Dizi');
  assert.ok(surekli.includes('Regular Show'));
  assert.equal(isAnimeOrCartoonTitle('Sürekli Dizi'), true);

  const nanatsu = getBilingualTitleVariants('Nanatsu no Taizai');
  assert.ok(nanatsu.includes('The Seven Deadly Sins'));
  assert.equal(isAnimeOrCartoonTitle('Nanatsu no Taizai'), true);

  const bakugan = getBilingualTitleVariants('Bakugan');
  assert.ok(bakugan.includes('Bakugan Battle Brawlers'));
  assert.equal(isAnimeOrCartoonTitle('Bakugan'), true);

  const got = getBilingualTitleVariants('Taht Oyunları');
  assert.ok(got.includes('Game of Thrones'));
  assert.equal(isAnimeOrCartoonTitle('Game of Thrones'), false);
});

test('isAnimationMovieTitle & bilingual animation aliases map Inside Out, Shrek, Frozen accurately', () => {
  assert.equal(isAnimationMovieTitle('Inside Out', 'movie'), true);
  assert.equal(isAnimationMovieTitle('Shrek', 'movie'), true);
  assert.equal(isAnimationMovieTitle('Frozen', 'movie'), true);
  assert.equal(isAnimationMovieTitle('Breaking Bad', 'series'), false);
  assert.equal(isAnimationMovieTitle('Inception', 'movie', 'Inception', ['Bilim Kurgu']), false);
  assert.equal(isAnimationMovieTitle('Custom Animated Film', 'movie', '', ['Animasyon']), true);

  assert.ok(getBilingualTitleVariants('Inside Out').includes('Ters Yüz'));
  assert.ok(getBilingualTitleVariants('Shrek').includes('Şrek'));
  assert.ok(getBilingualTitleVariants('Frozen').includes('Karlar Ülkesi'));
});

test('scoreDailymotionEpisodeMatch prevents Regular Show generic uploads from repeating across episodes 2 & 3', () => {
  const genericUnnumbered = scoreDailymotionEpisodeMatch(
    'Sürekli Dizi Türkçe Dublaj Tam Bölüm',
    ['Sürekli Dizi', 'Regular Show'],
    2,
    660,
    { isCartoonOrAnime: true, langCode: 'tr', season: 1, episodeTitle: '2. Bölüm: Just Set Up the Chairs' }
  );
  assert.equal(genericUnnumbered, -1);

  const wrongSeason = scoreDailymotionEpisodeMatch(
    'Sürekli Dizi 2. Sezon 2. Bölüm Türkçe Dublaj',
    ['Sürekli Dizi', 'Regular Show'],
    2,
    660,
    { isCartoonOrAnime: true, langCode: 'tr', season: 1 }
  );
  assert.equal(wrongSeason, -1);

  const marathonRejected = scoreDailymotionEpisodeMatch(
    'Sürekli Dizi Tüm Bölümler Maraton 2. Bölüm',
    ['Sürekli Dizi', 'Regular Show'],
    2,
    3600,
    { isCartoonOrAnime: true, langCode: 'tr', season: 1 }
  );
  assert.equal(marathonRejected, -1);

  const exactEp2 = scoreDailymotionEpisodeMatch(
    'Sürekli Dizi 1. Sezon 2. Bölüm Türkçe Dublaj',
    ['Sürekli Dizi', 'Regular Show'],
    2,
    660,
    { isCartoonOrAnime: true, langCode: 'tr', season: 1, episodeTitle: 'Just Set Up the Chairs' }
  );
  const exactEp3ByTitle = scoreDailymotionEpisodeMatch(
    'Regular Show Caffeinated Concert Tickets Türkçe Dublaj',
    ['Sürekli Dizi', 'Regular Show'],
    3,
    660,
    { isCartoonOrAnime: true, langCode: 'tr', season: 1, episodeTitle: '3. Bölüm: Caffeinated Concert Tickets' }
  );
  assert.ok(exactEp2 >= 200, `Expected high score for S1E2, got ${exactEp2}`);
  assert.ok(exactEp3ByTitle >= 200, `Expected high score for S1E3 title match, got ${exactEp3ByTitle}`);
});

test('partitionPrimaryAndBackupStreams returns allRanked and prioritizes TR Dublaj on animation movies', () => {
  const nativeStreams: NativeStreamOption[] = [
    {
      id: 'sinemacc-tr',
      label: 'TR Dublaj · SinemaCC 1080p',
      url: '/api/hls-proxy?url=insideout&preferLang=tur',
      quality: '1080p',
      kind: 'hls',
      actualHeight: 1080,
      isTurkishDub: true,
    },
  ];
  const embedSources: DirectEmbedSource[] = [
    {
      id: 'vidrock-1080',
      label: 'VidRock 1080p',
      url: 'https://vidrock.net/movie/150540',
      quality: '1080p',
      kind: 'embed',
    },
    {
      id: 'vidsrc-su-1080',
      label: 'VidSrc 1080p',
      url: 'https://vidsrc.su/embed/movie/150540',
      quality: '1080p',
      kind: 'embed',
    },
  ];

  const { primary, allRanked } = partitionPrimaryAndBackupStreams({
    nativeStreams,
    embedSources,
    supportsHevcMse: false,
    isAnimationMovie: true,
  });

  assert.equal(allRanked.length, 3);
  assert.equal(primary?.id, 'sinemacc-tr');
  assert.equal(allRanked[0].id, 'sinemacc-tr');
});

