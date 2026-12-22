const API_URL = 'https://task-matrix-api-306426-11-1479099197.sh.run.tcloudbase.com/api';

// 任务数据
let tasks = [];
let taskLoadVersion = 0;
let token = localStorage.getItem('token');
let currentUser = localStorage.getItem('username');

// 当前正在编辑"细节"的任务 id（细节页用）
let currentDetailTaskId = null;

// 分类 → DOM 容器 id 映射
const CATEGORY_CONTAINERS = {
    planning: 'tasks-planning',
    homework: 'tasks-homework',
    activity: 'tasks-activity',
    extracurricular: 'tasks-extracurricular'
};

// 拖放目标：CSS 选择器 → 对应 type
const DROP_TARGETS = [
    { selector: '.cat-planning', type: 'planning' },
    { selector: '.cat-homework', type: 'homework' },
    { selector: '.cat-activity', type: 'activity' },
    { selector: '.cat-extracurricular', type: 'extracurricular' },
    { selector: '.general-area', type: 'general' }
];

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
    setupAppInstallation();
    if (token) {
        enterApp();
    } else {
        document.getElementById('loginModal').classList.add('show');
    }
});

if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js').catch(error => {
            console.warn('页面缓存初始化失败:', error);
        });
    });
}

function setupAppInstallation() {
    const button = document.getElementById('installAppBtn');
    let installPrompt;

    window.addEventListener('beforeinstallprompt', event => {
        event.preventDefault();
        installPrompt = event;
        button.hidden = false;
    });

    button.addEventListener('click', async () => {
        const promptEvent = installPrompt;
        installPrompt = null;
        button.hidden = true;
        try {
            await promptEvent?.prompt();
        } catch (error) {
            console.warn('无法打开安装提示:', error);
        }
    });

    window.addEventListener('appinstalled', () => {
        installPrompt = null;
        button.hidden = true;
    });
}

function enterApp() {
    document.getElementById('loginModal').classList.remove('show');
    document.getElementById('currentUser').textContent = currentUser;
    loadTasks();
}

// 设置事件监听
function setupEventListeners() {
    document.querySelector('.add-button').addEventListener('click', openModal);
    document.querySelector('#taskModal .modal-close').addEventListener('click', closeModal);
    document.getElementById('cancelTaskBtn').addEventListener('click', closeModal);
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
    document.getElementById('retryTasksBtn').addEventListener('click', loadTasks);

    // 回收站
    document.getElementById('trashBtn').addEventListener('click', openTrash);
    document.getElementById('trashCloseBtn').addEventListener('click', closeTrash);
    document.getElementById('emptyTrashBtn').addEventListener('click', emptyTrash);
    document.getElementById('trashModal').addEventListener('click', (e) => {
        if (e.target.id === 'trashModal') closeTrash();
    });

    // 细节页
    document.getElementById('detailSaveBtn').addEventListener('click', () => saveDetail(false));
    document.getElementById('detailSaveExitBtn').addEventListener('click', () => saveDetail(true));

    // 富文本工具栏
    document.querySelectorAll('.detail-toolbar .tb-btn').forEach(btn => {
        btn.addEventListener('mousedown', (e) => e.preventDefault()); // 防止抢编辑器焦点
        btn.addEventListener('click', () => {
            const cmd = btn.dataset.cmd;
            if (cmd === 'createLink') {
                const url = prompt('请输入链接地址：', 'https://');
                if (url) document.execCommand('createLink', false, url);
            } else if (cmd === 'formatBlock') {
                document.execCommand('formatBlock', false, btn.dataset.value);
            } else {
                document.execCommand(cmd, false, null);
            }
        });
    });

    // 拖放目标只需绑一次（DOM 是静态的）
    setupDropTargets();
}

// 给 4 个分类格 + general 区绑拖放事件（页面初始化时调一次）
function setupDropTargets() {
    DROP_TARGETS.forEach(({ selector, type }) => {
        const el = document.querySelector(selector);
        if (!el) return;

        el.addEventListener('dragover', (e) => {
            e.preventDefault();             // 允许 drop
            e.dataTransfer.dropEffect = 'move';
            el.classList.add('drag-over');
        });

        el.addEventListener('dragleave', (e) => {
            // dragleave 在进入子元素时也会触发，要判断 relatedTarget 是否还在 el 内
            if (!el.contains(e.relatedTarget)) {
                el.classList.remove('drag-over');
            }
        });

        el.addEventListener('drop', async (e) => {
            e.preventDefault();
            el.classList.remove('drag-over');
            const taskId = e.dataTransfer.getData('text/plain');
            if (!taskId) return;
            const task = tasks.find(t => t._id === taskId);
            if (!task || task.type === type) return;   // 原地放下 = no-op
            await moveTask(taskId, type);
        });
    });
}

// 移动任务到新分类（拖放时调用）
async function moveTask(taskId, newType) {
    try {
        const response = await apiFetch(`${API_URL}/tasks/${taskId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: newType })
        });
        if (response.ok) {
            await loadTasks();
        } else {
            alert('移动失败，请重试');
        }
    } catch (error) {
        console.error('移动任务失败:', error);
        alert('移动失败，请重试');
    }
}

// 加载所有任务
async function loadTasks() {
    const loadVersion = ++taskLoadVersion;
    const sync = document.getElementById('taskSync');
    const status = document.getElementById('taskSyncStatus');
    const retry = document.getElementById('retryTasksBtn');
    sync.hidden = false;
    retry.hidden = true;
    status.textContent = '正在从云端加载任务…';

    try {
        const response = await apiFetch(`${API_URL}/tasks`);
        const nextTasks = response.ok ? await response.json() : null;
        if (loadVersion !== taskLoadVersion) return;

        if (response.status === 401) {
            sync.hidden = true;
            document.getElementById('loginModal').classList.add('show');
            return;
        }
        if (!Array.isArray(nextTasks)) throw new Error(`任务接口返回异常（HTTP ${response.status}）`);

        tasks = nextTasks;
        renderMatrix();
        sync.hidden = true;
    } catch (error) {
        if (loadVersion !== taskLoadVersion) return;
        console.error('加载任务失败:', error);
        status.textContent = '暂时无法加载任务';
        retry.hidden = false;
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


// 创建任务卡片（含拖动手势）
function createTaskCard(task) {
    const card = document.createElement('div');
    card.className = `task-card cat-${task.type} ${task.completed ? 'completed' : ''}`;
    card.draggable = true;
    card.dataset.taskId = task._id;

    card.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('text/plain', task._id);
        e.dataTransfer.effectAllowed = 'move';
        // 下一帧再加 class，避免浏览器把"半透明"截图当成拖动预览
        requestAnimationFrame(() => card.classList.add('dragging'));
    });

    card.addEventListener('dragend', () => {
        card.classList.remove('dragging');
    });

    card.innerHTML = `
        <div class="task-title">${task.title}</div>
        ${formatTaskDateTime(task)}
        ${task.description ? `<div class="task-description">${task.description}</div>` : ''}
        ${task.detail ? `<div class="task-detail-hint">📄 有细节</div>` : ''}
        <div class="task-actions">
            <button class="task-btn complete" onclick="toggleComplete('${task._id}', ${!task.completed})">
                ${task.completed ? '↩️ 撤销' : '✓ 完成'}
            </button>
            <button class="task-btn edit" onclick="editTask('${task._id}')">✏️ 修改</button>
            <button class="task-btn detail" onclick="openDetail('${task._id}')">📄 细节</button>
            <button class="task-btn delete" onclick="deleteTask('${task._id}')">🗑️ 删除</button>
        </div>
    `;
    return card;
}

// 打开模态框（新建）
function openModal() {
    document.getElementById('taskModal').classList.add('show');
    document.getElementById('taskForm').reset();
    document.getElementById('taskTypeField').hidden = true;
    document.getElementById('taskId').value = '';
    document.querySelector('.modal-header h2').textContent = '新建任务';
    document.getElementById('dueEndDate').value = '';
}

// 打开模态框（编辑：预填现有内容）
function editTask(taskId) {
    const task = tasks.find(t => t._id === taskId);
    if (!task) return;
    document.getElementById('taskModal').classList.add('show');
    document.getElementById('taskForm').reset();
    document.getElementById('taskId').value = taskId;
    document.querySelector('.modal-header h2').textContent = '修改任务';
    document.getElementById('title').value = task.title || '';
    document.getElementById('description').value = task.description || '';
    const taskType = document.getElementById('taskType');
    taskType.value = task.type;
    if (!taskType.value) taskType.value = 'general';
    taskType.dataset.initialValue = taskType.value;
    document.getElementById('taskTypeField').hidden = false;
    // dueEndDate 转回 datetime-local 需要的本地格式 YYYY-MM-DDTHH:mm
    document.getElementById('dueEndDate').value = task.dueEndDate ? toLocalInputValue(task.dueEndDate) : '';
}

// Date 对象 → datetime-local 输入框要的 "YYYY-MM-DDTHH:mm" 本地字符串
function toLocalInputValue(dateStr) {
    const d = new Date(dateStr);
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// 关闭模态框
function closeModal() {
    document.getElementById('taskModal').classList.remove('show');
}

// ===== 细节页 =====

// 打开细节页（全屏富文本编辑器）
function openDetail(taskId) {
    const task = tasks.find(t => t._id === taskId);
    if (!task) return;
    currentDetailTaskId = taskId;
    document.getElementById('detailTaskTitle').textContent = task.title || '任务细节';
    document.getElementById('detailEditor').innerHTML = task.detail || '';
    document.getElementById('detailPage').classList.add('show');
}

// 关闭细节页
function closeDetail() {
    document.getElementById('detailPage').classList.remove('show');
    currentDetailTaskId = null;
}

// 保存细节（saveExit=true 时保存后退出）
async function saveDetail(saveExit) {
    if (!currentDetailTaskId) return;
    const detail = document.getElementById('detailEditor').innerHTML;
    try {
        const response = await apiFetch(`${API_URL}/tasks/${currentDetailTaskId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ detail })
        });
        if (!response.ok) {
            alert('保存失败，请重试');
            return;
        }
        if (saveExit) {
            closeDetail();
        }
        loadTasks();
    } catch (error) {
        console.error('保存细节失败:', error);
        alert('保存失败，请重试');
    }
}

// ===== 回收站 =====

// 打开回收站
async function openTrash() {
    document.getElementById('trashModal').classList.add('show');
    await loadTrash();
}

// 关闭回收站
function closeTrash() {
    document.getElementById('trashModal').classList.remove('show');
}

// 加载回收站列表
async function loadTrash() {
    const list = document.getElementById('trashList');
    list.innerHTML = '<div class="trash-empty">加载中…</div>';
    try {
        const response = await apiFetch(`${API_URL}/tasks/trash`);
        const items = await response.json();
        if (!items.length) {
            list.innerHTML = '<div class="trash-empty">回收站是空的</div>';
            return;
        }
        list.innerHTML = '';
        items.forEach(task => {
            const row = document.createElement('div');
            row.className = 'trash-item';
            row.innerHTML = `
                <div class="trash-item-info">
                    <div class="trash-item-title">${task.title}</div>
                    <div class="trash-item-date">删除于 ${new Date(task.deletedAt).toLocaleString('zh-CN')}</div>
                </div>
                <div class="trash-item-actions">
                    <button class="btn btn-secondary btn-sm" onclick="restoreTask('${task._id}')">↩️ 恢复</button>
                </div>
            `;
            list.appendChild(row);
        });
    } catch (error) {
        console.error('加载回收站失败:', error);
        list.innerHTML = '<div class="trash-empty">加载失败</div>';
    }
}

// 恢复任务（清除 deletedAt，回原分类格）
async function restoreTask(taskId) {
    try {
        const response = await apiFetch(`${API_URL}/tasks/${taskId}/restore`, {
            method: 'POST'
        });
        if (response.ok) {
            await loadTrash();
            await loadTasks();
        } else {
            alert('恢复失败，请重试');
        }
    } catch (error) {
        console.error('恢复失败:', error);
        alert('恢复失败，请重试');
    }
}

// 清空回收站（真删所有已删除任务）
async function emptyTrash() {
    if (!confirm('确定要清空回收站吗？清空后无法恢复。')) return;
    try {
        const response = await apiFetch(`${API_URL}/tasks/trash`, {
            method: 'DELETE'
        });
        if (response.ok) {
            await loadTrash();
        } else {
            alert('清空失败，请重试');
        }
    } catch (error) {
        console.error('清空失败:', error);
        alert('清空失败，请重试');
    }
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
    const taskId = document.getElementById('taskId').value;
    const dueEndDate = document.getElementById('dueEndDate').value;

    // 新建沿用后端的通用分类，编辑时仅提交主动更改的分类。
    // datetime-local 的 value 是"本地时间、无时区"（如 2026-09-08T15:00）。
    // 直接发给后端会被 JS 当成 UTC 解析，导致显示晚 8 小时。
    // 这里用 new Date(值).toISOString() 转成"带时区、正确的 UTC 时刻"，后端存对后返回再转回本地 = 原样。
    const taskData = {
        title,
        description,
        dueEndDate: dueEndDate ? new Date(dueEndDate).toISOString() : null
    };

    try {
        let response;
        if (taskId) {
            const taskType = document.getElementById('taskType');
            if (taskType.value !== taskType.dataset.initialValue) taskData.type = taskType.value;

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

// 删除任务（软删除，进回收站；不弹确认框）
async function deleteTask(taskId) {
    try {
        await apiFetch(`${API_URL}/tasks/${taskId}`, {
            method: 'DELETE'
        });
        loadTasks();
    } catch (error) {
        console.error('错误:', error);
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
