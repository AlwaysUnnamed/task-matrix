const API_URL = 'https://task-matrix-api-306426-11-1479099197.sh.run.tcloudbase.com/api';

// 任务数据
let tasks = [];
let token = localStorage.getItem('token');
let currentUser = localStorage.getItem('username');

// 分类 → DOM 容器 id 映射
const CATEGORY_CONTAINERS = {
    planning: 'tasks-planning',
    homework: 'tasks-homework',
    activity: 'tasks-activity',
    extracurricular: 'tasks-extracurricular'
};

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


// 渲染：4 个分类格 + General 列表
function renderMatrix() {
    // 清空所有分类格
    Object.values(CATEGORY_CONTAINERS).forEach(id => {
        const el = document.getElementById(id);
        if (el) el.innerHTML = '';
    });
    const generalContainer = document.getElementById('general-tasks');
    if (generalContainer) generalContainer.innerHTML = '';

    // 排序：未完成在前，已完成沉底；组内再按截止日期
    const sortFn = (a, b) => {
        if (!!a.completed !== !!b.completed) return a.completed ? 1 : -1;
        if (a.dueEndDate && b.dueEndDate) return new Date(a.dueEndDate) - new Date(b.dueEndDate);
        if (a.dueEndDate) return -1;
        if (b.dueEndDate) return 1;
        return 0;
    };

    tasks.slice().sort(sortFn).forEach(task => {
        // 未知 type 一律归 general（防御性兜底，正常不会出现）
        const containerId = CATEGORY_CONTAINERS[task.type] || 'general-tasks';
        const container = document.getElementById(containerId);
        if (container) container.appendChild(createTaskCard(task));
    });
}


// 创建任务卡片
function createTaskCard(task) {
    const card = document.createElement('div');
    card.className = `task-card cat-${task.type} ${task.completed ? 'completed' : ''}`;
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
    document.getElementById('type').value = 'planning';
    document.getElementById('dueEndDate').value = '';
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
    const taskId = document.getElementById('taskId').value;
    const dueEndDate = document.getElementById('dueEndDate').value;

    const taskData = {
        title,
        description,
        type,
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
            const data = await response.json().catch(() => ({}));
            alert(data.error || '操作失败，请重试');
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
    const events = tasks.filter(t => t.dueEndDate && !t.completed);
    if (events.length === 0) {
        return alert('当前没有带截止时间的未完成任务');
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
        const d = new Date(task.dueEndDate);
        const hasTime = (d.getUTCHours() !== 0 || d.getUTCMinutes() !== 0 || d.getUTCSeconds() !== 0);

        lines.push('BEGIN:VEVENT');
        lines.push(`UID:task-${task._id}@task-matrix`);
        lines.push(`DTSTAMP:${now}`);

        if (hasTime) {
            // 定时事件：只设截止时间，fallback 持续 1 小时
            const end = addHours(d, 1);
            lines.push(`DTSTART:${formatICSDate(d)}`);
            lines.push(`DTEND:${formatICSDate(end)}`);
        } else {
            // 全天事件：DTEND 是 exclusive，+1 天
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

// 给定小时数偏移
function addHours(d, h) {
    const nd = new Date(d);
    nd.setUTCHours(nd.getUTCHours() + h);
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

// 卡片日期显示：仅截止时间；区分全天 / 定时
function formatTaskDateTime(task) {
    if (!task.dueEndDate) return '';
    const end = new Date(task.dueEndDate);
    const hasTime = (end.getHours() !== 0 || end.getMinutes() !== 0 || end.getSeconds() !== 0);
    const date = end.toLocaleDateString('zh-CN');
    if (!hasTime) {
        return `<div class="task-description">⏰ 截止：${date}（全天）</div>`;
    }
    const time = end.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    return `<div class="task-description">⏰ 截止：${date} ${time}</div>`;
}
