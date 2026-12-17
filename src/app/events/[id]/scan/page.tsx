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

  const accent: Record<ScanType, { badge: string; card: string }> = {
    '입장': { badge: 'bg-emerald-600', card: 'border-emerald-300 bg-emerald-50' },
    '퇴장': { badge: 'bg-rose-600', card: 'border-rose-300 bg-rose-50' },
    '재입장': { badge: 'bg-sky-600', card: 'border-sky-300 bg-sky-50' },
  }

  const chip: Record<ScanType, string> = {
    '입장': 'bg-emerald-50 text-emerald-700',
    '퇴장': 'bg-rose-50 text-rose-700',
    '재입장': 'bg-sky-50 text-sky-700',
  }

  const fmtTime = (iso: string, withSec = false) =>
    new Date(iso).toLocaleTimeString('ko-KR', {
      hour: '2-digit',
      minute: '2-digit',
      ...(withSec ? { second: '2-digit' } : {}),
    })

  const panel = 'rounded-2xl bg-white/95 border border-ink/10 shadow-[0_8px_24px_-12px_rgba(6,47,51,0.18)]'
  const warn = (
    <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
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
        <div className="grid lg:grid-cols-5 gap-6 items-start">
          <div className="lg:col-span-3 space-y-6">
            {/* 스캔 입력 */}
            <div className={`${panel} p-8`}>
              <div className="flex items-center justify-between mb-4 min-h-8">
                <div className="flex items-center gap-3">
                  <span
                    className={`h-3 w-3 rounded-full transition-colors duration-200 ${isProcessing || queueSize > 0 ? 'bg-amber-500' : 'bg-art'}`}
                    aria-hidden
                  />
                  <label htmlFor="scan-input" className="text-lg font-bold text-ink">
                    스캔 대기 중
                  </label>
                </div>
                {(isProcessing || queueSize > 0) && (
                  <span className="text-sm bg-amber-50 text-amber-700 px-3 py-1 rounded-full font-bold tabular-nums">
                    {queueSize > 0 ? `대기 ${queueSize}명` : '처리 중'}
                  </span>
                )}
              </div>
              <input
                id="scan-input"
                ref={inputRef}
                type="text"
                value={inputValue}
                onChange={handleChange}
                onKeyDown={handleKeyDown}
                onBlur={handleBlur}
                className="w-full border border-slate-300 bg-white rounded-xl px-6 py-6 text-3xl font-mono tabular-nums text-ink placeholder:text-slate-300 focus:outline-none focus:border-art focus:ring-4 focus:ring-art/20 transition-[border-color,box-shadow] duration-200"
                placeholder="QR코드 또는 바코드"
                autoComplete="off"
              />
              <p className="text-sm text-slate-500 mt-4 leading-relaxed">
                USB 스캐너로 스캔하면 입장, 퇴장, 재입장이 자동으로 처리됩니다.
              </p>
            </div>

            {/* 마지막 스캔 결과 */}
            {lastResult ? (
              <div
                key={`${lastResult.barcode}-${lastResult.scanned_at}`}
                className={`scan-pop rounded-2xl border-2 p-8 shadow-[0_8px_24px_-12px_rgba(6,47,51,0.2)] ${
                  !lastResult.found ? 'border-amber-300 bg-amber-50' : accent[lastResult.scan_type].card
                }`}
              >
                <div className="flex items-start justify-between gap-6">
                  <div className="min-w-0">
                    <div className="text-6xl xl:text-7xl font-bold text-ink tracking-[-0.02em] leading-[1.1] [text-wrap:balance]">
                      {lastResult.name}
                    </div>
                    {lastResult.organization && (
                      <div className="text-2xl text-slate-600 mt-3">{lastResult.organization}</div>
                    )}
                    <div className="text-base text-slate-500 mt-2 font-mono tabular-nums">{lastResult.barcode}</div>
                  </div>
                  <div className={`shrink-0 text-3xl font-bold px-8 py-3 rounded-full text-white ${accent[lastResult.scan_type].badge}`}>
                    {lastResult.scan_type}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-4 mt-6 pt-5 border-t border-ink/10 text-lg text-slate-600">
                  <span className="tabular-nums">{fmtTime(lastResult.scanned_at, true)}</span>
                  {lastResult.failed && (
                    <span className="inline-flex items-center gap-2 text-rose-700 font-bold">{warn}저장 실패, 다시 스캔해 주세요</span>
                  )}
                  {!lastResult.found && !lastResult.failed && (
                    <span className="inline-flex items-center gap-2 text-amber-700 font-bold">{warn}명단에 없는 코드입니다</span>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white/80 p-12 text-center">
                <div className="text-2xl font-bold text-ink">스캔을 기다리고 있습니다</div>
                <p className="text-base text-slate-500 mt-2">스캔하면 참가자 정보가 여기에 크게 표시됩니다.</p>
              </div>
            )}
          </div>

          {/* 최근 스캔 목록 */}
          <div className={`lg:col-span-2 ${panel} overflow-hidden`}>
            <div className="px-6 py-4 border-b border-ink/10 flex items-center justify-between">
              <h2 className="text-lg font-bold text-ink">최근 스캔</h2>
              <span className="text-sm text-slate-500 tabular-nums">{recentResults.length}건</span>
            </div>
            {recentResults.length === 0 ? (
              <div className="px-6 py-12 text-center text-base text-slate-400">아직 스캔 기록이 없습니다</div>
            ) : (
              <div className="divide-y divide-ink/10">
                {recentResults.map((r, i) => (
                  <div key={`${r.barcode}-${r.scanned_at}-${i}`} className="px-6 py-4 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-xl font-bold text-ink truncate">{r.name}</div>
                      {r.organization && <div className="text-sm text-slate-500 truncate">{r.organization}</div>}
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className={`text-sm px-3 py-1 rounded-full font-bold ${chip[r.scan_type]}`}>{r.scan_type}</span>
                      <span className="text-sm text-slate-500 tabular-nums">{fmtTime(r.scanned_at)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="mt-8">
          <Link
            href={`/events/${id}`}
            className="inline-flex items-center rounded-full bg-white/80 px-4 py-2 text-sm font-bold text-ink hover:bg-white transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-art"
          >
            ← 대시보드{eventName ? ` · ${eventName}` : ''}
          </Link>
        </div>
      </div>
    </div>
  )
}
