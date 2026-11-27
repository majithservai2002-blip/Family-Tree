import {
  getCachedTranslation,
  isGlossaryOrCachedTranslationMatch,
  lookupEnglishConceptsForTamil,
  lookupSemanticMeaningsForWord,
  getSemanticTamilOptions,
  type TranslationFieldContext,
} from '../services/translationService';
import { getLocalTamilTransliterations } from '../services/transliterationService';
import type { LanguageCode, PersonDraft } from '../types/lineage';

export type CrossLingualFieldKind =
  | 'name'
  | 'birthPlace'
  | 'restingPlace'
  | 'occupation'
  | 'biography'
  | 'location'
  | 'notes';

export interface CrossLingualValidationResult {
  valid: boolean;
  score: number;
  suggestedTamil?: string;
  errorMessage?: string;
  needsLiveVerification?: boolean;
}

const INDEPENDENT_VOWELS: Record<string, string> = {
  அ: 'a',
  ஆ: 'aa',
  இ: 'i',
  ஈ: 'ii',
  உ: 'u',
  ஊ: 'uu',
  எ: 'e',
  ஏ: 'ee',
  ஐ: 'ai',
  ஒ: 'o',
  ஓ: 'oo',
  ஔ: 'au',
};

const BASE_CONSONANTS: Record<string, string> = {
  க: 'k',
  ங: 'ng',
  ச: 's',
  ஞ: 'nj',
  ட: 't',
  ண: 'n',
  த: 't',
  ந: 'n',
  ன: 'n',
  ப: 'p',
  ம: 'm',
  ய: 'y',
  ர: 'r',
  ற: 'r',
  ல: 'l',
  ள: 'l',
  ழ: 'l',
  வ: 'v',
  ஜ: 'j',
  ஷ: 's',
  ஸ: 's',
  ஹ: 'h',
};

const VOWEL_SIGNS: Record<string, string> = {
  '\u0BBE': 'aa', // ா
  '\u0BBF': 'i', // ி
  '\u0BC0': 'ii', // ீ
  '\u0BC1': 'u', // ு
  '\u0BC2': 'uu', // ூ
  '\u0BC6': 'e', // ெ
  '\u0BC7': 'ee', // ே
  '\u0BC8': 'ai', // ை
  '\u0BCA': 'o', // ொ
  '\u0BCB': 'oo', // ோ
  '\u0BCC': 'au', // ௌ
};

const PULLI = '\u0BCD';
const AYTHAM = '\u0B83';

const STOP_WORDS = new Set([
  'a',
  'an',
  'the',
  'of',
  'and',
  'de',
  'du',
  'la',
  'le',
  'des',
  'in',
  'at',
  'on',
  'for',
  'to',
  'with',
  '&',
]);

/**
 * Shared multilingual equivalence groups covering archival roles, resting places,
 * and South Indian / European city aliases that deviate phonetically across scripts.
 */
const SEMANTIC_CONCEPT_GROUPS: ReadonlyArray<ReadonlyArray<string>> = [
  ['cemetery', 'cimetiere', 'graveyard', 'burial', 'memorial', 'tombe', 'கல்லறை', 'நினைவிடம்', 'சமாதி'],
  ['monument', 'shrine', 'நினைவுச்சின்னம்', 'நினைவகம்'],
  ['hospital', 'clinic', 'மருத்துவமனை'],
  ['temple', 'kovil', 'koil', 'கோவில்', 'கோயில்'],
  ['church', 'cathedral', 'chapel', 'தேவாலயம்'],
  ['river', 'ஆறு', 'நதி'],
  ['lake', 'ஏரி'],
  ['mountain', 'hill', 'mount', 'மலை'],
  ['village', 'town', 'city', 'கிராமம்', 'நகரம்', 'ஊர்', 'பட்டி'],
  ['road', 'street', 'avenue', 'rue', 'lane', 'சாலை', 'சாலையில்', 'தெரு', 'வீதி'],
  ['garden', 'park', 'தோட்டம்', 'பூங்கா'],
  ['bay', 'gulf', 'harbor', 'port', 'வளைகுடா', 'விரிகுடா', 'துறைமுகம்'],
  ['north', 'வட', 'வடக்கு'],
  ['south', 'தென்', 'தெற்கு'],
  ['east', 'கிழக்கு', 'கிழக்காசிய'],
  ['west', 'மேற்கு'],
  ['coimbatore', 'kovai', 'கோயம்புத்தூர்', 'கோவை'],
  ['chennai', 'madras', 'சென்னை', 'மெட்ராஸ்'],
  ['tiruchirappalli', 'trichy', 'திருச்சி', 'திருச்சிராப்பள்ளி'],
  ['ooty', 'udhagamandalam', 'oothacamund', 'ஊட்டி', 'உதகமண்டலம்'],
  ['puducherry', 'pondicherry', 'புதுச்சேரி', 'பாண்டிச்சேரி'],
  ['kanyakumari', 'cape', 'comorin', 'கன்னியாகுமரி'],
  ['sweden', 'சுவீடன்', 'ஸ்வீடன்'],
  ['france', 'பிரான்ஸ்', 'பிரான்சில்'],
  ['japan', 'ஜப்பான்'],
  ['germany', 'ஜெர்மனி'],
  ['scotland', 'ஸ்காட்லாந்து'],
  ['czechia', 'czech', 'செக்', 'குடியரசு'],
  ['canada', 'கனடா'],
  ['america', 'usa', 'அமெரிக்கா'],
  ['india', 'bharat', 'இந்தியா'],
  ['england', 'new', 'இங்கிலாந்து', 'நியூ'],
  ['master', 'chief', 'head', 'lead', 'தலைமை', 'தலைமைக்'],
  ['horologist', 'watchmaker', 'clockmaker', 'கடிகாரக்', 'கடிகார', 'கடிகாரப்'],
  ['architect', 'architectural', 'architecture', 'கட்டிடக்கலைஞர்', 'கட்டிடக்கலை', 'கட்டிடக்கலைப்'],
  ['historian', 'history', 'வரலாற்றாசிரியர்', 'வரலாற்று'],
  ['professor', 'பேராசிரியர்'],
  ['teacher', 'educator', 'ஆசிரியர்', 'கற்பித்த', 'கற்பித்தார்'],
  ['doctor', 'physician', 'மருத்துவர்'],
  ['engineer', 'engineering', 'பொறியாளர்'],
  ['designer', 'வடிவமைப்பாளர்'],
  ['curator', 'காப்பாளர்', 'பொறுப்பாளராகப்'],
  ['archivist', 'archive', 'ஆவணக்', 'ஆவணமாக'],
  ['editor', 'பதிப்பாசிரியர்', 'பதிப்பித்தபோது'],
  ['essayist', 'writer', 'author', 'கட்டுரையாளர்', 'எழுத்தாளர்'],
  ['conservatory', 'traditional', 'heritage', 'மரபு', 'மரபுக்'],
  ['pianist', 'piano', 'பியானோ'],
  ['violinist', 'violin', 'வயலின்'],
  ['cellist', 'cello', 'செல்லோ'],
  ['composer', 'music', 'musician', 'இசையமைப்பாளர்', 'இசை', 'இசைக்', 'நிகழ்ச்சி'],
  ['botanical', 'botanist', 'flora', 'தாவரவியல்', 'தாவரவியலாளர்', 'தாவரங்களைப்', 'மலர்களை'],
  ['illustrator', 'painter', 'artist', 'artisan', 'ஓவியர்', 'கலைஞர்'],
  ['naval', 'maritime', 'marine', 'sea', 'seas', 'ocean', 'oceans', 'coastal', 'coast', 'sailor', 'mariner', 'fisherman', 'seafarer', 'ship', 'boat', 'கப்பல்', 'கடல்', 'கடலில்', 'கடற்கரை', 'கடலோடி', 'பெருங்கடல்', 'சமுத்திரம்', 'மாலுமி', 'மீனவர்', 'படகு'],
  ['structural', 'கட்டமைப்பு', 'கட்டமைப்புப்'],
  ['bridge', 'பால'],
  ['bookbinder', 'books', 'book', 'நூல்', 'புத்தகம்', 'புத்தகங்கள்', 'கட்டமைப்பாளர்', 'குறிப்பேடுகள்', 'குறிப்பேடுகளையும்'],
  ['literary', 'இலக்கிய', 'இலக்கியப்'],
  ['ceramicist', 'kiln', 'மட்பாண்டக்', 'மட்பாண்டக்'],
  ['museum', 'அருங்காட்சியக', 'அருங்காட்சியகக்', 'அருங்காட்சியகத்தில்'],
  ['luthier', 'நரம்பிசைக்', 'கருவித்', 'தச்சர்'],
  ['cartographer', 'map', 'வரைபட', 'வரைபடங்களையும்'],
  ['typographer', 'type', 'எழுத்துரு'],
  ['acoustic', 'ஒலியியல்', 'எதிரொலியுடன்'],
  ['ecologist', 'ecology', 'சூழலியல்'],
  ['researcher', 'scientist', 'naturalist', 'astronomer', 'ஆய்வாளர்', 'அறிவியலாளர்', 'விஞ்ஞானி', 'வானியல்', 'ஆர்வலர்', 'இயற்கை'],
  ['portrait', 'உருவப்பட', 'உருவப்படப்'],
  ['photographer', 'photography', 'புகைப்படக்', 'புகைப்படங்களை'],
  ['environmental', 'conservation', 'சுற்றுச்சூழல்', 'பாதுகாப்பு'],
  ['attorney', 'lawyer', 'advocate', 'judge', 'வழக்கறிஞர்', 'சட்ட', 'நீதிபதி'],
  ['solar', 'சூரிய'],
  ['microgrid', 'குறு-மின்னாற்றல்', 'மின்னாற்றல்'],
  ['librarian', 'library', 'நூலகர்', 'நூலகம்', 'நூலகத்தில்'],
  ['farmer', 'farmers', 'farming', 'farm', 'agriculture', 'agricultural', 'agriculturist', 'cultivator', 'cultivate', 'crop', 'crops', 'harvest', 'peasant', 'உழவர்', 'உழவு', 'விவசாயி', 'விவசாயிகள்', 'விவசாயம்', 'விவசாய', 'விவசாயப்', 'வேளாண்மை', 'வேளாண்', 'பண்ணை', 'பண்ணையாளர்', 'வயல்', 'பயிர்'],
  ['student', 'young', 'மாணவர்', 'மாணவி', 'இளம்'],
  ['poet', 'கவிஞர்'],
  ['homemaker', 'housewife', 'இல்லத்தரசி'],
  ['merchant', 'business', 'businessman', 'businesswoman', 'trader', 'shopkeeper', 'வணிகர்', 'வணிகம்', 'தொழில்', 'தொழிலதிபர்', 'வியாபாரி', 'கடைக்காரர்'],
  ['carpenter', 'தச்சர்'],
  ['blacksmith', 'goldsmith', 'கொல்லர்', 'பொற்கொல்லர்'],
  ['weaver', 'tailor', 'potter', 'mason', 'நெசவாளர்', 'தையல்காரர்', 'குயவர்', 'கொத்தனார்'],
  ['driver', 'pilot', 'mechanic', 'electrician', 'plumber', 'ஓட்டுநர்', 'விமானி', 'மின்சாரப்', 'குழாய்'],
  ['nurse', 'pharmacist', 'dentist', 'செவிலியர்', 'மருந்தாளர்'],
  ['soldier', 'officer', 'police', 'leader', 'வீரர்', 'அதிகாரி', 'காவலர்', 'தலைவர்'],
  ['cook', 'chef', 'baker', 'gardener', 'சமையல்காரர்', 'தோட்டக்காரர்'],
  ['accountant', 'banker', 'clerk', 'manager', 'director', 'founder', 'கணக்காளர்', 'வங்கியாளர்', 'எழுத்தர்', 'மேலாளர்', 'இயக்குநர்', 'நிறுவனர்'],
  ['singer', 'dancer', 'actor', 'journalist', 'பாடகர்', 'நடனக்', 'நடிகர்', 'பத்திரிகையாளர்', 'இதழாளர்'],
  ['worker', 'employee', 'volunteer', 'retired', 'service', 'work', 'worked', 'தொழிலாளர்', 'பணியாளர்', 'ஊழியர்', 'தன்னார்வலர்', 'சேவை', 'பணி', 'வேலை', 'பணியாற்றினார்'],
  ['life', 'family', 'home', 'house', 'born', 'lived', 'studied', 'built', 'loved', 'helped', 'devoted', 'வாழ்க்கை', 'குடும்பம்', 'வீடு', 'இல்லம்', 'பிறந்தார்', 'வாழ்ந்தார்', 'பயின்றார்', 'கட்டினார்', 'நேசித்தார்', 'உதவினார்'],
  ['water', 'rain', 'forest', 'tree', 'earth', 'sky', 'sun', 'moon', 'star', 'land', 'gold', 'silver', 'peace', 'love', 'truth', 'knowledge', 'wisdom', 'நீர்', 'தண்ணீர்', 'மழை', 'காடு', 'வனம்', 'மரம்', 'பூமி', 'வானம்', 'சூரியன்', 'நிலவு', 'நிலம்', 'தங்கம்', 'வெள்ளி', 'அமைதி', 'அன்பு', 'உண்மை', 'அறிவு', 'ஞானம்'],
  ['advocate', 'trust', 'அறக்கட்டளைகளுக்குச்'],
  ['chamber', 'ensembles', 'குழுக்களில்'],
  ['tamil', 'scholar', 'தமிழாசிரியர்', 'தமிழ்', 'அறிஞர்', 'புலவர்'],
  ['palm', 'leaf', 'manuscript', 'manuscripts', 'ஓலைச்சுவடி', 'ஓலைச்சுவடிகளைத்'],
  ['veena', 'வீணை'],
  ['classical', 'மரபு', 'சங்கத்'],
  ['systems', 'software', 'மென்பொருள்', 'கட்டமைப்பாளர்', 'கட்டமைப்புகளை'],
  ['typeface', 'font', 'எழுத்துரு', 'எழுத்துருக்களையும்'],
  ['community', 'social', 'activist', 'சமூக', 'சேவகர்', 'ஆர்வலர்'],
  ['tamilnadu', 'tamil', 'nadu', 'தமிழ்நாடு', 'தமிழகக்'],
  ['school', 'college', 'university', 'education', 'பள்ளி', 'கல்லூரி', 'பல்கலைக்கழகம்', 'கல்வி'],
];

const TOKEN_CONCEPT_INDEX = new Map<string, number[]>();
SEMANTIC_CONCEPT_GROUPS.forEach((group, groupIdx) => {
  for (const term of group) {
    const key = term.toLowerCase();
    const list = TOKEN_CONCEPT_INDEX.get(key) ?? [];
    list.push(groupIdx);
    TOKEN_CONCEPT_INDEX.set(key, list);
  }
});

/**
 * Converts Tamil script syllables (\u0B80-\u0BFF) into deterministic phonetic Latin text.
 */
export function romanizeTamilToLatin(text: string): string {
  const chars = Array.from(text);
  let out = '';

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const next = chars[i + 1];
    const next2 = chars[i + 2];

    // Special Grantha/Tamil ligature: ஸ்ரீ -> sri
    if (ch === 'ஸ' && next === PULLI && next2 === 'ர' && chars[i + 3] === '\u0BC0') {
      out += 'sri';
      i += 3;
      continue;
    }

    // Aytham + Pa (ஃப -> f), Aytham + Ja (ஃஜ -> z)
    if (ch === AYTHAM && next === 'ப') {
      if (next2 && next2 in VOWEL_SIGNS) {
        out += 'f' + VOWEL_SIGNS[next2];
        i += 2;
      } else if (next2 === PULLI) {
        out += 'f';
        i += 2;
      } else {
        out += 'fa';
        i += 1;
      }
      continue;
    }

    if (ch in INDEPENDENT_VOWELS) {
      out += INDEPENDENT_VOWELS[ch];
      continue;
    }

    if (ch in BASE_CONSONANTS) {
      const base = BASE_CONSONANTS[ch];
      if (next === PULLI) {
        out += base;
        i += 1;
      } else if (next && next in VOWEL_SIGNS) {
        out += base + VOWEL_SIGNS[next];
        i += 1;
      } else {
        out += base + 'a';
      }
      continue;
    }

    if (ch === AYTHAM) {
      out += 'h';
      continue;
    }

    if (ch in VOWEL_SIGNS) {
      out += VOWEL_SIGNS[ch];
      continue;
    }

    out += ch;
  }

  return out;
}

/**
 * Produces normalized phonetic string and vowel-initial consonant skeleton
 * across both English and Tamil inputs so equivalents align identically.
 */
export function toPhoneticSkeleton(text: string): {
  syllabic: string;
  skeleton: string;
} {
  const hasTamil = /[\u0B80-\u0BFF]/.test(text);
  let raw = hasTamil ? romanizeTamilToLatin(text) : text;

  raw = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  // Phonetic equivalences across English / French / Tamil loanwords & romanizations
  const syllabic = raw
    .replace(/[^a-z0-9]/g, '')
    .replace(/y$/g, 'i')
    .replace(/eaux?/g, 'o')
    .replace(/igh/g, 'ai')
    .replace(/oix/g, 'oa')
    .replace(/ois/g, 'oa')
    .replace(/ough/g, 'o')
    .replace(/augh/g, 'a')
    .replace(/gh/g, '')
    .replace(/ph/g, 'p')
    .replace(/qu/g, 'k')
    .replace(/ck/g, 'k')
    .replace(/ksh|tch|ts|ch|sh/g, 's')
    .replace(/x/g, 'ks')
    .replace(/zh/g, 'l')
    .replace(/th|dh/g, 't')
    .replace(/kh|g/g, 'k')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/c/g, 'k')
    .replace(/[bf]/g, 'p')
    .replace(/w/g, 'v')
    .replace(/d/g, 't')
    .replace(/z/g, 's')
    .replace(/nj/g, 'n')
    .replace(/j/g, 's')
    .replace(/([a-z])\1+/g, '$1');

  if (!syllabic) {
    return { syllabic: '', skeleton: '' };
  }

  // Keep leading vowel marker so vowel-initial words (e.g. "Alagumalai") stay distinct from
  // consonant-initial words (e.g. "Kamatchi"), while folding internal unstressed vowels.
  const lead = /^[aeiou]/.test(syllabic) ? syllabic[0] : '';
  const cons = syllabic.replace(/[aeiouyh]/g, '').replace(/([a-z0-9])\1+/g, '$1');
  const skeleton = `${lead}${cons || syllabic}`;

  return { syllabic, skeleton };
}

function normalizedSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const m = a.length;
  const n = b.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);

  for (let i = 1; i <= m; i++) {
    let prevDiag = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prevDiag + cost);
      prevDiag = temp;
    }
  }

  const dist = dp[n];
  return Math.max(0, 1 - dist / Math.max(m, n));
}

function isSemanticMeaningField(field: CrossLingualFieldKind): boolean {
  return field === 'occupation' || field === 'biography' || field === 'notes';
}

function toTranslationContext(field: CrossLingualFieldKind): TranslationFieldContext {
  if (field === 'name') return 'name';
  if (field === 'occupation') return 'occupation';
  if (field === 'birthPlace' || field === 'restingPlace' || field === 'location') {
    return 'location';
  }
  return 'biography';
}

function expandSemanticForms(raw: string, isTamil: boolean): string[] {
  const clean = raw.trim().toLowerCase();
  if (!clean) return [];
  const forms = new Set<string>([clean]);

  if (!isTamil) {
    if (clean.endsWith('ing') && clean.length > 5) {
      const stem = clean.slice(0, -3);
      forms.add(stem);
      forms.add(`${stem}e`);
      forms.add(`${stem}er`);
    }
    if (clean.endsWith('ied') && clean.length > 4) {
      forms.add(`${clean.slice(0, -3)}y`);
    } else if (clean.endsWith('ed') && clean.length > 4) {
      const stem = clean.slice(0, -2);
      forms.add(stem);
      forms.add(`${stem}e`);
    }
    if (clean.endsWith('ers') && clean.length > 4) {
      forms.add(clean.slice(0, -1));
      forms.add(clean.slice(0, -3));
    } else if (clean.endsWith('ies') && clean.length > 4) {
      forms.add(`${clean.slice(0, -3)}y`);
    } else if (clean.endsWith('es') && clean.length > 4) {
      forms.add(clean.slice(0, -2));
    } else if (clean.endsWith('s') && clean.length > 3) {
      forms.add(clean.slice(0, -1));
    }
    return Array.from(forms);
  }

  // Strip common Tamil agglutinative suffixes so inflected Tamil words align with base roots
  const mReplacements = ['த்தில்', 'த்தை', 'த்தின்', 'த்திற்கு', 'த்தால்', 'த்தோடு', 'த்திலிருந்து'];
  for (const sfx of mReplacements) {
    if (clean.endsWith(sfx) && clean.length > sfx.length + 2) {
      forms.add(`${clean.slice(0, -sfx.length)}ம்`);
      forms.add(clean.slice(0, -sfx.length));
    }
  }
  const plainSuffixes = ['இலிருந்து', 'லிருந்து', 'உடன்', 'க்காக', 'யாக', 'ஆக', 'ஆன', 'ஆல்', 'இல்', 'க்கு', 'உக்கு', 'கள்', 'இன்', 'உம்', 'ஐ'];
  for (const sfx of plainSuffixes) {
    if (clean.endsWith(sfx) && clean.length > sfx.length + 1) {
      const stripped = clean.slice(0, -sfx.length);
      forms.add(stripped);
      if (stripped.endsWith('த்') || stripped.endsWith('க்') || stripped.endsWith('ப்')) {
        forms.add(stripped.slice(0, -2));
      }
      if (stripped.endsWith('ய')) {
        forms.add(`${stripped.slice(0, -1)}ம்`);
      }
    }
  }
  // Common orthographic suffix patterns in Unicode (e.g. கடலில் ends with ில், விவசாயியாக ends with ியாக)
  if (clean.endsWith('\u0BBF\u0BB2\u0BCD') && clean.length > 3) {
    // -ில் -> -ல்
    forms.add(`${clean.slice(0, -2)}\u0BCD`);
  }
  if (clean.endsWith('\u0BAF\u0BBE\u0B95') && clean.length > 4) {
    // -யாக -> -ி / -ம்
    const base = clean.slice(0, -3);
    forms.add(`${base}\u0BBF`);
    forms.add(`${base}\u0BAE\u0BCD`);
  }
  if ((clean.endsWith('\u0BC1\u0B95\u0BCD\u0B95\u0BC1') || clean.endsWith('\u0B95\u0BCD\u0B95\u0BC1')) && clean.length > 4) {
    forms.add(clean.replace(/[\u0BC1\u0BBE\u0BBF]?\u0B95\u0BCD\u0B95\u0BC1$/, ''));
  }

  return Array.from(forms);
}

function tokensShareConcept(rawEn: string, rawTa: string, semanticField = false): boolean {
  if (!semanticField) {
    const enGroups = TOKEN_CONCEPT_INDEX.get(rawEn.toLowerCase());
    const taGroups = TOKEN_CONCEPT_INDEX.get(rawTa.toLowerCase());
    if (!enGroups || !taGroups) return false;
    return enGroups.some((g) => taGroups.includes(g));
  }

  const enForms = expandSemanticForms(rawEn, false);
  const taForms = expandSemanticForms(rawTa, true);

  for (const ef of enForms) {
    const enGroups = TOKEN_CONCEPT_INDEX.get(ef);
    for (const tf of taForms) {
      const taGroups = TOKEN_CONCEPT_INDEX.get(tf);
      if (enGroups && taGroups && enGroups.some((g) => taGroups.includes(g))) {
        return true;
      }
      if (lookupSemanticMeaningsForWord(ef).includes(tf)) {
        return true;
      }
      if (lookupEnglishConceptsForTamil(tf).includes(ef)) {
        return true;
      }
    }
  }

  return false;
}

function computeTokenSimilarity(rawEn: string, rawTa: string, semanticField = false): number {
  const cleanEn = rawEn.trim();
  const cleanTa = rawTa.trim();
  if (!cleanEn || !cleanTa) return 0;
  if (cleanEn.toLowerCase() === cleanTa.toLowerCase()) return 1;
  if (tokensShareConcept(cleanEn, cleanTa, semanticField)) return 1;

  // Semantic fields must check cached word translations before falling back to phonetic heuristics
  if (semanticField) {
    const cachedWordTa = getCachedTranslation(cleanEn, 'ta', 'biography');
    if (cachedWordTa && expandSemanticForms(cleanTa, true).some((f) => f === cachedWordTa.trim())) {
      return 1;
    }
  }

  // Curated exact transliteration check (handles dialectical spellings like Coimbatore/கோவை)
  const localSug = getLocalTamilTransliterations(cleanEn.replace(/[^a-zA-Z]/g, ''), 'name');
  if (localSug.some((s) => s === cleanTa)) return 1;

  const pEn = toPhoneticSkeleton(cleanEn);
  const pTa = toPhoneticSkeleton(cleanTa);
  if (!pEn.syllabic || !pTa.syllabic) return 0;

  const syllScore = normalizedSimilarity(pEn.syllabic, pTa.syllabic);
  const skelScore = normalizedSimilarity(pEn.skeleton, pTa.skeleton);
  let combined = 0.58 * skelScore + 0.42 * syllScore;

  // Guard short single tokens against accidental subsequence overlap when onset class differs
  const enStartsVowel = /^[aeiou]/i.test(pEn.syllabic);
  const taStartsVowel = /^[aeiou]/i.test(pTa.syllabic);
  if (enStartsVowel !== taStartsVowel && combined < 0.72) {
    combined *= 0.75;
  }

  return combined;
}

function tokenizeWords(input: string): string[] {
  return input
    .split(/[\s,.;:()/\\\-–—'"‘’“”]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0 && !STOP_WORDS.has(t.toLowerCase()));
}

function buildSuggestedTamilHint(englishText: string, field: CrossLingualFieldKind): string | undefined {
  if (isSemanticMeaningField(field)) {
    const ctx = toTranslationContext(field);
    const semanticSug = getSemanticTamilOptions(englishText, ctx)[0];
    if (semanticSug) return semanticSug;
    const cached = getCachedTranslation(englishText.trim(), 'ta', ctx);
    if (cached && /[\u0B80-\u0BFF]/.test(cached)) return cached.trim();
    return undefined;
  }

  const words = englishText
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-zA-Z]/g, ''))
    .filter(Boolean);
  if (words.length === 0) return undefined;
  const parts = words
    .map((w) => getLocalTamilTransliterations(w, 'name')[0])
    .filter(Boolean);
  return parts.length > 0 ? parts.join(' ') : undefined;
}

function hasCachedSemanticAgreement(
  enTrim: string,
  taTrim: string,
  enTokens: string[],
  taTokens: string[],
  ctx: TranslationFieldContext,
): { matched?: boolean; cachedTa?: string } {
  const cachedTa = getCachedTranslation(enTrim, 'ta', ctx);
  const cachedEn = getCachedTranslation(taTrim, 'en', ctx);

  if (
    cachedTa &&
    /[\u0B80-\u0BFF]/.test(cachedTa) &&
    /[\u0B80-\u0BFF]/.test(taTrim)
  ) {
    const cTokens = tokenizeWords(cachedTa);
    if (cTokens.length > 0) {
      const taScores = taTokens.map((t) =>
        Math.max(
          ...cTokens.map((ct) => {
            const tForms = expandSemanticForms(t, true);
            const cForms = expandSemanticForms(ct, true);
            if (tForms.some((tf) => cForms.includes(tf))) return 1;
            const rt = toPhoneticSkeleton(t).syllabic;
            const rc = toPhoneticSkeleton(ct).syllabic;
            return rt && rc ? normalizedSimilarity(rt, rc) : 0;
          }),
        ),
      );
      const avg = taScores.reduce((a, b) => a + b, 0) / taScores.length;
      if (avg >= 0.55) {
        return { matched: true, cachedTa: cachedTa.trim() };
      }
    }
  }

  if (cachedEn && cachedEn.trim().toLowerCase() !== taTrim.toLowerCase()) {
    const cTokens = tokenizeWords(cachedEn);
    if (cTokens.length > 0) {
      const enScores = enTokens.map((e) =>
        Math.max(
          ...cTokens.map((ce) => {
            const eForms = expandSemanticForms(e, false);
            const cForms = expandSemanticForms(ce, false);
            if (eForms.some((ef) => cForms.includes(ef))) return 1;
            return normalizedSimilarity(e.toLowerCase(), ce.toLowerCase());
          }),
        ),
      );
      const avg = enScores.reduce((a, b) => a + b, 0) / enScores.length;
      if (avg >= 0.55) {
        return { matched: true, cachedTa: cachedTa?.trim() };
      }
    }
  }

  if (cachedTa || cachedEn) {
    return { matched: false, cachedTa: cachedTa?.trim() };
  }
  return { matched: undefined };
}

/**
 * Strictly validates that non-empty English and Tamil inputs share a phonetic root (for Names/Places)
 * or a semantic meaning / bidirectional translation match (for Occupation/Biography/Notes).
 */
export function validateCrossLingualPair(
  primaryEn: string,
  secondaryTa: string,
  field: CrossLingualFieldKind,
  lang: LanguageCode = 'en',
): CrossLingualValidationResult {
  const enTrim = primaryEn.trim();
  const taTrim = secondaryTa.trim();

  if (!enTrim || !taTrim) {
    return { valid: true, score: 1 };
  }

  if (enTrim.toLowerCase() === taTrim.toLowerCase()) {
    return { valid: true, score: 1 };
  }

  if (isGlossaryOrCachedTranslationMatch(enTrim, taTrim, field)) {
    return { valid: true, score: 1 };
  }

  const enTokens = tokenizeWords(enTrim);
  const taTokens = tokenizeWords(taTrim);
  if (enTokens.length === 0 || taTokens.length === 0) {
    return { valid: true, score: 1 };
  }

  const semanticField = isSemanticMeaningField(field);
  const txCtx = toTranslationContext(field);

  if (semanticField) {
    const liveCacheCheck = hasCachedSemanticAgreement(
      enTrim,
      taTrim,
      enTokens,
      taTokens,
      txCtx,
    );
    if (liveCacheCheck.matched === true) {
      return { valid: true, score: 1 };
    }
  }

  // Compound join check (e.g. "AjithKumar" vs "அஜித் குமார்")
  const compoundScore = computeTokenSimilarity(enTokens.join(''), taTokens.join(''), semanticField);

  const enBestScores = enTokens.map((et) =>
    Math.max(...taTokens.map((tt) => computeTokenSimilarity(et, tt, semanticField))),
  );
  const taBestScores = taTokens.map((tt) =>
    Math.max(...enTokens.map((et) => computeTokenSimilarity(et, tt, semanticField))),
  );

  const avgEn = enBestScores.reduce((a, b) => a + b, 0) / enBestScores.length;
  const avgTa = taBestScores.reduce((a, b) => a + b, 0) / taBestScores.length;
  const meanScore = Math.max(compoundScore, (avgEn + avgTa) / 2);

  const matchedEnFrac =
    enBestScores.filter((s) => s >= 0.48).length / enBestScores.length;
  const matchedTaFrac =
    taBestScores.filter((s) => s >= 0.48).length / taBestScores.length;
  const minMatchedFrac = Math.min(matchedEnFrac, matchedTaFrac);

  // Longer natural-language biography/notes allow semantic paraphrasing when coherent keywords/years align
  if (field === 'biography' || field === 'notes') {
    if (enTokens.length >= 5 && taTokens.length >= 4) {
      const hasAnyBridge =
        meanScore >= 0.25 ||
        enBestScores.some((s) => s >= 0.65) ||
        compoundScore >= 0.3;
      if (hasAnyBridge) {
        return { valid: true, score: meanScore };
      }
    }
  }

  let isValid = false;
  if (enTokens.length === 1 && taTokens.length === 1) {
    isValid = Math.max(meanScore, compoundScore) >= 0.56;
  } else if (
    (field === 'location' || field === 'birthPlace' || field === 'restingPlace') &&
    ((enTokens.length >= 2 && taTokens.length === 1 && avgTa >= 0.85) ||
      (taTokens.length >= 2 && enTokens.length === 1 && avgEn >= 0.85))
  ) {
    isValid = true;
  } else if (enTokens.length <= 2 && taTokens.length <= 2) {
    const minToken = Math.min(...enBestScores, ...taBestScores);
    isValid =
      compoundScore >= 0.72 || (meanScore >= 0.54 && minToken >= 0.4);
  } else {
    isValid =
      compoundScore >= 0.68 || (meanScore >= 0.52 && minMatchedFrac >= 0.5);
    // For multi-word personal names, also reject clear first-name replacement (e.g. "Alagumalai Henri" vs "ஜூலியன் ஹென்றி")
    if (
      isValid &&
      field === 'name' &&
      enTokens.length === taTokens.length &&
      enTokens.length >= 2 &&
      compoundScore < 0.75
    ) {
      const firstTokenScore = computeTokenSimilarity(enTokens[0], taTokens[0]);
      if (firstTokenScore < 0.35 && enBestScores[0] < 0.38) {
        isValid = false;
      }
    }
  }

  if (isValid) {
    return { valid: true, score: meanScore };
  }

  // For semantic fields where EN or TA has genuine meaning not yet in static glossary, allow
  // async translation lookup in the editor before rejecting valid Tamil prose, unless:
  // - the Tamil field contains non-Tamil ASCII text (e.g., "KADAL" / "Kamatchi"), OR
  // - the English word already has a curated/cached semantic concept that disagrees, OR
  // - cached bidirectional translation already proved a mismatch.
  if (semanticField) {
    const hasTamilScript = /[\u0B80-\u0BFF]/.test(taTrim);
    const enKnownConcept = enTokens.some(
      (et) =>
        expandSemanticForms(et, false).some(
          (ef) => TOKEN_CONCEPT_INDEX.has(ef) || lookupSemanticMeaningsForWord(ef).length > 0,
        ),
    );
    const cachedKnownTa = getCachedTranslation(enTrim, 'ta', txCtx);
    const cachedKnownEn = getCachedTranslation(taTrim, 'en', txCtx);
    const alreadyProvedMismatch =
      !hasTamilScript ||
      enKnownConcept ||
      Boolean(cachedKnownTa && /[\u0B80-\u0BFF]/.test(cachedKnownTa)) ||
      Boolean(cachedKnownEn);

    if (!alreadyProvedMismatch) {
      return {
        valid: true,
        score: meanScore,
        needsLiveVerification: true,
      };
    }
  }

  const suggestedTamil = buildSuggestedTamilHint(enTrim, field);
  const errorMessage =
    lang === 'ta'
      ? `மொழி பொருத்தமின்மை: "${taTrim}" என்பது "${enTrim}" என்பதன் ஒலிப்பு அல்லது பொருளுடன் ஒத்துப்போகவில்லை.`
      : `Language mismatch: "${taTrim}" does not phonetically or semantically match "${enTrim}".`;

  return {
    valid: false,
    score: meanScore,
    suggestedTamil,
    errorMessage,
  };
}

export function validatePersonDraftLinguisticSync(
  draft: PersonDraft,
  options?: {
    secondParentDraft?: PersonDraft;
    includeSecondParent?: boolean;
    unionLocationEn?: string;
    unionLocationTa?: string;
  },
  lang: LanguageCode = 'en',
): Record<string, CrossLingualValidationResult> {
  const results: Record<string, CrossLingualValidationResult> = {};
  const check = (
    key: string,
    enVal: string | undefined,
    taVal: string | undefined,
    field: CrossLingualFieldKind,
  ) => {
    const res = validateCrossLingualPair(enVal ?? '', taVal ?? '', field, lang);
    if (!res.valid) {
      results[key] = res;
    }
  };

  check('name', draft.translations?.name?.en, draft.translations?.name?.ta, 'name');
  check(
    'birthPlace',
    draft.translations?.birthPlace?.en,
    draft.translations?.birthPlace?.ta,
    'birthPlace',
  );
  if (!draft.isLiving) {
    check(
      'restingPlace',
      draft.translations?.restingPlace?.en,
      draft.translations?.restingPlace?.ta,
      'restingPlace',
    );
  }
  check(
    'occupation',
    draft.translations?.occupation?.en,
    draft.translations?.occupation?.ta,
    'occupation',
  );
  check(
    'biography',
    draft.translations?.biography?.en,
    draft.translations?.biography?.ta,
    'biography',
  );

  if (options?.includeSecondParent && options.secondParentDraft) {
    check(
      'secondParentName',
      options.secondParentDraft.translations?.name?.en,
      options.secondParentDraft.translations?.name?.ta,
      'name',
    );
  }

  if (options?.unionLocationEn || options?.unionLocationTa) {
    check(
      'unionLocation',
      options.unionLocationEn,
      options.unionLocationTa,
      'location',
    );
  }

  return results;
}
