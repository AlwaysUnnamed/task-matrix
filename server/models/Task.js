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
    type: {
        type: String,
        enum: ['quadrant', 'general'],
        default: 'quadrant'
    },
    urgency: {
        type: String,
        enum: ['low', 'high']
    },
    difficulty: {
        type: String,
        enum: ['low', 'high']
    },
    dueDate: {
        type: Date,
        default: null
    },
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