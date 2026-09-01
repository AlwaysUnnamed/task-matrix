const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

// 注册
router.post('/register', async (req, res) => {
    try {
        const { username, password } = req.body;
        if (!username || !password || password.length < 6) {
            return res.status(400).json({ error: '用户名必填，密码至少6位' });
        }
        const exists = await User.findOne({ username });
        if (exists) return res.status(400).json({ error: '用户名已被占用' });

        const hash = await bcrypt.hash(password, 10);
        const user = await User.create({ username, password: hash });
        const token = jwt.sign(
            { id: user._id, username: user.username },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        );
        res.status(201).json({ token, username: user.username });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// 登录
router.post('/login', async (req, res) => {
    try {
        const { username, password } = req.body;
        const user = await User.findOne({ username });
        if (!user) return res.status(400).json({ error: '用户名或密码错误' });

        const ok = await bcrypt.compare(password, user.password);
        if (!ok) return res.status(400).json({ error: '用户名或密码错误' });

        const token = jwt.sign(
            { id: user._id, username: user.username },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        );
        res.json({ token, username: user.username });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
