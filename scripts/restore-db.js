/**
 * Script Restore Database Firestore dari File Backup
 * 
 * Penggunaan:
 *   node scripts/restore-db.js
 * 
 * Atau dengan path file tertentu:
 *   node scripts/restore-db.js --file=backups/backup_sprint3_xxxx.json
 */

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { initializeApp } = require('firebase/app');
const { getAuth, signInWithEmailAndPassword } = require('firebase/auth');
const { getFirestore, doc, writeBatch, Timestamp } = require('firebase/firestore');

// Konfigurasi Firebase Proyek Lab-Attendance
const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || 'AIzaSyAxKLvMrCcIgzIky64TiRozAsYVyQCYDWI',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || 'lab-attendance-41997.firebaseapp.com',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || 'lab-attendance-41997',
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || 'lab-attendance-41997.firebasestorage.app',
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '358775145791',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || '1:358775145791:android:cdc121b25d9574efe8bf8a',
};

// Inisialisasi Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// Helper input terminal
function askQuestion(query, defaultValue = '') {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(query, (ans) => {
      rl.close();
      resolve(ans.trim() || defaultValue);
    });
  });
}

// Helper deserialize Firestore Timestamp
function deserializeValue(val) {
  if (val === null || val === undefined) return val;
  if (typeof val === 'object') {
    if (val._type === 'FirestoreTimestamp' && typeof val.seconds === 'number') {
      return new Timestamp(val.seconds, val.nanoseconds || 0);
    }
    if (Array.isArray(val)) {
      return val.map(deserializeValue);
    }
    const deserializedObj = {};
    for (const key of Object.keys(val)) {
      deserializedObj[key] = deserializeValue(val[key]);
    }
    return deserializedObj;
  }
  return val;
}

// Parse command line arguments
function parseArgs() {
  const args = {};
  process.argv.slice(2).forEach((arg) => {
    if (arg.startsWith('--file=')) args.file = arg.split('=')[1];
    if (arg.startsWith('--email=')) args.email = arg.split('=')[1];
    if (arg.startsWith('--password=')) args.password = arg.split('=')[1];
  });
  return args;
}

async function runRestore() {
  console.log('\n=================================================');
  console.log('🔄  RESTORE DATABASE FIRESTORE (KEMBALI KE SPRINT 3)');
  console.log('=================================================\n');

  const args = parseArgs();
  const rootDir = path.resolve(__dirname, '..');
  const targetFilePath = args.file
    ? path.resolve(rootDir, args.file)
    : path.join(rootDir, 'backup_sprint3_snapshot.json');

  if (!fs.existsSync(targetFilePath)) {
    console.error(`❌ File backup tidak ditemukan di: ${targetFilePath}`);
    console.log('Pastikan kamu sudah pernah menjalankan "node scripts/backup-db.js" terlebih dahulu.');
    process.exit(1);
  }

  console.log(`📂 Membaca file backup: ${targetFilePath}`);
  const rawData = fs.readFileSync(targetFilePath, 'utf8');
  const snapshotData = JSON.parse(rawData);

  console.log(`ℹ️  Waktu Backup : ${snapshotData.metadata?.backupDate || 'Tidak diketahui'}`);
  console.log(`ℹ️  Dibuat Oleh  : ${snapshotData.metadata?.backedUpBy || 'Tidak diketahui'}`);

  const collections = snapshotData.collections || {};
  const collectionNames = Object.keys(collections);

  if (collectionNames.length === 0) {
    console.error('❌ Tidak ada data koleksi yang dapat di-restore di file ini.');
    process.exit(1);
  }

  console.log('\n⚠️  PERINGATAN:');
  console.log('Proses ini akan menimpa/mengembalikan data dokumen pada koleksi Firestore');
  console.log('ke kondisi saat file snapshot ini dibuat.');

  const confirm = await askQuestion('\nApakah Anda yakin ingin melanjutkan proses RESTORE? (ketik "ya" untuk lanjut): ');
  if (confirm.toLowerCase() !== 'ya') {
    console.log('⛔ Proses restore dibatalkan.');
    process.exit(0);
  }

  const email = args.email || (await askQuestion('\nMasukkan Email Asisten [saefirdaus@gmail.com]: ', 'saefirdaus@gmail.com'));
  const password = args.password || (await askQuestion(`Masukkan Password untuk ${email}: `));

  if (!password) {
    console.error('❌ Password tidak boleh kosong!');
    process.exit(1);
  }

  console.log('\n🔐 Melakukan autentikasi ke Firebase...');
  try {
    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    console.log(`✅ Berhasil login sebagai: ${userCredential.user.email}`);
  } catch (err) {
    console.error('❌ Gagal login:', err.message);
    process.exit(1);
  }

  console.log('\n📤 Memulai proses pengembalian (restore) data ke Firestore...\n');

  let totalRestored = 0;

  for (const colName of collectionNames) {
    const docsMap = collections[colName];
    const docIds = Object.keys(docsMap);
    const count = docIds.length;

    if (count === 0) {
      console.log(`⚪ Koleksi '${colName}' kosong, dilewati.`);
      continue;
    }

    process.stdout.write(`⏳ Menulis koleksi '${colName}' (${count} dokumen)... `);

    // Batch write maksimal 400 per transaksi (batas Firestore adalah 500)
    const BATCH_SIZE = 400;
    for (let i = 0; i < docIds.length; i += BATCH_SIZE) {
      const batch = writeBatch(db);
      const chunkIds = docIds.slice(i, i + BATCH_SIZE);

      for (const id of chunkIds) {
        const docRef = doc(db, colName, id);
        const data = deserializeValue(docsMap[id]);
        batch.set(docRef, data);
      }

      await batch.commit();
    }

    totalRestored += count;
    console.log('✓ Selesai!');
  }

  console.log('\n=================================================');
  console.log('🎉  RESTORE BERHASIL!');
  console.log('=================================================');
  console.log(`📊 Total Dokumen Dipulihkan: ${totalRestored} dokumen`);
  console.log('✨ Database Firestore kamu sekarang sudah kembali persis seperti kondisi Sprint 3!\n');

  process.exit(0);
}

runRestore().catch((err) => {
  console.error('\n❌ Terjadi kesalahan:', err);
  process.exit(1);
});
