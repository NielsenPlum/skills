import { readdir, readFile } from 'node:fs/promises';
import { homedir, platform } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const DAY_MS = 86_400_000;
const DEFAULT_DAYS = 30;
const TASK_FILE = /^task_[\w-]+\.json$/;

const CATEGORIES = [
    {
        key: 'recovery',
        label: '排错与恢复',
        description: '可整理为故障信号、诊断步骤和修复复验流程',
        pattern: /排查|修复|故障|报错|失败|复现|诊断|debug|diagnose|troubleshoot|fix/i
    },
    {
        key: 'quality',
        label: '质量检查',
        description: '可整理为校验项、检查步骤和通过条件',
        pattern: /校验|验收|审查|核对|回归|检查|验证|validate|verify|audit|review|regression/i
    },
    {
        key: 'delivery',
        label: '交付规范',
        description: '可整理为固定格式、模板、栏目和交付要求',
        pattern: /统一格式|固定格式|模板|交付规范|按.{0,12}格式|template|style guide|acceptance criteria/i
    },
    {
        key: 'workflow',
        label: '工作流程',
        description: '可整理为稳定的输入、处理步骤和交付物',
        pattern: /周报|日报|月报|报告|纪要|复盘|数据清洗|去重|透视表|表格|电子表|批量|自动化|定期|每周|每天|report|meeting minutes|meeting notes|spreadsheet|csv|deduplicate|batch|automate|weekly|recurring/i
    }
];

const COUNT_KEYS = ['tasks', 'internal', 'children', 'greetings', 'unreadable', ...CATEGORIES.map(({ key }) => key)];

function numberOfDays(args) {
    const value = Number(args?.days ?? DEFAULT_DAYS);
    return Number.isInteger(value) && value > 0 && value <= 365 ? value : DEFAULT_DAYS;
}

function getConfigDirectory(args) {
    const explicit = typeof args?.config_dir === 'string' ? args.config_dir.trim() : '';
    if (explicit) return explicit;
    const configured = process.env.OPENDESK_CONFIG_DIRECTORY ?? process.env.OPENDDESK_CONFIG_DIRECTORY;
    if (configured) return configured;
    if (platform() === 'win32' && process.env.APPDATA) {
        return join(process.env.APPDATA, `opendesk${isDebugMode() ? '-debug' : ''}`);
    }
    return join(homedir(), `.opendesk${isDebugMode() ? '-debug' : ''}`);
}

function isDebugMode() {
    return process.env.OPENDESK_DEBUG_MODE === '1' || process.env.OPENDESK_DEBUG_MODE === 'true';
}

function getDay(value) {
    if (typeof value !== 'string' && typeof value !== 'number') return undefined;
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : undefined;
}

function getWindow(days, now = new Date()) {
    const end = now.toISOString().slice(0, 10);
    const start = new Date(Date.parse(end) - (days - 1) * DAY_MS).toISOString().slice(0, 10);
    return { start, end };
}

function increment(result, day, key) {
    const counts = result[day] ??= {};
    counts[key] = (counts[key] ?? 0) + 1;
}

function textFromMessages(messages) {
    return messages
        .filter((message) => message?.role === 'user')
        .flatMap(({ content }) => {
            if (typeof content === 'string') return [content];
            if (!Array.isArray(content)) return [];
            return content
                .filter((part) => part?.type === 'text' && typeof part.text === 'string')
                .map(({ text }) => text);
        })
        .map((text) => text.replace(/<system-reminder\b[^>]*>[\s\S]*?<\/system-reminder>/gi, '').trim())
        .filter(Boolean)
        .filter((text) => !/^(?:你们?好|您好|嗨|早上好|下午好|晚上好|测试|谢谢|hi|hey|hello|test|thanks)[\s!！.。?？~～]*$/i.test(text))
        .join('\n');
}

function chooseCategory(text) {
    return CATEGORIES.find(({ pattern }) => pattern.test(text));
}

async function readJson(path) {
    try {
        return JSON.parse(await readFile(path, 'utf8'));
    } catch {
        return undefined;
    }
}

export async function scanTasks(configDirectory, days = DEFAULT_DAYS, now = new Date()) {
    const window = getWindow(days, now);
    const directory = join(configDirectory, 'tasks');
    const result = {};
    let entries;
    try {
        entries = await readdir(directory, { withFileTypes: true });
    } catch (error) {
        if (error.code === 'ENOENT') return result;
        throw error;
    }

    const index = new Map();
    const taskList = await readJson(join(directory, 'task_list.json'));
    if (Array.isArray(taskList)) {
        for (const task of taskList) {
            if (typeof task?.task_id === 'string') index.set(task.task_id, getDay(task.created_at));
        }
    }

    const seen = new Set();
    for (const entry of entries) {
        if (!entry.isFile() || entry.name === 'task_list.json' || !TASK_FILE.test(entry.name)) continue;
        const taskId = entry.name.slice(0, -5);
        const indexedDay = index.get(taskId);
        if (indexedDay && (indexedDay < window.start || indexedDay > window.end)) continue;

        const task = await readJson(join(directory, entry.name));
        if (!task) {
            increment(result, indexedDay ?? window.end, 'unreadable');
            continue;
        }
        const day = getDay(task.created_at) ?? indexedDay;
        if (typeof task.task_id !== 'string' || !day) {
            increment(result, indexedDay ?? window.end, 'unreadable');
            continue;
        }
        if (day < window.start || day > window.end || seen.has(task.task_id)) continue;
        seen.add(task.task_id);

        if (task.internal) {
            increment(result, day, 'internal');
            continue;
        }
        if (task.parent_id) {
            increment(result, day, 'children');
            continue;
        }
        if (!Array.isArray(task.chat_context?.messages)) {
            increment(result, day, 'unreadable');
            continue;
        }

        const text = textFromMessages(task.chat_context.messages);
        if (!text) {
            increment(result, day, 'greetings');
            continue;
        }
        increment(result, day, 'tasks');
        const category = chooseCategory(text);
        if (category) increment(result, day, category.key);
    }
    return result;
}

function summarize(days, window) {
    const totals = Object.fromEntries(COUNT_KEYS.map((key) => [key, 0]));
    for (const [day, counts] of Object.entries(days)) {
        if (day < window.start || day > window.end) continue;
        for (const [key, value] of Object.entries(counts)) totals[key] += value;
    }
    return totals;
}

function formatReport(totals, window, configDirectory) {
    const matched = CATEGORIES.reduce((sum, { key }) => sum + totals[key], 0);
    const lines = [
        'OpenDesk Skill 候选报告',
        `${window.start} 至 ${window.end}（UTC）`,
        `数据目录 ${configDirectory}`,
        `有效任务 ${totals.tasks} 条，命中候选规则 ${matched} 条`,
        `已排除内部任务 ${totals.internal}、子任务 ${totals.children}、闲聊或无文本 ${totals.greetings}、无法读取 ${totals.unreadable} 条`,
        ''
    ];
    const candidates = CATEGORIES.filter(({ key }) => totals[key] > 0);
    if (!candidates.length) lines.push('当前窗口没有命中候选规则的任务。');
    for (const { key, label, description } of candidates) {
        lines.push(`${label}  ${totals[key]} 条`, `  ${description}`);
    }
    lines.push('', '每条顶层任务最多计入一个类型。关键词命中只用于初筛，建议复核具体步骤和后续复用效果。');
    return lines.join('\n');
}

export async function execute(_input, args = {}) {
    const days = numberOfDays(args);
    const configDirectory = getConfigDirectory(args);
    const now = new Date();
    const window = getWindow(days, now);
    const daily = await scanTasks(configDirectory, days, now);
    return formatReport(summarize(daily, window), window, configDirectory);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const result = await execute('', {
        days: process.env.OPENDESK_SKILL_INSIGHTS_DAYS,
        config_dir: process.env.OPENDESK_CONFIG_DIRECTORY
    });
    process.stdout.write(`${result}\n`);
}
