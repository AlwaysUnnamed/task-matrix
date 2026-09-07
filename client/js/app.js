const API_URL = 'https://task-matrix-api-306426-11-1479099197.sh.run.tcloudbase.com/api';

// 任务数据
let tasks = [];
let token = localStorage.getItem('token');
let currentUser = localStorage.getItem('username');

// All requests carry a token
function apiFetch(url, options = {}) {
    options.headers = {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
        Authorization: `Bearer ${token}`
    };
    return fetch(url, options);
}

// 页面加载时获取任务
document.addEventListener('DOMContentLoaded', () => {
    setupEventListeners();
    if (token) {
        enterApp();
    } else {
        document.getElementById('loginModal').classList.add('show');
    }
});

function enterApp() {
    document.getElementById('loginModal').classList.remove('show');
    document.getElementById('currentUser').textContent = currentUser;
    loadTasks();
}

// 设置事件监听
function setupEventListeners() {
    document.querySelector('.add-button').addEventListener('click', openModal);
    document.querySelector('.modal-close').addEventListener('click', closeModal);
    document.querySelector('.btn-secondary').addEventListener('click', closeModal);
    document.querySelector('#taskForm').addEventListener('submit', handleSubmit);
    
    // 点击模态框外部关闭
    document.getElementById('taskModal').addEventListener('click', (e) => {
        if (e.target.id === 'taskModal') {
            closeModal();
        }
    });
        // Login / register / logout
    document.getElementById('loginForm').addEventListener('submit', (e) => {
        e.preventDefault();
        doLoginOrRegister('login');
    });
    document.getElementById('doRegister').addEventListener('click', () => doLoginOrRegister('register'));
    document.getElementById('logoutBtn').addEventListener('click', () => {
        localStorage.removeItem('token');
        localStorage.removeItem('username');
        location.reload();
    });
    document.getElementById('exportCalendarBtn').addEventListener('click', exportToCalendar);

}

// 加载所有任务
async function loadTasks() {
    try {
        const response = await apiFetch(`${API_URL}/tasks`);
        if (response.status === 401) {
            document.getElementById('loginModal').classList.add('show');
            return;
        }
        tasks = await response.json();
        renderMatrix();
    } catch (error) {
        console.error('加载任务失败:', error);
    }
}


// 渲染：四象限矩阵 + General 列表
function renderMatrix() {
    // 清空所有象限
    for (let i = 1; i <= 4; i++) {
        const container = document.getElementById(`tasks-${i}`);
        if (container) container.innerHTML = '';
    }
    const generalContainer = document.getElementById('general-tasks');
    if (generalContainer) generalContainer.innerHTML = '';

    // 拆成两组：四象限任务（兼容旧数据：没 type 字段的视为 quadrant） + General 任务
    const quadrantTasks = tasks.filter(t => !t.type || t.type === 'quadrant');
    const generalTasks = tasks.filter(t => t.type === 'general');

    // 排序：未完成在前，已完成沉底；组内再按截止日期
    const sortFn = (a, b) => {
        if (!!a.completed !== !!b.completed) return a.completed ? 1 : -1;
        if (a.dueDate && b.dueDate) return new Date(a.dueDate) - new Date(b.dueDate);
        if (a.dueDate) return -1;
        if (b.dueDate) return 1;
        return 0;
    };

    // 渲染四象限
    quadrantTasks.sort(sortFn).forEach(task => {
        const quadrant = getQuadrant(task.urgency, task.difficulty);
        const container = document.getElementById(`tasks-${quadrant}`);
        if (container) container.appendChild(createTaskCard(task));
    });

    // 渲染 General
    generalTasks.sort(sortFn).forEach(task => {
        if (generalContainer) generalContainer.appendChild(createTaskCard(task));
    });
}


// 获取象限号（1-4）
function getQuadrant(urgency, difficulty) {
    if (urgency === 'high' && difficulty === 'high') return 1;
    if (urgency === 'low' && difficulty === 'high') return 2;
    if (urgency === 'high' && difficulty === 'low') return 3;
    if (urgency === 'low' && difficulty === 'low') return 4;
}

// 创建任务卡片
function createTaskCard(task) {
    const card = document.createElement('div');
    card.className = `task-card ${task.completed ? 'completed' : ''}`;
    card.innerHTML = `
        <div class="task-title">${task.title}</div>
        ${formatTaskDateTime(task)}
        ${task.description ? `<div class="task-description">${task.description}</div>` : ''}
        <div class="task-actions">
            <button class="task-btn complete" onclick="toggleComplete('${task._id}', ${!task.completed})">
                ${task.completed ? '↩️ 撤销' : '✓ 完成'}
            </button>
            <button class="task-btn delete" onclick="deleteTask('${task._id}')">🗑️ 删除</button>
        </div>
    `;
    return card;
}

// 打开模态框
function openModal() {
    document.getElementById('taskModal').classList.add('show');
    document.getElementById('taskForm').reset();
    document.getElementById('taskId').value = '';
    document.querySelector('.modal-header h2').textContent = '新建任务';
    document.getElementById('type').value = 'quadrant';
    document.getElementById('dueDate').value = '';
    document.getElementById('dueEndDate').value = '';
    onTypeChange();
}

// 切换任务类型：general 时紧急度/难度变灰、可不填
function onTypeChange() {
    const type = document.getElementById('type').value;
    const isQuadrant = type === 'quadrant';
    const quadrantFields = document.getElementById('quadrantFields');
    const urgency = document.getElementById('urgency');
    const difficulty = document.getElementById('difficulty');
    if (isQuadrant) {
        quadrantFields.style.opacity = '1';
        urgency.required = true;
        difficulty.required = true;
    } else {
        quadrantFields.style.opacity = '0.4';
        urgency.required = false;
        difficulty.required = false;
    }
}

// 关闭模态框
function closeModal() {
    document.getElementById('taskModal').classList.remove('show');
}

// 登录 / 注册
async function doLoginOrRegister(action) {
    const username = document.getElementById('loginUsername').value.trim();
    const password = document.getElementById('loginPassword').value;
    try {
        const res = await fetch(`${API_URL}/auth/${action}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password })
        });
        const data = await res.json();
        if (!res.ok) return alert(data.error || '操作失败');
        token = data.token;
        currentUser = data.username;
        localStorage.setItem('token', token);
        localStorage.setItem('username', currentUser);
        enterApp();
    } catch (error) {
        alert('网络错误，请重试');
    }
}


// 提交表单
async function handleSubmit(e) {
    e.preventDefault();

    const title = document.getElementById('title').value;
    const description = document.getElementById('description').value;
    const type = document.getElementById('type').value;
    const urgency = document.getElementById('urgency').value;
    const difficulty = document.getElementById('difficulty').value;
    const taskId = document.getElementById('taskId').value;
    const dueDate = document.getElementById('dueDate').value;
    const dueEndDate = document.getElementById('dueEndDate').value;

    // 验证结束时间不能早于开始时间
    if (dueDate && dueEndDate && new Date(dueEndDate) < new Date(dueDate)) {
        return alert('结束时间不能早于开始时间');
    }

    const taskData = {
        title,
        description,
        type,
        urgency: type === 'general' ? undefined : urgency,
        difficulty: type === 'general' ? undefined : difficulty,
        dueDate: dueDate || null,
        dueEndDate: dueEndDate || null
    };

    try {
        let response;
        if (taskId) {
            // 更新任务
            response = await apiFetch(`${API_URL}/tasks/${taskId}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(taskData)
            });
        } else {
            // 创建新任务
            response = await apiFetch(`${API_URL}/tasks`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(taskData)
            });
        }

        if (response.ok) {
            closeModal();
            loadTasks();
        } else {
            alert('操作失败，请重试');
        }
    } catch (error) {
        console.error('错误:', error);
        alert('发生错误，请重试');
    }
}

// 切换完成状态
async function toggleComplete(taskId, completed) {
    try {
        await apiFetch(`${API_URL}/tasks/${taskId}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ completed })
        });
        loadTasks();
    } catch (error) {
        console.error('错误:', error);
    }
}

// 删除任务
async function deleteTask(taskId) {
    if (confirm('确定要删除这个任务吗？')) {
        try {
            await apiFetch(`${API_URL}/tasks/${taskId}`, {
                method: 'DELETE'
            });
            loadTasks();
        } catch (error) {
            console.error('错误:', error);
        }
    }
}

// 导出有截止日期且未完成的任务为 .ics 日历文件（双击导入任何日历软件）
function exportToCalendar() {
    const events = tasks.filter(t => t.dueDate && !t.completed);
    if (events.length === 0) {
        return alert('当前没有带截止日期的未完成任务');
    }

    const lines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//task-matrix//EN',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        'X-WR-CALNAME:任务矩阵',
        'X-WR-TIMEZONE:UTC'
    ];

    const now = formatICSDate(new Date());
    events.forEach(task => {
        const d = new Date(task.dueDate);
        const hasTime = (d.getUTCHours() !== 0 || d.getUTCMinutes() !== 0 || d.getUTCSeconds() !== 0);

        lines.push('BEGIN:VEVENT');
        lines.push(`UID:task-${task._id}@task-matrix`);
        lines.push(`DTSTAMP:${now}`);

        if (task.dueEndDate) {
            // 定时事件：用户选定了开始和结束时间
            const end = new Date(task.dueEndDate);
            lines.push(`DTSTART:${formatICSDate(d)}`);
            lines.push(`DTEND:${formatICSDate(end)}`);
        } else if (hasTime) {
            // 有开始时间但没结束时间：fallback 到 +1 小时
            lines.push(`DTSTART:${formatICSDate(d)}`);
            lines.push(`DTEND:${formatICSDate(addHours(d, 1))}`);
        } else {
            // 全天事件（兼容旧数据）
            lines.push(`DTSTART;VALUE=DATE:${formatICSDateOnly(d)}`);
            lines.push(`DTEND;VALUE=DATE:${formatICSDateOnly(addOneDay(d))}`);
        }

        lines.push(`SUMMARY:${escapeICS(task.title)}`);
        if (task.description) {
            lines.push(`DESCRIPTION:${escapeICS(task.description)}`);
        }
        lines.push('END:VEVENT');
    });

    lines.push('END:VCALENDAR');

    const ics = lines.join('\r\n');
    downloadICS(ics, `task-matrix-${formatDateForFilename(new Date())}.ics`);
}

// 格式化 UTC 时间为 ICS DTSTAMP: YYYYMMDDTHHMMSSZ
function formatICSDate(d) {
    const pad = n => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

// 格式化为全天日期: YYYYMMDD（UTC）
function formatICSDateOnly(d) {
    const pad = n => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
}

// 全天事件的 DTEND 是 exclusive（不包含当天），所以 +1 天
function addOneDay(d) {
    const nd = new Date(d);
    nd.setUTCDate(nd.getUTCDate() + 1);
    return nd;
}

// 转义 ICS 文本字段中的特殊字符
function escapeICS(text) {
    if (!text) return '';
    return String(text)
        .replace(/\\/g, '\\\\')
        .replace(/\n/g, '\\n')
        .replace(/,/g, '\\,')
        .replace(/;/g, '\\;');
}

// 文件名用日期: YYYYMMDD
function formatDateForFilename(d) {
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
}

// 触发浏览器下载 .ics 文件
function downloadICS(content, filename) {
    const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

// 卡片日期显示：区分全天 / 定时 / 时段
function formatTaskDateTime(task) {
    if (!task.dueDate) return '';
    const start = new Date(task.dueDate);
    const hasTime = (start.getHours() !== 0 || start.getMinutes() !== 0 || start.getSeconds() !== 0);
    const fmt = (d, withTime) => {
        const date = d.toLocaleDateString('zh-CN');
        if (!withTime) return date;
        const time = d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
        return `${date} ${time}`;
    };
    const startStr = fmt(start, hasTime);
    if (task.dueEndDate) {
        const end = new Date(task.dueEndDate);
        const endHasTime = (end.getHours() !== 0 || end.getMinutes() !== 0 || end.getSeconds() !== 0);
        return `<div class="task-description">📅 ${startStr} – ${fmt(end, endHasTime)}</div>`;
    }
    return `<div class="task-description">📅 ${startStr}</div>`;
}

// 给定小时数偏移
function addHours(d, h) {
    const nd = new Date(d);
    nd.setUTCHours(nd.getUTCHours() + h);
    return nd;
}