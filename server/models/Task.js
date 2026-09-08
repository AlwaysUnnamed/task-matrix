const mongoose = require('mongoose');

const taskSchema = new mongoose.Schema({
    title: {
        type: String,
        required: true,
        maxlength: 100
    },
    description: {
        type: String,
        maxlength: 500
    },
    // 任务类型：策划 / 作业 / 活动 / 课外 / 通用
    type: {
        type: String,
        enum: ['planning', 'homework', 'activity', 'extracurricular', 'general'],
        required: true
    },
    // 截止时间（可选；纯 datetime-local 精度）
    dueEndDate: {
        type: Date,
        default: null
    },
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    completed: {
        type: Boolean,
        default: false
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.model('Task', taskSchema);
