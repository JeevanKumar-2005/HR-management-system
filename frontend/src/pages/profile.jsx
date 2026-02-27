import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { apiGetEmployeeProfile } from '../api/employeeApi.js'
import '../styles/Profile.css'

function safeValue(value) {
  if (value === null || value === undefined || value === '') return 'Not Available'
  return value
}

function ProfilePage() {
  const [searchParams] = useSearchParams()
  const [empId, setEmpId] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [profile, setProfile] = useState(null)

  async function fetchProfile(targetEmpId) {
    if (!targetEmpId.trim()) {
      setError('Enter Employee ID')
      return
    }

    setLoading(true)
    setError('')
    try {
      const payload = await apiGetEmployeeProfile(targetEmpId.trim())
      setProfile(payload)
    } catch (err) {
      setProfile(null)
      setError(err?.message || 'Unable to load profile')
    } finally {
      setLoading(false)
    }
  }

  async function onLoadProfile(e) {
    e.preventDefault()
    fetchProfile(empId)
  }

  useEffect(() => {
    const queryEmpId = (searchParams.get('empId') || '').trim()
    if (!queryEmpId) return
    setEmpId(queryEmpId)
    fetchProfile(queryEmpId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  return (
    <div className="profile-shell">
      <header className="profile-header">
        <div>
          <p className="profile-kicker">Unified Employee Profile</p>
          <h1>Employee Dashboard</h1>
        </div>
        <Link to="/employees" className="profile-back">
          Back to Employees
        </Link>
      </header>

      <section className="profile-loader">
        <form onSubmit={onLoadProfile}>
          <div className="profile-field">
            <label htmlFor="emp_id">Employee ID</label>
            <input
              id="emp_id"
              value={empId}
              onChange={(e) => setEmpId(e.target.value)}
              placeholder="Enter Employee ID(example:210001)"
            />
          </div>
          <button type="submit" disabled={loading}>
            {loading ? 'Loading...' : 'Load Profile'}
          </button>
        </form>
      </section>

      {error ? <p className="profile-error">{error}</p> : null}

      {profile ? (
        <main className="profile-grid">
          <section className="profile-card">
            <h2>Personal Details</h2>
            <div className="profile-kv">
              <span>Name</span>
              <strong>{safeValue(profile?.personal?.name)}</strong>
            </div>
            <div className="profile-kv">
              <span>Email</span>
              <strong>{safeValue(profile?.personal?.email)}</strong>
            </div>
            <div className="profile-kv">
              <span>Department</span>
              <strong>{safeValue(profile?.personal?.department)}</strong>
            </div>
            <div className="profile-kv">
              <span>Status</span>
              <strong>{safeValue(profile?.personal?.status)}</strong>
            </div>
          </section>

          <section className="profile-card">
            <h2>Bank Details</h2>
            <div className="profile-kv">
              <span>Bank Name</span>
              <strong>{safeValue(profile?.bank?.bank_name)}</strong>
            </div>
            <div className="profile-kv">
              <span>Account Number</span>
              <strong>{safeValue(profile?.bank?.account_number)}</strong>
            </div>
            <div className="profile-kv">
              <span>IFSC</span>
              <strong>{safeValue(profile?.bank?.ifsc)}</strong>
            </div>
          </section>

          <section className="profile-card">
            <h2>Compliance Details</h2>
            <div className="profile-kv">
              <span>PAN</span>
              <strong>{safeValue(profile?.compliance?.pan)}</strong>
            </div>
            <div className="profile-kv">
              <span>Aadhar</span>
              <strong>{safeValue(profile?.compliance?.aadhar)}</strong>
            </div>
            <div className="profile-kv">
              <span>PF</span>
              <strong>{safeValue(profile?.compliance?.pf)}</strong>
            </div>
          </section>

          <section className="profile-card profile-card-wide">
            <h2>CTC Timeline</h2>
            {profile?.ctc_timeline?.length ? (
              <ol className="profile-timeline">
                {profile.ctc_timeline.map((item, idx) => (
                  <li key={`${item.effective_date}-${idx}`}>
                    <div className="profile-timeline-head">
                      <strong>INR {safeValue(item.ctc_amount)}</strong>
                      <span>{safeValue(item.effective_date)}</span>
                    </div>
                    <p>{safeValue(item.notes)}</p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="profile-empty">No CTC records found</p>
            )}
          </section>
        </main>
      ) : null}
    </div>
  )
}

export default ProfilePage
