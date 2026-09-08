const express = require('express');
const Task = require('../models/Task');

const router = express.Router();

// 回收站容量上限
const TRASH_LIMIT = 50;

// Get all tasks (only mine, 排除已删除)
router.get('/', async (req, res) => {
    try {
        const tasks = await Task.find({ user: req.user.id, deletedAt: null }).sort({ createdAt: -1 });
        res.json(tasks);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get recently deleted tasks (回收站列表，最多 TRASH_LIMIT 条，最新删除在前)
router.get('/trash', async (req, res) => {
    try {
        const tasks = await Task.find({ user: req.user.id, deletedAt: { $ne: null } })
            .sort({ deletedAt: -1 })
            .limit(TRASH_LIMIT);
        res.json(tasks);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Create task
router.post('/', async (req, res) => {
    try {
        const { title, description, type, dueEndDate, detail } = req.body;

        const task = new Task({
            title,
            description,
            type: type || 'general',  // 默认全部进 general，用户拖到格子里再改
            dueEndDate: dueEndDate || null,
            detail: detail || '',
            user: req.user.id
        });

        await task.save();
        res.status(201).json(task);
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
});

// Update task (only mine)
router.put('/:id', async (req, res) => {
    try {
        const task = await Task.findOneAndUpdate(
            { _id: req.params.id, user: req.user.id },
            req.body,
            { new: true }
        );
        if (!task) return res.status(404).json({ error: '任务不存在' });
        res.json(task);
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
});

// Restore task (恢复：清除 deletedAt)
router.post('/:id/restore', async (req, res) => {
    try {
        const task = await Task.findOneAndUpdate(
            { _id: req.params.id, user: req.user.id },
            { deletedAt: null },
            { new: true }
        );
        if (!task) return res.status(404).json({ error: '任务不存在' });
        res.json(task);
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
});

// Empty trash (清空回收站：真删所有已删除任务)
router.delete('/trash', async (req, res) => {
    try {
        const result = await Task.deleteMany({ user: req.user.id, deletedAt: { $ne: null } });
        res.json({ message: '回收站已清空', deleted: result.deletedCount });
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
});

// Delete task (only mine) —— 软删除：设 deletedAt，超容量自动真删最旧
router.delete('/:id', async (req, res) => {
    try {
        const task = await Task.findOneAndUpdate(
            { _id: req.params.id, user: req.user.id },
            { deletedAt: new Date() },
            { new: true }
        );
        if (!task) return res.status(404).json({ error: '任务不存在' });

        // 清理超容量的最旧已删除任务（按 deletedAt 升序，删最早的那批）
        await pruneTrash(req.user.id);

        res.json({ message: 'Task moved to trash' });
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
});

// 回收站容量控制：超过 50 条时，真删最旧的（保留最新 50 条）
async function pruneTrash(userId) {
    const trash = await Task.find({ user: userId, deletedAt: { $ne: null } })
        .sort({ deletedAt: -1 });   // 最新在前

    if (trash.length <= TRASH_LIMIT) return;

    const overflow = trash.slice(TRASH_LIMIT);      // 超出部分（最旧的那些）
    const ids = overflow.map(t => t._id);
    await Task.deleteMany({ _id: { $in: ids } });
}

module.exports = router;
