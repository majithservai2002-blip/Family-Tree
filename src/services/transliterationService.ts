import type { TranslatableField } from './translationService';

const TRANSLITERATION_CACHE = new Map<string, string[]>();

/**
 * Curated lexicon of high-frequency Tamil personal names, South Indian towns/villages,
 * and common archival words so exact orthographic forms always appear at rank 1.
 */
const CURATED_TAMIL_LEXICON: Record<string, string[]> = {
  alagumalai: ['அழகுமலை', 'அழகுமாலை', 'அலகுமலை'],
  azhagumalai: ['அழகுமலை', 'அழகுமாலை'],
  alagu: ['அழகு', 'அலகு'],
  azhagu: ['அழகு'],
  malai: ['மலை', 'மாலை'],
  surendhiran: ['சுரேந்திரன்', 'சுரேந்திரா'],
  surendran: ['சுரேந்திரன்', 'சுரேந்திரா'],
  ajith: ['அஜித்'],
  ajithkumar: ['அஜித்குமார்', 'அஜித் குமார்'],
  selvamani: ['செல்வமணி'],
  natarajan: ['நடராஜன்', 'நடராசன்'],
  sundaram: ['சுந்தரம்'],
  marudhamalai: ['மருதமலை'],
  senthamizh: ['செந்தமிழ்'],
  thamizhini: ['தமிழினி'],
  arunmozhi: ['அருள்மொழி', 'அருண்மொழி'],
  kalaichelvi: ['கலைச்செல்வி'],
  meenakshi: ['மீனாட்சி'],
  murugan: ['முருகன்'],
  karthik: ['கார்த்திக்'],
  karthikeyan: ['கார்த்திகேயன்'],
  subramanian: ['சுப்பிரமணியன்', 'சுப்ரமணியன்'],
  ramachandran: ['ராமச்சந்திரன்', 'இராமச்சந்திரன்'],
  venkatesh: ['வெங்கடேஷ்'],
  lakshmi: ['லட்சுமி', 'இலக்குமி'],
  priya: ['பிரியா', 'ப்ரியா'],
  divya: ['திவ்யா'],
  anand: ['ஆனந்த்'],
  anitha: ['அனிதா'],
  kavitha: ['கவிதா'],
  kumar: ['குமார்'],
  velan: ['வேலன்'],
  kaveri: ['காவேரி', 'காவிரி'],
  tamizh: ['தமிழ்'],
  tamil: ['தமிழ்'],
  tamilnadu: ['தமிழ்நாடு'],
  chennai: ['சென்னை'],
  madurai: ['மதுரை'],
  coimbatore: ['கோயம்புத்தூர்', 'கோவை'],
  kovai: ['கோவை'],
  tiruppur: ['திருப்பூர்'],
  tirupur: ['திருப்பூர்'],
  erode: ['ஈரோடு'],
  salem: ['சேலம்'],
  trichy: ['திருச்சி', 'திருச்சிராப்பள்ளி'],
  thanjavur: ['தஞ்சாவூர்'],
  pollachi: ['பொள்ளாச்சி'],
  dindigul: ['திண்டுக்கல்'],
  karur: ['கரூர்'],
  vellore: ['வேலூர்'],
  palani: ['பழனி'],
  kanchipuram: ['காஞ்சிபுரம்'],
  puducherry: ['புதுச்சேரி'],
  pondicherry: ['பாண்டிச்சேரி', 'புதுச்சேரி'],
  nagercoil: ['நாகர்கோவில்'],
  tirunelveli: ['திருநெல்வேலி'],
  thoothukudi: ['தூத்துக்குடி'],
  hosur: ['ஓசூர்'],
  cuddalore: ['கடலூர்'],
  karaikudi: ['காரைக்குடி'],
  kumbakonam: ['கும்பகோணம்'],
  ooty: ['ஊட்டி', 'உதகமண்டலம்'],
  udhagamandalam: ['உதகமண்டலம்', 'ஊட்டி'],
  velachery: ['வேளச்சேரி'],
  tambaram: ['தாம்பரம்'],
  adyar: ['அடையாறு'],
  mylapore: ['மயிலாப்பூர்'],
  rameswaram: ['ராமேஸ்வரம்'],
  kanyakumari: ['கன்னியாகுமரி'],
  tiruvannamalai: ['திருவண்ணாமலை'],
  chidambaram: ['சிதம்பரம்'],
  namakkal: ['நாமக்கல்'],
  sivakasi: ['சிவகாசி'],
  tenkasi: ['தென்காசி'],
  theni: ['தேனி'],
  krishnagiri: ['கிருஷ்ணகிரி'],
  dharmapuri: ['தர்மபுரி'],
  sriperumbudur: ['ஸ்ரீபெரும்புதூர்'],
  mahabalipuram: ['மகாபலிபுரம்'],
  kamatchi: ['காமாட்சி', 'காமாக்ஷி'],
  kamakshi: ['காமாக்ஷி', 'காமாட்சி'],
  julian: ['ஜூலியன்'],
  henri: ['ஹென்றி'],
  claire: ['கிளேர்'],
  moreau: ['மோரோ'],
  vance: ['வான்ஸ்'],
  naomi: ['நயோமி'],
  celeste: ['செலெஸ்ட்'],
  david: ['டேவிட்'],
  marcus: ['மார்க்கஸ்'],
  amara: ['அமாரா'],
  elena: ['எலெனா'],
  sora: ['சோரா'],
  linnea: ['லின்னியா'],
  theo: ['தியோ'],
  cemetery: ['கல்லறை'],
  loyasse: ['லோயாஸ்'],
  evergreen: ['எவர்கிரீன்'],
  portland: ['போர்ட்லேண்ட்'],
  cambridge: ['கேம்பிரிட்ஜ்'],
  lyon: ['லியோன்'],
  france: ['பிரான்ஸ்'],
  annecy: ['அன்னெசி'],
  kyoto: ['கியோட்டோ'],
  japan: ['ஜப்பான்'],
  uppsala: ['உப்சாலா'],
  sweden: ['சுவீடன்'],
  massachusetts: ['மாசசூசெட்ஸ்'],
  maine: ['மெய்ன்'],
  india: ['இந்தியா'],
  canada: ['கனடா'],
  montreal: ['மான்ட்ரியல்'],
  america: ['அமெரிக்கா'],
  singapore: ['சிங்கப்பூர்'],
  malaysia: ['மலேசியா'],
  australia: ['ஆஸ்திரேலியா'],
  germany: ['ஜெர்மனி'],
  boston: ['பாஸ்டன்'],
  paris: ['பாரிஸ்'],
  london: ['லண்டன்'],
  maravapatty: ['மரவப்பட்டி', 'மறவப்பட்டி', 'மரவைப்பட்டி'],
  maravapatti: ['மரவப்பட்டி', 'மறவப்பட்டி', 'மரவைப்பட்டி'],
  kovilpatti: ['கோவில்பட்டி'],
  pudupatti: ['புதுப்பட்டி'],
  pallapatti: ['பள்ளப்பட்டி'],
  mettupalayam: ['மேட்டுப்பாளையம்'],
  udumalpet: ['உடுமலைப்பேட்டை'],
  aruppukkottai: ['அருப்புக்கோட்டை'],
  sattur: ['சாத்தூர்'],
};

const OCCUPATION_LEXICON: Record<string, string[]> = {
  software: ['மென்பொருள்', 'சாப்ட்வேர்'],
  'software engineer': ['மென்பொருள் பொறியாளர்'],
  developer: ['மென்பொருள் உருவாக்குநர்', 'உருவாக்குநர்'],
  programmer: ['நிரலாளர்'],
  hardware: ['வன்பொருள்'],
  teacher: ['ஆசிரியர்', 'டீச்சர்'],
  engineer: ['பொறியாளர்', 'இன்ஜினியர்'],
  doctor: ['மருத்துவர்', 'டாக்டர்'],
  farmer: ['விவசாயி', 'உழவர்'],
  farming: ['விவசாயம்', 'வேளாண்மை'],
  sea: ['கடல்', 'சமுத்திரம்'],
  architect: ['கட்டிடக்கலைஞர்'],
  professor: ['பேராசிரியர்'],
  historian: ['வரலாற்றாசிரியர்'],
  student: ['மாணவர்'],
  poet: ['கவிஞர்'],
  writer: ['எழுத்தாளர்'],
  lawyer: ['வழக்கறிஞர்'],
  attorney: ['வழக்கறிஞர்'],
};

const COMPOUND_SEGMENTS: Array<[string, string[]]> = [
  ['alagu', ['அழகு', 'அலகு']],
  ['azhagu', ['அழகு']],
  ['malai', ['மலை', 'மாலை']],
  ['marava', ['மரவ', 'மறவ', 'மரவை']],
  ['kumar', ['குமார்']],
  ['nathan', ['நாதன்']],
  ['rajan', ['ராஜன்']],
  ['selvam', ['செல்வம்']],
  ['mani', ['மணி']],
  ['murugan', ['முருகன்']],
  ['sundar', ['சுந்தர்']],
  ['devi', ['தேவி']],
  ['velan', ['வேலன்']],
  ['nadu', ['நாடு']],
  ['puram', ['புரம்']],
  ['patty', ['ப்பட்டி', 'பட்டி']],
  ['patti', ['ப்பட்டி', 'பட்டி']],
  ['patnam', ['பட்டினம்']],
  ['pattinam', ['பட்டினம்']],
  ['palayam', ['பாளையம்']],
  ['pattu', ['ப்பட்டு', 'பட்டு']],
  ['pudur', ['புதூர்']],
  ['mangalam', ['மங்கலம்']],
  ['nallur', ['நல்லூர்']],
  ['kulam', ['குளம்']],
  ['karai', ['கரை']],
  ['kottai', ['கோட்டை']],
  ['kudi', ['குடி']],
  ['oor', ['ஊர்']],
];

const INITIAL_VOWELS: Array<[string, string[]]> = [
  ['au', ['ஔ']],
  ['ou', ['ஔ']],
  ['ai', ['ஐ']],
  ['aa', ['ஆ']],
  ['ii', ['ஈ']],
  ['ee', ['ஈ', 'இ']],
  ['uu', ['ஊ']],
  ['oo', ['ஊ', 'ஓ']],
  ['ea', ['ஏ', 'இ']],
  ['ae', ['ஏ']],
  ['oa', ['ஓ']],
  ['a', ['அ', 'ஆ']],
  ['i', ['இ', 'ஈ']],
  ['u', ['உ', 'ஊ']],
  ['e', ['எ', 'ஏ']],
  ['o', ['ஒ', 'ஓ']],
];

const VOWEL_SIGNS: Array<[string, string[]]> = [
  ['au', ['ௌ']],
  ['ou', ['ௌ']],
  ['ai', ['ை']],
  ['aa', ['ா']],
  ['ii', ['ீ']],
  ['ee', ['ீ', 'ி']],
  ['uu', ['ூ']],
  ['oo', ['ூ', 'ோ']],
  ['ae', ['ே']],
  ['ea', ['ே', 'ீ']],
  ['oa', ['ோ']],
  ['a', ['', 'ா']],
  ['i', ['ி', 'ீ']],
  ['u', ['ு', 'ூ']],
  ['e', ['ெ', 'ே']],
  ['o', ['ொ', 'ோ']],
];

const CONSONANTS: Array<[string, string[]]> = [
  ['ksh', ['க்ஷ']],
  ['nch', ['ஞ்ச']],
  ['ng', ['ங்க', 'ங்']],
  ['nj', ['ஞ்ச', 'ஞ்']],
  ['ndh', ['ந்த']],
  ['nth', ['ந்த']],
  ['nd', ['ண்ட', 'ந்த', 'ண்ட்']],
  ['zh', ['ழ']],
  ['sh', ['ஷ', 'ச']],
  ['ch', ['ச', 'ச்ச']],
  ['th', ['த', 'த்த']],
  ['dh', ['த', 'ட']],
  ['kh', ['க']],
  ['gh', ['க']],
  ['bh', ['ப']],
  ['ph', ['ப', 'ஃப']],
  ['nh', ['ந', 'ன']],
  ['lh', ['ள']],
  ['rh', ['ற']],
  ['tt', ['ட்ட', 'த்த']],
  ['kk', ['க்க']],
  ['pp', ['ப்ப']],
  ['mm', ['ம்ம']],
  ['nn', ['ன்ன', 'ண்ண']],
  ['ll', ['ல்ல', 'ள்ள']],
  ['rr', ['ற்ற', 'ர்ர']],
  ['vv', ['வ்வ']],
  ['yy', ['ய்ய']],
  ['k', ['க', 'க்']],
  ['g', ['க']],
  ['c', ['ச']],
  ['s', ['ச', 'ஸ']],
  ['j', ['ஜ']],
  ['t', ['ட', 'த']],
  ['d', ['ட', 'த']],
  ['n', ['ன', 'ந', 'ண']],
  ['p', ['ப']],
  ['b', ['ப']],
  ['m', ['ம']],
  ['y', ['ய']],
  ['r', ['ர', 'ற']],
  ['l', ['ல', 'ழ', 'ள']],
  ['v', ['வ']],
  ['w', ['வ']],
  ['h', ['ஹ']],
  ['f', ['ஃப']],
  ['z', ['ஜ', 'ழ']],
];

function addBeamVariants(beams: string[], options: string[], maxBeams = 6): string[] {
  const next: string[] = [];
  const seen = new Set<string>();
  for (const prefix of beams) {
    for (const opt of options.slice(0, 3)) {
      const candidate = prefix + opt;
      if (!seen.has(candidate)) {
        seen.add(candidate);
        next.push(candidate);
        if (next.length >= maxBeams) return next;
      }
    }
  }
  return next.length > 0 ? next : beams;
}

function transliterateSegmentBeam(rawWord: string): string[] {
  const word = rawWord.toLowerCase().replace(/[^a-z]/g, '');
  if (!word) return [];

  let beams = [''];
  let idx = 0;

  while (idx < word.length) {
    const slice = word.slice(idx);

    const compoundHit = COMPOUND_SEGMENTS.find(
      ([seg]) =>
        slice.startsWith(seg) &&
        (seg.length >= 4 || slice.length === seg.length),
    );
    if (compoundHit) {
      beams = addBeamVariants(beams, compoundHit[1], 8);
      idx += compoundHit[0].length;
      continue;
    }

    const vowelAtStart =
      idx === 0 || 'aeiou'.includes(word[idx - 1])
        ? INITIAL_VOWELS.find(([pat]) => slice.startsWith(pat))
        : undefined;
    if (vowelAtStart) {
      beams = addBeamVariants(beams, vowelAtStart[1], 8);
      idx += vowelAtStart[0].length;
      continue;
    }

    const consHit = CONSONANTS.find(([pat]) => slice.startsWith(pat));
    if (consHit) {
      const consLen = consHit[0].length;
      const afterCons = word.slice(idx + consLen);
      const vowelAfter = VOWEL_SIGNS.find(([pat]) => afterCons.startsWith(pat));
      const finalYAfter = !vowelAfter && afterCons === 'y';
      const baseGlyphs = consHit[1].map((g) => g.replace(/்$/, ''));

      if (vowelAfter) {
        const syllables: string[] = [];
        for (const cg of baseGlyphs.slice(0, 2)) {
          for (const vs of vowelAfter[1].slice(0, 2)) {
            syllables.push(cg + vs);
          }
        }
        beams = addBeamVariants(beams, syllables, 8);
        idx += consLen + vowelAfter[0].length;
      } else if (finalYAfter) {
        const syllables = baseGlyphs.slice(0, 2).map((cg) => `${cg}ி`);
        beams = addBeamVariants(beams, syllables, 8);
        idx += consLen + 1;
      } else {
        const pulliForms = baseGlyphs.map((g) => (g.endsWith('்') ? g : `${g}்`));
        beams = addBeamVariants(beams, pulliForms, 8);
        idx += consLen;
      }
      continue;
    }

    const bareVowel = VOWEL_SIGNS.find(([pat]) => slice.startsWith(pat));
    if (bareVowel) {
      beams = addBeamVariants(
        beams,
        INITIAL_VOWELS.find(([pat]) => pat === bareVowel[0])?.[1] ?? [''],
        8,
      );
      idx += bareVowel[0].length;
      continue;
    }

    idx += 1;
  }

  return beams.filter((s) => s.trim().length > 0);
}

export function getCuratedTamilTransliterations(wordRaw: string): string[] | undefined {
  const clean = wordRaw.trim().toLowerCase();
  return clean ? CURATED_TAMIL_LEXICON[clean] : undefined;
}

/**
 * Generates immediate synchronous Tamil transliteration suggestions (ranked) for an ASCII word.
 */
export function getLocalTamilTransliterations(
  wordRaw: string,
  context?: TranslatableField,
): string[] {
  const clean = wordRaw.trim().toLowerCase();
  if (!clean) return [];

  const exact = CURATED_TAMIL_LEXICON[clean];
  const occHit =
    context === 'occupation' || context === 'biography' ? OCCUPATION_LEXICON[clean] : undefined;
  const generated = transliterateSegmentBeam(clean);

  const combined: string[] = [];
  const seen = new Set<string>();
  const pushUnique = (item: string) => {
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    combined.push(trimmed);
  };

  // Prioritize exact localized phonetic forms first over generic dictionary definitions
  if (occHit) {
    for (const entry of occHit) pushUnique(entry);
  }
  if (exact) {
    for (const entry of exact) pushUnique(entry);
  }
  for (const item of generated) pushUnique(item);

  return combined.slice(0, 6);
}

const TAMIL_INDEPENDENT_VOWELS: Record<string, string> = {
  அ: 'a',
  ஆ: 'aa',
  இ: 'i',
  ஈ: 'ee',
  உ: 'u',
  ஊ: 'oo',
  எ: 'e',
  ஏ: 'ee',
  ஐ: 'ai',
  ஒ: 'o',
  ஓ: 'oo',
  ஔ: 'au',
};

const TAMIL_BASE_CONSONANTS: Record<string, string> = {
  க: 'k',
  ங: 'ng',
  ச: 's',
  ஞ: 'nj',
  ட: 't',
  ண: 'n',
  த: 'th',
  ந: 'n',
  ன: 'n',
  ப: 'p',
  ம: 'm',
  ய: 'y',
  ர: 'r',
  ற: 'r',
  ல: 'l',
  ள: 'l',
  ழ: 'zh',
  வ: 'v',
  ஜ: 'j',
  ஷ: 'sh',
  ஸ: 's',
  ஹ: 'h',
};

const TAMIL_VOWEL_SIGNS: Record<string, string> = {
  '\u0BBE': 'aa', // ா
  '\u0BBF': 'i', // ி
  '\u0BC0': 'ee', // ீ
  '\u0BC1': 'u', // ு
  '\u0BC2': 'oo', // ூ
  '\u0BC6': 'e', // ெ
  '\u0BC7': 'ee', // ே
  '\u0BC8': 'ai', // ை
  '\u0BCA': 'o', // ொ
  '\u0BCB': 'oo', // ோ
  '\u0BCC': 'au', // ௌ
};

const TAMIL_PULLI = '\u0BCD';

export function getCuratedEnglishForTamil(tamilWord: string): string | undefined {
  const clean = tamilWord.trim();
  if (!clean) return undefined;
  for (const [en, list] of Object.entries(CURATED_TAMIL_LEXICON)) {
    if (list.includes(clean)) {
      return en.charAt(0).toUpperCase() + en.slice(1);
    }
  }
  for (const [en, list] of Object.entries(OCCUPATION_LEXICON)) {
    if (list.includes(clean)) {
      return en.charAt(0).toUpperCase() + en.slice(1);
    }
  }
  return undefined;
}

export function transliterateTamilToLatin(text: string): string {
  if (!text || !text.trim()) return '';
  const words = text.trim().split(/\s+/);
  return words
    .map((word) => {
      const clean = word.replace(/[.,/#!$%^&*;:{}=\-_`~()]/g, '');
      const curated = getCuratedEnglishForTamil(clean);
      if (curated) return curated;

      let latin = '';
      const chars = Array.from(word);
      for (let i = 0; i < chars.length; i++) {
        const ch = chars[i];
        if (TAMIL_INDEPENDENT_VOWELS[ch]) {
          latin += TAMIL_INDEPENDENT_VOWELS[ch];
        } else if (TAMIL_BASE_CONSONANTS[ch]) {
          const next = chars[i + 1];
          const consonant = TAMIL_BASE_CONSONANTS[ch];
          if (next === TAMIL_PULLI) {
            latin += consonant;
            i++;
          } else if (next && TAMIL_VOWEL_SIGNS[next]) {
            latin += consonant + TAMIL_VOWEL_SIGNS[next];
            i++;
          } else {
            latin += consonant + 'a';
          }
        } else if (ch === '\u0B83') {
          latin += 'k';
        } else {
          latin += ch;
        }
      }
      return latin ? latin.charAt(0).toUpperCase() + latin.slice(1) : word;
    })
    .join(' ');
}

/**
 * Fetches Google Input Tools Tamil suggestions with non-blocking timeout fallback to local phonetic engine.
 */
export async function getTamilTransliterationSuggestions(
  wordRaw: string,
  context?: TranslatableField,
): Promise<string[]> {
  const clean = wordRaw.trim();
  if (!clean || !/^[a-zA-Z]+$/.test(clean)) return [];

  const cacheKey = `${context ?? 'name'}:${clean.toLowerCase()}`;
  const cached = TRANSLITERATION_CACHE.get(cacheKey);
  if (cached) return cached;

  const localCandidates = getLocalTamilTransliterations(clean, context);
  const exactHit = CURATED_TAMIL_LEXICON[clean.toLowerCase()];

  if (typeof fetch === 'undefined' || typeof navigator === 'undefined' || navigator.onLine === false) {
    TRANSLITERATION_CACHE.set(cacheKey, localCandidates);
    return localCandidates;
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 900);
    const url = `https://inputtools.google.com/request?text=${encodeURIComponent(
      clean.toLowerCase(),
    )}&itc=ta-t-i0-und&num=6&cp=0&cs=1&ie=utf-8&oe=utf-8`;

    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);
    if (!res.ok) return localCandidates;

    const data = (await res.json()) as unknown;
    const remoteList: string[] = [];
    if (
      Array.isArray(data) &&
      data[0] === 'SUCCESS' &&
      Array.isArray(data[1]) &&
      Array.isArray(data[1][0]) &&
      Array.isArray(data[1][0][1])
    ) {
      for (const candidate of data[1][0][1]) {
        if (typeof candidate === 'string' && /[\u0B80-\u0BFF]/.test(candidate)) {
          remoteList.push(candidate.trim());
        }
      }
    }

    const merged: string[] = [];
    const seen = new Set<string>();
    const add = (val: string) => {
      if (val && !seen.has(val)) {
        seen.add(val);
        merged.push(val);
      }
    };
    if (exactHit) exactHit.forEach(add);
    remoteList.forEach(add);
    localCandidates.forEach(add);

    const finalList = merged.slice(0, 6);
    TRANSLITERATION_CACHE.set(cacheKey, finalList);
    return finalList;
  } catch {
    TRANSLITERATION_CACHE.set(cacheKey, localCandidates);
    return localCandidates;
  }
}

const TAMIL_ALLOWED_CHAR_RE = /^[\u0B80-\u0BFF\s0-9.,;:'"()\-–—&/!?]$/;

/**
 * Strict Unicode Tamil script whitelist: strips all Latin characters cleanly so
 * Tamil-primary data fields never leak ASCII/Latin script into stored values.
 */
export function whitelistUnicodeTamil(raw: string): {
  value: string;
  hadDisallowedLatin: boolean;
} {
  if (!raw) return { value: '', hadDisallowedLatin: false };
  const hadDisallowedLatin = /[a-zA-Z\u00C0-\u024F]/.test(raw);
  const value = Array.from(raw)
    .filter((ch) => TAMIL_ALLOWED_CHAR_RE.test(ch))
    .join('');
  return { value, hadDisallowedLatin };
}
