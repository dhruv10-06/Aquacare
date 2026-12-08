const express = require('express');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const multer = require('multer');

// Stub Cloudinary and CloudinaryStorage before loading server/routes
const cloudinary = require('cloudinary').v2;
cloudinary.config = () => {};
const destroyedPublicIds = [];
let shouldFailCloudinaryDestroy = false;
cloudinary.uploader.destroy = async (publicId) => {
  if (shouldFailCloudinaryDestroy) {
    throw new Error('Simulated Cloudinary outage');
  }
  destroyedPublicIds.push(publicId);
  return { result: 'ok' };
};

const tempUploadFiles = [];
const multerCloudinary = require('multer-storage-cloudinary');
multerCloudinary.CloudinaryStorage = function () {
  return multer.diskStorage({
    destination: (req, file, cb) => cb(null, os.tmpdir()),
    filename: (req, file, cb) => {
      const name = `aq_test_${Date.now()}_${Math.random().toString(36).slice(2)}.jpg`;
      tempUploadFiles.push(path.join(os.tmpdir(), name));
      cb(null, name);
    }
  });
};

const testDbPath = path.join(__dirname, 'isolated_security_cleanup.db');
if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
process.env.TURSO_DATABASE_URL = `file:${testDbPath}`;
delete process.env.TURSO_AUTH_TOKEN;
process.env.JWT_SECRET = 'security_cleanup_test_secret';
process.env.ADMIN_SEED_PASSWORD = 'adminpassword123';

const { initializeDatabase, getDatabase } = require('./db/setup');
const { securityHeaders, createRateLimiter } = require('./middleware/security');

async function run() {
  console.log('\n--- SECURITY, CLEANUP & LIFECYCLE TESTS ---');

  const db = getDatabase();
  await initializeDatabase();

  const app = require('./server');
  const server = app.listen(0);
  const baseUrl = `http://localhost:${server.address().port}`;

  try {
    // 1. Security Headers Verification
    let res = await fetch(`${baseUrl}/api/health`);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.headers.get('x-content-type-options'), 'nosniff');
    assert.strictEqual(res.headers.get('x-frame-options'), 'DENY');
    assert.strictEqual(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.ok(res.headers.get('content-security-policy')?.includes("default-src 'self'"));
    assert.ok(res.headers.get('permissions-policy')?.includes('camera=(self)'));
    assert.strictEqual(res.headers.get('x-powered-by'), null);
    console.log('Security headers & X-Powered-By removal: ✅');

    // 2. Malformed JSON payload returns 400 JSON
    res = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"username": "admin"'
    });
    assert.strictEqual(res.status, 400);
    const jsonErr = await res.json();
    assert.strictEqual(jsonErr.error, 'Invalid JSON payload.');
    console.log('Malformed JSON safely rejected with 400: ✅');

    // 3. Unauthorized access checks
    res = await fetch(`${baseUrl}/api/admin/complaints`);
    assert.strictEqual(res.status, 401);
    res = await fetch(`${baseUrl}/api/worker/tasks`);
    assert.strictEqual(res.status, 401);
    console.log('Unauthenticated admin/worker routes return 401: ✅');

    // Login as admin
    res = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'adminpassword123' })
    });
    assert.strictEqual(res.status, 200);
    const { token: adminToken } = await res.json();
    const adminAuth = { 'Authorization': `Bearer ${adminToken}`, 'Content-Type': 'application/json' };

    // 4. Invalid Inputs & Image Upload Restrictions
    // 4a. Non-image upload rejected with 400 JSON
    const badMimeForm = new FormData();
    badMimeForm.append('name', 'Test User');
    badMimeForm.append('phone', '9876543210');
    badMimeForm.append('category', 'Pipeline Leakage');
    badMimeForm.append('location', 'Block A');
    badMimeForm.append('description', 'Leak');
    badMimeForm.append('image', new Blob(['not an image'], { type: 'text/plain' }), 'notes.txt');
    res = await fetch(`${baseUrl}/api/complaints`, { method: 'POST', body: badMimeForm });
    assert.strictEqual(res.status, 400);
    const badMimeBody = await res.json();
    assert.ok(badMimeBody.error.includes('JPG, PNG, and WebP'));

    // 4b. Oversized (>5MB) image rejected with 400 JSON
    const bigBuf = new Uint8Array(5 * 1024 * 1024 + 1024);
    const bigForm = new FormData();
    bigForm.append('name', 'Test User');
    bigForm.append('phone', '9876543210');
    bigForm.append('category', 'Pipeline Leakage');
    bigForm.append('location', 'Block A');
    bigForm.append('description', 'Leak');
    bigForm.append('image', new Blob([bigBuf], { type: 'image/jpeg' }), 'huge.jpg');
    res = await fetch(`${baseUrl}/api/complaints`, { method: 'POST', body: bigForm });
    assert.strictEqual(res.status, 400);
    const bigBody = await res.json();
    assert.ok(bigBody.error.includes('5 MB'));

    // 4c. Whitespace-only team name & short password rejected
    res = await fetch(`${baseUrl}/api/admin/teams`, {
      method: 'POST', headers: adminAuth, body: JSON.stringify({ name: '   ' })
    });
    assert.strictEqual(res.status, 400);
    res = await fetch(`${baseUrl}/api/admin/change-password`, {
      method: 'POST', headers: adminAuth,
      body: JSON.stringify({ currentPassword: 'adminpassword123', newPassword: '123', confirmPassword: '123' })
    });
    assert.strictEqual(res.status, 400);
    console.log('Invalid inputs & upload restrictions (type/size): ✅');

    // 5. Full Lifecycle + Under Review + Status Filter + Initial Status History
    const validForm = new FormData();
    validForm.append('name', 'Citizen One');
    validForm.append('phone', '9988776655');
    validForm.append('category', 'Damaged Public Tap');
    validForm.append('location', 'Market Square');
    validForm.append('description', 'Tap broken and running');
    validForm.append('image', new Blob(['jpegdata'], { type: 'image/jpeg' }), 'tap.jpg');
    res = await fetch(`${baseUrl}/api/complaints`, { method: 'POST', body: validForm });
    assert.strictEqual(res.status, 201);
    const { complaintId } = await res.json();

    // Check initial status_history created on citizen submit
    res = await fetch(`${baseUrl}/api/complaints/track/${complaintId}`);
    assert.strictEqual(res.status, 200);
    const trackedInitial = await res.json();
    assert.strictEqual(trackedInitial.status_history.length, 1);
    assert.strictEqual(trackedInitial.status_history[0].status, 'Submitted');

    const dbRow = (await db.execute({ sql: 'SELECT id FROM complaints WHERE complaint_id = ?', args: [complaintId] })).rows[0];
    const cid = dbRow.id;

    // Admin transitions Submitted -> Under Review (no team)
    res = await fetch(`${baseUrl}/api/admin/complaints/${cid}`, {
      method: 'PATCH', headers: adminAuth, body: JSON.stringify({ status: 'Under Review' })
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual((await res.json()).complaint.status, 'Under Review');

    // Create worker & team, assign Under Review -> Assigned
    await fetch(`${baseUrl}/api/admin/workers`, {
      method: 'POST', headers: adminAuth,
      body: JSON.stringify({ name: 'Ravi', phone: '9111222333', username: 'ravi', password: 'workerpass1' })
    });
    await fetch(`${baseUrl}/api/admin/teams`, {
      method: 'POST', headers: adminAuth, body: JSON.stringify({ name: 'Central Unit' })
    });
    const workers = await (await fetch(`${baseUrl}/api/admin/workers`, { headers: adminAuth })).json();
    const teams = await (await fetch(`${baseUrl}/api/admin/teams`, { headers: adminAuth })).json();
    const wid = workers[0].id;
    const tid = teams[0].id;
    await fetch(`${baseUrl}/api/admin/teams/${tid}/members`, {
      method: 'POST', headers: adminAuth, body: JSON.stringify({ worker_id: wid })
    });

    res = await fetch(`${baseUrl}/api/admin/complaints/${cid}`, {
      method: 'PATCH', headers: adminAuth,
      body: JSON.stringify({ team_id: tid, leader_id: wid, deadline: '2026-12-31' })
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual((await res.json()).complaint.status, 'Assigned');

    // Worker starts & submits report -> Awaiting Admin Verification
    const wLogin = await (await fetch(`${baseUrl}/api/worker/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'ravi', password: 'workerpass1' })
    })).json();
    const wAuth = { 'Authorization': `Bearer ${wLogin.token}` };

    res = await fetch(`${baseUrl}/api/worker/tasks/${cid}/start`, { method: 'PATCH', headers: wAuth });
    assert.strictEqual(res.status, 200);

    const repForm = new FormData();
    repForm.append('notes', 'Installed new tap valve');
    repForm.append('image', new Blob(['evidence'], { type: 'image/jpeg' }), 'done.jpg');
    res = await fetch(`${baseUrl}/api/worker/tasks/${cid}/report`, { method: 'POST', headers: wAuth, body: repForm });
    assert.strictEqual(res.status, 200);
    assert.strictEqual((await res.json()).status, 'Awaiting Admin Verification');

    // Verify Admin status filter supports Awaiting Admin Verification
    res = await fetch(`${baseUrl}/api/admin/complaints?status=${encodeURIComponent('Awaiting Admin Verification')}`, { headers: adminAuth });
    assert.strictEqual(res.status, 200);
    const filteredList = await res.json();
    assert.strictEqual(filteredList.length, 1);
    assert.strictEqual(filteredList[0].complaint_id, complaintId);

    // Approve -> Resolved & verify citizen tracking
    res = await fetch(`${baseUrl}/api/admin/complaints/${cid}/verify`, {
      method: 'PATCH', headers: adminAuth, body: JSON.stringify({ action: 'Approve' })
    });
    assert.strictEqual(res.status, 200);
    const finalTrack = await (await fetch(`${baseUrl}/api/complaints/track/${complaintId}`)).json();
    assert.strictEqual(finalTrack.status, 'Resolved');
    assert.strictEqual(finalTrack.completion_report.notes, 'Installed new tap valve');
    assert.ok(finalTrack.status_history.length >= 6);
    console.log('Full lifecycle, Under Review, initial history & Awaiting Admin Verification filter: ✅');

    // 6. Complaint Deletion & Cloudinary Asset Cleanup (success + resilient failure handling)
    // Create a complaint with realistic Cloudinary URLs on both complaint and work_reports
    await db.execute({
      sql: `INSERT INTO complaints (id, complaint_id, name, phone, description, location, image_path, status)
            VALUES (99, 'AQ-DELTEST1', 'Del User', '9000000001', 'Leak', 'Road 1',
            'https://res.cloudinary.com/demo/image/upload/v1712345678/aquacare_complaints/cmp_99.jpg', 'Resolved')`
    });
    await db.execute({
      sql: `INSERT INTO work_reports (complaint_id, worker_id, notes, image_path, status)
            VALUES (99, ?, 'Done', 'https://res.cloudinary.com/demo/image/upload/v1712345999/aquacare_complaints/rep_99.webp', 'Approved')`,
      args: [wid]
    });

    destroyedPublicIds.length = 0;
    shouldFailCloudinaryDestroy = false;
    res = await fetch(`${baseUrl}/api/admin/complaints/99`, { method: 'DELETE', headers: adminAuth });
    assert.strictEqual(res.status, 200);
    const delBody1 = await res.json();
    assert.deepStrictEqual(delBody1.assetCleanup, { attempted: 2, deleted: 2, failed: 0 });
    assert.ok(destroyedPublicIds.includes('aquacare_complaints/cmp_99'));
    assert.ok(destroyedPublicIds.includes('aquacare_complaints/rep_99'));
    const rem99 = await db.execute('SELECT * FROM complaints WHERE id = 99');
    assert.strictEqual(rem99.rows.length, 0);

    // Simulate Cloudinary failure during complaint deletion — DB must still delete cleanly without 500
    await db.execute({
      sql: `INSERT INTO complaints (id, complaint_id, name, phone, description, location, image_path, status)
            VALUES (100, 'AQ-DELTEST2', 'Del User 2', '9000000002', 'Leak 2', 'Road 2',
            'https://res.cloudinary.com/demo/image/upload/v1712345678/aquacare_complaints/cmp_100.png', 'Submitted')`
    });
    shouldFailCloudinaryDestroy = true;
    res = await fetch(`${baseUrl}/api/admin/complaints/100`, { method: 'DELETE', headers: adminAuth });
    assert.strictEqual(res.status, 200);
    const delBody2 = await res.json();
    assert.deepStrictEqual(delBody2.assetCleanup, { attempted: 1, deleted: 0, failed: 1 });
    const rem100 = await db.execute('SELECT * FROM complaints WHERE id = 100');
    assert.strictEqual(rem100.rows.length, 0);
    console.log('Complaint deletion & Cloudinary asset cleanup (with external failure resilience): ✅');

    // 7. Rate Limiter Verification (isolated middleware test)
    const rlApp = express();
    rlApp.use(securityHeaders);
    rlApp.use('/limited', createRateLimiter({ windowMs: 60000, max: 2, message: 'Rate limit exceeded' }), (req, res) => {
      res.json({ ok: true });
    });
    const rlServer = rlApp.listen(0);
    const rlUrl = `http://localhost:${rlServer.address().port}/limited`;
    try {
      const r1 = await fetch(rlUrl);
      const r2 = await fetch(rlUrl);
      const r3 = await fetch(rlUrl);
      assert.strictEqual(r1.status, 200);
      assert.strictEqual(r2.status, 200);
      assert.strictEqual(r3.status, 429);
      assert.ok(r3.headers.get('retry-after'));
      assert.strictEqual((await r3.json()).error, 'Rate limit exceeded');
      console.log('Rate limiter enforces 429 + Retry-After headers: ✅');
    } finally {
      await new Promise(resolve => rlServer.close(resolve));
    }

    console.log('--- ALL SECURITY, CLEANUP & LIFECYCLE TESTS PASSED ---');
  } finally {
    await new Promise(resolve => server.close(resolve));
    if (typeof db.close === 'function') db.close();
    tempUploadFiles.forEach(f => { try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch (e) {} });
    if (fs.existsSync(testDbPath)) { try { fs.unlinkSync(testDbPath); } catch (e) {} }
  }
}

run().catch(err => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
