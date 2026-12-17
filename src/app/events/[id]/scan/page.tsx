'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase'
import { Participant, ScanType } from '@/types'

interface ScanResult {
  barcode: string
  name: string
  organization: string
  scan_type: ScanType
  scanned_at: string
  found: boolean
  failed?: boolean
}

export default function ScanPage() {
  const { id } = useParams<{ id: string }>()
  const [eventName, setEventName] = useState('')
  const [inputValue, setInputValue] = useState('')
  const [lastResult, setLastResult] = useState<ScanResult | null>(null)
  const [recentResults, setRecentResults] = useState<ScanResult[]>([])
  const [queueSize, setQueueSize] = useState(0)
  const [isProcessing, setIsProcessing] = useState(false)

  const inputRef = useRef<HTMLInputElement>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const queueRef = useRef<string[]>([])
  const processingRef = useRef(false)
  const participantsRef = useRef<Map<string, Participant>>(new Map())
  const supabase = createClient()

  useEffect(() => {
    supabase.from('events').select('name').eq('id', id).single().then(({ data }) => {
      if (data) setEventName(data.name)
    })
    supabase.from('participants').select('*').eq('event_id', id).then(({ data }) => {
      participantsRef.current = new Map((data || []).map((p: Participant) => [p.barcode, p]))
    })
    setTimeout(() => inputRef.current?.focus(), 100)
  }, [id])

  // 500ms마다 포커스 강제 유지
  useEffect(() => {
    const interval = setInterval(() => {
      if (document.activeElement !== inputRef.current && !document.hidden) {
        inputRef.current?.focus()
      }
    }, 500)
    return () => clearInterval(interval)
  }, [])

  const handleBlur = useCallback(() => {
    setTimeout(() => inputRef.current?.focus(), 50)
  }, [])

  // 큐에서 하나씩 꺼내 순서대로 처리
  const processQueue = useCallback(async () => {
    if (processingRef.current) return
    if (queueRef.current.length === 0) return

    processingRef.current = true
    setIsProcessing(true)

    while (queueRef.current.length > 0) {
      const barcode = queueRef.current.shift()!
      setQueueSize(queueRef.current.length)

      try {
        const cached = participantsRef.current.get(barcode)
        const [participant, { data: lastLogs }] = await Promise.all([
          cached
            ? Promise.resolve(cached)
            : supabase.from('participants').select('*').eq('event_id', id).eq('barcode', barcode).maybeSingle()
                .then(({ data }) => data as Participant | null),
          supabase.from('scan_logs').select('scan_type').eq('event_id', id).eq('barcode', barcode)
            .order('scanned_at', { ascending: false }).limit(1),
        ])
        if (participant) participantsRef.current.set(barcode, participant)

        let scan_type: ScanType = '입장'
        if (lastLogs && lastLogs.length > 0) {
          const lastType = lastLogs[0].scan_type as ScanType
          scan_type = (lastType === '입장' || lastType === '재입장') ? '퇴장' : '재입장'
        }

        const result: ScanResult = {
          barcode,
          name: participant?.name || '미등록 참가자',
          organization: participant?.organization || '',
          scan_type,
          scanned_at: new Date().toISOString(),
          found: !!participant,
        }
        setLastResult(result)
        setRecentResults(prev => [result, ...prev.slice(0, 5)])

        const { error } = await supabase.from('scan_logs').insert({ event_id: id, barcode, scan_type })
        if (error) {
          setLastResult({ ...result, failed: true })
          setRecentResults(prev => prev.filter(r => r !== result))
        }
      } catch {
        // 개별 스캔 실패 시 다음으로 진행
      }
    }

    processingRef.current = false
    setIsProcessing(false)
    setQueueSize(0)
    inputRef.current?.focus()
  }, [id])

  // 바코드를 큐에 추가하고 처리 시작
  const enqueue = useCallback((barcode: string) => {
    const trimmed = barcode.trim()
    if (!trimmed) return
    queueRef.current.push(trimmed)
    setQueueSize(queueRef.current.length)
    setInputValue('')
    processQueue()
  }, [processQueue])

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value
    setInputValue(val)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    if (val.trim()) {
      debounceRef.current = setTimeout(() => enqueue(val), 100)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      if (debounceRef.current) clearTimeout(debounceRef.current)
      enqueue(inputValue)
    }
  }

  const solid: Record<ScanType, string> = {
    '입장': 'bg-emerald-700',
    '퇴장': 'bg-rose-700',
    '재입장': 'bg-sky-700',
  }

  const tone: Record<ScanType, string> = {
    '입장': 'text-emerald-700',
    '퇴장': 'text-rose-700',
    '재입장': 'text-sky-700',
  }

  const fmtTime = (iso: string, withSec = false) =>
    new Date(iso).toLocaleTimeString('ko-KR', {
      hour: '2-digit',
      minute: '2-digit',
      ...(withSec ? { second: '2-digit' } : {}),
    })

  const busy = isProcessing || queueSize > 0
  const warn = (
    <svg viewBox="0 0 24 24" className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 3.5 2.5 20h19L12 3.5zM12 10v4.5M12 17.5v.01" />
    </svg>
  )

  return (
    <div
      className="min-h-screen bg-white [word-break:keep-all] [overflow-wrap:anywhere]"
      style={{
        backgroundImage: 'url(/scan-bg.webp)',
        backgroundSize: '100% auto',
        backgroundRepeat: 'no-repeat',
        backgroundPosition: 'top center',
      }}
    >
      <div className="max-w-7xl mx-auto px-6 pb-12" style={{ paddingTop: 'max(18vw, 150px)' }}>
        <div className="grid lg:grid-cols-[minmax(0,1fr)_26rem] gap-6 items-start">
          <div className="space-y-4">
            {/* 스캔 입력: 한 줄짜리 바 */}
            <div>
              <label
                htmlFor="scan-input"
                className="flex items-center gap-4 rounded-lg bg-white border border-ink/20 px-5 focus-within:border-art focus-within:ring-4 focus-within:ring-art/20 transition-[border-color,box-shadow] duration-200"
              >
                <span
                  className={`h-3 w-3 shrink-0 rounded-full transition-colors duration-150 ${busy ? 'bg-amber-500' : 'bg-art'}`}
                  aria-hidden
                />
                <input
                  id="scan-input"
                  ref={inputRef}
                  type="text"
                  value={inputValue}
                  onChange={handleChange}
                  onKeyDown={handleKeyDown}
                  onBlur={handleBlur}
                  className="min-w-0 flex-1 bg-transparent py-5 text-3xl font-mono tabular-nums text-ink placeholder:text-slate-400 focus:outline-none"
                  placeholder="스캔 대기 중"
                  autoComplete="off"
                />
                {busy && (
                  <span className="shrink-0 font-mono text-base text-amber-700 tabular-nums">
                    {queueSize > 0 ? `대기 ${queueSize}` : '처리 중'}
                  </span>
                )}
              </label>
              <p className="mt-2 px-1 text-sm text-ink/70">USB 스캐너로 스캔하면 입장, 퇴장, 재입장이 자동으로 처리됩니다.</p>
            </div>

            {/* 마지막 스캔 결과: 면 전체가 상태색 */}
            {lastResult ? (
              <section
                key={`${lastResult.barcode}-${lastResult.scanned_at}`}
                aria-live="polite"
                className={`scan-in flex min-h-[22rem] flex-col justify-between rounded-lg p-8 sm:p-10 ${
                  !lastResult.found ? 'bg-amber-400 text-ink' : `${solid[lastResult.scan_type]} text-white`
                }`}
              >
                <div className="flex items-baseline justify-between gap-4">
                  <span className="text-4xl font-bold">{!lastResult.found ? '명단 없음' : lastResult.scan_type}</span>
                  <span className="font-mono text-xl tabular-nums opacity-90">{fmtTime(lastResult.scanned_at, true)}</span>
                </div>
                <div className="py-8">
                  <div className="text-6xl xl:text-8xl font-bold leading-[1.05] tracking-[-0.02em] [text-wrap:balance]">
                    {lastResult.name}
                  </div>
                  {lastResult.organization && <div className="mt-4 text-2xl opacity-90">{lastResult.organization}</div>}
                </div>
                <div className="flex items-center justify-between gap-4 border-t border-current/30 pt-4 text-lg">
                  <span className="font-mono tabular-nums">{lastResult.barcode}</span>
                  {lastResult.failed && (
                    <span className="inline-flex items-center gap-2 font-bold">{warn}저장 실패, 다시 스캔해 주세요</span>
                  )}
                  {!lastResult.found && !lastResult.failed && (
                    <span className="inline-flex items-center gap-2 font-bold">{warn}명단에 없는 코드입니다</span>
                  )}
                </div>
              </section>
            ) : (
              <section className="flex min-h-[22rem] flex-col justify-center rounded-lg border border-ink/15 bg-white/90 p-8 sm:p-10">
                <div className="text-4xl font-bold text-ink">스캔을 기다리고 있습니다</div>
                <p className="mt-3 text-lg text-ink/70">스캔하면 이름과 소속이 이 자리에 크게 표시됩니다.</p>
              </section>
            )}
          </div>

          {/* 최근 스캔: 줄 맞춘 목록 */}
          <aside className="rounded-lg border border-ink/15 bg-white/95">
            <div className="flex items-baseline justify-between border-b border-ink/15 px-5 py-3">
              <h2 className="text-lg font-bold text-ink">최근 스캔</h2>
              <span className="font-mono text-sm tabular-nums text-ink/70">{recentResults.length}</span>
            </div>
            {recentResults.length === 0 ? (
              <div className="px-5 py-10 text-base text-ink/60">아직 스캔 기록이 없습니다</div>
            ) : (
              <ul>
                {recentResults.map((r, i) => (
                  <li
                    key={`${r.barcode}-${r.scanned_at}-${i}`}
                    className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-3 border-b border-ink/10 px-5 py-3 last:border-b-0"
                  >
                    <span className={`text-base font-bold ${tone[r.scan_type]}`}>{r.scan_type}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-xl font-bold text-ink">{r.name}</span>
                      {r.organization && <span className="block truncate text-sm text-ink/70">{r.organization}</span>}
                    </span>
                    <span className="font-mono text-sm tabular-nums text-ink/70">{fmtTime(r.scanned_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>

        <div className="mt-8">
          <Link
            href={`/events/${id}`}
            className="inline-flex items-center rounded-lg bg-white/90 px-4 py-2 text-sm font-bold text-ink hover:bg-white transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-art"
          >
            ← 대시보드{eventName ? ` · ${eventName}` : ''}
          </Link>
        </div>
      </div>
    </div>
  )
}
