// 军师：第一次玩的人，每一步只教一件事。
// 这里只决定「现在该说哪句话、该指着哪里、哪些东西先藏着」，不碰 DOM，也不改一局的状态。
// 教过什么记在 guide 这个对象里（界面存在 localStorage 的 jzlz.guide）：
//   level 是玩家到过的最远一战（从 0 数），seen 是已经教过的话，off 是玩家说不用教了。
import * as R from '../run.js'
import { generals } from '../data/generals.js'
import { formations } from '../data/formations.js'
import { startFormations, startStratagems } from '../data/campaign.js'

export const fresh = () => ({ level: 0, seen: {}, off: false })

// 一次别讲太多：一次整军最多两句要点「知道了」的话，一场仗最多停下来讲四次。
// 没讲到的不算教过，留到下一仗。
export const pace = { prep: 2, battle: 4 }

// 整军界面上的东西是一样一样放出来的：第一仗只有两边的牌和「开战」。
// 提前拿到了新阵法、新计策的，对应的那一栏也提前打开。
export const open = {
  shop: (g) => g.off || g.level >= 1,
  formation: (g, run) => g.off || g.level >= 2 || run.formations.length > startFormations.length,
  stratagem: (g, run) => g.off || g.level >= 3 || run.stratagems.length > startStratagems.length,
  bonds: (g) => g.off || g.level >= 4,
}

const room = (run) => R.command(run) - R.field(run).length
const canAfford = (run) => run.shop.some((_, i) => R.canBuy(run, i))
const hidden = (run) => run.foe && R.intel(run, run.foe).units.some((u) => !u.known)

// 每条话：在哪个界面说（where）、什么时候说（when）、说什么（text）、指着哪里（target）。
// until：玩家做了这个动作就算学会了，不用点「知道了」。没有 until 的，要点「知道了」才往下。
// 同一个界面上排在前面的先说。
const lessons = [
  {
    id: 'intel',
    where: 'intel',
    when: (run) => R.current(run).options.length > 1,
    text: () => '前面有两路敌人，挑一路打。点红色的「打这路」。',
    target: 'choose',
    until: 'choose',
  },
  {
    id: 'gate',
    where: 'intel',
    when: (run) => R.current(run).options.length === 1,
    text: () => '这是关隘，只有一路。必须打赢才能往前走，输了可以重打。',
  },
  {
    id: 'peek',
    where: 'intel',
    when: (run) => run.battle >= 1,
    text: () => '点一张敌人的牌，可以看他是谁、怎么打。',
  },
  {
    id: 'prep',
    where: 'prep',
    when: (run, g) => !open.shop(g, run),
    text: () => '上面是敌人的牌，下面是你的牌。仗是自动打的，先看一场：点「开战」。',
    target: 'fight',
    until: 'fight',
  },
  {
    id: 'field',
    where: 'prep',
    when: (run, g) => open.shop(g, run) && room(run) > 0 && R.bench(run).length > 0,
    text: (run) =>
      `${generals[R.bench(run)[0].key].name}还在你的手牌里，这一仗还能再上 ${room(run)} 人。点「让他上阵」。`,
    act: 'fill',
    label: '让他上阵',
    until: 'fill',
  },
  {
    id: 'shop',
    where: 'prep',
    when: (run, g) => open.shop(g, run) && canAfford(run),
    text: (run) =>
      room(run) > 0
        ? `这一仗能上 ${R.command(run)} 人，你只有 ${R.field(run).length} 人。点下面的一张牌，再点「招募」。`
        : '军粮可以招人：点下面的一张牌，再点「招募」。',
    target: 'shop',
    until: 'buy',
  },
  {
    id: 'bench',
    where: 'prep',
    when: (run, g) => open.shop(g, run) && R.bench(run).length > 0 && room(run) <= 0,
    text: () => '阵上满了，新来的牌留在手里。要换人：点手里的牌，再点阵上的一张。',
    target: 'bench',
    now: true,
  },
  {
    id: 'formation',
    where: 'prep',
    when: (run, g) => open.formation(g, run) && !!run.formation,
    text: (run) =>
      `金框是「${formations[run.formation].name}阵」：金框里都站着人，阵就成了，全军变强。`,
    target: 'shape',
  },
  {
    id: 'move',
    where: 'prep',
    when: (run, g) => open.formation(g, run),
    text: () => '换位置：点你的一张牌，再点一个格子。不会摆，就点「阵法」里的「军师代摆」。',
  },
  {
    id: 'stratagem',
    where: 'prep',
    when: (run, g) => open.stratagem(g, run),
    text: () => '「计策」也是牌，每仗带一张，开打以后自己发动。在下面的「计策」里换。',
    target: 'tab-stratagem',
  },
  {
    id: 'scout',
    where: 'prep',
    when: (run) => run.battle >= 3 && run.scouts > 0 && hidden(run),
    text: () => '扣着的牌是没看清的敌人。点「探马」翻开。探马用一次少一次。',
    target: 'scout',
  },
  {
    id: 'bonds',
    where: 'prep',
    when: (run, g) => open.bonds(g, run),
    text: () => '同一国的人一起上阵有加成。看下面的「羁绊」。',
    target: 'tab-bonds',
  },
  {
    id: 'aim',
    where: 'prep',
    when: (run, g) => open.shop(g, run) && run.battle >= 1,
    text: () => '点一张敌人的牌，能看到他第一下打你的谁。点你自己的牌也一样。',
  },
  {
    id: 'loot',
    where: 'loot',
    when: () => true,
    text: () => '打赢了有战利品：三张牌里挑一张。点一张看看，再点「拿这张」。拿不准就挑武将。',
    until: 'claim',
  },
]

// 现在该说的那一句。没有要教的了就返回 null。
// rest 为真：这一次整军已经听了不少了，要点「知道了」的话留到下一仗再说（now 标记的除外）。
export function lesson(run, g, where, rest = false) {
  if (g.off) return null
  const l = lessons.find(
    (x) => x.where === where && !g.seen[x.id] && x.when(run, g) && !(rest && !x.until && !x.now),
  )
  if (!l) return null
  return {
    id: l.id,
    text: l.text(run),
    target: l.target || null,
    ok: !l.until,
    act: l.act,
    label: l.label,
  }
}
// 玩家做了一个动作：把靠这个动作学会的话记成教过了。
export function did(g, act) {
  for (const l of lessons) if (l.until === act) g.seen[l.id] = 1
}

// 没有要教的时候，整军界面上的一句提醒：现在最该做的那件事。
// 该做什么是规则那边算的（R.counsel），这里只把它说成一句话；还没教到的东西先不提。
export function advice(run, g) {
  const shop = open.shop(g, run)
  for (const c of R.counsel(run)) {
    const who = c.key ? generals[c.key] : null
    const hire = who && {
      act: 'buy',
      arg: c.i,
      label: `招募${who.name} · ${who.cost} 粮`,
      target: 'shop-' + c.i,
    }
    if (c.kind === 'muster' && shop)
      return {
        text: `还能再上 ${c.room} 人，手牌里有人等着。`,
        act: 'fill',
        label: '让他们上阵',
      }
    if (c.kind === 'buy' && shop) {
      if (c.why === 'star')
        return { text: `再招一张${who.name}：两张同名的合成二星，强一大截。`, ...hire }
      if (c.why === 'room')
        return { text: `还能再上 ${c.room} 人。点下面的牌招人。`, target: 'shop' }
      return { text: `下面那张${who.name}，比你阵上的${generals[c.than].name}强。`, ...hire }
    }
    if (c.kind === 'array' && shop)
      return {
        text: open.formation(g, run)
          ? '有更好的摆法：让最强的牌上阵，站成阵。'
          : '手牌里有更强的人。让军师替你换上去。',
        act: 'array',
        label: '军师代摆',
      }
    if (c.kind === 'refresh' && shop)
      return {
        text: c.free
          ? '这一批没有想要的？可以免费换一批。'
          : `军粮还有 ${run.grain}。换一批牌，找能升星的。`,
        act: 'refresh',
        label: c.free ? '换一批（免费）' : '换一批（1 粮）',
      }
  }
  return { text: '准备好了就开战。', target: 'fight' }
}

// 战斗回放里的讲解：某种事第一次发生时停一下，说一句。e 是刚放完的那条记录，
// who(id) 给出那个人（至少有 key、side、chief）。
const aimTips = {
  spear: '<b>枪兵</b>打前头：专打一路里站在最前面的人。',
  cavalry: '<b>骑兵</b>绕后：专打一路里站在最后面的人。',
  archer: '<b>弓兵</b>不管站在哪，专挑兵力最少的人打。',
  sage: '<b>谋士</b>也打一路里最前面的人，不过伤害看的是智力。',
}
// told 是这一场已经停下来讲了几次。
export function battleTip(e, who, g, told = 0) {
  if (g.off || told >= pace.battle) return null
  const tip = (id, text, more) => (g.seen[id] ? null : { id, text, ...more })
  if (e.t === 'round' && e.n === 1)
    return tip('b-start', '仗是自动打的。每回合每个人出手一次，速度快的先动。')
  if (e.t === 'hit' && e.tag === 'attack' && e.src != null) {
    const type = generals[who(e.src).key].type
    const marks = { src: e.src, dst: e.dst }
    return (
      tip('b-' + type, aimTips[type], marks) ||
      (e.edge
        ? tip('b-edge', '看到「克」了吗？枪克骑，骑克弓，弓克枪：克制多打两成半。', marks)
        : null)
    )
  }
  if (e.t === 'act' && e.kind === 'skill')
    return tip('b-skill', '牌下面那排小菱形攒满了，就放一次<b>绝技</b>。', { src: e.id })
  if (e.t === 'die' && who(e.id).chief)
    return tip('b-chief', '带「帅」字的是主将。主将倒了，他那一边全军武力、智力少三成。', {
      dst: e.id,
    })
  return null
}
