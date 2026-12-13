// Display names for untitled originals. Preserve the imported title and prompt.
const picks: [string, string, string][] = [
  ['019b3f44', '月下夜行', '动漫'],
  ['019b3bf4', '白猫与和室', '动漫'],
  ['019b3b84', '舞狮', '节日'],
  ['019b4624-d941', '紫夜祷歌', '奇幻'],
  ['019b3b97', 'Doro', '萌宠'],
  ['019b4624-a940', '夏日发球局', '动漫'],
  ['019b3d14', '云上擂台', '奇幻'],
  ['019b3b24', '街角回眸', '动漫'],
  ['019b443b', '遗迹之战', '奇幻'],
  ['019b3b1e', 'Live House', '动漫'],
  ['019b4624-d940', '夜读', '场景'],
  ['019c9d30', '新春贺岁', '节日'],
  ['019b3b21', '猫咪咖啡馆', '动漫'],
  ['019b9c97', '七彩菠萝爆炸鸡', '萌宠'],
  ['019b3c16', '金翼天使', '奇幻'],
  ['019b4c34', '早安，办公室', '场景'],
  ['019b6f67', '神殿前的战士', '写实'],
  ['019b3baa', '圣诞', '节日'],
  ['019b3b78', '牌局', '场景'],
  ['019b53bd', '壁炉旁的圣诞夜', '节日'],
  ['019b657b', '晚宴', '动漫'],
  ['019c9d35', '奇幻生物图鉴', '萌宠'],
  ['019bb2e2', '塔罗牌 · 战车', '奇幻'],
  ['019bb2ef', '塔罗牌 · 审判', '奇幻'],
  ['019b3fe3', '窗边晨光', '写实'],
  ['019b6f69', '神殿战士手办', '写实'],
  ['019b3bca', '卡车奇遇', '萌宠'],
  ['019b3ab1', '猫耳女仆', '动漫'],
  ['019ba626', '角色设定集', '动漫']
]
export function describe(oldId: string, title: string, text: string) {
  const rank = picks.findIndex(([prefix]) => oldId.startsWith(prefix))
  const category =
    picks[rank]?.[2] ??
    (/圣诞|新春|christmas/i.test(text)
      ? '节日'
      : /真实照片|实拍|摄影|写真|写实/.test(text)
        ? '写实'
        : /奇幻|魔法|塔罗|精灵/.test(text)
          ? '奇幻'
          : /场景|室内|bedroom/i.test(text)
            ? '场景'
            : '动漫')
  const fallback = text
    .replace(/^(生成一张|二次元动漫风格|二次元漫画风格|二次元动漫画风|，|近距离正上方俯瞰特写。)+/, '')
    .split(/[。\n，,]/)[0]
    .trim()
  const label =
    title || picks[rank]?.[1] || (fallback.length > 20 ? fallback.slice(0, 20) + '…' : fallback) || '无题'
  return { category, label, rank: rank < 0 ? 999 : rank }
}
