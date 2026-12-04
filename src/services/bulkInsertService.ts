import {
  collection,
  doc,
  addDoc,
  getDoc,
  writeBatch,
  arrayUnion,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  BulkInsertType,
  BulkParsedRow,
  Role,
} from '../types/models';
import { validateEmail, validateNim } from '../utils/validators';
import { getTemplateInfo } from '../utils/templateDownloader';

/**
 * Validasi satu baris data bulk insert berdasarkan tipenya
 */
export function validateBulkRow(
  data: Record<string, any>,
  type: BulkInsertType,
  availableLabIds?: string[]
): string[] {
  const errors: string[] = [];

  if (type === 'LAB') {
    const namaLab = String(data.nama_lab ?? '').trim();
    const gedung = String(data.gedung ?? '').trim();
    const lat = Number(data.latitude);
    const lng = Number(data.longitude);
    const radius = Number(data.radius_meter);
    const tolerance = Number(data.toleransi_terlambat_menit);

    if (!namaLab) errors.push('nama_lab wajib diisi');
    if (!gedung) errors.push('gedung wajib diisi');
    if (Number.isNaN(lat) || lat < -90 || lat > 90) {
      errors.push('latitude harus angka (-90 s.d. 90)');
    }
    if (Number.isNaN(lng) || lng < -180 || lng > 180) {
      errors.push('longitude harus angka (-180 s.d. 180)');
    }
    if (
      data.radius_meter !== '' &&
      data.radius_meter !== undefined &&
      (Number.isNaN(radius) || radius < 10 || radius > 2000)
    ) {
      errors.push('radius_meter harus 10-2000 meter');
    }
    if (
      data.toleransi_terlambat_menit !== '' &&
      data.toleransi_terlambat_menit !== undefined &&
      (Number.isNaN(tolerance) || tolerance < 0 || tolerance > 120)
    ) {
      errors.push('toleransi_terlambat_menit harus 0-120 menit');
    }
  } else if (type === 'PRAKTIKAN') {
    const nim = String(data.nim ?? '').trim();
    const nama = String(data.nama ?? '').trim();
    const email = String(data.email ?? '').trim();
    const labId = String(data.lab_id ?? '').trim();

    const nimErr = validateNim(nim);
    if (nimErr) errors.push(nimErr);
    if (!nama) errors.push('nama wajib diisi');
    const emailErr = validateEmail(email);
    if (emailErr) errors.push(emailErr);
    if (!labId) {
      errors.push('lab_id wajib diisi');
    } else if (
      availableLabIds &&
      availableLabIds.length > 0 &&
      !availableLabIds.includes(labId)
    ) {
      errors.push(`lab_id "${labId}" tidak ditemukan`);
    }
  } else if (type === 'ASPRAK') {
    const nipNim = String(data.nip_nim ?? '').trim();
    const nama = String(data.nama ?? '').trim();
    const email = String(data.email ?? '').trim();
    const labId = String(data.lab_id ?? '').trim();

    if (!nipNim) errors.push('nip_nim wajib diisi');
    if (!nama) errors.push('nama wajib diisi');
    const emailErr = validateEmail(email);
    if (emailErr) errors.push(emailErr);
    if (!labId) {
      errors.push('lab_id wajib diisi');
    } else if (
      availableLabIds &&
      availableLabIds.length > 0 &&
      !availableLabIds.includes(labId)
    ) {
      errors.push(`lab_id "${labId}" tidak ditemukan`);
    }
  }

  return errors;
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Parse teks CSV atau JSON menjadi daftar BulkParsedRow
 */
export function parseBulkInput(
  rawText: string,
  type: BulkInsertType,
  availableLabIds?: string[]
): BulkParsedRow[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  const template = getTemplateInfo(type);
  const expectedHeaders = template.headers;

  let records: Record<string, any>[] = [];

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed);
    const arr = Array.isArray(parsed) ? parsed : [parsed];
    records = arr.map((item) => {
      const normalized: Record<string, any> = {};
      expectedHeaders.forEach((h) => {
        normalized[h] = item?.[h] !== undefined ? String(item[h]) : '';
      });
      return normalized;
    });
  } else {
    const lines = trimmed
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (lines.length === 0) return [];

    // Deteksi apakah ini CSV format resmi UNDIP (punya header metadata di atas, lalu baris header "No,NIM,Nama,...")
    let detectedLabId = '';
    let headerRowIndex = -1;

    for (let i = 0; i < lines.length; i++) {
      const colsLower = splitCsvLine(lines[i]).map((c) => c.toLowerCase());
      const joined = colsLower.join(' ');
      if (joined.includes('lab tempat') && availableLabIds && availableLabIds.length > 0) {
        const rawLab = lines[i].split(':').slice(1).join(':').trim().toLowerCase();
        const matched = availableLabIds.find(
          (id) =>
            rawLab.includes(id.toLowerCase()) ||
            rawLab.includes(id.replace(/^lab-/, '').toLowerCase() + '/') ||
            rawLab.includes('lab ' + id.replace(/^lab-/, '').toLowerCase())
        );
        if (matched) detectedLabId = matched;
      }
      if (
        type === 'PRAKTIKAN' &&
        colsLower.includes('nim') &&
        colsLower.includes('nama')
      ) {
        headerRowIndex = i;
        break;
      }
    }

    if (type === 'PRAKTIKAN' && headerRowIndex >= 0) {
      const headerCols = splitCsvLine(lines[headerRowIndex]).map((c) =>
        c.toLowerCase().trim()
      );
      const nimIdx = headerCols.indexOf('nim');
      const namaIdx = headerCols.indexOf('nama');
      const emailIdx = headerCols.indexOf('email');
      const labIdx = headerCols.indexOf('lab_id');

      for (let i = headerRowIndex + 1; i < lines.length; i++) {
        const cols = splitCsvLine(lines[i]);
        const nim = String(cols[nimIdx] ?? '').trim();
        const nama = String(cols[namaIdx] ?? '').trim();
        if (!nim && !nama) continue; // Lewati baris kosong (misal 29,,, s.d. 40,,,)

        const email =
          emailIdx >= 0 && cols[emailIdx]
            ? String(cols[emailIdx]).trim()
            : nim
            ? `${nim}@students.undip.ac.id`
            : '';
        const labId =
          labIdx >= 0 && cols[labIdx]
            ? String(cols[labIdx]).trim()
            : detectedLabId;

        records.push({
          nim,
          nama,
          email,
          lab_id: labId,
        });
      }
    } else {
      const firstCols = splitCsvLine(lines[0]).map((c) => c.toLowerCase());
      const hasHeader = expectedHeaders.some((h) => firstCols.includes(h));
      const headers = hasHeader ? firstCols : expectedHeaders;
      const startIdx = hasHeader ? 1 : 0;

      for (let i = startIdx; i < lines.length; i++) {
        const cols = splitCsvLine(lines[i]);
        const obj: Record<string, any> = {};
        expectedHeaders.forEach((h, idx) => {
          const headerPos = headers.indexOf(h);
          const colIndex = headerPos >= 0 ? headerPos : idx;
          obj[h] = cols[colIndex] !== undefined ? cols[colIndex] : '';
        });
        records.push(obj);
      }
    }
  }

  return records.map((data, index) => {
    const errors = validateBulkRow(data, type, availableLabIds);
    const isValid = errors.length === 0;
    return {
      id: `row-${Date.now()}-${index}`,
      isValid,
      isAccepted: isValid,
      errors,
      data,
    };
  });
}

/**
 * Menyimpan semua baris yang diterima (isAccepted) dan valid (isValid) ke Firestore
 */
export async function commitBulkInsert(params: {
  type: BulkInsertType;
  rows: BulkParsedRow[];
  actorName: string;
  actorRole?: Role;
  courseTitle?: string;
}): Promise<{ savedCount: number }> {
  const { type, rows, actorName, actorRole = 'aslab', courseTitle } = params;
  const targetRows = rows.filter((r) => r.isAccepted && r.isValid);

  if (targetRows.length === 0) {
    throw new Error('Tidak ada baris valid yang disetujui untuk disimpan.');
  }

  const batch = writeBatch(db);

  if (type === 'LAB') {
    targetRows.forEach((row, idx) => {
      const namaLab = String(row.data.nama_lab).trim();
      const slug = namaLab
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const labId = slug ? `${slug}-${Date.now().toString(36)}-${idx}` : `lab-${Date.now()}-${idx}`;
      const labRef = doc(db, 'labLocations', labId);

      const radius = Number(row.data.radius_meter) || 100;
      const tolerance =
        row.data.toleransi_terlambat_menit !== '' &&
        row.data.toleransi_terlambat_menit !== undefined
          ? Number(row.data.toleransi_terlambat_menit)
          : 15;

      batch.set(labRef, {
        id: labId,
        name: namaLab,
        building: String(row.data.gedung).trim(),
        latitude: Number(row.data.latitude),
        longitude: Number(row.data.longitude),
        radiusMeters: radius,
        maxLateToleranceMinutes: Number.isNaN(tolerance) ? 15 : tolerance,
        courseTitle: courseTitle?.trim() || '',
        status: 'AKTIF',
        assignedAsprakIds: [],
        assignedStudentIds: [],
        createdBy: actorName,
        updatedAt: serverTimestamp(),
      });
    });
  } else {
    // Cek keberadaan dokumen lab terlebih dahulu agar batch tidak gagal
    const uniqueLabIds = Array.from(
      new Set(targetRows.map((r) => String(r.data.lab_id).trim()))
    );
    const existingLabIds = new Set<string>();
    for (const lid of uniqueLabIds) {
      const snap = await getDoc(doc(db, 'labLocations', lid));
      if (snap.exists()) {
        existingLabIds.add(lid);
      }
    }

    targetRows.forEach((row) => {
      const labId = String(row.data.lab_id).trim();
      const nama = String(row.data.nama).trim();
      const email = String(row.data.email).trim().toLowerCase();

      if (type === 'PRAKTIKAN') {
        const nim = String(row.data.nim).trim();
        const userId = `mhs-${nim}`;
        const userRef = doc(db, 'users', userId);
        batch.set(
          userRef,
          {
            uid: userId,
            name: nama,
            email,
            nim,
            role: 'praktikan',
            roles: ['praktikan'],
            labId,
            createdAt: serverTimestamp(),
          },
          { merge: true }
        );

        if (existingLabIds.has(labId)) {
          batch.update(doc(db, 'labLocations', labId), {
            assignedStudentIds: arrayUnion(userId),
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        const nipNim = String(row.data.nip_nim).trim();
        const userId = `asprak-${nipNim}`;
        const userRef = doc(db, 'users', userId);
        batch.set(
          userRef,
          {
            uid: userId,
            name: nama,
            email,
            identifier: nipNim,
            role: 'asisten',
            roles: ['asisten'],
            labId,
            createdAt: serverTimestamp(),
          },
          { merge: true }
        );

        if (existingLabIds.has(labId)) {
          batch.update(doc(db, 'labLocations', labId), {
            assignedAsprakIds: arrayUnion(userId),
            updatedAt: serverTimestamp(),
          });
        }
      }
    });
  }

  await batch.commit();

  const labelMap: Record<BulkInsertType, string> = {
    LAB: 'Laboratorium',
    PRAKTIKAN: 'Praktikan',
    ASPRAK: 'Asprak',
  };

  try {
    await addDoc(collection(db, 'labActivities'), {
      labId: 'bulk',
      labName: 'Semua Lab',
      action: 'BULK_IMPORT',
      description: `Impor massal ${targetRows.length} data ${labelMap[type]} berhasil disimpan`,
      actorName,
      actorRole,
      timestamp: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Gagal mencatat aktivitas BULK_IMPORT:', err);
  }

  return { savedCount: targetRows.length };
}
