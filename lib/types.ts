export type User = {
  id: string
  login: string
  name: string | null
  avatarUrl: string | null
  isCreator: number
}
export type Asset = { id: string; width: number; height: number; mime: string }
export type Work = {
  id: string
  title: string | null
  text: string
  isPublic: number
  createdAt: string
  author: User
  thumbnail: Asset
  media: Asset[]
  sources: Asset[]
  viewerCanEdit: boolean
  label: string
  category: string
  rank: number
}
export const models = ['gpt-image-2.6-flare', 'gpt-image-2.6-sunburst'] as const
export const sizes = {
  自动: 'auto',
  '1:1': '1024x1024',
  '3:4': '960x1280',
  '4:3': '1280x960',
  '2:3': '1024x1536',
  '3:2': '1536x1024',
  '9:16': '864x1536',
  '16:9': '1536x864',
  '4:5': '1024x1280',
  '5:4': '1280x1024',
  '21:9': '2016x864',
  '1:1 · 2K': '2048x2048',
  '16:9 · 2K': '2048x1152',
  '9:16 · 2K': '1152x2048',
  '16:9 · 4K': '3840x2160',
  '9:16 · 4K': '2160x3840'
}
export const quality = { auto: '自动', low: '低', medium: '中', high: '高', xhigh: '超高', max: '最高' }
export const categories = ['全部', '动漫', '写实', '奇幻', '萌宠', '节日', '场景']
export const mediaUrl = (file: Asset) => '/media/' + file.id
