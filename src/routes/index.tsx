import { type FormEvent, useMemo, useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { env } from 'cloudflare:workers'
import {
    feedLine,
    formatAmount,
    legacyDonations,
    maskName,
    type FeedItem,
} from '~/lib/donation'
import { donationInputSchema, type DonationInput } from '~/lib/schema'

type DonationRow = {
    id: string
    masked_name: string
    amount: number
    created_at: string
}

type LegacyRow = {
    id: number
    masked_name: string
    amount: number
    year: number
}

type QaItem = {
    q: string
    a: string
}

const qaList: QaItem[] = [
    {
        q: '资金如何管理？',
        a: '1.我们将在能力范围内最大程度地使用公号、公账户接收捐赠。\n2.我们将公开募捐及资金使用情况，欢迎大家监督。',
    },
    {
        q: '如何反馈意见？',
        a: '可以在薪火志愿者协会成员群里提出，也可以联系内务部官号。',
    },
    {
        q: '如何设置匿名？',
        a: '先在表单中选择是否匿名捐赠，确认匿名后会弹出匿名设置框（捐赠人自己拟一个匿名）',
    },
]

async function ensureDatabaseReady() {
    await env.DB.prepare(
        'CREATE TABLE IF NOT EXISTS donations (id TEXT PRIMARY KEY, donor_name TEXT NOT NULL, masked_name TEXT NOT NULL, amount REAL NOT NULL CHECK (amount > 0), is_anonymous INTEGER NOT NULL DEFAULT 0, phone TEXT, email TEXT, region TEXT, address_detail TEXT, note TEXT, created_at TEXT NOT NULL)',
    ).run()

    await env.DB.prepare(
        'CREATE INDEX IF NOT EXISTS idx_donations_created_at ON donations(created_at DESC)',
    ).run()

    await env.DB.prepare(
        'CREATE TABLE IF NOT EXISTS legacy_donations (id INTEGER PRIMARY KEY AUTOINCREMENT, masked_name TEXT NOT NULL, amount REAL NOT NULL CHECK (amount > 0), year INTEGER NOT NULL DEFAULT 2025)',
    ).run()

    const countRow = await env.DB.prepare(
        'SELECT COUNT(*) AS total FROM legacy_donations',
    ).first<{ total: number }>()

    if ((countRow?.total ?? 0) > 0) return

    await Promise.all(
        legacyDonations.map((item) =>
            env.DB.prepare(
                'INSERT INTO legacy_donations (masked_name, amount, year) VALUES (?, ?, ?)',
            )
                .bind(maskName(item.donorName), item.amount, item.year)
                .run(),
        ),
    )
}

const loadHomeData = createServerFn({ method: 'GET' }).handler(async () => {
    await ensureDatabaseReady()

    const [recentResult, legacyResult, statsResult] = await Promise.all([
        env.DB.prepare(
            'SELECT id, masked_name, amount, created_at FROM donations ORDER BY datetime(created_at) DESC LIMIT 20',
        ).all<DonationRow>(),
        env.DB.prepare(
            'SELECT id, masked_name, amount, year FROM legacy_donations ORDER BY id ASC',
        ).all<LegacyRow>(),
        env.DB.prepare(
            'SELECT COUNT(*) as total_count, COALESCE(SUM(amount), 0) as total_amount FROM donations',
        ).first<{ total_count: number; total_amount: number }>(),
    ])

    const recentFeed: FeedItem[] = (recentResult.results ?? []).map((item) => ({
        id: item.id,
        maskedName: item.masked_name,
        amount: Number(item.amount),
        isLegacy: false,
        createdAt: item.created_at,
    }))

    const sourceLegacyRows = (legacyResult.results?.length
        ? legacyResult.results
        : legacyDonations.map((entry, index) => ({
            id: index + 1,
            masked_name: maskName(entry.donorName),
            amount: entry.amount,
            year: entry.year,
        }))) as LegacyRow[]

    const legacyFeed: FeedItem[] = sourceLegacyRows.map((item) => ({
        id: `legacy-${item.id}`,
        maskedName: item.masked_name,
        amount: Number(item.amount),
        isLegacy: true,
        createdAt: `${item.year}-12-31T23:59:59.000Z`,
    }))

    return {
        feed: [...recentFeed, ...legacyFeed],
        totalCount: Number(statsResult?.total_count ?? 0),
        totalAmount: Number(statsResult?.total_amount ?? 0),
        paymentCodes: {
            wechat: env.WECHAT_QR_IMAGE || '/wechat-qr.png',
            alipay: env.ALIPAY_QR_IMAGE || '/alipay-qr.jpg',
        },
    }
})

const submitDonation = createServerFn({ method: 'POST' })
    .inputValidator((input: DonationInput) => donationInputSchema.parse(input))
    .handler(async ({ data }) => {
        await ensureDatabaseReady()

        const now = new Date().toISOString()
        const id = crypto.randomUUID()
        const maskedName = data.isAnonymous ? '匿名善意人士' : maskName(data.donorName)

        await env.DB.prepare(
            'INSERT INTO donations (id, donor_name, masked_name, amount, is_anonymous, phone, email, region, address_detail, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        )
            .bind(
                id,
                data.donorName,
                maskedName,
                data.amount,
                data.isAnonymous ? 1 : 0,
                data.phone || null,
                data.email || null,
                data.region || null,
                data.addressDetail || null,
                data.note || null,
                now,
            )
            .run()

        return {
            id,
            maskedName,
            amount: data.amount,
            createdAt: now,
        }
    })

export const Route = createFileRoute('/')({
    loader: () => loadHomeData(),
    component: Home,
})

function Home() {
    const router = useRouter()
    const data = Route.useLoaderData()
  const [activePayType, setActivePayType] = useState<'wechat' | 'alipay'>('wechat')
  const [showPayModal, setShowPayModal] = useState(false)
  const [showFireworks, setShowFireworks] = useState(false)
  const [pendingDonation, setPendingDonation] = useState<DonationInput | null>(null)
  const [hasConfirmed, setHasConfirmed] = useState(false)
  const [isConfirming, setIsConfirming] = useState(false)
  const [formError, setFormError] = useState('')
    const [successLine, setSuccessLine] = useState('')
    const [formState, setFormState] = useState({
        donorName: '',
        amount: '100',
        isAnonymous: false,
        phone: '',
        email: '',
        region: '',
        addressDetail: '',
        note: '',
    })

    const feedText = useMemo(() => data.feed.map((item) => feedLine(item)), [data.feed])

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError('')
    setSuccessLine('')

    const parsedAmount = Number(formState.amount)
        const parsed = donationInputSchema.safeParse({
            donorName: formState.donorName,
            amount: parsedAmount,
            isAnonymous: formState.isAnonymous,
            phone: formState.phone,
            email: formState.email,
            region: formState.region,
            addressDetail: formState.addressDetail,
            note: formState.note,
        })

        if (!parsed.success) {
            setFormError(parsed.error.issues[0]?.message ?? '请检查表单内容')
            return
        }

    setPendingDonation(parsed.data)
    setHasConfirmed(false)
    setShowPayModal(true)
  }

  async function onConfirmDonation() {
    if (!pendingDonation) return

    setIsConfirming(true)

    try {
      const result = await submitDonation({ data: pendingDonation })
      setSuccessLine(`${result.maskedName}登记成功，捐款金额${formatAmount(result.amount)}`)
      setHasConfirmed(true)
      setPendingDonation(null)
      setShowFireworks(true)
      setTimeout(() => setShowFireworks(false), 1800)
      await router.invalidate()
    } catch {
      setFormError('提交失败，请稍后重试')
    } finally {
      setIsConfirming(false)
    }
  }

  function onCancelDonation() {
    setShowPayModal(false)
    setPendingDonation(null)
    setHasConfirmed(false)
  }

    return (
        <main className="relative mx-auto w-full max-w-5xl px-4 py-6 md:px-6">
            <img
                src="/mascot.png"
                alt=""
                aria-hidden
                className="pointer-events-none fixed right-2 top-8 z-0 w-36 opacity-10 animate-float-slow md:right-8 md:w-56"
            />

            <section className="relative z-10 rounded-2xl border border-orange-100 bg-orange-50/60 p-5 backdrop-blur">
                <span className="inline-flex rounded-full bg-orange-500 px-3 py-1 text-xs font-medium text-white">
                    薪火一次捐
                </span>
                <h1 className="mt-3 text-3xl font-semibold tracking-tight text-zinc-800">感谢每一份支持</h1>
                <p className="mt-2 max-w-3xl text-sm leading-6 text-zinc-600">
                    只需填写姓名、金额和匿名选项，登记成功后再使用微信或支付宝扫码转账。
                </p>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-orange-100 bg-white px-4 py-3">
                        <p className="text-xs text-zinc-500">今年登记笔数</p>
                        <p className="mt-1 text-xl font-semibold text-zinc-800">{data.totalCount}</p>
                    </div>
                    <div className="rounded-xl border border-orange-100 bg-white px-4 py-3">
                        <p className="text-xs text-zinc-500">今年登记金额</p>
                        <p className="mt-1 text-xl font-semibold text-zinc-800">{formatAmount(data.totalAmount)}</p>
                    </div>
                </div>
            </section>

            <section className="relative z-10 mt-4 grid gap-4 lg:grid-cols-2 lg:items-start">
                <form
                    className="min-w-0 rounded-2xl border border-orange-100 bg-white p-5 shadow-sm"
                    onSubmit={onSubmit}
                    noValidate
                >
                    <h2 className="text-xl font-semibold text-zinc-800">捐款登记</h2>

                    <div className="mt-4 space-y-4">
                        <label className="block">
                            <span className="text-sm font-medium text-zinc-700">姓名 *</span>
                            <input
                                required
                                maxLength={30}
                                autoComplete="name"
                                placeholder="请输入您的姓名"
                                value={formState.donorName}
                                onChange={(event) =>
                                    setFormState((prev) => ({ ...prev, donorName: event.target.value }))
                                }
                                className="mt-1 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-zinc-800 outline-none ring-orange-200 transition focus:bg-white focus:ring-2"
                            />
                        </label>

                        <label className="block">
                            <span className="text-sm font-medium text-zinc-700">捐款金额（元）*</span>
                            <input
                                required
                                min={0.01}
                                step={0.01}
                                type="number"
                                inputMode="decimal"
                                value={formState.amount}
                                onChange={(event) =>
                                    setFormState((prev) => ({ ...prev, amount: event.target.value }))
                                }
                                className="mt-1 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-zinc-800 outline-none ring-orange-200 transition focus:bg-white focus:ring-2"
                            />
                        </label>

                        <label className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-700">
                            <input
                                type="checkbox"
                                checked={formState.isAnonymous}
                                onChange={(event) =>
                                    setFormState((prev) => ({ ...prev, isAnonymous: event.target.checked }))
                                }
                                className="h-4 w-4 accent-orange-500"
                            />
                            是否匿名（默认不匿名）*
                        </label>

                        <details className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2">
                            <summary className="cursor-pointer text-sm font-medium text-zinc-700">
                                补充信息（全部选填）
                            </summary>

                            <div className="mt-3 space-y-3">
                                <label className="block">
                                    <span className="text-sm text-zinc-600">手机号</span>
                                    <input
                                        maxLength={11}
                                        inputMode="numeric"
                                        autoComplete="tel"
                                        value={formState.phone}
                                        onChange={(event) =>
                                            setFormState((prev) => ({ ...prev, phone: event.target.value }))
                                        }
                                        className="mt-1 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-zinc-800 outline-none ring-orange-200 transition focus:ring-2"
                                    />
                                </label>

                                <label className="block">
                                    <span className="text-sm text-zinc-600">邮箱</span>
                                    <input
                                        type="email"
                                        autoComplete="email"
                                        value={formState.email}
                                        onChange={(event) =>
                                            setFormState((prev) => ({ ...prev, email: event.target.value }))
                                        }
                                        className="mt-1 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-zinc-800 outline-none ring-orange-200 transition focus:ring-2"
                                    />
                                </label>

                                <div className="grid gap-3 sm:grid-cols-2">
                                    <label className="block">
                                        <span className="text-sm text-zinc-600">地区</span>
                                        <input
                                            placeholder="如：广东深圳"
                                            value={formState.region}
                                            onChange={(event) =>
                                                setFormState((prev) => ({ ...prev, region: event.target.value }))
                                            }
                                            className="mt-1 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-zinc-800 outline-none ring-orange-200 transition focus:ring-2"
                                        />
                                    </label>

                                    <label className="block">
                                        <span className="text-sm text-zinc-600">详细地址</span>
                                        <input
                                            placeholder="街道/楼栋（可留空）"
                                            value={formState.addressDetail}
                                            onChange={(event) =>
                                                setFormState((prev) => ({ ...prev, addressDetail: event.target.value }))
                                            }
                                            className="mt-1 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-zinc-800 outline-none ring-orange-200 transition focus:ring-2"
                                        />
                                    </label>
                                </div>

                                <label className="block">
                                    <span className="text-sm text-zinc-600">备注</span>
                                    <textarea
                                        rows={3}
                                        maxLength={200}
                                        value={formState.note}
                                        onChange={(event) =>
                                            setFormState((prev) => ({ ...prev, note: event.target.value }))
                                        }
                                        className="mt-1 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-zinc-800 outline-none ring-orange-200 transition focus:ring-2"
                                    />
                                </label>
                            </div>
                        </details>
                    </div>

                    {formError ? (
                        <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                            {formError}
                        </p>
                    ) : null}
                    {successLine ? (
                        <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
                            {successLine}
                        </p>
                    ) : null}

          <button
            className="mt-4 w-full rounded-xl bg-orange-500 px-4 py-3 text-sm font-semibold text-white transition hover:bg-orange-600 disabled:cursor-not-allowed disabled:bg-orange-300"
            type="submit"
          >
            提交登记
          </button>
                </form>

                <section className="min-w-0">
                    <article className="rounded-2xl border border-orange-100 bg-white p-5 shadow-sm">
                        <h3 className="text-lg font-semibold text-zinc-800">常见问题</h3>
                        <div className="mt-3 space-y-2">
                            {qaList.map((item) => (
                                <details key={item.q} className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2">
                                    <summary className="cursor-pointer text-sm font-medium text-zinc-700">
                                        {item.q}
                                    </summary>
                                    <p className="mt-2 whitespace-pre-line text-sm leading-6 text-zinc-600">{item.a}</p>
                                </details>
                            ))}
                        </div>
                    </article>
                </section>
            </section>

            <section className="relative z-10 mt-4">
                <article className="rounded-2xl border border-orange-100 bg-white p-5 shadow-sm">
                    <div className="flex items-center justify-between">
                        <h3 className="text-lg font-semibold text-zinc-800">薪火捐款动态</h3>
                        <span className="text-xs text-zinc-500">姓名均已脱敏</span>
                    </div>
                    <div className="mt-3 overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50">
                        <div className="ticker-track flex w-max gap-6 px-4 py-3 text-sm text-zinc-700">
                            {feedText.concat(feedText).map((line, idx) => (
                                <p key={`${line}-${idx}`} className="whitespace-nowrap">
                                    {line}
                                </p>
                            ))}
                        </div>
                    </div>
                </article>
            </section>

            {showPayModal ? (
                <div className="fixed inset-0 z-40 grid place-items-center bg-zinc-900/35 p-4" role="dialog">
                    <div className="relative w-full max-w-md rounded-2xl border border-orange-100 bg-white p-5 shadow-lg">
                        {showFireworks ? (
                            <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
                                <span className="firework firework-a" />
                                <span className="firework firework-b" />
                                <span className="firework firework-c" />
                            </div>
                        ) : null}

            <button
              onClick={onCancelDonation}
              type="button"
              className="absolute right-3 top-3 rounded-lg px-2 py-1 text-sm text-zinc-500 hover:bg-zinc-100"
            >
              关闭
            </button>

            <h3 className="text-lg font-semibold text-zinc-800">
              {hasConfirmed ? '登记成功，感谢支持' : '请确认捐款信息'}
            </h3>
            <p className="mt-1 text-sm text-zinc-600">
              {hasConfirmed
                ? '请选择支付方式扫码转账，系统不会自动扣款。'
                : '先确认捐款再写入记录。点击取消将不会写入数据库。'}
            </p>

                        <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-zinc-200 bg-zinc-50 p-1">
                            <button
                                className={`rounded-lg py-2 text-sm font-medium transition ${activePayType === 'wechat'
                                        ? 'bg-emerald-500 text-white'
                                        : 'text-zinc-600 hover:bg-white'
                                    }`}
                                onClick={() => setActivePayType('wechat')}
                                type="button"
                            >
                                微信
                            </button>
                            <button
                                className={`rounded-lg py-2 text-sm font-medium transition ${activePayType === 'alipay'
                                        ? 'bg-sky-500 text-white'
                                        : 'text-zinc-600 hover:bg-white'
                                    }`}
                                onClick={() => setActivePayType('alipay')}
                                type="button"
                            >
                                支付宝
                            </button>
                        </div>

            <img
              alt={activePayType === 'wechat' ? '微信收款码' : '支付宝收款码'}
              src={activePayType === 'wechat' ? data.paymentCodes.wechat : data.paymentCodes.alipay}
              className="mt-4 w-full rounded-xl border border-zinc-200"
            />

            {!hasConfirmed ? (
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onCancelDonation}
                  className="rounded-xl border border-zinc-200 bg-zinc-100 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-200"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={onConfirmDonation}
                  disabled={isConfirming}
                  className="rounded-xl bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600 disabled:cursor-not-allowed disabled:bg-orange-300"
                >
                  {isConfirming ? '确认中...' : '确认捐款'}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
        </main>
    )
}
