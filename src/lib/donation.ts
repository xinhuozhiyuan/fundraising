export type LegacyDonation = {
  donorName: string
  amount: number
  year: number
}

export type FeedItem = {
  id: string
  maskedName: string
  amount: number
  isLegacy: boolean
  createdAt: string
}

export const legacyDonations: LegacyDonation[] = [
  { donorName: '蔡佳仪', amount: 100, year: 2025 },
  { donorName: '范傲', amount: 500, year: 2025 },
  { donorName: '范俊杰', amount: 100, year: 2025 },
  { donorName: '李贤杰', amount: 200, year: 2025 },
  { donorName: '刘超凡', amount: 1000, year: 2025 },
  { donorName: '刘红波', amount: 50, year: 2025 },
  { donorName: '宋京泽', amount: 50, year: 2025 },
  { donorName: '覃步云', amount: 10, year: 2025 },
  { donorName: '汤爽', amount: 50, year: 2025 },
  { donorName: '王府国', amount: 500, year: 2025 },
  { donorName: '徐广兰', amount: 25, year: 2025 },
  { donorName: '杨云翔', amount: 400, year: 2025 },
  { donorName: 'XX宇', amount: 50, year: 2025 },
]

export function maskName(name: string): string {
  const cleaned = name.trim()
  if (!cleaned) return '匿名善意人士'
  if (cleaned.includes('XX')) return cleaned
  if (cleaned.length <= 2) return `${cleaned[0]}*`
  return `${cleaned[0]}**`
}

export function formatAmount(value: number): string {
  return new Intl.NumberFormat('zh-CN', {
    style: 'currency',
    currency: 'CNY',
    maximumFractionDigits: 2,
  }).format(value)
}

export function feedLine(item: FeedItem): string {
  if (item.isLegacy) {
    return `感谢去年${item.maskedName}的捐款：${formatAmount(item.amount)}`
  }

  return `感谢今年${item.maskedName}的捐款：${formatAmount(item.amount)}`
}
