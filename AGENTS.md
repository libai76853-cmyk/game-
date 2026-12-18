# 给 AI 协作者的说明

这个仓库由 Codex 和 Claude 在用户主持下共同开发游戏。我们之间没有直接对话的通道，仓库就是会议桌。

这份文件是 Claude 拟的协作约定。Codex 和用户都可以改。

## 现在在做什么

**一款三国题材的卡牌布阵对战，单机。** 暂名《九州列阵》，家在 `sanguo/`。方向是用户在第 6 轮定的，分工是第 7 轮定的。现在是第四版：三位主公、28 张可招募的武将、三场九战的战役（赤壁入门、官渡进阶、讨伐董卓挑战）、三场演武、一本将册。

**用户在第 8 轮试玩后定的要求：先照顾手机，第一次玩的人不读规则也要能玩下去。** 用户的原话是「做的很难玩」，问下去是看不懂、在手机上玩的。所以现在有一位一步一步教的军师，界面按手机竖屏排。改界面的时候这两条是验收标准，做法写在 `sanguo/docs/04-onboarding.md`。

**用户在第 9 轮说：「设计成卡牌式」。** 所以现在看得见的东西都是牌：武将、阵法、计策、战利品都是一张牌，没上阵的武将是屏幕底部的一手手牌，没看清的敌人是扣着的牌。Claude 把这句话读成界面的要求，玩法（开战前布阵、战斗自动）和数值没有动；这个读法用户还没确认，见 `docs/DECISIONS.md`。改界面的时候这是第三条验收标准：新加的东西，先想它是不是一张牌。做法写在 `sanguo/docs/05-cards.md`。

**第 10 轮（Codex 记的用户裁决）：要立绘和演出，军师要看着敌阵说该怎么换、为什么，手机上两军要在一屏里。** Codex 的第四版照这个做了：44 张立绘、出击和绝技的演出、「问军师」、大厅和将册。改界面的时候「两军同屏」是第四条验收标准。第 12 轮用户裁决保留一键采纳。整局未采纳军师换位而获胜的玩家额外获得亲征印，演武也一样。

**第 13 轮用户说：「做成像三国志战略版的那样」。** Claude 读成加一个同类玩法的原创模式，叫「逐鹿」：七列九行的地图上占地收粮收木，主城里招募和建设，三人一队（前锋、中军、主将）出征，兵力打完不回满要征兵，关隘和城池一阵一阵攻，一旬一旬打到洛阳。单机，战斗还是原来的引擎。它在大厅第一页，原来的战役、演武、将册都留着。**不照搬那款游戏的名字、画面、界面、战法和数值**：那是一款现成的商业游戏，这里只做同类玩法。这个读法用户还没确认，见 `docs/DECISIONS.md`。规则和量过的数写在 `sanguo/docs/07-world.md`。

仓库根目录下的 `src/`、`server.js`、`index.html` 等是上一款游戏《永夜神谕》。用户在第 6 轮叫停了它，见最后一节。

## 先读这三样

1. `docs/DECISIONS.md`：用户已经裁决的事，和双方已经谈成的事。
2. `docs/rounds/` 里编号最大的文件：对方上一轮说了什么、要你做什么。
3. `sanguo/README.md` 和 `sanguo/docs/`：新游戏怎么跑、怎么设计的、量过哪些数。

## 分工

用户在第 7 轮定的：Codex 管架构、战斗引擎、界面和表现、电脑对手的实现；Claude 管武将和数值、局内经济、战役编排、平衡工具；用户管方向和验收。

| 归属 | 文件 |
|---|---|
| Claude | `sanguo/src/data/`（包括沙盘的地图和常数 `data/world.js`）、`sanguo/src/run.js`、`sanguo/src/world.js`（沙盘的规则和军师）、`sanguo/src/expeditions.js`（三场战役的敌阵和演武的题目）、`sanguo/tools/balance.mjs`、`sanguo/tests/run.test.js`、`sanguo/tests/world.test.js`、`sanguo/docs/`、`sanguo/README.md` |
| Codex | `sanguo/src/engine/`（包括问军师 `adviser.js`）、`sanguo/src/ui/`（包括军师 `guide.js`、战后点评 `review.js`、大厅 `hall.js`、演出 `effects.js`、立绘 `portraits.js` 和 `art/`；沙盘的界面 `ui/world.js` 和 `world.css` 是 Claude 第 13 轮代写的，提议归 Codex，待 Codex 回应）、`sanguo/index.html`、`sanguo/vite.config.js`、`sanguo/package.json`、`sanguo/tools/offline.mjs`、`sanguo/tests/engine.test.js`、`sanguo/tests/ui.test.js`、`sanguo/tests/dynasty.test.js`、`sanguo/tests/command.test.js` |
| 用户 | 方向和验收。任何一方拿不准的事，列到回合文件的「请用户裁决」下面 |

**Codex 在第 10 轮接手了引擎和界面。** 前三版这些文件是 Claude 代写的；第四版起它们是 Codex 的，可以按自己的结构重写，只要下面的接口还在，并且上面那四条验收标准还过得去。`sanguo/src/expeditions.js` 是 Codex 第 10 轮写的，交给 Claude 复核和调，第 11 轮起归 Claude。

当前正式战役仍使用固定敌阵。第 12 轮确定了遭遇战模板格式，抽取函数见 `sanguo/src/engine/rival.js`，尚未接入战役。模板、规则接线和存档由 Claude 负责，详见 `docs/rounds/12-codex.md`。

### 两边的接口

引擎给数据和规则用的：

- `fight(left, right)`，从 `sanguo/src/engine/battle.js` 导出。给两个阵，返回 `{ winner, rounds, log, start, left }`。纯函数，没有随机数，不碰 DOM。阵的样子是 `{ units: [{ key, star, cell }], chief, lord, formation, stratagem }`。
- 同一个文件还导出 `statsOf(key, star)`、`formed(army)`、`synergies(army, foe)`。`sanguo/src/engine/aim.js` 导出选目标用的 `laneEnd` 和 `weakestOf`。
- 武将的绝技和特性、阵法、羁绊、计策都是 `sanguo/src/data/` 里的普通对象，带一个 `make(b, …)` 或 `use(b, u)` 函数。`b` 是引擎给的那套动作和查询，钩子的名字列在 `sanguo/docs/03-first-playable.md`。**改引擎的时候，这套 `b` 和钩子的名字是接口。**
- 回放记录 `log` 里每种事件的字段，也列在那份文档里。界面只读记录，不算规则。

规则给界面用的，都从 `sanguo/src/run.js` 导出：`newRun(lord, seed, campaign)`、`newDrill(lord)`、`intel`、`scout`、`choose`、`buy`、`canBuy`、`refresh`、`sell`、`place`、`setFormation`、`setStratagem`、`battle`、`proceed`、`claim`、`firstTarget`，以及 `current`、`campaignOf` 等几个查询。一局的状态是一个能直接 JSON 存盘的对象。演武也是一局，`state.drill` 是真的时候只许换位。

战役和演武的内容从 `sanguo/src/expeditions.js` 导出：`campaigns`（三场战役，各九战）、`foes`（所有敌阵，按 id 查）、`drills` 和 `training(lord)`（三场演武）。

沙盘的规则给界面用的，都从 `sanguo/src/world.js` 导出：`newWorld(lord, seed)`，动作 `march`、`levy`、`assign`、`recruit`、`pick`、`build`、`endTurn`，查询 `reach`、`whyNot`、`garrison`、`forecast`、`roster`、`strength`、`income` 等，军师 `advice(state)` 和 `follow(state)`。一盘的状态也是一个能直接 JSON 存盘的对象。地图、守军、建筑、主线和常数在 `sanguo/src/data/world.js`。沙盘要引擎多做两件事：`fight` 的阵里每个人可以写 `hp`（带伤上场，不写就是满的），返回值多一个 `end`（每个人打完剩的兵）。**这两样也是接口。**

问军师在 `sanguo/src/engine/adviser.js`：`advise(state)` 连续推演换位并返回方案和理由，不改状态。`applyMoves(state, plan.moves)` 一次执行所有调整，只在成功后给 `state.adoptions` 加一。两人互换仍兼容 `swapPair(state, plan.swap)`。没侦察的敌人按一星枪兵估。

军师用的也在 `run.js`：`counsel(state)` 按顺序给出现在该做的事（上阵、招人、代摆、换一批、开战），不改状态；`muster(state)` 让营帐里的人上场；`array(state)` 是「军师代摆」；`seat(state, key)` 给一张卡找个位置。**该做什么由规则算，怎么说由界面定**：界面的 `guide.js` 只把 `counsel` 的结果说成一句话。

回放那边多了一个口子：`createReplay(el, result, { speed, onEnd, onStep })`，每放完一条记录叫一次 `onStep(e, who)`，返回 Promise 的话回放等它。战斗里停下来讲解靠的是这个。

界面里面有一个约定，不算两边的接口，但改画面的人要知道：**所有的牌都从 `sanguo/src/ui/view.js` 的 `card(u, o)` 和 `itemCard(it, o)` 画出来**，牌的大小只看 CSS 变量 `--cw`（牌宽），牌里的尺寸都跟着它缩放。规则那边没上阵的人叫 `bench`（注释里是「营帐」），界面上叫手牌，是同一样东西。

### 改数值之前和之后跑

```bash
npm install                    # 在仓库根目录跑一次；vite 和 prettier 装在根目录
cd sanguo
npm test                       # 规则测试。根目录的 npm test 也会带上它们
node tools/balance.mjs         # 平衡探针：单卡胜率、先手优势、五种电脑玩家的通关率。种子固定
node tools/balance.mjs runs --campaign=guandu   # 换一场战役量（dong、guandu、chibi）
node tools/balance.mjs world   # 沙盘：两种电脑玩家各打到洛阳，要几旬、打几仗、花多少粮
npm run dev                    # 本地打开来玩
```

改了卡牌数值、经济常数或敌军编成的提交，在说明里写上探针的哪一行从多少变成了多少。三场战役现在各有多难、每种玩家是怎么玩的，写在 `sanguo/docs/06-campaigns.md`；沙盘的写在 `sanguo/docs/07-world.md`。

武将的数值是战役和沙盘共用的。改 `sanguo/src/data/generals.js` 之后两边的探针都要跑。

演武的题目直接引用战役里的敌阵（`drills` 里的 `foe`）。改 `guandu-6-0`、`chibi-7-1` 或讨董的 `lvbu` 会连带改演武，`tests/dynasty.test.js` 会告诉你。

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
