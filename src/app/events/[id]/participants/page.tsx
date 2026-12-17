'use client'

import { useEffect, useState, useRef, useCallback } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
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
    '내부': 'bg-green-100 text-green-700',
    '외부': 'bg-red-100 text-red-700',
    '미입장': 'bg-gray-100 text-gray-500',
  }

  const fmtTime = (dt: string | null) =>
    dt ? new Date(dt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : '-'

  return (
    <div className="max-w-7xl mx-auto p-6">
      <div className="flex items-center gap-2 mb-6">
        <Link href={`/events/${id}`} className="text-sm text-gray-500 hover:text-gray-700">← 대시보드</Link>
      </div>

      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-bold text-gray-900">참가자 명단</h1>
          <p className="text-sm text-gray-500 mt-0.5">{eventName}{eventDate && <span className="ml-2 text-gray-400">· {eventDate}</span>}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500">{participants.length}명</span>
          <button
            onClick={loadData}
            className="border border-gray-300 text-gray-700 px-3 py-1.5 rounded-lg text-sm hover:bg-gray-50"
          >
            새로고침
          </button>
          <button
            onClick={downloadExcel}
            disabled={downloading}
            className="bg-green-600 text-white px-3 py-1.5 rounded-lg text-sm hover:bg-green-700 disabled:opacity-50 font-medium"
          >
            {downloading ? '다운로드 중...' : '엑셀 다운로드'}
          </button>
          <button
            onClick={() => { setShowAddForm(true); setEditId(null); setForm(emptyForm) }}
            className="bg-blue-600 text-white px-3 py-1.5 rounded-lg text-sm hover:bg-blue-700 font-medium"
          >
            + 개별 추가
          </button>
        </div>
      </div>

      {/* 현황 카드 */}
      {!loading && participants.length > 0 && (
        <div className="mb-6">
          <div className="grid grid-cols-4 gap-3 mb-3">
            <div className="bg-white rounded-xl border border-gray-200 p-4 text-center">
              <div className="text-2xl font-bold text-gray-800">{participants.length}</div>
              <div className="text-xs text-gray-500 mt-1">전체</div>
            </div>
            <div className="bg-green-50 rounded-xl border border-green-200 p-4 text-center">
              <div className="text-2xl font-bold text-green-700">{rows.filter(r => r.status === '내부').length}</div>
              <div className="text-xs text-green-600 mt-1">현재 내부</div>
            </div>
            <div className="bg-red-50 rounded-xl border border-red-200 p-4 text-center">
              <div className="text-2xl font-bold text-red-600">{rows.filter(r => r.status === '외부').length}</div>
              <div className="text-xs text-red-500 mt-1">외부</div>
            </div>
            <div className="bg-gray-50 rounded-xl border border-gray-200 p-4 text-center">
              <div className="text-2xl font-bold text-gray-500">{rows.filter(r => r.status === '미입장').length}</div>
              <div className="text-xs text-gray-400 mt-1">미입장</div>
            </div>
          </div>
          {rows.filter(r => r.status === '내부').length > 0 && (
            <button
              onClick={forceExitAll}
              className="w-full bg-red-600 text-white py-2.5 rounded-xl text-sm font-medium hover:bg-red-700"
            >
              내부 인원 전체 퇴장 처리 ({rows.filter(r => r.status === '내부').length}명)
            </button>
          )}
          {rows.some(r => r.scan_count > 0) && (
            <button
              onClick={resetScanLogs}
              className="w-full mt-2 border border-red-300 text-red-600 py-2.5 rounded-xl text-sm font-medium hover:bg-red-50"
            >
              출입기록 전체 초기화
            </button>
          )}
        </div>
      )}

      {/* 개별 추가/수정 폼 */}
      {showAddForm && (
        <div className="bg-white rounded-xl shadow-sm border-2 border-blue-200 p-5 mb-6">
          <h2 className="font-medium text-gray-800 mb-4">{editId ? '참가자 수정' : '참가자 개별 추가'}</h2>
          <form onSubmit={handleSave} className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">번호</label>
              <input
                type="number"
                value={form.number}
                onChange={e => setForm({ ...form, number: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="자동"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">이름 *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={e => setForm({ ...form, name: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="홍길동"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">소속</label>
              <input
                type="text"
                value={form.organization}
                onChange={e => setForm({ ...form, organization: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="강남의원"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">바코드 *</label>
              <input
                type="text"
                required
                value={form.barcode}
                onChange={e => setForm({ ...form, barcode: e.target.value })}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="20260000000001"
              />
            </div>
            <div className="col-span-2 flex gap-2 pt-1">
              <button type="button" onClick={cancelForm} className="flex-1 border border-gray-300 text-gray-700 px-4 py-2 rounded-lg text-sm hover:bg-gray-50">
                취소
              </button>
              <button type="submit" disabled={saving} className="flex-1 bg-blue-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50">
                {saving ? '저장 중...' : editId ? '수정 완료' : '추가'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 엑셀 업로드 */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-5 mb-6">
        <h2 className="font-medium text-gray-800 mb-3">엑셀 업로드</h2>
        <div
          onClick={() => !uploading && fileRef.current?.click()}
          onDragOver={e => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`border-2 border-dashed rounded-xl px-4 py-8 text-center cursor-pointer transition-colors ${
            dragging ? 'border-blue-500 bg-blue-50' : 'border-gray-300 hover:border-blue-400 hover:bg-gray-50'
          } ${uploading ? 'opacity-60 cursor-wait' : ''}`}
        >
          <p className="text-sm font-medium text-gray-700">
            {uploading ? '업로드 중...' : '엑셀 파일을 여기에 드래그하거나 클릭해서 선택'}
          </p>
          <p className="text-xs text-gray-400 mt-1">
            사용 열: 이름 / 소속 / 핸드폰 / 고유번호(바코드) · 이미 등록된 고유번호는 제외하고 새 인원만 추가됩니다.
          </p>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls"
            onChange={e => { const f = e.target.files?.[0]; if (f) uploadFile(f) }}
            className="hidden"
          />
        </div>
        {uploadMsg && (
          <p className={`text-sm mt-3 ${uploadMsg.startsWith('✓') ? 'text-green-600' : 'text-red-600'}`}>
            {uploadMsg}
          </p>
        )}
      </div>

      {/* 참가자 목록 */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
          <h2 className="font-medium text-gray-800">명단</h2>
          {participants.length > 0 && (
            <button onClick={clearParticipants} className="text-xs text-red-500 hover:text-red-700">
              전체 삭제
            </button>
          )}
        </div>
        {loading ? (
          <div className="text-center py-8 text-gray-400 text-sm">로딩 중...</div>
        ) : rows.length === 0 ? (
          <div className="text-center py-8 text-gray-400 text-sm">명단이 없습니다. 개별 추가하거나 엑셀을 업로드하세요.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-3 py-2.5 text-left text-xs font-medium text-gray-500">번호</th>
                  <th className="px-3 py-2.5 text-left text-xs font-medium text-gray-500">이름</th>
                  <th className="px-3 py-2.5 text-left text-xs font-medium text-gray-500">소속</th>
                  <th className="px-3 py-2.5 text-left text-xs font-medium text-gray-500">핸드폰</th>
                  <th className="px-3 py-2.5 text-left text-xs font-medium text-gray-500">바코드</th>
                  <th className="px-3 py-2.5 text-left text-xs font-medium text-gray-500">현재상태</th>
                  <th className="px-3 py-2.5 text-left text-xs font-medium text-gray-500">최초입장</th>
                  <th className="px-3 py-2.5 text-left text-xs font-medium text-gray-500">최종퇴장</th>
                  <th className="px-3 py-2.5 text-right text-xs font-medium text-gray-500">내부체류</th>
                  <th className="px-3 py-2.5 text-right text-xs font-medium text-gray-500">외부체류</th>
                  <th className="px-3 py-2.5 text-right text-xs font-medium text-gray-500">스캔</th>
                  <th className="px-3 py-2.5 text-xs font-medium text-gray-500"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.map(r => (
                  <tr key={r.id} className="hover:bg-gray-50">
                    <td className="px-3 py-2 text-gray-500">{r.number}</td>
                    <td className="px-3 py-2 font-medium text-gray-900">{r.name}</td>
                    <td className="px-3 py-2 text-gray-600 text-xs">{r.organization}</td>
                    <td className="px-3 py-2 text-gray-600 text-xs whitespace-nowrap">{r.phone}</td>
                    <td className="px-3 py-2 text-gray-400 font-mono text-xs">{r.barcode}</td>
                    <td className="px-3 py-2">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusColor[r.status]}`}>
                        {r.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-gray-500 text-xs">{fmtTime(r.first_entry)}</td>
                    <td className="px-3 py-2 text-gray-500 text-xs">{fmtTime(r.last_exit)}</td>
                    <td className="px-3 py-2 text-right font-medium text-gray-700 text-xs">
                      {r.status === '미입장' ? '-' : r.inside_minutes > 0 ? minutesToHHMM(r.inside_minutes) : '0분'}
                    </td>
                    <td className="px-3 py-2 text-right text-gray-500 text-xs">
                      {r.outside_minutes > 0 ? minutesToHHMM(r.outside_minutes) : '-'}
                    </td>
                    <td className="px-3 py-2 text-right text-gray-400 text-xs">{r.scan_count}</td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      {r.status === '내부' && (
                        <button onClick={() => forceExit(r.barcode)} className="text-xs text-orange-500 hover:text-orange-700 mr-2">퇴장</button>
                      )}
                      <button onClick={() => startEdit(r)} className="text-xs text-blue-500 hover:text-blue-700 mr-2">수정</button>
                      <button onClick={() => deleteParticipant(r.id, r.barcode)} className="text-xs text-red-400 hover:text-red-600">삭제</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
