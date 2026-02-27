import { useState } from 'react'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import { apiGetOnboarding, apiSubmitOnboardingDocument } from '../api/employeeApi.js'
import '../styles/Onboarding.css'

function OnboardingPage() {
  const [empId, setEmpId] = useState('')
  const [loading, setLoading] = useState(false)
  const [submittingItemKey, setSubmittingItemKey] = useState('')
  const [error, setError] = useState('')
  const [data, setData] = useState(null)
  const [docInputs, setDocInputs] = useState({})

  async function loadChecklist(e) {
    e.preventDefault()
    const normalizedEmpId = (empId || '').trim()
    if (!normalizedEmpId) {
      setError('Please enter Employee ID')
      return
    }

    setLoading(true)
    setError('')
    try {
      const payload = await apiGetOnboarding(normalizedEmpId)
      setData(payload)
      const initialInputs = {}
      ;(payload?.checklist_rows || []).forEach((row) => {
        initialInputs[row.item_key] = { document_value: '', notes: '' }
      })
      setDocInputs(initialInputs)
    } catch (err) {
      setData(null)
      setError(err?.message || 'Unable to load onboarding checklist')
      toast.error(err?.message || 'Unable to load onboarding checklist')
    } finally {
      setLoading(false)
    }
  }

  async function submitDocument(itemKey) {
    if (!data?.employee?.emp_id) return
    const form = docInputs[itemKey] || { document_value: '', notes: '' }
    if (!(form.document_value || '').trim()) {
      toast.error('Please enter document value')
      return
    }

    setSubmittingItemKey(itemKey)
    try {
      await apiSubmitOnboardingDocument(data.employee.emp_id, {
        item_key: itemKey,
        document_value: (form.document_value || '').trim(),
        notes: (form.notes || '').trim(),
      })
      toast.success('Document submitted successfully')
      const refreshed = await apiGetOnboarding(data.employee.emp_id)
      setData(refreshed)
      setDocInputs((prev) => ({
        ...prev,
        [itemKey]: { document_value: '', notes: '' },
      }))
    } catch (err) {
      toast.error(err?.message || 'Unable to submit document')
    } finally {
      setSubmittingItemKey('')
    }
  }

  return (
    <div className="onb-shell">
      <header className="onb-header">
        <div>
          <p className="onb-kicker">Onboarding Checklist & Document Collection</p>
          <h1>Onboarding Tracker</h1>
        </div>
        <Link to="/employees" className="onb-back">
          Back to Employees
        </Link>
      </header>

      <section className="onb-card">
        <form className="onb-load" onSubmit={loadChecklist}>
          <label htmlFor="onb_emp_id">Employee ID</label>
          <div className="onb-load-row">
            <input
              id="onb_emp_id"
              value={empId}
              onChange={(e) => setEmpId(e.target.value)}
              placeholder="Enter Employee ID (example: 210001)"
            />
            <button type="submit" disabled={loading}>
              {loading ? 'Loading...' : 'Load Checklist'}
            </button>
          </div>
        </form>
        {error ? <p className="onb-error">{error}</p> : null}
      </section>

      {data ? (
        <>
          <section className="onb-card onb-progress">
            <div>
              <h2>{data?.employee?.name || 'Not Available'}</h2>
              <p>Employee ID: {data?.employee?.emp_id || 'Not Available'}</p>
            </div>
            <div className="onb-progress-box">
              <div className="onb-progress-top">
                <span>{data.completed_count}/{data.total_count} Completed</span>
                <strong>{data.progress_percent}%</strong>
              </div>
              <div className="onb-progress-track">
                <span style={{ width: `${data.progress_percent}%` }} />
              </div>
            </div>
          </section>

          <section className="onb-card">
            <h3>Checklist Items</h3>
            <div className="onb-list">
              {(data.checklist_rows || []).map((row) => (
                <article className="onb-item" key={row.item_key}>
                  <div className="onb-item-main">
                    <h4>{row.item_label}</h4>
                    <p>
                      {row.latest_document_value
                        ? `Submitted: ${row.latest_document_value}`
                        : 'Not Submitted'}
                    </p>
                    {row.latest_document_notes ? <p>Notes: {row.latest_document_notes}</p> : null}
                  </div>
                  <div className="onb-item-status">
                    <span className={`onb-badge ${row.is_completed ? 'done' : 'pending'}`}>
                      {row.is_completed ? 'Completed' : 'Pending'}
                    </span>
                  </div>
                  <div className="onb-item-form">
                    <input
                      placeholder="Document number / URL / reference"
                      value={docInputs[row.item_key]?.document_value || ''}
                      onChange={(e) =>
                        setDocInputs((prev) => ({
                          ...prev,
                          [row.item_key]: {
                            ...(prev[row.item_key] || {}),
                            document_value: e.target.value,
                          },
                        }))
                      }
                      disabled={row.is_completed}
                    />
                    <input
                      placeholder="Optional notes"
                      value={docInputs[row.item_key]?.notes || ''}
                      onChange={(e) =>
                        setDocInputs((prev) => ({
                          ...prev,
                          [row.item_key]: {
                            ...(prev[row.item_key] || {}),
                            notes: e.target.value,
                          },
                        }))
                      }
                      disabled={row.is_completed}
                    />
                    <button
                      type="button"
                      onClick={() => submitDocument(row.item_key)}
                      disabled={row.is_completed || submittingItemKey === row.item_key}
                    >
                      {row.is_completed
                        ? 'Already Submitted'
                        : submittingItemKey === row.item_key
                          ? 'Submitting...'
                          : 'Submit'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        </>
      ) : null}
    </div>
  )
}

export default OnboardingPage
