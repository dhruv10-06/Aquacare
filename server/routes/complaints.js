const express = require('express');
const multer = require('multer');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const cloudinary = require('cloudinary').v2;
const { CloudinaryStorage } = require('multer-storage-cloudinary');

const router = express.Router();

// Configure Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

// Configure multer for Cloudinary uploads
const storage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: {
    folder: 'aquacare_complaints',
    allowed_formats: ['jpg', 'jpeg', 'png', 'webp']
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB max
  fileFilter: (req, file, cb) => {
    const allowedMimeTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!file.mimetype || !allowedMimeTypes.includes(file.mimetype.toLowerCase())) {
      const err = new Error('Only JPG, PNG, and WebP image files are allowed.');
      err.code = 'INVALID_FILE_TYPE';
      err.status = 400;
      return cb(err);
    }
    cb(null, true);
  }
});

module.exports = function (db) {
  // POST /api/complaints — Submit a new complaint
  router.post('/', upload.single('image'), async (req, res) => {
    const cleanupUpload = () => {
      if (req.file && req.file.filename) {
        cloudinary.uploader.destroy(req.file.filename).catch(e => console.error('Failed to clean up Cloudinary asset:', e));
      }
    };

    try {
      const rawBody = req.body || {};
      const name = typeof rawBody.name === 'string' ? rawBody.name.trim() : '';
      const phone = typeof rawBody.phone === 'string' ? rawBody.phone.trim() : '';
      const description = typeof rawBody.description === 'string' ? rawBody.description.trim() : '';
      const location = typeof rawBody.location === 'string' ? rawBody.location.trim() : '';
      const category = typeof rawBody.category === 'string' ? rawBody.category.trim() : rawBody.category;

      if (!name || !phone || !description || !location) {
        cleanupUpload();
        return res.status(400).json({ error: 'Name, phone, description, and location are required.' });
      }

      if (name.length > 120 || location.length > 300 || description.length > 2000) {
        cleanupUpload();
        return res.status(400).json({ error: 'Input exceeds maximum allowed character length.' });
      }

      if (!/^\d{10}$/.test(phone)) {
        cleanupUpload();
        return res.status(400).json({ error: 'Mobile number must be exactly 10 digits.' });
      }

      const allowedCategories = ['Pipeline Leakage', 'Overflowing Water Tank', 'Damaged Public Tap', 'Other'];
      const complaintCategory = category || 'Other';

      if (!allowedCategories.includes(complaintCategory)) {
        cleanupUpload();
        return res.status(400).json({ error: 'Invalid category selected.' });
      }

      const complaintId = 'AQ-' + uuidv4().slice(0, 8).toUpperCase();
      const imagePath = req.file ? req.file.path : null;

      const tx = await db.transaction('write');
      try {
        const insertRes = await tx.execute({
          sql: `INSERT INTO complaints (complaint_id, name, phone, description, location, image_path, category) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          args: [complaintId, name, phone, description, location, imagePath, complaintCategory]
        });

        const rowId = insertRes.lastInsertRowid !== undefined ? Number(insertRes.lastInsertRowid) : null;
        if (rowId) {
          await tx.execute({
            sql: `INSERT INTO status_history (complaint_id, status, notes) VALUES (?, 'Submitted', ?)`,
            args: [rowId, 'Complaint registered by citizen.']
          });
        }

        await tx.commit();
      } catch (txErr) {
        await tx.rollback();
        throw txErr;
      }

      res.status(201).json({
        message: 'Complaint submitted successfully!',
        complaintId
      });
    } catch (err) {
      cleanupUpload();
      console.error('Error creating complaint:', err);
      res.status(500).json({ error: 'Failed to submit complaint.' });
    }
  });

  // GET /api/complaints/track/:complaintId — Track a complaint by ID
  router.get('/track/:complaintId', async (req, res) => {
    try {
      const lookupId = typeof req.params.complaintId === 'string' ? req.params.complaintId.trim() : '';
      const result = await db.execute({
        sql: `
          SELECT c.id, c.complaint_id, c.name, c.description, c.location, c.image_path, c.category, c.status, c.created_at, c.deadline,
                 t.name as team_name
          FROM complaints c
          LEFT JOIN teams t ON c.team_id = t.id
          WHERE c.complaint_id = ?
        `,
        args: [lookupId]
      });
      const complaint = result.rows[0];

      if (!complaint) {
        return res.status(404).json({ error: 'Complaint not found. Please check the Complaint ID.' });
      }

      // Calculate overdue (YYYY-MM-DD deadlines are overdue only after the day ends)
      let isOverdue = false;
      if (complaint.deadline && complaint.status !== 'Resolved') {
        if (/^\d{4}-\d{2}-\d{2}$/.test(complaint.deadline)) {
          const todayUtc = new Date().toISOString().slice(0, 10);
          isOverdue = todayUtc > complaint.deadline;
        } else {
          isOverdue = new Date(complaint.deadline) < new Date();
        }
      }
      complaint.isOverdue = isOverdue;

      // Get assigned workers
      const workersRes = await db.execute({
        sql: `
          SELECT w.name 
          FROM complaint_workers cw
          JOIN workers w ON cw.worker_id = w.id
          WHERE cw.complaint_id = ?
        `,
        args: [complaint.id]
      });
      complaint.assigned_workers = workersRes.rows.map(w => w.name);

      // Get chronological status history
      // Note: Omit internal admin notes if they exist, but status_history 'notes' are just transition logs
      const historyRes = await db.execute({
        sql: `SELECT status, notes, created_at FROM status_history WHERE complaint_id = ? ORDER BY created_at ASC`,
        args: [complaint.id]
      });
      complaint.status_history = historyRes.rows;

      // Get approved completion report evidence
      const reportRes = await db.execute({
        sql: `SELECT notes, image_path, created_at FROM work_reports WHERE complaint_id = ? AND status = 'Approved' ORDER BY id DESC LIMIT 1`,
        args: [complaint.id]
      });
      complaint.completion_report = reportRes.rows[0] || null;

      res.json(complaint);
    } catch (err) {
      console.error('Error tracking complaint:', err);
      res.status(500).json({ error: 'Failed to track complaint.' });
    }
  });

  return router;
};
