import { getTranslationProvider } from '../core/updateHooks';
import {
  getCuratedEnglishForTamil,
  getCuratedTamilTransliterations,
  getLocalTamilTransliterations,
  transliterateTamilToLatin,
} from './transliterationService';
import type {
  LanguageCode,
  Person,
  PersonDraft,
  PersonTranslations,
  Union,
  UnionDraft,
} from '../types/lineage';

const CACHE_KEY = 'atelier_lineage_tx_cache_v3';
const memoryTxCache = new Map<string, string>();
const inflightRequests = new Map<string, Promise<string>>();

export type TranslationFieldContext =
  | 'name'
  | 'occupation'
  | 'biography'
  | 'epitaph'
  | 'location';

/**
 * Curated contextual glossary so domain occupations & archival roles receive meaningful
 * Tamil / English translations instead of phonetic loanword transliterations.
 */
const ARCHIVAL_GLOSSARY_EN_TA: Record<string, string> = {
  'master horologist': 'தலைமைக் கடிகாரக் கலைஞர்',
  'horologist': 'கடிகாரக் கலைஞர்',
  'architectural historian': 'கட்டிடக்கலை வரலாற்றாசிரியர்',
  'botanical illustrator': 'தாவரவியல் ஓவியர்',
  'naval architect': 'கப்பல் கட்டிடக்கலைஞர்',
  'conservatory pianist & educator': 'மரபு பியானோ இசைக் கலைஞர் & ஆசிரியர்',
  'structural engineer & bridge designer': 'கட்டமைப்புப் பொறியாளர் & பால வடிவமைப்பாளர்',
  'structural engineer': 'கட்டமைப்புப் பொறியாளர்',
  'archivist & bookbinder': 'ஆவணக் காப்பாளர் & நூல் கட்டமைப்பாளர்',
  'archivist': 'ஆவணக் காப்பாளர்',
  'literary editor & essayist': 'இலக்கியப் பதிப்பாசிரியர் & கட்டுரையாளர்',
  'ceramicist & museum curator': 'மட்பாண்டக் கலைஞர் & அருங்காட்சியகக் காப்பாளர்',
  'concert cellist': 'இசை நிகழ்ச்சி செல்லோ கலைஞர்',
  'master luthier': 'நரம்பிசைக் கருவித் தச்சர்',
  'cartographer & typographer': 'வரைபட மற்றும் எழுத்துரு வடிவமைப்பாளர்',
  'acoustic architect': 'ஒலியியல் கட்டிடக்கலைஞர்',
  'marine ecologist': 'கடல் சூழலியல் ஆய்வாளர்',
  'portrait photographer': 'உருவப்படப் புகைப்படக் கலைஞர்',
  'environmental attorney': 'சுற்றுச்சூழல் வழக்கறிஞர்',
  'violinist & composer': 'வயலின் கலைஞர் & இசையமைப்பாளர்',
  'solar microgrid engineer': 'சூரிய குறு-மின்னாற்றல் பொறியாளர்',
  'professor of architecture': 'கட்டிடக்கலைப் பேராசிரியர்',
  'chief librarian': 'தலைமை நூலகர்',
  'librarian': 'நூலகர்',
  'systems architect': 'மென்பொருள் கட்டமைப்பாளர்',
  'environmental researcher': 'சுற்றுச்சூழல் ஆய்வாளர்',
  'physician & community advocate': 'மருத்துவர் & சமூக சேவகர்',
  'physician': 'மருத்துவர்',
  'teacher': 'ஆசிரியர்',
  'school principal': 'பள்ளித் தலைமை ஆசிரியர்',
  'professor': 'பேராசிரியர்',
  'software': 'மென்பொருள்',
  'software engineer': 'மென்பொருள் பொறியாளர்',
  'hardware': 'வன்பொருள்',
  'developer': 'மென்பொருள் உருவாக்குநர்',
  'programmer': 'நிரலாளர்',
  'civil engineer': 'குடிசார் பொறியாளர்',
  'mechanical engineer': 'இயந்திரப் பொறியாளர்',
  'farmer': 'விவசாயி',
  'farming': 'விவசாயம்',
  'agriculture': 'வேளாண்மை',
  'agriculturist': 'விவசாயி',
  'sea': 'கடல்',
  'ocean': 'பெருங்கடல்',
  'fisherman': 'மீனவர்',
  'sailor': 'மாலுமி',
  'mariner': 'கடலோடி',
  'poet': 'கவிஞர்',
  'writer': 'எழுத்தாளர்',
  'student': 'மாணவர்',
};

/**
 * Ranked Tamil semantic equivalents for meaningful fields (Occupation, Biography, Notes, Epitaph).
 * Never used for personal names or proper place names.
 */
const SEMANTIC_DICTIONARY_EN_TA: Record<string, string[]> = {
  sea: ['கடல்', 'சமுத்திரம்'],
  ocean: ['பெருங்கடல்', 'கடல்'],
  seas: ['கடல்கள்', 'கடல்'],
  maritime: ['கடல்சார்', 'கடல்'],
  naval: ['கப்பல்', 'கடற்படை'],
  coastal: ['கடற்கரை', 'கடலோர'],
  coast: ['கடற்கரை'],
  harbor: ['துறைமுகம்'],
  port: ['துறைமுகம்'],
  ship: ['கப்பல்'],
  boat: ['படகு'],
  island: ['தீவு'],
  sailor: ['மாலுமி', 'கடலோடி'],
  mariner: ['மாலுமி', 'கடலோடி'],
  fisherman: ['மீனவர்', 'கடலோடி'],
  farmer: ['விவசாயி', 'உழவர்'],
  farmers: ['விவசாயிகள்', 'உழவர்கள்'],
  farming: ['விவசாயம்', 'வேளாண்மை', 'உழவு'],
  farm: ['பண்ணை', 'வயல்', 'விவசாய நிலம்'],
  agriculture: ['வேளாண்மை', 'விவசாயம்'],
  agricultural: ['விவசாய', 'வேளாண்'],
  agriculturist: ['விவசாயி', 'வேளாண் அறிஞர்'],
  cultivator: ['விவசாயி', 'பயிரிடுபவர்'],
  harvest: ['அறுவடை'],
  teacher: ['ஆசிரியர்', 'கற்பிப்பாளர்'],
  teaching: ['கற்பித்தல்', 'ஆசிரியர் பணி'],
  educator: ['கல்வியாளர்', 'ஆசிரியர்'],
  professor: ['பேராசிரியர்'],
  principal: ['தலைமை ஆசிரியர்'],
  student: ['மாணவர்', 'மாணவி'],
  scholar: ['அறிஞர்', 'புலவர்'],
  doctor: ['மருத்துவர்'],
  physician: ['மருத்துவர்'],
  nurse: ['செவிலியர்'],
  pharmacist: ['மருந்தாளர்'],
  dentist: ['பல் மருத்துவர்'],
  software: ['மென்பொருள்'],
  hardware: ['வன்பொருள்'],
  developer: ['மென்பொருள் உருவாக்குநர்', 'உருவாக்குநர்'],
  programmer: ['நிரலாளர்'],
  engineer: ['பொறியாளர்'],
  engineering: ['பொறியியல்'],
  architect: ['கட்டிடக்கலைஞர்'],
  architecture: ['கட்டிடக்கலை'],
  designer: ['வடிவமைப்பாளர்'],
  lawyer: ['வழக்கறிஞர்'],
  attorney: ['வழக்கறிஞர்'],
  advocate: ['வழக்கறிஞர்'],
  judge: ['நீதிபதி'],
  police: ['காவலர்', 'காவல்துறை'],
  soldier: ['வீரர்', 'ராணுவ வீரர்'],
  officer: ['அதிகாரி'],
  business: ['வணிகம்', 'தொழில்'],
  businessman: ['தொழிலதிபர்', 'வணிகர்'],
  businesswoman: ['தொழிலதிபர்', 'வணிகர்'],
  merchant: ['வணிகர்', 'வியாபாரி'],
  trader: ['வியாபாரி', 'வணிகர்'],
  shopkeeper: ['கடைக்காரர்', 'வியாபாரி'],
  accountant: ['கணக்காளர்'],
  banker: ['வங்கியாளர்'],
  clerk: ['எழுத்தர்'],
  manager: ['மேலாளர்'],
  director: ['இயக்குநர்'],
  founder: ['நிறுவனர்'],
  writer: ['எழுத்தாளர்'],
  author: ['நூலாசிரியர்', 'எழுத்தாளர்'],
  poet: ['கவிஞர்'],
  journalist: ['பத்திரிகையாளர்', 'இதழாளர்'],
  editor: ['பதிப்பாசிரியர்'],
  librarian: ['நூலகர்'],
  artist: ['கலைஞர்', 'ஓவியர்'],
  painter: ['ஓவியர்'],
  photographer: ['புகைப்படக் கலைஞர்'],
  musician: ['இசைக் கலைஞர்'],
  singer: ['பாடகர்'],
  dancer: ['நடனக் கலைஞர்'],
  actor: ['நடிகர்'],
  scientist: ['அறிவியலாளர்', 'விஞ்ஞானி'],
  researcher: ['ஆய்வாளர்'],
  historian: ['வரலாற்றாசிரியர்'],
  carpenter: ['தச்சர்'],
  blacksmith: ['கொல்லர்'],
  goldsmith: ['பொற்கொல்லர்'],
  potter: ['குயவர்'],
  weaver: ['நெசவாளர்'],
  tailor: ['தையல்காரர்'],
  mason: ['கொத்தனார்'],
  builder: ['கட்டிடக் கலைஞர்', 'கட்டிடத் தொழிலாளர்'],
  driver: ['ஓட்டுநர்'],
  pilot: ['விமானி'],
  mechanic: ['இயந்திரப் பழுதுபார்ப்பவர்'],
  electrician: ['மின்சாரப் பணியாளர்'],
  plumber: ['குழாய் பணியாளர்'],
  gardener: ['தோட்டக்காரர்'],
  cook: ['சமையல்காரர்'],
  chef: ['தலைமைச் சமையல்காரர்'],
  baker: ['அடுமனையாளர்'],
  homemaker: ['இல்லத்தரசி'],
  housewife: ['இல்லத்தரசி'],
  worker: ['தொழிலாளர்', 'பணியாளர்'],
  employee: ['பணியாளர்', 'ஊழியர்'],
  volunteer: ['தன்னார்வலர்'],
  retired: ['ஓய்வு பெற்றவர்'],
  priest: ['குரு', 'பூசாரி'],
  leader: ['தலைவர்'],
  activist: ['சமூக ஆர்வலர்'],
  river: ['ஆறு', 'நதி'],
  lake: ['ஏரி'],
  water: ['நீர்', 'தண்ணீர்'],
  mountain: ['மலை'],
  hill: ['குன்று', 'மலை'],
  forest: ['காடு', 'வனம்'],
  tree: ['மரம்'],
  flower: ['மலர்', 'பூ'],
  land: ['நிலம்'],
  field: ['வயல்', 'நிலம்'],
  garden: ['தோட்டம்', 'பூங்கா'],
  rain: ['மழை'],
  sun: ['சூரியன்'],
  moon: ['நிலவு', 'சந்திரன்'],
  star: ['நட்சத்திரம்', 'விண்மீன்'],
  earth: ['பூமி'],
  sky: ['வானம்'],
  nature: ['இயற்கை'],
  gold: ['தங்கம்'],
  silver: ['வெள்ளி'],
  life: ['வாழ்க்கை'],
  family: ['குடும்பம்'],
  home: ['வீடு', 'இல்லம்'],
  house: ['வீடு'],
  village: ['கிராமம்', 'ஊர்'],
  town: ['நகரம்', 'பேரூர்'],
  city: ['மாநகரம்', 'நகரம்'],
  country: ['நாடு'],
  school: ['பள்ளி'],
  college: ['கல்லூரி'],
  university: ['பல்கலைக்கழகம்'],
  hospital: ['மருத்துவமனை'],
  temple: ['கோவில்', 'கோயில்'],
  church: ['தேவாலயம்'],
  library: ['நூலகம்'],
  book: ['புத்தகம்', 'நூல்'],
  books: ['புத்தகங்கள்', 'நூல்கள்'],
  music: ['இசை'],
  art: ['கலை'],
  history: ['வரலாறு'],
  education: ['கல்வி'],
  service: ['சேவை', 'பணி'],
  work: ['பணி', 'வேலை'],
  worked: ['பணியாற்றினார்', 'வேலை செய்தார்'],
  born: ['பிறந்தார்'],
  lived: ['வாழ்ந்தார்'],
  studied: ['பயின்றார்', 'படித்தார்'],
  built: ['கட்டினார்', 'உருவாக்கினார்'],
  loved: ['நேசித்தார்', 'விரும்பினார்'],
  helped: ['உதவினார்'],
  devoted: ['அர்ப்பணித்தார்'],
  near: ['அருகில்'],
  world: ['உலகம்'],
  peace: ['அமைதி'],
  love: ['அன்பு'],
  truth: ['உண்மை'],
  knowledge: ['அறிவு'],
  wisdom: ['ஞானம்', 'அறிவு'],
};

const SEMANTIC_DICTIONARY_TA_EN: Map<string, Set<string>> = (() => {
  const map = new Map<string, Set<string>>();
  const add = (ta: string, en: string) => {
    const key = ta.trim();
    if (!key) return;
    const set = map.get(key) ?? new Set<string>();
    set.add(en.toLowerCase());
    map.set(key, set);
  };
  for (const [en, ta] of Object.entries(ARCHIVAL_GLOSSARY_EN_TA)) add(ta, en);
  for (const [en, list] of Object.entries(SEMANTIC_DICTIONARY_EN_TA)) {
    for (const ta of list) add(ta, en);
  }
  return map;
})();

const ARCHIVAL_GLOSSARY_TA_EN: Record<string, string> = Object.fromEntries(
  Object.entries(ARCHIVAL_GLOSSARY_EN_TA).map(([en, ta]) => [ta, toTitleCase(en)]),
);

export const ENGLISH_TO_TAMIL_PLACES: Record<string, string> = {
  canada: 'கனடா',
  montreal: 'மான்ட்ரியல்',
  india: 'இந்தியா',
  france: 'பிரான்ஸ்',
  lyon: 'லியோன்',
  annecy: 'அன்னெசி',
  paris: 'பாரிஸ்',
  london: 'லண்டன்',
  japan: 'ஜப்பான்',
  kyoto: 'கியோட்டோ',
  sweden: 'சுவீடன்',
  uppsala: 'உப்சாலா',
  germany: 'ஜெர்மனி',
  america: 'அமெரிக்கா',
  usa: 'அமெரிக்கா',
  boston: 'பாஸ்டன்',
  portland: 'போர்ட்லேண்ட்',
  maine: 'மெய்ன்',
  cambridge: 'கேம்பிரிட்ஜ்',
  chennai: 'சென்னை',
  madras: 'சென்னை',
  madurai: 'மதுரை',
  coimbatore: 'கோயம்புத்தூர்',
  kovai: 'கோவை',
  trichy: 'திருச்சி',
  tiruchirappalli: 'திருச்சிராப்பள்ளி',
  salem: 'சேலம்',
  erode: 'ஈரோடு',
  tiruppur: 'திருப்பூர்',
  tirupur: 'திருப்பூர்',
  pollachi: 'பொள்ளாச்சி',
  dindigul: 'திண்டுக்கல்',
  karur: 'கரூர்',
  vellore: 'வேலூர்',
  thanjavur: 'தஞ்சாவூர்',
  palani: 'பழனி',
  kanchipuram: 'காஞ்சிபுரம்',
  puducherry: 'புதுச்சேரி',
  pondicherry: 'புதுச்சேரி',
  nagercoil: 'நாகர்கோவில்',
  tirunelveli: 'திருநெல்வேலி',
  thoothukudi: 'தூத்துக்குடி',
  hosur: 'ஓசூர்',
  cuddalore: 'கடலூர்',
  karaikudi: 'காரைக்குடி',
  kumbakonam: 'கும்பகோணம்',
  ooty: 'ஊட்டி',
  udhagamandalam: 'உதகமண்டலம்',
  velachery: 'வேளச்சேரி',
  tambaram: 'தாம்பரம்',
  adyar: 'அடையாறு',
  mylapore: 'மயிலாப்பூர்',
  rameswaram: 'ராமேஸ்வரம்',
  kanyakumari: 'கன்னியாகுமரி',
  sivakasi: 'சிவகாசி',
  tenkasi: 'தென்காசி',
  theni: 'தேனி',
  krishnagiri: 'கிருஷ்ணகிரி',
  dharmapuri: 'தர்மபுரி',
  sriperumbudur: 'ஸ்ரீபெரும்புதூர்',
  singapore: 'சிங்கப்பூர்',
  malaysia: 'மலேசியா',
  australia: 'ஆஸ்திரேலியா',
  maravapatty: 'மரவப்பட்டி',
  maravapatti: 'மரவப்பட்டி',
  kovilpatti: 'கோவில்பட்டி',
  pudupatti: 'புதுப்பட்டி',
  mettupalayam: 'மேட்டுப்பாளையம்',
  udumalpet: 'உடுமலைப்பேட்டை',
  aruppukkottai: 'அருப்புக்கோட்டை',
  sattur: 'சாத்தூர்',
};

export const TAMIL_TO_ENGLISH_PLACES: Record<string, string> = (() => {
  const map: Record<string, string> = {};
  for (const [en, ta] of Object.entries(ENGLISH_TO_TAMIL_PLACES)) {
    if (!map[ta]) {
      map[ta] = toTitleCase(en);
    }
  }
  map['கோவை'] = 'Coimbatore';
  map['மெட்ராஸ்'] = 'Chennai';
  map['பாண்டிச்சேரி'] = 'Puducherry';
  map['மறவப்பட்டி'] = 'Maravapatty';
  map['மரவைப்பட்டி'] = 'Maravapatty';
  map['உதகமண்டலம்'] = 'Udhagamandalam';
  return map;
})();

export function translateTamilToEnglish(
  taText: string,
  context: TranslationFieldContext = 'name',
): string {
  const clean = taText.trim();
  if (!clean) return '';

  // 1. Direct glossary hits
  if (ARCHIVAL_GLOSSARY_TA_EN[clean]) {
    return ARCHIVAL_GLOSSARY_TA_EN[clean];
  }
  if (TAMIL_TO_ENGLISH_PLACES[clean]) {
    return TAMIL_TO_ENGLISH_PLACES[clean];
  }
  const semanticEnglish = Array.from(SEMANTIC_DICTIONARY_TA_EN.get(clean) ?? [])[0];
  if (semanticEnglish) {
    return toTitleCase(semanticEnglish);
  }

  // 2. Curated name lexicon check
  const curatedEnglishName = getCuratedEnglishForTamil(clean);
  if (curatedEnglishName) {
    return curatedEnglishName;
  }

  // 3. Multi-word phrase translation (e.g. "மான்ட்ரியல், கனடா" or "சென்னை, தமிழ்நாடு")
  if (clean.includes(',') || clean.includes(' ') || clean.includes('/')) {
    const parts = clean.split(/([, /]+)/);
    const translatedParts = parts.map((part) => {
      const trimmed = part.trim();
      if (!trimmed || /^[, /]+$/.test(trimmed)) return part;
      return translateTamilToEnglish(trimmed, context) || part;
    });
    const joined = translatedParts.join('');
    if (!/[\u0B80-\u0BFF]/.test(joined)) {
      return joined;
    }
  }

  // 4. Cached contextual translation (e.g. from previous Google Translate)
  const cached = getCachedTranslation(clean, 'en', context);
  if (cached && !/[\u0B80-\u0BFF]/.test(cached)) {
    return toTitleCase(cached);
  }

  // 5. Algorithmic transliteration for names and locations
  return transliterateTamilToLatin(clean);
}

/**
 * Resolves the authoritative English word when committing a Tanglish/Latin buffer into Tamil.
 * Preserves the user's exact Latin spelling (e.g. "Adam" -> "Adam", never overwritten with "Aatam"),
 * while still translating canonical places ("canada" -> "Canada") and semantic roles ("software" -> "Software").
 */
export function resolveCommittedEnglishWord(
  taWord: string,
  latinWord: string,
  context: TranslationFieldContext = 'name',
): string {
  const cleanTa = taWord.trim();
  const cleanLatin = latinWord.trim();
  if (!cleanLatin) {
    return translateTamilToEnglish(cleanTa, context);
  }

  const preserveOrCapitalize = (w: string): string =>
    /[A-Z]/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1);

  // Explicit archival glossary match
  if (ARCHIVAL_GLOSSARY_TA_EN[cleanTa]) {
    return ARCHIVAL_GLOSSARY_TA_EN[cleanTa];
  }

  // Canonical place name match (e.g. கனடா -> Canada)
  if (context === 'location') {
    if (TAMIL_TO_ENGLISH_PLACES[cleanTa]) {
      return TAMIL_TO_ENGLISH_PLACES[cleanTa];
    }
    return preserveOrCapitalize(cleanLatin);
  }

  // Semantic roles (occupation, biography, epitaph) prefer canonical English meaning if known
  if (isSemanticContext(context)) {
    const semanticEnglish = Array.from(SEMANTIC_DICTIONARY_TA_EN.get(cleanTa) ?? [])[0];
    if (semanticEnglish) {
      return toTitleCase(semanticEnglish);
    }
    return cleanLatin;
  }

  // Personal names: strictly preserve what the user typed in Latin (e.g. "Adam" stays "Adam")
  return preserveOrCapitalize(cleanLatin);
}

export function translateEnglishToTamil(
  enText: string,
  context: TranslationFieldContext = 'name',
): string {
  const clean = enText.trim();
  if (!clean) return '';
  const lower = clean.toLowerCase();

  // 1. Archival glossary hit
  if (ARCHIVAL_GLOSSARY_EN_TA[lower]) {
    return ARCHIVAL_GLOSSARY_EN_TA[lower];
  }

  // 2. Semantic dictionary hit for occupations / prose
  if (isSemanticContext(context)) {
    const sem = SEMANTIC_DICTIONARY_EN_TA[lower]?.[0];
    if (sem) return sem;
  }

  // 3. Place names hit
  if (context === 'location') {
    if (ENGLISH_TO_TAMIL_PLACES[lower]) {
      return ENGLISH_TO_TAMIL_PLACES[lower];
    }
  }

  // 4. Curated name lexicon hit
  const curated = getCuratedTamilTransliterations(lower)?.[0];
  if (curated) return curated;

  // 5. Multi-word segmentation (e.g. "Montreal, Canada")
  if (clean.includes(',') || clean.includes(' ') || clean.includes('/')) {
    const parts = clean.split(/([, /]+)/);
    const translated = parts.map((part) => {
      const trimmed = part.trim();
      if (!trimmed || /^[, /]+$/.test(trimmed)) return part;
      return translateEnglishToTamil(trimmed, context) || part;
    });
    return translated.join('');
  }

  // 6. Cached translation
  const cached = getCachedTranslation(clean, 'ta', context);
  if (cached && /[\u0B80-\u0BFF]/.test(cached)) return cached;

  // 7. Local phonetic engine
  return getLocalTamilTransliterations(clean, context === 'name' ? 'name' : undefined)[0] ?? clean;
}

function toTitleCase(str: string): string {
  return str.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

const TAMIL_TRANSLITERATION_REPLACEMENTS: Array<[RegExp, string]> = [
  [/மாஸ்டர் ஹோராலஜிஸ்ட்/g, 'தலைமைக் கடிகாரக் கலைஞர்'],
  [/ஹோராலஜிஸ்ட்/g, 'கடிகாரக் கலைஞர்'],
  [/ஆர்கிடெக்சுரல் ஹிஸ்டோரியன்/g, 'கட்டிடக்கலை வரலாற்றாசிரியர்'],
  [/ஹிஸ்டோரியன்/g, 'வரலாற்றாசிரியர்'],
  [/ஆர்கிடெக்ட்/g, 'கட்டிடக்கலைஞர்'],
  [/மைக்ரோகிரிட்/g, 'குறு-மின்னாற்றல்'],
  [/இன்ஜினியர்|எஞ்சினியர்|என்ஜினியர்/g, 'பொறியாளர்'],
  [/டாக்டர்/g, 'மருத்துவர்'],
  [/டீச்சர்/g, 'ஆசிரியர்'],
  [/புரொபசர்|பிரொபசர்/g, 'பேராசிரியர்'],
  [/லைப்ரேரியன்/g, 'நூலகர்'],
  [/போட்டோகிராபர்/g, 'புகைப்படக் கலைஞர்'],
  [/கார்ட்டோகிராபர்/g, 'வரைபட வடிவமைப்பாளர்'],
  [/டைப்போகிராபர்/g, 'எழுத்துரு வடிவமைப்பாளர்'],
  [/அட்டர்னி/g, 'வழக்கறிஞர்'],
  [/எக்காலஜிஸ்ட்/g, 'சூழலியல் ஆய்வாளர்'],
  [/கன்சர்வேஷன்/g, 'மரபுப் பாதுகாப்பு'],
  [/பயோகிராபி/g, 'வாழ்க்கை வரலாறு'],
  [/ஜெனராலஜி/g, 'வம்சாவளி'],
  [/க்யூரேட்டர்|கியூரேட்டர்/g, 'அருங்காட்சியகக் காப்பாளர்'],
  [/செராமிசிஸ்ட்/g, 'மட்பாண்டக் கலைஞர்'],
  [/லூதியர்/g, 'நரம்பிசைக் கருவித் தச்சர்'],
  [/சயின்டிஸ்ட்/g, 'அறிவியலாளர்'],
  [/அஸ்ட்ரானமர்/g, 'வானியல் ஆய்வாளர்'],
  [/நர்ஸ்/g, 'செவிலியர்'],
  [/ப்ரின்சிபால்|பிரின்சிபால்/g, 'தலைமை ஆசிரியர்'],
];

/**
 * Replaces literal phonetic loanword transliterations with natural, meaningful Tamil expressions
 * while keeping proper personal names untouched.
 */
export function refineContextualTranslation(
  text: string,
  targetLang: LanguageCode,
  context: TranslationFieldContext = 'biography',
): string {
  let out = text.trim();
  if (!out || context === 'name') return out;
  if (targetLang === 'ta') {
    for (const [pattern, replacement] of TAMIL_TRANSLITERATION_REPLACEMENTS) {
      out = out.replace(pattern, replacement);
    }
  }
  return out;
}

function hydrateCacheOnce(): void {
  if (memoryTxCache.size > 0) return;
  try {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, string>;
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string') memoryTxCache.set(k, v);
    }
  } catch {
    // Ignore cache read issues
  }
}

function persistCache(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const entries = Array.from(memoryTxCache.entries()).slice(-600);
    localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Ignore storage quota issues
  }
}

export function detectLanguage(text: string): LanguageCode {
  return /[\u0B80-\u0BFF]/.test(text) ? 'ta' : 'en';
}

function makeCacheKey(
  text: string,
  from: LanguageCode,
  to: LanguageCode,
  context: TranslationFieldContext,
): string {
  return `${context}:${from}->${to}::${text.trim()}`;
}

export function getCachedTranslation(
  text: string | undefined,
  targetLang: LanguageCode,
  context: TranslationFieldContext = 'biography',
): string | undefined {
  if (!text?.trim()) return undefined;
  hydrateCacheOnce();
  const sourceLang = detectLanguage(text);
  if (sourceLang === targetLang) return text;
  return (
    memoryTxCache.get(makeCacheKey(text, sourceLang, targetLang, context)) ??
    memoryTxCache.get(makeCacheKey(text, sourceLang, targetLang, 'biography'))
  );
}

export function isSemanticContext(context: TranslationFieldContext): boolean {
  return context === 'occupation' || context === 'biography' || context === 'epitaph';
}

export function lookupSemanticMeaningsForWord(enWord: string): string[] {
  const lower = enWord.trim().toLowerCase();
  if (!lower) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (val?: string) => {
    const clean = val?.trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  };
  for (const item of SEMANTIC_DICTIONARY_EN_TA[lower] ?? []) add(item);
  add(ARCHIVAL_GLOSSARY_EN_TA[lower]);
  return out;
}

export function lookupEnglishConceptsForTamil(taWord: string): string[] {
  const clean = taWord.trim();
  if (!clean) return [];
  return Array.from(SEMANTIC_DICTIONARY_TA_EN.get(clean) ?? []);
}

export function getSemanticTamilOptions(
  enText: string,
  context: TranslationFieldContext = 'biography',
): string[] {
  if (!isSemanticContext(context)) return [];
  const clean = enText.trim();
  if (!clean || /[\u0B80-\u0BFF]/.test(clean)) return [];

  const lower = clean.toLowerCase();
  const options: string[] = [];
  const seen = new Set<string>();
  const push = (val?: string) => {
    const trimmed = val?.trim();
    if (trimmed && /[\u0B80-\u0BFF]/.test(trimmed) && !seen.has(trimmed)) {
      seen.add(trimmed);
      options.push(trimmed);
    }
  };

  // 1. Curated primary Tamil meanings for this exact English word/phrase
  for (const item of SEMANTIC_DICTIONARY_EN_TA[lower] ?? []) push(item);
  push(ARCHIVAL_GLOSSARY_EN_TA[lower]);

  // 2. Cached contextual translation (e.g. previous live Google Translate result)
  const cached = getCachedTranslation(clean, 'ta', context);
  if (cached) push(refineContextualTranslation(cached, 'ta', context));

  // 3. Phrase assembly across known semantic tokens when multi-word (up to 8 words)
  const tokens = clean.split(/\s+/).filter(Boolean);
  if (tokens.length >= 2 && tokens.length <= 8) {
    const STOP = new Set(['a', 'an', 'the', 'of', 'in', 'at', 'on', 'for', 'to', 'with', 'and']);
    const assembled: string[] = [];
    let resolvedContentWords = 0;
    let totalContentWords = 0;
    for (const tok of tokens) {
      if (tok === '&') {
        assembled.push('&');
        continue;
      }
      const alpha = tok.replace(/[^a-zA-Z]/g, '').toLowerCase();
      if (!alpha || STOP.has(alpha)) continue;
      totalContentWords++;
      const hit =
        lookupSemanticMeaningsForWord(alpha)[0] ??
        getCachedTranslation(alpha, 'ta', context);
      if (hit && /[\u0B80-\u0BFF]/.test(hit)) {
        assembled.push(hit.trim());
        resolvedContentWords++;
      }
    }
    if (totalContentWords > 0 && resolvedContentWords === totalContentWords) {
      push(assembled.join(' '));
    }
  }

  return options.slice(0, 6);
}

export function isGlossaryOrCachedTranslationMatch(
  enText: string,
  taText: string,
  field: keyof PersonTranslations | 'location' | 'notes',
): boolean {
  const cleanEn = enText.trim();
  const cleanTa = taText.trim();
  if (!cleanEn || !cleanTa) return false;
  const ctx: TranslationFieldContext =
    field === 'name'
      ? 'name'
      : field === 'occupation'
        ? 'occupation'
        : field === 'birthPlace' || field === 'restingPlace' || field === 'location'
          ? 'location'
          : field === 'epitaph'
            ? 'epitaph'
            : 'biography';
  const lowerEn = cleanEn.toLowerCase();
  if (ARCHIVAL_GLOSSARY_EN_TA[lowerEn] === cleanTa) return true;
  if (ARCHIVAL_GLOSSARY_TA_EN[cleanTa]?.toLowerCase() === lowerEn) return true;
  if (isSemanticContext(ctx)) {
    if ((SEMANTIC_DICTIONARY_EN_TA[lowerEn] ?? []).includes(cleanTa)) return true;
    if (SEMANTIC_DICTIONARY_TA_EN.get(cleanTa)?.has(lowerEn)) return true;
  }
  const cachedTa = getCachedTranslation(cleanEn, 'ta', ctx);
  if (cachedTa && cachedTa.trim() === cleanTa) return true;
  const cachedEn = getCachedTranslation(cleanTa, 'en', ctx);
  if (cachedEn && cachedEn.trim().toLowerCase() === lowerEn) return true;
  return false;
}

function mapFieldToContext(field: keyof PersonTranslations): TranslationFieldContext {
  if (field === 'name') return 'name';
  if (field === 'occupation') return 'occupation';
  if (field === 'birthPlace' || field === 'restingPlace') return 'location';
  if (field === 'epitaph') return 'epitaph';
  return 'biography';
}

export function resolvePersonLocalizedField(
  person: Person,
  field: keyof PersonTranslations,
  lang: LanguageCode,
): string | undefined {
  const ctx = mapFieldToContext(field);
  const explicit = person.translations?.[field]?.[lang];
  if (explicit?.trim()) {
    return refineContextualTranslation(explicit.trim(), lang, ctx);
  }

  const otherLang: LanguageCode = lang === 'ta' ? 'en' : 'ta';
  const base = person[field]?.trim() || person.translations?.[field]?.[otherLang]?.trim();
  if (!base) return undefined;

  const sourceLang = detectLanguage(base);
  if (sourceLang === lang) return refineContextualTranslation(base, lang, ctx);

  if (ctx !== 'name') {
    const glossaryHit =
      lang === 'ta'
        ? ARCHIVAL_GLOSSARY_EN_TA[base.toLowerCase()] ??
          (isSemanticContext(ctx) ? SEMANTIC_DICTIONARY_EN_TA[base.toLowerCase()]?.[0] : undefined)
        : ARCHIVAL_GLOSSARY_TA_EN[base];
    if (glossaryHit) return glossaryHit;
  }

  const cached = getCachedTranslation(base, lang, ctx);
  return cached ? refineContextualTranslation(cached, lang, ctx) : base;
}

export function resolveUnionLocalizedField(
  union: Union,
  field: 'location' | 'notes',
  lang: LanguageCode,
): string | undefined {
  const ctx: TranslationFieldContext = field === 'location' ? 'location' : 'biography';
  const explicit = union.translations?.[field]?.[lang];
  if (explicit?.trim()) return refineContextualTranslation(explicit.trim(), lang, ctx);

  const otherLang: LanguageCode = lang === 'ta' ? 'en' : 'ta';
  const base = union[field]?.trim() || union.translations?.[field]?.[otherLang]?.trim();
  if (!base) return undefined;

  const sourceLang = detectLanguage(base);
  if (sourceLang === lang) return refineContextualTranslation(base, lang, ctx);

  const cached = getCachedTranslation(base, lang, ctx);
  return cached ? refineContextualTranslation(cached, lang, ctx) : base;
}

function splitIntoChunks(text: string, maxLen = 450): string[] {
  const trimmed = text.trim();
  if (trimmed.length <= maxLen) return [trimmed];

  const sentences = trimmed.split(/(?<=[.!?।])\s+/);
  const chunks: string[] = [];
  let current = '';

  for (const s of sentences) {
    if ((current + ' ' + s).trim().length <= maxLen) {
      current = current ? `${current} ${s}` : s;
    } else {
      if (current) chunks.push(current);
      if (s.length <= maxLen) {
        current = s;
      } else {
        for (let i = 0; i < s.length; i += maxLen) {
          chunks.push(s.slice(i, i + maxLen));
        }
        current = '';
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

// Rate-safe queue semaphore to prevent burst throttling on free translation APIs
let queueChain: Promise<void> = Promise.resolve();
function enqueueRateSafe<T>(task: () => Promise<T>): Promise<T> {
  const run = queueChain.then(task, task);
  queueChain = run.then(
    () => new Promise((r) => setTimeout(r, 85)),
    () => new Promise((r) => setTimeout(r, 85)),
  );
  return run;
}

async function fetchContextualTranslation(
  segment: string,
  from: LanguageCode,
  to: LanguageCode,
  context: TranslationFieldContext,
): Promise<string> {
  if (context !== 'name') {
    const clean = segment.trim();
    const glossaryHit =
      to === 'ta'
        ? ARCHIVAL_GLOSSARY_EN_TA[clean.toLowerCase()] ??
          (isSemanticContext(context) ? SEMANTIC_DICTIONARY_EN_TA[clean.toLowerCase()]?.[0] : undefined)
        : ARCHIVAL_GLOSSARY_TA_EN[clean];
    if (glossaryHit) return glossaryHit;
  }

  const env =
    typeof import.meta !== 'undefined'
      ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      : undefined;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 6500) : null;

  try {
    // 1. Optional Gemini contextual LLM translation when configured
    const geminiKey = env?.VITE_GEMINI_API_KEY;
    if (geminiKey) {
      const targetName = to === 'ta' ? 'literary idiomatic Tamil' : 'natural archival English';
      const prompt =
        context === 'name'
          ? `Transliterate cleanly into ${to === 'ta' ? 'Tamil' : 'English'} script. Return only the translated name:\n${segment}`
          : `Translate this family archive ${context} text contextually into ${targetName}. Focus strictly on accurate meaning and idioms; never use phonetic English loanword transliterations for occupations or prose. Return only the translation:\n${segment}`;
      const gemRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
          signal: controller?.signal,
        },
      );
      if (gemRes.ok) {
        const gData = (await gemRes.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const out = gData?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (out) return refineContextualTranslation(out, to, context);
      }
    }

    // 2. Official Google Cloud Translation API v2 when configured
    const gcloudKey = env?.VITE_GOOGLE_TRANSLATE_API_KEY;
    if (gcloudKey) {
      const res = await fetch(
        `https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(gcloudKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ q: segment, source: from, target: to, format: 'text' }),
          signal: controller?.signal,
        },
      );
      if (res.ok) {
        const json = (await res.json()) as {
          data?: { translations?: Array<{ translatedText?: string }> };
        };
        const out = json?.data?.translations?.[0]?.translatedText?.trim();
        if (out) return refineContextualTranslation(out, to, context);
      }
    }

    // 3. Primary public contextual translator: MyMemory (idiomatic EN<->TA sentences, rate-friendly)
    return await enqueueRateSafe(async () => {
      if (context !== 'name') {
        try {
          const mmUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(segment)}&langpair=${from}|${to}`;
          const mmRes = await fetch(mmUrl, { method: 'GET', signal: controller?.signal });
          if (mmRes.ok) {
            const mmData = (await mmRes.json()) as {
              responseStatus?: number;
              responseData?: { translatedText?: string };
            };
            const mmText = mmData?.responseData?.translatedText?.trim();
            if (
              mmText &&
              mmData.responseStatus !== 429 &&
              detectLanguage(mmText) === to
            ) {
              return refineContextualTranslation(mmText, to, context);
            }
          }
        } catch {
          // Fall through to Google GTX fallback
        }
      }

      // 4. Google Translate GTX endpoint (great for names + reliable secondary fallback)
      const gtxUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${from}&tl=${to}&dt=t&q=${encodeURIComponent(segment)}`;
      const res = await fetch(gtxUrl, { method: 'GET', signal: controller?.signal });
      if (res.ok) {
        const data = (await res.json()) as [Array<[string, ...unknown[]]>];
        if (Array.isArray(data?.[0])) {
          const joined = data[0]
            .map((part) => (typeof part?.[0] === 'string' ? part[0] : ''))
            .join('')
            .trim();
          if (joined) return refineContextualTranslation(joined, to, context);
        }
      }

      // 5. Final MyMemory try even for name if GTX throttled
      const mmRetry = await fetch(
        `https://api.mymemory.translated.net/get?q=${encodeURIComponent(segment)}&langpair=${from}|${to}`,
        { method: 'GET', signal: controller?.signal },
      );
      if (mmRetry.ok) {
        const mmData = (await mmRetry.json()) as {
          responseData?: { translatedText?: string };
        };
        const mmText = mmData?.responseData?.translatedText?.trim();
        if (mmText) return refineContextualTranslation(mmText, to, context);
      }

      throw new Error('All translation providers unavailable');
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function fetchRemoteSegment(
  segment: string,
  from: LanguageCode,
  to: LanguageCode,
  context: TranslationFieldContext,
): Promise<string> {
  const custom = getTranslationProvider();
  if (custom) {
    const out = await custom.translate(segment, from, to);
    return refineContextualTranslation(out, to, context);
  }
  return fetchContextualTranslation(segment, from, to, context);
}

export async function translateTextBilingual(
  text: string,
  targetLang: LanguageCode,
  context: TranslationFieldContext = 'biography',
): Promise<string> {
  const clean = text.trim();
  if (!clean) return text;

  const sourceLang = detectLanguage(clean);
  if (sourceLang === targetLang) {
    return refineContextualTranslation(clean, targetLang, context);
  }

  hydrateCacheOnce();
  const key = makeCacheKey(clean, sourceLang, targetLang, context);
  const hit = memoryTxCache.get(key);
  if (hit) return refineContextualTranslation(hit, targetLang, context);

  const existingPromise = inflightRequests.get(key);
  if (existingPromise) return existingPromise;

  const job = (async () => {
    try {
      const segments = splitIntoChunks(clean);
      const translatedSegments: string[] = [];
      for (const seg of segments) {
        translatedSegments.push(await fetchRemoteSegment(seg, sourceLang, targetLang, context));
      }
      const joined = refineContextualTranslation(
        translatedSegments.join(' ').trim(),
        targetLang,
        context,
      );
      if (joined && joined !== clean) {
        memoryTxCache.set(key, joined);
        persistCache();
        return joined;
      }
      return clean;
    } catch {
      return clean;
    } finally {
      inflightRequests.delete(key);
    }
  })();

  inflightRequests.set(key, job);
  return job;
}

/**
 * Fetches live English -> Tamil meaning-based translation options for semantic fields
 * (Occupation, Biography, Notes, Epitaph), combining curated archival glossary entries
 * with live Google Translate GTX dictionary/phrase outputs. Never used for Name/Places.
 */
export async function getLiveSemanticTamilSuggestions(
  enText: string,
  context: TranslationFieldContext = 'biography',
): Promise<string[]> {
  if (!isSemanticContext(context)) return [];
  const clean = enText.trim();
  if (!clean || /[\u0B80-\u0BFF]/.test(clean)) return [];

  const syncOptions = getSemanticTamilOptions(clean, context);
  const merged: string[] = [];
  const seen = new Set<string>();
  const add = (val?: string) => {
    const trimmed = val ? refineContextualTranslation(val, 'ta', context).trim() : '';
    if (trimmed && /[\u0B80-\u0BFF]/.test(trimmed) && !seen.has(trimmed)) {
      seen.add(trimmed);
      merged.push(trimmed);
    }
  };

  syncOptions.forEach(add);

  if (typeof fetch === 'undefined' || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return merged.slice(0, 6);
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1800);
    const gtxUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ta&dt=t&dt=bd&q=${encodeURIComponent(clean)}`;
    const res = await fetch(gtxUrl, { method: 'GET', signal: controller.signal });
    clearTimeout(timer);

    if (res.ok) {
      const data = (await res.json()) as [
        Array<[string, ...unknown[]]>?,
        Array<[string, string[]?, ...unknown[]]>?,
      ];
      const primary = Array.isArray(data?.[0])
        ? data[0]
            .map((part) => (typeof part?.[0] === 'string' ? part[0] : ''))
            .join('')
            .trim()
        : '';
      if (primary) {
        const refinedPrimary = refineContextualTranslation(primary, 'ta', context).trim();
        add(refinedPrimary);
        if (/[\u0B80-\u0BFF]/.test(refinedPrimary)) {
          hydrateCacheOnce();
          const key = makeCacheKey(clean, 'en', 'ta', context);
          if (!memoryTxCache.has(key)) {
            memoryTxCache.set(key, refinedPrimary);
            persistCache();
          }
        }
      }
      if (Array.isArray(data?.[1])) {
        for (const bucket of data[1]) {
          if (Array.isArray(bucket?.[1])) {
            for (const syn of bucket[1]) {
              if (typeof syn === 'string') add(syn);
            }
          }
        }
      }
    } else if (merged.length === 0) {
      const fallback = await translateTextBilingual(clean, 'ta', context);
      if (fallback && fallback !== clean) add(fallback);
    }
  } catch {
    if (merged.length === 0) {
      const fallback = await translateTextBilingual(clean, 'ta', context).catch(() => clean);
      if (fallback && fallback !== clean) add(fallback);
    }
  }

  return merged.slice(0, 6);
}

export type TranslatableField = keyof PersonTranslations;

export const TRANSLATABLE_FIELDS: TranslatableField[] = [
  'name',
  'birthPlace',
  'restingPlace',
  'occupation',
  'epitaph',
  'biography',
];

function extractSourceForTarget(
  explicitMap: { en?: string; ta?: string } | undefined,
  scalarValue: string | undefined,
  targetLang: LanguageCode,
): string | undefined {
  const otherLang: LanguageCode = targetLang === 'ta' ? 'en' : 'ta';
  const fromMap = explicitMap?.[otherLang]?.trim();
  if (fromMap) return fromMap;
  const trimmedScalar = scalarValue?.trim();
  if (trimmedScalar && detectLanguage(trimmedScalar) !== targetLang) {
    return trimmedScalar;
  }
  return undefined;
}

/**
 * Ensures meaningful contextual bilingual translations exist on a Person record.
 */
export async function translatePersonFields(
  person: Pick<
    Person,
    'name' | 'biography' | 'epitaph' | 'occupation' | 'birthPlace' | 'restingPlace' | 'translations'
  >,
  targetLang: LanguageCode,
): Promise<PersonTranslations> {
  const nextTranslations: PersonTranslations = {
    ...(person.translations ?? {}),
  };

  let anyUpdated = false;
  for (const field of TRANSLATABLE_FIELDS) {
    const ctx = mapFieldToContext(field);
    const existingMap = { ...(nextTranslations[field] ?? {}) };
    const scalar = field === 'name' ? person.name : person[field];

    if (scalar?.trim()) {
      const detected = detectLanguage(scalar);
      if (!existingMap[detected]?.trim()) {
        existingMap[detected] = scalar.trim();
      }
    }

    if (!existingMap[targetLang]?.trim()) {
      const sourceText = extractSourceForTarget(existingMap, scalar, targetLang);
      if (sourceText) {
        const translated = await translateTextBilingual(sourceText, targetLang, ctx);
        if (translated && translated.trim() && translated !== sourceText) {
          existingMap[targetLang] = translated.trim();
          anyUpdated = true;
        }
      }
    } else if (ctx !== 'name') {
      const refined = refineContextualTranslation(existingMap[targetLang]!, targetLang, ctx);
      if (refined !== existingMap[targetLang]) {
        existingMap[targetLang] = refined;
        anyUpdated = true;
      }
    }

    if (existingMap.en || existingMap.ta) {
      nextTranslations[field] = existingMap;
    }
  }

  return anyUpdated || !person.translations ? nextTranslations : person.translations;
}

export async function translateUnionFields(
  union: Pick<Union, 'location' | 'notes' | 'translations'>,
  targetLang: LanguageCode,
): Promise<NonNullable<Union['translations']>> {
  const nextTx: NonNullable<Union['translations']> = {
    ...(union.translations ?? {}),
  };
  for (const field of ['location', 'notes'] as const) {
    const ctx: TranslationFieldContext = field === 'location' ? 'location' : 'biography';
    const existingMap = { ...(nextTx[field] ?? {}) };
    const scalar = union[field];
    if (scalar?.trim()) {
      const detected = detectLanguage(scalar);
      if (!existingMap[detected]?.trim()) {
        existingMap[detected] = scalar.trim();
      }
    }
    if (!existingMap[targetLang]?.trim()) {
      const src = extractSourceForTarget(existingMap, scalar, targetLang);
      if (src) {
        const translated = await translateTextBilingual(src, targetLang, ctx);
        if (translated && translated.trim() && translated !== src) {
          existingMap[targetLang] = translated.trim();
        }
      }
    }
    if (existingMap.en || existingMap.ta) {
      nextTx[field] = existingMap;
    }
  }
  return nextTx;
}

/**
 * Preserves explicit dual EN/TA inputs on PersonDraft and contextually translates missing pairs.
 */
export async function enrichDraftWithBilingualTranslations(
  draft: PersonDraft,
): Promise<PersonDraft> {
  const nextTranslations: PersonTranslations = {
    ...(draft.translations ?? {}),
  };

  for (const field of TRANSLATABLE_FIELDS) {
    const ctx = mapFieldToContext(field);
    const map = { ...(nextTranslations[field] ?? {}) };
    const scalar = field === 'name' ? draft.name : draft[field];

    if (scalar?.trim()) {
      const detected = detectLanguage(scalar);
      if (!map[detected]?.trim()) {
        map[detected] = scalar.trim();
      }
    }

    const enText = map.en?.trim();
    const taText = map.ta?.trim();

    if (enText && !taText) {
      const translatedTa = await translateTextBilingual(enText, 'ta', ctx);
      if (translatedTa && translatedTa !== enText) {
        map.ta = translatedTa.trim();
      }
    } else if (taText && !enText) {
      const translatedEn = await translateTextBilingual(taText, 'en', ctx);
      if (translatedEn && translatedEn !== taText) {
        map.en = translatedEn.trim();
      }
    }

    if (map.en || map.ta) {
      nextTranslations[field] = map;
    }
  }

  return {
    ...draft,
    name:
      draft.name.trim() ||
      nextTranslations.name?.en?.trim() ||
      nextTranslations.name?.ta?.trim() ||
      '',
    birthPlace:
      draft.birthPlace?.trim() ||
      nextTranslations.birthPlace?.en?.trim() ||
      nextTranslations.birthPlace?.ta?.trim() ||
      undefined,
    restingPlace:
      draft.restingPlace?.trim() ||
      nextTranslations.restingPlace?.en?.trim() ||
      nextTranslations.restingPlace?.ta?.trim() ||
      undefined,
    occupation:
      draft.occupation?.trim() ||
      nextTranslations.occupation?.en?.trim() ||
      nextTranslations.occupation?.ta?.trim() ||
      undefined,
    epitaph:
      draft.epitaph?.trim() ||
      nextTranslations.epitaph?.en?.trim() ||
      nextTranslations.epitaph?.ta?.trim() ||
      undefined,
    biography:
      draft.biography?.trim() ||
      nextTranslations.biography?.en?.trim() ||
      nextTranslations.biography?.ta?.trim() ||
      undefined,
    translations: nextTranslations,
  };
}

export async function enrichUnionDraftWithBilingualTranslations(
  draft: UnionDraft,
): Promise<UnionDraft> {
  const nextTx: NonNullable<UnionDraft['translations']> = {
    ...(draft.translations ?? {}),
  };

  for (const field of ['location', 'notes'] as const) {
    const ctx: TranslationFieldContext = field === 'location' ? 'location' : 'biography';
    const map = { ...(nextTx[field] ?? {}) };
    const scalar = draft[field];
    if (scalar?.trim()) {
      const detected = detectLanguage(scalar);
      if (!map[detected]?.trim()) map[detected] = scalar.trim();
    }
    if (map.en?.trim() && !map.ta?.trim()) {
      const ta = await translateTextBilingual(map.en.trim(), 'ta', ctx);
      if (ta && ta !== map.en.trim()) map.ta = ta.trim();
    } else if (map.ta?.trim() && !map.en?.trim()) {
      const en = await translateTextBilingual(map.ta.trim(), 'en', ctx);
      if (en && en !== map.ta.trim()) map.en = en.trim();
    }
    if (map.en || map.ta) nextTx[field] = map;
  }

  return {
    ...draft,
    location:
      draft.location?.trim() || nextTx.location?.en?.trim() || nextTx.location?.ta?.trim() || undefined,
    notes: draft.notes?.trim() || nextTx.notes?.en?.trim() || nextTx.notes?.ta?.trim() || undefined,
    translations: nextTx,
  };
}
