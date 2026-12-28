const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

const envFile = process.env.NODE_ENV ? `.env.${process.env.NODE_ENV}` : '.env';
const envPath = path.resolve(__dirname, envFile);

if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath });
} else {
    dotenv.config(); // fallback to standard .env
}

const express = require('express');
const cors = require('cors');
const connectDB = require('./config/db');
const logger = require('./utils/logger');
const { initProcessMonitor } = require('./utils/processMonitor');
const requestLogger = require('./middleware/requestLogger');
const errorHandler = require('./middleware/errorHandler');
const deduplicateRequests = require('./middleware/deduplicateRequests');
const securityHeaders = require('./middleware/securityHeaders');
const { createRateLimiter } = require('./middleware/rateLimiter');

// Initialize process monitoring & crash trap
initProcessMonitor();

// Route imports
const authRoutes = require('./routes/authRoutes');
const userRouter = require('./routes/userRoutes');
const formRouts = require('./routes/formRoutes');
const classRoomRoutes = require('./routes/classRoomRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const notebookRoutes = require('./routes/notebookRoutes');
const ClassRoutes = require('./routes/ClassRoutes');
const Weekly4Routes = require('./routes/Weekly4Routes');
const activityRoutes = require('./routes/activityRoutes');
const wingCoordinatorRoutes = require('./routes/wingCoordinatorRoutes');
const sessionRoutes = require('./routes/sessionRoutes');
const coScholasticRoutes = require('./routes/coScholasticRoutes');
const accountabilityRoutes = require('./routes/accountabilityRoutes');
const logRoutes = require('./routes/logRoutes');
const auditLogRoutes = require('./routes/auditLogRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');
const bestPracticeRoutes = require('./routes/bestPracticeRoutes');
const permissionRoutes = require('./routes/permissionRoutes');
const lessonPlanRoutes = require('./routes/lessonPlanRoutes');
const settingsRoutes = require('./routes/settingsRoutes');

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(securityHeaders);

const buildAllowedOrigins = () => {
    const origins = new Set([
        'https://evaluation.dlps.co.in',
        'https://evaluation.dlws.edu.in',
    ]);
    if (process.env.APP_URL) {
        origins.add(process.env.APP_URL.replace(/\/+$/, ''));
    }
    if (process.env.ALLOWED_ORIGINS) {
        process.env.ALLOWED_ORIGINS.split(',')
            .map((o) => o.trim().replace(/\/+$/, ''))
            .filter(Boolean)
            .forEach((o) => origins.add(o));
    }
    if (process.env.NODE_ENV !== 'production') {
        origins.add('http://localhost:3000');
        origins.add('http://localhost:3001');
        origins.add('http://127.0.0.1:3000');
        origins.add('http://127.0.0.1:3001');
    }
    return origins;
};

const allowedOrigins = buildAllowedOrigins();

app.use(cors({
    origin: (origin, callback) => {
        // Allow non-browser / same-origin requests without an Origin header
        if (!origin) return callback(null, true);
        const normalized = origin.replace(/\/+$/, '');
        if (allowedOrigins.has(normalized)) {
            return callback(null, true);
        }
        return callback(new Error('Origin not allowed by CORS policy'));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-active-role', 'x-session-id', 'x-requested-with', 'Accept'],
}));

// Request Logger (Captures every request & response to backend.log & error.log)
app.use(requestLogger);

// Connect to MongoDB
connectDB();

// Middleware
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ limit: '25mb', extended: true }));
app.use(deduplicateRequests());

const frontendLogLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 60,
    message: 'Too many frontend log batches submitted.',
});

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/user', userRouter);
app.use('/api/form', formRouts);
app.use('/api/notification', notificationRoutes);
app.use('/api/classroom-walkthrough', classRoomRoutes);
app.use('/api/notebook-checking-proforma', notebookRoutes);
app.use('/api/class', ClassRoutes);
app.use('/api', Weekly4Routes);
app.use('/api/activity', activityRoutes);
app.use('/api/wing-coordinator', wingCoordinatorRoutes);
app.use('/api/session', sessionRoutes);
app.use('/api/co-scholastic', coScholasticRoutes);
app.use('/api/accountability', accountabilityRoutes);
app.use('/api/logs/frontend', frontendLogLimiter);
app.use('/api/logs', logRoutes);
app.use('/api/audit-logs', auditLogRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/best-practices', bestPracticeRoutes);
app.use('/api/permissions', permissionRoutes);
app.use('/api/lesson-plans', lessonPlanRoutes);
app.use('/api/settings', settingsRoutes);

app.get('/', (req, res) => {
    return res.json({ message: "hello" });
});

// Global Error Handler Middleware (Captures all uncaught route errors)
app.use(errorHandler);

module.exports = app;

