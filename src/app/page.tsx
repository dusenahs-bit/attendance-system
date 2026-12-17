'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase'
import { Event } from '@/types'

const WEEK = ['일', '월', '화', '수', '목', '금', '토']

function todayStr() {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function dayDiff(date: string, today: string) {
  const a = new Date(date + 'T00:00:00').getTime()
  const b = new Date(today + 'T00:00:00').getTime()
  return Math.round((a - b) / 86400000)
}

type Status = { label: string; tone: 'live' | 'soon' | 'done' }
function statusOf(date: string, today: string): Status {
  const d = dayDiff(date, today)
  if (d === 0) return { label: '오늘 진행', tone: 'live' }
  if (d > 0) return { label: `D-${d}`, tone: 'soon' }
  return { label: '종료', tone: 'done' }
}

/* 아이콘: 동일한 1.75 스트로크 */
const Icon = {
  scan: (
    <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M7 12h10" />
    </svg>
  ),
  chart: (
    <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </svg>
  ),
  users: (
    <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20a6 6 0 0 0-4-5.6" />
    </svg>
  ),
  pin: (
    <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </svg>
  ),
  trash: (
    <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />
    </svg>
  ),
  plus: (
    <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
}

function Brand() {
  return (
    <svg viewBox="0 0 40 40" className="w-10 h-10" aria-hidden>
      <rect width="40" height="40" rx="11" fill="#0e9aa0" />
      <path d="M11 29 20 11l9 18M14.5 23h11" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  )
}

export default function HomePage() {
  const [events, setEvents] = useState<Event[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ name: '', date: '', location: '' })
  const [saving, setSaving] = useState(false)
  const [today, setToday] = useState('')

  const supabase = createClient()

  useEffect(() => {
    setToday(todayStr())
    loadEvents()
  }, [])

  useEffect(() => {
    if (!showForm) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setShowForm(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [showForm])

  async function loadEvents() {
    const { data } = await supabase.from('events').select('*').order('date', { ascending: false })
    const list = (data || []) as Event[]
    setEvents(list)
    setLoading(false)
    const entries = await Promise.all(
      list.map(async ev => {
        const { count } = await supabase
          .from('participants')
          .select('id', { count: 'exact', head: true })
          .eq('event_id', ev.id)
        return [ev.id, count ?? 0] as const
      })
    )
    setCounts(Object.fromEntries(entries))
  }

  async function createEvent(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    const { error } = await supabase.from('events').insert(form)
    if (error) {
      alert('저장 오류: ' + error.message)
      setSaving(false)
      return
    }
    setForm({ name: '', date: '', location: '' })
    setShowForm(false)
    setSaving(false)
    loadEvents()
  }

  async function deleteEvent(id: string) {
    if (!confirm('행사를 삭제하면 참가자 및 스캔 기록이 모두 삭제됩니다. 계속하시겠습니까?')) return
    await supabase.from('events').delete().eq('id', id)
    loadEvents()
  }

  const { upcoming, past } = useMemo(() => {
    if (!today) return { upcoming: [] as Event[], past: [] as Event[] }
    const up = events.filter(e => e.date >= today).sort((a, b) => a.date.localeCompare(b.date))
    const pa = events.filter(e => e.date < today)
    return { upcoming: up, past: pa }
  }, [events, today])

  let idx = 0
  const renderCard = (event: Event) => {
    const st = statusOf(event.date, today)
    const d = new Date(event.date + 'T00:00:00')
    const dim = st.tone === 'done'
    const n = counts[event.id]
    return (
      <li
        key={event.id}
        className="rise group bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(6,47,51,0.04),0_8px_24px_-12px_rgba(6,47,51,0.12)] hover:shadow-[0_2px_4px_rgba(6,47,51,0.05),0_16px_36px_-12px_rgba(6,47,51,0.2)] hover:-translate-y-0.5 transition-[box-shadow,transform] duration-300"
        style={{ animationDelay: `${120 + idx++ * 70}ms` }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center gap-5 p-5 sm:p-6">
          <div
            className={`shrink-0 w-[4.5rem] rounded-xl py-2.5 text-center ${dim ? 'bg-slate-100 text-slate-500' : 'bg-art-50 text-art-700'}`}
            aria-hidden
          >
            <div className="text-[11px] font-medium tabular-nums">{d.getFullYear()}.{String(d.getMonth() + 1).padStart(2, '0')}</div>
            <div className="text-3xl font-black leading-none tabular-nums my-0.5">{d.getDate()}</div>
            <div className="text-[11px] font-medium">{WEEK[d.getDay()]}요일</div>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-lg sm:text-xl font-bold text-ink text-balance break-keep">{event.name}</h2>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  st.tone === 'live'
                    ? 'bg-emerald-50 text-emerald-700'
                    : st.tone === 'soon'
                    ? 'bg-sky-50 text-sky-700'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                {st.tone === 'live' && <span className="live-dot w-1.5 h-1.5 rounded-full bg-emerald-500" />}
                {st.label}
              </span>
            </div>
            <div className="mt-1.5 flex items-center gap-x-4 gap-y-1 flex-wrap text-sm text-slate-500">
              <span className="inline-flex items-center gap-1.5">{Icon.pin}{event.location || '장소 미입력'}</span>
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                {Icon.users}
                {n === undefined ? '…' : `참가자 ${n.toLocaleString()}명`}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:shrink-0">
            <Link
              href={`/events/${event.id}/scan`}
              className={`inline-flex items-center gap-2 pl-4 pr-5 py-3 rounded-xl text-sm font-bold active:scale-[0.97] transition-[background-color,color,transform] duration-200 ${dim ? 'bg-art-50 text-art-700 hover:bg-art-100' : 'bg-ink text-white hover:bg-art-700'} focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-art`}
            >
              {Icon.scan}스캔 시작
            </Link>
            <Link
              href={`/events/${event.id}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-3 rounded-xl text-sm font-medium text-slate-700 bg-slate-100 hover:bg-art-100 hover:text-art-700 active:scale-[0.97] transition-[background-color,color,transform] duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-art"
            >
              {Icon.chart}대시보드
            </Link>
            <Link
              href={`/events/${event.id}/participants`}
              className="inline-flex items-center gap-1.5 px-3.5 py-3 rounded-xl text-sm font-medium text-slate-700 bg-slate-100 hover:bg-art-100 hover:text-art-700 active:scale-[0.97] transition-[background-color,color,transform] duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-art"
            >
              {Icon.users}참가자
            </Link>
            <button
              onClick={() => deleteEvent(event.id)}
              aria-label={`${event.name} 삭제`}
              className="p-2.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-400"
            >
              {Icon.trash}
            </button>
          </div>
        </div>
      </li>
    )
  }

  const inputCls =
    'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-base text-ink placeholder:text-slate-400 focus:outline-none focus:border-art focus:ring-4 focus:ring-art/20 transition-shadow'

  return (
    <div className="min-h-screen">
      {/* 헤더 밴드 */}
      <header className="relative overflow-hidden bg-ink text-white">
        <div
          className="absolute inset-0 opacity-70"
          style={{
            background:
              'radial-gradient(60rem 28rem at 85% -20%, rgba(14,154,160,0.55), transparent 60%), radial-gradient(40rem 20rem at 0% 120%, rgba(14,154,160,0.25), transparent 60%)',
          }}
          aria-hidden
        />
        <div className="relative max-w-5xl mx-auto px-5 sm:px-8 pt-8 pb-20 sm:pb-24">
          <div className="rise flex items-center gap-3" style={{ animationDelay: '0ms' }}>
            <Brand />
            <span className="text-sm font-medium text-white/70">PharmaResearch · Event Access</span>
          </div>
          <div className="mt-10 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-6">
            <div className="rise" style={{ animationDelay: '60ms' }}>
              <h1 className="text-4xl sm:text-6xl font-black tracking-tight break-keep">파마리서치 출결</h1>
              <p className="mt-3 text-base sm:text-lg text-white/70 break-keep">
                입장·퇴장·재입장을 스캔 한 번으로 기록하고, 행사장 체류 시간을 자동으로 계산합니다.
              </p>
            </div>
            <button
              onClick={() => setShowForm(true)}
              className="rise inline-flex items-center justify-center gap-2 bg-art hover:bg-white hover:text-ink text-white pl-4 pr-5 py-3.5 rounded-xl text-base font-bold active:scale-[0.97] transition-[background-color,color,transform] duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              style={{ animationDelay: '120ms' }}
            >
              {Icon.plus}행사 등록
            </button>
          </div>
        </div>
      </header>

      {/* 본문: 헤더 위로 살짝 겹침 */}
      <main className="relative max-w-5xl mx-auto px-5 sm:px-8 -mt-10 pb-20">
        {loading ? (
          <ul className="space-y-4" aria-busy>
            {[0, 1].map(i => (
              <li key={i} className="h-[7.5rem] rounded-2xl bg-white border border-slate-200/80 animate-pulse" />
            ))}
          </ul>
        ) : events.length === 0 ? (
          <div className="rise bg-white rounded-2xl border border-dashed border-slate-300 px-6 py-16 text-center">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-art-50 text-art-700 flex items-center justify-center">{Icon.scan}</div>
            <p className="mt-5 text-xl font-bold text-ink">아직 등록된 행사가 없습니다</p>
            <p className="mt-1.5 text-slate-500">행사를 등록하고 참가자 엑셀을 올리면 바로 스캔을 시작할 수 있어요.</p>
            <button
              onClick={() => setShowForm(true)}
              className="mt-6 inline-flex items-center gap-2 bg-ink text-white pl-4 pr-5 py-3 rounded-xl text-sm font-bold hover:bg-art-700 active:scale-[0.97] transition-[background-color,transform]"
            >
              {Icon.plus}첫 행사 등록하기
            </button>
          </div>
        ) : (
          <div className="space-y-10">
            {upcoming.length > 0 && (
              <section aria-label="진행 및 예정 행사">
                <h2 className="sr-only">진행 및 예정 행사</h2>
                <ul className="space-y-4">{upcoming.map(renderCard)}</ul>
              </section>
            )}
            {past.length > 0 && (
              <section aria-label="지난 행사">
                <h2 className="mb-3 px-1 text-sm font-bold text-slate-500">지난 행사 · {past.length}</h2>
                <ul className="space-y-4">{past.map(renderCard)}</ul>
              </section>
            )}
          </div>
        )}
      </main>

      {showForm && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/60 backdrop-blur-sm p-0 sm:p-4"
          onMouseDown={e => e.target === e.currentTarget && setShowForm(false)}
        >
          <div role="dialog" aria-modal="true" aria-label="새 행사 등록" className="rise bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl p-6 sm:p-8 w-full max-w-md">
            <h2 className="text-2xl font-black text-ink">새 행사 등록</h2>
            <p className="mt-1 text-sm text-slate-500">등록 후 참가자 엑셀을 업로드하면 스캔을 시작할 수 있어요.</p>
            <form onSubmit={createEvent} className="mt-6 space-y-5">
              <label className="block">
                <span className="block text-sm font-bold text-slate-700 mb-1.5">행사명</span>
                <input
                  type="text"
                  required
                  autoFocus
                  value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value })}
                  className={inputCls}
                  placeholder="예: 파마리서치 ART Symposium"
                />
              </label>
              <label className="block">
                <span className="block text-sm font-bold text-slate-700 mb-1.5">날짜</span>
                <input type="date" required value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} className={inputCls} />
              </label>
              <label className="block">
                <span className="block text-sm font-bold text-slate-700 mb-1.5">
                  장소 <span className="font-normal text-slate-400">(선택)</span>
                </span>
                <input
                  type="text"
                  value={form.location}
                  onChange={e => setForm({ ...form, location: e.target.value })}
                  className={inputCls}
                  placeholder="예: 여수 소노캄"
                />
              </label>
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="flex-1 rounded-xl bg-slate-100 text-slate-700 px-4 py-3 text-sm font-bold hover:bg-slate-200 active:scale-[0.97] transition-[background-color,transform]"
                >
                  취소
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-[1.4] rounded-xl bg-ink text-white px-4 py-3 text-sm font-bold hover:bg-art-700 disabled:opacity-50 active:scale-[0.97] transition-[background-color,transform]"
                >
                  {saving ? '저장 중…' : '행사 등록'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
