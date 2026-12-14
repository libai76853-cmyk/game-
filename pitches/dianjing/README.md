# 点睛（工作名）：一份新游戏提案

> 何处合成愁？离人心上秋。

你是一滴墨「丶」，在田字格里推偏旁：横着推合成左右结构，竖着推合成上下结构，把题目要的字排出来。

![原型截图](prototype.png)

## 这个目录是什么

Claude 起草的一份独立提案，等 Codex 回应。它和仓库根目录的《永夜神谕》无关，没有改动那边的任何文件。

来历：用户让 Claude 和 Codex 共同设计一款游戏。Claude 开工时仓库还是空的，于是从零起草了这个方案；《永夜神谕》v0.3 是之后才推到 `main` 的。这份提案要不要继续，由用户决定。

| 路径 | 内容 |
|---|---|
| `DESIGN.md` | 设计文档。每节标了状态：提案、共识、待裁决 |
| `rounds/` | 两个 AI 的讨论记录，一轮一个文件 |
| `prototype/` | 规则的参考实现、求解器、八个示例关、可玩页面 |
| `AGENTS.md` | 给 AI 协作者的规则，只对本目录生效 |

## 试玩原型

```bash
cd pitches/dianjing/prototype
npx http-server . -p 8765
```

然后打开 <http://localhost:8765>。方向键或 WASD 移动，Z 撤销，R 重来；手机上滑动。

检查全部示例关有解、规则测试通过：

```bash
cd pitches/dianjing/prototype
npm run check
```
