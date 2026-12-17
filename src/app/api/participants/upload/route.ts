export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import * as XLSX from 'xlsx'

const BARCODE_HEADERS = ['고유번호', '바코드']
const ORG_HEADERS = ['소속', '기관']
const PHONE_HEADERS = ['핸드폰', '휴대폰', '연락처']

export async function POST(req: NextRequest) {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )
  try {
    const formData = await req.formData()
    const file = formData.get('file') as File
    const event_id = formData.get('event_id') as string

    if (!file || !event_id) {
      return NextResponse.json({ error: '파일과 행사 ID가 필요합니다.' }, { status: 400 })
    }

    const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' })
    const sheetName = workbook.SheetNames[0]
    if (!sheetName) {
      return NextResponse.json({ error: '시트를 찾을 수 없습니다.' }, { status: 400 })
    }

    const data: (string | number | null)[][] = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, defval: null })

    let headerRowIdx = -1
    let col = { name: -1, org: -1, phone: -1, barcode: -1 }
    for (let i = 0; i < Math.min(5, data.length); i++) {
      const headers = data[i].map(v => String(v ?? '').trim())
      const name = headers.indexOf('이름')
      const barcode = headers.findIndex(h => BARCODE_HEADERS.includes(h))
      if (name >= 0 && barcode >= 0) {
        headerRowIdx = i
        col = {
          name,
          barcode,
          org: headers.findIndex(h => ORG_HEADERS.includes(h)),
          phone: headers.findIndex(h => PHONE_HEADERS.includes(h)),
        }
        break
      }
    }

    if (headerRowIdx < 0) {
      return NextResponse.json({ error: '헤더를 찾을 수 없습니다. 이름/소속/핸드폰/고유번호 열이 있어야 합니다.' }, { status: 400 })
    }

    const { data: existing, error: existingErr } = await supabase
      .from('participants')
      .select('barcode, number')
      .eq('event_id', event_id)
    if (existingErr) {
      return NextResponse.json({ error: existingErr.message }, { status: 500 })
    }

    const seen = new Set((existing || []).map(p => p.barcode))
    let nextNumber = Math.max(0, ...(existing || []).map(p => p.number)) + 1

    const rows: { event_id: string; number: number; name: string; organization: string; phone: string; barcode: string }[] = []
    let skipped = 0

    for (let i = headerRowIdx + 1; i < data.length; i++) {
      const row = data[i]
      const barcode = String(row[col.barcode] ?? '').trim()
      const name = String(row[col.name] ?? '').trim()
      if (!barcode || !name) continue

      if (seen.has(barcode)) {
        skipped++
        continue
      }
      seen.add(barcode)

      rows.push({
        event_id,
        number: nextNumber++,
        name,
        organization: col.org >= 0 ? String(row[col.org] ?? '').trim() : '',
        phone: col.phone >= 0 ? String(row[col.phone] ?? '').trim() : '',
        barcode,
      })
    }

    if (rows.length > 0) {
      const { error } = await supabase.from('participants').insert(rows)
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 })
      }
    }

    return NextResponse.json({ added: rows.length, skipped })
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
