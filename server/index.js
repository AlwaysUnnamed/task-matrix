require('dotenv').config();
require('express-async-errors');
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');

const app = express();

// Middleware
app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    credentials: true
}));
app.use(express.json());
const path = require('path');
app.use(express.static(path.join(__dirname, '..', 'client')));


// Connect MongoDB
mongoose.connect(process.env.MONGODB_URI)
    .then(() => console.log('✅ MongoDB connected'))
    .catch(err => console.log('❌ MongoDB error:', err));

// Routes
// Routes
const taskRoutes = require('./routes/tasks');
const authRoutes = require('./routes/auth');
const auth = require('./middleware/auth');

app.use('/api/auth', authRoutes);                                  // 登录注册：不需要令牌
app.use('/api/tasks', auth, taskRoutes);                           // 任务接口：先过门卫

app.get('/api/health', (req, res) => {
    res.json({ status: 'Server is running' });
});

// Error handler
app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ error: err.message });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
});