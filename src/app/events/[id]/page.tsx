'use client'

import { useEffect, useState, useCallback } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import PageHeader from '@/components/PageHeader'
import { createClient } from '@/lib/supabase'
import { Event, ScanLog, Participant } from '@/types'

interface RecentScan extends ScanLog {
  participant_name: string
  participant_org: string
}

export default function EventDashboard() {
  const { id } = useParams<{ id: string }>()
  const [event, setEvent] = useState<Event | null>(null)
  const [insideCount, setInsideCount] = useState(0)
  const [totalCount, setTotalCount] = useState(0)
  const [recentScans, setRecentScans] = useState<RecentScan[]>([])
  const supabase = createClient()

  const loadData = useCallback(async () => {
    const [eventRes, participantsRes, logsRes] = await Promise.all([
      supabase.from('events').select('*').eq('id', id).single(),
      supabase.from('participants').select('*').eq('event_id', id),
      supabase.from('scan_logs').select('*').eq('event_id', id).order('scanned_at', { ascending: false }),
    ])

    if (eventRes.data) setEvent(eventRes.data)

    const participants: Participant[] = participantsRes.data || []
    const logs: ScanLog[] = logsRes.data || []
    setTotalCount(participants.length)

    // 각 참가자의 현재 상태 계산
    const participantMap = new Map(participants.map(p => [p.barcode, p]))
    const statusMap = new Map<string, string>()
    const logsByBarcode = new Map<string, ScanLog[]>()

    logs.forEach(log => {
      if (!logsByBarcode.has(log.barcode)) logsByBarcode.set(log.barcode, [])
      logsByBarcode.get(log.barcode)!.push(log)
    })

    logsByBarcode.forEach((bLogs, barcode) => {
      const sorted = [...bLogs].sort((a, b) => new Date(a.scanned_at).getTime() - new Date(b.scanned_at).getTime())
      const last = sorted[sorted.length - 1]
      if (last.scan_type === '입장' || last.scan_type === '재입장') {
        statusMap.set(barcode, '내부')
      } else {
        statusMap.set(barcode, '외부')
      }
    })

    setInsideCount(Array.from(statusMap.values()).filter(s => s === '내부').length)

    // 최근 스캔 20개
    const recent = logs.slice(0, 20).map(log => {
      const p = participantMap.get(log.barcode)
      return {
        ...log,
        participant_name: p?.name || '미등록',
        participant_org: p?.organization || '',
      }
    })
    setRecentScans(recent)
  }, [id])

  useEffect(() => {
    loadData()

    const channel = supabase
      .channel('scan_logs_changes')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'scan_logs', filter: `event_id=eq.${id}` }, () => {
        loadData()
      })
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [id, loadData])

  const scanTypeColor: Record<string, string> = {
    '입장': 'bg-emerald-50 text-emerald-700',
    '퇴장': 'bg-rose-50 text-rose-700',
    '재입장': 'bg-sky-50 text-sky-700',
  }

  const outsideCount = recentScans.length > 0 ? totalCount - insideCount : 0
  const pct = totalCount > 0 ? Math.round((insideCount / totalCount) * 100) : 0
  const card =
    'bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(6,47,51,0.04),0_8px_24px_-12px_rgba(6,47,51,0.12)]'
  const linkBtn =
    'inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-bold active:scale-[0.97] transition-[background-color,color,transform] duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white'

  return (
    <div className="min-h-screen">
      <PageHeader
        backHref="/"
        backLabel="행사 목록"
        title={event?.name || '…'}
        meta={event ? `${event.date} · ${event.location || '장소 미입력'}` : ''}
        actions={
          <>
            <Link href={`/events/${id}/scan`} className={`${linkBtn} bg-art text-white hover:bg-white hover:text-ink`}>
              스캔 시작
            </Link>
            <Link href={`/events/${id}/participants`} className={`${linkBtn} bg-white/10 text-white hover:bg-white/20`}>
              참가자 관리
            </Link>
          </>
        }
      />

      <main className="relative max-w-5xl mx-auto px-5 sm:px-8 -mt-8 pb-20">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          <section className={`${card} rise md:col-span-3 p-6 sm:p-7`} style={{ animationDelay: '120ms' }}>
            <div className="flex items-center gap-2 text-sm font-bold text-slate-500">
              <span className="live-dot w-2 h-2 rounded-full bg-emerald-500" />
              현재 내부 인원 · 실시간
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-7xl font-black text-ink tabular-nums leading-none">{insideCount.toLocaleString()}</span>
              <span className="text-xl font-bold text-slate-400 tabular-nums">/ {totalCount.toLocaleString()}명</span>
            </div>
            <div
              className="mt-5 h-2.5 rounded-full bg-slate-100 overflow-hidden"
              role="progressbar"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="내부 인원 비율"
            >
              <div className="h-full rounded-full bg-art transition-[width] duration-700 ease-out" style={{ width: `${pct}%` }} />
            </div>
            <div className="mt-2 text-sm text-slate-500 tabular-nums">전체 참가자의 {pct}%가 행사장 안에 있습니다.</div>
          </section>

          <div className="md:col-span-2 grid grid-cols-2 md:grid-cols-1 gap-4">
            <section className={`${card} rise p-5 sm:p-6`} style={{ animationDelay: '190ms' }}>
              <div className="text-sm font-bold text-slate-500">현재 외부 인원</div>
              <div className="mt-1 text-4xl font-black text-rose-600 tabular-nums">{outsideCount.toLocaleString()}</div>
            </section>
            <section className={`${card} rise p-5 sm:p-6`} style={{ animationDelay: '250ms' }}>
              <div className="text-sm font-bold text-slate-500">전체 참가자</div>
              <div className="mt-1 text-4xl font-black text-ink tabular-nums">{totalCount.toLocaleString()}</div>
            </section>
          </div>
        </div>

        <section className={`${card} rise mt-6`} style={{ animationDelay: '310ms' }}>
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-lg font-bold text-ink">최근 스캔 기록</h2>
            <span className="text-xs text-slate-400">최근 20건</span>
          </div>
          {recentScans.length === 0 ? (
            <div className="text-center py-14 text-slate-400">아직 스캔 기록이 없습니다.</div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {recentScans.map(scan => (
                <li key={scan.id} className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors">
                  <div className="min-w-0">
                    <span className="font-bold text-ink">{scan.participant_name}</span>
                    {scan.participant_org && <span className="text-sm text-slate-500 ml-2">{scan.participant_org}</span>}
                    <div className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">{scan.barcode}</div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className={`text-xs px-2.5 py-1 rounded-full font-bold ${scanTypeColor[scan.scan_type]}`}>{scan.scan_type}</span>
                    <span className="text-sm text-slate-500 tabular-nums w-[5.5rem] text-right">
                      {new Date(scan.scanned_at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  )
}
