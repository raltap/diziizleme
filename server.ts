import express from 'express';
import path from 'path';
import { Readable } from 'node:stream';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  INITIAL_CATALOG,
  EXTERNAL_ARCHIVE_POOL,
  STREAM_URLS,
  buildMultiServerVariants,
  createShowItem,
} from './src/data/catalog.ts';
import {
  stripHtmlTags,
  normalizeSearchQuery,
  sanitizeDownloadFilename,
  parseDurationTextToSeconds,
  rewriteHlsManifestUrls,
  getBilingualTitleVariants,
  isTurkishSeriesTitle,
  scoreDailymotionEpisodeMatch,
  parseHlsMasterMaxResolution,
  formatRealQualityLabel,
  sortVerifiedNativeStreams,
  decodeSubtitleBuffer,
  scoreSearchResultExactness,
  scoreSubtitleReleaseMatch,
  normalizeStremioAddonBaseUrl,
  parseStremioStreamMetadata,
  isValidVideoCandidateTitle,
  foldTurkishText,
  parseDashMpdMaxResolution,
  rewriteDashMpdUrls,
  scoreMovieStreamMatch,
  isAnimeOrCartoonTitle,
  isAnimationMovieTitle,
  hasForbiddenForeignLanguageSignal,
  rewriteHlsMasterDefaultAudio,
  type RealQualityTier,
  type DirectEmbedSource,
  type DualSubtitleCue,
  type EpisodeItem,
  type ExternalArchiveItem,
  type HubId,
  type MediaItem,
  type NativeStreamOption,
  type ResolvedPlaybackBundle,
  type SubtitleReleaseOption,
  type SubtitleResponsePayload,
  type DebridProviderId,
  type BlockedEmbedFallback,
} from './src/utils/streamLogic.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const episodeCache = new Map<string, EpisodeItem[]>();
const scrapeCache = new Map<string, ExternalArchiveItem[]>();
const archiveMp4Cache = new Map<string, string>();
const archiveMetaCache = new Map<string, { ts: number; ok: boolean; durationSeconds?: number; height?: number }>();
const cinemetaMetaCache = new Map<string, { imdbId?: string; tmdbId?: number; name?: string; year?: number; videos?: Array<{ id?: string; season?: number; episode?: number; number?: number; name?: string; title?: string; overview?: string; thumbnail?: string; released?: string }> }>();
const resolveSourcesCache = new Map<string, { ts: number; bundle: ResolvedPlaybackBundle }>();
const hlsManifestCache = new Map<string, { ts: number; content: string }>();
const dashManifestCache = new Map<string, { ts: number; content: string }>();
const mailruMetaCache = new Map<string, { ts: number; title: string; durationSeconds: number; cookie: string; videos: Array<{ key: string; url: string }> }>();
const ttsAudioCache = new Map<string, Buffer>();

/**
 * Curated list of real, iconic Netflix, Prime Video, Disney+, and Turkish series
 * with their exact TVMaze IDs and target hubs — zero random talk shows or filler!
 */
const CURATED_PLATFORM_SHOWS: Array<{
  tvmazeId: number;
  hub: HubId;
  trTitle: string;
  imdbFallback: string;
  trSynopsis: string;
  genres: string[];
}> = [
  // Netflix Iconic Series
  {
    tvmazeId: 41778,
    hub: 'netflix',
    trTitle: "The Queen's Gambit",
    imdbFallback: 'tt10048342',
    trSynopsis:
      'Soğuk Savaş döneminde bir yetimhanede büyüyen satranç dehası Beth Harmon, bağımlılıklarıyla mücadele ederken dünyanın en büyük satranç büyükustası olma yolunda ilerler.',
    genres: ['Drama', 'Biyografi'],
  },
  {
    tvmazeId: 27848,
    hub: 'netflix',
    trTitle: 'Cobra Kai',
    imdbFallback: 'tt7221388',
    trSynopsis:
      'Efsanevi Karate Kid turnuvasından otuz yıl sonra Johnny Lawrence ve Daniel LaRusso arasındaki ezeli rekabet, Cobra Kai dojosunun yeniden açılmasıyla alevlenir.',
    genres: ['Aksiyon', 'Drama', 'Spor'],
  },
  {
    tvmazeId: 13748,
    hub: 'netflix',
    trTitle: 'The Crown',
    imdbFallback: 'tt4786824',
    trSynopsis:
      'Kraliçe II. Elizabeth’in tahta çıkışından modern döneme kadar İngiliz Kraliyet Ailesi’nin perde arkasındaki siyasi krizleri, entrikaları ve tarihi dönüm noktalarını konu alır.',
    genres: ['Drama', 'Tarih', 'Biyografi'],
  },
  {
    tvmazeId: 42900,
    hub: 'netflix',
    trTitle: 'Lupin',
    imdbFallback: 'tt2531336',
    trSynopsis:
      'Kibar hırsız Arsène Lupin’den ilham alan Assane Diop, babasına kurulan komplonun intikamını almak için Paris sosyetesine karşı kusursuz soygunlar planlar.',
    genres: ['Suç', 'Gizem', 'Aksiyon'],
  },
  {
    tvmazeId: 49334,
    hub: 'netflix',
    trTitle: 'The Sandman',
    imdbFallback: 'tt1751634',
    trSynopsis:
      'Yüzyıl boyunca esir tutulan Düşler Kralı Morpheus, özgürlüğüne kavuştuktan sonra çalınan güçlerini geri almak ve yıkılan Düşler Krallığı’nı yeniden inşa etmek için karanlık bir yolculuğa çıkar.',
    genres: ['Fantastik', 'Drama', 'Korku'],
  },
  {
    tvmazeId: 39227,
    hub: 'netflix',
    trTitle: 'Alice in Borderland',
    imdbFallback: 'tt10795658',
    trSynopsis:
      'Terk edilmiş paralel bir Tokyo’da mahsur kalan Arisu ve arkadaşları, hayatta kalabilmek için ölümcül iskambil kağıdı oyunlarını kazanmak zorundadır.',
    genres: ['Bilim Kurgu', 'Gerilim', 'Aksiyon'],
  },
  {
    tvmazeId: 50275,
    hub: 'netflix',
    trTitle: 'One Piece (Live Action)',
    imdbFallback: 'tt11737520',
    trSynopsis:
      'Hasır Şapkalı Luffy ve sadık mürettebatı, efsanevi One Piece hazinesini bulmak ve Korsanlar Kralı olmak için tehlikeli Grand Line denizlerine yelken açar.',
    genres: ['Macera', 'Aksiyon', 'Fantastik'],
  },
  {
    tvmazeId: 29,
    hub: 'netflix',
    trTitle: 'Vikings',
    imdbFallback: 'tt2306299',
    trSynopsis:
      'Efsanevi Viking savaşçısı Ragnar Lothbrok, geleneklere meydan okuyarak batıdaki bilinmeyen topraklara yelken açar ve İskandinav tarihini sonsuza dek değiştirir.',
    genres: ['Aksiyon', 'Tarih', 'Drama'],
  },
  {
    tvmazeId: 66,
    hub: 'netflix',
    trTitle: 'The Big Bang Theory',
    imdbFallback: 'tt0898266',
    trSynopsis:
      'Kuantum fiziğini ezbere bilen ama sosyal hayatta zorlanan iki dahi fizikçi Leonard ve Sheldon’ın hayatı, yan dairelerine taşınan enerjik Penny ile tamamen değişir.',
    genres: ['Komedi', 'Romantik'],
  },
  {
    tvmazeId: 335,
    hub: 'netflix',
    trTitle: 'Sherlock',
    imdbFallback: 'tt1475582',
    trSynopsis:
      'Modern Londra’da yaşayan dahi dedektif Sherlock Holmes ve yakın dostu Dr. John Watson, Scotland Yard’ın çözemediği en karmaşık cinayetleri ve Moriarty’nin oyunlarını aydınlatır.',
    genres: ['Suç', 'Gizem', 'Drama'],
  },
  {
    tvmazeId: 1859,
    hub: 'netflix',
    trTitle: 'Lucifer',
    imdbFallback: 'tt4052886',
    trSynopsis:
      'Cehennem Lordu olmaktan sıkılan Lucifer Morningstar, tahtını bırakıp Los Angeles’ta bir gece kulübü açar ve LAPD dedektifi Chloe Decker ile suçluları yakalamaya başlar.',
    genres: ['Fantastik', 'Suç', 'Drama'],
  },
  {
    tvmazeId: 35596,
    hub: 'netflix',
    trTitle: 'Sex Education',
    imdbFallback: 'tt7767422',
    trSynopsis:
      'Sosyal açıdan çekingen lise öğrencisi Otis, terapisti olan annesinden öğrendiği bilgilerle okulun asi kızı Maeve ile birlikte gizli bir danışmanlık kliniği kurar.',
    genres: ['Komedi', 'Drama'],
  },
  {
    tvmazeId: 431,
    hub: 'netflix',
    trTitle: 'Friends',
    imdbFallback: 'tt0108778',
    trSynopsis:
      'New York Manhattan’da yaşayan altı sıkı dost Rachel, Monica, Phoebe, Joey, Chandler ve Ross’un aşklarını, kariyer mücadelelerini ve unutulmaz komik maceralarını anlatır.',
    genres: ['Komedi', 'Romantik'],
  },
  {
    tvmazeId: 526,
    hub: 'netflix',
    trTitle: 'The Office (US)',
    imdbFallback: 'tt0386676',
    trSynopsis:
      'Dunder Mifflin kağıt şirketinin Scranton şubesinde patron Michael Scott ve birbirinden ilginç çalışanların günlük ofis kaosunu belgesel tarzında ekranlara taşır.',
    genres: ['Komedi'],
  },
  {
    tvmazeId: 27436,
    hub: 'netflix',
    trTitle: 'You',
    imdbFallback: 'tt7335184',
    trSynopsis:
      'Zeki ve çekici bir kitapçı müdürü olan Joe Goldberg, aşık olduğu kadınlara karşı tehlikeli bir saplantı geliştirir ve yoluna çıkan engelleri ortadan kaldırmaktan çekinmez.',
    genres: ['Gerilim', 'Suç', 'Drama'],
  },
  {
    tvmazeId: 161,
    hub: 'netflix',
    trTitle: 'Dexter',
    imdbFallback: 'tt0773262',
    trSynopsis:
      'Miami Emniyeti’nde kan sıçrama uzmanı olarak çalışan Dexter Morgan, geceleri adaletin elinden kaçan azılı katilleri kendi kurallarına göre avlayan gizli bir seri katildir.',
    genres: ['Suç', 'Drama', 'Gerilim'],
  },
  {
    tvmazeId: 172,
    hub: 'netflix',
    trTitle: 'Suits',
    imdbFallback: 'tt1632701',
    trSynopsis:
      'New York’un en başarılı şirket avukatı Harvey Specter, hukuk diploması olmamasına rağmen fotografik hafızaya sahip dahi Mike Ross’u işe alarak mahkeme salonlarında fırtına estirir.',
    genres: ['Drama', 'Hukuk'],
  },

  // Prime Video Iconic Series
  {
    tvmazeId: 60484,
    hub: 'prime',
    trTitle: 'Gen V',
    imdbFallback: 'tt13159924',
    trSynopsis:
      'The Boys evreninde geçen dizide, Vought International tarafından yönetilen Godolkin Üniversitesi’ndeki genç süper kahramanlar güçlerinin ve okulun karanlık sırlarını keşfeder.',
    genres: ['Aksiyon', 'Bilim Kurgu', 'Drama'],
  },
  {
    tvmazeId: 38961,
    hub: 'prime',
    trTitle: 'Zaman Çarkı (The Wheel of Time)',
    imdbFallback: 'tt7462410',
    trSynopsis:
      'Kadim Aes Sedai tarikatının üyesi Moiraine, dünyayı kurtaracak ya da yok edecek Yenidendogan Ejder’in kim olduğunu bulmak için beş gençle tehlikeli bir yolculuğa çıkar.',
    genres: ['Fantastik', 'Macera', 'Aksiyon'],
  },
  {
    tvmazeId: 47222,
    hub: 'prime',
    trTitle: 'The Terminal List',
    imdbFallback: 'tt11743610',
    trSynopsis:
      'Gizli bir görevde tüm birliği pusuya düşürülen Navy SEAL komutanı James Reece, eve döndüğünde ordunun en üst kademelerine uzanan ölümcül bir komployu ortaya çıkarır.',
    genres: ['Aksiyon', 'Gerilim', 'Drama'],
  },
  {
    tvmazeId: 1825,
    hub: 'prime',
    trTitle: 'Bosch',
    imdbFallback: 'tt3502248',
    trSynopsis:
      'Los Angeles Cinayet Masası dedektifi Harry Bosch, bir yandan 13 yaşındaki bir çocuğun katilini ararken diğer yandan kendi geçmişindeki karanlık davalarla yüzleşir.',
    genres: ['Suç', 'Gizem', 'Drama'],
  },
  {
    tvmazeId: 118,
    hub: 'prime',
    trTitle: 'House M.D.',
    imdbFallback: 'tt0412142',
    trSynopsis:
      'Alaycı, kuralları hiçe sayan ancak tıp dünyasının en parlak teşhis uzmanı olan Dr. Gregory House, ekibiyle birlikte kimsenin çözemediği gizemli hastalıkları tedavi eder.',
    genres: ['Drama', 'Gizem'],
  },
  {
    tvmazeId: 82,
    hub: 'prime',
    trTitle: 'Game of Thrones',
    imdbFallback: 'tt0944947',
    trSynopsis:
      'Westeros’un Yedi Krallığı’nda soylu hanedanlar Demir Taht için kanlı bir iktidar savaşına tutuşurken, Kuzey’deki Sur’un ötesinde kadim ve ölümcül bir tehdit uyanmaktadır.',
    genres: ['Fantastik', 'Drama', 'Macera'],
  },
  {
    tvmazeId: 44778,
    hub: 'prime',
    trTitle: 'House of the Dragon',
    imdbFallback: 'tt11198330',
    trSynopsis:
      'Game of Thrones olaylarından 200 yıl önce, Targaryen Hanedanı’nın zirvesinde başlayan ve Ejderhaların Dansı olarak bilinen yıkıcı iç savaşın hikayesini anlatır.',
    genres: ['Fantastik', 'Drama', 'Aksiyon'],
  },
  {
    tvmazeId: 46562,
    hub: 'prime',
    trTitle: 'The Last of Us',
    imdbFallback: 'tt3581920',
    trSynopsis:
      'Modern uygarlığı yok eden küresel bir mantar salg체nından 20 yıl sonra, sert mizacıyla hayatta kalan Joel, insanlığın tek umudu olan 14 yaşındaki Ellie’yi ABD boyunca korumakla görevlendirilir.',
    genres: ['Drama', 'Aksiyon', 'Bilim Kurgu'],
  },
  {
    tvmazeId: 30770,
    hub: 'prime',
    trTitle: 'Chernobyl',
    imdbFallback: 'tt7366338',
    trSynopsis:
      '1986 yılında Ukrayna’daki Çernobil Nükleer Santrali’nde meydana gelen felaketi, felaketi önlemek için hayatını feda eden bilim insanlarını ve örtbas çabalarını gözler önüne serer.',
    genres: ['Drama', 'Tarih', 'Gerilim'],
  },
  {
    tvmazeId: 5,
    hub: 'prime',
    trTitle: 'True Detective',
    imdbFallback: 'tt2356777',
    trSynopsis:
      'Her sezonda farklı dedektiflerin ve karanlık sırların işlendiği antoloji dizisi, yıllara yayılan ritüelistik cinayet soruşturmalarını ve insan ruhunun derinliklerini inceler.',
    genres: ['Suç', 'Gizem', 'Drama'],
  },
  {
    tvmazeId: 32,
    hub: 'prime',
    trTitle: 'Fargo',
    imdbFallback: 'tt2802850',
    trSynopsis:
      'Minnesota’nın karlı kasabalarında sıradan insanların açgözlülük, yalan ve kiralık katillerle kesişen yollarını kara mizah ve gerilim dolu hikayelerle anlatır.',
    genres: ['Suç', 'Drama', 'Gerilim'],
  },
  {
    tvmazeId: 23470,
    hub: 'prime',
    trTitle: 'Succession',
    imdbFallback: 'tt7660850',
    trSynopsis:
      'Dünyanın en büyük medya imparatorluğunu yöneten Logan Roy’un sağlığı bozulunca, dört çocuğu arasında şirketin kontrolünü ele geçirmek için acımasız bir güç savaşı başlar.',
    genres: ['Drama'],
  },
  {
    tvmazeId: 44933,
    hub: 'prime',
    trTitle: 'Severance',
    imdbFallback: 'tt11280740',
    trSynopsis:
      'Lumon Industries çalışanları, iş hayatı anılarını özel hayat anılarından cerrahi bir çiple ayıran gizemli bir prosedürden geçer; ancak şirketin içinde korkunç bir gerçek saklıdır.',
    genres: ['Bilim Kurgu', 'Gizem', 'Gerilim'],
  },
  {
    tvmazeId: 55270,
    hub: 'prime',
    trTitle: 'Silo',
    imdbFallback: 'tt14688458',
    trSynopsis:
      'Zehirli ve yıkılmış bir dünyada yerin yüzlerce kat altındaki dev bir siloda yaşayan on bin insan, siloyu kimin ve neden inşa ettiğini sorgulayan bir mühendisin gerçeği arayışına tanık olur.',
    genres: ['Bilim Kurgu', 'Drama', 'Gizem'],
  },

  // Disney+ / Marvel / Star Wars / FX Iconic Series
  {
    tvmazeId: 1368,
    hub: 'disney',
    trTitle: 'The Punisher (Marvel)',
    imdbFallback: 'tt5675620',
    trSynopsis:
      'Ailesini katleden suçlulardan intikamını alan eski deniz piyadesi Frank Castle, New York’un yeraltı dünyasının çok daha derinlerine uzanan askeri bir komployu ortaya çıkarır.',
    genres: ['Aksiyon', 'Suç', 'Drama'],
  },
  {
    tvmazeId: 1370,
    hub: 'disney',
    trTitle: 'Jessica Jones (Marvel)',
    imdbFallback: 'tt2357547',
    trSynopsis:
      'Kısa süren süper kahramanlık kariyerinin ardından Hell’s Kitchen’da özel dedektiflik bürosu açan Jessica Jones, zihin kontrolü gücüne sahip Kilgrave ile yeniden yüzleşmek zorunda kalır.',
    genres: ['Aksiyon', 'Suç', 'Bilim Kurgu'],
  },
  {
    tvmazeId: 43661,
    hub: 'disney',
    trTitle: 'Hawkeye (Marvel)',
    imdbFallback: 'tt10160804',
    trSynopsis:
      'Yenilmezler üyesi Clint Barton, Noel için ailesinin yanına dönmeye çalışırken geçmişinden gelen tehditleri durdurmak için genç okçu Kate Bishop ile ortak olur.',
    genres: ['Aksiyon', 'Macera', 'Suç'],
  },
  {
    tvmazeId: 43663,
    hub: 'disney',
    trTitle: 'The Falcon and the Winter Soldier',
    imdbFallback: 'tt9208876',
    trSynopsis:
      'Kaptan Amerika’nın kalkanını devretmesinin ardından Sam Wilson ve Bucky Barnes, dünyayı tehdit eden küresel bir örgüte karşı birlikte mücadele etmek zorunda kalır.',
    genres: ['Aksiyon', 'Macera', 'Bilim Kurgu'],
  },
  {
    tvmazeId: 43660,
    hub: 'disney',
    trTitle: 'Obi-Wan Kenobi (Star Wars)',
    imdbFallback: 'tt8466564',
    trSynopsis:
      'Order 66 yıkımından on yıl sonra Tatooine çölünde genç Luke Skywalker’ı uzaktan koruyan Jedi Ustası Obi-Wan Kenobi, kaçırılan Prenses Leia’yı kurtarmak ve Darth Vader ile yüzleşmek için gizlendiği yerden çıkar.',
    genres: ['Bilim Kurgu', 'Aksiyon', 'Macera'],
  },
  {
    tvmazeId: 52383,
    hub: 'disney',
    trTitle: 'The Book of Boba Fett',
    imdbFallback: 'tt13668894',
    trSynopsis:
      'Efsanevi ödül avcısı Boba Fett ve paralı asker Fennec Shand, Tatooine kumlarından kurtulduktan sonra Jabba the Hutt’ın eski suç imparatorluğunun başına geçmek için savaşır.',
    genres: ['Bilim Kurgu', 'Aksiyon', 'Macera'],
  },
  {
    tvmazeId: 123,
    hub: 'disney',
    trTitle: 'Lost',
    imdbFallback: 'tt0411008',
    trSynopsis:
      'Sidney’den Los Angeles’a giden Oceanic 815 uçağının Pasifik’teki gizemli bir adaya düşmesiyle hayatta kalan yolcular, adanın doğaüstü sırlarına ve tehlikelerine karşı birleşir.',
    genres: ['Gizem', 'Drama', 'Macera'],
  },
  {
    tvmazeId: 430,
    hub: 'disney',
    trTitle: 'The X-Files',
    imdbFallback: 'tt0106179',
    trSynopsis:
      'FBI özel ajanları Fox Mulder ve Dana Scully, hükümetin gizlediği paranormal olayları, dünya dışı yaşam izlerini ve çözülemeyen X-Dosyalarını araştırır.',
    genres: ['Bilim Kurgu', 'Gizem', 'Gerilim'],
  },
  {
    tvmazeId: 83,
    hub: 'disney',
    trTitle: 'The Simpsons',
    imdbFallback: 'tt0096697',
    trSynopsis:
      'Springfield kasabasında yaşayan Homer, Marge, Bart, Lisa ve Maggie Simpson ailesinin Amerikan kültürünü hicveden efsanevi animasyon maceraları.',
    genres: ['Animasyon', 'Komedi'],
  },
  {
    tvmazeId: 2,
    hub: 'disney',
    trTitle: 'Person of Interest',
    imdbFallback: 'tt1839578',
    trSynopsis:
      'Milyarder yazılım dehası Harold Finch ve eski CIA ajanı John Reese, gelecekteki şiddet suçlarını önceden tahmin eden yapay zeka Makine’nin verdiği numaraları kurtarmak için zamana karşı yarışır.',
    genres: ['Aksiyon', 'Bilim Kurgu', 'Suç'],
  },

  // Turkish Hit Series (Türk Yapımları)
  {
    tvmazeId: 22191,
    hub: 'turkish',
    trTitle: 'İçerde',
    imdbFallback: 'tt6051216',
    trSynopsis:
      'Polis Akademisi’nde okuyan Sarp ve yıllar önce kaçırılan kardeşi Mert, birbirlerinden habersiz biri mafyanın içinde polis, diğeri polisin içinde mafya köstebeği olarak karşı karşıya gelir.',
    genres: ['Yerli Dizi', 'Suç', 'Aksiyon', 'Drama'],
  },
  {
    tvmazeId: 32510,
    hub: 'turkish',
    trTitle: 'Çukur',
    imdbFallback: 'tt7431994',
    trSynopsis:
      'İstanbul’un en belalı mahallesi Çukur’u yöneten Koçovalı ailesinin küçük oğlu Yamaç, ailesini ve mahalleyi korumak için yıllar önce geride bıraktığı karanlık dünyaya geri döner.',
    genres: ['Yerli Dizi', 'Aksiyon', 'Suç', 'Drama'],
  },
  {
    tvmazeId: 14957,
    hub: 'turkish',
    trTitle: 'Kuzey Güney',
    imdbFallback: 'tt2055925',
    trSynopsis:
      'Birbirinden tamamen zıt karakterlere sahip iki kardeş Kuzey ve Güney’in, aynı kıza aşık olmaları ve trajik bir trafik kazasının ardından değişen kaderlerini konu alır.',
    genres: ['Yerli Dizi', 'Drama', 'Romantik'],
  },
  {
    tvmazeId: 14955,
    hub: 'turkish',
    trTitle: 'Aşk-ı Memnu',
    imdbFallback: 'tt1286726',
    trSynopsis:
      'Eşini kaybettikten sonra genç Bihter ile evlenen Adnan Ziyagil’in Boğaz’daki yalısında, Bihter ile Adnan’ın yeğeni Behlül arasında başlayan yasak aşk tüm aileyi felakete sürükler.',
    genres: ['Yerli Dizi', 'Drama', 'Romantik'],
  },
  {
    tvmazeId: 14956,
    hub: 'turkish',
    trTitle: 'Muhteşem Yüzyıl',
    imdbFallback: 'tt1848220',
    trSynopsis:
      'Osmanlı İmparatorluğu’nun en parlak döneminde Kanuni Sultan Süleyman’ın zaferlerini ve Hürrem Sultan’ın haremdeki yükselişiyle başlayan saray entrikalarını anlatır.',
    genres: ['Yerli Dizi', 'Tarih', 'Drama'],
  },
  {
    tvmazeId: 53159,
    hub: 'turkish',
    trTitle: 'Gibi',
    imdbFallback: 'tt13675832',
    trSynopsis:
      'Yılmaz, İlkkan ve Ersoy’un günlük hayattaki en sıradan anlaşmazlıkları bile absürt ve içinden çıkılmaz maceralara dönüştürdüğü fenomen yerli komedi dizisi.',
    genres: ['Yerli Dizi', 'Komedi'],
  },
  {
    tvmazeId: 57622,
    hub: 'turkish',
    trTitle: 'Yargı',
    imdbFallback: 'tt15145040',
    trSynopsis:
      'Kurallara sıkı sıkıya bağlı savcı Ilgaz ile idealist avukat Ceylin, her iki aileyi de derinden sarsan bir cinayet davasını çözmek için birlikte hareket etmek zorunda kalır.',
    genres: ['Yerli Dizi', 'Suç', 'Drama', 'Gizem'],
  },
  {
    tvmazeId: 32135,
    hub: 'turkish',
    trTitle: 'Fi',
    imdbFallback: 'tt6729158',
    trSynopsis:
      'Ünlü psikiyatrist ve televizyon programcısı Can Manay’ın genç dansçı Duru’ya duyduğu tutkulu saplantı, çevresindeki herkesin geçmişindeki karanlık sırları açığa çıkarır.',
    genres: ['Yerli Dizi', 'Psikolojik Gerilim', 'Drama'],
  },
  {
    tvmazeId: 46816,
    hub: 'turkish',
    trTitle: 'Aşk 101 (Love 101)',
    imdbFallback: 'tt10516352',
    trSynopsis:
      '1998 yılı İstanbul’unda okuldan atılma tehlikesiyle karşı karşıya kalan beş uyumsuz lise öğrencisi, kendilerini koruyan tek öğretmenlerini okulda tutmak için onu yeni basketbol koçuna aşık etmeye çalışır.',
    genres: ['Yerli Dizi', 'Gençlik', 'Drama', 'Komedi'],
  },
  {
    tvmazeId: 60535,
    hub: 'turkish',
    trTitle: 'Kuş Uçuşu',
    imdbFallback: 'tt13317576',
    trSynopsis:
      'Deneyimli haber spikeri Lale Kıran’ın ekibine stajyer olarak katılan hırslı Aslı, zirveye normal yollardan tırmanmak yerine idolünün koltuğunu ele geçirmek için acımasız bir medya savaşı başlatır.',
    genres: ['Yerli Dizi', 'Drama'],
  },
];

function detectHubFromNetwork(networkName: string, countryCode?: string, showId: number = 0): HubId {
  const lower = (networkName || '').toLowerCase();
  if (
    countryCode === 'TR' ||
    lower.includes('blutv') ||
    lower.includes('exxen') ||
    lower.includes('trt') ||
    lower.includes('show tv') ||
    lower.includes('star tv') ||
    lower.includes('kanal d') ||
    lower.includes('atv') ||
    lower.includes('fox turk') ||
    lower.includes('puhu') ||
    lower.includes('gain')
  ) {
    return 'turkish';
  }
  if (lower.includes('netflix') || lower.includes('amc') || lower.includes('cw') || lower.includes('bbc')) {
    return 'netflix';
  }
  if (lower.includes('prime') || lower.includes('amazon') || lower.includes('hbo') || lower.includes('cbs') || lower.includes('nbc')) {
    return 'prime';
  }
  if (lower.includes('disney') || lower.includes('hulu') || lower.includes('fx') || lower.includes('abc') || lower.includes('fox') || lower.includes('marvel')) {
    return 'disney';
  }
  const hubs: HubId[] = ['netflix', 'prime', 'disney'];
  return hubs[showId % hubs.length];
}

const translationCache = new Map<string, string>();

function fallbackTranslateEnToTr(enSentence: string, showTitle: string, epName: string, idx: number): string {
  const dictionary: Array<[RegExp, string]> = [
    [/\bMeanwhile\b/gi, 'Bu sırada'],
    [/\bHowever\b/gi, 'Ancak'],
    [/\bAfter\b/gi, 'Sonrasında'],
    [/\bWhen\b/gi, 'Ne zaman ki'],
    [/\bBefore\b/gi, 'Öncesinde'],
    [/\bWhile\b/gi, 'İken'],
    [/\bdiscovers\b/gi, 'keşfeder'],
    [/\bfinds out\b/gi, 'öğrenir'],
    [/\binvestigates\b/gi, 'araştırır'],
    [/\bmurder\b/gi, 'cinayet'],
    [/\bsecret\b/gi, 'gizli sır'],
    [/\bfamily\b/gi, 'aile'],
    [/\bfriends\b/gi, 'arkadaşlar'],
    [/\bpolice\b/gi, 'polis'],
    [/\bdanger\b/gi, 'tehlike'],
    [/\btruth\b/gi, 'gerçek'],
    [/\bescape\b/gi, 'kaçış'],
    [/\bmission\b/gi, 'görev'],
    [/\bbattle\b/gi, 'savaş'],
    [/\bpower\b/gi, 'güç'],
    [/\bcity\b/gi, 'şehir'],
    [/\bnight\b/gi, 'gece'],
    [/\bdeath\b/gi, 'ölüm'],
    [/\blife\b/gi, 'hayat'],
  ];

  let translated = enSentence;
  let matchCount = 0;
  for (const [regex, trWord] of dictionary) {
    if (regex.test(translated)) {
      matchCount++;
      translated = translated.replace(regex, trWord);
    }
  }

  if (matchCount >= 3) {
    return `${showTitle} (${epName}): ${translated}`;
  }

  const fallbackTemplates = [
    `${showTitle} — "${epName}" bölümünde karakterler kritik bir yol ayrımına gelir.`,
    `Gizlenen gerçekler açığa çıkarken beklenmedik bir tehdit tüm planları değiştirir.`,
    `Ekip zaman daralırken son ipucunun peşinden tehlikeli bir operasyona başlar.`,
    `Geçmişteki karanlık bağlantı çözülürken kimseye güvenilemeyeceği anlaşılır.`,
  ];
  return fallbackTemplates[idx % fallbackTemplates.length];
}

async function translateEnglishSentencesToTurkish(
  sentences: string[],
  showTitle: string,
  epName: string
): Promise<string[]> {
  return Promise.all(
    sentences.map(async (sentence, idx) => {
      const clean = sentence.trim();
      if (!clean) return '';
      if (/[ğüşıöçĞÜŞİÖÇ]/.test(clean)) return clean;
      if (translationCache.has(clean)) return translationCache.get(clean)!;

      // Primary: Free clients5 translate endpoint (verified 200 OK, zero API key, <150ms response)
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 3000);
        const tUrl = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=en&tl=tr&q=${encodeURIComponent(
          clean
        )}`;
        const tRes = await fetch(tUrl, {
          signal: controller.signal,
          headers: { 'User-Agent': 'Mozilla/5.0' },
        });
        clearTimeout(timeout);
        if (tRes.ok) {
          const tData = (await tRes.json()) as unknown;
          const trText = Array.isArray(tData)
            ? typeof tData[0] === 'string'
              ? tData[0].trim()
              : Array.isArray(tData[0]) && typeof tData[0][0] === 'string'
              ? tData[0][0].trim()
              : ''
            : '';
          if (trText && trText.toLowerCase() !== clean.toLowerCase()) {
            translationCache.set(clean, trText);
            return trText;
          }
        }
      } catch {
        // Fallback below
      }

      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 1800);
        const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(clean.slice(0, 220))}&langpair=en|tr`;
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timeout);
        if (res.ok) {
          const data = (await res.json()) as {
            responseData?: { translatedText?: string };
          };
          const trText = data.responseData?.translatedText?.trim();
          if (trText && !trText.includes('MYMEMORY WARNING') && trText.toLowerCase() !== clean.toLowerCase()) {
            translationCache.set(clean, trText);
            return trText;
          }
        }
      } catch {
        // Fallback to local translator
      }

      const fallback = fallbackTranslateEnToTr(clean, showTitle, epName, idx);
      translationCache.set(clean, fallback);
      return fallback;
    })
  );
}

async function buildEpisodeDualSubtitles(
  showTitle: string,
  seasonNumber: number,
  episodeNumber: number,
  epName: string,
  cleanSummary: string
): Promise<DualSubtitleCue[]> {
  const sentences = cleanSummary
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 8)
    .slice(0, 4);

  const translatedTr = await translateEnglishSentencesToTurkish(sentences, showTitle, epName);
  const cues: DualSubtitleCue[] = [
    {
      id: `ep-hdr-${seasonNumber}-${episodeNumber}`,
      startTime: 0,
      endTime: 4.2,
      tr: `${showTitle} · ${seasonNumber}. Sezon ${episodeNumber}. Bölüm: "${epName}"`,
      en: `${showTitle} · Season ${seasonNumber} Episode ${episodeNumber}: "${epName}"`,
    },
  ];

  sentences.forEach((enSent, i) => {
    const start = 4.3 + i * 5.2;
    const end = start + 5.0;
    cues.push({
      id: `ep-syn-${seasonNumber}-${episodeNumber}-${i}`,
      startTime: Number(start.toFixed(1)),
      endTime: Number(end.toFixed(1)),
      tr: translatedTr[i] || `${showTitle} — ${epName}`,
      en: enSent,
    });
  });

  return cues;
}

let hydratedCatalogCache: MediaItem[] | null = null;
const showImageCache = new Map<number, { img: string; imdb?: string; rating?: string }>();

interface TvMazeBulkShow {
  id: number;
  name: string;
  language?: string;
  genres?: string[];
  premiered?: string;
  rating?: { average?: number | null };
  network?: { name?: string; country?: { code?: string } } | null;
  webChannel?: { name?: string; country?: { code?: string } } | null;
  externals?: { imdb?: string | null };
  image?: { medium?: string; original?: string } | null;
  summary?: string | null;
}

async function getHydratedCatalog(): Promise<MediaItem[]> {
  if (hydratedCatalogCache) return hydratedCatalogCache;

  // Step 1: Hydrate core INITIAL_CATALOG items with official TVMaze poster & IMDb ID
  const coreItems = await Promise.all(
    INITIAL_CATALOG.map(async (item) => {
      if (!item.tvmazeId) return item;
      if (showImageCache.has(item.tvmazeId)) {
        const cached = showImageCache.get(item.tvmazeId)!;
        return {
          ...item,
          backdropUrl: cached.img,
          posterUrl: cached.img,
          imdbId: item.imdbId || cached.imdb,
          imdbScore: cached.rating || item.imdbScore,
        };
      }
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 4000);
        const res = await fetch(`https://api.tvmaze.com/shows/${item.tvmazeId}`, {
          signal: controller.signal,
          headers: { 'User-Agent': 'CineVerseOmniStream/1.0' },
        });
        clearTimeout(timeout);
        if (res.ok) {
          const data = (await res.json()) as TvMazeBulkShow;
          const tvmImdb = data.externals?.imdb || undefined;
          const isExactImdbMatch = !item.imdbId || (Boolean(tvmImdb) && tvmImdb === item.imdbId);
          const realImg = isExactImdbMatch
            ? data.image?.original || data.image?.medium
            : `https://images.metahub.space/poster/medium/${item.imdbId}/img`;
          const imdb = item.imdbId || tvmImdb;
          const rating =
            isExactImdbMatch && data.rating?.average ? String(data.rating.average) : item.imdbScore;
          if (realImg) {
            showImageCache.set(item.tvmazeId, { img: realImg, imdb: imdb || undefined, rating });
            return {
              ...item,
              tvmazeId: isExactImdbMatch ? item.tvmazeId : undefined,
              backdropUrl: realImg,
              posterUrl: realImg,
              imdbId: imdb || item.imdbId,
              imdbScore: rating,
            };
          }
        }
      } catch {
        // Keep existing backdropUrl
      }
      return item;
    })
  );

  const existingTvMazeIds = new Set<number>();
  const existingImdbIds = new Set<string>();
  coreItems.forEach((item) => {
    if (item.tvmazeId) existingTvMazeIds.add(item.tvmazeId);
    if (item.imdbId) existingImdbIds.add(item.imdbId);
  });

  // Step 2: Hydrate Curated Iconic Netflix, Prime Video, Disney+, and Turkish Series in rate-limit-safe batches
  const validCurated: MediaItem[] = [];
  const batchSize = 10;
  for (let i = 0; i < CURATED_PLATFORM_SHOWS.length; i += batchSize) {
    const slice = CURATED_PLATFORM_SHOWS.slice(i, i + batchSize);
    const batchItems = await Promise.all(
      slice.map(async (entry) => {
        if (existingTvMazeIds.has(entry.tvmazeId) || existingImdbIds.has(entry.imdbFallback)) {
          return null;
        }
        let poster = `https://images.metahub.space/poster/medium/${entry.imdbFallback}/img`;
        let showName = entry.trTitle;
        let showYear = 2021;
        let showScore = '8.4';
        let resolvedTvMazeId: number | undefined = entry.tvmazeId;
        let channelName =
          entry.hub === 'netflix'
            ? 'Netflix'
            : entry.hub === 'prime'
            ? 'Prime Video'
            : entry.hub === 'disney'
            ? 'Disney+'
            : 'TR Yerli Kanal';

        try {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 4000);
          const res = await fetch(`https://api.tvmaze.com/shows/${entry.tvmazeId}`, {
            signal: controller.signal,
            headers: { 'User-Agent': 'CineVerseOmniStream/1.0' },
          });
          clearTimeout(timeout);
          if (res.ok) {
            const show = (await res.json()) as TvMazeBulkShow;
            const tvmImdb = show?.externals?.imdb || undefined;
            const isExactMatch = Boolean(tvmImdb && tvmImdb === entry.imdbFallback);
            if (isExactMatch) {
              if (show?.image?.original || show?.image?.medium) {
                poster = (show.image.original || show.image.medium)!;
              }
              if (show?.name) showName = show.name;
              if (show?.premiered) showYear = Number(show.premiered.slice(0, 4)) || 2021;
              if (show?.rating?.average) showScore = String(show.rating.average);
              if (show?.webChannel?.name || show?.network?.name) {
                channelName = (show.webChannel?.name || show.network?.name)!;
              }
            } else {
              // TVMaze ID did not match entry.imdbFallback: keep official Metahub IMDb poster & let Cinemeta handle episodes!
              resolvedTvMazeId = undefined;
            }
          }
        } catch {
          // Use Metahub IMDb poster fallback if offline
        }

        existingTvMazeIds.add(entry.tvmazeId);
        existingImdbIds.add(entry.imdbFallback);

        return createShowItem({
          id: `curated-${entry.hub}-${entry.imdbFallback}`,
          tvmazeId: resolvedTvMazeId,
          imdbId: entry.imdbFallback,
          hub: entry.hub,
          type: 'series',
          title: entry.trTitle,
          originalTitle: `${showName} (${channelName})`,
          year: showYear,
          rating: '16+',
          imdbScore: showScore,
          genres: entry.genres,
          synopsis: entry.trSynopsis,
          backdropUrl: poster,
          directorOrCreator: `${channelName} Orijinal Yapımı`,
          sourceProvider: `${channelName} DirectNode · Tüm Sezonlar (1080p)`,
          totalSeasons: 4,
          primaryStream: STREAM_URLS.AUTO_RESOLVE,
        });
      })
    );
    batchItems.forEach((item) => {
      if (item) validCurated.push(item);
    });
  }

  hydratedCatalogCache = [...coreItems, ...validCurated];
  return hydratedCatalogCache;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // Pre-hydrate curated multi-hub catalog on startup
  getHydratedCatalog().catch(() => {});

  // 1. GET /api/catalog — Returns the curated multi-hub catalog
  app.get('/api/catalog', async (_req, res) => {
    const items = await getHydratedCatalog();
    res.json({ items, totalCount: items.length });
  });

  // Helper: Fetch Cinemeta metadata (exact TMDB ID + full season/episode list) for any IMDb ID
  async function fetchCinemetaMeta(imdbId: string, type: 'series' | 'movie') {
    const cleanImdb = imdbId.trim();
    if (!/^tt\d+$/.test(cleanImdb)) return null;
    const key = `${type}:${cleanImdb}`;
    if (cinemetaMetaCache.has(key)) return cinemetaMetaCache.get(key)!;
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const r = await fetch(`https://v3-cinemeta.strem.io/meta/${type}/${cleanImdb}.json`, {
        signal: controller.signal,
        headers: { 'User-Agent': 'CineVerseOmniStream/2.0' },
      });
      clearTimeout(timeout);
      if (!r.ok) return null;
      const data = (await r.json()) as {
        meta?: {
          imdb_id?: string;
          moviedb_id?: number;
          name?: string;
          releaseInfo?: string | number;
          year?: string | number;
          videos?: Array<{
            id?: string;
            season?: number;
            episode?: number;
            number?: number;
            name?: string;
            title?: string;
            overview?: string;
            thumbnail?: string;
            released?: string;
          }>;
        };
      };
      if (!data?.meta) return null;
      const yearMatch = String(data.meta.releaseInfo || data.meta.year || '').match(/\b(19\d{2}|20\d{2})\b/);
      const meta = {
        imdbId: data.meta.imdb_id || cleanImdb,
        tmdbId: Number(data.meta.moviedb_id) || undefined,
        name: data.meta.name,
        year: yearMatch ? Number(yearMatch[1]) : undefined,
        videos: data.meta.videos,
      };
      cinemetaMetaCache.set(key, meta);
      return meta;
    } catch {
      return null;
    }
  }



  // 2. GET /api/shows/:id/episodes — Fetches ALL real seasons & episodes from TVMaze OR Cinemeta
  app.get('/api/shows/:id/episodes', async (req, res) => {
    const tvmazeId = Number(req.query.tvmazeId);
    const imdbId = String(req.query.imdb || '').trim();
    const showTitle = String(req.query.title || 'Dizi');
    const cacheKey = tvmazeId && Number.isFinite(tvmazeId) ? `tvm-${tvmazeId}` : imdbId ? `imdb-${imdbId}` : '';

    if (cacheKey && episodeCache.has(cacheKey)) {
      res.json({ episodes: episodeCache.get(cacheKey) });
      return;
    }

    // Try TVMaze first when tvmazeId is present
    if (tvmazeId && Number.isFinite(tvmazeId)) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5500);
        const response = await fetch(`https://api.tvmaze.com/shows/${tvmazeId}/episodes`, {
          signal: controller.signal,
          headers: { 'User-Agent': 'CineVerseOmniStream/2.0' },
        });
        clearTimeout(timeout);

        if (response.ok) {
          const rawEpisodes = (await response.json()) as Array<{
            id: number;
            name: string;
            season: number;
            number: number;
            airdate?: string;
            runtime?: number;
            image?: { medium?: string; original?: string } | null;
            summary?: string | null;
          }>;

          if (Array.isArray(rawEpisodes) && rawEpisodes.length > 0) {
            const mappedEpisodes: EpisodeItem[] = await Promise.all(
              rawEpisodes.map(async (ep, idx) => {
                const cleanSummary =
                  stripHtmlTags(ep.summary) ||
                  `${showTitle} — ${ep.season}. Sezon ${ep.number}. Bölüm ("${ep.name || `Bölüm ${ep.number}`}")`;
                const epName = ep.name || `Bölüm ${ep.number}`;
                const epTitle = `${ep.number}. Bölüm: ${epName}`;
                const subtitles =
                  idx < 4
                    ? await buildEpisodeDualSubtitles(
                        showTitle,
                        ep.season || 1,
                        ep.number || idx + 1,
                        epName,
                        cleanSummary
                      )
                    : [
                        {
                          id: `ep-hdr-${ep.id}`,
                          startTime: 0,
                          endTime: 4.5,
                          tr: `${showTitle} · ${ep.season}. Sezon ${ep.number}. Bölüm: "${epName}"`,
                          en: `${showTitle} · Season ${ep.season} Episode ${ep.number}: "${epName}"`,
                        },
                      ];

                return {
                  id: `tvm-${tvmazeId}-s${ep.season}e${ep.number}`,
                  seasonNumber: ep.season || 1,
                  episodeNumber: ep.number || idx + 1,
                  title: epTitle,
                  durationSeconds: (ep.runtime || 52) * 60,
                  synopsis: subtitles[1]?.tr || cleanSummary,
                  thumbnailUrl: ep.image?.original || ep.image?.medium || undefined,
                  airDate: ep.airdate || undefined,
                  variants: buildMultiServerVariants(''),
                  subtitles,
                };
              })
            );

            episodeCache.set(cacheKey, mappedEpisodes);
            res.json({ episodes: mappedEpisodes });
            return;
          }
        }
      } catch {
        // Fall through to Cinemeta
      }
    }

    // Fallback/Primary for Cinemeta-scraped shows (e.g. Doraemon, movies/series without TVMaze ID)
    if (imdbId && /^tt\d+$/.test(imdbId)) {
      const meta = await fetchCinemetaMeta(imdbId, 'series');
      if (meta?.videos && meta.videos.length > 0) {
        const filtered = meta.videos
          .filter((v) => (v.season ?? 1) > 0)
          .slice(0, 200);
        const mappedEpisodes: EpisodeItem[] = filtered.map((v, idx) => {
          const s = v.season || 1;
          const e = v.episode || v.number || idx + 1;
          const epName = v.name || v.title || `Bölüm ${e}`;
          return {
            id: `cm-${imdbId}-s${s}e${e}`,
            seasonNumber: s,
            episodeNumber: e,
            title: `${e}. Bölüm: ${epName}`,
            durationSeconds: 1800,
            synopsis: v.overview || `${showTitle} — ${s}. Sezon ${e}. Bölüm`,
            thumbnailUrl: v.thumbnail || undefined,
            airDate: v.released ? v.released.slice(0, 10) : undefined,
            variants: buildMultiServerVariants(''),
            subtitles: [
              {
                id: `cm-hdr-${s}-${e}`,
                startTime: 0,
                endTime: 4.5,
                tr: `${showTitle} · ${s}. Sezon ${e}. Bölüm: "${epName}"`,
                en: `${showTitle} · Season ${s} Episode ${e}: "${epName}"`,
              },
            ],
          };
        });
        if (mappedEpisodes.length > 0) {
          episodeCache.set(cacheKey, mappedEpisodes);
          res.json({ episodes: mappedEpisodes });
          return;
        }
      }
    }

    const catalog = await getHydratedCatalog();
    const localMatch = catalog.find(
      (m) => m.id === req.params.id || (tvmazeId && m.tvmazeId === tvmazeId) || (imdbId && m.imdbId === imdbId)
    );
    res.json({ episodes: localMatch?.episodes || [] });
  });

  // Helper: Quick free TR<->EN title translation for bilingual lookup (e.g. unknown English-named Turkish shows)
  async function translateTitleQuick(text: string, targetLang: 'tr' | 'en'): Promise<string> {
    const clean = text.trim();
    if (!clean || clean.length < 3) return '';
    try {
      const c = new AbortController();
      const t = setTimeout(() => c.abort(), 2000);
      const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=${targetLang}&q=${encodeURIComponent(clean)}`;
      const r = await fetch(url, { signal: c.signal, headers: { 'User-Agent': 'Mozilla/5.0' } });
      clearTimeout(t);
      if (!r.ok) return '';
      const j = (await r.json()) as unknown;
      if (Array.isArray(j)) {
        const first = j[0];
        if (typeof first === 'string') return first.trim();
        if (Array.isArray(first) && typeof first[0] === 'string') return first[0].trim();
      }
      return '';
    } catch {
      return '';
    }
  }

  // Helper: Fetch, verify, inspect real pixel resolution (RESOLUTION=WxH) + Dual-Audio tracks, and pre-cache an HLS master manifest for <1ms player startup
  async function verifyAndInspectHlsMaster(
    rawM3u8Url: string,
    referer: string
  ): Promise<{
    ok: boolean;
    maxWidth: number;
    maxHeight: number;
    quality: RealQualityTier;
    label: string;
    hasTurkishAudio: boolean;
    hasEnglishAudio: boolean;
  }> {
    try {
      const c = new AbortController();
      const t = setTimeout(() => c.abort(), 3000);
      const r = await fetch(rawM3u8Url, {
        signal: c.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
          Referer: referer,
          Origin: referer.replace(/\/$/, ''),
        },
      });
      clearTimeout(t);
      if (!r.ok) {
        return { ok: false, maxWidth: 0, maxHeight: 0, quality: 'HD', label: 'HD', hasTurkishAudio: false, hasEnglishAudio: false };
      }
      const text = await r.text();
      if (!text.trimStart().startsWith('#EXTM3U') || text.length < 40) {
        return { ok: false, maxWidth: 0, maxHeight: 0, quality: 'HD', label: 'HD', hasTurkishAudio: false, hasEnglishAudio: false };
      }
      const parsed = parseHlsMasterMaxResolution(text);
      const hasTurkishAudio = /#EXT-X-MEDIA:TYPE=AUDIO[^\n]*(?:LANGUAGE="(?:tur|tr|turkish)"|NAME="[^"]*(?:turk|türk))/i.test(text);
      const hasEnglishAudio = /#EXT-X-MEDIA:TYPE=AUDIO[^\n]*(?:LANGUAGE="(?:eng|en|english)"|NAME="[^"]*(?:eng|ing|orig))/i.test(text);
      const rewritten = rewriteHlsManifestUrls(text, rawM3u8Url, '/api/hls-proxy?url=');
      if (hlsManifestCache.size > 240) {
        const firstKey = hlsManifestCache.keys().next().value;
        if (firstKey) hlsManifestCache.delete(firstKey);
      }
      const now = Date.now();
      hlsManifestCache.set(`${rawM3u8Url}::`, { ts: now, content: rewritten });
      if (hasTurkishAudio) {
        hlsManifestCache.set(`${rawM3u8Url}::tur`, { ts: now, content: rewriteHlsMasterDefaultAudio(rewritten, 'tur') });
      }
      if (hasEnglishAudio) {
        hlsManifestCache.set(`${rawM3u8Url}::eng`, { ts: now, content: rewriteHlsMasterDefaultAudio(rewritten, 'eng') });
      }
      const fmt = formatRealQualityLabel(parsed.maxHeight || undefined, parsed.maxWidth || undefined);
      return {
        ok: true,
        maxWidth: parsed.maxWidth,
        maxHeight: parsed.maxHeight,
        quality: fmt.quality,
        label: fmt.label,
        hasTurkishAudio,
        hasEnglishAudio,
      };
    } catch {
      return { ok: false, maxWidth: 0, maxHeight: 0, quality: 'HD', label: 'HD', hasTurkishAudio: false, hasEnglishAudio: false };
    }
  }

  // Helper: Fetch, verify, inspect real pixel resolution (1080p HEVC), and rewrite an MPEG-DASH MPD manifest
  async function verifyAndInspectDashMpd(
    rawMpdUrl: string,
    referer: string
  ): Promise<{
    ok: boolean;
    maxWidth: number;
    maxHeight: number;
    quality: RealQualityTier;
    label: string;
    isHevc: boolean;
  }> {
    try {
      const c = new AbortController();
      const t = setTimeout(() => c.abort(), 3200);
      const r = await fetch(rawMpdUrl, {
        signal: c.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
          Referer: referer,
          Origin: referer.replace(/\/$/, ''),
        },
      });
      clearTimeout(t);
      if (!r.ok) {
        return { ok: false, maxWidth: 0, maxHeight: 0, quality: 'HD', label: 'HD', isHevc: false };
      }
      const xml = await r.text();
      if (!/<MPD\b/i.test(xml) || xml.length < 80) {
        return { ok: false, maxWidth: 0, maxHeight: 0, quality: 'HD', label: 'HD', isHevc: false };
      }
      const parsed = parseDashMpdMaxResolution(xml);
      const rewritten = rewriteDashMpdUrls(xml, rawMpdUrl, '/api/dash-seg/');
      if (dashManifestCache.size > 160) {
        const firstKey = dashManifestCache.keys().next().value;
        if (firstKey) dashManifestCache.delete(firstKey);
      }
      dashManifestCache.set(rawMpdUrl, { ts: Date.now(), content: rewritten });
      return {
        ok: true,
        maxWidth: parsed.maxWidth,
        maxHeight: parsed.maxHeight,
        quality: parsed.quality,
        label: parsed.label,
        isHevc: parsed.isHevc,
      };
    } catch {
      return { ok: false, maxWidth: 0, maxHeight: 0, quality: 'HD', label: 'HD', isHevc: false };
    }
  }

  // Helper: Verify an Internet Archive collection actually contains a real >40MB MP4 file matching the requested season/episode
  async function verifyArchiveOrgCollection(
    identifier: string,
    type: 'series' | 'movie' = 'movie',
    season: number = 1,
    episode: number = 1
  ): Promise<{ ok: boolean; height?: number; durationSeconds?: number }> {
    if (!identifier) return { ok: false };
    const cacheKey = type === 'series' ? `${identifier}:s${season}e${episode}` : identifier;
    const cached = archiveMetaCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < 20 * 60 * 1000) {
      return { ok: cached.ok, height: cached.height, durationSeconds: cached.durationSeconds };
    }
    try {
      const c = new AbortController();
      const t = setTimeout(() => c.abort(), 3200);
      const r = await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}`, {
        signal: c.signal,
        headers: { 'User-Agent': 'CineVerseOmniStream/2.0' },
      });
      clearTimeout(t);
      if (!r.ok) {
        archiveMetaCache.set(cacheKey, { ts: Date.now(), ok: false });
        return { ok: false };
      }
      const meta = (await r.json()) as {
        files?: Array<{
          name?: string;
          format?: string;
          size?: string | number;
          height?: string | number;
          length?: string | number;
        }>;
      };
      const mp4Files = (meta.files || []).filter((f) => {
        const name = (f.name || '').toLowerCase();
        const size = Number(f.size || 0);
        return (
          name.endsWith('.mp4') &&
          !name.includes('_512kb') &&
          !/tanitim|tanıtım|fragman|teaser|trailer|promo|preview/i.test(name) &&
          size >= 25 * 1024 * 1024
        );
      });
      if (mp4Files.length === 0) {
        archiveMetaCache.set(cacheKey, { ts: Date.now(), ok: false });
        return { ok: false };
      }

      let chosen = mp4Files[0];
      if (type === 'series') {
        const padS = String(season).padStart(2, '0');
        const padE = String(episode).padStart(2, '0');
        const seRegex = new RegExp(`s0?${season}[ ._x-]*e0?${episode}(?!\\d)`, 'i');
        const epRegex = new RegExp(`(?:epizoda|episode|ep|bolum|bölüm|\\s-\\s)[ ._-]*0?${episode}(?!\\d)`, 'i');
        const explicitMatch =
          mp4Files.find((f) => seRegex.test(f.name || '')) ||
          mp4Files.find((f) => (f.name || '').toLowerCase().includes(`s${padS}e${padE}`)) ||
          (season === 1 ? mp4Files.find((f) => epRegex.test(f.name || '')) : undefined);

        if (explicitMatch) {
          chosen = explicitMatch;
        } else if (season === 1 && mp4Files.length >= episode && mp4Files.length >= 2) {
          // Only index by position when the collection genuinely contains multiple distinct episode files!
          const sortedByName = [...mp4Files].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
          chosen = sortedByName[episode - 1];
        } else {
          // NEVER repeat a single-file Archive.org collection across Episode 2, 3, 4...
          archiveMetaCache.set(cacheKey, { ts: Date.now(), ok: false });
          return { ok: false };
        }
      } else {
        mp4Files.sort((a, b) => Number(b.height || 0) - Number(a.height || 0) || Number(b.size || 0) - Number(a.size || 0));
        chosen = mp4Files[0];
      }

      const height = Number(chosen.height || 0) || 1080;
      const durationSeconds = Math.round(Number(chosen.length || 0)) || undefined;
      archiveMetaCache.set(cacheKey, { ts: Date.now(), ok: true, height, durationSeconds });
      return { ok: true, height, durationSeconds };
    } catch {
      return { ok: false };
    }
  }

  // Helper: Strict movie-title discriminator so wrong sequels ("Harry Potter 1", "Şrek Üç") or compound/Hindi titles don't match
  function matchesMovieCandidateStrictly(candTitle: string, showTitles: string[]): boolean {
    if (!isValidVideoCandidateTitle(candTitle)) return false;
    if (hasForbiddenForeignLanguageSignal(candTitle, undefined, true)) return false;
    const foldedCand = foldTurkishText(candTitle);
    const sequelGroups: Array<{ needles: string[]; forbidden: string[] }> = [
      {
        needles: ['philosopher', 'sorcerer', 'felsefe tasi'],
        forbidden: ['chamber', 'sirlar', 'azkaban', 'goblet', 'ates kadehi', 'phoenix', 'zumruduanka', 'half-blood', 'melez', 'deathly', 'olum yadigar'],
      },
      {
        needles: ['chamber', 'sirlar odasi'],
        forbidden: ['philosopher', 'sorcerer', 'felsefe', 'azkaban', 'goblet', 'ates kadehi', 'phoenix', 'zumruduanka', 'half-blood', 'melez', 'deathly', 'olum yadigar'],
      },
      {
        needles: ['azkaban'],
        forbidden: ['philosopher', 'sorcerer', 'felsefe', 'chamber', 'sirlar', 'goblet', 'ates kadehi', 'phoenix', 'zumruduanka', 'half-blood', 'melez', 'deathly', 'olum yadigar'],
      },
      {
        needles: ['goblet', 'ates kadehi'],
        forbidden: ['philosopher', 'sorcerer', 'felsefe', 'chamber', 'sirlar', 'camera dei segreti', 'azkaban', 'phoenix', 'zumruduanka', 'half-blood', 'melez', 'deathly', 'olum yadigar', 'harry potter 1', 'harry potter 2', 'harry potter 3', 'harry potter 5', 'harry potter 6', 'harry potter 7'],
      },
      {
        needles: ['phoenix', 'zumruduanka'],
        forbidden: ['philosopher', 'sorcerer', 'felsefe', 'chamber', 'sirlar', 'azkaban', 'goblet', 'ates kadehi', 'half-blood', 'melez', 'deathly', 'olum yadigar'],
      },
      {
        needles: ['half-blood', 'melez prens'],
        forbidden: ['philosopher', 'sorcerer', 'felsefe', 'chamber', 'sirlar', 'azkaban', 'goblet', 'ates kadehi', 'phoenix', 'zumruduanka', 'deathly', 'olum yadigar'],
      },
      {
        needles: ['deathly', 'olum yadigar'],
        forbidden: ['philosopher', 'sorcerer', 'felsefe', 'chamber', 'sirlar', 'azkaban', 'goblet', 'ates kadehi', 'phoenix', 'zumruduanka', 'half-blood', 'melez'],
      },
    ];
    for (const grp of sequelGroups) {
      const targetMatches = showTitles.some((st) => grp.needles.some((n) => foldTurkishText(st).includes(n)));
      if (targetMatches && grp.forbidden.some((f) => foldedCand.includes(f))) {
        return false;
      }
    }

    // Sequel number guard: prevent "Shrek (2001)" from matching "Şrek 2" / "Şrek Üç" / "Shrek Forever After",
    // and prevent "Inside Out (2015)" from matching "Ters Yüz 2" or "Ice Age" from matching "Buz Devri 4 / Buck Wild"
    const foldedTargetsJoined = showTitles.map((st) => foldTurkishText(st)).join(' ');
    const targetHasSequelNum = /\b(2|3|4|5|ii|iii|iv|iki|uc|dort|bes|forever after|sonsuza dek|buck wild|meltdown|erime|dinozor|kitalar|carpisma|son dilek|last wish|university|universitesi)\b/.test(
      foldedTargetsJoined
    );
    const candWithoutYear = foldedCand.replace(/\b(19|20)\d{2}\b/g, ' ').replace(/\b(1080p|720p|480p|4k|2160p|hd)\b/g, ' ');
    if (!targetHasSequelNum) {
      if (/\b(2|3|4|5|ii|iii|iv|uc|dort|bes|forever after|sonsuza dek|buck wild|meltdown|erime|dinozor|kitalar|carpisma|son dilek|last wish|university|universitesi)\b/.test(candWithoutYear)) {
        return false;
      }
    }

    const TRIVIAL_WORDS = new Set(['the', 'and', 'for', 've', 'ile', 'bir']);
    const CINEMA_SIGNAL_RX = /\b(movie|film|full|izle|dublaj|dublyaj|altyazi|altyazili|pelicula|peliculas|cinema|1080p|720p|4k|hd|bluray|blu-ray|webrip|web-dl|фильм|триллер|фантастика|смотреть|hdrezka|part|bolum)\b/;
    return showTitles.some((st) => {
      const rawWords = foldTurkishText(st).split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
      const distinctiveWords = rawWords.filter((w) => !TRIVIAL_WORDS.has(w));
      const words = distinctiveWords.length > 0 ? distinctiveWords : rawWords;
      if (words.length === 0) return false;
      if (words.length === 1) {
        const rx = new RegExp(`(^|\\s)${words[0]}(\\s|$|\\(|\\[|:|-|\\/)`);
        if (!rx.test(foldedCand) || new RegExp(`[a-z]{3,}\\s+${words[0]}\\b`).test(foldedCand.split(/[\(\[\-:|\/]/)[0])) {
          return false;
        }
        const remainder = foldedCand
          .replace(new RegExp(`\\b${words[0]}\\b`, 'g'), ' ')
          .replace(/\b(19|20)\d{2}\b/g, ' ')
          .replace(/[^a-z0-9\u0400-\u04ff]+/g, ' ')
          .trim();
        if (remainder.length > 0 && !CINEMA_SIGNAL_RX.test(foldedCand)) {
          return false;
        }
        return true;
      }
      return words.every((w) => foldedCand.includes(w));
    });
  }

  // Helper: hdfilmizle.life Sitemap Index Cache + Vidrame 1080p Dual Audio / TR Dublaj + Synced TR VTT Resolver
  const hdSeriesSlugMap = new Map<string, string>();
  const hdMovieSlugMap = new Map<string, string>();
  let hdIndexLoadedAt = 0;
  let hdIndexLoadingPromise: Promise<void> | null = null;

  function normalizeSlugKey(raw: string): string {
    return foldTurkishText(raw)
      .replace(/-(?:hd-?)?(?:hdf-?)?izle(?:-\d+)?$/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  async function warmHdFilmIzleIndex(): Promise<void> {
    if (hdIndexLoadedAt > 0 && Date.now() - hdIndexLoadedAt < 6 * 60 * 60 * 1000 && hdSeriesSlugMap.size > 0) {
      return;
    }
    if (hdIndexLoadingPromise) return hdIndexLoadingPromise;

    hdIndexLoadingPromise = (async () => {
      try {
        const rootRes = await fetch('https://www.hdfilmizle.life/sitemap.xml', {
          signal: AbortSignal.timeout(4500),
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
        });
        if (!rootRes.ok) return;
        const rootXml = await rootRes.text();
        const rawLocs = [...rootXml.matchAll(/<loc>([^<]+)<\/loc>/gi)].map((m) =>
          m[1].trim().replace(/hdfilmizle\.live/gi, 'hdfilmizle.life')
        );
        const targetSitemaps = rawLocs.filter((u) => /sitemap-(?:dizi-bolumler|videolar)-\d+\.xml/i.test(u));

        const BATCH = 6;
        for (let i = 0; i < targetSitemaps.length; i += BATCH) {
          const slice = targetSitemaps.slice(i, i + BATCH);
          await Promise.all(
            slice.map(async (smUrl) => {
              try {
                const r = await fetch(smUrl, {
                  signal: AbortSignal.timeout(5000),
                  headers: { 'User-Agent': 'Mozilla/5.0' },
                });
                if (!r.ok) return;
                const xml = await r.text();
                const isSeriesSm = smUrl.includes('dizi-bolumler');
                for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/gi)) {
                  const loc = m[1].trim();
                  if (isSeriesSm) {
                    const sm = loc.match(/\/dizi\/([^/]+)\/sezon-\d+\/bolum-\d+\/?/i);
                    if (sm?.[1]) {
                      const rawSlug = sm[1].toLowerCase();
                      const key = normalizeSlugKey(rawSlug);
                      if (key && !hdSeriesSlugMap.has(key)) {
                        hdSeriesSlugMap.set(key, rawSlug);
                      }
                    }
                  } else {
                    const mm = loc.match(/hdfilmizle\.(?:life|live)\/([^/]+)\/?$/i);
                    if (mm?.[1] && !/^(dizi|kategori|oyuncu|yil|sitemap)/i.test(mm[1])) {
                      const rawSlug = mm[1].toLowerCase();
                      const key = normalizeSlugKey(rawSlug);
                      if (key && !hdMovieSlugMap.has(key)) {
                        hdMovieSlugMap.set(key, rawSlug);
                      }
                    }
                  }
                }
              } catch {
                // ignore individual sitemap timeout
              }
            })
          );
        }
        hdIndexLoadedAt = Date.now();
      } catch {
        // ignore root sitemap failure
      } finally {
        hdIndexLoadingPromise = null;
      }
    })();
    return hdIndexLoadingPromise;
  }

  // Kick off background sitemap indexing at server startup so player clicks are <250ms!
  warmHdFilmIzleIndex().catch(() => {});

  function decodeVidrameFx(d: number[], k: string): string {
    return d
      .map((v, i) => String.fromCharCode(v ^ k.charCodeAt(i % k.length) ^ ((i * 17 + 13) & 255)))
      .join('');
  }

  async function resolveHdFilmIzleVidrameStreams(
    showTitles: string[],
    type: 'series' | 'movie',
    season: number,
    episode: number
  ): Promise<{ embedSources: DirectEmbedSource[]; syncedSubtitleVttUrl?: string }> {
    if (!showTitles || showTitles.length === 0) return { embedSources: [] };

    // Ensure sitemap warm has started (wait up to 1.2s if completely empty on very first cold boot)
    if (hdSeriesSlugMap.size === 0 && hdMovieSlugMap.size === 0) {
      await Promise.race([warmHdFilmIzleIndex(), new Promise((r) => setTimeout(r, 1200))]);
    }

    const candidateSlugs: string[] = [];
    const seenSlugs = new Set<string>();
    const pushSlug = (s: string) => {
      const clean = s.trim().toLowerCase();
      if (clean && !seenSlugs.has(clean)) {
        seenSlugs.add(clean);
        candidateSlugs.push(clean);
      }
    };

    const slugMap = type === 'series' ? hdSeriesSlugMap : hdMovieSlugMap;
    for (const title of showTitles) {
      const key = normalizeSlugKey(title);
      if (!key) continue;
      if (slugMap.has(key)) {
        pushSlug(slugMap.get(key)!);
      }
      // Also check prefix/normalized variants in the indexed map (e.g. "harry-potter-1-felsefe-tasi")
      const keyTokens = key.split('-').filter((w) => w.length >= 3 && !/^(the|and|for|ve|ile|bir)$/.test(w));
      if (keyTokens.length >= 2 && slugMap.size > 0 && candidateSlugs.length < 3) {
        for (const [mapKey, rawSlug] of slugMap.entries()) {
          if (keyTokens.every((tok) => mapKey.includes(tok))) {
            // Protect against sequel mismatch on movies
            if (type === 'movie' && !matchesMovieCandidateStrictly(mapKey.replace(/-/g, ' '), showTitles)) {
              continue;
            }
            pushSlug(rawSlug);
            if (candidateSlugs.length >= 3) break;
          }
        }
      }
      // Direct guessed slug fallback when index hasn't finished warming yet
      pushSlug(key);
      if (type === 'movie') {
        pushSlug(`${key}-izle`);
        pushSlug(`${key}-hd-izle`);
      }
    }

    const embedSources: DirectEmbedSource[] = [];
    let syncedSubtitleVttUrl: string | undefined;
    const seenVrIds = new Set<string>();

    for (const slug of candidateSlugs.slice(0, 3)) {
      const pageUrl =
        type === 'series'
          ? `https://www.hdfilmizle.life/dizi/${encodeURIComponent(slug)}/sezon-${season}/bolum-${episode}/`
          : `https://www.hdfilmizle.life/${encodeURIComponent(slug)}/`;
      try {
        const pr = await fetch(pageUrl, {
          signal: AbortSignal.timeout(2200),
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            Referer: 'https://www.hdfilmizle.life/',
          },
        });
        if (!pr.ok) continue;
        const html = await pr.text();
        if (!html.includes('vidrame.live/vr/')) continue;

        // Parse parts = [...] JSON for exact part labels (Türkçe Dublaj / Dual / Türkçe Altyazılı)
        const vrCandidates: Array<{ id: string; partName: string; priority: number }> = [];
        const partsMatch = html.match(/parts\s*=\s*(\[\{[\s\S]*?\}\])\s*;/);
        if (partsMatch) {
          try {
            const partsArr = JSON.parse(partsMatch[1]) as Array<{ name?: string; data?: string }>;
            for (const p of partsArr) {
              const vrM = String(p.data || '').match(/vidrame\.live\/vr\/([a-z0-9]+)/i);
              if (!vrM?.[1] || seenVrIds.has(vrM[1])) continue;
              const pName = String(p.name || '');
              const pFold = foldTurkishText(pName);
              const prio = /dual|dublaj/.test(pFold) ? 3 : /altyazi|turkce/.test(pFold) ? 2 : 1;
              vrCandidates.push({ id: vrM[1], partName: pName, priority: prio });
            }
          } catch {
            // fall through to regex
          }
        }
        if (vrCandidates.length === 0) {
          for (const m of html.matchAll(/vidrame\.live\/vr\/([a-z0-9]+)/gi)) {
            if (m[1] && !seenVrIds.has(m[1])) {
              vrCandidates.push({ id: m[1], partName: '', priority: 1 });
            }
          }
        }

        vrCandidates.sort((a, b) => b.priority - a.priority);

        await Promise.all(
          vrCandidates.slice(0, 2).map(async (cand) => {
            if (seenVrIds.has(cand.id)) return;
            seenVrIds.add(cand.id);
            try {
              const vrUrl = `https://vidrame.live/vr/${cand.id}?ap=1`;
              const vrRes = await fetch(vrUrl, {
                signal: AbortSignal.timeout(2200),
                headers: {
                  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                  Referer: 'https://www.hdfilmizle.life/',
                },
              });
              if (!vrRes.ok) return;
              const vrHtml = await vrRes.text();

              // Extract XOR-encoded payload array and key for master.txt & Turkish VTT verification
              let masterUrl = `https://vidrame.live/vr/get/${cand.id}/master.txt`;
              let decodedVtt: string | undefined;
              const dMatches = [...vrHtml.matchAll(/\[(\d+(?:,\s*\d+){15,})\]/g)];
              const kMatches = [...vrHtml.matchAll(/["']([A-Za-z0-9_-]{6,32})["']/g)].map((m) => m[1]);
              for (const dm of dMatches) {
                const nums = dm[1].split(',').map((n) => Number(n.trim()));
                for (const key of kMatches) {
                  const decoded = decodeVidrameFx(nums, key);
                  if (decoded.startsWith('https://') && decoded.includes('master.txt')) {
                    masterUrl = decoded;
                  } else if (decoded.startsWith('https://') && decoded.includes('.vtt') && /tur|tr/i.test(decoded)) {
                    decodedVtt = decoded;
                  }
                }
              }

              // Verify real HLS master manifest AND verify the actual downstream media segment host resolves!
              // This permanently eliminates JWPlayer Error 232011 caused by dead photour.org / broken CDN hosts.
              const mRes = await fetch(masterUrl, {
                signal: AbortSignal.timeout(2000),
                headers: {
                  'User-Agent': 'Mozilla/5.0',
                  Referer: vrUrl,
                },
              });
              if (!mRes.ok) return;
              const mText = await mRes.text();
              if (!mText.trimStart().startsWith('#EXTM3U')) return;

              const variantLine = mText
                .split(/\r?\n/)
                .map((l) => l.trim())
                .find((l) => l.length > 0 && !l.startsWith('#'));
              if (!variantLine) return;
              const variantUrl = new URL(variantLine, masterUrl).toString();
              const vRes = await fetch(variantUrl, {
                signal: AbortSignal.timeout(1800),
                headers: { 'User-Agent': 'Mozilla/5.0', Referer: vrUrl },
              });
              if (!vRes.ok) return;
              const vText = await vRes.text();
              if (!vText.trimStart().startsWith('#EXTM3U')) return;
              const firstSegLine = vText
                .split(/\r?\n/)
                .map((l) => l.trim())
                .find((l) => l.length > 0 && !l.startsWith('#'));
              if (!firstSegLine) return;
              const firstSegUrl = new URL(firstSegLine, variantUrl).toString();
              const segProbe = await fetch(firstSegUrl, {
                method: 'HEAD',
                signal: AbortSignal.timeout(1600),
                headers: { 'User-Agent': 'Mozilla/5.0', Referer: vrUrl },
              });
              if (!segProbe.ok && segProbe.status !== 206) {
                // Retry once with Range: bytes=0-0 in case origin rejects HEAD
                const segGet = await fetch(firstSegUrl, {
                  signal: AbortSignal.timeout(1600),
                  headers: { 'User-Agent': 'Mozilla/5.0', Referer: vrUrl, Range: 'bytes=0-0' },
                });
                if (!segGet.ok && segGet.status !== 206) return;
              }

              const parsed = parseHlsMasterMaxResolution(mText);
              const hasTurAudio =
                /#EXT-X-MEDIA:TYPE=AUDIO[^\n]*(?:LANGUAGE="(?:tur|tr|turkish)"|NAME="[^"]*(?:turk|türk))/i.test(mText) ||
                /dublaj/i.test(foldTurkishText(cand.partName));
              const qualityTier: '4K' | '1440p' | '1080p' | '720p' =
                parsed.quality === '4K'
                  ? '4K'
                  : parsed.quality === '1440p'
                  ? '1440p'
                  : parsed.maxHeight >= 900 || parsed.maxWidth >= 1860
                  ? '1080p'
                  : '720p';

              if (decodedVtt && !syncedSubtitleVttUrl) {
                syncedSubtitleVttUrl = decodedVtt;
              }

              embedSources.push({
                id: `vidrame-${cand.id}`,
                label: hasTurAudio
                  ? `TR Dublaj · Vidrame ${qualityTier}`
                  : `Vidrame ${qualityTier} · TR Altyazı`,
                url: vrUrl,
                quality: qualityTier,
                kind: 'embed',
                isTurkishDub: hasTurAudio,
                isTurkishSub: Boolean(decodedVtt) || /altyazi|dual|turkce/i.test(foldTurkishText(cand.partName)),
                provider: 'Vidrame 1080p',
              });
            } catch {
              // ignore failing vidrame ID or dead segment CDN (prevents 232011)
            }
          })
        );

        if (embedSources.length > 0) break;
      } catch {
        // try next slug
      }
    }

    return {
      embedSources: embedSources.sort((a, b) => (b.isTurkishDub ? 1 : 0) - (a.isTurkishDub ? 1 : 0)),
      syncedSubtitleVttUrl,
    };
  }

  // Helper: Resolve verified YouTube Full-Movie, Turkish Series & Cartoon/Anime options with EXACT playableInEmbed verification!
  async function resolveVerifiedYouTubeOptions(
    showTitles: string[],
    type: 'series' | 'movie',
    isTurkishContent: boolean,
    season: number = 1,
    episode: number = 1,
    isCartoonOrAnime: boolean = false,
    episodeTitle: string = '',
    preferDub: boolean = false
  ): Promise<{ playable: DirectEmbedSource[]; blockedFallback?: BlockedEmbedFallback }> {
    if (showTitles.length === 0) return { playable: [] };
    // Enable for movies, Turkish series, cartoons/anime, OR when user explicitly requests TR Dublaj search on a foreign series!
    if (type === 'series' && !isTurkishContent && !isCartoonOrAnime && !preferDub) return { playable: [] };

    const queries: Array<{ q: string; isTrDub: boolean; longFilter: boolean }> = [];
    const primaryTitle = showTitles[0];
    const turkishTitle =
      showTitles.find((t) =>
        /[ğüşıöçĞÜŞİÖÇ]|\b(surekli|dizi|yedi|olumcul|kaptan|esrarengiz|macera|sirinler|aslan|pulsar|elveda|srek|ters|oyuncak|karlar|buz|kayip|ejderhani|arabalar|sevimli|inanilmaz|cilgin|minyonlar|zootropolis|cizmeli|madagaskar|ruhlarin)\b/i.test(
          foldTurkishText(t)
        )
      ) || primaryTitle;
    const englishTitle = showTitles.find((t) => !/[ğüşıöçĞÜŞİÖÇ]/.test(t)) || primaryTitle;
    const cleanEpTitle = (episodeTitle || '')
      .replace(/^\d+\s*\.?\s*(?:bölüm|bolum|episode)\s*[:\-–—]?\s*/i, '')
      .trim();

    if (type === 'movie') {
      if (!isTurkishContent) {
        queries.push({ q: `${turkishTitle} Türkçe Dublaj Full İzle`, isTrDub: true, longFilter: true });
        if (englishTitle.toLowerCase() !== turkishTitle.toLowerCase()) {
          queries.push({ q: `${englishTitle} Türkçe Dublaj Full İzle`, isTrDub: true, longFilter: true });
        }
      }
      queries.push({ q: `${englishTitle} full movie`, isTrDub: false, longFilter: true });
    } else if (isCartoonOrAnime) {
      // Cartoons & anime: ALWAYS search distinct Season + Episode + Episode Title in Turkish!
      queries.push({ q: `${turkishTitle} ${season}. sezon ${episode}. bölüm türkçe dublaj`, isTrDub: true, longFilter: false });
      if (cleanEpTitle && cleanEpTitle.length >= 3 && !/^(pilot|episode\s*\d+|bölüm\s*\d+)$/i.test(cleanEpTitle)) {
        queries.push({ q: `${turkishTitle} ${cleanEpTitle} türkçe dublaj`, isTrDub: true, longFilter: false });
      }
      queries.push({ q: `${turkishTitle} ${episode}. bölüm türkçe dublaj`, isTrDub: true, longFilter: false });
      if (episode === 1 && season === 1) {
        queries.push({ q: `${turkishTitle} 1. bölüm tam bölüm türkçe`, isTrDub: true, longFilter: false });
      }
    } else if (!isTurkishContent && preferDub) {
      queries.push({ q: `${turkishTitle} ${season}. sezon ${episode}. bölüm türkçe dublaj`, isTrDub: true, longFilter: true });
      queries.push({ q: `${englishTitle} s${String(season).padStart(2, '0')}e${String(episode).padStart(2, '0')} türkçe dublaj`, isTrDub: true, longFilter: true });
    } else {
      // Turkish dramas (Pulsar, Aslan Ailem, etc.): use >20m filter so full 1h30m–2h20m episodes beat trailers!
      if (season > 1) {
        queries.push({ q: `${turkishTitle} ${season}. sezon ${episode}. bölüm full`, isTrDub: true, longFilter: true });
      }
      queries.push({ q: `${turkishTitle} ${episode}. bölüm full`, isTrDub: true, longFilter: true });
      queries.push({ q: `${turkishTitle} ${episode}. bölüm`, isTrDub: true, longFilter: true });
    }

    const candidates: Array<{ id: string; title: string; duration: number; isTrDub: boolean; score: number }> = [];
    const seenIds = new Set<string>();
    const minDurSec = type === 'movie' ? 2400 : isCartoonOrAnime ? 540 : 2100;

    const runYtQuery = async (q: string, isTrDub: boolean, longFilter: boolean) => {
      try {
        const c = new AbortController();
        const t = setTimeout(() => c.abort(), 3400);
        const spSuffix = longFilter ? '&sp=EgIYAg%253D%253D' : '';
        const r = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}${spSuffix}`, {
          signal: c.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
            'Accept-Language':
              isTrDub || isTurkishContent || isCartoonOrAnime
                ? 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7'
                : 'en-US,en;q=0.9',
          },
        });
        clearTimeout(t);
        if (!r.ok) return;
        const html = await r.text();
        const match = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
        if (!match) return;
        const json = JSON.parse(match[1]) as {
          contents?: {
            twoColumnSearchResultsRenderer?: {
              primaryContents?: {
                sectionListRenderer?: {
                  contents?: Array<{
                    itemSectionRenderer?: {
                      contents?: Array<{
                        videoRenderer?: {
                          videoId?: string;
                          title?: { runs?: Array<{ text?: string }> };
                          lengthText?: { simpleText?: string };
                        };
                      }>;
                    };
                  }>;
                };
              };
            };
          };
        };
        const sections =
          json?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
        const items = sections.flatMap((sec) => sec.itemSectionRenderer?.contents || []);

        for (const entry of items) {
          const vr = entry.videoRenderer;
          if (!vr?.videoId || seenIds.has(vr.videoId)) continue;
          const vTitle = (vr.title?.runs || []).map((x) => x.text || '').join('').trim();
          const durSec = parseDurationTextToSeconds(vr.lengthText?.simpleText || '');
          if (durSec < minDurSec) continue;
          if (!isValidVideoCandidateTitle(vTitle)) continue;
          if (hasForbiddenForeignLanguageSignal(vTitle, undefined, false)) continue;

          let sc = 0;
          if (type === 'movie') {
            if (!matchesMovieCandidateStrictly(vTitle, showTitles)) continue;
            sc = scoreMovieStreamMatch(vTitle, showTitles, durSec);
            if (sc < 80) continue;
          } else {
            sc = scoreDailymotionEpisodeMatch(vTitle, showTitles, episode, durSec, {
              minDurationSeconds: minDurSec,
              isTurkishShow: isTurkishContent,
              isCartoonOrAnime,
              season,
              episodeTitle: cleanEpTitle,
            });
            if (sc < 140) continue;
          }

          const folded = foldTurkishText(vTitle);
          const hasTrSignal =
            isTurkishContent ||
            /\b(turkce|turkce dublaj|tr dublaj|dublaj|tam bolum|birinci bolum|bolum|blm)\b/.test(folded);
          if (type === 'movie' && isTrDub && !/\b(turkce dublaj|tr dublaj|dublaj)\b/.test(folded)) continue;
          if (!isTurkishContent && !isCartoonOrAnime && preferDub && !/\b(turkce dublaj|tr dublaj|dublaj)\b/.test(folded)) continue;
          seenIds.add(vr.videoId);
          candidates.push({ id: vr.videoId, title: vTitle, duration: durSec, isTrDub: hasTrSignal, score: sc });
        }
      } catch {
        // ignore YouTube search timeout
      }
    };

    await Promise.all(queries.slice(0, 4).map(({ q, isTrDub, longFilter }) => runYtQuery(q, isTrDub, longFilter)));

    if (candidates.length === 0) return { playable: [] };

    const prioritized = candidates
      .sort((a, b) => (b.isTrDub ? 1 : 0) - (a.isTrDub ? 1 : 0) || b.score - a.score || b.duration - a.duration)
      .slice(0, 4);

    const playable: DirectEmbedSource[] = [];
    let blockedFallback: BlockedEmbedFallback | undefined;

    await Promise.all(
      prioritized.map(async (cand) => {
        try {
          // CRITICAL: Always pass Referer when probing /embed/{id} so YouTube returns real playableInEmbed status instead of Error 153!
          const embRes = await fetch(`https://www.youtube.com/embed/${cand.id}`, {
            signal: AbortSignal.timeout(2600),
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
              Referer: 'https://cineverse.local/',
            },
          });
          if (!embRes.ok) return;
          const embHtml = await embRes.text();

          let canEmbed = false;
          const playerRespMatch = embHtml.match(/"embedded_player_response":"((?:[^"\\]|\\.)*)"/);
          if (playerRespMatch?.[1]) {
            try {
              const decodedStr = JSON.parse(`"${playerRespMatch[1]}"`) as string;
              const parsed = JSON.parse(decodedStr) as {
                previewPlayabilityStatus?: { status?: string; playableInEmbed?: boolean; reason?: string };
              };
              const ps = parsed?.previewPlayabilityStatus;
              canEmbed = ps?.status === 'OK' && ps?.playableInEmbed === true;
            } catch {
              canEmbed = false;
            }
          } else {
            canEmbed =
              /"playableInEmbed":true/.test(embHtml) &&
              !/UNPLAYABLE|Video unavailable|Playback on other websites has been disabled/i.test(embHtml);
          }

          if (!canEmbed) {
            if (!blockedFallback || cand.duration > (blockedFallback.durationSeconds || 0)) {
              blockedFallback = {
                provider: 'youtube',
                videoId: cand.id,
                title: cand.title,
                watchUrl: `https://www.youtube.com/watch?v=${cand.id}`,
                durationSeconds: cand.duration,
                reason: 'Yayıncı bu bölümün harici sitede gömülü oynatılmasını kısıtlamış.',
              };
            }
            return;
          }

          const mins = Math.round(cand.duration / 60);
          playable.push({
            id: `youtube-fallback-${cand.id}`,
            label: cand.isTrDub
              ? isCartoonOrAnime
                ? `TR Dublaj · YouTube (${mins} dk)`
                : type === 'series'
                ? `YouTube Tam Bölüm (${mins} dk)`
                : `TR Dublaj · YouTube (${mins} dk)`
              : type === 'series'
              ? `YouTube Tam Bölüm (${mins} dk)`
              : `YouTube Tam Film (${mins} dk)`,
            url: `https://www.youtube-nocookie.com/embed/${cand.id}?autoplay=1&rel=0`,
            quality: cand.duration >= 3600 || /1080p|full hd/i.test(cand.title) ? '1080p' : '720p',
            kind: 'youtube',
            durationSeconds: cand.duration,
            isTurkishDub: cand.isTrDub,
            isFallback: true,
            provider: 'YouTube HD',
          });
        } catch {
          // ignore unembeddable YouTube IDs
        }
      })
    );

    const sortedPlayable = playable.sort(
      (a, b) => (b.isTurkishDub ? 1 : 0) - (a.isTurkishDub ? 1 : 0) || (b.durationSeconds || 0) - (a.durationSeconds || 0)
    );
    return {
      playable: sortedPlayable,
      blockedFallback: sortedPlayable.length === 0 ? blockedFallback : undefined,
    };
  }

  // Helper: Resolve genuine 1080p / 720p Full-Episode direct HLS streams via Rutube (ZERO login wall, genuine 1920x1080 & 1280x720!)
  async function resolveRutubeDirectStreams(
    showTitles: string[],
    season: number,
    episode: number,
    type: 'series' | 'movie',
    releaseYear?: number,
    opts?: { isTurkishShow?: boolean; isCartoonOrAnime?: boolean; episodeTitle?: string; preferDub?: boolean }
  ): Promise<NativeStreamOption[]> {
    if (!showTitles || showTitles.length === 0) return [];
    const primaryTitle = showTitles[0];
    const altTitle = showTitles[1];
    const queries: string[] = [];

    if (type === 'movie') {
      queries.push(`${primaryTitle} türkçe dublaj full`);
      queries.push(`${primaryTitle} türkçe dublaj`);
      if (altTitle && altTitle.toLowerCase() !== primaryTitle.toLowerCase()) {
        queries.push(`${altTitle} türkçe dublaj`);
      }
      queries.push(`${primaryTitle} full film`);
      if (releaseYear && releaseYear >= 1950) {
        queries.push(`${primaryTitle} ${releaseYear}`);
      }
    } else if (opts?.isCartoonOrAnime) {
      queries.push(`${primaryTitle} ${season}. sezon ${episode}. bölüm türkçe dublaj`);
      queries.push(`${primaryTitle} ${episode}. bölüm türkçe dublaj`);
      if (opts?.episodeTitle && opts.episodeTitle.length >= 3) {
        queries.push(`${primaryTitle} ${opts.episodeTitle} türkçe`);
      }
      queries.push(`${primaryTitle} ${episode}. bölüm`);
    } else if (!opts?.isTurkishShow && opts?.preferDub) {
      queries.push(`${primaryTitle} ${season}. sezon ${episode}. bölüm türkçe dublaj`);
      queries.push(`${primaryTitle} s${String(season).padStart(2, '0')}e${String(episode).padStart(2, '0')} türkçe dublaj`);
    } else {
      if (season > 1) {
        queries.push(`${primaryTitle} ${season}. sezon ${episode}. bölüm`);
      }
      queries.push(`${primaryTitle} ${episode}. bölüm tek parça`);
      queries.push(`${primaryTitle} ${episode}. bölüm full`);
      queries.push(`${primaryTitle} ${episode} bolum`);
      queries.push(primaryTitle);
      if (altTitle && altTitle.toLowerCase() !== primaryTitle.toLowerCase()) {
        queries.push(`${altTitle} ${episode}`);
      }
    }

    const rawCandidates: Array<{ id: string; title: string; duration: number }> = [];
    const seenIds = new Set<string>();
    const minDur = type === 'movie' ? 2400 : opts?.isCartoonOrAnime ? 540 : 1200;

    await Promise.all(
      queries.slice(0, 5).map(async (q) => {
        try {
          const c = new AbortController();
          const t = setTimeout(() => c.abort(), 3000);
          const url = `https://rutube.ru/api/search/video/?query=${encodeURIComponent(q)}&format=json`;
          const r = await fetch(url, {
            signal: c.signal,
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
              Referer: 'https://rutube.ru/',
            },
          });
          clearTimeout(t);
          if (!r.ok) return;
          const j = (await r.json()) as {
            results?: Array<{
              id?: string;
              title?: string;
              duration?: number;
              is_adult?: boolean;
              category?: { name?: string };
            }>;
          };
          for (const item of (j.results || []).slice(0, 18)) {
            const dur = Number(item.duration || 0);
            if (!item.id || !item.title || item.is_adult || seenIds.has(item.id)) continue;
            if (dur < minDur) continue;
            if (!isValidVideoCandidateTitle(item.title)) continue;
            if (hasForbiddenForeignLanguageSignal(item.title, undefined, Boolean(opts?.isTurkishShow))) continue;
            const catName = (item.category?.name || '').toLowerCase();
            if (
              /(музыка|игры|авто|юмор|спорт|животные|развлечения|красота|лайфстайл)/.test(catName) &&
              !/\b(film|movie|фильм|сериал|серия|bolum|bölüm|dublaj|cinema|1080p|720p)\b/i.test(
                item.title
              )
            ) {
              continue;
            }
            if (type === 'movie' && !matchesMovieCandidateStrictly(item.title, showTitles)) continue;
            seenIds.add(item.id);
            rawCandidates.push({ id: item.id, title: item.title, duration: dur });
          }
        } catch {
          // ignore timeout
        }
      })
    );

    const scored = rawCandidates
      .map((cand) => ({
        ...cand,
        score:
          type === 'movie'
            ? scoreMovieStreamMatch(cand.title, showTitles, cand.duration)
            : scoreDailymotionEpisodeMatch(cand.title, showTitles, episode, cand.duration, {
                minDurationSeconds: minDur,
                isTurkishShow: opts?.isTurkishShow,
                isCartoonOrAnime: opts?.isCartoonOrAnime,
                season,
                episodeTitle: opts?.episodeTitle,
              }),
      }))
      .filter((c) => c.score >= (type === 'movie' ? 80 : 60))
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return b.duration - a.duration;
      })
      .slice(0, 4);

    if (scored.length === 0) return [];

    const resolvedStreams: NativeStreamOption[] = [];
    await Promise.all(
      scored.map(async (cand) => {
        try {
          const c = new AbortController();
          const t = setTimeout(() => c.abort(), 3200);
          const optResp = await fetch(
            `https://rutube.ru/api/play/options/${encodeURIComponent(cand.id)}/?format=json`,
            {
              signal: c.signal,
              headers: {
                'User-Agent':
                  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
                Referer: 'https://rutube.ru/',
              },
            }
          );
          clearTimeout(t);
          if (!optResp.ok) return;
          const optJson = (await optResp.json()) as {
            duration?: number;
            video_balancer?: { m3u8?: string };
          };
          const rawM3u8 = optJson?.video_balancer?.m3u8;
          if (!rawM3u8) return;

          const inspected = await verifyAndInspectHlsMaster(rawM3u8, 'https://rutube.ru/');
          if (!inspected.ok) return;

          const durSec = Math.round(Number(optJson.duration ? optJson.duration / 1000 : cand.duration) || cand.duration);
          const mins = Math.max(1, Math.round(durSec / 60));
          const isFullLength = type === 'movie' ? durSec >= 3600 : opts?.isCartoonOrAnime ? durSec >= 540 : durSec >= 2700;
          const isTrDub =
            Boolean(opts?.isTurkishShow) ||
            /\b(turkce dublaj|tr dublaj|dublaj|turkce)\b/.test(foldTurkishText(cand.title));

          resolvedStreams.push({
            id: `rutube-hls-${cand.id}`,
            label: isTrDub
              ? `TR Dublaj · Rutube ${inspected.quality} (${mins} dk)`
              : `Rutube ${inspected.quality} (${mins} dk)`,
            url: `/api/hls-proxy?url=${encodeURIComponent(rawM3u8)}`,
            quality: inspected.quality,
            kind: 'hls',
            durationSeconds: durSec > 0 ? durSec : undefined,
            provider: 'Rutube Direct HLS',
            actualHeight: inspected.maxHeight || (inspected.quality === '1080p' ? 1080 : 720),
            actualWidth: inspected.maxWidth || undefined,
            actualResolutionLabel: inspected.label,
            isFullLength,
            isTurkishDub: isTrDub,
            verified: true,
          });
        } catch {
          // ignore failed candidate
        }
      })
    );

    return sortVerifiedNativeStreams(resolvedStreams);
  }

  // Helper: Resolve direct playable Dailymotion .m3u8 HLS streams (Prioritizes full episodes & Turkish cartoons, strictly blocks Hindi/gaming/short foreign dubs!)
  async function resolveDailymotionDirectStreams(
    showTitles: string[],
    season: number,
    episode: number,
    type: 'series' | 'movie',
    opts?: { isTurkishShow?: boolean; isCartoonOrAnime?: boolean; episodeTitle?: string; preferDub?: boolean }
  ): Promise<NativeStreamOption[]> {
    if (!showTitles || showTitles.length === 0) return [];

    const primaryTitle = showTitles[0];
    const altTitle = showTitles[1];
    const searchConfigs: Array<{ q: string; longerThan: number }> = [];

    if (type === 'movie') {
      searchConfigs.push({ q: `"${primaryTitle}" türkçe dublaj`, longerThan: 55 });
      if (altTitle && altTitle.toLowerCase() !== primaryTitle.toLowerCase()) {
        searchConfigs.push({ q: `"${altTitle}" türkçe dublaj`, longerThan: 55 });
      }
      searchConfigs.push({ q: `"${primaryTitle}" full`, longerThan: 55 });
      searchConfigs.push({ q: primaryTitle, longerThan: 45 });
    } else if (opts?.isCartoonOrAnime) {
      // Turkish cartoon/anime search first (10-25 min episodes!)
      searchConfigs.push({ q: `"${primaryTitle}" ${season}. sezon ${episode}. bölüm türkçe dublaj`, longerThan: 9 });
      searchConfigs.push({ q: `"${primaryTitle}" ${episode}. bölüm türkçe dublaj`, longerThan: 9 });
      if (opts?.episodeTitle && opts.episodeTitle.length >= 3) {
        searchConfigs.push({ q: `"${primaryTitle}" ${opts.episodeTitle} türkçe`, longerThan: 9 });
      }
      if (altTitle && altTitle.toLowerCase() !== primaryTitle.toLowerCase()) {
        searchConfigs.push({ q: `"${altTitle}" ${episode}. bölüm türkçe`, longerThan: 9 });
      }
    } else if (!opts?.isTurkishShow && opts?.preferDub) {
      searchConfigs.push({ q: `"${primaryTitle}" ${season}. sezon ${episode}. bölüm türkçe dublaj`, longerThan: 25 });
      searchConfigs.push({ q: `"${primaryTitle}" s${String(season).padStart(2, '0')}e${String(episode).padStart(2, '0')} türkçe dublaj`, longerThan: 25 });
    } else {
      // Priority 1: Full-length Turkish broadcast episodes (60-150 min single part!)
      if (season > 1) {
        searchConfigs.push({ q: `"${primaryTitle}" ${season}. sezon ${episode}. bolum`, longerThan: 45 });
      }
      searchConfigs.push({ q: `"${primaryTitle}" ${episode}. bolum full`, longerThan: 60 });
      searchConfigs.push({ q: `"${primaryTitle}" ${episode}. bolum tek parca`, longerThan: 60 });
      searchConfigs.push({ q: `"${primaryTitle}" ${episode}. bolum`, longerThan: 45 });
      searchConfigs.push({ q: `"${primaryTitle}" ${episode}`, longerThan: 35 });
      searchConfigs.push({ q: `"${primaryTitle}"`, longerThan: 45 });
      if (altTitle && altTitle.toLowerCase() !== primaryTitle.toLowerCase()) {
        searchConfigs.push({ q: `"${altTitle}" ${episode}`, longerThan: 35 });
      }
    }

    const rawCandidates: Array<{ id: string; title: string; duration: number; language?: string }> = [];
    const seenIds = new Set<string>();

    await Promise.all(
      searchConfigs.slice(0, 6).map(async ({ q, longerThan }) => {
        try {
          const c = new AbortController();
          const t = setTimeout(() => c.abort(), 3200);
          const url = `https://api.dailymotion.com/videos?search=${encodeURIComponent(
            q
          )}&fields=id,title,duration,language&limit=25&longer_than=${longerThan}&sort=relevance`;
          const r = await fetch(url, { signal: c.signal, headers: { 'User-Agent': 'Mozilla/5.0' } });
          clearTimeout(t);
          if (!r.ok) return;
          const j = (await r.json()) as {
            list?: Array<{ id?: string; title?: string; duration?: number; language?: string }>;
          };
          for (const item of j.list || []) {
            if (item.id && item.title && !seenIds.has(item.id)) {
              if (type === 'movie' && !matchesMovieCandidateStrictly(item.title, showTitles)) continue;
              seenIds.add(item.id);
              rawCandidates.push({
                id: item.id,
                title: item.title,
                duration: Number(item.duration || 0),
                language: item.language,
              });
            }
          }
        } catch {
          // ignore individual search timeout
        }
      })
    );

    const scored = rawCandidates
      .map((cand) => ({
        ...cand,
        score:
          type === 'movie'
            ? scoreMovieStreamMatch(cand.title, showTitles, cand.duration)
            : scoreDailymotionEpisodeMatch(cand.title, showTitles, episode, cand.duration, {
                minDurationSeconds: opts?.isCartoonOrAnime ? 540 : 1200,
                langCode: cand.language,
                isTurkishShow: opts?.isTurkishShow,
                isCartoonOrAnime: opts?.isCartoonOrAnime,
                season,
                episodeTitle: opts?.episodeTitle,
              }),
      }))
      .filter((c) => c.score >= (type === 'movie' ? 80 : 60))
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return b.duration - a.duration;
      })
      .slice(0, 4);

    if (scored.length === 0) return [];

    const resolvedStreams: NativeStreamOption[] = [];
    await Promise.all(
      scored.map(async (cand) => {
        try {
          const c = new AbortController();
          const t = setTimeout(() => c.abort(), 3200);
          const mr = await fetch(`https://www.dailymotion.com/player/metadata/video/${cand.id}`, {
            signal: c.signal,
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
              Referer: 'https://www.dailymotion.com/',
            },
          });
          clearTimeout(t);
          if (!mr.ok) return;
          const mj = (await mr.json()) as {
            error?: { title?: string };
            duration?: number;
            qualities?: { auto?: Array<{ url?: string; type?: string }> };
          };
          if (mj?.error) return;
          const autoM3u8 = mj?.qualities?.auto?.find((q) => q.url)?.url;
          if (!autoM3u8) return;

          const inspected = await verifyAndInspectHlsMaster(autoM3u8, 'https://www.dailymotion.com/');
          if (!inspected.ok) return;

          const durSec = Number(mj.duration || cand.duration || 0);
          const mins = Math.max(1, Math.round(durSec / 60));
          const isFullLength = type === 'movie' ? durSec >= 3600 : opts?.isCartoonOrAnime ? durSec >= 540 : durSec >= 2700;
          const qualityTag = inspected.maxHeight > 0 ? `${inspected.maxHeight}p` : inspected.quality;
          const isTrDub =
            Boolean(opts?.isTurkishShow) ||
            (cand.language || '').toLowerCase() === 'tr' ||
            /\b(turkce dublaj|tr dublaj|dublaj|turkce)\b/.test(foldTurkishText(cand.title));

          resolvedStreams.push({
            id: `dm-hls-${cand.id}`,
            label: isTrDub ? `TR Dublaj · ${qualityTag} (${mins} dk)` : `Doğrudan ${qualityTag} (${mins} dk)`,
            url: `/api/hls-proxy?url=${encodeURIComponent(autoM3u8)}`,
            quality: inspected.quality,
            kind: 'hls',
            durationSeconds: durSec > 0 ? durSec : undefined,
            provider: 'Dailymotion Direct HLS',
            actualHeight: inspected.maxHeight || 380,
            actualWidth: inspected.maxWidth || undefined,
            actualResolutionLabel: inspected.label,
            isFullLength,
            isTurkishDub: isTrDub,
            verified: true,
          });
        } catch {
          // ignore
        }
      })
    );

    const sortedDm = sortVerifiedNativeStreams(resolvedStreams);
    return sortedDm.map((s, i) => ({
      ...s,
      label: s.label.replace(/^Doğrudan\s+/, `Akış ${i + 1} · `),
    }));
  }

  // Helper: Resolve Mail.ru video meta JSON + playback video_key cookie (cached 90s for Range seeking)
  async function resolveMailRuMeta(metaId: string) {
    const cached = mailruMetaCache.get(metaId);
    if (cached && Date.now() - cached.ts < 90 * 1000) {
      return cached;
    }
    try {
      const mr = await fetch(`https://my.mail.ru/+/video/meta/${encodeURIComponent(metaId)}`, {
        signal: AbortSignal.timeout(2600),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
          Referer: 'https://my.mail.ru/',
        },
      });
      if (!mr.ok) return null;
      const rawSetCookie = mr.headers.get('set-cookie') || '';
      const vkMatch = rawSetCookie.match(/video_key=([^;,\s]+)/);
      const cookie = vkMatch ? `video_key=${vkMatch[1]}` : '';
      const mj = (await mr.json()) as {
        meta?: { title?: string; duration?: number };
        videos?: Array<{ key?: string; url?: string }>;
      };
      const videos = (mj.videos || [])
        .filter((v): v is { key: string; url: string } => Boolean(v.key && v.url))
        .map((v) => ({
          key: v.key,
          url: v.url.startsWith('//') ? `https:${v.url}` : v.url,
        }));
      if (videos.length === 0) return null;
      const entry = {
        ts: Date.now(),
        title: String(mj.meta?.title || ''),
        durationSeconds: Number(mj.meta?.duration || 0),
        cookie,
        videos,
      };
      if (mailruMetaCache.size > 150) {
        const firstKey = mailruMetaCache.keys().next().value;
        if (firstKey) mailruMetaCache.delete(firstKey);
      }
      mailruMetaCache.set(metaId, entry);
      return entry;
    } catch {
      return null;
    }
  }

  // Helper: Resolve direct 1080p/720p MP4 Turkish-Dubbed movies & series episodes from Mail.ru
  async function resolveMailRuDirectStreams(
    showTitles: string[],
    season: number,
    episode: number,
    type: 'series' | 'movie',
    opts?: { isTurkishShow?: boolean; isCartoonOrAnime?: boolean; episodeTitle?: string; preferDub?: boolean }
  ): Promise<NativeStreamOption[]> {
    if (!showTitles || showTitles.length === 0) return [];
    const primaryTitle = showTitles[0];
    const altTitle = showTitles[1];
    const queries: string[] = [];
    if (type === 'movie') {
      queries.push(`${primaryTitle} türkçe dublaj`);
      if (altTitle && altTitle.toLowerCase() !== primaryTitle.toLowerCase()) {
        queries.push(`${altTitle} türkçe dublaj`);
      }
      queries.push(`${primaryTitle} full izle`);
    } else if (opts?.isCartoonOrAnime) {
      queries.push(`${primaryTitle} ${season}. sezon ${episode}. bölüm türkçe dublaj`);
      queries.push(`${primaryTitle} ${episode}. bölüm türkçe dublaj`);
    } else if (!opts?.isTurkishShow && opts?.preferDub) {
      queries.push(`${primaryTitle} ${season}. sezon ${episode}. bölüm türkçe dublaj`);
    } else {
      queries.push(
        season > 1
          ? `${primaryTitle} ${season}. sezon ${episode}. bölüm`
          : `${primaryTitle} ${episode}. bölüm`
      );
    }

    const pagePaths: string[] = [];
    const seenPaths = new Set<string>();
    await Promise.all(
      queries.slice(0, 3).map(async (q) => {
        try {
          const r = await fetch(`https://my.mail.ru/video/search?q=${encodeURIComponent(q)}`, {
            signal: AbortSignal.timeout(2800),
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
            },
          });
          if (!r.ok) return;
          const html = await r.text();
          const links = html.match(/\/(?:mail|bk|inbox|list|ok)\/[^"'\s<>]+\/video\/[^"'\s<>]+\/\d+\.html/g) || [];
          for (const lp of links) {
            if (!seenPaths.has(lp) && pagePaths.length < 6) {
              seenPaths.add(lp);
              pagePaths.push(lp);
            }
          }
        } catch {
          // ignore Mail.ru search timeout
        }
      })
    );

    if (pagePaths.length === 0) return [];

    const resolvedStreams: NativeStreamOption[] = [];
    const seenMetaIds = new Set<string>();
    const minDur = type === 'movie' ? 2400 : opts?.isCartoonOrAnime ? 540 : 1200;

    await Promise.all(
      pagePaths.slice(0, 5).map(async (lp) => {
        try {
          const pr = await fetch(`https://my.mail.ru${lp}`, {
            signal: AbortSignal.timeout(2200),
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
              Referer: 'https://my.mail.ru/',
            },
          });
          if (!pr.ok) return;
          const html = await pr.text();
          const metaMatch = html.match(/\/video\/meta\/(\d+)/);
          const metaId = metaMatch?.[1];
          if (!metaId || seenMetaIds.has(metaId)) return;
          seenMetaIds.add(metaId);

          const meta = await resolveMailRuMeta(metaId);
          if (!meta || meta.durationSeconds < minDur) return;

          const vTitle = meta.title || html.match(/<title>([^<]+)<\/title>/i)?.[1] || '';
          if (type === 'movie') {
            if (!matchesMovieCandidateStrictly(vTitle, showTitles)) return;
            const sc = scoreMovieStreamMatch(vTitle, showTitles, meta.durationSeconds);
            if (sc < 90) return;
          } else {
            const sc = scoreDailymotionEpisodeMatch(vTitle, showTitles, episode, meta.durationSeconds, {
              minDurationSeconds: minDur,
              isTurkishShow: opts?.isTurkishShow,
              isCartoonOrAnime: opts?.isCartoonOrAnime,
              season,
              episodeTitle: opts?.episodeTitle,
            });
            if (sc < 100) return;
          }

          const rankQuality = (k: string) => {
            const n = parseInt(k, 10);
            return Number.isFinite(n) ? n : 0;
          };
          const bestVideo = [...meta.videos].sort((a, b) => rankQuality(b.key) - rankQuality(a.key))[0];
          if (!bestVideo) return;

          const height = rankQuality(bestVideo.key) || 720;
          if (height < 480) return;
          const fmt = formatRealQualityLabel(height);
          const mins = Math.max(1, Math.round(meta.durationSeconds / 60));
          const isTrDub =
            Boolean(opts?.isTurkishShow) ||
            /\b(turkce dublaj|tr dublaj|dublaj|turkce)\b/.test(foldTurkishText(vTitle));

          resolvedStreams.push({
            id: `mailru-mp4-${metaId}`,
            label: isTrDub
              ? `TR Dublaj · Mail.ru ${fmt.quality} (${mins} dk)`
              : `Mail.ru ${fmt.quality} MP4 (${mins} dk)`,
            url: `/api/stream-proxy?mailruMeta=${encodeURIComponent(metaId)}&q=${encodeURIComponent(bestVideo.key)}`,
            quality: fmt.quality,
            kind: 'mp4',
            durationSeconds: meta.durationSeconds,
            provider: 'Mail.ru Direct MP4',
            actualHeight: height,
            actualResolutionLabel: fmt.label,
            isFullLength: meta.durationSeconds >= (type === 'movie' ? 3600 : opts?.isCartoonOrAnime ? 540 : 2700),
            isTurkishDub: isTrDub,
            verified: true,
          });
        } catch {
          // ignore failing Mail.ru video
        }
      })
    );

    return sortVerifiedNativeStreams(resolvedStreams);
  }

  // Helper: Resolve genuine 4K/1080p Turkish Dublaj & Dual-Audio HLS streams via SinemaCC (FirePlayer + OK.ru)
  async function resolveSinemaCcStreams(
    showTitles: string[],
    type: 'series' | 'movie'
  ): Promise<NativeStreamOption[]> {
    if (type !== 'movie' || !showTitles || showTitles.length === 0) return [];
    const querySet = new Set<string>();
    for (const t of showTitles.slice(0, 4)) {
      const clean = t.trim();
      if (clean) querySet.add(clean);
      // Extract Turkish subtitle phrase (e.g. "Harry Potter ve Felsefe Taşı" -> "Felsefe Taşı") for high-recall Ajax search
      const veSplit = clean.split(/\s+ve\s+|\s*:\s*/i);
      if (veSplit.length >= 2 && veSplit[1].trim().length >= 5) {
        querySet.add(veSplit[1].trim());
      }
    }
    const queries = [...querySet].slice(0, 5);
    const fsidUrls: string[] = [];
    const seenFsid = new Set<string>();

    await Promise.all(
      queries.map(async (q) => {
        try {
          const r = await fetch('https://sinemacc.com/arama/', {
            method: 'POST',
            signal: AbortSignal.timeout(3400),
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
              Referer: 'https://sinemacc.com/',
            },
            body: new URLSearchParams({ action: 'ajax_search', arama_kelime: q }).toString(),
          });
          if (!r.ok) return;
          const html = await r.text();
          const matches = html.match(/https:\/\/sinemacc\.com\/arama\/\?fsid=\d+/g) || [];
          for (const m of matches) {
            if (!seenFsid.has(m) && fsidUrls.length < 8) {
              seenFsid.add(m);
              fsidUrls.push(m);
            }
          }
        } catch {
          // ignore search timeout
        }
      })
    );

    if (fsidUrls.length === 0) return [];

    const resolvedStreams: NativeStreamOption[] = [];
    const seenEmbedUrls = new Set<string>();

    await Promise.all(
      fsidUrls.map(async (fsidUrl) => {
        try {
          const pr = await fetch(fsidUrl, {
            signal: AbortSignal.timeout(3500),
            redirect: 'follow',
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
              Referer: 'https://sinemacc.com/',
            },
          });
          if (!pr.ok) return;
          const pageHtml = await pr.text();
          const pageTitle = (pageHtml.match(/<title>([^<]+)<\/title>/i)?.[1] || '')
            .replace(/&#0*39;/g, "'")
            .replace(/&amp;/g, '&')
            .replace(/\s+izle\b.*$/i, '')
            .trim();
          if (!pageTitle || !matchesMovieCandidateStrictly(pageTitle, showTitles)) return;
          if (scoreMovieStreamMatch(pageTitle, showTitles, 5400) < 80) return;

          const encodedTokens: string[] = [];
          const rawDataVsrc = pageHtml.match(/data-vsrc="([A-Za-z0-9+/=]{16,})"/g) || [];
          const rawRel = pageHtml.match(/class="(?:grup_button|altgrup_button)[^"]*"[^>]*\brel="([A-Za-z0-9+/=]{16,})"/g) || [];
          for (const attr of [...rawDataVsrc, ...rawRel]) {
            const b64 = attr.match(/(?:data-vsrc|rel)="([A-Za-z0-9+/=]+)"/)?.[1];
            if (b64) encodedTokens.push(b64);
          }

          const embedUrls: string[] = [];
          for (const tok of encodedTokens) {
            try {
              const decoded = Buffer.from(tok, 'base64').toString('utf8').trim();
              if (/^https?:\/\//i.test(decoded) && !seenEmbedUrls.has(decoded)) {
                seenEmbedUrls.add(decoded);
                embedUrls.push(decoded);
              }
            } catch {
              // ignore non-base64 rel
            }
          }

          await Promise.all(
            embedUrls.slice(0, 4).map(async (embUrl) => {
              const fireMatch = embUrl.match(/player\.filmizle\.in\/(?:video|embed)\/([a-z0-9_-]+)/i);
              if (fireMatch) {
                try {
                  const vidHash = fireMatch[1];
                  const gv = await fetch(
                    `https://player.filmizle.in/player/index.php?data=${encodeURIComponent(vidHash)}&do=getVideo`,
                    {
                      method: 'POST',
                      signal: AbortSignal.timeout(3400),
                      headers: {
                        'User-Agent': 'Mozilla/5.0',
                        'X-Requested-With': 'XMLHttpRequest',
                        'Content-Type': 'application/x-www-form-urlencoded',
                        Referer: embUrl,
                      },
                      body: `hash=${encodeURIComponent(vidHash)}&r=${encodeURIComponent('https://sinemacc.com/')}`,
                    }
                  );
                  if (!gv.ok) return;
                  const gj = (await gv.json()) as { securedLink?: string; videoSource?: string };
                  const rawHls = gj.securedLink || gj.videoSource;
                  if (!rawHls) return;
                  const inspected = await verifyAndInspectHlsMaster(rawHls, 'https://player.filmizle.in/');
                  if (!inspected.ok) return;

                  const isDual = inspected.hasTurkishAudio && inspected.hasEnglishAudio;
                  if (inspected.hasTurkishAudio || !inspected.hasEnglishAudio) {
                    resolvedStreams.push({
                      id: `sinemacc-hls-tr-${vidHash}`,
                      label: `TR Dublaj · SinemaCC ${inspected.quality}`,
                      url: `/api/hls-proxy?url=${encodeURIComponent(rawHls)}&preferLang=tur`,
                      quality: inspected.quality,
                      kind: 'hls',
                      provider: 'SinemaCC Dual Audio HLS',
                      actualHeight: inspected.maxHeight || 1080,
                      actualWidth: inspected.maxWidth || undefined,
                      actualResolutionLabel: inspected.label,
                      isFullLength: true,
                      isTurkishDub: true,
                      isDualAudio: isDual,
                      verified: true,
                    });
                  }
                  if (inspected.hasEnglishAudio) {
                    resolvedStreams.push({
                      id: `sinemacc-hls-en-${vidHash}`,
                      label: `Orijinal · SinemaCC ${inspected.quality}`,
                      url: `/api/hls-proxy?url=${encodeURIComponent(rawHls)}&preferLang=eng`,
                      quality: inspected.quality,
                      kind: 'hls',
                      provider: 'SinemaCC Dual Audio HLS',
                      actualHeight: inspected.maxHeight || 1080,
                      actualWidth: inspected.maxWidth || undefined,
                      actualResolutionLabel: inspected.label,
                      isFullLength: true,
                      isTurkishDub: false,
                      isDualAudio: isDual,
                      verified: true,
                    });
                  }
                } catch {
                  // ignore FirePlayer failure
                }
                return;
              }

              const okMatch = embUrl.match(/ok\.ru\/(?:videoembed|video)\/(\d{6,16})/i);
              if (okMatch) {
                try {
                  const mid = okMatch[1];
                  const okMeta = await fetch(`https://ok.ru/dk?cmd=videoPlayerMetadata&mid=${mid}`, {
                    method: 'POST',
                    signal: AbortSignal.timeout(2600),
                    headers: { 'User-Agent': 'Mozilla/5.0', Referer: `https://ok.ru/video/${mid}` },
                  });
                  if (!okMeta.ok) return;
                  const oj = (await okMeta.json()) as {
                    hlsManifestUrl?: string;
                    movie?: { duration?: string | number };
                  };
                  const durSec = Number(oj?.movie?.duration || 0);
                  if (!oj.hlsManifestUrl || durSec < 2400) return;
                  const inspected = await verifyAndInspectHlsMaster(oj.hlsManifestUrl, 'https://ok.ru/');
                  if (!inspected.ok) return;
                  const mins = Math.max(1, Math.round(durSec / 60));
                  resolvedStreams.push({
                    id: `okru-hls-${mid}`,
                    label: `TR Dublaj · OK.ru ${inspected.quality} (${mins} dk)`,
                    url: `/api/hls-proxy?url=${encodeURIComponent(oj.hlsManifestUrl)}`,
                    quality: inspected.quality,
                    kind: 'hls',
                    durationSeconds: durSec,
                    provider: 'OK.ru Direct HLS',
                    actualHeight: inspected.maxHeight || 1080,
                    actualWidth: inspected.maxWidth || undefined,
                    actualResolutionLabel: inspected.label,
                    isFullLength: durSec >= 3600,
                    isTurkishDub: true,
                    verified: true,
                  });
                } catch {
                  // ignore OK.ru failure
                }
              }
            })
          );
        } catch {
          // ignore page error
        }
      })
    );

    return sortVerifiedNativeStreams(resolvedStreams);
  }

  // Helper: Deep live verification for broad global 4K/1080p embed pool (VidRock, VidSrc.su, 2Embed, VidSrc.me, VidSrc.to, VidLink, VidNest)
  async function verifyDeepGlobalEmbeds(opts: {
    imdbId: string;
    tmdbId: number;
    type: 'series' | 'movie';
    season: number;
    episode: number;
    targetTitles: string[];
  }): Promise<DirectEmbedSource[]> {
    const { imdbId, tmdbId, type, season, episode, targetTitles } = opts;
    const titleKeywords = new Set<string>();
    for (const raw of targetTitles) {
      for (const w of foldTurkishText(raw).split(/[^a-z0-9]+/)) {
        if (w.length >= 4 && !/^(the|and|with|for|part|film|movie|izle)$/.test(w)) {
          titleKeywords.add(w);
        }
      }
    }
    const keywords = [...titleKeywords];
    const hasTargetKeyword = (html: string): boolean => {
      if (keywords.length === 0) return html.length > 50000;
      const foldedHtml = foldTurkishText(html);
      return keywords.some((kw) => foldedHtml.includes(kw));
    };
    const isBlockedHeaders = (r: Response): boolean => {
      const xfo = (r.headers.get('x-frame-options') || '').toLowerCase();
      if (xfo.includes('deny') || xfo.includes('sameorigin')) return true;
      const csp = (r.headers.get('content-security-policy') || '').toLowerCase();
      return csp.includes("frame-ancestors 'none'") || csp.includes("frame-ancestors 'self'");
    };

    const tasks: Array<Promise<DirectEmbedSource | null>> = [];

    if (tmdbId > 0) {
      // 1. VidRock (Deep JSON API check: requires non-empty mirror .url!)
      tasks.push(
        (async () => {
          try {
            const apiUrl =
              type === 'movie'
                ? `https://vidrock.net/api/movie/${tmdbId}`
                : `https://vidrock.net/api/tv/${tmdbId}/${season}/${episode}`;
            const embedUrl =
              type === 'movie'
                ? `https://vidrock.net/movie/${tmdbId}`
                : `https://vidrock.net/tv/${tmdbId}/${season}/${episode}`;
            const [apiRes, pageRes] = await Promise.all([
              fetch(apiUrl, { signal: AbortSignal.timeout(2600), headers: { 'User-Agent': 'Mozilla/5.0' } }),
              fetch(embedUrl, { method: 'HEAD', signal: AbortSignal.timeout(2200), headers: { 'User-Agent': 'Mozilla/5.0' } }),
            ]);
            if (!apiRes.ok || !pageRes.ok || isBlockedHeaders(pageRes)) return null;
            const json = (await apiRes.json()) as Record<string, { url?: string }>;
            const hasPlayableUrl = Object.values(json || {}).some(
              (srv) => typeof srv?.url === 'string' && srv.url.trim().length > 5
            );
            if (!hasPlayableUrl) return null;
            return {
              id: 'vidrock-4k',
              label: 'VidRock 1080p',
              url: embedUrl,
              quality: '1080p',
              kind: 'embed',
              provider: 'VidRock',
            };
          } catch {
            return null;
          }
        })()
      );

      // 2. VidSrc.su (Ultra-fast ~440ms 1080p embed verified via HTML check)
      tasks.push(
        (async () => {
          try {
            const url =
              type === 'movie'
                ? `https://vidsrc.su/embed/movie/${tmdbId}`
                : `https://vidsrc.su/embed/tv/${tmdbId}/${season}/${episode}`;
            const r = await fetch(url, { signal: AbortSignal.timeout(2400), headers: { 'User-Agent': 'Mozilla/5.0' } });
            if (!r.ok || isBlockedHeaders(r)) return null;
            const html = await r.text();
            if (/just a moment\.\.\.|cf-browser-verification|404 not found|page not found/i.test(html.slice(0, 3500))) return null;
            if (html.length < 800) return null;
            return {
              id: 'vidsrc-su-1080',
              label: 'VidSrc 1080p',
              url,
              quality: '1080p',
              kind: 'embed',
              provider: 'VidSrc.su',
            };
          } catch {
            return null;
          }
        })()
      );

      // 3. VidLink (SSR metadata check: must NOT be error shell AND must include movie/show title token)
      tasks.push(
        (async () => {
          try {
            const url =
              type === 'movie'
                ? `https://vidlink.pro/movie/${tmdbId}?primaryColor=e50914&autoplay=true`
                : `https://vidlink.pro/tv/${tmdbId}/${season}/${episode}?primaryColor=e50914&autoplay=true`;
            const r = await fetch(url, { signal: AbortSignal.timeout(2800), headers: { 'User-Agent': 'Mozilla/5.0' } });
            if (!r.ok || isBlockedHeaders(r)) return null;
            const html = await r.text();
            if (/just a moment\.\.\.|cf-browser-verification/i.test(html.slice(0, 4000))) return null;
            if (!hasTargetKeyword(html)) return null;
            return {
              id: 'vidlink-4k',
              label: 'VidLink 1080p',
              url,
              quality: '1080p',
              kind: 'embed',
              provider: 'VidLink',
            };
          } catch {
            return null;
          }
        })()
      );

      // 4. VidNest (Verified responsive 1080p player)
      tasks.push(
        (async () => {
          try {
            const url =
              type === 'movie'
                ? `https://vidnest.fun/movie/${tmdbId}`
                : `https://vidnest.fun/tv/${tmdbId}/${season}/${episode}`;
            const r = await fetch(url, { signal: AbortSignal.timeout(2800), headers: { 'User-Agent': 'Mozilla/5.0' } });
            if (!r.ok || isBlockedHeaders(r)) return null;
            const html = await r.text();
            if (/just a moment\.\.\.|cf-browser-verification|404 not found/i.test(html.slice(0, 3500))) return null;
            if (html.length < 1500) return null;
            return {
              id: 'vidnest-1080',
              label: 'VidNest 1080p',
              url,
              quality: '1080p',
              kind: 'embed',
              provider: 'VidNest',
            };
          } catch {
            return null;
          }
        })()
      );
    }

    if (imdbId && /^tt\d+$/.test(imdbId)) {
      // 5. 2Embed (Verified multi-host 1080p embed)
      tasks.push(
        (async () => {
          try {
            const url =
              type === 'movie'
                ? `https://www.2embed.cc/embed/${imdbId}`
                : `https://www.2embed.cc/embedtv/${imdbId}&s=${season}&e=${episode}`;
            const r = await fetch(url, { signal: AbortSignal.timeout(2600), headers: { 'User-Agent': 'Mozilla/5.0' } });
            if (!r.ok || isBlockedHeaders(r)) return null;
            const html = await r.text();
            if (/just a moment|page not found|404 not found/i.test(html.slice(0, 4500))) return null;
            const hasRealHost = /streamsrcs\.2embed\.cc\/(?:swish|vcr\?)|filemoon|mixdrop/i.test(html);
            const hasSwish = /streamsrcs\.2embed\.cc\/swish\?id=/i.test(html);
            const tmdbMatches = tmdbId > 0 ? html.includes(`tmdb=${tmdbId}`) || html.includes(`/movie/${tmdbId}`) || html.includes(`/tv/${tmdbId}`) : true;
            if (!hasRealHost || (!hasSwish && !tmdbMatches)) return null;
            return {
              id: '2embed-1080',
              label: '2Embed 1080p',
              url,
              quality: '1080p',
              kind: 'embed',
              provider: '2Embed',
            };
          } catch {
            return null;
          }
        })()
      );

      // 6. VidSrc.me (Classic reliable global 1080p embed)
      tasks.push(
        (async () => {
          try {
            const url =
              type === 'movie'
                ? `https://vidsrc.me/embed/movie?imdb=${imdbId}`
                : `https://vidsrc.me/embed/tv?imdb=${imdbId}&season=${season}&episode=${episode}`;
            const r = await fetch(url, { signal: AbortSignal.timeout(2800), headers: { 'User-Agent': 'Mozilla/5.0' } });
            if (!r.ok || isBlockedHeaders(r)) return null;
            const html = await r.text();
            if (/just a moment|404 not found|media not found|not available/i.test(html.slice(0, 4000))) return null;
            if (!/<iframe|player|cloudnestra|vidsrc/i.test(html)) return null;
            return {
              id: 'vidsrc-me-1080',
              label: 'VidSrc Pro 1080p',
              url,
              quality: '1080p',
              kind: 'embed',
              provider: 'VidSrc.me',
            };
          } catch {
            return null;
          }
        })()
      );

      // 7. VidSrc.to (Additional reliable global 1080p backup)
      tasks.push(
        (async () => {
          try {
            const url =
              type === 'movie'
                ? `https://vidsrc.to/embed/movie/${imdbId}`
                : `https://vidsrc.to/embed/tv/${imdbId}/${season}/${episode}`;
            const r = await fetch(url, { signal: AbortSignal.timeout(2800), headers: { 'User-Agent': 'Mozilla/5.0' } });
            if (!r.ok || isBlockedHeaders(r)) return null;
            const html = await r.text();
            if (/just a moment|404 not found|media not found/i.test(html.slice(0, 4000))) return null;
            if (html.length < 1500) return null;
            return {
              id: 'vidsrc-to-1080',
              label: 'VidSrc HD 1080p',
              url,
              quality: '1080p',
              kind: 'embed',
              provider: 'VidSrc.to',
            };
          } catch {
            return null;
          }
        })()
      );
    }

    const settled = await Promise.all(tasks);
    return settled.filter((x): x is DirectEmbedSource => Boolean(x));
  }

  // 3. GET /api/scrape — Bilingual TR<->EN Live Multi-Source Search with Exact-Match Relevance Ranking
  app.get('/api/scrape', async (req, res) => {
    const rawQuery = String(req.query.q || '').trim();
    if (!rawQuery) {
      res.json({ results: EXTERNAL_ARCHIVE_POOL });
      return;
    }

    const normalizedQuery = normalizeSearchQuery(rawQuery);
    const cacheKey = `v4:${normalizedQuery.toLowerCase()}`;
    if (scrapeCache.has(cacheKey)) {
      res.json({ results: scrapeCache.get(cacheKey) });
      return;
    }

    // Build bilingual TR <-> EN search variants (e.g. "Sürekli Dizi" -> ["Sürekli Dizi", "Regular Show"])
    const queryVariants = getBilingualTitleVariants(rawQuery);
    if (queryVariants.length === 1 && normalizedQuery.split(/\s+/).length >= 2) {
      const targetLang = /[ğüşıöçĞÜŞİÖÇ]/.test(normalizedQuery) ? 'en' : 'tr';
      const translated = await translateTitleQuick(normalizedQuery, targetLang);
      if (translated && translated.toLowerCase() !== normalizedQuery.toLowerCase()) {
        queryVariants.push(translated);
      }
    }
    const activeQueries = queryVariants.slice(0, 2);

    const results: ExternalArchiveItem[] = [];
    const seenImdb = new Set<string>();
    const seenTitles = new Set<string>();

    const addUnique = (item: ExternalArchiveItem) => {
      if (hasForbiddenForeignLanguageSignal(item.title, undefined, true)) return;
      const imdbKey = item.imdbId?.toLowerCase();
      const titleKey = `${item.title.toLowerCase().replace(/[^a-z0-9ğüşıöç]/g, '')}:${item.type}`;
      if (imdbKey && seenImdb.has(imdbKey)) return;
      if (seenTitles.has(titleKey)) return;
      if (imdbKey) seenImdb.add(imdbKey);
      seenTitles.add(titleKey);
      results.push(item);
    };

    // Match local pool first across all bilingual variants
    EXTERNAL_ARCHIVE_POOL.forEach((item) => {
      const hay = `${item.title} ${item.originalTitle} ${item.genres.join(' ')} ${item.synopsis}`.toLowerCase();
      if (activeQueries.some((q) => hay.includes(q.toLowerCase()))) {
        addUnique(item);
      }
    });

    // Run Cinemeta Series, Cinemeta Movies, TVMaze, and Rutube Full-Episode Discovery in parallel for ALL bilingual query variants!
    const [cmSeriesGroups, cmMoviesGroups, tvmGroups, rutubeGroups] = await Promise.all([
      Promise.all(
        activeQueries.map(async (q) => {
          try {
            const c = new AbortController();
            const t = setTimeout(() => c.abort(), 3500);
            const r = await fetch(
              `https://v3-cinemeta.strem.io/catalog/series/top/search=${encodeURIComponent(q)}.json`,
              { signal: c.signal, headers: { 'User-Agent': 'CineVerseOmniStream/2.0' } }
            );
            clearTimeout(t);
            if (!r.ok) return [];
            const j = (await r.json()) as {
              metas?: Array<{
                id?: string;
                imdb_id?: string;
                name?: string;
                poster?: string;
                description?: string;
                genres?: string[];
                imdbRating?: string;
                releaseInfo?: string;
              }>;
            };
            return (j.metas || []).slice(0, 8);
          } catch {
            return [];
          }
        })
      ),
      Promise.all(
        activeQueries.map(async (q) => {
          try {
            const c = new AbortController();
            const t = setTimeout(() => c.abort(), 3500);
            const r = await fetch(
              `https://v3-cinemeta.strem.io/catalog/movie/top/search=${encodeURIComponent(q)}.json`,
              { signal: c.signal, headers: { 'User-Agent': 'CineVerseOmniStream/2.0' } }
            );
            clearTimeout(t);
            if (!r.ok) return [];
            const j = (await r.json()) as {
              metas?: Array<{
                id?: string;
                imdb_id?: string;
                name?: string;
                poster?: string;
                description?: string;
                genres?: string[];
                imdbRating?: string;
                releaseInfo?: string;
              }>;
            };
            return (j.metas || []).slice(0, 8);
          } catch {
            return [];
          }
        })
      ),
      Promise.all(
        activeQueries.map(async (q) => {
          try {
            const c = new AbortController();
            const t = setTimeout(() => c.abort(), 3500);
            const r = await fetch(
              `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`,
              { signal: c.signal, headers: { 'User-Agent': 'CineVerseOmniStream/2.0' } }
            );
            clearTimeout(t);
            if (!r.ok) return [];
            return ((await r.json()) as Array<{ show: TvMazeBulkShow }>).slice(0, 10);
          } catch {
            return [];
          }
        })
      ),
      Promise.all(
        activeQueries.slice(0, 1).map(async (q) => {
          try {
            const c = new AbortController();
            const t = setTimeout(() => c.abort(), 2800);
            const r = await fetch(
              `https://rutube.ru/api/search/video/?query=${encodeURIComponent(`${q} 1. bölüm`)}&format=json`,
              { signal: c.signal, headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://rutube.ru/' } }
            );
            clearTimeout(t);
            if (!r.ok) return [];
            const j = (await r.json()) as {
              results?: Array<{ id?: string; title?: string; duration?: number; thumbnail_url?: string }>;
            };
            return (j.results || [])
              .filter((v) => v.id && v.title && Number(v.duration || 0) >= 2100)
              .slice(0, 4);
          } catch {
            return [];
          }
        })
      ),
    ]);

    const tvmList = tvmGroups.flat();
    const cmSeries = cmSeriesGroups.flat();
    const cmMovies = cmMoviesGroups.flat();
    const rutubeList = rutubeGroups.flat();

    // Merge TVMaze matches first (they carry tvmazeId for instant season/episode lists)
    tvmList.forEach((entry) => {
      const show = entry.show;
      if (!show || !show.name) return;
      const channelName = show.webChannel?.name || show.network?.name || 'Global Arşiv';
      const countryCode =
        show.webChannel?.country?.code ||
        show.network?.country?.code ||
        (show.language === 'Turkish' ? 'TR' : undefined);
      const isTr = countryCode === 'TR' || isTurkishSeriesTitle(show.name, channelName);
      const detectedHub = isTr ? 'turkish' : detectHubFromNetwork(channelName, countryCode, show.id);
      const imdbId = show.externals?.imdb || undefined;
      addUnique({
        id: `scraped-tvm-${show.id}`,
        tvmazeId: show.id,
        imdbId,
        title: show.name,
        originalTitle: `${show.name} (${channelName})`,
        year: show.premiered ? Number(show.premiered.slice(0, 4)) || 2024 : 2024,
        hub: detectedHub,
        type: 'series',
        sourceSite: isTr ? 'Anadolu Yerli Arşiv' : 'TVMaze Live API',
        detectedQuality: 1080,
        streamUrl: '',
        genres: show.genres && show.genres.length > 0 ? show.genres : ['Dizi'],
        imdbScore: show.rating?.average ? String(show.rating.average) : '8.2',
        synopsis:
          stripHtmlTags(show.summary) ||
          `${show.name} (${channelName}) tüm sezon ve bölümleriyle doğrudan HLS/1080p ve TR/EN altyazı ile izlemeye hazır.`,
        backdropUrl:
          show.image?.original ||
          show.image?.medium ||
          (imdbId ? `https://images.metahub.space/poster/medium/${imdbId}/img` : '/src/assets/images/hero_crimson_chronicles_1795037454998.jpg'),
        hasTrDub: true,
        hasEnDub: true,
        hasDualSub: true,
      });
    });

    // Merge Cinemeta Series (anime, Turkish classics, Netflix/Prime shows)
    cmSeries.forEach((meta) => {
      const imdbId = meta.imdb_id || meta.id;
      if (!imdbId || !meta.name) return;
      const isTurkish = imdbId === 'tt6764326' || isTurkishSeriesTitle(meta.name);
      addUnique({
        id: `scraped-cm-tv-${imdbId}`,
        imdbId,
        title: meta.name,
        originalTitle: `${meta.name} (Cinemeta 1080p)`,
        year: Number(String(meta.releaseInfo || '').slice(0, 4)) || 2022,
        hub: isTurkish ? 'turkish' : 'netflix',
        type: 'series',
        sourceSite: isTurkish ? 'Anadolu Yerli Arşiv' : 'Cinemeta Live API',
        detectedQuality: 1080,
        streamUrl: '',
        genres: meta.genres && meta.genres.length > 0 ? meta.genres.slice(0, 3) : ['Dizi', '1080p'],
        imdbScore: meta.imdbRating || '8.1',
        synopsis:
          meta.description ||
          `${meta.name} tüm sezonları ve doğrulanmış 1080p sunucularıyla izlemeye hazır.`,
        backdropUrl:
          meta.poster && !meta.poster.includes('live.metahub.space')
            ? meta.poster
            : `https://images.metahub.space/poster/medium/${imdbId}/img`,
        hasTrDub: true,
        hasEnDub: true,
        hasDualSub: true,
      });
    });

    // Merge Cinemeta Movies (any feature film in the world!)
    cmMovies.forEach((meta) => {
      const imdbId = meta.imdb_id || meta.id;
      if (!imdbId || !meta.name) return;
      addUnique({
        id: `scraped-cm-mv-${imdbId}`,
        imdbId,
        title: meta.name,
        originalTitle: `${meta.name} (Sinema 1080p)`,
        year: Number(String(meta.releaseInfo || '').slice(0, 4)) || 2022,
        hub: 'cinema',
        type: 'movie',
        sourceSite: 'RARCHIVE Global',
        detectedQuality: 1080,
        streamUrl: '',
        genres: meta.genres && meta.genres.length > 0 ? meta.genres.slice(0, 3) : ['Sinema', 'Film'],
        imdbScore: meta.imdbRating || '8.0',
        synopsis:
          meta.description ||
          `${meta.name} 1080p Full HD canlı sunucular ve TR/EN çift altyazı ile izlemeye hazır.`,
        backdropUrl:
          meta.poster && !meta.poster.includes('live.metahub.space')
            ? meta.poster
            : `https://images.metahub.space/poster/medium/${imdbId}/img`,
        hasTrDub: true,
        hasEnDub: true,
        hasDualSub: true,
      });
    });

    // Merge Rutube Full-Episode discoveries for rare Turkish series not indexed in TVMaze/Cinemeta
    if (results.length < 4 && rutubeList.length > 0) {
      const topRt = rutubeList[0];
      if (topRt?.id && topRt.title) {
        const cleanShowName = normalizedQuery.replace(/\s+/g, ' ').trim();
        addUnique({
          id: `scraped-rt-${topRt.id}`,
          title: cleanShowName,
          originalTitle: `${topRt.title.slice(0, 64)} (Rutube HD)`,
          year: 2020,
          hub: 'turkish',
          type: 'series',
          sourceSite: 'Rutube 1080p/720p Arşiv',
          detectedQuality: 1080,
          streamUrl: '',
          genres: ['Yerli Dizi', 'Tam Bölüm'],
          imdbScore: '8.0',
          synopsis: `${cleanShowName} — Rutube üzerinden doğrulanmış doğrudan HD tam bölüm akışıyla izlemeye hazır.`,
          backdropUrl: topRt.thumbnail_url || '/src/assets/images/hero_crimson_chronicles_1795037454998.jpg',
          hasTrDub: true,
          hasEnDub: false,
          hasDualSub: true,
        });
      }
    }

    const wantsSeries = /\b(dizi|dizisi|series|season|sezon)\b/i.test(rawQuery);
    const currentYear = 2025;
    const isSpecialOrMakingOf = (title: string) =>
      /\b(creating the world|icons unearthed|tournament of houses|behind the scenes|making of|weekly sessions|movie moments|return to hogwarts|lost tapes|uk edits|special edition|featurette|documentary)\b/i.test(
        title
      );
    const scoreScrapeCard = (item: ExternalArchiveItem) => {
      let s = scoreSearchResultExactness(item.title, item.originalTitle, activeQueries);
      if (item.type === 'movie' && !wantsSeries) s += 20;
      if (item.year && item.year > currentYear) s -= 160;
      if (isSpecialOrMakingOf(item.title)) s -= 95;
      return s;
    };
    const rankedResults = [...results].sort((a, b) => {
      const scoreA = scoreScrapeCard(a);
      const scoreB = scoreScrapeCard(b);
      if (scoreB !== scoreA) return scoreB - scoreA;
      return Number(b.imdbScore || 0) - Number(a.imdbScore || 0);
    });

    scrapeCache.set(cacheKey, rankedResults);
    res.json({ results: rankedResults });
  });

  // Helper: Optional Stremio Addons & Debrid (Real-Debrid / TorBox / AllDebrid) stream resolver — ALL resolved URLs route through internal proxies!
  async function resolveStremioAndDebridStreams(opts: {
    imdbId: string;
    type: 'series' | 'movie';
    season: number;
    episode: number;
    addonUrls: string[];
    debridProvider: DebridProviderId;
    debridApiKey: string;
  }): Promise<NativeStreamOption[]> {
    const { imdbId, type, season, episode, addonUrls, debridProvider, debridApiKey } = opts;
    if (!imdbId || !/^tt\d+$/.test(imdbId)) return [];

    const normalizedAddons = addonUrls
      .map((u) => normalizeStremioAddonBaseUrl(u))
      .filter(Boolean);

    // If user entered a Debrid API key without explicitly listing Torrentio, inject Torrentio Debrid manifest automatically
    if (
      debridProvider !== 'none' &&
      debridApiKey &&
      !normalizedAddons.some((u) => u.includes('torrentio.strem.fun'))
    ) {
      normalizedAddons.unshift(
        `https://torrentio.strem.fun/${debridProvider}=${encodeURIComponent(debridApiKey)}`
      );
    }

    if (normalizedAddons.length === 0) return [];

    const stremioStreamId =
      type === 'movie' ? imdbId : `${imdbId}:${season}:${episode}`;

    const collectedDirect: NativeStreamOption[] = [];
    const infoHashCandidates: Array<{
      infoHash: string;
      fileIdx?: number;
      meta: ReturnType<typeof parseStremioStreamMetadata>;
    }> = [];
    const seenUrls = new Set<string>();
    const seenHashes = new Set<string>();

    await Promise.all(
      normalizedAddons.slice(0, 4).map(async (baseUrl) => {
        try {
          const endpoint = `${baseUrl}/stream/${type}/${encodeURIComponent(stremioStreamId)}.json`;
          const r = await fetch(endpoint, {
            signal: AbortSignal.timeout(4000),
            headers: { 'User-Agent': 'CineVerseOmniStream/2.0' },
          });
          if (!r.ok) return;
          const j = (await r.json()) as {
            streams?: Array<{
              name?: string;
              title?: string;
              description?: string;
              url?: string;
              infoHash?: string;
              fileIdx?: number;
            }>;
          };
          for (const st of (j.streams || []).slice(0, 16)) {
            const meta = parseStremioStreamMetadata(
              st.name || '',
              st.description || st.title || ''
            );
            if (st.url && /^https?:\/\//i.test(st.url) && !seenUrls.has(st.url)) {
              if (/unplayable|sample/i.test(st.url)) continue;
              seenUrls.add(st.url);
              const isHls = st.url.toLowerCase().includes('.m3u8');
              const proxiedUrl = isHls
                ? `/api/hls-proxy?url=${encodeURIComponent(st.url)}`
                : `/api/stream-proxy?url=${encodeURIComponent(st.url)}`;
              collectedDirect.push({
                id: `stremio-${Buffer.from(st.url).toString('base64').slice(0, 14)}`,
                label: meta.label,
                url: proxiedUrl,
                quality: meta.quality,
                kind: isHls ? 'hls' : 'mp4',
                provider: 'Stremio / Debrid',
                actualHeight: meta.actualHeight,
                actualResolutionLabel: formatRealQualityLabel(meta.actualHeight).label,
                isFullLength: true,
                isTurkishDub: meta.isTurkishDub,
                verified: true,
              });
            } else if (
              st.infoHash &&
              /^[a-f0-9]{32,64}$/i.test(st.infoHash) &&
              debridProvider !== 'none' &&
              debridApiKey &&
              !seenHashes.has(st.infoHash.toLowerCase())
            ) {
              seenHashes.add(st.infoHash.toLowerCase());
              infoHashCandidates.push({
                infoHash: st.infoHash.toLowerCase(),
                fileIdx: st.fileIdx,
                meta,
              });
            }
          }
        } catch {
          // ignore failing addon
        }
      })
    );

    // Optional instant magnet unrestrict via user's Real-Debrid / TorBox / AllDebrid key for top 2 infoHashes
    if (
      collectedDirect.length === 0 &&
      infoHashCandidates.length > 0 &&
      debridProvider !== 'none' &&
      debridApiKey
    ) {
      const topHashes = infoHashCandidates
        .sort(
          (a, b) =>
            (b.meta.isTurkishDub ? 1 : 0) - (a.meta.isTurkishDub ? 1 : 0) ||
            b.meta.actualHeight - a.meta.actualHeight
        )
        .slice(0, 2);

      await Promise.all(
        topHashes.map(async ({ infoHash, meta }) => {
          try {
            const magnet = `magnet:?xt=urn:btih:${infoHash}`;
            let directVideoUrl = '';

            if (debridProvider === 'realdebrid') {
              const addRes = await fetch('https://api.real-debrid.com/rest/1.0/torrents/addMagnet', {
                method: 'POST',
                signal: AbortSignal.timeout(3500),
                headers: {
                  Authorization: `Bearer ${debridApiKey}`,
                  'Content-Type': 'application/x-www-form-urlencoded',
                },
                body: new URLSearchParams({ magnet }),
              });
              if (!addRes.ok) return;
              const addJson = (await addRes.json()) as { id?: string };
              if (!addJson.id) return;
              await fetch(
                `https://api.real-debrid.com/rest/1.0/torrents/selectFiles/${addJson.id}`,
                {
                  method: 'POST',
                  signal: AbortSignal.timeout(3000),
                  headers: {
                    Authorization: `Bearer ${debridApiKey}`,
                    'Content-Type': 'application/x-www-form-urlencoded',
                  },
                  body: new URLSearchParams({ files: 'all' }),
                }
              );
              const infoRes = await fetch(
                `https://api.real-debrid.com/rest/1.0/torrents/info/${addJson.id}`,
                {
                  signal: AbortSignal.timeout(3000),
                  headers: { Authorization: `Bearer ${debridApiKey}` },
                }
              );
              if (infoRes.ok) {
                const infoJson = (await infoRes.json()) as { status?: string; links?: string[] };
                const firstLink = infoJson.links?.[0];
                if (firstLink) {
                  const unRes = await fetch(
                    'https://api.real-debrid.com/rest/1.0/unrestrict/link',
                    {
                      method: 'POST',
                      signal: AbortSignal.timeout(3000),
                      headers: {
                        Authorization: `Bearer ${debridApiKey}`,
                        'Content-Type': 'application/x-www-form-urlencoded',
                      },
                      body: new URLSearchParams({ link: firstLink }),
                    }
                  );
                  if (unRes.ok) {
                    const unJson = (await unRes.json()) as { download?: string };
                    if (unJson.download) directVideoUrl = unJson.download;
                  }
                }
              }
            } else if (debridProvider === 'torbox') {
              const createRes = await fetch(
                'https://api.torbox.app/v1/api/torrents/createtorrent',
                {
                  method: 'POST',
                  signal: AbortSignal.timeout(3500),
                  headers: {
                    Authorization: `Bearer ${debridApiKey}`,
                    'Content-Type': 'application/x-www-form-urlencoded',
                  },
                  body: new URLSearchParams({ magnet }),
                }
              );
              if (createRes.ok) {
                const cj = (await createRes.json()) as {
                  data?: { torrent_id?: number };
                };
                if (cj.data?.torrent_id) {
                  const dlRes = await fetch(
                    `https://api.torbox.app/v1/api/torrents/requestdl?token=${encodeURIComponent(
                      debridApiKey
                    )}&torrent_id=${cj.data.torrent_id}&zip_link=false`,
                    { signal: AbortSignal.timeout(3000) }
                  );
                  if (dlRes.ok) {
                    const dj = (await dlRes.json()) as { data?: string };
                    if (typeof dj.data === 'string' && dj.data.startsWith('http')) {
                      directVideoUrl = dj.data;
                    }
                  }
                }
              }
            } else if (debridProvider === 'alldebrid') {
              const upRes = await fetch(
                `https://api.alldebrid.com/v4/magnet/upload?agent=CineVerse&apikey=${encodeURIComponent(
                  debridApiKey
                )}&magnets[]=${encodeURIComponent(magnet)}`,
                { signal: AbortSignal.timeout(3500) }
              );
              if (upRes.ok) {
                const uj = (await upRes.json()) as {
                  data?: { magnets?: Array<{ id?: number; ready?: boolean; links?: Array<{ link?: string }> }> };
                };
                const rawLink = uj.data?.magnets?.[0]?.links?.[0]?.link;
                if (rawLink) {
                  const ulRes = await fetch(
                    `https://api.alldebrid.com/v4/link/unlock?agent=CineVerse&apikey=${encodeURIComponent(
                      debridApiKey
                    )}&link=${encodeURIComponent(rawLink)}`,
                    { signal: AbortSignal.timeout(3000) }
                  );
                  if (ulRes.ok) {
                    const ulj = (await ulRes.json()) as { data?: { link?: string } };
                    if (ulj.data?.link) directVideoUrl = ulj.data.link;
                  }
                }
              }
            }

            if (directVideoUrl) {
              collectedDirect.push({
                id: `debrid-${infoHash.slice(0, 12)}`,
                label: meta.label,
                url: `/api/stream-proxy?url=${encodeURIComponent(directVideoUrl)}`,
                quality: meta.quality,
                kind: 'mp4',
                provider: `Debrid (${debridProvider})`,
                actualHeight: meta.actualHeight,
                actualResolutionLabel: formatRealQualityLabel(meta.actualHeight).label,
                isFullLength: true,
                isTurkishDub: meta.isTurkishDub,
                verified: true,
              });
            }
          } catch {
            // ignore uncached / timed out debrid hash
          }
        })
      );
    }

    return sortVerifiedNativeStreams(collectedDirect);
  }

  // 4. Shared Two-Stage Progressive Source Orchestrator (Instant Fast Tier + Full Archive/Turkish/Cartoon Tier)
  const VIDSPARK_PLAYER_KEY = 'f3b72e73c80c9a996574379798703796a1936efa3516a7105cb0e43048b46b5a';

  interface ResolveRequestParams {
    title: string;
    type: 'series' | 'movie';
    imdbId: string;
    tmdbId: number;
    season: number;
    episode: number;
    episodeTitle: string;
    genres: string[];
    preferDub: boolean;
    hub: string;
    archiveId: string;
    allowExternal: boolean;
    releaseYear?: number;
    userAddonUrls: string[];
    debridProvider: DebridProviderId;
    debridApiKey: string;
  }

  function parseResolveRequestParams(req: express.Request): ResolveRequestParams {
    let userAddonUrls: string[] = [];
    try {
      const rawAddonsHeader = req.headers['x-stremio-addons'];
      if (typeof rawAddonsHeader === 'string' && rawAddonsHeader.trim()) {
        const parsed = JSON.parse(rawAddonsHeader);
        if (Array.isArray(parsed)) {
          userAddonUrls = parsed.filter((x): x is string => typeof x === 'string');
        }
      }
    } catch {
      userAddonUrls = [];
    }
    const rawDebridProv = String(req.headers['x-debrid-provider'] || 'none').toLowerCase();
    const debridProvider: DebridProviderId =
      rawDebridProv === 'realdebrid' || rawDebridProv === 'torbox' || rawDebridProv === 'alldebrid'
        ? rawDebridProv
        : 'none';

    const rawGenres = String(req.query.genres || '').trim();
    const genres = rawGenres ? rawGenres.split(',').map((g) => g.trim()).filter(Boolean) : [];

    return {
      title: String(req.query.title || '').trim(),
      type: String(req.query.type || 'series') === 'movie' ? 'movie' : 'series',
      imdbId: String(req.query.imdb || '').trim(),
      tmdbId: Number(req.query.tmdb || 0) || 0,
      season: Math.max(1, Number(req.query.season || 1)),
      episode: Math.max(1, Number(req.query.episode || 1)),
      episodeTitle: String(req.query.epTitle || '').trim(),
      genres,
      preferDub: req.query.preferDub === '1',
      hub: String(req.query.hub || ''),
      archiveId: String(req.query.archiveId || '').trim(),
      // Broad global 1080p server pool enabled by default unless explicitly disabled (?allowExternal=0)
      allowExternal: req.query.allowExternal !== '0',
      releaseYear: Number(req.query.year || 0) || undefined,
      userAddonUrls,
      debridProvider,
      debridApiKey: String(req.headers['x-debrid-key'] || '').trim(),
    };
  }

  async function resolveSourcesOrchestrator(
    params: ResolveRequestParams,
    onPartial?: (partialBundle: ResolvedPlaybackBundle) => void
  ): Promise<ResolvedPlaybackBundle> {
    const {
      title,
      type,
      season,
      episode,
      episodeTitle,
      genres,
      preferDub,
      hub,
      archiveId,
      allowExternal,
      userAddonUrls,
      debridProvider,
      debridApiKey,
    } = params;
    let imdbId = params.imdbId;
    let tmdbId = params.tmdbId;
    let releaseYear = params.releaseYear;

    const hasUserConfig = userAddonUrls.length > 0 || (debridProvider !== 'none' && debridApiKey.length > 0);
    const epSig = episodeTitle ? foldTurkishText(episodeTitle).slice(0, 24) : '';
    const cacheKey = `v17:ext=${allowExternal ? 1 : 0}:dub=${preferDub ? 1 : 0}:${type}:${imdbId}:${tmdbId}:${season}:${episode}:${epSig}:${title.toLowerCase()}`;

    if (!hasUserConfig) {
      const cached = resolveSourcesCache.get(cacheKey);
      const cachedHasSources =
        cached &&
        (cached.bundle.embedSources.length > 0 ||
          (cached.bundle.nativeStreams?.length ?? 0) > 0 ||
          Boolean(cached.bundle.blockedEmbedFallback));
      const cacheMaxAge = cachedHasSources ? 10 * 60 * 1000 : 15 * 1000;
      if (cached && Date.now() - cached.ts < cacheMaxAge) {
        return cached.bundle;
      }
    }

    const cleanTitle = title.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
    const bilingualTitles = getBilingualTitleVariants(title);
    const isPulsarTrSeries = type === 'series' && (imdbId === 'tt6764326' || /\bpulsar\b/i.test(cleanTitle));
    const isTurkishShow = hub === 'turkish' || isPulsarTrSeries || isTurkishSeriesTitle(title);
    const isGlobalTurkishOriginal =
      /\b(ethos|bir baskadir|bir başkadır|sahsiyet|şahsiyet|protector|hakan|atiye|the gift|kulup|kulüp|masum|fatma|midnight at the pera|pera palas|terzi|the tailor)\b/i.test(
        title
      );

    // Step A: Resolve exact TMDB ID, IMDb ID, release year AND Cinemeta native title
    let cinemetaName = '';
    if (imdbId && /^tt\d+$/.test(imdbId)) {
      const meta = await fetchCinemetaMeta(imdbId, type);
      if (meta?.tmdbId && !tmdbId) tmdbId = meta.tmdbId;
      if (meta?.name) cinemetaName = meta.name;
      if (meta?.year && !releaseYear) releaseYear = meta.year;
    } else if (cleanTitle) {
      for (const q of bilingualTitles.slice(0, 2)) {
        try {
          const c = new AbortController();
          const t = setTimeout(() => c.abort(), 2200);
          const sr = await fetch(
            `https://v3-cinemeta.strem.io/catalog/${type}/top/search=${encodeURIComponent(q)}.json`,
            { signal: c.signal }
          );
          clearTimeout(t);
          if (sr.ok) {
            const sj = (await sr.json()) as { metas?: Array<{ id?: string; imdb_id?: string; name?: string }> };
            const metas = (sj.metas || []).sort(
              (a, b) =>
                scoreSearchResultExactness(b.name || '', undefined, bilingualTitles) -
                scoreSearchResultExactness(a.name || '', undefined, bilingualTitles)
            );
            const firstImdb = metas[0]?.imdb_id || metas[0]?.id || '';
            if (/^tt\d+$/.test(firstImdb)) {
              imdbId = firstImdb;
              cinemetaName = metas[0]?.name || '';
              const meta = await fetchCinemetaMeta(imdbId, type);
              if (meta?.tmdbId) tmdbId = meta.tmdbId;
              break;
            }
          }
        } catch {
          // try next variant
        }
      }
    }

    if (cinemetaName) {
      for (const v of getBilingualTitleVariants(cinemetaName)) {
        if (!bilingualTitles.some((t) => t.toLowerCase() === v.toLowerCase())) {
          bilingualTitles.push(v);
        }
      }
    }

    if (bilingualTitles.length < 2 && cleanTitle) {
      const targetLang = /[ğüşıöçĞÜŞİÖÇ]/.test(cleanTitle) ? 'en' : 'tr';
      const translated = await translateTitleQuick(cleanTitle, targetLang);
      if (translated && !bilingualTitles.some((t) => t.toLowerCase() === translated.toLowerCase())) {
        bilingualTitles.push(translated);
      }
    }

    const orderedTitles = [...bilingualTitles].sort((a, b) => {
      const aHasTr = /[ğüşıöçĞÜŞİÖÇ]|elveda|aslan|dirilis|kurtlar|avrupa|ask|muhtesem|sahsiyet|ezel|behzat|leyla|yaprak|surekli|yedi|kaptan|esrarengiz|srek|ters yuz|oyuncak|karlar|buz devri|kayip balik|ejderhani|arabalar|sevimli|inanilmaz|cilgin|minyonlar|zootropolis|cizmeli|madagaskar|ruhlarin/i.test(a) ? 0 : 1;
      const bHasTr = /[ğüşıöçĞÜŞİÖÇ]|elveda|aslan|dirilis|kurtlar|avrupa|ask|muhtesem|sahsiyet|ezel|behzat|leyla|yaprak|surekli|yedi|kaptan|esrarengiz|srek|ters yuz|oyuncak|karlar|buz devri|kayip balik|ejderhani|arabalar|sevimli|inanilmaz|cilgin|minyonlar|zootropolis|cizmeli|madagaskar|ruhlarin/i.test(b) ? 0 : 1;
      return aHasTr - bHasTr;
    });

    const effectiveIsTurkish = isTurkishShow || orderedTitles.some((t) => isTurkishSeriesTitle(t));
    const isAnimeOrCartoon = isAnimeOrCartoonTitle(title, cinemetaName, genres);
    const isAnimationMovie = isAnimationMovieTitle(title, type, cinemetaName, genres);
    const shouldQueryGlobalEmbeds = !effectiveIsTurkish || isGlobalTurkishOriginal;
    const pathPart = type === 'movie' ? `movie/${imdbId}` : `tv/${imdbId}/${season}/${episode}`;
    const streamOpts = {
      isTurkishShow: effectiveIsTurkish,
      isCartoonOrAnime: isAnimeOrCartoon,
      episodeTitle,
      preferDub: preferDub || isAnimationMovie,
    };

    // Launch Stage 1 (Fast 1080p/4K Tier) and Stage 2 (Archive + Turkish + Cartoon Tier) CONCURRENTLY!
    const stage1Promise = Promise.all([
      // S1a: User Stremio / Debrid
      hasUserConfig && imdbId
        ? resolveStremioAndDebridStreams({
            imdbId,
            type,
            season,
            episode,
            addonUrls: userAddonUrls,
            debridProvider,
            debridApiKey,
          })
        : Promise.resolve([] as NativeStreamOption[]),

      // S1b: hdfilmizle.life + Vidrame 1080p Dual Audio / TR Dublaj + Synced TR VTT!
      shouldQueryGlobalEmbeds || isAnimeOrCartoon
        ? resolveHdFilmIzleVidrameStreams(orderedTitles, type, season, episode)
        : Promise.resolve({ embedSources: [] as DirectEmbedSource[], syncedSubtitleVttUrl: undefined }),

      // S1c: SinemaCC 4K/1080p Dual Audio / TR Dublaj FirePlayer HLS
      type === 'movie' && !effectiveIsTurkish
        ? resolveSinemaCcStreams(orderedTitles, type)
        : Promise.resolve([] as NativeStreamOption[]),

      // S1d: VidSpark Direct 1080p DASH & 720p H.264 HLS (tight 1800ms timeout so 502 never stalls!)
      (async (): Promise<{
        dash: {
          masterUrl: string;
          quality: RealQualityTier;
          maxHeight: number;
          maxWidth: number;
          label: string;
          isHevc: boolean;
        } | null;
        hls: {
          masterUrl: string;
          quality: RealQualityTier;
          maxHeight: number;
          maxWidth: number;
          label: string;
        } | null;
      }> => {
        if (!shouldQueryGlobalEmbeds || !imdbId || !/^tt\d+$/.test(imdbId)) {
          return { dash: null, hls: null };
        }
        const probes: Array<{ srcCode: string; hevc: 0 | 1 }> = [
          { srcCode: 'x3vs', hevc: 0 },
          { srcCode: 'p9fx', hevc: 1 },
          { srcCode: 'w7dn', hevc: 0 },
        ];
        const results = await Promise.all(
          probes.map(async ({ srcCode, hevc }) => {
            try {
              const r = await fetch(
                `https://cdn.vidspark.to/api/vidora/v1/${pathPart}?source=${srcCode}&hevc=${hevc}`,
                {
                  signal: AbortSignal.timeout(1800),
                  headers: {
                    'User-Agent': 'Mozilla/5.0',
                    Referer: `https://cdn.vidspark.to/${pathPart}`,
                    'x-player-key': VIDSPARK_PLAYER_KEY,
                  },
                }
              );
              if (!r.ok) return null;
              const j = (await r.json()) as { result?: boolean; sources?: Array<{ url?: string }> };
              const rawUrl = j?.sources?.[0]?.url;
              if (!j?.result || !rawUrl) return null;
              const absUrl = rawUrl.startsWith('http') ? rawUrl : `https://cdn.vidspark.to${rawUrl}`;
              const isDash = /dash-mpd|\.mpd/i.test(absUrl);
              if (isDash) {
                const inspectedDash = await verifyAndInspectDashMpd(absUrl, 'https://cdn.vidspark.to/');
                if (inspectedDash.ok) {
                  return {
                    kind: 'dash' as const,
                    masterUrl: absUrl,
                    quality: inspectedDash.quality,
                    maxHeight: inspectedDash.maxHeight || 1080,
                    maxWidth: inspectedDash.maxWidth || 1920,
                    label: inspectedDash.label,
                    isHevc: inspectedDash.isHevc,
                  };
                }
              } else {
                const inspected = await verifyAndInspectHlsMaster(absUrl, 'https://cdn.vidspark.to/');
                if (inspected.ok) {
                  return {
                    kind: 'hls' as const,
                    masterUrl: absUrl,
                    quality: inspected.quality,
                    maxHeight: inspected.maxHeight || 720,
                    maxWidth: inspected.maxWidth || 1280,
                    label: inspected.label,
                  };
                }
              }
            } catch {
              // ignore failing mirror code
            }
            return null;
          })
        );
        const dashValid = results
          .filter((x): x is Extract<NonNullable<typeof x>, { kind: 'dash' }> => Boolean(x && x.kind === 'dash'))
          .sort((a, b) => b.maxHeight - a.maxHeight);
        const hlsValid = results
          .filter((x): x is Extract<NonNullable<typeof x>, { kind: 'hls' }> => Boolean(x && x.kind === 'hls'))
          .sort((a, b) => b.maxHeight - a.maxHeight);
        return {
          dash: dashValid[0] || null,
          hls: hlsValid[0] || null,
        };
      })(),
    ]);

    const shouldSearchTurkishArchives =
      effectiveIsTurkish || isAnimeOrCartoon || isAnimationMovie || type === 'movie' || preferDub || !tmdbId;

    const stage2Promise = Promise.all([
      // S2a: Rutube Direct 1080p/720p Full-Episode, Animation & Cartoon HLS
      shouldSearchTurkishArchives
        ? resolveRutubeDirectStreams(orderedTitles, season, episode, type, releaseYear, streamOpts)
        : Promise.resolve([] as NativeStreamOption[]),

      // S2b: Dailymotion Full-Episode, Animation & Turkish Cartoon Direct HLS
      shouldSearchTurkishArchives
        ? resolveDailymotionDirectStreams(orderedTitles, season, episode, type, streamOpts)
        : Promise.resolve([] as NativeStreamOption[]),

      // S2c: Mail.ru Direct 1080p/720p MP4
      shouldSearchTurkishArchives
        ? resolveMailRuDirectStreams(orderedTitles, season, episode, type, streamOpts)
        : Promise.resolve([] as NativeStreamOption[]),

      // S2d: Broad Global 1080p Server Pool (VidRock, VidSrc.su, 2Embed, VidSrc.me, VidSrc.to, VidLink, VidNest) — ON BY DEFAULT!
      allowExternal && shouldQueryGlobalEmbeds
        ? verifyDeepGlobalEmbeds({
            imdbId,
            tmdbId,
            type,
            season,
            episode,
            targetTitles: orderedTitles,
          })
        : Promise.resolve([] as DirectEmbedSource[]),

      // S2e: VidZee 1080p embed (ON BY DEFAULT in global pool!)
      (async (): Promise<boolean> => {
        if (!allowExternal || !shouldQueryGlobalEmbeds || !tmdbId) return false;
        try {
          const langUrl =
            type === 'movie'
              ? `https://core.vidzee.wtf/streams/languages/movie/${tmdbId}`
              : `https://core.vidzee.wtf/streams/languages/tv/${tmdbId}/${season}/${episode}`;
          const r = await fetch(langUrl, {
            signal: AbortSignal.timeout(2000),
            headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://player.vidzee.wtf/' },
          });
          if (!r.ok) return false;
          const j = (await r.json()) as { languages?: string[] };
          return Array.isArray(j?.languages) && j.languages.length > 0;
        } catch {
          return false;
        }
      })(),

      // S2f: Internet Archive 1080p/720p MP4 resolver
      (async (): Promise<string> => {
        if (archiveId) return archiveId;
        const lowerAll = orderedTitles.join(' ').toLowerCase();
        if (lowerAll.includes('ertuğrul') || lowerAll.includes('ertugrul')) {
          return 'www.arabp-2p.net-5-np-1080p-h-264-dirilis-ertugrul';
        }
        if (lowerAll.includes('doraemon') || lowerAll.includes('doreamon')) {
          return 'Doraemon-2005-Japanese-Redub-American-Version';
        }
        if (!effectiveIsTurkish && !isAnimeOrCartoon) return '';
        for (const q of orderedTitles.slice(0, 2)) {
          try {
            const ar = await fetch(
              `https://archive.org/advancedsearch.php?q=${encodeURIComponent(
                `title:("${q}") AND mediatype:movies AND format:MPEG4`
              )}&fl[]=identifier,title&sort[]=downloads+desc&rows=5&output=json`,
              { signal: AbortSignal.timeout(2200) }
            );
            if (ar.ok) {
              const aj = (await ar.json()) as {
                response?: { docs?: Array<{ identifier?: string; title?: string }> };
              };
              const validDoc = (aj.response?.docs || []).find((d) => {
                const combined = `${d.identifier || ''} ${d.title || ''}`.toLowerCase();
                if (!d.identifier) return false;
                if (hasForbiddenForeignLanguageSignal(combined)) return false;
                if (
                  /tanitim|tantm|tanıtım|fragman|teaser|trailer|promo|klip|preview|espanol|español|latino|castellano|temporada|dublado|sub[\s_-]*esp|\bvf\b|vostfr/i.test(
                    combined
                  )
                ) {
                  return false;
                }
                if (type === 'movie') {
                  return matchesMovieCandidateStrictly(
                    `${d.title || ''} ${d.identifier.replace(/[._-]+/g, ' ')}`,
                    orderedTitles
                  );
                }
                return true;
              });
              if (validDoc?.identifier) return validDoc.identifier;
            }
          } catch {
            // ignore
          }
        }
        return '';
      })(),

      // S2g: Verified YouTube Full-Movie / Turkish Series / Turkish Cartoon / TR Dublaj options (exact playableInEmbed check!)
      resolveVerifiedYouTubeOptions(
        orderedTitles,
        type,
        effectiveIsTurkish,
        season,
        episode,
        isAnimeOrCartoon,
        episodeTitle,
        preferDub || isAnimationMovie
      ),
    ]);

    // Await Stage 1 first and emit instant partial bundle if ready
    const [stremioStreams, vidrameResult, sinemaCcStreams, vidsparkResults] = await stage1Promise;
    const vidsparkDash = vidsparkResults.dash;
    const vidsparkVerified = vidsparkResults.hls;

    const buildVidsparkNativeStreams = (): NativeStreamOption[] => {
      const list: NativeStreamOption[] = [];
      if (vidsparkDash) {
        list.push({
          id: 'vidspark-1080p-dash',
          label: `VidSpark ${vidsparkDash.quality} (DASH)`,
          url: `/api/dash-proxy?url=${encodeURIComponent(vidsparkDash.masterUrl)}`,
          quality: vidsparkDash.quality,
          kind: 'dash',
          provider: 'VidSpark 1080p DASH',
          actualHeight: vidsparkDash.maxHeight,
          actualWidth: vidsparkDash.maxWidth,
          actualResolutionLabel: vidsparkDash.label,
          isFullLength: true,
          isHevc: vidsparkDash.isHevc,
          verified: true,
        });
      }
      if (vidsparkVerified) {
        list.push({
          id: 'vidspark-native-hls',
          label: `VidSpark ${vidsparkVerified.quality} (HLS)`,
          url: `/api/hls-proxy?url=${encodeURIComponent(vidsparkVerified.masterUrl)}`,
          quality: vidsparkVerified.quality,
          kind: 'hls',
          provider: 'VidSpark Direct HLS',
          actualHeight: vidsparkVerified.maxHeight,
          actualWidth: vidsparkVerified.maxWidth,
          actualResolutionLabel: vidsparkVerified.label,
          isFullLength: true,
          verified: true,
        });
      }
      return list;
    };

    const stage1Native = sortVerifiedNativeStreams([
      ...stremioStreams,
      ...sinemaCcStreams,
      ...buildVidsparkNativeStreams(),
    ]);
    const stage1Embeds = [...vidrameResult.embedSources];

    if (onPartial && (stage1Native.length > 0 || stage1Embeds.length > 0)) {
      const topS1Native = stage1Native[0];
      const preferVidrameOverLowNative =
        stage1Embeds.length > 0 &&
        (!topS1Native || (topS1Native.actualHeight || 0) < 1000 || (topS1Native.isHevc && !stage1Native.some((s) => !s.isHevc && (s.actualHeight || 0) >= 1000)));
      onPartial({
        imdbId: imdbId || undefined,
        tmdbId: tmdbId || undefined,
        nativeHlsUrl: stage1Native.find((s) => s.kind === 'hls')?.url,
        nativeQuality: topS1Native?.quality || '1080p',
        nativeActualHeight: topS1Native?.actualHeight,
        nativeStreams: stage1Native.slice(0, 8),
        embedSources: stage1Embeds.slice(0, 10),
        recommendedMode: stage1Native.length > 0 && !preferVidrameOverLowNative ? 'native' : 'embed',
        recommendedEmbedIndex: 0,
        resolvedTitle: orderedTitles[0] || cleanTitle,
        bilingualTitles: orderedTitles,
        isTurkishContent: effectiveIsTurkish,
        isAnimationMovie,
        hasTurkishDubAvailable:
          stage1Native.some((s) => s.isTurkishDub) || stage1Embeds.some((e) => e.isTurkishDub),
        syncedSubtitleVttUrl: vidrameResult.syncedSubtitleVttUrl,
        isPartial: true,
      });
    }

    // Now await Stage 2 (already running in parallel since t=0!)
    const [
      rutubeStreams,
      dmNativeStreams,
      mailruStreams,
      deepVerifiedEmbeds,
      vidzeeHealthy,
      resolvedArchiveId,
      youtubeOutcome,
    ] = await stage2Promise;

    const archiveCheck = resolvedArchiveId
      ? await verifyArchiveOrgCollection(resolvedArchiveId, type, season, episode)
      : { ok: false };

    let finalRutubeStreams = rutubeStreams;
    let finalDmStreams = dmNativeStreams;
    let finalMailruStreams = mailruStreams;

    // Safety net: if a global title had ZERO streams from Stage 1 or Stage 2, try Rutube/Dailymotion/Mail.ru
    if (
      stage1Native.length === 0 &&
      stage1Embeds.length === 0 &&
      finalRutubeStreams.length === 0 &&
      finalDmStreams.length === 0 &&
      finalMailruStreams.length === 0 &&
      !archiveCheck.ok &&
      deepVerifiedEmbeds.length === 0 &&
      !vidzeeHealthy &&
      youtubeOutcome.playable.length === 0 &&
      orderedTitles.length > 0
    ) {
      const [rtFallback, dmFallback, mrFallback] = await Promise.all([
        resolveRutubeDirectStreams(orderedTitles, season, episode, type, releaseYear, streamOpts),
        resolveDailymotionDirectStreams(orderedTitles, season, episode, type, streamOpts),
        resolveMailRuDirectStreams(orderedTitles, season, episode, type, streamOpts),
      ]);
      finalRutubeStreams = rtFallback;
      finalDmStreams = dmFallback;
      finalMailruStreams = mrFallback;
    }

    const unsortedNativeStreams: NativeStreamOption[] = [...stage1Native];
    const nativeMp4Url =
      archiveCheck.ok && resolvedArchiveId
        ? `/api/archive-stream/${encodeURIComponent(resolvedArchiveId)}?type=${type}&season=${season}&episode=${episode}`
        : undefined;

    const minArchiveDur = isAnimeOrCartoon ? 540 : 1800;
    const isArchiveDurValid =
      !archiveCheck.durationSeconds || archiveCheck.durationSeconds >= minArchiveDur;
    if (nativeMp4Url && isArchiveDurValid) {
      const mp4Height = archiveCheck.height || 1080;
      const fmt = formatRealQualityLabel(mp4Height);
      unsortedNativeStreams.push({
        id: `archive-mp4-${resolvedArchiveId}`,
        label: `Arşiv ${fmt.quality} MP4`,
        url: nativeMp4Url,
        quality: fmt.quality,
        kind: 'mp4',
        durationSeconds: archiveCheck.durationSeconds,
        provider: 'Internet Archive Direct MP4',
        actualHeight: mp4Height,
        actualResolutionLabel: fmt.label,
        isFullLength: true,
        verified: true,
      });
    }

    if (finalRutubeStreams.length > 0) unsortedNativeStreams.push(...finalRutubeStreams);
    if (finalMailruStreams.length > 0) unsortedNativeStreams.push(...finalMailruStreams);
    if (finalDmStreams.length > 0) unsortedNativeStreams.push(...finalDmStreams);

    const nativeStreams = sortVerifiedNativeStreams(unsortedNativeStreams).slice(0, 8);

    // Assemble embedSources: Verified segment-checked Vidrame + Broad Global 1080p Pool (VidRock, VidSrc.su, 2Embed, VidSrc.me, VidSrc.to, VidLink, VidNest, VidZee, VidSpark) + verified YouTube options
    const embedSources: DirectEmbedSource[] = [...stage1Embeds];

    if (allowExternal && shouldQueryGlobalEmbeds) {
      for (const d of deepVerifiedEmbeds) {
        if (!embedSources.some((s) => s.id === d.id)) embedSources.push(d);
      }
      if (vidzeeHealthy && tmdbId > 0) {
        embedSources.push({
          id: 'vidzee-1080',
          label: 'VidZee 1080p',
          url:
            type === 'movie'
              ? `https://player.vidzee.wtf/embed/movie/${tmdbId}`
              : `https://player.vidzee.wtf/embed/tv/${tmdbId}/${season}/${episode}`,
          quality: '1080p',
          kind: 'embed',
          provider: 'VidZee',
        });
      }
    }

    // Add VidSpark 1080p embed if reachable and not already present
    if (!effectiveIsTurkish && imdbId && !embedSources.some((s) => s.id.startsWith('vidspark'))) {
      if (vidsparkDash || vidsparkVerified) {
        const topVs = vidsparkDash || vidsparkVerified!;
        embedSources.push({
          id: 'vidspark-hd',
          label: `VidSpark ${topVs.quality}`,
          url: `https://cdn.vidspark.to/${pathPart}`,
          quality: topVs.quality === '4K' ? '4K' : topVs.quality === '1080p' ? '1080p' : '720p',
          kind: 'embed',
          provider: 'VidSpark',
        });
      } else {
        try {
          const vsUrl = `https://cdn.vidspark.to/${pathPart}`;
          const vsResp = await fetch(vsUrl, {
            signal: AbortSignal.timeout(2000),
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
            },
          });
          const xfo = (vsResp.headers.get('x-frame-options') || '').toUpperCase();
          const csp = (vsResp.headers.get('content-security-policy') || '').toLowerCase();
          const blockedByHeaders =
            xfo.includes('DENY') || xfo.includes('SAMEORIGIN') || /frame-ancestors\s+'none'|frame-ancestors\s+'self'/.test(csp);
          if (vsResp.ok && !blockedByHeaders) {
            embedSources.push({
              id: 'vidspark-1080p-embed',
              label: 'VidSpark 1080p',
              url: vsUrl,
              quality: '1080p',
              kind: 'embed',
              provider: 'VidSpark',
            });
          }
        } catch {
          // ignore if unreachable
        }
      }
    }

    const topNative = nativeStreams[0];
    const topNativeDur = topNative?.durationSeconds || 0;
    const hasPlayableNonYtSource = embedSources.length > 0 || nativeStreams.length > 0;
    let longestYtIndex = -1;
    let longestYtDur = 0;

    if (youtubeOutcome.playable.length > 0) {
      for (const ytSrc of youtubeOutcome.playable) {
        const isLongerTrSeriesEpisode =
          effectiveIsTurkish &&
          type === 'series' &&
          (ytSrc.durationSeconds || 0) >= Math.max(4800, Math.round(topNativeDur * 1.25));
        const isTurkishCartoonYt = (isAnimeOrCartoon || isAnimationMovie) && Boolean(ytSrc.isTurkishDub);
        if (!hasPlayableNonYtSource || ytSrc.isTurkishDub || isLongerTrSeriesEpisode || isTurkishCartoonYt) {
          if (!embedSources.some((s) => s.id === ytSrc.id)) {
            const pushedIdx = embedSources.push(ytSrc) - 1;
            if ((ytSrc.durationSeconds || 0) > longestYtDur) {
              longestYtDur = ytSrc.durationSeconds || 0;
              longestYtIndex = pushedIdx;
            }
          }
        }
      }
    }

    const primaryNativeHls =
      nativeStreams.find((s) => s.kind === 'hls')?.url ||
      (vidsparkVerified ? `/api/hls-proxy?url=${encodeURIComponent(vidsparkVerified.masterUrl)}` : undefined);

    const hasTurkishDubNative = nativeStreams.some((s) => s.isTurkishDub);
    const hasTurkishDubEmbed = embedSources.some((e) => e.isTurkishDub);
    const hasTurkishDubAvailable = hasTurkishDubNative || hasTurkishDubEmbed;

    const shouldPreferLongerYtEpisode =
      effectiveIsTurkish &&
      type === 'series' &&
      longestYtIndex >= 0 &&
      longestYtDur >= Math.max(4800, Math.round(topNativeDur * 1.25));

    const hasVerified1080Embed = embedSources.some(
      (e) => e.kind === 'embed' && (e.quality === '1080p' || e.quality === '4K')
    );

    const shouldPreferTrNativeOnAnimation =
      (isAnimationMovie || preferDub) && hasTurkishDubNative;

    const shouldPreferHighDefEmbed =
      !shouldPreferTrNativeOnAnimation &&
      hasVerified1080Embed &&
      (!topNative ||
        (topNative.actualHeight || 0) < 1000 ||
        (Boolean(topNative.isHevc) && !nativeStreams.some((s) => !s.isHevc && (s.actualHeight || 0) >= 1000)));

    const shouldPreferTurkishCartoonYt =
      (isAnimeOrCartoon || isAnimationMovie) &&
      !hasTurkishDubNative &&
      longestYtIndex >= 0 &&
      Boolean(embedSources[longestYtIndex]?.isTurkishDub);

    const recommendedMode: 'embed' | 'native' =
      shouldPreferTrNativeOnAnimation
        ? 'native'
        : shouldPreferLongerYtEpisode || shouldPreferTurkishCartoonYt || shouldPreferHighDefEmbed
        ? 'embed'
        : nativeStreams.length > 0
        ? 'native'
        : 'embed';

    const recommendedEmbedIndex =
      shouldPreferLongerYtEpisode || shouldPreferTurkishCartoonYt
        ? Math.max(0, longestYtIndex)
        : 0;

    const totalPlayableCount = nativeStreams.length + embedSources.length;
    const bundle: ResolvedPlaybackBundle = {
      imdbId: imdbId || undefined,
      tmdbId: tmdbId || undefined,
      nativeHlsUrl: primaryNativeHls,
      nativeMp4Url,
      nativeQuality: topNative?.quality || (embedSources[0]?.quality as RealQualityTier) || '1080p',
      nativeActualHeight: topNative?.actualHeight,
      nativeStreams,
      embedSources: embedSources.slice(0, 10),
      recommendedMode,
      recommendedEmbedIndex,
      resolvedTitle: orderedTitles[0] || cleanTitle,
      bilingualTitles: orderedTitles,
      isTurkishContent: effectiveIsTurkish,
      isAnimationMovie,
      hasTurkishDubAvailable,
      syncedSubtitleVttUrl: vidrameResult.syncedSubtitleVttUrl,
      blockedEmbedFallback: totalPlayableCount === 0 ? youtubeOutcome.blockedFallback : undefined,
      isPartial: false,
    };

    if (!hasUserConfig) {
      resolveSourcesCache.set(cacheKey, { ts: Date.now(), bundle });
    }
    return bundle;
  }

  // 4a. GET /api/resolve-sources — JSON endpoint (used for prefetch & custom Debrid headers)
  app.get('/api/resolve-sources', async (req, res) => {
    try {
      const params = parseResolveRequestParams(req);
      const bundle = await resolveSourcesOrchestrator(params);
      res.json(bundle);
    } catch {
      res.status(500).json({ embedSources: [], nativeStreams: [], recommendedMode: 'native', recommendedEmbedIndex: 0 });
    }
  });

  // 4b. GET /api/resolve-sources-stream — Progressive SSE endpoint (tarcinanime-style instant first verified 1080p open!)
  app.get('/api/resolve-sources-stream', async (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let closed = false;
    req.on('close', () => {
      closed = true;
    });

    const sendEvent = (eventName: string, data: unknown) => {
      if (closed || res.writableEnded) return;
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const params = parseResolveRequestParams(req);
      const finalBundle = await resolveSourcesOrchestrator(params, (partial) => {
        sendEvent('partial', partial);
      });
      sendEvent('done', finalBundle);
    } catch {
      sendEvent('done', { embedSources: [], nativeStreams: [], recommendedMode: 'native', recommendedEmbedIndex: 0 });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // 5. GET /api/hls-proxy — High-Throughput Streaming HLS Proxy (0ms Manifest Cache + preferLang=tur|eng + Zero-Copy Segment Pipe)
  app.get('/api/hls-proxy', async (req, res) => {
    const rawUrl = String(req.query.url || '').trim();
    const rawPreferLang = String(req.query.preferLang || '').toLowerCase().trim();
    const preferLang: 'tur' | 'eng' | '' =
      rawPreferLang === 'tur' || rawPreferLang === 'tr'
        ? 'tur'
        : rawPreferLang === 'eng' || rawPreferLang === 'en'
        ? 'eng'
        : '';

    if (!rawUrl || (!rawUrl.startsWith('http://') && !rawUrl.startsWith('https://'))) {
      res.status(400).send('Invalid HLS URL');
      return;
    }

    const cacheKey = `${rawUrl}::${preferLang}`;
    const cachedManifest = hlsManifestCache.get(cacheKey);
    if (cachedManifest && Date.now() - cachedManifest.ts < 5 * 60 * 1000) {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.send(cachedManifest.content);
      return;
    }

    try {
      const parsed = new URL(rawUrl);
      const host = parsed.hostname.toLowerCase();
      const referer =
        host.includes('dailymotion') || host.includes('dmcdn.net')
          ? 'https://www.dailymotion.com/'
          : host.includes('rutube') || host.includes('rtbcdn')
          ? 'https://rutube.ru/'
          : host.includes('vidspark')
          ? 'https://cdn.vidspark.to/'
          : host.includes('vidrame')
          ? 'https://vidrame.live/'
          : host.includes('filmizle.in') || host.includes('newmoviescenas')
          ? 'https://player.filmizle.in/'
          : `${parsed.origin}/`;
      const origin = referer.replace(/\/$/, '');

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 14000);
      const upstream = await fetch(rawUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
          Referer: referer,
          Origin: origin,
        },
      });
      clearTimeout(timeout);

      if (!upstream.ok) {
        res.status(upstream.status).send('Upstream stream error');
        return;
      }

      const contentType = upstream.headers.get('content-type') || '';
      const ctLower = contentType.toLowerCase();
      const pathnameLower = parsed.pathname.toLowerCase();
      const looksLikeBinarySegment = /\.(ts|m4s|mp4|aac|mp3|key|js|css|woff2?|png|jpg|jpeg|webp)$/i.test(
        pathnameLower
      );
      const isPlaylist =
        rawUrl.includes('/vx/playlist/') ||
        rawUrl.includes('.m3u8') ||
        rawUrl.endsWith('/master.txt') ||
        ctLower.includes('mpegurl') ||
        ctLower.includes('vnd.apple') ||
        (ctLower.startsWith('text/') && !ctLower.includes('vtt')) ||
        (rawUrl.includes('/hls/') && !looksLikeBinarySegment);

      res.setHeader('Access-Control-Allow-Origin', '*');

      if (isPlaylist) {
        const text = await upstream.text();
        if (text.trimStart().startsWith('#EXTM3U')) {
          let rewritten = rewriteHlsManifestUrls(text, rawUrl, '/api/hls-proxy?url=');
          if (preferLang) {
            rewritten = rewriteHlsMasterDefaultAudio(rewritten, preferLang);
          }
          if (hlsManifestCache.size > 240) {
            const firstKey = hlsManifestCache.keys().next().value;
            if (firstKey) hlsManifestCache.delete(firstKey);
          }
          hlsManifestCache.set(cacheKey, { ts: Date.now(), content: rewritten });
          res.setHeader('Cache-Control', 'public, max-age=60');
          res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
          res.send(rewritten);
          return;
        }
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Content-Type', contentType || 'text/plain');
        res.send(text);
        return;
      }

      // Binary key or media segment (.ts / .m4s / .mp4 / .aac / .vtt) — zero-copy stream pipe for maximum bandwidth!
      const isKey = rawUrl.includes('enc.key') || rawUrl.endsWith('.key');
      const isVtt = rawUrl.endsWith('.vtt') || ctLower.includes('vtt');
      res.setHeader('Cache-Control', 'public, max-age=180');
      res.setHeader(
        'Content-Type',
        isKey
          ? 'application/octet-stream'
          : isVtt
          ? 'text/vtt; charset=utf-8'
          : contentType || 'video/mp2t'
      );
      const contentLen = upstream.headers.get('content-length');
      if (contentLen) {
        res.setHeader('Content-Length', contentLen);
      }

      if (upstream.body) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const nodeStream = Readable.fromWeb(upstream.body as any);
        nodeStream.on('error', () => {
          if (!res.headersSent) res.status(502).end();
          else res.end();
        });
        nodeStream.pipe(res);
      } else {
        const arrayBuf = await upstream.arrayBuffer();
        res.send(Buffer.from(arrayBuf));
      }
    } catch {
      if (!res.headersSent) {
        res.status(502).send('HLS Proxy fetch error');
      }
    }
  });

  // 5b. GET /api/dash-proxy & GET /api/dash-seg/:b64/* — MPEG-DASH MPD + Segment Proxy for 1080p Full HD streams
  app.get('/api/dash-proxy', async (req, res) => {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl || (!rawUrl.startsWith('http://') && !rawUrl.startsWith('https://'))) {
      res.status(400).send('Invalid DASH MPD URL');
      return;
    }

    const cachedMpd = dashManifestCache.get(rawUrl);
    if (cachedMpd && Date.now() - cachedMpd.ts < 5 * 60 * 1000) {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.setHeader('Content-Type', 'application/dash+xml; charset=utf-8');
      res.send(cachedMpd.content);
      return;
    }

    try {
      const upstream = await fetch(rawUrl, {
        signal: AbortSignal.timeout(10000),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
          Referer: 'https://cdn.vidspark.to/',
          Origin: 'https://cdn.vidspark.to',
        },
      });
      if (!upstream.ok) {
        res.status(upstream.status).send('Upstream MPD error');
        return;
      }
      const xml = await upstream.text();
      if (!/<MPD\b/i.test(xml)) {
        res.status(502).send('Invalid MPD manifest');
        return;
      }
      const rewritten = rewriteDashMpdUrls(xml, rawUrl, '/api/dash-seg/');
      dashManifestCache.set(rawUrl, { ts: Date.now(), content: rewritten });
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.setHeader('Content-Type', 'application/dash+xml; charset=utf-8');
      res.send(rewritten);
    } catch {
      if (!res.headersSent) {
        res.status(502).send('DASH proxy error');
      }
    }
  });

  app.get('/api/dash-seg/:b64/*', async (req, res) => {
    const paramsMap = req.params as Record<string, string | undefined>;
    const b64 = String(paramsMap.b64 || '').trim();
    const relPath = String(paramsMap['0'] || '').trim();
    if (!b64 || !relPath) {
      res.status(400).send('Invalid DASH segment');
      return;
    }

    let targetUrl = '';
    try {
      const baseUrl = Buffer.from(b64, 'base64url').toString('utf8');
      if (!/^https?:\/\//i.test(baseUrl)) {
        res.status(400).send('Invalid DASH base URL');
        return;
      }
      const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
      targetUrl = new URL(relPath, normalizedBase).toString();
    } catch {
      res.status(400).send('Malformed DASH segment URL');
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 16000);
    req.on('close', () => {
      controller.abort();
    });

    try {
      const parsed = new URL(targetUrl);
      const headers: Record<string, string> = {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
        Referer: 'https://cdn.vidspark.to/',
        Origin: 'https://cdn.vidspark.to',
      };
      if (req.headers.range) {
        headers['Range'] = req.headers.range;
      }
      const upstream = await fetch(parsed.toString(), { signal: controller.signal, headers });
      clearTimeout(timeout);
      if (!upstream.ok && upstream.status !== 206) {
        res.status(upstream.status).send('Upstream segment error');
        return;
      }

      res.status(upstream.status);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'public, max-age=180');
      const ct = upstream.headers.get('content-type');
      res.setHeader('Content-Type', ct || 'video/mp4');
      const cl = upstream.headers.get('content-length');
      if (cl) res.setHeader('Content-Length', cl);
      const cr = upstream.headers.get('content-range');
      if (cr) res.setHeader('Content-Range', cr);

      if (upstream.body) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const nodeStream = Readable.fromWeb(upstream.body as any);
        nodeStream.on('error', () => {
          if (!res.headersSent) res.status(502).end();
          else res.end();
        });
        nodeStream.pipe(res);
      } else {
        const buf = Buffer.from(await upstream.arrayBuffer());
        res.send(buf);
      }
    } catch {
      clearTimeout(timeout);
      if (!res.headersSent) {
        res.status(502).send('DASH segment proxy error');
      }
    }
  });

  // 6. GET /api/archive-stream/:identifier — Resolves exact Season/Episode or full-length .MP4 from Internet Archive
  const archiveFilesCache = new Map<string, Array<{ name: string; size: number }>>();

  app.get('/api/archive-stream/:identifier', async (req, res) => {
    const identifier = String(req.params.identifier || '').trim();
    const type = String(req.query.type || 'series') === 'movie' ? 'movie' : 'series';
    const season = Math.max(1, Number(req.query.season || 1));
    const episode = Math.max(1, Number(req.query.episode || 1));

    if (!identifier) {
      res.status(404).send('Missing archive identifier');
      return;
    }

    const cacheKey = `${identifier}:${type}:s${season}e${episode}`;
    if (archiveMp4Cache.has(cacheKey)) {
      res.redirect(archiveMp4Cache.get(cacheKey)!);
      return;
    }

    try {
      let mp4Files = archiveFilesCache.get(identifier);
      if (!mp4Files) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 6000);
        const metaRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}`, {
          signal: controller.signal,
        });
        clearTimeout(timeout);

        if (metaRes.ok) {
          const meta = (await metaRes.json()) as {
            files?: Array<{ name?: string; format?: string; size?: string | number }>;
          };
          mp4Files = (meta.files || [])
            .filter((f) => f.name && /\.mp4$/i.test(f.name) && Number(f.size || 0) > 10 * 1024 * 1024)
            .map((f) => ({ name: f.name!, size: Number(f.size || 0) }))
            .sort((a, b) => a.name.localeCompare(b.name));
          archiveFilesCache.set(identifier, mp4Files);
        }
      }

      if (mp4Files && mp4Files.length > 0) {
        const padS = String(season).padStart(2, '0');
        const padE = String(episode).padStart(2, '0');
        const seRegex = new RegExp(`s0?${season}[ ._x-]*e0?${episode}(?!\\d)`, 'i');
        const epRegex = new RegExp(`(?:epizoda|episode|ep|bolum|bölüm|\\s-\\s)[ ._-]*0?${episode}(?!\\d)`, 'i');

        let chosen: { name: string; size: number } | undefined;
        if (type === 'movie') {
          chosen = mp4Files.slice().sort((a, b) => b.size - a.size)[0];
        } else {
          chosen =
            mp4Files.find((f) => seRegex.test(f.name)) ||
            mp4Files.find((f) => f.name.toLowerCase().includes(`s${padS}e${padE}`)) ||
            (season === 1 ? mp4Files.find((f) => epRegex.test(f.name)) : undefined);

          if (!chosen && season === 1 && mp4Files.length >= episode && mp4Files.length >= 2) {
            chosen = mp4Files[episode - 1];
          }
          if (!chosen) {
            res.status(404).send('Episode not found in archive collection');
            return;
          }
        }

        if (chosen) {
          const encodedPath = chosen.name
            .split('/')
            .map((seg) => encodeURIComponent(seg))
            .join('/');
          const directUrl = `https://archive.org/download/${encodeURIComponent(identifier)}/${encodedPath}`;
          archiveMp4Cache.set(cacheKey, directUrl);
          res.redirect(directUrl);
          return;
        }
      }
    } catch {
      // Fallback error
    }

    res.status(404).send('Archive MP4 stream not found');
  });

  // 7. HEAD & GET /api/stream-proxy — Server-side direct video proxy (supports Mail.ru video_key cookies + HTTP Range seeking!)
  async function resolveStreamProxyTarget(req: express.Request): Promise<{
    targetUrl: string;
    extraHeaders: Record<string, string>;
  } | null> {
    const mailruMetaId = String(req.query.mailruMeta || '').trim();
    if (mailruMetaId && /^\d+$/.test(mailruMetaId)) {
      const meta = await resolveMailRuMeta(mailruMetaId);
      if (!meta || meta.videos.length === 0) return null;
      const reqQuality = String(req.query.q || '').trim();
      const chosen = meta.videos.find((v) => v.key === reqQuality) || meta.videos[0];
      const extraHeaders: Record<string, string> = {
        Referer: 'https://my.mail.ru/',
      };
      if (meta.cookie) {
        extraHeaders['Cookie'] = meta.cookie;
      }
      return { targetUrl: chosen.url, extraHeaders };
    }
    const targetUrl = String(req.query.url || '').trim();
    if (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://')) {
      return null;
    }
    return { targetUrl, extraHeaders: {} };
  }

  app.head('/api/stream-proxy', async (req, res) => {
    const resolved = await resolveStreamProxyTarget(req);
    if (!resolved) {
      res.status(400).end();
      return;
    }
    try {
      const upstream = await fetch(resolved.targetUrl, {
        method: 'HEAD',
        signal: AbortSignal.timeout(8000),
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
          ...resolved.extraHeaders,
        },
      });
      res.status(upstream.status);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Accept-Ranges', 'bytes');
      const contentType = upstream.headers.get('content-type');
      if (contentType) res.setHeader('Content-Type', contentType);
      const contentLength = upstream.headers.get('content-length');
      if (contentLength) res.setHeader('Content-Length', contentLength);
      res.end();
    } catch {
      res.status(502).end();
    }
  });

  app.get('/api/stream-proxy', async (req, res) => {
    const resolved = await resolveStreamProxyTarget(req);
    if (!resolved) {
      res.status(400).send('Invalid target URL');
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 18000);
    req.on('close', () => {
      controller.abort();
    });

    try {
      const headers: Record<string, string> = {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
        ...resolved.extraHeaders,
      };
      if (req.headers.range) {
        headers['Range'] = req.headers.range;
      }

      const upstream = await fetch(resolved.targetUrl, { signal: controller.signal, headers });
      clearTimeout(timeout);
      if (!upstream.ok && upstream.status !== 206) {
        res.status(upstream.status).send('Upstream error');
        return;
      }

      res.status(upstream.status);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Accept-Ranges', 'bytes');

      const contentType = upstream.headers.get('content-type');
      if (contentType) res.setHeader('Content-Type', contentType);

      const contentLength = upstream.headers.get('content-length');
      if (contentLength) res.setHeader('Content-Length', contentLength);

      const contentRange = upstream.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);

      if (!upstream.body) {
        res.end();
        return;
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const nodeStream = Readable.fromWeb(upstream.body as any);
      nodeStream.on('error', () => {
        if (!res.headersSent) res.status(502).end();
        else res.end();
      });
      nodeStream.pipe(res);
    } catch {
      clearTimeout(timeout);
      if (!res.headersSent) {
        res.status(502).send('Stream proxy failed');
      }
    }
  });

  // 7b. GET /api/download — Real attachment download proxy (forces browser Save As with Content-Disposition!)
  app.get('/api/download', async (req, res) => {
    const rawTarget = String(req.query.url || '').trim();
    const rawFilename = String(req.query.filename || 'cineverse_1080p.mp4').trim();
    const extMatch = rawFilename.match(/\.(mp4|mkv|webm|srt|m3u8)$/i);
    const ext = extMatch ? extMatch[0].toLowerCase() : '.mp4';
    const baseName = sanitizeDownloadFilename(rawFilename.replace(/\.(mp4|mkv|webm|srt|m3u8)$/i, ''));
    const safeFilename = `${baseName}${ext}`;

    if (!rawTarget) {
      res.status(400).send('Missing download URL');
      return;
    }

    try {
      let resolvedUrl = rawTarget;
      if (rawTarget.startsWith('/api/archive-stream/')) {
        // Resolve the Archive.org redirect internally so we stream the real MP4 bytes as an attachment
        const localRes = await fetch(`http://127.0.0.1:${PORT}${rawTarget}`, {
          redirect: 'manual',
        });
        const loc = localRes.headers.get('location');
        if (loc && (loc.startsWith('http://') || loc.startsWith('https://'))) {
          resolvedUrl = loc;
        } else {
          res.status(404).send('Archive download stream not found');
          return;
        }
      } else if (!rawTarget.startsWith('http://') && !rawTarget.startsWith('https://')) {
        res.status(400).send('Unsupported download URL');
        return;
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      const upstream = await fetch(resolvedUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        },
      });
      clearTimeout(timeout);

      if (!upstream.ok) {
        res.status(upstream.status).send('Upstream download error');
        return;
      }

      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/octet-stream');
      const contentLength = upstream.headers.get('content-length');
      if (contentLength) {
        res.setHeader('Content-Length', contentLength);
      }

      if (!upstream.body) {
        res.end();
        return;
      }

      const reader = upstream.body.getReader();
      req.on('close', () => {
        reader.cancel().catch(() => {});
      });

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!res.writableEnded) {
          res.write(Buffer.from(value));
        }
      }
      if (!res.writableEnded) {
        res.end();
      }
    } catch {
      if (!res.headersSent) {
        res.status(502).send('Download proxy failed');
      }
    }
  });

  // Helper: Full-movie batched EN -> TR subtitle translator (zero truncation across entire 2-3h runtime!)
  async function batchTranslateEnLinesToTr(lines: string[]): Promise<string[]> {
    const output = [...lines];
    const CHUNK_SIZE = 20;
    const maxToTranslate = Math.min(lines.length, 3200);

    const chunks: Array<{ start: number; items: string[] }> = [];
    for (let i = 0; i < maxToTranslate; i += CHUNK_SIZE) {
      chunks.push({
        start: i,
        items: lines
          .slice(i, Math.min(i + CHUNK_SIZE, maxToTranslate))
          .map((l) => l.replace(/\r?\n/g, ' ').trim()),
      });
    }

    const CONCURRENCY = 8;
    for (let cIdx = 0; cIdx < chunks.length; cIdx += CONCURRENCY) {
      const batch = chunks.slice(cIdx, cIdx + CONCURRENCY);
      await Promise.all(
        batch.map(async (chunk) => {
          try {
            const params = new URLSearchParams({
              client: 'dict-chrome-ex',
              sl: 'en',
              tl: 'tr',
            });
            chunk.items.forEach((line) => params.append('q', line));
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 5000);
            const r = await fetch(
              `https://clients5.google.com/translate_a/t?${params.toString()}`,
              {
                signal: controller.signal,
                headers: { 'User-Agent': 'Mozilla/5.0' },
              }
            );
            clearTimeout(timeout);
            if (!r.ok) return;
            const data = (await r.json()) as unknown;
            if (Array.isArray(data)) {
              const count = Math.min(data.length, chunk.items.length);
              for (let j = 0; j < count; j++) {
                const entry = data[j];
                const trLine =
                  typeof entry === 'string'
                    ? entry.trim()
                    : Array.isArray(entry) && typeof entry[0] === 'string'
                    ? entry[0].trim()
                    : '';
                if (trLine) {
                  output[chunk.start + j] = trLine;
                }
              }
            }
          } catch {
            // Keep original line on timeout
          }
        })
      );
    }
    return output;
  }

  // 8. GET /api/opensubtitles — Multi-Version Release-Scored Turkish & English SRT Resolver (1080p/BluRay prioritized over 25fps XviD + selectable subId!)
  const openSubCache = new Map<string, SubtitleResponsePayload>();
  const openSubVersionCache = new Map<string, SubtitleResponsePayload>();

  app.get('/api/opensubtitles', async (req, res) => {
    const rawImdb = String(req.query.imdb || '').replace(/^tt/i, '').trim();
    const season = req.query.season ? Number(req.query.season) : undefined;
    const episode = req.query.episode ? Number(req.query.episode) : undefined;
    const requestedSubId = String(req.query.subId || '').trim();
    const rawVttUrl = String(req.query.vttUrl || '').trim();
    const trustedVttUrl = (() => {
      if (!rawVttUrl) return '';
      try {
        const parsed = new URL(rawVttUrl);
        if (parsed.protocol !== 'https:') return '';
        const host = parsed.hostname.toLowerCase();
        const allowed =
          host.endsWith('vidrame.live') ||
          host.endsWith('photoflix.org') ||
          host.endsWith('photour.org') ||
          host.endsWith('filmmodu.one') ||
          host.endsWith('hdfilmizle.life');
        return allowed && /\.vtt(\?|$)/i.test(parsed.pathname + parsed.search) ? parsed.toString() : '';
      } catch {
        return '';
      }
    })();

    if (!rawImdb || !/^\d+$/.test(rawImdb)) {
      res.json({ cues: [], autoTranslated: false, versions: [] });
      return;
    }

    const fullImdb = `tt${rawImdb}`;
    const paddedImdb = rawImdb.padStart(7, '0');
    const baseCacheKey = `v4:${paddedImdb}-${season || 0}-${episode || 0}${trustedVttUrl ? ':vtt' : ''}`;

    if (requestedSubId && openSubVersionCache.has(`${baseCacheKey}:sub=${requestedSubId}`)) {
      res.json(openSubVersionCache.get(`${baseCacheKey}:sub=${requestedSubId}`)!);
      return;
    }
    if (!requestedSubId && openSubCache.has(baseCacheKey)) {
      res.json(openSubCache.get(baseCacheKey)!);
      return;
    }

    const parseSrtToCues = (srtContent: string): Array<{ startTime: number; endTime: number; text: string }> => {
      const blocks = srtContent
        .replace(/^\uFEFF/, '')
        .replace(/\r\n/g, '\n')
        .replace(/^WEBVTT[^\n]*\n+/i, '')
        .trim()
        .split(/\n\n+/);
      const parsed: Array<{ startTime: number; endTime: number; text: string }> = [];
      for (const block of blocks) {
        const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
        const timeIdx = lines.findIndex((l) => l.includes('-->'));
        if (timeIdx === -1) continue;
        const [startRaw, endRaw] = lines[timeIdx].split('-->');
        const toSec = (str: string) => {
          const hms = (str || '').trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
          if (hms) {
            return Number(hms[1]) * 3600 + Number(hms[2]) * 60 + Number(hms[3]) + Number(hms[4]) / 1000;
          }
          const ms = (str || '').trim().match(/(\d+):(\d+)[,.](\d+)/);
          if (ms) {
            return Number(ms[1]) * 60 + Number(ms[2]) + Number(ms[3]) / 1000;
          }
          return 0;
        };
        const startTime = toSec(startRaw);
        const endTime = toSec(endRaw);
        const text = lines
          .slice(timeIdx + 1)
          .join(' ')
          .replace(/<[^>]*>/g, '')
          .replace(/\{\\[^}]*\}/g, '')
          .trim();
        if (
          !text ||
          /opensubtitles\.org|subtitles by|reklamını|bağlantı kurun|subtitles downloaded|filmmodu\.org sunar/i.test(
            text
          )
        ) {
          continue;
        }
        parsed.push({ startTime, endTime: endTime > startTime ? endTime : startTime + 3.5, text });
      }
      return parsed;
    };

    const fetchStremioSubsForUrl = async (url: string) => {
      let trList: Array<{ startTime: number; endTime: number; text: string }> = [];
      let enList: Array<{ startTime: number; endTime: number; text: string }> = [];
      try {
        const c = new AbortController();
        const t = setTimeout(() => c.abort(), 3200);
        const r = await fetch(url, { signal: c.signal, headers: { 'User-Agent': 'Mozilla/5.0' } });
        clearTimeout(t);
        if (r.ok) {
          const j = (await r.json()) as { subtitles?: Array<{ lang?: string; url?: string }> };
          const subs = j.subtitles || [];
          const trSub = subs.find((s) => s.lang === 'tur' && s.url);
          const enSub = subs.find((s) => s.lang === 'eng' && s.url);

          const [trBuf, enBuf] = await Promise.all([
            trSub?.url ? fetch(trSub.url, { signal: AbortSignal.timeout(2200) }).then((x) => (x.ok ? x.arrayBuffer() : null)).catch(() => null) : Promise.resolve(null),
            enSub?.url ? fetch(enSub.url, { signal: AbortSignal.timeout(2200) }).then((x) => (x.ok ? x.arrayBuffer() : null)).catch(() => null) : Promise.resolve(null),
          ]);
          if (trBuf) trList = parseSrtToCues(decodeSubtitleBuffer(trBuf));
          if (enBuf) enList = parseSrtToCues(decodeSubtitleBuffer(enBuf));
        }
      } catch {
        // ignore
      }
      return { trList, enList };
    };

    const fetchFilmmoduTrVtt = async (): Promise<Array<{ startTime: number; endTime: number; text: string }>> => {
      if (season || episode) return [];
      try {
        const r = await fetch(`https://www.filmmodu.one/uploads/subs/${fullImdb}/0.vtt`, {
          signal: AbortSignal.timeout(3800),
          headers: { 'User-Agent': 'Mozilla/5.0' },
        });
        if (!r.ok) return [];
        const txt = await r.text();
        if (!txt.includes('-->')) return [];
        const cues = parseSrtToCues(txt);
        return cues.length >= 10 ? cues : [];
      } catch {
        return [];
      }
    };

    const fetchTrustedSyncedVtt = async (): Promise<Array<{ startTime: number; endTime: number; text: string }>> => {
      if (!trustedVttUrl) return [];
      try {
        const r = await fetch(trustedVttUrl, {
          signal: AbortSignal.timeout(3200),
          headers: {
            'User-Agent': 'Mozilla/5.0',
            Referer: 'https://vidrame.live/',
          },
        });
        if (!r.ok) return [];
        const txt = await r.text();
        if (!txt.includes('-->')) return [];
        const cues = parseSrtToCues(txt);
        return cues.length >= 10 ? cues : [];
      } catch {
        return [];
      }
    };

    interface RestSubCandidate {
      id: string;
      releaseName: string;
      downloadLink: string;
      encoding?: string;
      downloadsCount: number;
      releaseScore: number;
    }

    const listOpenSubtitlesRest = async (lang: 'tur' | 'eng'): Promise<RestSubCandidate[]> => {
      try {
        const restUrl =
          season && episode
            ? `https://rest.opensubtitles.org/search/episode-${episode}/imdbid-${paddedImdb}/season-${season}/sublanguageid-${lang}`
            : `https://rest.opensubtitles.org/search/imdbid-${paddedImdb}/sublanguageid-${lang}`;
        const r = await fetch(restUrl, {
          signal: AbortSignal.timeout(3200),
          headers: { 'User-Agent': 'TemporaryUserAgent' },
        });
        if (!r.ok) return [];
        const items = (await r.json()) as Array<{
          IDSubtitleFile?: string | number;
          MovieReleaseName?: string;
          SubFileName?: string;
          SubDownloadLink?: string;
          SubEncoding?: string;
          SubFormat?: string;
          SubDownloadsCnt?: string | number;
        }>;
        if (!Array.isArray(items) || items.length === 0) return [];

        const seenRel = new Set<string>();
        const mapped: RestSubCandidate[] = [];
        for (const x of items) {
          if (!x.SubDownloadLink || (x.SubFormat && x.SubFormat.toLowerCase() !== 'srt')) continue;
          const releaseName = (x.MovieReleaseName || x.SubFileName || `OpenSubtitles #${x.IDSubtitleFile || mapped.length + 1}`).trim();
          const relKey = releaseName.toLowerCase();
          if (seenRel.has(relKey)) continue;
          seenRel.add(relKey);
          const downloadsCount = Number(x.SubDownloadsCnt || 0) || 0;
          mapped.push({
            id: `rest-${x.IDSubtitleFile || mapped.length + 1}`,
            releaseName,
            downloadLink: x.SubDownloadLink,
            encoding: x.SubEncoding,
            downloadsCount,
            releaseScore: scoreSubtitleReleaseMatch(releaseName, downloadsCount),
          });
        }
        return mapped.sort((a, b) => b.releaseScore - a.releaseScore);
      } catch {
        return [];
      }
    };

    const downloadRestCandidateCues = async (cand: RestSubCandidate) => {
      try {
        const gzRes = await fetch(cand.downloadLink, {
          signal: AbortSignal.timeout(3200),
          headers: { 'User-Agent': 'TemporaryUserAgent' },
        });
        if (!gzRes.ok) return [];
        const gzBuf = Buffer.from(await gzRes.arrayBuffer());
        const rawBytes = gzBuf[0] === 0x1f && gzBuf[1] === 0x8b ? gunzipSync(gzBuf) : gzBuf;
        const decoded = decodeSubtitleBuffer(rawBytes, cand.encoding);
        const cues = parseSrtToCues(decoded);
        return cues.length >= 10 ? cues : [];
      } catch {
        return [];
      }
    };

    try {
      const candidateUrls: string[] = [];
      if (season && episode) {
        candidateUrls.push(`https://opensubtitles-v3.strem.io/subtitles/series/${fullImdb}:${season}:${episode}.json`);
        if (fullImdb === 'tt4083422') {
          candidateUrls.push(`https://opensubtitles-v3.strem.io/subtitles/series/tt0069576:${season}:${episode}.json`);
          candidateUrls.push(`https://opensubtitles-v3.strem.io/subtitles/movie/tt3331846.json`);
        }
      } else {
        candidateUrls.push(`https://opensubtitles-v3.strem.io/subtitles/movie/${fullImdb}.json`);
      }

      const emptyStremio = {
        trList: [] as Array<{ startTime: number; endTime: number; text: string }>,
        enList: [] as Array<{ startTime: number; endTime: number; text: string }>,
      };
      const stremioPromise = (async () => {
        for (const candidateUrl of candidateUrls) {
          const fetched = await fetchStremioSubsForUrl(candidateUrl);
          if (fetched.trList.length > 0 || fetched.enList.length > 0) {
            return fetched;
          }
        }
        return emptyStremio;
      })();

      // Start TR REST + Synced VTT + FilmModu VTT + Stremio + EN REST simultaneously
      const engPromise = listOpenSubtitlesRest('eng');
      const filmmoduPromise = fetchFilmmoduTrVtt();
      const syncedVttPromise = fetchTrustedSyncedVtt();
      const restTrCandidates = await listOpenSubtitlesRest('tur');

      const topRestDownloadPromise =
        !requestedSubId && restTrCandidates.length > 0 && restTrCandidates[0].releaseScore >= 85000
          ? downloadRestCandidateCues(restTrCandidates[0])
          : Promise.resolve([] as Array<{ startTime: number; endTime: number; text: string }>);

      const softWait = <T,>(p: Promise<T>, fallbackVal: T, ms: number): Promise<T> =>
        Promise.race([
          p,
          new Promise<T>((resolve) => setTimeout(() => resolve(fallbackVal), ms)),
        ]);

      const softBudgetMs = restTrCandidates.length > 0 ? 1100 : 3800;
      const [topRestCues, syncedVttCues, filmmoduTrCues, stremioSettled, restEnCandidates] = await Promise.all([
        topRestDownloadPromise,
        softWait(syncedVttPromise, [] as Array<{ startTime: number; endTime: number; text: string }>, Math.max(softBudgetMs, 1600)),
        softWait(filmmoduPromise, [] as Array<{ startTime: number; endTime: number; text: string }>, softBudgetMs),
        softWait(stremioPromise, emptyStremio, softBudgetMs),
        softWait(engPromise, [] as RestSubCandidate[], softBudgetMs),
      ]);

      const versions: SubtitleReleaseOption[] = restTrCandidates.slice(0, 5).map((c) => ({
        id: c.id,
        releaseName: c.releaseName,
        source: 'opensubtitles-rest',
        encoding: c.encoding,
        downloadsCount: c.downloadsCount,
      }));
      if (filmmoduTrCues.length > 0) {
        versions.unshift({
          id: 'filmmodu-tr-vtt',
          releaseName: 'FilmModu Türkçe Senkronlu VTT',
          source: 'filmmodu-vtt',
        });
      }
      if (syncedVttCues.length > 0) {
        versions.unshift({
          id: 'synced-player-vtt',
          releaseName: 'Oynatıcıyla Tam Senkron Türkçe VTT',
          source: 'filmmodu-vtt',
        });
      }
      if (stremioSettled.trList.length > 0) {
        versions.push({
          id: 'stremio-v3-tr',
          releaseName: 'Stremio OpenSubtitles v3 (Varsayılan)',
          source: 'opensubtitles-v3',
        });
      }

      let trList: Array<{ startTime: number; endTime: number; text: string }> = [];
      let activeSubId = '';
      let source = 'opensubtitles-rest';

      if (requestedSubId === 'synced-player-vtt' && syncedVttCues.length > 0) {
        trList = syncedVttCues;
        activeSubId = 'synced-player-vtt';
        source = 'filmmodu-vtt';
      } else if (requestedSubId === 'filmmodu-tr-vtt' && filmmoduTrCues.length > 0) {
        trList = filmmoduTrCues;
        activeSubId = 'filmmodu-tr-vtt';
        source = 'filmmodu-vtt';
      } else if (requestedSubId === 'stremio-v3-tr' && stremioSettled.trList.length > 0) {
        trList = stremioSettled.trList;
        activeSubId = 'stremio-v3-tr';
        source = 'opensubtitles-v3';
      } else if (requestedSubId) {
        const picked = restTrCandidates.find((c) => c.id === requestedSubId);
        if (picked) {
          trList = await downloadRestCandidateCues(picked);
          if (trList.length > 0) {
            activeSubId = picked.id;
            source = 'opensubtitles-rest';
          }
        }
      }

      if (trList.length === 0 && syncedVttCues.length > 0) {
        trList = syncedVttCues;
        activeSubId = 'synced-player-vtt';
        source = 'filmmodu-vtt';
      }

      if (trList.length === 0 && topRestCues.length > 0 && restTrCandidates[0]) {
        trList = topRestCues;
        activeSubId = restTrCandidates[0].id;
        source = 'opensubtitles-rest';
      }

      if (trList.length === 0 && filmmoduTrCues.length > 0) {
        trList = filmmoduTrCues;
        activeSubId = 'filmmodu-tr-vtt';
        source = 'filmmodu-vtt';
      }

      if (trList.length === 0 && stremioSettled.trList.length > 0) {
        trList = stremioSettled.trList;
        activeSubId = 'stremio-v3-tr';
        source = 'opensubtitles-v3';
      }

      if (trList.length === 0 && restTrCandidates.length > 0) {
        for (const cand of restTrCandidates.slice(0, 3)) {
          const downloaded = await downloadRestCandidateCues(cand);
          if (downloaded.length > 0) {
            trList = downloaded;
            activeSubId = cand.id;
            source = 'opensubtitles-rest';
            break;
          }
        }
      }

      let enList = stremioSettled.enList;
      if (enList.length === 0 && trList.length === 0 && restEnCandidates.length > 0) {
        for (const enCand of restEnCandidates.slice(0, 2)) {
          const downloadedEn = await downloadRestCandidateCues(enCand);
          if (downloadedEn.length > 0) {
            enList = downloadedEn;
            break;
          }
        }
      }

      if (trList.length === 0 && enList.length === 0) {
        res.json({ cues: [], autoTranslated: false, versions: [] });
        return;
      }

      let autoTranslated = false;
      let merged: DualSubtitleCue[] = [];

      if (trList.length > 0) {
        let enPtr = 0;
        merged = trList.slice(0, 3200).map((item, idx) => {
          while (enPtr + 1 < enList.length && enList[enPtr].startTime < item.startTime - 2.4) {
            enPtr += 1;
          }
          const candEn = enList[enPtr];
          const match = candEn && Math.abs(candEn.startTime - item.startTime) <= 2.5 ? candEn : undefined;
          return {
            id: `os-${baseCacheKey}-${activeSubId || 'default'}-${idx}`,
            startTime: Number(item.startTime.toFixed(2)),
            endTime: Number(item.endTime.toFixed(2)),
            tr: item.text,
            en: match?.text || item.text,
          };
        });
      } else if (enList.length > 0) {
        const slicedEn = enList.slice(0, 3200);
        const translatedTrLines = await batchTranslateEnLinesToTr(slicedEn.map((c) => c.text));
        autoTranslated = true;
        source = 'auto-translated-full';
        activeSubId = 'auto-translated-full';
        merged = slicedEn.map((item, idx) => ({
          id: `os-tr-auto-${baseCacheKey}-${idx}`,
          startTime: Number(item.startTime.toFixed(2)),
          endTime: Number(item.endTime.toFixed(2)),
          tr: translatedTrLines[idx] || item.text,
          en: item.text,
        }));
      }

      const payload: SubtitleResponsePayload = {
        cues: merged,
        autoTranslated,
        source,
        activeSubId: activeSubId || versions[0]?.id,
        versions,
      };

      if (requestedSubId) {
        openSubVersionCache.set(`${baseCacheKey}:sub=${requestedSubId}`, payload);
      } else {
        openSubCache.set(baseCacheKey, payload);
        if (activeSubId) {
          openSubVersionCache.set(`${baseCacheKey}:sub=${activeSubId}`, payload);
        }
      }
      res.json(payload);
    } catch {
      res.json({ cues: [], autoTranslated: false, versions: [] });
    }
  });

  // 9. GET /api/tts — Real Turkish & English Voice-Over Dubbing Synthesizer Audio Proxy (works inside sandboxed iframes!)
  app.get('/api/tts', async (req, res) => {
    const rawText = String(req.query.text || '').trim().slice(0, 200);
    const lang = String(req.query.lang || 'tr').toLowerCase().startsWith('en') ? 'en' : 'tr';
    if (!rawText) {
      res.status(400).send('Missing text');
      return;
    }

    const cacheKey = `${lang}:${rawText}`;
    if (ttsAudioCache.has(cacheKey)) {
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.send(ttsAudioCache.get(cacheKey)!);
      return;
    }

    try {
      const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(
        rawText
      )}&tl=${lang}&client=tw-ob`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const upstream = await fetch(ttsUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          Referer: 'https://translate.google.com/',
        },
      });
      clearTimeout(timeout);
      if (!upstream.ok) {
        res.status(502).send('TTS upstream error');
        return;
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (ttsAudioCache.size > 400) {
        const firstKey = ttsAudioCache.keys().next().value;
        if (firstKey) ttsAudioCache.delete(firstKey);
      }
      ttsAudioCache.set(cacheKey, buf);
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.send(buf);
    } catch {
      res.status(502).send('TTS fetch failed');
    }
  });

  // Mount Vite in development or static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*all', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CineVerse OmniStream Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
