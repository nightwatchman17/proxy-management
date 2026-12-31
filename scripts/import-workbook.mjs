/**
 * Importer for the school's "Teachers list.xlsx" workbook.
 *
 * Reads:
 *  - "Teachers list for taking LELLC"  -> canonical 89 listed teachers (Emp ID, name, position)
 *  - "NDMSC Teachers routine"          -> NDMSC routine slots (U shift + Omar Faruk Day shift)
 *  - "JIDSC Teachers Routine"          -> JIDSC routine slots (U, Morning shift, Day shift)
 *
 * Writes:
 *  - client/src/data/teachers.json     (89 listed + 10 routine-only = 99 teachers)
 *  - client/src/data/routines.json     (sr_0001... deterministic routine slots)
 *  - client/src/data/timeMap.json      ({ M, D, U } shift -> period -> [start, end])
 *
 * Geometry of each routine matrix block:
 *  - `*` marker at (dr, c)
 *  - subject label at (dr-1, c-1)
 *  - teacher header at (dr-1, c) (may carry ", Morning shift" / ", Day shift")
 *  - period number (integer 1..7) at (dr+p, c) for p=1..7
 *  - class names for Sunday..Thursday positionally at (dr+p, c+1 .. c+5)
 *
 * Time map notes:
 *  - M P1-P4 and D P1-P4 are taken from the workbook's own "Time Schedule" table on
 *    JIDSC Teachers Routine (AK92:AP100) and cross-checked against tagged Class Management
 *    strings (e.g. `9:00-9:30`, `9:35-10:05`, `1 AMor-(10:15-10:45)`, `10:50-11:20`,
 *    `12:10-12:40`, `12:45-1:15`, `2:05-2:35` = 14:05-14:35).
 *  - M P5-P6 are placed after Morning P4 (11:20) and before Day P1 (12:10) so teachers
 *    with both Morning and Day slots (e.g. Payel M P6 + D P1) do not collide.
 *  - U (unshifted / general shift) grids only carry period indices 1..6 and no bell times.
 *    The workbook's Class Management sheet maps U P1..P6 1-to-1 to its 1st..6th Period
 *    columns (~83-97% positional match) followed by a 40-minute `2:50-3:30 PM` column.
 *    (The `12:25-1:05` etc. annotations appearing only on Jan 25-28, 2026 are left-to-right
 *    operator annotations, not real period bells.) U P1-P6 below are a clean approximation:
 *    40-minute periods, 10-minute breaks, 30-minute break after P3. U P7 is the 14:50-15:30 slot.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const dataDir = path.join(root, 'client', 'src', 'data');

let XLSX;
try { XLSX = (await import('xlsx')).default; }
catch {
  try { XLSX = (await import('../node_modules/xlsx/xlsx.mjs')).default; }
  catch { console.error('Missing dependency. Run: npm install'); process.exit(1); }
}

const workbookPath = process.argv[2] || path.join(root, 'Teachers list.xlsx');
if (!fs.existsSync(workbookPath)) {
  console.error(`Workbook not found: ${workbookPath}`);
  process.exit(1);
}
const wb = XLSX.readFile(workbookPath);

const str = (v) => String(v ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const HHMM = /^\d{2}:\d{2}$/;
const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

export const TIME_MAP = {
  M: {
    1: ['09:00', '09:30'],
    2: ['09:35', '10:05'],
    3: ['10:15', '10:45'],
    4: ['10:50', '11:20'],
    5: ['11:25', '11:45'],
    6: ['11:45', '12:05'],
    7: ['12:05', '12:25'], // form fallback only; M grids never populate P7
  },
  D: {
    1: ['12:10', '12:40'],
    2: ['12:45', '13:15'],
    3: ['13:30', '14:00'],
    4: ['14:05', '14:35'],
    5: ['14:40', '15:00'], // form fallback only; D grids populate P1-P4
    6: ['15:00', '15:20'], // form fallback only
    7: ['15:20', '15:40'], // form fallback only
  },
  U: {
    1: ['09:00', '09:40'],
    2: ['09:50', '10:30'],
    3: ['10:40', '11:20'],
    4: ['11:50', '12:30'],
    5: ['12:40', '13:20'],
    6: ['13:30', '14:10'],
    7: ['14:50', '15:30'], // matches CM's `2:50-3:30 PM` column; U grids leave P7 blank
  },
};

for (const [shift, m] of Object.entries(TIME_MAP)) {
  for (let p = 1; p <= 7; p++) {
    const pair = m[p];
    if (!Array.isArray(pair) || !HHMM.test(pair[0]) || !HHMM.test(pair[1]) || toMin(pair[0]) >= toMin(pair[1])) {
      throw new Error(`Invalid time map entry ${shift} P${p}: ${JSON.stringify(pair)}`);
    }
  }
}

const normHdr = (h) => str(h)
  .replace(/,?\s*(morning|day)\s*shift\s*$/i, '')
  .replace(/\s+/g, ' ')
  .trim()
  .replace(/\(\s+/g, '(')
  .replace(/\s+\)/g, ')')
  .trim();

const shiftOf = (rawHeader) => {
  if (/morning\s*shift/i.test(rawHeader)) return 'M';
  if (/day\s*shift/i.test(rawHeader)) return 'D';
  return 'U';
};

const slugify = (name) => str(name).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

function normalizePosition(rawPos) {
  const p = str(rawPos).replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
  if (!p || p === '-') return '';
  const map = {
    'class teacher': 'Class Teacher',
    'class leader': 'Class Leader',
    'subject teacher': 'Subject Teacher',
    'sub manager': 'Sub Manager',
    'sub coordinator': 'Sub Coordinator',
    'manager': 'Manager',
    'manager, head officer': 'Manager, Head Officer',
    'class chief': 'Class Chief',
    'subject coordinator': 'Subject Coordinator',
    'librarian': 'Librarian',
    'demonstrator': 'Demonstrator',
  };
  const key = p.toLowerCase();
  if (map[key]) return map[key];
  throw new Error(`Unexpected position in LELLC sheet: "${rawPos}"`);
}

// Routine-only teachers appearing in the routine sheets but not in the 89-row LELLC table.
const EXTRA_TEACHERS = [
  { name: 'Anisur', subject: 'English' },
  { name: 'Chanchol', subject: 'Bangla' },
  { name: 'Masfiha Mehjabin', subject: 'Bangla' },
  { name: 'Mazharul Manik', subject: 'Bangla' },
  { name: 'Rojina', subject: 'Japanese Language' },
  { name: 'Surovi', subject: 'Science' },
  { name: 'Wahida', subject: 'ICT' },
  { name: 'Shahadat', subject: 'Religion' },
  { name: 'Yusuf', subject: 'Religion' }, // distinct from listed 10167 Tanvir
  { name: 'Iqbal', subject: 'English' }, // distinct from any listed English teacher
].map((e) => ({
  id: `extra_${slugify(e.name)}`,
  empId: '',
  name: e.name,
  position: '',
  subjects: [e.subject],
  active: true,
  maxDailyClasses: null,
  phone: '',
  email: '',
}));

// Explicit, hand-verified resolution: normalized base header -> Emp ID.
const SINGLE_HEADER_BY_EMP = {
  '10138': 'Afrin (Bangla)',
  '10182': 'Ahsan Habib (Science)',
  '10179': 'Aiyash (Bangla)',
  '10026': 'Al amin (Math)',
  '10137': 'Al amin (Ph.E)',
  '10088': 'Al amin Sheik (Math)',
  '10006': 'Azom',
  '10111': 'Delowar (Bangla)',
  '10095': 'Delowar (English)',
  '10070': 'Dipaon (Agriculture)',
  '10153': 'Eti (Bangla)',
  '10040': 'Farhana Akter (Geology)',
  '10027': 'Farhana Haque',
  '10149': 'Farukul',
  '10004': 'Fatema (English)',
  '10100': 'Golam Mostafa (BGS)',
  '10042': 'Hafiz (Bangla)',
  '10159': 'Honey',
  '10045': 'Hosneara Lipi (Nursary)',
  '10187': 'Jannatul Naium Shoma (Agriculture)',
  '10178': 'Jinan',
  '10133': 'Jinat (Math)',
  '10102': 'Kayum (Islam)',
  '10184': 'Mahamudul (English)',
  '10191': 'Mahmudul',
  '10063': 'Mamun (English)',
  '10157': 'Meherab',
  '10016': 'Merry',
  '10017': 'Momota',
  '10195': 'Mesbah Uz Zaman (Religion)',
  '10154': 'Misbah (English)',
  '10150': 'Mohsin (Bangla)',
  '10031': 'Monsur',
  '10018': 'Munira (Bangla)',
  '10032': 'Nasrin (Math)',
  '10186': 'Navana Afroz (ICT)',
  '10189': 'Nazmul Hasan Fahad (Che)',
  '10151': 'Nazmun (Play)',
  '10108': 'Nazrul',
  '10156': 'Noman (BGS)',
  '10087': 'Omar Faruk',
  '10180': 'Omar Faruk(Physical)',
  '10136': 'Payel',
  '10162': 'Raja',
  '10117': 'Rakib (Math)',
  '10107': 'Rakibul',
  '10019': 'Razu (English)',
  '10036': 'Ripa (Math)',
  '10172': 'Roni (Hinduism)',
  '10170': 'Ruma (Mangement)',
  '10071': 'Rupali',
  '10125': 'Saidul (English)',
  '10155': 'SAIFUL (Math)',
  '10135': 'Saiful (Physics)',
  '10068': 'Salgi (Christian)',
  '10025': 'Sanjib',
  '10038': 'Sanjida (Math)',
  '10021': 'Sarwar',
  '10158': 'SAZZAD (ICT)',
  '10124': 'Shohidul (Math)',
  '10192': 'Shohel Rana (Finance)',
  '10116': 'Shorif (Math)',
  '10023': 'Subrata (Art)',
  '10052': 'Sukumar (English)',
  '10167': 'Tanvir',
  '10024': 'Towhidul (Bangla)',
  '10123': 'Zakaria (English)',
};

// Multiple headers in the routine sheets that belong to the SAME teacher (same Emp ID).
const PAIR_HEADERS = [
  ['Ab. Rahim', 'Abdur Rahim', '10009'],
  ['Farid (Biology)', 'Farid (Botany)', '10041'],
  ['Faysal (English)', 'Faysal', '10104'],
  ['Mahamudul Hasan (ICT)', 'Mahamudul Hasan', '10188'],
  ['Sharmin (Math)', 'Sharmin', '10118'],
  ['Tithi (English)', 'Tithi', '10098'],
];

const EXTRA_HEADER_TO_NAME = {
  'Anisur (English)': 'Anisur',
  'Chanchol (Bangla)': 'Chanchol',
  'Iqbal (English)': 'Iqbal',
  'Masfiha Mehjabin (Bangla)': 'Masfiha Mehjabin',
  'Mazharul Manik (Bangla)': 'Mazharul Manik',
  'Rojina': 'Rojina',
  'Surovi': 'Surovi',
  'Wahida': 'Wahida',
  'Shahadat': 'Shahadat',
  'Yusuf (Religion)': 'Yusuf',
};

// Headers intentionally excluded (must yield 0 slots).
const SKIP_HEADERS = new Set(['Sazedul (English)']);

const NON_PERIOD_LABELS = new Set(['art class- subrata sir', 'play & nursery']);

const LABEL_SUBJECT = {
  'Accounting': 'Accounting',
  'Agri': 'Agriculture',
  'Agriculture': 'Agriculture',
  'Art and Craft': 'Art',
  'BGS': 'BGS',
  'BGS/GK': 'BGS',
  'BGS/Ph.E/Career': 'BGS',
  'Bangla': 'Bangla',
  'Civ/BGS': 'Civics',
  'Civics/BGS': 'Civics',
  'ENGLISH': 'English',
  'ENGLISH/HS': 'English',
  'Economics': 'Economics',
  'English': 'English',
  'FB': 'Finance',
  'ICT': 'ICT',
  'ICT/DT': 'ICT',
  'Japanese Language': 'Japanese Language',
  'Math / Science': 'Math',
  'Math': 'Math',
  'Mgt.': 'Management',
  'Omar Faruk(Physical)': 'Physical Education',
  'Physical Education': 'Physical Education',
  'Physics': 'Physics',
  'Religion Christian': 'Religion',
  'Religion Islam': 'Religion',
  'Religion': 'Religion',
  'Science': 'Science',
  'Science/HS': 'Science',
};

function resolveSlotSubject(label, header) {
  // Teacher-specific overrides (labels can be generic `Science` or even the header itself).
  if (header === 'Saiful (Physics)') return 'Physics';
  if (header === 'Nazmul Hasan Fahad (Che)') return 'Chemistry';
  if (header === 'Omar Faruk(Physical)') return 'Physical Education';
  if (header === 'Salgi (Christian)') return 'Religion';
  if (header === 'Sanjib') return 'Bangla';
  if (header === 'Subrata (Art)') return 'Art';
  if (header === 'Farid (Biology)' || header === 'Farid (Botany)') return 'Biology';
  if (label === 'Agri+WL+LLS+Ph.E') {
    if (header === 'Salgi (Christian)') return 'Religion';
    throw new Error(`Unhandled compound label "${label}" for header "${header}"`);
  }
  const mapped = LABEL_SUBJECT[label];
  if (!mapped) throw new Error(`Unmapped subject label "${label}" for header "${header}"`);
  return mapped;
}

function extraSubjectsFor(label, empId) {
  const extra = new Set();
  if (label === 'Civ/BGS' || label === 'Civics/BGS') extra.add('BGS');
  if (empId === '10025') extra.add('Art'); // Sanjib also teaches Art (CM `Sanjib-Art`)
  if (empId === '10041') extra.add('Science'); // Farid teaches Biology + Science
  if (empId === '10040') extra.add('Geology'); // Farhana Akter (Geology) routine slots labelled Science
  return extra;
}

function inferSubjectsFromName(name) {
  const out = new Set();
  if (/\bPh\.?\s?E\b/i.test(name)) out.add('Physical Education');
  if (/[-\s]Acc\b/i.test(name)) out.add('Accounting');
  if (/\bCivics\b/i.test(name)) out.add('Civics');
  return [...out];
}

/* -------------------- Read LELLC teacher list -------------------- */

const lellcRaw = XLSX.utils.sheet_to_json(wb.Sheets['Teachers list for taking LELLC'], { header: 1, defval: '' });
const listedTeachers = [];
const empIdsSeen = new Set();
for (let r = 3; r <= 92; r++) {
  const row = lellcRaw[r] || [];
  const empId = str(row[1]);
  const name = str(row[2]);
  if (!empId) {
    if (name && name !== 'All Support teachers') throw new Error(`Unexpected non-teacher row r${r}: ${JSON.stringify(row.slice(0, 4))}`);
    continue; // skip `All Support teachers` / blank rows
  }
  if (empIdsSeen.has(empId)) throw new Error(`Duplicate Emp ID ${empId} in LELLC sheet at r${r}`);
  empIdsSeen.add(empId);
  listedTeachers.push({
    id: `emp_${empId}`,
    empId,
    name,
    position: normalizePosition(row[3]),
    subjects: inferSubjectsFromName(name),
    active: true,
    maxDailyClasses: null,
    phone: '',
    email: '',
  });
}
if (listedTeachers.length !== 89) {
  throw new Error(`Expected exactly 89 LELLC teachers, got ${listedTeachers.length}`);
}
const empIdToTeacher = new Map(listedTeachers.map((t) => [t.empId, t]));

/* -------------------- Build header -> teacher resolution -------------------- */

const HEADER_TO_TEACHER = new Map(); // normalized base header -> teacher object
for (const [empId, headerRaw] of Object.entries(SINGLE_HEADER_BY_EMP)) {
  const teacher = empIdToTeacher.get(empId);
  if (!teacher) throw new Error(`SINGLE_HEADER_BY_EMP references unknown Emp ID ${empId}`);
  const key = normHdr(headerRaw);
  if (HEADER_TO_TEACHER.has(key)) throw new Error(`Header collision at "${key}"`);
  HEADER_TO_TEACHER.set(key, teacher);
}
for (const [h1, h2, empId] of PAIR_HEADERS) {
  const teacher = empIdToTeacher.get(empId);
  if (!teacher) throw new Error(`PAIR_HEADERS references unknown Emp ID ${empId}`);
  for (const h of [h1, h2]) {
    const key = normHdr(h);
    if (HEADER_TO_TEACHER.has(key)) throw new Error(`Header collision at "${key}"`);
    HEADER_TO_TEACHER.set(key, teacher);
  }
}
const extraByName = new Map(EXTRA_TEACHERS.map((t) => [t.name, t]));
for (const [headerRaw, extraName] of Object.entries(EXTRA_HEADER_TO_NAME)) {
  const teacher = extraByName.get(extraName);
  if (!teacher) throw new Error(`Unknown extra teacher "${extraName}"`);
  const key = normHdr(headerRaw);
  if (HEADER_TO_TEACHER.has(key)) throw new Error(`Header collision at "${key}"`);
  HEADER_TO_TEACHER.set(key, teacher);
}

/* -------------------- Extract routine blocks -------------------- */

const SHEETS = [
  { version: 'NDMSC', name: 'NDMSC Teachers routine' },
  { version: 'JIDSC', name: 'JIDSC Teachers Routine' },
];

const slots = [];
const seenSlotKeys = new Set();
const headerSlotCount = new Map(); // normalized base header -> raw non-blank day cells count
const teacherSubjects = new Map(); // teacherId -> Set of subjects
const blockCountBySheet = {};

const addSubject = (teacherId, subject) => {
  if (!teacherSubjects.has(teacherId)) teacherSubjects.set(teacherId, new Set());
  teacherSubjects.get(teacherId).add(subject);
};

for (const { version, name } of SHEETS) {
  const sheet = wb.Sheets[name];
  if (!sheet) throw new Error(`Missing sheet: ${name}`);
  const raw = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
  let blocks = 0;
  for (let dr = 0; dr < raw.length; dr++) {
    for (let c = 0; c < (raw[dr]?.length || 0); c++) {
      if (str(raw[dr][c]) !== '*') continue;
      blocks += 1;
      const rawHeader = str(raw[dr - 1]?.[c]);
      const baseHeader = normHdr(rawHeader);
      const label = str(raw[dr - 1]?.[c - 1]);
      const shift = shiftOf(rawHeader);

      let rawCellCount = 0;
      for (let p = 1; p <= 7; p++) {
        const pv = raw[dr + p]?.[c];
        if (pv === '' || pv === null || pv === undefined) continue;
        const pNum = Number(pv);
        if (!Number.isInteger(pNum) || pNum < 1 || pNum > 7) continue;
        // Only read rows whose period cell is an integer 1..7 (not labels/merged notes).
        for (let d = 0; d < 5; d++) {
          const clsRaw = str(raw[dr + p]?.[c + 1 + d]);
          if (!clsRaw || clsRaw === '-') continue;
          rawCellCount += 1;
          if (!baseHeader) throw new Error(`Blank header above * at r${dr} c${c} (${version})`);
          if (SKIP_HEADERS.has(baseHeader)) continue;
          if (!label || label === '-' || NON_PERIOD_LABELS.has(label.toLowerCase())) continue;

          const teacher = HEADER_TO_TEACHER.get(baseHeader);
          if (!teacher) {
            throw new Error(`Unmapped routine header "${baseHeader}" (raw "${rawHeader}") with slot "${clsRaw}" at ${name} r${dr + p} c${c + 1 + d}`);
          }
          const [startTime, endTime] = TIME_MAP[shift][pNum];
          const className = clsRaw;
          const subject = resolveSlotSubject(label, baseHeader);
          const dedupeKey = [teacher.id, DAYS[d], startTime, endTime, className, subject].join('|');
          if (seenSlotKeys.has(dedupeKey)) continue;
          seenSlotKeys.add(dedupeKey);
          slots.push({
            teacherId: teacher.id,
            teacherName: teacher.name,
            day: DAYS[d],
            version,
            className,
            section: '',
            subject,
            periodLabel: `Period ${pNum}`,
            startTime,
            endTime,
            room: '',
            _shift: shift, // internal only, stripped before writing
          });
          addSubject(teacher.id, subject);
        }
      }
      headerSlotCount.set(baseHeader, (headerSlotCount.get(baseHeader) || 0) + rawCellCount);

      // Teacher-level extra subject inferences tied to a header/label.
      const mappedTeacher = HEADER_TO_TEACHER.get(baseHeader);
      if (mappedTeacher) {
        for (const s of extraSubjectsFor(label, mappedTeacher.empId || null)) {
          addSubject(mappedTeacher.id, s);
        }
      }
    }
  }
  blockCountBySheet[version] = blocks;
}

// Every mapped header and skip header must have appeared in the workbook (catches typos in maps).
for (const key of HEADER_TO_TEACHER.keys()) {
  if (!headerSlotCount.has(key)) throw new Error(`Header "${key}" is in HEADER_TO_TEACHER but never found in routine sheets`);
}
for (const key of SKIP_HEADERS) {
  if ((headerSlotCount.get(key) || 0) !== 0) {
    throw new Error(`SKIP_HEADERS "${key}" has ${headerSlotCount.get(key) || 0} slots; refusing to skip non-empty header`);
  }
}
// Any unmapped header with slots must already have thrown above; also guard explicit zero-slot headers.
for (const [header, count] of headerSlotCount.entries()) {
  if (count === 0 && !SKIP_HEADERS.has(header) && !HEADER_TO_TEACHER.has(header)) {
    console.warn(`Note: unmapped header "${header}" has 0 class cells (ignored)`);
  }
}

/* -------------------- Finalize subjects, sort & number routines -------------------- */

for (const t of [...listedTeachers, ...EXTRA_TEACHERS]) {
  for (const s of t.subjects) addSubject(t.id, s);
  for (const s of inferSubjectsFromName(t.name)) addSubject(t.id, s);
}

const allTeachers = [...listedTeachers, ...EXTRA_TEACHERS].map((t) => {
  const set = teacherSubjects.get(t.id) || new Set();
  const subjects = [...set].filter(Boolean).sort((a, b) => a.localeCompare(b));
  return {
    id: t.id,
    empId: t.empId,
    name: t.name,
    position: t.position || '',
    subjects,
    active: true,
    maxDailyClasses: null,
    phone: '',
    email: '',
  };
});
const teacherById = new Map(allTeachers.map((t) => [t.id, t]));

// Validate & sort slots deterministically, strip internal `_shift`, assign sr_XXXX ids.
for (const s of slots) {
  if (!HHMM.test(s.startTime) || !HHMM.test(s.endTime) || toMin(s.startTime) >= toMin(s.endTime)) {
    throw new Error(`Invalid slot interval ${s.startTime}-${s.endTime} for ${s.className}`);
  }
  if (!teacherById.has(s.teacherId)) throw new Error(`Slot references unknown teacherId ${s.teacherId}`);
}

const dayOrder = new Map([...DAYS, 'Friday', 'Saturday'].map((d, i) => [d, i]));
slots.sort((a, b) =>
  a.teacherId.localeCompare(b.teacherId) ||
  (dayOrder.get(a.day) ?? 99) - (dayOrder.get(b.day) ?? 99) ||
  a.startTime.localeCompare(b.startTime) ||
  a.endTime.localeCompare(b.endTime) ||
  a.className.localeCompare(b.className) ||
  a.subject.localeCompare(b.subject) ||
  a.version.localeCompare(b.version)
);

const finalRoutines = slots.map((s, i) => {
  const out = { id: `sr_${String(i + 1).padStart(4, '0')}` };
  for (const [k, v] of Object.entries(s)) {
    if (k.startsWith('_')) continue;
    out[k] = v;
  }
  return out;
});

/* -------------------- Verification & reporting -------------------- */

const empTeachers = allTeachers.filter((t) => t.id.startsWith('emp_'));
const extraTeachersOut = allTeachers.filter((t) => t.id.startsWith('extra_'));
if (empTeachers.length !== 89 || extraTeachersOut.length !== 10 || allTeachers.length !== 99) {
  throw new Error(`Teacher count invariant failed: emp=${empTeachers.length}, extra=${extraTeachersOut.length}`);
}
if (allTeachers.some((t) => t.name === 'All Support teachers' || /sazedul/i.test(t.name))) {
  throw new Error('Forbidden teacher name present in output');
}
const listedNoRoutines = new Set(
  empTeachers.filter((t) => !finalRoutines.some((r) => r.teacherId === t.id)).map((t) => t.empId)
);
const EXPECTED_ZERO_SLOT_EMP = ['10045', '10151', '10083', '10190', '10037', '10020', '10074', '10075', '10076', '10077', '10080', '10119', '10120', '10121', '10134', '10056', '10171', '10165'];
if (JSON.stringify([...listedNoRoutines].sort()) !== JSON.stringify([...EXPECTED_ZERO_SLOT_EMP].sort())) {
  throw new Error(`Zero-routine listed Emp IDs mismatch: got ${JSON.stringify([...listedNoRoutines].sort())}`);
}

// Count regular self-overlaps (source-data parallel blocks) per teacher/day.
let selfOverlapPairs = 0;
const selfOverlapByTeacher = new Map();
for (const t of allTeachers) {
  for (const day of DAYS) {
    const daySlots = finalRoutines.filter((r) => r.teacherId === t.id && r.day === day);
    for (let i = 0; i < daySlots.length; i++) {
      for (let j = i + 1; j < daySlots.length; j++) {
        const a = daySlots[i], b = daySlots[j];
        if (toMin(a.startTime) < toMin(b.endTime) && toMin(b.startTime) < toMin(a.endTime)) {
          selfOverlapPairs += 1;
          selfOverlapByTeacher.set(t.name, (selfOverlapByTeacher.get(t.name) || 0) + 1);
        }
      }
    }
  }
}

fs.mkdirSync(dataDir, { recursive: true });
fs.writeFileSync(path.join(dataDir, 'teachers.json'), JSON.stringify(allTeachers, null, 2) + '\n');
fs.writeFileSync(path.join(dataDir, 'routines.json'), JSON.stringify(finalRoutines, null, 2) + '\n');
fs.writeFileSync(path.join(dataDir, 'timeMap.json'), JSON.stringify(TIME_MAP, null, 2) + '\n');

console.log('Workbook import complete.');
console.log(`  Blocks: ${JSON.stringify(blockCountBySheet)}`);
console.log(`  Teachers: ${allTeachers.length} (89 LELLC + 10 routine-only extras; ${headerSlotCount.size} unique base headers)`);
console.log(`  Routines: ${finalRoutines.length} slots (NDMSC=${finalRoutines.filter((r) => r.version === 'NDMSC').length}, JIDSC=${finalRoutines.filter((r) => r.version === 'JIDSC').length})`);
console.log(`  Listed teachers with routines: ${empTeachers.length - listedNoRoutines.size}, with 0 routines: ${listedNoRoutines.size}`);
console.log(`  Source-data overlapping regular slot pairs (logged, not errors): ${selfOverlapPairs}`);
if (selfOverlapByTeacher.size) {
  console.log('    By teacher:', Object.fromEntries([...selfOverlapByTeacher.entries()].sort((a, b) => b[1] - a[1])));
}
const spotIds = ['10136', '10184', '10191', '10118', '10098', '10180'];
for (const emp of spotIds) {
  const t = empIdToTeacher.get(emp);
  const rs = finalRoutines.filter((r) => r.teacherId === t.id);
  console.log(`  Spot ${emp} ${t.name}: ${rs.length} slots, subjects=[${t.id && allTeachers.find((x) => x.id === t.id).subjects.join(', ')}]`);
}
for (const t of extraTeachersOut) {
  const rs = finalRoutines.filter((r) => r.teacherId === t.id);
  console.log(`  Extra ${t.id} ${t.name}: ${rs.length} slots, subjects=[${t.subjects.join(', ')}]`);
}
