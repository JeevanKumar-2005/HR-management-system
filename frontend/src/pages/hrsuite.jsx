import { useEffect, useMemo, useState } from 'react'
import toast from 'react-hot-toast'
import { Link } from 'react-router-dom'
import {
  apiExitEmployee,
  apiGetEmployeeProfile,
  apiGetOnboarding,
  apiListEmployees,
  apiSubmitOnboardingDocument,
  apiUpdateEmployee,
} from '../api/employeeApi.js'
import '../styles/HrSuite.css'

const ONBOARDING_ITEMS = [
  { key: 'id_proof', label: 'ID Proof' },
  { key: 'bank_proof', label: 'Bank Proof' },
  { key: 'address_proof', label: 'Address Proof' },
]

function parseMoney(v) {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

function inDateRange(dateValue, from, to) {
  if (!dateValue) return false
  if (from && dateValue < from) return false
  if (to && dateValue > to) return false
  return true
}

function HrSuitePage() {
  const [employees, setEmployees] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeEmpId, setActiveEmpId] = useState('')
  const [onboardingData, setOnboardingData] = useState(null)
  const [reminderMessage, setReminderMessage] = useState('')
  const [reminders, setReminders] = useState([])
  const [submitting, setSubmitting] = useState(false)
  const [docForm, setDocForm] = useState({ emp_id: '', item_key: 'id_proof', file_name: '', reference: '' })
  const [exitForm, setExitForm] = useState({ emp_id: '', last_working_day: '', reason: 'Pending' })
  const [roleForm, setRoleForm] = useState({ emp_id: '', role: '', level: '', ctc: '', effective_date: '', end_date: '' })
  const [onboardingForm, setOnboardingForm] = useState({ emp_id: '', item_key: 'id_proof', document_value: '', notes: '' })
  const [profileCache, setProfileCache] = useState({})
  const [reportRange, setReportRange] = useState({ from: '', to: '' })

  async function loadEmployees() {
    setLoading(true)
    try {
      const list = await apiListEmployees()
      const normalized = Array.isArray(list) ? list : []
      setEmployees(normalized)
      if (!activeEmpId && normalized.length) {
        const nextId = String(normalized[0].emp_id || '')
        setActiveEmpId(nextId)
      }
    } catch (err) {
      toast.error(err?.message || 'Unable to load employees')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadEmployees()
  }, [])

  useEffect(() => {
    async function loadOnboarding() {
      if (!activeEmpId) {
        setOnboardingData(null)
        return
      }
      try {
        const data = await apiGetOnboarding(activeEmpId)
        setOnboardingData(data)
      } catch {
        setOnboardingData(null)
      }
    }
    loadOnboarding()
  }, [activeEmpId])

  async function refreshProfile(empId) {
    const id = String(empId || '')
    if (!id) return null
    try {
      const data = await apiGetEmployeeProfile(id)
      setProfileCache((prev) => ({ ...prev, [id]: data }))
      return data
    } catch {
      return null
    }
  }

  async function handleCreateReminder(e) {
    e.preventDefault()
    if (!activeEmpId || !reminderMessage.trim()) {
      toast.error('Select employee and enter reminder')
      return
    }
    const target = employees.find((emp) => String(emp.emp_id) === String(activeEmpId))
    setReminders((prev) => [
      {
        emp_id: activeEmpId,
        employee_name: target?.name || activeEmpId,
        message: reminderMessage.trim(),
        created_at: new Date().toISOString(),
      },
      ...prev,
    ])
    setReminderMessage('')
    toast.success('Reminder created')
  }

  async function handleDocUpload(e) {
    e.preventDefault()
    if (!docForm.emp_id || !docForm.reference.trim()) {
      toast.error('Emp ID and document reference are required')
      return
    }
    setSubmitting(true)
    try {
      await apiSubmitOnboardingDocument(docForm.emp_id, {
        item_key: docForm.item_key,
        document_value: docForm.reference.trim(),
        notes: docForm.file_name ? `File: ${docForm.file_name}` : '',
      })
      toast.success('Document uploaded/recorded')
      if (String(docForm.emp_id) === String(activeEmpId)) {
        const data = await apiGetOnboarding(activeEmpId)
        setOnboardingData(data)
      }
      setDocForm({ emp_id: '', item_key: 'id_proof', file_name: '', reference: '' })
    } catch (err) {
      toast.error(err?.message || 'Unable to upload document')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleExitSave(e) {
    e.preventDefault()
    if (!exitForm.emp_id || !exitForm.last_working_day) {
      toast.error('Emp ID and last working day are required')
      return
    }
    setSubmitting(true)
    try {
      await apiExitEmployee(exitForm.emp_id, {
        last_working_day: exitForm.last_working_day,
        reason: exitForm.reason || 'Pending',
      })
      toast.success('Exit workflow saved')
      await loadEmployees()
    } catch (err) {
      toast.error(err?.message || 'Unable to save exit workflow')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleRoleCtcAdd(e) {
    e.preventDefault()
    if (!roleForm.emp_id) {
      toast.error('Emp ID is required')
      return
    }
    setSubmitting(true)
    try {
      await apiUpdateEmployee(roleForm.emp_id, {
        role: roleForm.role,
        ctc: roleForm.ctc && roleForm.effective_date
          ? {
              amount: roleForm.ctc,
              effective_date: roleForm.effective_date,
              notes: roleForm.level ? `Level ${roleForm.level}` : '',
            }
          : undefined,
      })
      await refreshProfile(roleForm.emp_id)
      toast.success('Role/CTC change added')
    } catch (err) {
      toast.error(err?.message || 'Unable to add change')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleOnboardingSave(e) {
    e.preventDefault()
    if (!onboardingForm.emp_id || !onboardingForm.document_value.trim()) {
      toast.error('Emp ID and item value are required')
      return
    }
    setSubmitting(true)
    try {
      await apiSubmitOnboardingDocument(onboardingForm.emp_id, {
        item_key: onboardingForm.item_key,
        document_value: onboardingForm.document_value.trim(),
        notes: onboardingForm.notes.trim(),
      })
      if (String(onboardingForm.emp_id) === String(activeEmpId)) {
        const data = await apiGetOnboarding(activeEmpId)
        setOnboardingData(data)
      }
      toast.success('Onboarding item saved')
      setOnboardingForm({ emp_id: '', item_key: 'id_proof', document_value: '', notes: '' })
    } catch (err) {
      toast.error(err?.message || 'Unable to save onboarding item')
    } finally {
      setSubmitting(false)
    }
  }

  const complianceMetrics = useMemo(() => {
    const rows = onboardingData?.checklist_rows || []
    const missing = rows.filter((row) => !row.latest_document_value).length
    const pending = rows.filter((row) => !row.is_completed).length
    const gaps = rows.length ? rows.filter((row) => !row.latest_document_notes).length : 0
    return { missing, pending, gaps }
  }, [onboardingData])

  const analytics = useMemo(() => {
    const latestCtc = []
    const levelCount = {}
    Object.entries(profileCache).forEach(([, profile]) => {
      const first = profile?.ctc_timeline?.[profile.ctc_timeline.length - 1] || profile?.ctc_timeline?.[0]
      if (first) latestCtc.push(parseMoney(first.ctc_amount))
      const level = String(profile?.personal?.role || '').trim()
      if (level) levelCount[level] = (levelCount[level] || 0) + 1
    })

    const ctcBands = {
      '120k-300k': 0,
      '300k-700k': 0,
      '700k-1200k': 0,
    }
    latestCtc.forEach((amount) => {
      if (amount >= 120000 && amount < 300000) ctcBands['120k-300k'] += 1
      else if (amount >= 300000 && amount < 700000) ctcBands['300k-700k'] += 1
      else if (amount >= 700000 && amount <= 1200000) ctcBands['700k-1200k'] += 1
    })

    return { ctcBands, levelCount }
  }, [profileCache])

  const report = useMemo(() => {
    const joiners = employees.filter((employee) =>
      inDateRange(employee.created_at, reportRange.from, reportRange.to)
    ).length
    const leavers = employees.filter((employee) =>
      inDateRange(employee.end_date, reportRange.from, reportRange.to)
    ).length
    const monthLabel = reportRange.from ? reportRange.from.slice(0, 7) : 'Current'
    return { monthLabel, joiners, leavers }
  }, [employees, reportRange])

  useEffect(() => {
    async function warmProfiles() {
      const sample = employees.slice(0, 40)
      for (const emp of sample) {
        const id = String(emp.emp_id || '')
        if (id && !profileCache[id]) {
          // eslint-disable-next-line no-await-in-loop
          await refreshProfile(id)
        }
      }
    }
    if (employees.length) warmProfiles()
  }, [employees])

  return (
    <div className="suite-shell">
      <div className="suite-content">
        <header className="suite-header">
          <div>
            <p className="suite-kicker">HR Operations Console</p>
            <h1>People Operations Suite</h1>
          </div>
          <Link to="/employees" className="suite-back">Back to Employees</Link>
        </header>

        {loading ? <div className="suite-card">Loading employees...</div> : null}

        <section className="suite-grid-two">
        <article className="suite-card">
          <h2>Alerts & Reminders</h2>
          <form onSubmit={handleCreateReminder} className="suite-form">
            <select value={activeEmpId} onChange={(e) => setActiveEmpId(e.target.value)}>
              <option value="">Employee ID</option>
              {employees.map((employee) => (
                <option key={employee.emp_id} value={employee.emp_id}>{employee.emp_id} - {employee.name}</option>
              ))}
            </select>
            <input
              value={reminderMessage}
              onChange={(e) => setReminderMessage(e.target.value)}
              placeholder="Reminder message"
            />
            <button type="submit">Create Reminder</button>
          </form>
          <div className="suite-mini-list">
            {reminders.length ? reminders.slice(0, 3).map((r, idx) => (
              <p key={`${r.emp_id}-${idx}`}>{r.emp_id}: {r.message}</p>
            )) : <p>No reminders yet.</p>}
          </div>
        </article>

        <article className="suite-card">
          <h2>Compliance Dashboard</h2>
          <div className="suite-stats">
            <div><span>Missing Docs</span><strong>{complianceMetrics.missing}</strong></div>
            <div><span>Pending Verify</span><strong>{complianceMetrics.pending}</strong></div>
            <div><span>Gaps</span><strong>{complianceMetrics.gaps}</strong></div>
          </div>
        </article>
        </section>

        <section className="suite-card">
          <h2>Document Upload & Verification</h2>
          <form onSubmit={handleDocUpload} className="suite-form-row">
            <select value={docForm.emp_id} onChange={(e) => setDocForm((p) => ({ ...p, emp_id: e.target.value }))}>
              <option value="">Employee ID</option>
              {employees.map((employee) => (
                <option key={`d-${employee.emp_id}`} value={employee.emp_id}>{employee.emp_id}</option>
              ))}
            </select>
            <select value={docForm.item_key} onChange={(e) => setDocForm((p) => ({ ...p, item_key: e.target.value }))}>
              {ONBOARDING_ITEMS.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
            </select>
            <input
              type="file"
              onChange={(e) => {
                const file = e.target.files?.[0]
                setDocForm((p) => ({ ...p, file_name: file?.name || '' }))
              }}
            />
            <input
              value={docForm.reference}
              onChange={(e) => setDocForm((p) => ({ ...p, reference: e.target.value }))}
              placeholder="Document reference number"
            />
            <button type="submit" disabled={submitting}>Upload</button>
          </form>
        </section>

        <section className="suite-grid-two">
        <article className="suite-card">
          <h2>Exit Workflow Management</h2>
          <form onSubmit={handleExitSave} className="suite-form">
            <input value={exitForm.emp_id} onChange={(e) => setExitForm((p) => ({ ...p, emp_id: e.target.value }))} placeholder="Emp ID" />
            <input type="date" value={exitForm.last_working_day} onChange={(e) => setExitForm((p) => ({ ...p, last_working_day: e.target.value }))} />
            <select value={exitForm.reason} onChange={(e) => setExitForm((p) => ({ ...p, reason: e.target.value }))}>
              <option>Pending</option>
              <option>Resigned</option>
              <option>Terminated</option>
            </select>
            <button type="submit" disabled={submitting}>Save Exit Workflow</button>
          </form>
        </article>
        </section>

        <section className="suite-card">
          <h2>Job/Role & CTC Change Tracking</h2>
          <form onSubmit={handleRoleCtcAdd} className="suite-form-row">
            <input value={roleForm.emp_id} onChange={(e) => setRoleForm((p) => ({ ...p, emp_id: e.target.value }))} placeholder="Emp ID" />
            <input value={roleForm.role} onChange={(e) => setRoleForm((p) => ({ ...p, role: e.target.value }))} placeholder="Role" />
            <input value={roleForm.level} onChange={(e) => setRoleForm((p) => ({ ...p, level: e.target.value }))} placeholder="Level" />
            <input value={roleForm.ctc} onChange={(e) => setRoleForm((p) => ({ ...p, ctc: e.target.value }))} placeholder="CTC" />
            <input type="date" value={roleForm.effective_date} onChange={(e) => setRoleForm((p) => ({ ...p, effective_date: e.target.value }))} />
            <input type="date" value={roleForm.end_date} onChange={(e) => setRoleForm((p) => ({ ...p, end_date: e.target.value }))} />
            <button type="submit" disabled={submitting}>Add Change</button>
          </form>
        </section>

        <section className="suite-card">
          <h2>Onboarding Checklist & Document Collection</h2>
          <form onSubmit={handleOnboardingSave} className="suite-form-row">
            <input value={onboardingForm.emp_id} onChange={(e) => setOnboardingForm((p) => ({ ...p, emp_id: e.target.value }))} placeholder="Emp ID" />
            <select value={onboardingForm.item_key} onChange={(e) => setOnboardingForm((p) => ({ ...p, item_key: e.target.value }))}>
              {ONBOARDING_ITEMS.map((item) => <option key={`o-${item.key}`} value={item.key}>{item.label}</option>)}
            </select>
            <input value={onboardingForm.document_value} onChange={(e) => setOnboardingForm((p) => ({ ...p, document_value: e.target.value }))} placeholder="Document value" />
            <input value={onboardingForm.notes} onChange={(e) => setOnboardingForm((p) => ({ ...p, notes: e.target.value }))} placeholder="Notes" />
            <button type="button" onClick={() => setOnboardingForm((p) => ({ ...p, item_key: 'id_proof' }))}>Reset Item</button>
            <button type="submit" disabled={submitting}>Save Item</button>
          </form>
          <div className="suite-checklist-meta">
            <p>
              Track onboarding for <strong>{activeEmpId || 'selected employee'}</strong> with clear status for each required proof.
            </p>
            <div className="suite-checklist-progress">
              <span>Completion: {onboardingData?.progress_percent || 0}%</span>
              <div className="suite-checklist-progress-bar">
                <b style={{ width: `${onboardingData?.progress_percent || 0}%` }} />
              </div>
            </div>
          </div>
          <div className="suite-checklist-table-wrap">
            <table className="suite-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Status</th>
                  <th>Document</th>
                  <th>Progress</th>
                </tr>
              </thead>
              <tbody>
                {(onboardingData?.checklist_rows || []).map((row) => (
                  <tr key={row.item_key}>
                    <td>{row.item_label}</td>
                    <td>
                      <span className={`suite-pill ${row.is_completed ? 'done' : 'pending'}`}>
                        {row.is_completed ? 'Completed' : 'Pending'}
                      </span>
                    </td>
                    <td>{row.latest_document_value || 'Not Submitted'}</td>
                    <td>{row.is_completed ? '100%' : '0%'}</td>
                  </tr>
                ))}
                {!onboardingData?.checklist_rows?.length ? (
                  <tr>
                    <td colSpan={4}>Load employee onboarding to view checklist.</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>

        <section className="suite-grid-two">
        <article className="suite-card">
          <h2>CTC Band Distribution</h2>
          {Object.entries(analytics.ctcBands).map(([label, count]) => (
            <div key={label} className="suite-bar-row">
              <span>{label}</span>
              <div className="suite-bar"><b style={{ width: `${Math.min(count * 8, 100)}%` }} /></div>
              <strong>{count}</strong>
            </div>
          ))}
        </article>
        <article className="suite-card">
          <h2>Level Distribution</h2>
          {Object.entries(analytics.levelCount).length ? Object.entries(analytics.levelCount).map(([label, count]) => (
            <div key={label} className="suite-bar-row">
              <span>{label}</span>
              <div className="suite-bar green"><b style={{ width: `${Math.min(count * 8, 100)}%` }} /></div>
              <strong>{count}</strong>
            </div>
          )) : <p className="suite-muted">No level data yet.</p>}
        </article>
        </section>

        <section className="suite-card">
          <h2>Joiners & Leavers Report</h2>
          <div className="suite-form-row">
            <input type="date" value={reportRange.from} onChange={(e) => setReportRange((p) => ({ ...p, from: e.target.value }))} />
            <input type="date" value={reportRange.to} onChange={(e) => setReportRange((p) => ({ ...p, to: e.target.value }))} />
          </div>
          <table className="suite-table">
            <thead>
              <tr>
                <th>Month</th>
                <th>Joiners</th>
                <th>Leavers</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{report.monthLabel}</td>
                <td>{report.joiners}</td>
                <td>{report.leavers}</td>
              </tr>
            </tbody>
          </table>
        </section>
      </div>
    </div>
  )
}

export default HrSuitePage
