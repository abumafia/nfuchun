/**
 * SAFETY TRAINING PLATFORM (MVP)
 * Files: server.js + public/*.html only
 *
 * Install:
 *   npm init -y
 *   npm i express mongoose bcrypt jsonwebtoken cors dotenv multer cloudinary pdfkit uuid
 *
 * Run:
 *   node server.js
 *
 * ENV (.env):
 *   PORT=3000
 *   MONGO_URI=mongodb://127.0.0.1:27017/safety_lms
 *   JWT_SECRET=very_secret_change_me
 *   SETUP_KEY=change_this_setup_key
 *   CLOUDINARY_CLOUD_NAME=...
 *   CLOUDINARY_API_KEY=...
 *   CLOUDINARY_API_SECRET=...
 */

const express = require("express");
const path = require("path");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const cors = require("cors");
const multer = require("multer");
const { v4: uuidv4 } = require("uuid");
const PDFDocument = require("pdfkit");
const { v2: cloudinary } = require("cloudinary");
require("dotenv").config();

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || "change_me";
const SETUP_KEY = process.env.SETUP_KEY || "setup_key_change_me";

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: "5mb" }));
app.use(express.urlencoded({ extended: true }));

// Static
app.use(express.static(path.join(__dirname, "public")));

// Cloudinary config (optional but recommended)
const CLOUDINARY_READY =
  process.env.CLOUDINARY_CLOUD_NAME &&
  process.env.CLOUDINARY_API_KEY &&
  process.env.CLOUDINARY_API_SECRET;

if (CLOUDINARY_READY) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
}

// Mongo connect
(async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI || "mongodb+srv://abumafia0:abumafia0@abumafia.h1trttg.mongodb.net/safety1?appName=abumafia");
    console.log("✅ MongoDB connected");
  } catch (e) {
    console.error("❌ MongoDB connection error:", e.message);
    process.exit(1);
  }
})();

// ========= Utilities =========
function signToken(user) {
  return jwt.sign(
    { id: user._id.toString(), role: user.role, name: user.name, email: user.email },
    JWT_SECRET,
    { expiresIn: "7d" }
  );
}

function auth(req, res, next) {
  const hdr = req.headers.authorization || "";
  const token = hdr.startsWith("Bearer ") ? hdr.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Unauthorized" });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: "Invalid token" });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: "Unauthorized" });
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: "Forbidden" });
    next();
  };
}

function safeText(s, max = 5000) {
  if (typeof s !== "string") return "";
  return s.trim().slice(0, max);
}

// ========= Schemas =========
const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: { type: String, unique: true, required: true, index: true },
    passHash: { type: String, required: true },
    role: { type: String, enum: ["student", "trainer", "admin"], default: "student" },
  },
  { timestamps: true }
);

const courseSchema = new mongoose.Schema(
  {
    title: String,
    description: String,
    category: String,
    level: { type: String, default: "Beginner" },
    tags: [String],
    coverUrl: String,
    authorId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

const lessonSchema = new mongoose.Schema(
  {
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: "Course", index: true },
    title: String,
    videoUrl: String,
    durationMin: { type: Number, default: 5 },
    order: { type: Number, default: 1 },
  },
  { timestamps: true }
);

const testSchema = new mongoose.Schema(
  {
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: "Course", index: true },
    title: String,
    questions: [
      {
        q: String,
        options: [String],
        correctIndex: Number,
        explain: String,
      },
    ],
  },
  { timestamps: true }
);

const attemptSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    testId: { type: mongoose.Schema.Types.ObjectId, ref: "Test", index: true },
    score: Number,
    answers: [Number],
  },
  { timestamps: true }
);

const gameSchema = new mongoose.Schema(
  {
    title: String,
    description: String,
    // Scenario branching: nodes {id, text, choices:[{label,nextId,delta,feedback}]}
    scenario: Object,
  },
  { timestamps: true }
);

const gameRunSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    gameId: { type: mongoose.Schema.Types.ObjectId, ref: "Game", index: true },
    points: Number,
  },
  { timestamps: true }
);

const articleSchema = new mongoose.Schema(
  {
    title: String,
    category: String,
    content: String,
    authorId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

const progressSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: "Course", index: true },
    lessonDoneIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "Lesson" }],
    bestTestScore: { type: Number, default: 0 },
    totalPoints: { type: Number, default: 0 },
    updatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

const certSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: "Course", index: true },
    code: { type: String, unique: true, index: true },
    pdfUrl: String,
    issuedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

const User = mongoose.model("User", userSchema);
const Course = mongoose.model("Course", courseSchema);
const Lesson = mongoose.model("Lesson", lessonSchema);
const Test = mongoose.model("Test", testSchema);
const Attempt = mongoose.model("Attempt", attemptSchema);
const Game = mongoose.model("Game", gameSchema);
const GameRun = mongoose.model("GameRun", gameRunSchema);
const Article = mongoose.model("Article", articleSchema);
const Progress = mongoose.model("Progress", progressSchema);
const Certificate = mongoose.model("Certificate", certSchema);

// ========= Upload (optional) =========
const upload = multer({ storage: multer.memoryStorage() });

app.post("/api/upload", auth, requireRole("trainer", "admin"), upload.single("file"), async (req, res) => {
  try {
    if (!CLOUDINARY_READY) return res.status(400).json({ error: "Cloudinary not configured" });
    if (!req.file) return res.status(400).json({ error: "No file" });

    const isVideo = (req.query.type || "").toLowerCase() === "video";
    const resourceType = isVideo ? "video" : "image";
    const folder = isVideo ? "safety_lms/videos" : "safety_lms/images";

    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        { resource_type: resourceType, folder, public_id: uuidv4() },
        (err, out) => (err ? reject(err) : resolve(out))
      );
      stream.end(req.file.buffer);
    });

    return res.json({ url: result.secure_url });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

// ========= Auth =========

// ENV tavsiya:
// SETUP_KEY=change_this_setup_key
// SETUP_ADMIN_EMAIL=admin@mail.com
// SETUP_ADMIN_PASSWORD=12345678

const SETUP_ADMIN_EMAIL = (process.env.SETUP_ADMIN_EMAIL || "").toLowerCase().trim();
const SETUP_ADMIN_PASSWORD = String(process.env.SETUP_ADMIN_PASSWORD || "");

// Setup admin (ONLY ONCE) : POST /api/setup-admin  {setupKey,name,email,password}
// Bu endpoint faqat 1-marta ishlaydi (User bo‘sh bo‘lsa).
app.post("/api/setup-admin", async (req, res) => {
  try {
    const { setupKey, name, email, password } = req.body || {};
    if (setupKey !== SETUP_KEY) return res.status(403).json({ error: "Bad setup key" });

    const count = await User.countDocuments({});
    if (count > 0) return res.status(400).json({ error: "Setup already completed" });

    const adminEmail = String(email || "").toLowerCase().trim();
    const adminPassword = String(password || "");

    if (!adminEmail || adminPassword.length < 6) {
      return res.status(400).json({ error: "Invalid admin email/password" });
    }

    const passHash = await bcrypt.hash(adminPassword, 10);
    const u = await User.create({
      name: safeText(name, 80) || "Admin",
      email: adminEmail,
      passHash,
      role: "admin",
    });

    return res.json({
      ok: true,
      token: signToken(u),
      user: { id: u._id, name: u.name, role: u.role, email: u.email },
    });
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }
});

// Admin login (alohida): POST /api/admin/login {email,password}
// - Role tekshiradi (admin/trainer)
// - Agar bazada user yo‘q bo‘lsa va ENV setup admin berilgan bo‘lsa, avtomatik admin yaratadi (qulaylik uchun).
app.post("/api/admin/login", async (req, res) => {
  try {
    const email = String(req.body.email || "").toLowerCase().trim();
    const password = String(req.body.password || "");

    if (!email || !password) return res.status(400).json({ error: "Missing email/password" });

    const count = await User.countDocuments({});

    // Optional auto-bootstrap admin (1st run)
    if (count === 0 && SETUP_ADMIN_EMAIL && SETUP_ADMIN_PASSWORD) {
      if (email === SETUP_ADMIN_EMAIL && password === SETUP_ADMIN_PASSWORD) {
        const passHash = await bcrypt.hash(SETUP_ADMIN_PASSWORD, 10);
        const u = await User.create({
          name: "Admin",
          email: SETUP_ADMIN_EMAIL,
          passHash,
          role: "admin",
        });
        return res.json({
          token: signToken(u),
          user: { id: u._id, name: u.name, role: u.role, email: u.email },
        });
      } else {
        return res.status(401).json({ error: "Admin not initialized. Use correct ENV admin creds or /api/setup-admin" });
      }
    }

    const u = await User.findOne({ email });
    if (!u) return res.status(401).json({ error: "Invalid credentials" });

    const ok = await bcrypt.compare(password, u.passHash);
    if (!ok) return res.status(401).json({ error: "Invalid credentials" });

    if (!["admin", "trainer"].includes(u.role)) {
      return res.status(403).json({ error: "Not an admin/trainer account" });
    }

    return res.json({
      token: signToken(u),
      user: { id: u._id, name: u.name, role: u.role, email: u.email },
    });
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }
});

// Register student
app.post("/api/auth/register", async (req, res) => {
  try {
    const name = safeText(req.body.name, 80);
    const email = String(req.body.email || "").toLowerCase().trim();
    const password = String(req.body.password || "");

    if (!name || !email || password.length < 6) {
      return res.status(400).json({ error: "Invalid data" });
    }

    const exists = await User.findOne({ email });
    if (exists) return res.status(409).json({ error: "Email already used" });

    const passHash = await bcrypt.hash(password, 10);
    const u = await User.create({ name, email, passHash, role: "student" });

    return res.json({
      token: signToken(u),
      user: { id: u._id, name: u.name, role: u.role, email: u.email },
    });
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }
});

// Normal login (student ham kiradi)
app.post("/api/auth/login", async (req, res) => {
  try {
    const email = String(req.body.email || "").toLowerCase().trim();
    const password = String(req.body.password || "");

    if (!email || !password) return res.status(400).json({ error: "Missing email/password" });

    const u = await User.findOne({ email });
    if (!u) return res.status(401).json({ error: "Invalid credentials" });

    const ok = await bcrypt.compare(password, u.passHash);
    if (!ok) return res.status(401).json({ error: "Invalid credentials" });

    return res.json({
      token: signToken(u),
      user: { id: u._id, name: u.name, role: u.role, email: u.email },
    });
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }
});

// Who am I
app.get("/api/auth/me", auth, async (req, res) => {
  const u = await User.findById(req.user.id).select("_id name email role createdAt");
  if (!u) return res.status(401).json({ error: "Unauthorized" });
  res.json({ user: u });
});

// ========= Public data =========
app.get("/api/courses", async (req, res) => {
  const q = {};
  if (req.query.category) q.category = req.query.category;
  const items = await Course.find(q).sort({ createdAt: -1 }).lean();
  res.json({ courses: items });
});

app.get("/api/courses/:id", async (req, res) => {
  const c = await Course.findById(req.params.id).lean();
  if (!c) return res.status(404).json({ error: "Not found" });
  const lessons = await Lesson.find({ courseId: c._id }).sort({ order: 1 }).lean();
  const tests = await Test.find({ courseId: c._id }).sort({ createdAt: -1 }).select("_id title").lean();
  res.json({ course: c, lessons, tests });
});

app.get("/api/articles", async (req, res) => {
  const q = {};
  if (req.query.category) q.category = req.query.category;
  const items = await Article.find(q).sort({ createdAt: -1 }).select("_id title category createdAt").lean();
  res.json({ articles: items });
});

app.get("/api/articles/:id", async (req, res) => {
  const a = await Article.findById(req.params.id).lean();
  if (!a) return res.status(404).json({ error: "Not found" });
  res.json({ article: a });
});

app.get("/api/games", async (req, res) => {
  const items = await Game.find({}).sort({ createdAt: -1 }).select("_id title description").lean();
  res.json({ games: items });
});

app.get("/api/games/:id", async (req, res) => {
  const g = await Game.findById(req.params.id).lean();
  if (!g) return res.status(404).json({ error: "Not found" });
  res.json({ game: g });
});

app.get("/api/tests/:id", auth, async (req, res) => {
  const t = await Test.findById(req.params.id).lean();
  if (!t) return res.status(404).json({ error: "Not found" });

  // Do not send correct answers to client (basic protection)
  const safeQ = (t.questions || []).map((x) => ({
    q: x.q,
    options: x.options,
  }));
  res.json({ test: { _id: t._id, title: t.title, courseId: t.courseId, questions: safeQ } });
});

// ========= Progress =========
async function getOrCreateProgress(userId, courseId) {
  let p = await Progress.findOne({ userId, courseId });
  if (!p) p = await Progress.create({ userId, courseId, lessonDoneIds: [], bestTestScore: 0, totalPoints: 0 });
  return p;
}

app.get("/api/progress/me", auth, async (req, res) => {
  const ps = await Progress.find({ userId: req.user.id }).populate("courseId", "title category").lean();
  const certs = await Certificate.find({ userId: req.user.id }).populate("courseId", "title").lean();
  res.json({ progress: ps, certificates: certs });
});

app.post("/api/progress/lesson-done", auth, async (req, res) => {
  try {
    const { courseId, lessonId } = req.body || {};
    if (!courseId || !lessonId) return res.status(400).json({ error: "Missing data" });

    const p = await getOrCreateProgress(req.user.id, courseId);
    const lid = new mongoose.Types.ObjectId(lessonId);
    if (!p.lessonDoneIds.some((x) => x.toString() === lid.toString())) p.lessonDoneIds.push(lid);
    p.updatedAt = new Date();
    await p.save();
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ========= Test submit + Certificate =========
async function maybeIssueCertificate(userId, courseId, score) {
  if (score < 80) return null;

  // avoid duplicates
  const exists = await Certificate.findOne({ userId, courseId });
  if (exists) return exists;

  const code = `CERT-${uuidv4().slice(0, 8).toUpperCase()}`;
  const user = await User.findById(userId).lean();
  const course = await Course.findById(courseId).lean();

  // Generate PDF buffer
  const pdfBuffer = await new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ size: "A4", margin: 50 });
      const chunks = [];
      doc.on("data", (c) => chunks.push(c));
      doc.on("end", () => resolve(Buffer.concat(chunks)));

      doc.fontSize(22).text("CERTIFICATE", { align: "center" });
      doc.moveDown(0.5);
      doc.fontSize(14).text("Mehnat muhofazasi va texnika xavfsizligi bo‘yicha o‘quv platformasi", { align: "center" });
      doc.moveDown(1.5);

      doc.fontSize(16).text("Ushbu sertifikat quyidagi shaxsga berildi:", { align: "left" });
      doc.moveDown(0.8);
      doc.fontSize(20).text(user?.name || "User", { align: "left" });
      doc.moveDown(0.6);

      doc.fontSize(14).text(`Kurs: ${course?.title || "Course"}`);
      doc.text(`Natija: ${score}%`);
      doc.text(`Sertifikat kodi: ${code}`);
      doc.text(`Sana: ${new Date().toLocaleDateString("uz-UZ")}`);

      doc.moveDown(2);
      doc.fontSize(12).text("Tekshirish: verify sahifasida sertifikat kodini kiriting.", { align: "left" });

      doc.end();
    } catch (e) {
      reject(e);
    }
  });

  let pdfUrl = "";
  if (CLOUDINARY_READY) {
    const uploadRes = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          resource_type: "raw",
          folder: "safety_lms/certificates",
          public_id: `${code}`,
        },
        (err, out) => (err ? reject(err) : resolve(out))
      );
      stream.end(pdfBuffer);
    });
    pdfUrl = uploadRes.secure_url;
  } else {
    // fallback: no Cloudinary -> cannot host PDF. Still create cert record without URL.
    pdfUrl = "";
  }

  const cert = await Certificate.create({ userId, courseId, code, pdfUrl });
  return cert;
}

app.post("/api/tests/:id/submit", auth, async (req, res) => {
  try {
    const t = await Test.findById(req.params.id).lean();
    if (!t) return res.status(404).json({ error: "Not found" });

    const answers = Array.isArray(req.body.answers) ? req.body.answers : [];
    const questions = t.questions || [];
    if (answers.length !== questions.length) return res.status(400).json({ error: "Answer count mismatch" });

    let correct = 0;
    const feedback = questions.map((q, i) => {
      const a = Number.isInteger(answers[i]) ? answers[i] : -1;
      const ok = a === q.correctIndex;
      if (ok) correct++;
      return {
        q: q.q,
        chosen: a,
        correctIndex: q.correctIndex,
        ok,
        explain: q.explain || "",
      };
    });

    const score = Math.round((correct / Math.max(1, questions.length)) * 100);

    await Attempt.create({ userId: req.user.id, testId: t._id, score, answers });

    // update progress
    const p = await getOrCreateProgress(req.user.id, t.courseId);
    if (score > p.bestTestScore) p.bestTestScore = score;
    // reward points
    p.totalPoints = (p.totalPoints || 0) + Math.round(score / 10);
    p.updatedAt = new Date();
    await p.save();

    // maybe issue certificate
    const cert = await maybeIssueCertificate(req.user.id, t.courseId, score);

    res.json({
      score,
      correct,
      total: questions.length,
      feedback,
      certificate: cert ? { id: cert._id, code: cert.code, pdfUrl: cert.pdfUrl } : null,
    });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ========= Game finish =========
app.post("/api/games/:id/finish", auth, async (req, res) => {
  try {
    const g = await Game.findById(req.params.id).lean();
    if (!g) return res.status(404).json({ error: "Not found" });

    const points = Math.max(0, Math.min(1000, Number(req.body.points || 0)));
    await GameRun.create({ userId: req.user.id, gameId: g._id, points });

    // add points to any progress (global points) - store as "general" progress doc? We'll add to all progress? No.
    // We'll create/update a special progress with courseId = null not allowed. Instead: add to latest progress if any.
    const p = await Progress.findOne({ userId: req.user.id }).sort({ updatedAt: -1 });
    if (p) {
      p.totalPoints = (p.totalPoints || 0) + points;
      p.updatedAt = new Date();
      await p.save();
    }

    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ========= Certificates Verify =========
app.get("/api/verify", async (req, res) => {
  const code = String(req.query.code || "").trim();
  if (!code) return res.status(400).json({ error: "Missing code" });

  const cert = await Certificate.findOne({ code }).populate("userId", "name email").populate("courseId", "title").lean();
  if (!cert) return res.status(404).json({ ok: false });

  res.json({
    ok: true,
    certificate: {
      code: cert.code,
      user: cert.userId,
      course: cert.courseId,
      issuedAt: cert.issuedAt,
      pdfUrl: cert.pdfUrl,
    },
  });
});

// ========= Admin CRUD =========
app.get("/api/admin/stats", auth, requireRole("admin"), async (req, res) => {
  const [users, courses, lessons, tests, games, articles, attempts, certs] = await Promise.all([
    User.countDocuments({}),
    Course.countDocuments({}),
    Lesson.countDocuments({}),
    Test.countDocuments({}),
    Game.countDocuments({}),
    Article.countDocuments({}),
    Attempt.countDocuments({}),
    Certificate.countDocuments({}),
  ]);
  res.json({ users, courses, lessons, tests, games, articles, attempts, certs });
});

app.get("/api/admin/users", auth, requireRole("admin"), async (req, res) => {
  const items = await User.find({}).sort({ createdAt: -1 }).select("_id name email role createdAt").lean();
  res.json({ users: items });
});

app.put("/api/admin/users/:id/role", auth, requireRole("admin"), async (req, res) => {
  const role = String(req.body.role || "");
  if (!["student", "trainer", "admin"].includes(role)) return res.status(400).json({ error: "Bad role" });
  const u = await User.findByIdAndUpdate(req.params.id, { role }, { new: true }).select("_id name email role");
  if (!u) return res.status(404).json({ error: "Not found" });
  res.json({ user: u });
});

// Courses
app.post("/api/admin/courses", auth, requireRole("admin", "trainer"), async (req, res) => {
  const c = await Course.create({
    title: safeText(req.body.title, 140),
    description: safeText(req.body.description, 2000),
    category: safeText(req.body.category, 60),
    level: safeText(req.body.level, 40) || "Beginner",
    tags: Array.isArray(req.body.tags) ? req.body.tags.map((x) => safeText(String(x), 30)).slice(0, 15) : [],
    coverUrl: safeText(req.body.coverUrl, 500),
    authorId: req.user.id,
  });
  res.json({ course: c });
});

app.put("/api/admin/courses/:id", auth, requireRole("admin", "trainer"), async (req, res) => {
  const upd = {
    title: safeText(req.body.title, 140),
    description: safeText(req.body.description, 2000),
    category: safeText(req.body.category, 60),
    level: safeText(req.body.level, 40),
    coverUrl: safeText(req.body.coverUrl, 500),
  };
  const c = await Course.findByIdAndUpdate(req.params.id, upd, { new: true });
  if (!c) return res.status(404).json({ error: "Not found" });
  res.json({ course: c });
});

app.delete("/api/admin/courses/:id", auth, requireRole("admin"), async (req, res) => {
  await Lesson.deleteMany({ courseId: req.params.id });
  await Test.deleteMany({ courseId: req.params.id });
  await Course.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
});

// Lessons
app.post("/api/admin/lessons", auth, requireRole("admin", "trainer"), async (req, res) => {
  const l = await Lesson.create({
    courseId: req.body.courseId,
    title: safeText(req.body.title, 140),
    videoUrl: safeText(req.body.videoUrl, 500),
    durationMin: Number(req.body.durationMin || 5),
    order: Number(req.body.order || 1),
  });
  res.json({ lesson: l });
});

app.delete("/api/admin/lessons/:id", auth, requireRole("admin", "trainer"), async (req, res) => {
  await Lesson.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
});

// Tests
app.post("/api/admin/tests", auth, requireRole("admin", "trainer"), async (req, res) => {
  const questions = Array.isArray(req.body.questions) ? req.body.questions : [];
  const t = await Test.create({
    courseId: req.body.courseId,
    title: safeText(req.body.title, 140),
    questions: questions.slice(0, 50).map((q) => ({
      q: safeText(q.q, 500),
      options: Array.isArray(q.options) ? q.options.map((o) => safeText(String(o), 200)).slice(0, 6) : [],
      correctIndex: Number(q.correctIndex || 0),
      explain: safeText(q.explain || "", 600),
    })),
  });
  res.json({ test: t });
});

app.delete("/api/admin/tests/:id", auth, requireRole("admin", "trainer"), async (req, res) => {
  await Test.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
});

// Games
app.post("/api/admin/games", auth, requireRole("admin", "trainer"), async (req, res) => {
  const g = await Game.create({
    title: safeText(req.body.title, 140),
    description: safeText(req.body.description, 1200),
    scenario: req.body.scenario || {},
  });
  res.json({ game: g });
});

app.delete("/api/admin/games/:id", auth, requireRole("admin", "trainer"), async (req, res) => {
  await Game.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
});

// Articles
app.post("/api/admin/articles", auth, requireRole("admin", "trainer"), async (req, res) => {
  const a = await Article.create({
    title: safeText(req.body.title, 140),
    category: safeText(req.body.category, 60),
    content: safeText(req.body.content, 20000),
    authorId: req.user.id,
  });
  res.json({ article: a });
});

app.delete("/api/admin/articles/:id", auth, requireRole("admin", "trainer"), async (req, res) => {
  await Article.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
});

// ========= Seed sample data (admin only) =========
app.post("/api/admin/seed", auth, requireRole("admin"), async (req, res) => {
  const any = await Course.countDocuments({});
  if (any > 0) return res.status(400).json({ error: "Already has data" });

  const c1 = await Course.create({
    title: "Mehnat muhofazasi: Kirish",
    description: "Asosiy tushunchalar, ish joyida xavfsizlik madaniyati, PPE va risk baholash.",
    category: "Mehnat muhofazasi",
    level: "Beginner",
    tags: ["PPE", "Risk", "Kirish"],
    coverUrl: "",
    authorId: req.user.id,
  });

  await Lesson.create([
    { courseId: c1._id, title: "PPE nima va qachon kerak?", videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", durationMin: 7, order: 1 },
    { courseId: c1._id, title: "Risk baholash: 5 qadam", videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", durationMin: 8, order: 2 },
  ]);

  await Test.create({
    courseId: c1._id,
    title: "Kirish testi (10 savol emas, demo 3 savol)",
    questions: [
      {
        q: "PPE nimani anglatadi?",
        options: ["Personal Protective Equipment", "Public Policy Engine", "Private Production Entry"],
        correctIndex: 0,
        explain: "PPE — shaxsiy himoya vositalari: kaska, qo‘lqop, ko‘zoynak va hokazo.",
      },
      {
        q: "Xavf (hazard) va risk farqi?",
        options: ["Hazard — zarar manbai; Risk — zarar ehtimoli va oqibat", "Ikkalasi bir xil", "Risk — qonun, Hazard — jarima"],
        correctIndex: 0,
        explain: "Hazard — xavf manbai; Risk — ehtimol × oqibat.",
      },
      {
        q: "Eng to‘g‘ri amaliyot qaysi?",
        options: ["Muammo bo‘lsa yashirish", "Nazorat va oldini olish", "Faqat jazolash"],
        correctIndex: 1,
        explain: "Xavfsizlikda eng kuchli yondashuv — oldini olish va nazorat.",
      },
    ],
  });

  await Game.create({
    title: "Scenario: Omborda xavfsiz yurish",
    description: "Omborda harakat paytida to‘g‘ri qarorlarni tanlang.",
    scenario: {
      startId: "n1",
      nodes: [
        {
          id: "n1",
          text: "Siz omborga kirdingiz. Pol biroz nam. Nima qilasiz?",
          choices: [
            { label: "Poyabzal tagini tekshiraman va sekin yuraman", nextId: "n2", delta: 20, feedback: "To‘g‘ri: sirpanish riskini kamaytirdingiz." },
            { label: "Tez yurib ketaman", nextId: "n3", delta: -10, feedback: "Noto‘g‘ri: sirpanish ehtimoli yuqori." },
          ],
        },
        {
          id: "n2",
          text: "Forklift yo‘lagi yonida turibsiz. Qanday harakat qilasiz?",
          choices: [
            { label: "Belgilangan piyoda yo‘lagidan yuraman", nextId: "end", delta: 30, feedback: "A’lo: transport yo‘lagidan uzoq yurish kerak." },
            { label: "Forklift yo‘lagidan kesib o‘taman", nextId: "end", delta: -20, feedback: "Xato: ko‘rish zonasi cheklangan bo‘lishi mumkin." },
          ],
        },
        {
          id: "n3",
          text: "Siz sirpandingiz. Keyingi safar nima qilasiz?",
          choices: [
            { label: "Xavf belgisi qo‘yishni xabar qilaman", nextId: "end", delta: 10, feedback: "Yaxshi: xavfni bartaraf etish muhim." },
            { label: "E’tibor bermay ketaman", nextId: "end", delta: -15, feedback: "Xato: xavf qoladi va boshqalar ham jarohat olishi mumkin." },
          ],
        },
        {
          id: "end",
          text: "Scenario yakunlandi. Xulosa: xavflarni ko‘rib, oldindan choralar ko‘ring.",
          choices: [],
        },
      ],
    },
  });

  await Article.create({
    title: "PPE: Minimal standartlar",
    category: "PPE",
    content:
      "PPE — shaxsiy himoya vositalari. Ish joyidagi xavflarga qarab tanlanadi. Kaska, ko‘zoynak, respirator, qo‘lqop va maxsus poyabzal eng ko‘p uchraydi.\n\nTavsiya: PPE faqat oxirgi himoya chizig‘i; muhandislik va tashkiliy nazoratlar birinchi o‘rinda.",
    authorId: req.user.id,
  });

  res.json({ ok: true });
});

// ========= Fallback routes =========
app.get("/", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.listen(PORT, () => {
  console.log(`✅ Server running: http://localhost:${PORT}`);
});
