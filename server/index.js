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
    .then(async () => {
        console.log('✅ MongoDB connected');

        // 一次性迁移：旧数据（type='quadrant' 或没有 type 字段）全部归到 'general'
        // updateMany 走原生 driver，不触发 Mongoose enum 校验，幂等安全
        try {
            const Task = require('./models/Task');
            const result = await Task.collection.updateMany(
                { type: { $nin: ['planning', 'homework', 'activity', 'extracurricular', 'general'] } },
                { $set: { type: 'general' } }
            );
            if (result.modifiedCount > 0) {
                console.log(`🔁 已迁移 ${result.modifiedCount} 条旧任务到 general`);
            }
        } catch (err) {
            console.error('⚠️ 迁移失败（不影响服务）:', err.message);
        }
    })
    .catch(err => console.log('❌ MongoDB error:', err));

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
