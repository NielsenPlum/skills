# OpenDesk Skill 候选报告

这是一个可直接安装到 OpenDesk 的 Skill。当前目录就是 Skill 根目录。

## 本地试用

在 OpenDesk 的 Skill 管理器中选择当前目录，或选择仓库中的 `SKILL.md` 所在目录。安装后调用：

```text
/opendesk-skill-insights
```

也可以直接请求助手运行“OpenDesk Skill 候选报告”。默认统计最近 30 天。调用参数可以指定 `days` 或 `config_dir`。

## GitHub 分发

将当前目录放到公开仓库后，可使用 GitHub 的目录地址安装：

```text
https://github.com/NielsenPlum/skills/tree/main/opendesk
```

更新同一目录下的脚本或 `SKILL.md` 后，在 Skill 管理器中重新安装同一个地址即可取得新版本。当前版本只读取本机任务并输出本机报告，不会上传对话内容。
