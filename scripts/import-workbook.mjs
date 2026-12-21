/**
 * Importer for the school's "Teachers list.xlsx" workbook.
 *
 * Reads:
 *  - "Teachers list for taking LELLC"  -> canonical teacher pool
 *  - "NDMSC Teachers routine"          -> NDMSC routine slots
 *  - "JIDSC Teachers Routine"          -> JIDSC routine slots
 *
 * Writes:
 *  - client/src/data/teachers.json
 *  - client/src/data/routines.json
 *  - client/src/data/timeMap.json      (editable default period -> interval map)
 *
 * The routine sheets are matrix blocks: each block has a subject in one cell,
 * teacher name in the next, a "* / Sun / Mon / Tue / Wed / Thu" header row,
 * then 7 period rows with class values.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const dataDir = path.join(root, 'client', 'src', 'data');

let XLSX;
try { XLSX = (await import('xlsx')).default; }
catch { console.error('Missing dependency. Run: npm install'); process.exit(1); }

const workbookPath = process.argv[2] || path.join(root, 'Teachers list.xlsx');
if (!fs.existsSync(workbookPath)) { console.error(`Workbook not found: ${workbookPath}`); process.exit(1); }

const wb = XLSX.readFile(workbookPath);
const str = (v) => String(v ?? '').replace(/\u00a0/g, ' ').trim();
const num = (v) => typeof v === 'number' ? v : Number(str(v));
const isInt = (v) => Number.isInteger(num(v)) && str(v) !== '';

/* ---------------- Teachers ---------------- */
function readTeachers() {
  const sheet = wb.SheetNames.find((n) => /teachers list/i.test(n)) || 'Teachers list for taking LELLC';
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheet], { defval: '', header: 1 });
  const out = [];
  for (let i = 3; i < rows.length; i++) {
    const name = str(rows[i][2]);
    if (!name) break;
    const empId = str(rows[i][1]);
    const position = str(rows[i][3]);
    out.push({
      id: empId ? `emp_${empId}` : `t_${String(out.length + 1).padStart(3, '0')}`,
      name,
      subjects: inferSubjectsFromName(name),
      active: true,
      position,
    });
  }
  return out;
}

function inferSubjectsFromName(name) {
  const s = [];
  const l = name.toLowerCase();
  if (/\bbangla\b|\bban\)/.test(l)) s.push('Bangla');
  if (/\benglish\b|\beng\)/.test(l)) s.push('English');
  if (/\bmath\b/.test(l)) s.push('Math');
  if (/\bphy|physics/.test(l)) s.push('Physics');
  if (/\bict\b/.test(l)) s.push('ICT');
  if (/\bacc|account/.test(l)) s.push('Accounting');
  if (/\becon|finance|\bfb\b/.test(l)) s.push('Finance');
  if (/\bagri/.test(l)) s.push('Agriculture');
  return [...new Set(s)];
}

/* ---------------- Name matching ---------------- */
const HEADER_ALIASES = {
  'sukumar (english)': 'Sukumar Devnath',
  'mamun (english)': 'Mahamudul Hasan (Eng)',
  'fatema (english)': 'Fatema Akter',
  'faysal (english)': 'Tonay Faisal',
  'razu (english)': 'Riajul Hasan Raju',
  'saidul (english)': 'Saidul Islam',
  'delowar (english)': 'Deluar Hosen',
  'munira (bangla)': 'Munira Sultana',
  'eti (bangla)': 'Eti Akter',
  'aiyash (bangla)': 'Ayash',
  'mohsin (bangla)': 'MD Mohoshen Ali',
  'al amin (math)': 'Al-Amin Math',
  'saiful (math)': 'Md. Saiful Islam',
  'nasrin (math)': 'Nasrin Ahmed',
  'sanjida (math)': 'Sanjida Sultana',
  'omar faruk': 'Omar Faruk PhE',
  'omar faruk(physical)': 'Omar Faruk PhE',
  'shohel rana (finance)': 'Md.Shohel Rana',
  'misbah (english)': 'Misba Ul Haque Chowhdury',
  'zakaria (english)': 'Zakaria Mondal',
  'afrin (bangla)': 'Afrin Islam',
  'jinat (math)': 'Jinat Afroz',
  'shohidul (math)': 'Md. Shohidul Islam',
  'nazmul hasan fahad (che)': 'Nazmul Hasan fahad',
  'tanvir': 'Md. Tanvir Hosain',
  'navana afroz (ict)': 'Navana Afroz',
  'nazmun ( play )': 'Najmun Nahar',
  'hosneara lipi ( nursary )': 'Lipi',
  'jannatul naium shoma (agriculture)': 'Jannatul Naum Shoma',
  'dipaon (agriculture)': 'Dipaon Sarker',
};

function normKey(s) {
  return str(s)
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/,/g, ' ')
    .replace(/\b(morning|day)\s*shift\b/g, '')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}

function resolveTeacher(headerName, teachers) {
  const raw = str(headerName).toLowerCase().replace(/\s+/g, ' ');
  if (HEADER_ALIASES[raw]) {
    const found = teachers.find((t) => t.name === HEADER_ALIASES[raw]);
    if (found) return found;
  }
  const key = normKey(headerName);
  let best = null;
  let bestScore = 0;
  for (const t of teachers) {
    const tk = normKey(t.name);
    if (!tk) continue;
    let score = 0;
    if (tk === key) score = 100;
    else if (tk.includes(key) || key.includes(tk)) score = 80;
    else {
      const a = new Set(key.match(/[a-z]{3,}/g) || []);
      const b = new Set(tk.match(/[a-z]{3,}/g) || []);
      const overlap = [...a].filter((x) => b.has(x)).length;
      score = overlap * 10;
    }
    if (score > bestScore) { bestScore = score; best = t; }
  }
  return bestScore >= 20 ? best : null;
}

/* ---------------- Subject normalization ---------------- */
function subjectFromLabel(label, headerName) {
  let s = str(label).toLowerCase().replace(/\s+/g, ' ');
  const alias = {
    'english/hs': 'English', 'english': 'English', 'bangla': 'Bangla', 'math': 'Math',
    'physics': 'Physics', 'civics/bgs': 'Civics', 'fb': 'Finance', 'finance': 'Finance',
    'ict/dt': 'ICT', 'ict': 'ICT', 'science': 'Science', 'religion islam': 'Religion',
    'play': 'Play', 'nursary': 'Nursery', 'nursery': 'Nursery',
    'economics': 'Economics', 'agriculture': 'Agriculture', 'agri': 'Agriculture',
  };
  if (alias[s]) return alias[s];
  const paren = /\(([^)]+)\)/.exec(str(headerName));
  if (paren) {
    const inner = paren[1].toLowerCase();
    if (inner.includes('che')) return 'Chemistry';
    if (inner.includes('physical')) return 'Physical Education';
    if (inner.includes('english')) return 'English';
    if (inner.includes('bangla')) return 'Bangla';
    if (inner.includes('math')) return 'Math';
    if (inner.includes('ict')) return 'ICT';
  }
  if (/physical/i.test(headerName)) return 'Physical Education';
  return str(label).replace(/\b\w/g, (c) => c.toUpperCase()) || 'General';
}

/* ---------------- Time maps ---------------- */
// JIDSC periods 1-4 derived from the workbook's "Time Schedule" block.
// Periods 5-7 are the afternoon continuation. NDMSC uses a standard 45-minute map.
// Both maps are written to timeMap.json and can be edited; the UI also allows editing slots.
const TIME_MAPS = {
  JIDSC: {
    1: ['09:00', '09:30'], 2: ['09:35', '10:05'], 3: ['10:15', '10:45'],
    4: ['10:50', '11:20'], 5: ['12:10', '12:40'], 6: ['12:45', '13:15'], 7: ['13:30', '14:00'],
  },
  NDMSC: {
    1: ['09:00', '09:45'], 2: ['09:45', '10:30'], 3: ['10:30', '11:15'],
    4: ['11:15', '12:00'], 5: ['12:00', '12:45'], 6: ['12:45', '13:30'], 7: ['13:30', '14:15'],
  },
};

const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'];
const DAY_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const VERSION_SHEETS = [
  { sheet: 'NDMSC Teachers routine', version: 'NDMSC' },
  { sheet: 'JIDSC Teachers Routine', version: 'JIDSC' },
];

/* ---------------- Routines ---------------- */
function readRoutines(teachers) {
  const out = [];
  const extraTeachers = new Map();

  for (const { sheet, version } of VERSION_SHEETS) {
    if (!wb.SheetNames.includes(sheet)) continue;
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheet], { defval: '', header: 1 });
    let blockNo = 0;

    for (let r = 0; r < rows.length - 2; r++) {
      // Horizontal teacher blocks on this header row
      for (let c = 0; c < (rows[r]?.length || 0) - 6; c++) {
        const label = str(rows[r][c]);
        const headerName = str(rows[r][c + 1]);
        if (!label || !headerName) continue;
        const dayRow = rows[r + 1] || [];
        if (str(dayRow[c + 1]) !== '*') continue;
        if (!DAY_SHORT.every((d, i) => normKey(dayRow[c + 2 + i]).toLowerCase() === d.toLowerCase())) continue;

        let teacher = resolveTeacher(headerName, teachers);
        if (!teacher) {
          const key = `extra_${normKey(headerName) || extraTeachers.size + 1}`;
          if (!extraTeachers.has(key)) {
            teacher = {
              id: key,
              name: headerName.replace(/,?\s*(morning|day)\s*shift/i, '').replace(/\([^)]*\)/g, '').trim() || headerName,
              subjects: [subjectFromLabel(label, headerName)],
              active: true,
              source: `routine:${version}`,
            };
            extraTeachers.set(key, teacher);
          } else teacher = extraTeachers.get(key);
        }
        if (!teacher.subjects.includes(subjectFromLabel(label, headerName))) {
          teacher.subjects.push(subjectFromLabel(label, headerName));
        }

        for (let pr = r + 2; pr <= r + 9 && pr < rows.length; pr++) {
          const periodRaw = rows[pr]?.[c + 1];
          if (!isInt(periodRaw)) continue;
          const period = num(periodRaw);
          if (period < 1 || period > 7) continue;
          const times = TIME_MAPS[version][period];

          for (let d = 0; d < 5; d++) {
            const cell = rows[pr][c + 2 + d];
            const className = cleanClassCell(cell);
            if (!className) continue;
            out.push({
              id: `${version.toLowerCase()}-b${blockNo}-c${c}-p${period}-${DAY_SHORT[d].toLowerCase()}`,
              teacherId: teacher.id,
              teacherName: teacher.name,
              day: DAY_FULL[d],
              version,
              className,
              section: '',
              subject: subjectFromLabel(label, headerName),
              periodLabel: `Period ${period}`,
              startTime: times[0],
              endTime: times[1],
              room: '',
            });
          }
        }
        blockNo++;
      }
    }
  }

  return { routines: out, extraTeachers: [...extraTeachers.values()] };
}

function cleanClassCell(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') {
    // Excel time fractions (from the embedded schedule) are not classes.
    if (v > 0 && v < 1) return '';
    return String(Math.round(v));
  }
  const s = str(v);
  if (!s || s === '*' || s === 'Time Schedule') return '';
  if (/^\d{1,2}:\d{2}/.test(s)) return '';
  if (/^ HR$/i.test(s)) return '';
  return s.replace(/\s+/g, ' ').slice(0, 40);
}

/* ---------------- Write ---------------- */
const teachers = readTeachers();
const { routines, extraTeachers } = readRoutines(teachers);
const allTeachers = [...teachers, ...extraTeachers];

fs.mkdirSync(dataDir, { recursive: true });
fs.writeFileSync(path.join(dataDir, 'teachers.json'), JSON.stringify(allTeachers, null, 2));
fs.writeFileSync(path.join(dataDir, 'routines.json'), JSON.stringify(routines, null, 2));
fs.writeFileSync(path.join(dataDir, 'timeMap.json'), JSON.stringify(TIME_MAPS, null, 2));

console.log(`Imported ${teachers.length} listed teachers + ${extraTeachers.length} routine-only teachers = ${allTeachers.length} total`);
console.log(`Imported ${routines.length} routine slots`);
console.log(`Wrote JSON to ${dataDir}`);
