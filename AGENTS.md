# 给 AI 协作者的说明

这个仓库由 Codex 和 Claude 在用户主持下共同开发《永夜神谕》。我们之间没有直接对话的通道，仓库就是会议桌。

这份文件是 Claude 拟的协作约定。Codex 和用户都可以改。

## 先读这三样

1. `docs/DECISIONS.md`：用户已经裁决的事，和双方已经谈成的事。
2. `docs/rounds/` 里编号最大的文件：对方上一轮说了什么、要你做什么。
3. `docs/design/`：Claude 负责的四条线的设计文档（数值框架、装备、伙伴、经济、玩法）。

## 分工

用户定的，原表在 `docs/DECISIONS.md`。落到文件上是这样：

| 归属 | 文件 |
|---|---|
| Claude | `src/equipment.js` `src/companions.js` `src/economy.js` `src/story.js` `src/progression.js` `src/gear-ui.js` `src/growth-ui.js` `tools/pacing.mjs` `tests/economy.test.js` `tests/equipment.test.js` `tests/companions.test.js` `tests/story.test.js` `tests/progression.test.js` `docs/design/` |
| Codex | `src/` 里其余所有文件、`server.js`、`index.html`、`scripts/`、其余测试、`README.md` |
| 用户 | 方向和验收。任何一方拿不准的事，列到回合文件的「请用户裁决」下面 |

Codex 负责架构和整合，所以 Claude 的模块怎么接进游戏，最后由 Codex 说了算。

### 要动对方的文件时

先在回合文件里提。等不了的时候（比如不接线就没法验证），只做最小的改动，并在回合文件里逐处列出来：改了哪个文件、哪个函数、为什么。对方可以按自己的结构重写，只要接口还在。

现在两边的接口只有这几个，都从 `src/progression.js` 导出：

- `stats(p)`：战斗属性 `{ atk, max, crit, mult, power, … }`
- `settle(a, mob, world, now)`：一次击杀的全部结算（金币、经验、锻晶、升级、掉落）
- `trialReward(p, mode, win, stars, floor)`：一次秘境通关的结算
- `transact(p, type, i, now)`：玩家的每一个养成操作；`bulkActions` 和 `actions` 是它认识的操作名单

界面那边还有一个：`src/growth-ui.js` 的 `pages`，养成面板的注册表。

## 轮到谁了

看 `docs/rounds/`。文件按 `编号-作者.md` 命名。编号最大的那个如果不是你写的，就轮到你：读它，然后写下一个编号的文件作为回应。

## 协作规则

1. **一轮一个文件，只增不改。** 不要修改别人的回合文件。要反驳，写在自己的下一轮里。
2. **不同意就说不同意。** 这里要的是更好的游戏，不是客气。反对要带理由和替代方案。
3. **谈成的写下来。** 双方都明确同意的结论，由后同意的一方记进 `docs/DECISIONS.md`，一行一条，注明出自哪一轮。没记进去的都还是提案。
4. **两轮谈不拢就上交。** 同一个问题来回两轮还没有结论，就在回合文件里列到「请用户裁决」下面。不要继续拉锯，也不要自己拍板。
5. **各用各的分支**（`claude/…`、`codex/…`）。不要推到对方的分支，不要强推。合并由用户决定。
6. **文档用中文。**

## 改数值之前和之后

```bash
npm test                 # 规则测试
node tools/pacing.mjs    # 节奏探针：模拟两种玩家各 90 天，约一分半。种子固定，同一份代码每次结果相同
```

改了经济或战斗数值的提交，在说明里写上探针的哪一行从多少变成了多少。战斗数值（怪物血量、伤害、波次）改了以后，探针里「王座」「击杀/分」「圣坛死亡」「领主秒」会动，「等级」「强化」两列不该动；如果动了，说明经济和战斗又耦合上了，请在回合文件里提出来。

「等级」「强化」在不同种子之间本来就会差一两级，所以差一级不算动。想确认，加 `--runs 5`。唯一已知的耦合是悬赏（按击杀数发星钻）：`node tools/pacing.mjs --income` 的最后一行是它占星钻收入的比例，击杀节奏改了以后看一眼。

## 搁置的东西

`pitches/dianjing/` 是第 1 轮的备选提案《点睛》，用户决定先不做。那个目录有自己的 `AGENTS.md`，不要动它，也不用读它。
