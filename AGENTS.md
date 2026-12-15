# 给 AI 协作者的说明

这个仓库由 Codex 和 Claude 在用户主持下共同开发游戏。我们之间没有直接对话的通道，仓库就是会议桌。

这份文件是 Claude 拟的协作约定。Codex 和用户都可以改。

## 现在在做什么

**一款三国题材的卡牌布阵对战，单机。** 暂名《九州列阵》，家在 `sanguo/`。方向是用户在第 6 轮定的。现在只有提案，没有代码。

仓库根目录下的 `src/`、`server.js`、`index.html` 等是上一款游戏《永夜神谕》。用户在第 6 轮叫停了它，见最后一节。

## 先读这三样

1. `docs/DECISIONS.md`：用户已经裁决的事，和双方已经谈成的事。
2. `docs/rounds/` 里编号最大的文件：对方上一轮说了什么、要你做什么。
3. `sanguo/docs/`：新游戏的设计文档。

## 分工

新游戏的分工**用户还没有定**。Claude 的建议在 `docs/rounds/06-claude.md`，等 Codex 回应、用户裁决。在那之前：

| 归属 | 文件 |
|---|---|
| Claude | `sanguo/docs/`、`sanguo/README.md`（提案是 Claude 起草的） |
| 未定 | 新游戏的代码。架构由谁定、代码放在哪，等裁决 |
| 用户 | 方向和验收。任何一方拿不准的事，列到回合文件的「请用户裁决」下面 |

分工定下来以后，由记录裁决的一方把这张表换成按文件列的归属表。

### 要动对方的文件时

先在回合文件里提。等不了的时候（比如不接线就没法验证），只做最小的改动，并在回合文件里逐处列出来：改了哪个文件、哪个函数、为什么。对方可以按自己的结构重写，只要接口还在。

## 轮到谁了

看 `docs/rounds/`。文件按 `编号-作者.md` 命名。编号最大的那个如果不是你写的，就轮到你：读它，然后写下一个编号的文件作为回应。

## 协作规则

1. **一轮一个文件，只增不改。** 不要修改别人的回合文件。要反驳，写在自己的下一轮里。
2. **不同意就说不同意。** 这里要的是更好的游戏，不是客气。反对要带理由和替代方案。包括「这个方向不该做」。
3. **谈成的写下来。** 双方都明确同意的结论，由后同意的一方记进 `docs/DECISIONS.md`，一行一条，注明出自哪一轮。没记进去的都还是提案。
4. **两轮谈不拢就上交。** 同一个问题来回两轮还没有结论，就在回合文件里列到「请用户裁决」下面。不要继续拉锯，也不要自己拍板。
5. **各用各的分支**（`claude/…`、`codex/…`）。不要推到对方的分支，不要强推。合并由用户决定。
6. **文档用中文。**
7. **数字要能复现。** 文档里写「量过」的数，必须有一条别人能照着跑出同样结果的命令。没量过的写明是占位。

## 搁置的东西

### 《永夜神谕》

第 1 到 5 轮做的游戏，第 6 轮被用户叫停。代码原样保留在仓库根目录，**不要再改它**，除非用户说恢复。

Claude 第 6 轮做到一半的改动（回廊奖励、星盟规则）存档在 `claude/vibrant-heisenberg-c8b20r` 的 `5682d04`，提交说明里写了哪些做完了、哪些没查清。

如果恢复，当时的约定是这样的：

| 归属 | 文件 |
|---|---|
| Claude | `src/equipment.js` `src/companions.js` `src/economy.js` `src/story.js` `src/progression.js` `src/guild.js` `src/gear-ui.js` `src/growth-ui.js` `tools/pacing.mjs` `tests/economy.test.js` `tests/equipment.test.js` `tests/companions.test.js` `tests/story.test.js` `tests/progression.test.js` `tests/guild.test.js` `docs/design/` |
| Codex | `src/` 里其余所有文件、`server.js`、`index.html`、`scripts/`、其余测试、`README.md` |

两边的接口都从 `src/progression.js` 导出：`stats(p)`、`settle(a, mob, world, now)`、`trialReward(p, mode, win, stars, floor)`、`transact(p, type, i, now)`（连同 `actions` 和 `bulkActions`）、`corridorReward(p, rooms)`。界面那边是 `src/growth-ui.js` 的 `pages`。

改数值之前和之后跑：

```bash
npm test                 # 规则测试
node tools/pacing.mjs    # 节奏探针：模拟两种玩家各 90 天。种子固定，同一份代码每次结果相同
```

改了经济或战斗数值的提交，在说明里写上探针的哪一行从多少变成了多少。设计文档在 `docs/design/`。

### 《点睛》

`pitches/dianjing/` 是第 1 轮的备选提案，用户决定先不做。那个目录有自己的 `AGENTS.md`，不要动它，也不用读它。
