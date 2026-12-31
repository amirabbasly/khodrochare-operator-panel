'use strict';

const PROVINCE_CITIES = {
  'تهران': 'تهران|ری|شمیرانات|اسلامشهر|شهریار|ملارد|شهرقدس|رباط‌کریم|بهارستان|پاکدشت|ورامین|پیشوا|قرچک|فیروزکوه|دماوند|پردیس|بومهن|رودهن|لواسان|فشم|اندیشه|گلستان|نسیم‌شهر|صالح‌آباد|قیامدشت|چهاردانگه|باقرشهر|کهریزک|حسن‌آباد',
  'البرز': 'کرج|فردیس|ساوجبلاغ|هشتگرد|مهستان|نظرآباد|طالقان|اشتهارد|محمدشهر|مشکین‌دشت|گرمدره|کمال‌شهر|ماهدشت|چهارباغ|کوهسار|گلسار|تنکمان|گلدشت',
  'مازندران': 'ساری|بابل|آمل|قائم‌شهر|محمودآباد|بابلسر|فریدون‌کنار|نور|نوشهر|چالوس|تنکابن|رامسر|عباس‌آباد|کلاردشت|سلمان‌شهر|نشتارود|بهشهر|نکا|گلوگاه|جویبار|کیاکلا|زیرآب|پل‌سفید|آلاشت|شیرگاه|گتاب|امیرکلا|هادی‌شهر|بهنمیر|فریم|کیاسر|پول|کجور|مرزن‌آباد|هچیرود|کلارآباد|کتالم و سادات‌شهر|چمستان|ایزدشهر|رویان|رینه|گزنگ|بلده|لاریجان|گزنک',
  'گیلان': 'رشت|بندر انزلی|لاهیجان|لنگرود|رودسر|آستارا|تالش|هشتپر|فومن|شفت|صومعه‌سرا|ماسال|املش|رودبار|منجیل|لوشان|کلاچای|چابکسر|رحیم‌آباد|واجارگاه|کومله|اطاقور|دیلمان|سیاهکل|آستانه‌اشرفیه|کیاشهر|لشت‌نشا|کوچصفهان|سنگر|خشکبیجار|خمام|لولمان|رضوانشهر|پره‌سر|اسالم|حویق|لیسار|ماسوله',
  'گلستان': 'گرگان|گنبدکاووس|علی‌آباد کتول|بندرترکمن|آق‌قلا|کردکوی|بندرگز|کلاله|مینودشت|آزادشهر|رامیان|مراوه‌تپه|گالیکش|گمیشان|اینچه‌برون|نگین‌شهر|نوده‌خاندوز|فاضل‌آباد|خان‌ببین|دلند|فراغی|سیمین‌شهر|انبارآلوم|جلین|سرخنکلاته'
};
const CITY_ALIASES = {
  'محمودآباد': ['محمود آباد'],
  'قائم‌شهر': ['قائم شهر', 'قایم‌شهر'],
  'بندر انزلی': ['انزلی', 'بندر انزلی'],
  'گنبدکاووس': ['گنبد کاووس', 'گنبد'],
  'بندرترکمن': ['بندر ترکمن'],
  'آستانه‌اشرفیه': ['آستانه اشرفیه'],
  'فریدون‌کنار': ['فریدون کنار'],
  'اسلامشهر': ['اسلام شهر'],
  'رباط‌کریم': ['رباط کریم'],
  'نسیم‌شهر': ['نسیم شهر'],
  'شهرقدس': ['شهر قدس', 'قلعه حسن‌خان'],
  'هشتگرد': ['ساوجبلاغ', 'مهستان'],
};

const TEHRAN_AREAS = 'تجریش|میدان|تجریش|نیاوران|جماران|زعفرانیه|ولنجک|الهیه|فرشته|قیطریه|پاسداران|هروی|اقدسیه|دارآباد|فرمانیه|کامرانیه|آجودانیه|دروس|قلهک|اختیاریه|ازگل|مینی‌سیتی|لویزان|تهرانپارس|نارمک|حکیمیه|مجیدیه|رسالت|پیروزی|نیروی|هوایی|تهران‌نو|افسریه|سبلان|وحیدیه|نارمک|جنوبی|سعادت‌آباد|شهرک|غرب|مرزداران|پونک|جنت‌آباد|صادقیه|آریاشهر|اکباتان|ستارخان|گیشا|شهرآرا|طرشت|کن|شهران|فردوس|جنت‌آباد|جنوبی|جنت‌آباد|مرکزی|جنت‌آباد|شمالی|یوسف‌آباد|امیرآباد|ونک|میرداماد|عباس‌آباد|بهجت‌آباد|ولیعصر|فاطمی|میدان|ولیعصر|میدان|ونک|میدان|آزادی|بازار|تهران|منیریه|نازی‌آباد|جوادیه|خزانه|یافت‌آباد|خانی‌آباد|شهرری|دولت‌آباد|کیانشهر|عبدل‌آباد|تهرانسر|چیتگر|وردآورد|شهرک|گلستان|دریاچه|چیتگر'.split('|');
const KARAJ_AREAS = 'گوهردشت|عظیمیه|جهانشهر|مهرشهر|گلشهر|حصارک|کمال‌شهر|محمدشهر|ماهدشت|گرمدره|باغستان|رجایی‌شهر|شاهین‌ویلا|دهقان‌ویلا|کیانمهر|عظیمیه|شمالی|عظیمیه|جنوبی'.split('|');

function normalize(value) {
  return String(value || '').normalize('NFKC').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[‌\s\-،,؛;ـ]/g, '').toLocaleLowerCase('fa');
}
function normalizeName(value) {
  return String(value || '').normalize('NFKC').replace(/[\u064A\u0649]/g, 'ی').replace(/\u0643/g, 'ک').replace(/[\u064b-\u065f\u0670]/g, '').replace(/[\u200c\s\-،,؛ـ]/g, '').toLocaleLowerCase('fa');
}

const cities = [];
for (const [province, list] of Object.entries(PROVINCE_CITIES)) {
  for (const city of new Set(list.split('|'))) {
    if (!city) continue;
    cities.push({ province, city, area: '', aliases: CITY_ALIASES[city] || [] });
  }
}
const AREA_FRAGMENTS = new Set(['میدان','شهرک','جنوبی','شمالی','مرکزی','نیروی','هوایی','سعادت','آباد','بازار','غرب','دریاچه','چیتگر']);
const COMPOUND_AREAS = [['تهران','میدان تجریش'],['تهران','سعادت‌آباد'],['تهران','شهرک غرب'],['تهران','نیروی هوایی'],['تهران','جنت‌آباد شمالی'],['تهران','جنت‌آباد مرکزی'],['تهران','جنت‌آباد جنوبی'],['تهران','میدان ولیعصر'],['تهران','میدان ونک'],['تهران','میدان آزادی'],['تهران','بازار تهران'],['تهران','شهرک گلستان'],['تهران','دریاچه چیتگر'],['تهران','تهران‌نو'],['کرج','عظیمیه شمالی'],['کرج','عظیمیه جنوبی'],['کرج','رجایی‌شهر'],['کرج','شاهین‌ویلا'],['کرج','دهقان‌ویلا']];
for (const area of TEHRAN_AREAS.filter(name => !AREA_FRAGMENTS.has(normalize(name)))) cities.push({ province: 'تهران', city: 'تهران', area, aliases: [] });
for (const area of KARAJ_AREAS.filter(name => !AREA_FRAGMENTS.has(normalize(name)))) cities.push({ province: 'البرز', city: 'کرج', area, aliases: [] });
for (const [city, area] of COMPOUND_AREAS) cities.push({ province: city === 'کرج' ? 'البرز' : 'تهران', city, area, aliases: [] });

const cityAliasMap = new Map();
for (const row of cities.filter(item => !item.area)) {
  for (const name of [row.city, ...(row.aliases || [])]) {
    const key = normalizeName(name);
    if (key && !cityAliasMap.has(key)) cityAliasMap.set(key, normalize(row.city));
  }
}

function canonicalCity(value) {
  let key = normalizeName(value).replace(/^(?:استان|شهرستان|شهر)/, '');
  return cityAliasMap.get(key) || key;
}

function matchCatalog(query, rows) {
  const key = normalizeName(query);
  if (key.length < 2) return null;
  const matches = (rows || cities).map(row => {
    const aliases = (Array.isArray(row.aliases) ? row.aliases : String(row.aliases || '').split('|')).filter(Boolean);
    const areaExact = Boolean(row.area) && normalizeName(row.area) === key;
    const cityExact = normalizeName(row.city) === key;
    const aliasExact = aliases.some(name => normalizeName(name) === key);
    const contains = [row.area, row.city, ...aliases].filter(Boolean).some(name => key.includes(normalizeName(name)) || normalizeName(name).includes(key));
    const score = areaExact ? 120 : aliasExact ? 110 : cityExact ? (row.area ? 20 : 100) : contains ? (row.area ? 60 : 40) : 0;
    return { row, score };
  }).filter(item => item.score).sort((a, b) => b.score - a.score || a.row.city.localeCompare(b.row.city, 'fa'));
  return matches[0]?.row || null;
}

async function seedIranGeography(db) {
  const unique = new Map();
  for (const row of cities.filter(row => !row.area || !AREA_FRAGMENTS.has(normalize(row.area)))) {
    unique.set(JSON.stringify([row.province, row.city, row.area]), row);
  }
  const rows = [...unique.values()];
  // Keep statements small and portable across PostgreSQL and pg-mem while
  // avoiding one network round trip per catalog row during API startup.
  for (let start = 0; start < rows.length; start += 25) {
    const batch = rows.slice(start, start + 25);
    const params = [];
    const values = batch.map((row, index) => {
      const base = index * 4;
      params.push(row.province, row.city, row.area, (row.aliases || []).join('|'));
      return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4})`;
    });
    await db.query(
      `INSERT INTO iran_locations (province_name, city_name, area_name, aliases)
       VALUES ${values.join(', ')}
       ON CONFLICT (province_name, city_name, area_name) DO NOTHING`,
      params
    );
  }
}

module.exports = { cities, normalize, canonicalCity, matchCatalog, seedIranGeography };
