/**
 * Script Backup Database Firestore (Sprint 3 Snapshot)
 * 
 * Penggunaan:
 *   node scripts/backup-db.js
 * 
 * Atau dengan argument:
 *   node scripts/backup-db.js --email=saefirdaus@gmail.com --password=rahasia
 */

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { initializeApp } = require('firebase/app');
const { getAuth, signInWithEmailAndPassword } = require('firebase/auth');
const { getFirestore, collection, getDocs } = require('firebase/firestore');

// Konfigurasi Firebase Proyek Lab-Attendance
const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || 'AIzaSyAxKLvMrCcIgzIky64TiRozAsYVyQCYDWI',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || 'lab-attendance-41997.firebaseapp.com',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || 'lab-attendance-41997',
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || 'lab-attendance-41997.firebasestorage.app',
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '358775145791',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || '1:358775145791:android:cdc121b25d9574efe8bf8a',
};

// Koleksi yang dibackup
const COLLECTIONS_TO_BACKUP = [
  'users',
  'classes',
  'sessions',
  'attendance',
  'leaveRequests',
  'labLocations',
  'fcmTokens',
  'userNotifications',
];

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

// Helper serialize Firestore Timestamp
function serializeValue(val) {
  if (val === null || val === undefined) return val;
  if (typeof val === 'object') {
    // Deteksi Firestore Timestamp (punya seconds & nanoseconds)
    if (typeof val.seconds === 'number' && typeof val.nanoseconds === 'number') {
      return {
        _type: 'FirestoreTimestamp',
        seconds: val.seconds,
        nanoseconds: val.nanoseconds,
        iso: val.toDate ? val.toDate().toISOString() : null,
      };
    }
    if (Array.isArray(val)) {
      return val.map(serializeValue);
    }
    const serializedObj = {};
    for (const key of Object.keys(val)) {
      serializedObj[key] = serializeValue(val[key]);
    }
    return serializedObj;
  }
  return val;
}

// Parse command line arguments
function parseArgs() {
  const args = {};
  process.argv.slice(2).forEach((arg) => {
    if (arg.startsWith('--email=')) args.email = arg.split('=')[1];
    if (arg.startsWith('--password=')) args.password = arg.split('=')[1];
  });
  return args;
}

async function runBackup() {
  console.log('\n=================================================');
  console.log('📦  BACKUP DATABASE FIRESTORE (SPRINT 3 SNAPSHOT)');
  console.log('=================================================\n');

  const args = parseArgs();
  const email = args.email || (await askQuestion('Masukkan Email Asisten [saefirdaus@gmail.com]: ', 'saefirdaus@gmail.com'));
  const password = args.password || (await askQuestion(`Masukkan Password untuk ${email}: `));

  if (!password) {
    console.error('❌ Password tidak boleh kosong!');
    process.exit(1);
  }

  console.log('\n🔐 Melakukan autentikasi ke Firebase...');
  try {
    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    console.log(`✅ Berhasil login sebagai: ${userCredential.user.email} (UID: ${userCredential.user.uid})`);
  } catch (err) {
    console.error('❌ Gagal login:', err.message);
    process.exit(1);
  }

  console.log('\n📥 Memulai proses penarikan data dari Firestore...\n');

  const snapshotData = {
    metadata: {
      backupDate: new Date().toISOString(),
      projectId: firebaseConfig.projectId,
      backedUpBy: email,
      sprint: 'Sprint 3 Final',
    },
    collections: {},
  };

  let totalDocs = 0;

  for (const colName of COLLECTIONS_TO_BACKUP) {
    process.stdout.write(`⏳ Mengunduh koleksi '${colName}'... `);
    try {
      const colRef = collection(db, colName);
      const snapshot = await getDocs(colRef);
      const docsMap = {};

      snapshot.forEach((doc) => {
        docsMap[doc.id] = serializeValue(doc.data());
      });

      const count = Object.keys(docsMap).length;
      snapshotData.collections[colName] = docsMap;
      totalDocs += count;
      console.log(`✓ (${count} dokumen)`);
    } catch (err) {
      console.log(`⚠️ Gagal (${err.message})`);
      snapshotData.collections[colName] = {};
    }
  }

  // Tentukan path output
  const rootDir = path.resolve(__dirname, '..');
  const mainSnapshotPath = path.join(rootDir, 'backup_sprint3_snapshot.json');
  const backupsDir = path.join(rootDir, 'backups');

  if (!fs.existsSync(backupsDir)) {
    fs.mkdirSync(backupsDir, { recursive: true });
  }

  const timestampStr = new Date().toISOString().replace(/[:.]/g, '-');
  const timestampedPath = path.join(backupsDir, `backup_sprint3_${timestampStr}.json`);

  const jsonString = JSON.stringify(snapshotData, null, 2);

  // Simpan ke file utama dan arsip waktu
  fs.writeFileSync(mainSnapshotPath, jsonString, 'utf8');
  fs.writeFileSync(timestampedPath, jsonString, 'utf8');

  console.log('\n=================================================');
  console.log('🎉  BACKUP BERHASIL DISELESAIKAN!');
  console.log('=================================================');
  console.log(`📊 Total Dokumen Tersimpan : ${totalDocs} dokumen`);
  console.log(`📁 File Snapshot Utama    : ${mainSnapshotPath}`);
  console.log(`📁 File Arsip Cadangan    : ${timestampedPath}`);
  console.log('\n💡 Data database Sprint 3 kamu sekarang sudah aman terkunci di laptop!');
  console.log('   Jika sewaktu-waktu data rusak, jalankan: node scripts/restore-db.js\n');

  process.exit(0);
}

runBackup().catch((err) => {
  console.error('\n❌ Terjadi kesalahan:', err);
  process.exit(1);
});
