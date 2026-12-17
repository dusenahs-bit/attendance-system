'use client'

import { useEffect, useState, useRef, useCallback } from 'react'
import { useParams } from 'next/navigation'
import PageHeader from '@/components/PageHeader'
import { createClient } from '@/lib/supabase'
import { Participant, ScanLog, ScanType } from '@/types'

const emptyForm = { number: '', name: '', organization: '', barcode: '' }

interface ParticipantRow extends Participant {
  status: '내부' | '외부' | '미입장'
  first_entry: string | null
  last_exit: string | null
  inside_minutes: number
  outside_minutes: number
  scan_count: number
}

function calcStats(pLogs: ScanLog[]) {
  let inside_ms = 0
  let outside_ms = 0
  let entry_time: Date | null = null

  for (let i = 0; i < pLogs.length; i++) {
    const t = new Date(pLogs[i].scanned_at)
    if (pLogs[i].scan_type === '입장' || pLogs[i].scan_type === '재입장') {
      entry_time = t
      if (i > 0 && pLogs[i - 1].scan_type === '퇴장') {
        outside_ms += t.getTime() - new Date(pLogs[i - 1].scanned_at).getTime()
      }
    } else if (pLogs[i].scan_type === '퇴장' && entry_time) {
      inside_ms += t.getTime() - entry_time.getTime()
      entry_time = null
    }
  }

  const lastLog = pLogs[pLogs.length - 1]
  const status: '내부' | '외부' = (lastLog.scan_type === '입장' || lastLog.scan_type === '재입장') ? '내부' : '외부'
  return {
    status,
    first_entry: pLogs.find(l => l.scan_type === '입장')?.scanned_at || null,
    last_exit: [...pLogs].reverse().find(l => l.scan_type === '퇴장')?.scanned_at || null,
    inside_minutes: Math.round(inside_ms / 60000),
    outside_minutes: Math.round(outside_ms / 60000),
    scan_count: pLogs.length,
  }
}

function minutesToHHMM(m: number) {
  const h = Math.floor(m / 60)
  const min = m % 60
  return h > 0 ? `${h}시간 ${min}분` : `${min}분`
}

export default function ParticipantsPage() {
  const { id } = useParams<{ id: string }>()
  const [eventName, setEventName] = useState('')
  const [eventDate, setEventDate] = useState('')
  const [rows, setRows] = useState<ParticipantRow[]>([])
  const [participants, setParticipants] = useState<Participant[]>([])
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [uploadMsg, setUploadMsg] = useState('')
  const [downloading, setDownloading] = useState(false)
  const [showAddForm, setShowAddForm] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const supabase = createClient()

  const loadData = useCallback(async () => {
    const [pRes, lRes] = await Promise.all([
      supabase.from('participants').select('*').eq('event_id', id).order('number'),
      supabase.from('scan_logs').select('*').eq('event_id', id).order('scanned_at', { ascending: true }),
    ])
    const pList: Participant[] = pRes.data || []
    const logs: ScanLog[] = lRes.data || []
    setParticipants(pList)

    const computed: ParticipantRow[] = pList.map(p => {
      const pLogs = logs.filter(l => l.barcode === p.barcode)
      if (pLogs.length === 0) {
        return { ...p, status: '미입장', first_entry: null, last_exit: null, inside_minutes: 0, outside_minutes: 0, scan_count: 0 }
      }
      return { ...p, ...calcStats(pLogs) }
    })
    setRows(computed)
    setLoading(false)
  }, [id])

  useEffect(() => {
    supabase.from('events').select('name,date').eq('id', id).single().then(({ data }) => {
      if (data) { setEventName(data.name); setEventDate(data.date) }
    })
    loadData()
  }, [id, loadData])

  async function uploadFile(file: File) {
    if (!/\.xlsx?$/i.test(file.name)) {
      setUploadMsg('오류: 엑셀 파일(.xlsx, .xls)만 업로드할 수 있습니다.')
      return
    }
    setUploading(true)
    setUploadMsg('')
    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('event_id', id)
      const res = await fetch('/api/participants/upload', { method: 'POST', body: formData })
      const result = await res.json()
      if (res.ok) {
        setUploadMsg(`✓ ${result.added}명 추가, 중복 ${result.skipped}명 제외`)
        loadData()
      } else {
        setUploadMsg(`오류: ${result.error}`)
      }
    } catch {
      setUploadMsg('업로드 중 오류가 발생했습니다.')
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault()
    setDragging(false)
    if (uploading) return
    const file = e.dataTransfer.files?.[0]
    if (file) uploadFile(file)
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (!form.name || !form.barcode) return
    setSaving(true)
    const payload = {
      event_id: id,
      number: Number(form.number) || participants.length + 1,
      name: form.name.trim(),
      organization: form.organization.trim(),
      barcode: form.barcode.trim(),
    }
    if (editId) {
      await supabase.from('participants').update(payload).eq('id', editId)
    } else {
      await supabase.from('participants').upsert(payload, { onConflict: 'event_id,barcode' })
    }
    setSaving(false)
    setForm(emptyForm)
    setShowAddForm(false)
    setEditId(null)
    loadData()
  }

  function startEdit(p: Participant) {
    setForm({ number: String(p.number), name: p.name, organization: p.organization, barcode: p.barcode })
    setEditId(p.id)
    setShowAddForm(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function cancelForm() {
    setForm(emptyForm)
    setShowAddForm(false)
    setEditId(null)
  }

  async function deleteParticipant(pid: string, barcode: string) {
    if (!confirm('이 참가자를 삭제하면 해당 참가자의 입장/퇴장 기록도 삭제됩니다. 계속하시겠습니까?')) return
    await Promise.all([
      supabase.from('participants').delete().eq('id', pid),
      supabase.from('scan_logs').delete().eq('event_id', id).eq('barcode', barcode),
    ])
    loadData()
  }

  async function clearParticipants() {
    if (!confirm('참가자 명단과 모든 입장/퇴장 기록이 삭제됩니다. 계속하시겠습니까?')) return
    await Promise.all([
      supabase.from('participants').delete().eq('event_id', id),
      supabase.from('scan_logs').delete().eq('event_id', id),
    ])
    loadData()
  }

  async function resetScanLogs() {
    const total = rows.reduce((n, r) => n + r.scan_count, 0)
    if (!confirm(`이 행사의 모든 출입기록(${total}건)을 초기화합니다.\n참가자 명단은 유지되며, 삭제된 기록은 복구할 수 없습니다. 계속하시겠습니까?`)) return
    const { error } = await supabase.from('scan_logs').delete().eq('event_id', id)
    if (error) {
      alert('초기화 오류: ' + error.message)
      return
    }
    loadData()
  }

  async function forceExit(barcode: string) {
    await supabase.from('scan_logs').insert({ event_id: id, barcode, scan_type: '퇴장' })
    loadData()
  }

  async function forceExitAll() {
    const insideRows = rows.filter(r => r.status === '내부')
    if (insideRows.length === 0) return
    if (!confirm(`현재 내부 인원 ${insideRows.length}명을 전원 퇴장 처리하시겠습니까?`)) return
    await Promise.all(
      insideRows.map(r => supabase.from('scan_logs').insert({ event_id: id, barcode: r.barcode, scan_type: '퇴장' }))
    )
    loadData()
  }

  async function downloadExcel() {
    setDownloading(true)
    try {
      const res = await fetch('/api/report/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event_id: id }),
      })
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `체류시간_리포트_${eventName}.xlsx`
      a.click()
      URL.revokeObjectURL(url)
    } finally {
      setDownloading(false)
    }
  }

  const statusColor: Record<string, string> = {
    '내부': 'bg-emerald-50 text-emerald-700',
    '외부': 'bg-rose-50 text-rose-700',
    '미입장': 'bg-slate-100 text-slate-500',
  }

  const fmtTime = (dt: string | null) =>
    dt ? new Date(dt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : '-'

  const insideN = rows.filter(r => r.status === '내부').length
  const outsideN = rows.filter(r => r.status === '외부').length
  const notYetN = rows.filter(r => r.status === '미입장').length

  const card =
    'bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(6,47,51,0.04),0_8px_24px_-12px_rgba(6,47,51,0.12)]'
  const headBtn =
    'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold active:scale-[0.97] transition-[background-color,color,transform] duration-200 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white'
  const inputCls =
    'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base text-ink placeholder:text-slate-400 focus:outline-none focus:border-art focus:ring-4 focus:ring-art/20 transition-shadow'
  const th = 'px-3 py-3 text-left text-xs font-bold text-slate-500 whitespace-nowrap'

  const stats = [
    { label: '전체', value: participants.length, num: 'text-ink', box: 'bg-white border-slate-200/80' },
    { label: '현재 내부', value: insideN, num: 'text-emerald-700', box: 'bg-emerald-50/70 border-emerald-200/70' },
    { label: '외부', value: outsideN, num: 'text-rose-600', box: 'bg-rose-50/70 border-rose-200/70' },
    { label: '미입장', value: notYetN, num: 'text-slate-500', box: 'bg-slate-100/70 border-slate-200' },
  ]

  return (
    <div className="min-h-screen">
      <PageHeader
        wide
        backHref={`/events/${id}`}
        backLabel="대시보드"
        title="참가자 명단"
        meta={
          <>
            {eventName}
            {eventDate && <span className="ml-2 text-white/50">· {eventDate}</span>}
            <span className="ml-2 text-white/50 tabular-nums">· {participants.length}명</span>
          </>
        }
        actions={
          <>
            <button onClick={loadData} className={`${headBtn} bg-white/10 text-white hover:bg-white/20`}>새로고침</button>
            <button onClick={downloadExcel} disabled={downloading} className={`${headBtn} bg-white/10 text-white hover:bg-white/20`}>
              {downloading ? '다운로드 중…' : '엑셀 다운로드'}
            </button>
            <button
              onClick={() => { setShowAddForm(true); setEditId(null); setForm(emptyForm) }}
              className={`${headBtn} bg-art text-white hover:bg-white hover:text-ink`}
            >
              + 개별 추가
            </button>
          </>
        }
      />

      <main className="relative max-w-7xl mx-auto px-5 sm:px-8 -mt-8 pb-20 space-y-6">
        {/* 현황 카드 */}
        {!loading && participants.length > 0 && (
          <section className="rise" style={{ animationDelay: '120ms' }}>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {stats.map(s => (
                <div key={s.label} className={`rounded-2xl border p-5 shadow-[0_8px_24px_-14px_rgba(6,47,51,0.18)] ${s.box}`}>
                  <div className="text-sm font-bold text-slate-500">{s.label}</div>
                  <div className={`mt-1 text-4xl font-black tabular-nums ${s.num}`}>{s.value.toLocaleString()}</div>
                </div>
              ))}
            </div>
            {(insideN > 0 || rows.some(r => r.scan_count > 0)) && (
              <div className="mt-3 flex flex-col sm:flex-row gap-2">
                {insideN > 0 && (
                  <button
                    onClick={forceExitAll}
                    className="flex-1 bg-rose-600 text-white py-3 rounded-xl text-sm font-bold hover:bg-rose-700 active:scale-[0.99] transition-[background-color,transform]"
                  >
                    내부 인원 전체 퇴장 처리 ({insideN}명)
                  </button>
                )}
                {rows.some(r => r.scan_count > 0) && (
                  <button
                    onClick={resetScanLogs}
                    className="flex-1 border border-rose-300 text-rose-600 bg-white py-3 rounded-xl text-sm font-bold hover:bg-rose-50 active:scale-[0.99] transition-[background-color,transform]"
                  >
                    출입기록 전체 초기화
                  </button>
                )}
              </div>
            )}
          </section>
        )}

        {/* 개별 추가/수정 폼 */}
        {showAddForm && (
          <section className={`${card} rise p-6 border-art/40 ring-4 ring-art/10`}>
            <h2 className="text-lg font-bold text-ink mb-4">{editId ? '참가자 수정' : '참가자 개별 추가'}</h2>
            <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="block text-sm font-bold text-slate-700 mb-1.5">번호</span>
                <input type="number" value={form.number} onChange={e => setForm({ ...form, number: e.target.value })} className={inputCls} placeholder="자동" />
              </label>
              <label className="block">
                <span className="block text-sm font-bold text-slate-700 mb-1.5">이름</span>
                <input type="text" required autoFocus value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className={inputCls} placeholder="홍길동" />
              </label>
              <label className="block">
                <span className="block text-sm font-bold text-slate-700 mb-1.5">소속</span>
                <input type="text" value={form.organization} onChange={e => setForm({ ...form, organization: e.target.value })} className={inputCls} placeholder="강남의원" />
              </label>
              <label className="block">
                <span className="block text-sm font-bold text-slate-700 mb-1.5">바코드</span>
                <input type="text" required value={form.barcode} onChange={e => setForm({ ...form, barcode: e.target.value })} className={`${inputCls} font-mono`} placeholder="20260000000001" />
              </label>
              <div className="sm:col-span-2 flex gap-3 pt-1">
                <button type="button" onClick={cancelForm} className="flex-1 rounded-xl bg-slate-100 text-slate-700 px-4 py-3 text-sm font-bold hover:bg-slate-200 active:scale-[0.98] transition-[background-color,transform]">
                  취소
                </button>
                <button type="submit" disabled={saving} className="flex-[1.4] rounded-xl bg-ink text-white px-4 py-3 text-sm font-bold hover:bg-art-700 disabled:opacity-50 active:scale-[0.98] transition-[background-color,transform]">
                  {saving ? '저장 중…' : editId ? '수정 완료' : '추가'}
                </button>
              </div>
            </form>
          </section>
        )}

        {/* 엑셀 업로드 */}
        <section className={`${card} rise p-5 sm:p-6`} style={{ animationDelay: '180ms' }}>
          <div
            onClick={() => !uploading && fileRef.current?.click()}
            onDragOver={e => { e.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            role="button"
            tabIndex={0}
            onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && !uploading) { e.preventDefault(); fileRef.current?.click() } }}
            className={`flex flex-col sm:flex-row items-center gap-4 sm:gap-6 border-2 border-dashed rounded-2xl px-6 py-7 cursor-pointer transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-art ${
              dragging ? 'border-art bg-art-50' : 'border-slate-300 hover:border-art hover:bg-art-50/50'
            } ${uploading ? 'opacity-60 cursor-wait' : ''}`}
          >
            <div className="shrink-0 w-12 h-12 rounded-xl bg-art-50 text-art-700 flex items-center justify-center">
              <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
              </svg>
            </div>
            <div className="text-center sm:text-left">
              <p className="text-base font-bold text-ink">
                {uploading ? '업로드 중…' : '엑셀 파일을 여기로 끌어놓거나 클릭해서 선택'}
              </p>
              <p className="text-sm text-slate-500 mt-1">
                사용 열: 이름 / 소속 / 핸드폰 / 고유번호(바코드) · 이미 등록된 고유번호는 제외하고 새 인원만 추가됩니다.
              </p>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls"
              onChange={e => { const f = e.target.files?.[0]; if (f) uploadFile(f) }}
              className="hidden"
            />
          </div>
          {uploadMsg && (
            <p className={`text-sm font-medium mt-3 ${uploadMsg.startsWith('✓') ? 'text-emerald-600' : 'text-rose-600'}`}>
              {uploadMsg}
            </p>
          )}
        </section>

        {/* 참가자 목록 */}
        <section className={`${card} rise`} style={{ animationDelay: '240ms' }}>
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-lg font-bold text-ink">명단</h2>
            {participants.length > 0 && (
              <button onClick={clearParticipants} className="text-sm font-medium text-slate-400 hover:text-rose-600 transition-colors">
                전체 삭제
              </button>
            )}
          </div>
          {loading ? (
            <div className="text-center py-14 text-slate-400">불러오는 중…</div>
          ) : rows.length === 0 ? (
            <div className="text-center py-14 text-slate-400">명단이 없습니다. 개별 추가하거나 엑셀을 업로드하세요.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50/80">
                  <tr>
                    <th className={th}>번호</th>
                    <th className={th}>이름</th>
                    <th className={th}>소속</th>
                    <th className={th}>핸드폰</th>
                    <th className={th}>바코드</th>
                    <th className={th}>현재상태</th>
                    <th className={th}>최초입장</th>
                    <th className={th}>최종퇴장</th>
                    <th className={`${th} text-right`}>내부체류</th>
                    <th className={`${th} text-right`}>외부체류</th>
                    <th className={`${th} text-right`}>스캔</th>
                    <th className={th}></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map(r => (
                    <tr key={r.id} className="hover:bg-art-50/40 transition-colors">
                      <td className="px-3 py-3 text-slate-400 tabular-nums">{r.number}</td>
                      <td className="px-3 py-3 font-bold text-ink whitespace-nowrap">{r.name}</td>
                      <td className="px-3 py-3 text-slate-600">{r.organization}</td>
                      <td className="px-3 py-3 text-slate-600 whitespace-nowrap tabular-nums">{r.phone}</td>
                      <td className="px-3 py-3 text-slate-400 font-mono text-xs tabular-nums whitespace-nowrap">{r.barcode}</td>
                      <td className="px-3 py-3">
                        <span className={`text-xs px-2.5 py-1 rounded-full font-bold whitespace-nowrap ${statusColor[r.status]}`}>{r.status}</span>
                      </td>
                      <td className="px-3 py-3 text-slate-500 tabular-nums whitespace-nowrap">{fmtTime(r.first_entry)}</td>
                      <td className="px-3 py-3 text-slate-500 tabular-nums whitespace-nowrap">{fmtTime(r.last_exit)}</td>
                      <td className="px-3 py-3 text-right font-bold text-ink whitespace-nowrap tabular-nums">
                        {r.status === '미입장' ? '-' : r.inside_minutes > 0 ? minutesToHHMM(r.inside_minutes) : '0분'}
                      </td>
                      <td className="px-3 py-3 text-right text-slate-500 whitespace-nowrap tabular-nums">
                        {r.outside_minutes > 0 ? minutesToHHMM(r.outside_minutes) : '-'}
                      </td>
                      <td className="px-3 py-3 text-right text-slate-400 tabular-nums">{r.scan_count}</td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        {r.status === '내부' && (
                          <button onClick={() => forceExit(r.barcode)} className="text-sm font-medium text-amber-600 hover:text-amber-800 mr-3">퇴장</button>
                        )}
                        <button onClick={() => startEdit(r)} className="text-sm font-medium text-art-700 hover:text-ink mr-3">수정</button>
                        <button onClick={() => deleteParticipant(r.id, r.barcode)} className="text-sm font-medium text-slate-400 hover:text-rose-600">삭제</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  )
}
