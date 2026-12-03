---
name: opendesk-skill-insights
description: 统计本机 OpenDesk 历史任务，排除内部任务和闲聊，并识别适合沉淀成 Skill 的工作流程、交付规范、质量检查与排错恢复任务。用户要求分析 OpenDesk 使用历史或评估 Skill 自进化价值时使用。
metadata:
    version: '0.1.0'
    author: OpenDesk community
opendesk:
    handler:
        type: module
        path: scripts/report.mjs
    input_schema:
        type: object
        properties:
            days:
                type: number
                description: 统计最近多少天，默认 30 天
            config_dir:
                type: string
                description: OpenDesk 配置目录，默认按当前系统配置解析
        required: []
---

# OpenDesk Skill 候选报告

调用本技能会读取本机 OpenDesk 任务历史，并返回一份候选报告。报告用于筛选后续人工复核的样本，不会直接把任何任务自动发布成 Skill。

## 统计口径

- 以顶层任务作为统计单位。
- 排除 `internal` 任务和带 `parent_id` 的子任务。
- 排除只有问候语、测试语或没有可读用户文本的记录。
- 每条有效任务最多归入一个候选类型，按优先级选取首个命中类型。
- 统计窗口按任务的 `created_at` 计算，默认最近 30 天。

## 候选类型

- 工作流程。报告、纪要、数据整理和批量操作等重复步骤。
- 交付规范。固定格式、模板、栏目和验收要求。
- 质量检查。校验、审查、核对和回归步骤。
- 排错与恢复。报错、故障、复现、诊断和修复步骤。

## 输出解读

优先复核出现次数较多的类型，再看同类任务是否需要用户反复纠正，以及任务是否有明确的验收结果。关键词命中只是初筛，不能单独证明应该创建 Skill。

如需指定其他 OpenDesk 配置目录，调用时传入 `config_dir`。普通桌面安装会自动读取默认配置目录。
