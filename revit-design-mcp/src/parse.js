// parse.js - bilingual (Persian/English) prompt understanding.
// Extracts type, rooms, area, floors, height, site, style, creativity, features.
// Persian/Arabic digits normalized; multi-word and hyphenated forms handled.

// Architect alias detection runs on the normalized text; the id lands on
// spec.architect and architects.js applies the DNA (facade/massing/materials).
const { detectArchitect } = require('./architects.js');

const FA_DIGITS = {
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
};

function norm(s) {
  return String(s || '')
    .replace(/[\u06f0-\u06f9\u0660-\u0669]/g, (d) => FA_DIGITS[d])
    .replace(/\u200c/g, ' ')
    .toLowerCase();
}

const NUM = '(\\d+(?:[.,]\\d+)?)';

const TYPES = [
  { key: 'hospital', re: /hospital|بیمارستان|درمانگاه/ },
  { key: 'clinic', re: /clinic|کلینیک|درمانگاه/ },
  { key: 'school', re: /school|universit|دانشگاه|مدرسه|آموزشگاه|دانشکده/ },
  { key: 'hotel', re: /hotel|هتل/ },
  { key: 'mosque', re: /mosque|مسجد|حسینیه/ },
  { key: 'mall', re: /mall|shopping|پاساژ|مرکز خرید|تجاری/ },
  { key: 'museum', re: /museum|موزه|gallery|گالری|نگارخانه/ },
  { key: 'library', re: /library|کتابخانه/ },
  { key: 'office', re: /office|اداری|دفتر کار|corporate|business center|برج اداری/ },
  { key: 'warehouse', re: /warehouse|factory|industrial|انبار|کارخانه|صنعتی/ },
  { key: 'apartment', re: /apartment|آپارتمان|مسکونی|برج مسکونی/ },
  { key: 'villa', re: /villa|ویلا|pavilion|کوشک/ },
  { key: 'house', re: /house|home|residence|خانه|منزل|سکونت/ },
];

const ROOMS = [
  { key: 'living', area: 32, re: /living|نشیمن|پذیرایی/ },
  { key: 'kitchen', area: 18, re: /kitchen|آشپزخانه/ },
  { key: 'dining', area: 16, re: /dining|غذاخوری|ناهارخوری|سفره/ },
  { key: 'bedroom', area: 16, re: /bed\s*room|خواب|اتاق خواب/ },
  { key: 'bathroom', area: 6, re: /bath\s*room|حمام|سرویس|توالت|دستشویی|\bwc\b|shower/ },
  { key: 'office', area: 14, re: /office|اتاق کار|study|مطالعه|workspace/ },
  { key: 'garage', area: 30, re: /garage|گاراژ|پارکینگ|parking/ },
  { key: 'storage', area: 8, re: /storage|انباری|مخزن/ },
  { key: 'lobby', area: 24, re: /lobby|لابی|entrance|هال ورود/ },
  { key: 'guest', area: 14, re: /guest|مهمان/ },
  { key: 'gym', area: 45, re: /gym|fitness|باشگاه/ },
  { key: 'pool', area: 60, re: /pool|استخر/ },
  { key: 'balcony', area: 10, re: /balcony|terrace|بالکن|تراس/ },
  { key: 'laundry', area: 6, re: /laundry|لباسشویی/ },
  { key: 'prayer', area: 20, re: /prayer|نمازخانه|عبادت/ },
  { key: 'cafe', area: 40, re: /cafe|coffee|کافه|قهوه/ },
  { key: 'conference', area: 35, re: /conference|meeting|جلسات|کنفرانس/ },
  { key: 'examroom', area: 18, re: /examination|exam room|معاینه/ },
  { key: 'pharmacy', area: 40, re: /pharmacy|داروخانه/ },
  { key: 'restaurant', area: 120, re: /restaurant|رستوران|غرفه خوری/ },
  { key: 'genericroom', area: 15, re: /(?<!خواب)اتاق(?! خواب| کار| ماشین| جلسه)(?!خانه)|(?<!conference )rooms?/ },
  { key: 'workshop', area: 55, re: /workshop|کارگاه/ },
  { key: 'classroom', area: 55, re: /class\s*room|کلاس|کلاس‌درس/ },
  { key: 'hall', area: 180, re: /sports hall|yearn|سالن ورزشی|سالن|auditorium|آمفی‌تئاتر|آمفی‌تاتر|امفی‌تئاتر|نمایش/ },
];

function detectType(g) {
  for (const t of TYPES) if (t.re.test(g)) return t.key;
  if (/tower|برج|high[- ]?rise|بلندمرتبه/.test(g)) return 'tower';
  if (/hotel|هتل/.test(g)) return 'hotel';
  return 'house';
}

function detectRooms(g) {
  const found = [];
  for (const r of ROOMS) {
    const m = g.match(new RegExp(r.re.source, 'g'));
    if (!m) continue;
    let count = m.length;
    // explicit counts: "3 خواب", "12 conference rooms", "4 bedrooms"
    for (const mm of m) {
      const at = g.indexOf(mm);
      const before = g.slice(Math.max(0, at - 8), at);
      const cm = before.match(new RegExp(NUM + '\\s*$'));
      if (cm) { count = Math.max(count, parseInt(cm[1], 10)); break; }
    }
    found.push({ key: r.key, count, area: r.area });
  }
  return found;
}

function grab(re, g) {
  const m = re.exec(g);
  if (!m || !m[1]) return null;
  const v = parseFloat(m[1].replace(',', '.'));
  return isNaN(v) ? null : v;
}

function hasSiteAfter(g, idx, win) {
  const seg = g.slice(idx, idx + win);
  return /زمین|site|plot|قطعه/.test(seg);
}

function wordFloors(g) {
  if (/دو\s*طبقه|دوتطبقه|two[\s-]*storey|two[\s-]*floor/.test(g)) return 2;
  if (/سه\s*طبقه|سهطبقه|three[\s-]*storey|three[\s-]*floor/.test(g)) return 3;
  if (/چهار\s*طبقه|چهارطبقه|four[\s-]*storey/.test(g)) return 4;
  if (/یک\s*طبقه|تک\s*طبقه|single[\s-]*storey|one[\s-]*storey/.test(g)) return 1;
  if (/پنج\s*طبقه|پنجطبقه|five[\s-]*storey/.test(g)) return 5;
  return null;
}

function extractNumbers(g) {
  const out = {};
  // gross area: "250 m2" | "۲۵۰ متر مربع" | "متراژ 250" | "زیربنا 250"  (² is a literal char)
  out.area = grab(new RegExp(NUM + '\\s*(?:m2|m²|sqm|sq\\.?\\s*m|متر مربع|مترمربع)', 'g'), g)
    ?? grab(new RegExp('(?:مساحت|متراژ|زیربنا|سطح ساخته شده)\\s*(?:کل\\s*)?' + NUM, 'g'), g);
  // "N متر": gross area only when NOT followed by site words; otherwise it is the site
  const bare = g.match(new RegExp(NUM + '\\s*متر(?![a-z0-9])', 'g'));
  if (bare) {
    for (const b of bare) {
      const v = parseFloat(b.replace(',', '.'));
      if (isNaN(v)) continue;
      if (!hasSiteAfter(g, g.indexOf(b) + b.length, 14)) { if (out.area == null) out.area = v; }
      else if (out.siteArea == null) out.siteArea = v;
    }
  }
  // site stated BEFORE the number: "زمین 500 متر" / "site 900 sqm"
  if (out.siteArea == null) {
    const sb = g.match(new RegExp('(?:زمین|site|plot|قطعه)\s*' + NUM + '\s*(?:متر|sqm|m2|m²)?(?![a-z0-9])', 'g'));
    if (sb) {
      const v = parseFloat(sb[0].match(new RegExp(NUM))[1].replace(',', '.'));
      if (!isNaN(v)) {
        out.siteArea = v;
        // if gross area was grabbed from the very same number, drop it (site, not GFA)
        if (out.area === v) out.area = null;
      }
    }
  }
  // floors: "2 storey" | "۲ طبقه" | "دو طبقه" | "3-floor"
  out.floors = grab(new RegExp(NUM + '\\s*(?:storey|story|floor|طبقه|سطح)', 'g'), g)
    ?? grab(new RegExp(NUM + '\\s*-\\s*(?:storey|story|floor)', 'g'), g)
    ?? wordFloors(g);
  // storey height: "ارتفاع طبقه 3" | "height 3.2"
  out.floorHeightM = grab(new RegExp('(?:ارتفاع|height)\\s*(?:طبقه|هر طبقه|floor|storey)?\\s*' + NUM, 'g'), g);
  // site: "زمین 500" | "site 15x20"
  out.siteArea = grab(new RegExp('(?:زمین|site|plot|قطعه)\\s*(?:مساحت)?\\s*' + NUM, 'g'), g);
  const sd = g.match(new RegExp('(?:زمین|site|plot)\\s*' + NUM + '\\s*(?:x|×|در|by)\\s*' + NUM));
  if (sd) { out.siteW = parseFloat(sd[1]); out.siteD = parseFloat(sd[2]); }
  // style intents
  out.creative = /خلاق|creative|innovative|bold|dramatic|جسور|اثرگذار/.test(g);
  out.minimal = /minimal|مینیمال|simple|ساده|اقتصادی/.test(g);
  out.luxury = /luxury|premium|لوکس|لاکچری|فاخر/.test(g);
  // features
  out.basement = /basement|زیرزمین/.test(g);
  out.pool = /pool|استخر/.test(g);
  out.flatRoof = /roof garden|flat roof|بام سبز|روف گاردن/.test(g);
  return out;
}

function styleTags(g, n) {
  const tags = [];
  if (n.creative) tags.push('creative');
  if (n.minimal) tags.push('minimal');
  if (n.luxury) tags.push('luxury');
  if (/curved|منحنی/.test(g)) tags.push('curved');
  if (/terraced|پله ای|پله‌ای/.test(g)) tags.push('terraced');
  if (/courtyard|حیاط/.test(g)) tags.push('courtyard');
  if (/l[\s-]*shaped|l[\s-]*شکل/.test(g)) tags.push('l-shaped');
  if (/round|circular|مدور|دایره/.test(g)) tags.push('round');
  return tags;
}

// semantic rewrites that need full-context: hotel bedrooms, generic room words, office counts
function resolveRooms(g, rooms) {
  const isHotel = /هتل|hotel/.test(g);
  const commercial = /office|school|hotel|clinic|hospital|tower|apartment|mall|اداری|مدرسه|هتل|کلینیک|بیمارستان|آپارتمان|برج|پاساژ/.test(g);
  let out = rooms
    .filter(r => r.key !== 'genericroom')
    .map(r => (isHotel && r.key === 'bedroom') ? { key: 'guestroom', count: r.count, area: 22 } : r);
  const gen = rooms.find(r => r.key === 'genericroom');
  if (gen) {
    if (isHotel) out.push({ key: 'guestroom', count: gen.count, area: 22 });
    else out.push({ key: commercial ? 'office' : 'bedroom', count: gen.count, area: commercial ? 14 : 16 });
  }
  if (!out.some(r => r.key === 'office')) {
    const cm = g.match(new RegExp(NUM + '\\s*دفتر'));
    if (cm) out.push({ key: 'office', count: parseInt(cm[1], 10), area: 14 });
  }
  return out;
}

function parsePrompt(raw) {
  const g = norm(raw);
  const n = extractNumbers(g);
  return {
    raw: String(raw || ''),
    lang: /[\u0600-\u06FF]/.test(String(raw || '')) ? 'fa' : 'en',
    type: detectType(g),
    rooms: resolveRooms(g, detectRooms(g)),
    areaM2: n.area,
    floors: n.floors,
    floorHeightM: n.floorHeightM,
    siteAreaM2: n.siteArea,
    siteW: n.siteW,
    siteD: n.siteD,
    style: styleTags(g, n),
    architect: detectArchitect(g),
    basement: n.basement,
    pool: n.pool,
    flatRoof: n.flatRoof,
  };
}

module.exports = { parsePrompt, norm };
