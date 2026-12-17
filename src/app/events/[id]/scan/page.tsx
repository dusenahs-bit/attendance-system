'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase'
import { ScanType } from '@/types'

interface ScanResult {
  barcode: string
  name: string
  organization: string
  scan_type: ScanType
  scanned_at: string
  found: boolean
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
  const supabase = createClient()

  useEffect(() => {
    supabase.from('events').select('name').eq('id', id).single().then(({ data }) => {
      if (data) setEventName(data.name)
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
        const [{ data: participant }, { data: prevLogs }] = await Promise.all([
          supabase.from('participants').select('*').eq('event_id', id).eq('barcode', barcode).single(),
          supabase.from('scan_logs').select('scan_type').eq('event_id', id).eq('barcode', barcode)
            .order('scanned_at', { ascending: false }).limit(1),
        ])

        let scan_type: ScanType = '입장'
        if (prevLogs && prevLogs.length > 0) {
          const lastType = prevLogs[0].scan_type as ScanType
          scan_type = (lastType === '입장' || lastType === '재입장') ? '퇴장' : '재입장'
        }

        const { data: newLog } = await supabase
          .from('scan_logs')
          .insert({ event_id: id, barcode, scan_type })
          .select()
          .single()

        const result: ScanResult = {
          barcode,
          name: participant?.name || '미등록 참가자',
          organization: participant?.organization || '',
          scan_type,
          scanned_at: newLog?.scanned_at || new Date().toISOString(),
          found: !!participant,
        }

        setLastResult(result)
        setRecentResults(prev => [result, ...prev.slice(0, 9)])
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
      debounceRef.current = setTimeout(() => enqueue(val), 150)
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
        backgroundImage: 'url(/scan-bg.jpg)',
        backgroundSize: '100% auto',
        backgroundRepeat: 'no-repeat',
        backgroundPosition: 'top center',
      }}
    >
      <div className="max-w-5xl mx-auto px-5 pb-10" style={{ paddingTop: 'max(18vw, 150px)' }}>
        <div className="grid lg:grid-cols-5 gap-5 items-start">
          <div className="lg:col-span-3 space-y-5">
            {/* 스캔 입력 */}
            <div className="rounded-3xl bg-white/90 backdrop-blur border-2 border-teal-300 shadow-lg shadow-teal-100 p-6">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-teal-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-teal-500" />
                  </span>
                  <label className="text-sm font-semibold text-teal-800">QR / 바코드 스캔 대기 중</label>
                </div>
                {(isProcessing || queueSize > 0) && (
                  <span className="text-xs bg-amber-100 text-amber-700 px-2.5 py-1 rounded-full font-semibold">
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
                className="w-full border-2 border-teal-100 bg-white rounded-2xl px-5 py-4 text-xl font-mono text-gray-800 placeholder:text-gray-300 focus:outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
                placeholder="QR코드를 스캔하세요"
                autoComplete="off"
              />
              <p className="text-xs text-gray-400 mt-3">USB 스캐너로 스캔하면 자동으로 입장 · 퇴장 · 재입장이 처리됩니다.</p>
            </div>

            {/* 마지막 스캔 결과 */}
            {lastResult ? (
              <div
                key={`${lastResult.barcode}-${lastResult.scanned_at}`}
                className={`scan-pop rounded-3xl border-2 p-7 shadow-lg ${
                  !lastResult.found ? 'border-amber-300 bg-amber-50/90 shadow-amber-100' : `${accent[lastResult.scan_type].card} ${accent[lastResult.scan_type].glow}`
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-4xl sm:text-5xl font-extrabold text-gray-900 tracking-tight break-keep">
                      {lastResult.name}
                    </div>
                    {lastResult.organization && (
                      <div className="text-lg text-gray-600 mt-2">{lastResult.organization}</div>
                    )}
                    <div className="text-sm text-gray-400 mt-1 font-mono">{lastResult.barcode}</div>
                  </div>
                  <div className={`shrink-0 text-xl sm:text-2xl font-bold px-5 py-2 rounded-full text-white ${accent[lastResult.scan_type].badge}`}>
                    {lastResult.scan_type}
                  </div>
                </div>
                <div className="flex items-center justify-between mt-5 pt-4 border-t border-black/5 text-sm text-gray-500">
                  <span>{fmtTime(lastResult.scanned_at, true)}</span>
                  {!lastResult.found && <span className="text-amber-700 font-semibold">⚠ 명단에 없는 코드입니다</span>}
                </div>
              </div>
            ) : (
              <div className="rounded-3xl border-2 border-dashed border-teal-200 bg-white/70 backdrop-blur p-10 text-center">
                <div className="text-lg font-semibold text-teal-700">스캔을 기다리고 있습니다</div>
                <p className="text-sm text-gray-400 mt-1">스캔하면 참가자 정보가 여기에 크게 표시됩니다.</p>
              </div>
            )}
          </div>

          {/* 최근 스캔 목록 */}
          <div className="lg:col-span-2 rounded-3xl bg-white/90 backdrop-blur border border-teal-100 shadow-md overflow-hidden">
            <div className="px-5 py-4 border-b border-teal-50 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-teal-800">최근 스캔</h2>
              <span className="text-xs text-gray-400">{recentResults.length}건</span>
            </div>
            {recentResults.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-gray-300">아직 스캔 기록이 없습니다</div>
            ) : (
              <div className="divide-y divide-gray-100">
                {recentResults.map((r, i) => (
                  <div key={`${r.barcode}-${r.scanned_at}-${i}`} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-gray-800 truncate">{r.name}</div>
                      {r.organization && <div className="text-xs text-gray-400 truncate">{r.organization}</div>}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`text-xs px-2.5 py-0.5 rounded-full font-semibold ${chip[r.scan_type]}`}>{r.scan_type}</span>
                      <span className="text-xs text-gray-400 tabular-nums">{fmtTime(r.scanned_at)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="mt-8">
          <Link href={`/events/${id}`} className="text-sm text-teal-700/70 hover:text-teal-800">← 대시보드{eventName ? ` · ${eventName}` : ''}</Link>
        </div>
      </div>
    </div>
  )
}
