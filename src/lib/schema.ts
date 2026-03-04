import { z } from 'zod'

export const donationInputSchema = z.object({
  donorName: z.string().trim().min(1, '请填写姓名').max(30, '姓名长度不能超过30个字符'),
  amount: z
    .number({ error: '请填写捐款金额' })
    .min(0.01, '捐款金额需大于0')
    .max(200000, '单次捐款金额过大，请联系管理员'),
  isAnonymous: z.boolean(),
  phone: z
    .string()
    .trim()
    .regex(/^$|^1\d{10}$/, '手机号格式不正确')
    .optional()
    .default(''),
  email: z
    .string()
    .trim()
    .regex(/^$|^[^\s@]+@[^\s@]+\.[^\s@]+$/, '邮箱格式不正确')
    .optional()
    .default(''),
  region: z.string().trim().max(40, '地区长度不能超过40个字符').optional().default(''),
  addressDetail: z
    .string()
    .trim()
    .max(120, '详细地址不能超过120个字符')
    .optional()
    .default(''),
  note: z.string().trim().max(200, '备注不能超过200个字符').optional().default(''),
})

export type DonationInput = z.infer<typeof donationInputSchema>
