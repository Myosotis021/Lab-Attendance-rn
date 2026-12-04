const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3001;
const MIDTRANS_SERVER_KEY = process.env.MIDTRANS_SERVER_KEY || '';
const MIDTRANS_IS_PRODUCTION = process.env.MIDTRANS_IS_PRODUCTION === 'true';

const SNAP_BASE_URL = MIDTRANS_IS_PRODUCTION
  ? 'https://app.midtrans.com/snap/v1/transactions'
  : 'https://app.sandbox.midtrans.com/snap/v1/transactions';

const API_BASE_URL = MIDTRANS_IS_PRODUCTION
  ? 'https://api.midtrans.com/v2'
  : 'https://api.sandbox.midtrans.com/v2';

// --- Opsional: Inisialisasi Firebase Admin SDK untuk update Firestore dari Webhook ---
let firestoreDb = null;
let admin = null;
try {
  const serviceAccountRel = process.env.FIREBASE_SERVICE_ACCOUNT_PATH || './serviceAccountKey.json';
  const serviceAccountAbs = path.resolve(__dirname, serviceAccountRel);
  if (fs.existsSync(serviceAccountAbs)) {
    admin = require('firebase-admin');
    const serviceAccount = require(serviceAccountAbs);
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
    });
    firestoreDb = admin.firestore();
    console.log('[Firebase Admin] Terhubung ke Firestore untuk update webhook otomatis.');
  } else {
    console.warn(
      '[Firebase Admin] serviceAccountKey.json tidak ditemukan. Webhook tetap jalan, namun sinkronisasi Firestore akan dilakukan via fallback client.'
    );
  }
} catch (err) {
  console.warn('[Firebase Admin] Gagal inisialisasi:', err.message);
}

function getMidtransAuthHeader() {
  if (!MIDTRANS_SERVER_KEY || MIDTRANS_SERVER_KEY.includes('xxxx')) {
    throw new Error(
      'MIDTRANS_SERVER_KEY belum dikonfigurasi di backend/.env.'
    );
  }
  const encoded = Buffer.from(`${MIDTRANS_SERVER_KEY}:`).toString('base64');
  return `Basic ${encoded}`;
}

function mapMidtransStatus(transactionStatus, fraudStatus) {
  if (transactionStatus === 'capture') {
    return fraudStatus === 'challenge' ? 'pending' : 'success';
  }
  if (transactionStatus === 'settlement') {
    return 'success';
  }
  if (transactionStatus === 'pending') {
    return 'pending';
  }
  if (transactionStatus === 'expire') {
    return 'expired';
  }
  if (
    transactionStatus === 'deny' ||
    transactionStatus === 'cancel' ||
    transactionStatus === 'failure'
  ) {
    return 'failed';
  }
  return 'pending';
}

function verifyMidtransSignature(payload) {
  const { order_id, status_code, gross_amount, signature_key } = payload;
  if (!order_id || !status_code || !gross_amount || !signature_key) {
    return false;
  }
  const raw = `${order_id}${status_code}${gross_amount}${MIDTRANS_SERVER_KEY}`;
  const expected = crypto.createHash('sha512').update(raw).digest('hex');
  return expected === signature_key;
}

async function syncPaymentToFirestore({
  orderId,
  status,
  paymentType,
  settlementTime,
  rawResponse,
}) {
  if (!firestoreDb || !admin) return;
  const txRef = firestoreDb.collection('paymentTransactions').doc(orderId);
  const txSnap = await txRef.get();

  await txRef.set(
    {
      status,
      ...(paymentType ? { paymentType } : {}),
      ...(settlementTime ? { settlementTime } : {}),
      rawResponse,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  if (status === 'success' && txSnap.exists) {
    const txData = txSnap.data();
    if (txData && txData.fineId) {
      await firestoreDb.collection('fines').doc(txData.fineId).set(
        {
          status: 'PAID',
          paidAt: admin.firestore.FieldValue.serverTimestamp(),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    }
  }
}

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    mode: MIDTRANS_IS_PRODUCTION ? 'production' : 'sandbox',
    firebaseAdminConnected: Boolean(firestoreDb),
  });
});

/**
 * Endpoint 1: Buat Snap Token Midtrans Sandbox
 * POST /api/payments/create-snap-token
 */
app.post('/api/payments/create-snap-token', async (req, res) => {
  try {
    const {
      fineId,
      studentId,
      studentName,
      studentNim,
      studentEmail,
      courseTitle,
      moduleName,
      amount,
      finishRedirectUrl,
    } = req.body || {};

    const numericAmount = Math.round(Number(amount || 0));
    if (!fineId || !studentId || numericAmount <= 0) {
      return res.status(400).json({
        error: 'Parameter fineId, studentId, dan amount (> 0) wajib diisi.',
      });
    }

    // Jika Firebase Admin aktif, validasi bahwa denda belum PAID
    if (firestoreDb) {
      const fineSnap = await firestoreDb.collection('fines').doc(fineId).get();
      if (fineSnap.exists && fineSnap.data()?.status === 'PAID') {
        return res.status(400).json({
          error: 'Tagihan denda ini sudah berstatus LUNAS (PAID).',
        });
      }
    }

    const now = new Date();
    const datePart = now.toISOString().slice(0, 10).replace(/-/g, '');
    const randPart = crypto.randomBytes(3).toString('hex').toUpperCase();
    const orderId = `FINE-${datePart}-${randPart}`;

    const midtransPayload = {
      transaction_details: {
        order_id: orderId,
        gross_amount: numericAmount,
      },
      item_details: [
        {
          id: String(fineId).slice(0, 50),
          price: numericAmount,
          quantity: 1,
          name: `Denda ${courseTitle || 'Praktikum'} - ${moduleName || 'Sesi'}`.slice(0, 50),
        },
      ],
      customer_details: {
        first_name: String(studentName || 'Praktikan').slice(0, 50),
        email: studentEmail || `${studentNim || studentId}@student.undip.ac.id`,
      },
      ...(finishRedirectUrl
        ? {
            callbacks: {
              finish: finishRedirectUrl,
            },
          }
        : {}),
    };

    const mtRes = await fetch(SNAP_BASE_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: getMidtransAuthHeader(),
      },
      body: JSON.stringify(midtransPayload),
    });

    const mtData = await mtRes.json();

    if (!mtRes.ok) {
      return res.status(mtRes.status).json({
        error:
          (mtData.error_messages && mtData.error_messages.join(', ')) ||
          'Gagal membuat Snap Token di Midtrans.',
        details: mtData,
      });
    }

    return res.json({
      orderId,
      token: mtData.token,
      redirectUrl: mtData.redirect_url,
    });
  } catch (err) {
    console.error('[create-snap-token] Error:', err);
    return res.status(500).json({ error: err.message || 'Internal server error' });
  }
});

/**
 * Endpoint 2: Webhook / HTTP Notification dari Midtrans
 * POST /api/payments/webhook
 */
app.post('/api/payments/webhook', async (req, res) => {
  try {
    const payload = req.body || {};

    if (!verifyMidtransSignature(payload)) {
      console.warn('[Webhook] Signature tidak valid untuk order:', payload.order_id);
      return res.status(403).json({ error: 'Invalid signature_key' });
    }

    const mappedStatus = mapMidtransStatus(
      payload.transaction_status,
      payload.fraud_status
    );

    await syncPaymentToFirestore({
      orderId: payload.order_id,
      status: mappedStatus,
      paymentType: payload.payment_type,
      settlementTime: payload.settlement_time,
      rawResponse: payload,
    });

    console.log(
      `[Webhook] Order ${payload.order_id} -> ${mappedStatus} (${payload.transaction_status})`
    );

    return res.json({ received: true, status: mappedStatus });
  } catch (err) {
    console.error('[Webhook] Error:', err);
    return res.status(500).json({ error: err.message || 'Webhook error' });
  }
});

/**
 * Endpoint 3: Cek Status Transaksi (Fallback sinkronisasi lokal)
 * GET /api/payments/status/:orderId
 */
app.get('/api/payments/status/:orderId', async (req, res) => {
  try {
    const { orderId } = req.params;
    if (!orderId) {
      return res.status(400).json({ error: 'orderId wajib diisi' });
    }

    const mtRes = await fetch(`${API_BASE_URL}/${encodeURIComponent(orderId)}/status`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: getMidtransAuthHeader(),
      },
    });

    const mtData = await mtRes.json();

    if (!mtRes.ok) {
      // Midtrans returns 404 when user opened Snap URL but hasn't chosen a payment method yet
      if (mtData?.status_code === '404' || mtRes.status === 404) {
        return res.json({
          orderId,
          status: 'pending',
          rawResponse: mtData,
        });
      }
      return res.status(mtRes.status).json({
        error: mtData?.status_message || 'Gagal mengambil status transaksi dari Midtrans.',
        details: mtData,
      });
    }

    const mappedStatus = mapMidtransStatus(
      mtData.transaction_status,
      mtData.fraud_status
    );

    await syncPaymentToFirestore({
      orderId,
      status: mappedStatus,
      paymentType: mtData.payment_type,
      settlementTime: mtData.settlement_time,
      rawResponse: mtData,
    });

    return res.json({
      orderId,
      status: mappedStatus,
      paymentType: mtData.payment_type,
      settlementTime: mtData.settlement_time,
      rawResponse: mtData,
    });
  } catch (err) {
    console.error('[status] Error:', err);
    return res.status(500).json({ error: err.message || 'Status check error' });
  }
});

app.listen(PORT, () => {
  console.log(
    `[Payment Backend] Berjalan di http://localhost:${PORT} (${
      MIDTRANS_IS_PRODUCTION ? 'PRODUCTION' : 'SANDBOX'
    })`
  );
});
