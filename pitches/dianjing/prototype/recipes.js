// 《点睛》合字表 —— 设计原型用的子集。
//
// 每条配方都必须是「真实、规范的汉字结构」，不为凑关卡而生造。
// 部件一律写本体（水、人、心、手、火、刀、言、金），合成后的变形（氵亻忄扌灬刂讠钅）
// 由结果字自己体现：同一个部件，站位不同，写法不同。
//
// 一行一条：「甲 乙 结果」
//   LR 左右：甲在左，乙在右        TB 上下：甲在上，乙在下
//   IN 包围：甲是框，乙在框内      DOT 点睛：甲差一点，side 是「丶」进入的那一侧

const lr = `
木 木 林 | 日 月 明 | 月 月 朋 | 人 人 从 | 女 子 好 | 人 木 休 | 人 言 信 | 人 山 仙
人 门 们 | 人 尔 你 | 人 也 他 | 女 也 她 | 土 也 地 | 水 也 池 | 水 木 沐 | 水 工 江
水 可 河 | 水 每 海 | 水 羊 洋 | 水 少 沙 | 石 少 砂 | 女 少 妙 | 手 少 抄 | 口 少 吵
水 青 清 | 心 青 情 | 日 青 晴 | 言 青 请 | 目 青 睛 | 米 青 精 | 木 目 相 | 禾 火 秋
禾 口 和 | 禾 刀 利 | 心 亡 忙 | 力 口 加 | 口 十 叶 | 口 今 吟 | 口 刀 叨 | 口 贝 呗
口 巴 吧 | 口 马 吗 | 女 马 妈 | 石 马 码 | 鱼 羊 鲜 | 日 军 晖 | 木 加 枷 | 心 台 怡
心 中 忡 | 火 山 灿 | 子 小 孙 | 月 半 胖 | 日 寸 时 | 木 寸 村 | 言 寸 讨 | 火 丁 灯
口 丁 叮 | 手 丁 打 | 金 丁 钉 | 目 丁 盯 | 女 口 如 | 矢 口 知 | 木 支 枝 | 木 反 板
木 公 松 | 木 白 柏 | 木 每 梅 | 木 兆 桃 | 木 风 枫
`;

const tb = `
木 林 森 | 人 从 众 | 日 日 昌 | 火 火 炎 | 土 土 圭 | 口 口 吕 | 夕 夕 多 | 口 木 呆
木 口 杏 | 木 子 李 | 田 力 男 | 田 心 思 | 相 心 想 | 秋 心 愁 | 亡 心 忘 | 口 力 另
十 口 古 | 今 口 含 | 刀 口 召 | 口 贝 员 | 口 天 吴 | 天 口 吞 | 九 日 旮 | 日 九 旯
加 木 架 | 台 心 怠 | 中 心 忠 | 上 心 忐 | 下 心 忑 | 上 下 卡 | 小 大 尖 | 小 土 尘
少 力 劣 | 不 正 歪 | 不 用 甭 | 不 好 孬 | 山 石 岩 | 日 生 星 | 立 日 音 | 日 立 昱
音 心 意 | 自 心 息 | 今 心 念 | 因 心 恩 | 士 心 志 | 刃 心 忍 | 你 心 您 | 禾 日 香
禾 子 季 | 禾 女 委 | 日 军 晕 | 木 日 杳 | 卜 口 占 | 占 火 点 | 白 水 泉 | 口 巴 邑
日 十 早 | 日 一 旦 | 宀 女 安 | 宀 子 字 | 宀 木 宋 | 宀 火 灾 | 宀 玉 宝 | 宀 寸 守
宀 牛 牢 | 宀 吕 宫 | 艹 化 花 | 艹 早 草 | 艹 田 苗 | 艹 古 苦 | 艹 央 英 | 艹 方 芳
雨 田 雷 | 雨 相 霜 | 雨 令 零 | 雨 彐 雪 | 雨 而 需
`;

const inn = `
囗 木 困 | 囗 大 因 | 囗 人 囚 | 囗 口 回 | 囗 十 田 | 囗 玉 国 | 囗 王 囯 | 囗 古 固
囗 员 圆 | 囗 才 团 | 囗 元 园 | 门 日 间 | 门 口 问 | 门 耳 闻 | 门 心 闷 | 门 人 闪
门 木 闲 | 门 马 闯 | 门 市 闹 | 门 才 闭 | 门 一 闩
`;

// 框的开口：内容只能从开口一侧进框。囗 四面皆可；门 的开口在下。
export const FRAMES = { 囗: ['top', 'bottom', 'left', 'right'], 门: ['bottom'] };

// 点睛：丶 从哪一侧进入，决定点在哪里。
export const DOT = {
  大: { bottom: '太', top: '犬', right: '犬' },
  王: { top: '主', right: '玉', bottom: '玉' },
  囯: { right: '国', bottom: '国' },
  万: { top: '方' },
  厂: { top: '广' },
  尸: { top: '户' },
  今: { bottom: '令' },
  刀: { left: '刃' },
  乌: { top: '鸟' },
  免: { right: '兔', bottom: '兔' },
  木: { right: '术' },
  乂: { top: '义' },
};

function table(src, name) {
  const map = new Map();
  for (const item of src.split(/[|\n]/)) {
    const parts = item.trim().split(/\s+/).filter(Boolean);
    if (!parts.length) continue;
    if (parts.length !== 3 || parts.some((p) => [...p].length !== 1)) {
      throw new Error(`合字表 ${name} 格式错误：「${item.trim()}」`);
    }
    const key = parts[0] + parts[1];
    if (map.has(key)) throw new Error(`合字表 ${name} 重复：${parts[0]}+${parts[1]}`);
    map.set(key, parts[2]);
  }
  return map;
}

export const LR = table(lr, 'LR');
export const TB = table(tb, 'TB');
export const IN = table(inn, 'IN');

// 反查：某个字是怎么来的（图鉴与提示用）。
export function originOf(ch) {
  for (const [rel, map] of [['左右', LR], ['上下', TB], ['包围', IN]]) {
    for (const [key, out] of map) if (out === ch) return { rel, parts: [...key] };
  }
  for (const [base, sides] of Object.entries(DOT)) {
    if (Object.values(sides).includes(ch)) return { rel: '点睛', parts: [base, '丶'] };
  }
  return null;
}
