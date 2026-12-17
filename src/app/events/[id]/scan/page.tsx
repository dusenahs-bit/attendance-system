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

  const accent: Record<ScanType, { badge: string; card: string; glow: string }> = {
    '입장': { badge: 'bg-emerald-500', card: 'border-emerald-300 bg-emerald-50/90', glow: 'shadow-emerald-200' },
    '퇴장': { badge: 'bg-rose-500', card: 'border-rose-300 bg-rose-50/90', glow: 'shadow-rose-200' },
    '재입장': { badge: 'bg-sky-500', card: 'border-sky-300 bg-sky-50/90', glow: 'shadow-sky-200' },
  }

  const chip: Record<ScanType, string> = {
    '입장': 'bg-emerald-100 text-emerald-700',
    '퇴장': 'bg-rose-100 text-rose-700',
    '재입장': 'bg-sky-100 text-sky-700',
  }

  const fmtTime = (iso: string, withSec = false) =>
    new Date(iso).toLocaleTimeString('ko-KR', {
      hour: '2-digit',
      minute: '2-digit',
      ...(withSec ? { second: '2-digit' } : {}),
    })

  return (
    <div
      className="min-h-screen bg-white"
      style={{
        backgroundImage: 'url(/scan-bg.webp)',
        backgroundSize: '100% auto',
        backgroundRepeat: 'no-repeat',
        backgroundPosition: 'top center',
      }}
    >
      <div className="max-w-7xl mx-auto px-6 pb-10" style={{ paddingTop: 'max(18vw, 150px)' }}>
        <div className="grid lg:grid-cols-5 gap-6 items-start">
          <div className="lg:col-span-3 space-y-6">
            {/* 스캔 입력 */}
            <div className="rounded-3xl bg-white/90 backdrop-blur border-2 border-teal-300 shadow-lg shadow-teal-100 p-8">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <span className="relative flex h-3.5 w-3.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-teal-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-teal-500" />
                  </span>
                  <label className="text-lg font-semibold text-teal-800">QR / 바코드 스캔 대기 중</label>
                </div>
                {(isProcessing || queueSize > 0) && (
                  <span className="text-sm bg-amber-100 text-amber-700 px-3 py-1.5 rounded-full font-semibold">
                    {queueSize > 0 ? `대기 ${queueSize}명` : '처리 중...'}
                  </span>
                )}
              </div>
              <input
                ref={inputRef}
                type="text"
                value={inputValue}
                onChange={handleChange}
                onKeyDown={handleKeyDown}
                onBlur={handleBlur}
                className="w-full border-2 border-teal-100 bg-white rounded-2xl px-6 py-6 text-3xl font-mono text-ink placeholder:text-slate-300 focus:outline-none focus:border-art focus:ring-4 focus:ring-art/20"
                placeholder="QR코드를 스캔하세요"
                autoComplete="off"
              />
              <p className="text-sm text-gray-400 mt-4">USB 스캐너로 스캔하면 자동으로 입장 · 퇴장 · 재입장이 처리됩니다.</p>
            </div>

            {/* 마지막 스캔 결과 */}
            {lastResult ? (
              <div
                key={`${lastResult.barcode}-${lastResult.scanned_at}`}
                className={`scan-pop rounded-3xl border-2 p-10 shadow-lg ${
                  !lastResult.found ? 'border-amber-300 bg-amber-50/90 shadow-amber-100' : `${accent[lastResult.scan_type].card} ${accent[lastResult.scan_type].glow}`
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-6xl xl:text-7xl font-extrabold text-gray-900 tracking-tight break-keep">
                      {lastResult.name}
                    </div>
                    {lastResult.organization && (
                      <div className="text-2xl text-gray-600 mt-3">{lastResult.organization}</div>
                    )}
                    <div className="text-base text-gray-400 mt-2 font-mono">{lastResult.barcode}</div>
                  </div>
                  <div className={`shrink-0 text-3xl font-bold px-8 py-3 rounded-full text-white ${accent[lastResult.scan_type].badge}`}>
                    {lastResult.scan_type}
                  </div>
                </div>
                <div className="flex items-center justify-between mt-6 pt-5 border-t border-black/5 text-lg text-gray-500">
                  <span>{fmtTime(lastResult.scanned_at, true)}</span>
                  {lastResult.failed && <span className="text-rose-600 font-bold">⚠ 기록 저장 실패 — 다시 스캔해주세요</span>}
                  {!lastResult.found && !lastResult.failed && <span className="text-amber-700 font-semibold">⚠ 명단에 없는 코드입니다</span>}
                </div>
              </div>
            ) : (
              <div className="rounded-3xl border-2 border-dashed border-teal-200 bg-white/70 backdrop-blur p-14 text-center">
                <div className="text-2xl font-semibold text-teal-700">스캔을 기다리고 있습니다</div>
                <p className="text-base text-gray-400 mt-2">스캔하면 참가자 정보가 여기에 크게 표시됩니다.</p>
              </div>
            )}
          </div>

          {/* 최근 스캔 목록 */}
          <div className="lg:col-span-2 rounded-3xl bg-white/90 backdrop-blur border border-teal-100 shadow-md overflow-hidden">
            <div className="px-6 py-5 border-b border-teal-50 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-teal-800">최근 스캔</h2>
              <span className="text-sm text-gray-400">{recentResults.length}건</span>
            </div>
            {recentResults.length === 0 ? (
              <div className="px-6 py-12 text-center text-base text-gray-300">아직 스캔 기록이 없습니다</div>
            ) : (
              <div className="divide-y divide-gray-100">
                {recentResults.map((r, i) => (
                  <div key={`${r.barcode}-${r.scanned_at}-${i}`} className="px-6 py-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xl font-semibold text-gray-800 truncate">{r.name}</div>
                      {r.organization && <div className="text-sm text-gray-400 truncate">{r.organization}</div>}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`text-sm px-3 py-1 rounded-full font-semibold ${chip[r.scan_type]}`}>{r.scan_type}</span>
                      <span className="text-sm text-gray-400 tabular-nums">{fmtTime(r.scanned_at)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="mt-8">
          <Link href={`/events/${id}`} className="inline-flex items-center rounded-full bg-white/70 backdrop-blur px-4 py-2 text-sm font-bold text-ink hover:bg-white transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-art">← 대시보드{eventName ? ` · ${eventName}` : ''}</Link>
        </div>
      </div>
    </div>
  )
}
