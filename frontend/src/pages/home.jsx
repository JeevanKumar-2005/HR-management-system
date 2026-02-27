import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { useAuth } from '../auth/AuthContext.jsx'
import {
  apiCreateEmployee,
  apiDeleteEmployee,
  apiExitEmployee,
  apiListEmployees,
  apiUpdateEmployee,
} from '../api/employeeApi.js'
import '../styles/Home.css'

const EMPTY_FORM = {
  emp_id: '',
  name: '',
  email: '',
  phone: '',
  department: '',
  role: 'Senior Developer',
  bank_name: '',
  account_number: '',
  ifsc: '',
  pan: '',
  aadhar: '',
  pf: '',
  ctc_amount: '',
  ctc_effective_date: '',
  ctc_notes: '',
}

function getInitials(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
  if (!parts.length) return 'NA'
  return parts.map((part) => part[0]?.toUpperCase() || '').join('')
}

function todayDateString() {
  return new Date().toISOString().slice(0, 10)
}

function HomePage() {
  const navigate = useNavigate()
  const { member, signOut } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const [activeView, setActiveView] = useState('list')
  const menuRef = useRef(null)

  const [employees, setEmployees] = useState([])
  const [loadingEmployees, setLoadingEmployees] = useState(true)
  const [listError, setListError] = useState('')
  const [searchText, setSearchText] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [departmentFilter, setDepartmentFilter] = useState('all')

  const [isPanelOpen, setIsPanelOpen] = useState(false)
  const [editEmpId, setEditEmpId] = useState('')
  const [form, setForm] = useState(EMPTY_FORM)
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const [isExitOpen, setIsExitOpen] = useState(false)
  const [exitSubmitting, setExitSubmitting] = useState(false)
  const uiRole = 'hr'
  const [exitData, setExitData] = useState({
    emp_id: '',
    last_working_day: todayDateString(),
    reason: '',
  })

  const loadEmployees = useCallback(async () => {
    setLoadingEmployees(true)
    setListError('')
    try {
      const data = await apiListEmployees()
      setEmployees(Array.isArray(data) ? data : [])
    } catch (err) {
      setListError(err?.message || 'Unable to load employees')
      toast.error(err?.message || 'Failed to load employees')
    } finally {
      setLoadingEmployees(false)
    }
  }, [])

  useEffect(() => {
    function onDocMouseDown(e) {
      if (!menuRef.current) return
      if (!menuRef.current.contains(e.target)) {
        setMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocMouseDown)
    return () => document.removeEventListener('mousedown', onDocMouseDown)
  }, [])

  useEffect(() => {
    loadEmployees()
  }, [loadEmployees])

  const departmentOptions = useMemo(() => {
    const set = new Set()
    employees.forEach((employee) => {
      if (employee.department) set.add(employee.department)
    })
    return ['all', ...Array.from(set)]
  }, [employees])

  const filteredEmployees = useMemo(() => {
    const q = searchText.trim().toLowerCase()
    return employees.filter((employee) => {
      if (statusFilter === 'active' && !employee.is_active) return false
      if (statusFilter === 'exited' && employee.is_active) return false
      if (departmentFilter !== 'all' && employee.department !== departmentFilter) return false
      if (!q) return true
      return [employee.emp_id, employee.name, employee.email, employee.phone]
        .some((value) => String(value || '').toLowerCase().includes(q))
    })
  }, [employees, searchText, statusFilter, departmentFilter])

  const stats = useMemo(() => {
    const total = employees.length
    const active = employees.filter((employee) => employee.is_active).length
    const exited = total - active
    return { total, active, exited }
  }, [employees])

  const canManage = uiRole === 'hr'

  async function onLogout() {
    await signOut()
    navigate('/auth')
  }

  function resetForm() {
    setEditEmpId('')
    setForm(EMPTY_FORM)
    setFormError('')
  }

  function openCreatePanel() {
    if (!canManage) return
    resetForm()
    setIsPanelOpen(true)
    setActiveView('add')
  }

  function openEditPanel(employee) {
    if (!canManage) return
    setEditEmpId(employee.emp_id)
    setForm({
      emp_id: employee.emp_id || '',
      name: employee.name || '',
      email: employee.email || '',
      phone: employee.phone || '',
      department: employee.department || '',
      role: employee.role || '',
      bank_name: '',
      account_number: '',
      ifsc: '',
      pan: '',
      aadhar: '',
      pf: '',
      ctc_amount: '',
      ctc_effective_date: '',
      ctc_notes: '',
    })
    setFormError('')
    setIsPanelOpen(true)
    setActiveView('add')
  }

  function onInputChange(e) {
    const { name, value } = e.target
    if (name === 'phone') {
      const phoneValue = String(value || '')
        .replace(/\D+/g, '')
        .slice(0, 10)
      setForm((prev) => ({ ...prev, [name]: phoneValue }))
      setFormError('')
      return
    }
    setForm((prev) => ({ ...prev, [name]: value }))
    setFormError('')
  }

  async function onSubmitForm(e) {
    e.preventDefault()
    if (!canManage) return
    if (submitting) return
    setSubmitting(true)
    setFormError('')

    try {
      if (editEmpId) {
        await apiUpdateEmployee(editEmpId, {
          name: (form.name || '').trim(),
          email: (form.email || '').trim(),
          phone: (form.phone || '').trim(),
          department: (form.department || '').trim(),
          role: (form.role || '').trim(),
        })
        toast.success('Employee updated successfully')
      } else {
        await apiCreateEmployee({
          emp_id: (form.emp_id || '').trim(),
          name: (form.name || '').trim(),
          email: (form.email || '').trim(),
          phone: (form.phone || '').trim(),
          department: (form.department || '').trim(),
          role: (form.role || '').trim(),
          bank: {
            bank_name: (form.bank_name || '').trim(),
            account_number: (form.account_number || '').trim(),
            ifsc: (form.ifsc || '').trim(),
          },
          compliance: {
            pan: (form.pan || '').trim(),
            aadhar: (form.aadhar || '').trim(),
            pf: (form.pf || '').trim(),
          },
          ctc: {
            amount: (form.ctc_amount || '').trim(),
            effective_date: (form.ctc_effective_date || '').trim(),
            notes: (form.ctc_notes || '').trim(),
          },
        })
        toast.success('Employee created successfully')
      }

      await loadEmployees()
      setIsPanelOpen(false)
      resetForm()
      setActiveView('list')
    } catch (err) {
      const message = err?.message || 'Unable to save employee'
      setFormError(message)
      toast.error(message)
    } finally {
      setSubmitting(false)
    }
  }

  function openExitModal(employee) {
    if (!canManage) return
    setExitData({
      emp_id: employee.emp_id,
      last_working_day: todayDateString(),
      reason: '',
    })
    setIsExitOpen(true)
  }

  async function onSubmitExit(e) {
    e.preventDefault()
    if (exitSubmitting) return

    if (!exitData.last_working_day) {
      toast.error('Last working day is required')
      return
    }

    setExitSubmitting(true)
    try {
      await apiExitEmployee(exitData.emp_id, {
        last_working_day: exitData.last_working_day,
        reason: (exitData.reason || '').trim(),
      })
      setEmployees((prev) =>
        prev.map((employee) =>
          employee.emp_id === exitData.emp_id
            ? {
                ...employee,
                is_active: false,
                end_date: exitData.last_working_day,
                last_working_day: exitData.last_working_day,
                exit_reason: exitData.reason,
              }
            : employee
        )
      )
      toast.success(`Employee ${exitData.emp_id} exited`)
      setIsExitOpen(false)
    } catch (err) {
      toast.error(err?.message || 'Unable to mark employee as exited')
    } finally {
      setExitSubmitting(false)
    }
  }

  async function onDeleteClick(empId) {
    if (!canManage) return
    if (submitting) return
    const shouldDelete = window.confirm(`Delete employee ${empId}? This cannot be undone.`)
    if (!shouldDelete) return

    const previousEmployees = employees
    setEmployees(previousEmployees.filter((employee) => employee.emp_id !== empId))

    try {
      await apiDeleteEmployee(empId)
      if (editEmpId === empId) {
        resetForm()
      }
      toast.success(`Employee ${empId} deleted`)
    } catch (err) {
      setEmployees(previousEmployees)
      toast.error(err?.message || 'Delete failed, restored employee row')
    }
  }

  return (
    <div className="hrms-shell">
      <header className="hrms-header">
        <div>
          <p className="hrms-kicker">Operations Console</p>
          <h1 className="hrms-brand">HRMS Portal</h1>
        </div>
        <div className="dropdown" ref={menuRef}>
          <button
            className="hrms-userbtn"
            type="button"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
          >
            <i className="bi bi-person-circle" />
          </button>
          <ul className={`dropdown-menu dropdown-menu-end hrms-dropdown${menuOpen ? ' show' : ''}`}>
            <li className="hrms-profile-head">
              <div className="hrms-userline">
                <span className="hrms-menu-avatar">{getInitials(member?.name || 'User')}</span>
                <div className="hrms-user-meta">
                  <div className="hrms-username">{member?.name || '--'}</div>
                  <div className="hrms-userdetail">{member?.email || '--'}</div>
                  <div className="hrms-userdetail">{member?.phone || '--'}</div>
                  <span className="hrms-role-chip">{uiRole.toUpperCase()}</span>
                </div>
              </div>
            </li>
            <li>
              <hr className="dropdown-divider" />
            </li>
            <li className="hrms-menu-footer">
              <button className="hrms-logout-btn" type="button" onClick={onLogout}>
                Logout
              </button>
            </li>
          </ul>
        </div>
      </header>

      <div className="hrms-layout">
        <aside className="hrms-sidebar">
          <button
            type="button"
            className={`hrms-nav ${activeView === 'dashboard' ? 'active' : ''}`}
            onClick={() => setActiveView('dashboard')}
          >
            <i className="bi bi-grid-1x2" />
            Dashboard
          </button>
          <button
            type="button"
            className={`hrms-nav ${activeView === 'list' ? 'active' : ''}`}
            onClick={() => setActiveView('list')}
          >
            <i className="bi bi-people" />
            Employees List
          </button>
          {canManage ? (
            <button type="button" className="hrms-nav" onClick={openCreatePanel}>
              <i className="bi bi-plus-circle" />
              Add Employee
            </button>
          ) : null}
          <button type="button" className="hrms-nav" onClick={() => navigate('/employees/profile')}>
            <i className="bi bi-person-vcard" />
            Employee Profile
          </button>
          <button type="button" className="hrms-nav" onClick={() => navigate('/employees/onboarding')}>
            <i className="bi bi-ui-checks-grid" />
            Onboarding
          </button>
          <button type="button" className="hrms-nav" onClick={() => navigate('/employees/hr-suite')}>
            <i className="bi bi-speedometer2" />
            HR Suite
          </button>
        </aside>

        <main className="hrms-main" aria-live="polite">
          {activeView === 'dashboard' ? (
            <section className="hrms-card">
              <h2 className="hrms-title">Dashboard</h2>
              <p className="hrms-subtitle">Current workforce snapshot</p>
              <div className="hrms-stats">
                <article className="hrms-stat">
                  <span>Total Employees</span>
                  <strong>{stats.total}</strong>
                </article>
                <article className="hrms-stat">
                  <span>Active</span>
                  <strong>{stats.active}</strong>
                </article>
                <article className="hrms-stat">
                  <span>Exited</span>
                  <strong>{stats.exited}</strong>
                </article>
              </div>
            </section>
          ) : null}

          <section className="hrms-card">
            <h2 className="hrms-title">Employees List</h2>
            <p className="hrms-subtitle">View, edit, exit, and delete employee records</p>

            <div className="hrms-filters">
              <div className="hrms-field">
                <input
                  id="search_text"
                  className="hrms-input"
                  placeholder=" "
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                />
                <label htmlFor="search_text">Search by ID, name, email, phone</label>
              </div>
              <div className="hrms-field">
                <select
                  id="status_filter"
                  className="hrms-input"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="all">All Status</option>
                  <option value="active">Active</option>
                  <option value="exited">Exited</option>
                </select>
                <label htmlFor="status_filter">Status</label>
              </div>
              <div className="hrms-field">
                <select
                  id="department_filter"
                  className="hrms-input"
                  value={departmentFilter}
                  onChange={(e) => setDepartmentFilter(e.target.value)}
                >
                  {departmentOptions.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept === 'all' ? 'All Departments' : dept}
                    </option>
                  ))}
                </select>
                <label htmlFor="department_filter">Department</label>
              </div>
            </div>

            <div className="hrms-listhead">
              <h3>Employees</h3>
              <div className="hrms-list-actions">
                <button className="hrms-btn hrms-btn-light" type="button" onClick={loadEmployees}>
                  Refresh
                </button>
                {canManage ? (
                  <button className="hrms-btn hrms-btn-primary" type="button" onClick={openCreatePanel}>
                    Add Employee
                  </button>
                ) : null}
              </div>
            </div>

            {listError ? <p className="text-danger mb-2">{listError}</p> : null}

            <div className="hrms-grid">
              <div className="hrms-grid-head">
                <span>Employee</span>
                <span>Email</span>
                <span>Department</span>
                <span>Role</span>
                <span>Status</span>
                <span className="text-end">Actions</span>
              </div>

              {loadingEmployees ? (
                <div className="hrms-skeleton-wrap">
                  {[...Array(5)].map((_, index) => (
                    <div key={index} className="hrms-skeleton-row">
                      <span className="hrms-skeleton shimmer" />
                      <span className="hrms-skeleton shimmer" />
                      <span className="hrms-skeleton shimmer" />
                      <span className="hrms-skeleton shimmer" />
                      <span className="hrms-skeleton shimmer" />
                      <span className="hrms-skeleton shimmer" />
                    </div>
                  ))}
                </div>
              ) : null}

              {!loadingEmployees && filteredEmployees.length ? (
                filteredEmployees.map((employee) => (
                  <article className="hrms-row" key={employee.emp_id}>
                    <div className="hrms-namecol">
                      <span className="hrms-avatar">{getInitials(employee.name)}</span>
                      <div>
                        <p className="hrms-name">{employee.name}</p>
                        <small className="text-muted">{employee.emp_id}</small>
                      </div>
                    </div>
                    <span>{employee.email}</span>
                    <span>{employee.department || '-'}</span>
                    <span>{employee.role || '-'}</span>
                    <span>
                      <span className={`hrms-badge ${employee.is_active ? 'active' : 'exited'}`}>
                        {employee.is_active ? 'Active' : 'Exited'}
                      </span>
                    </span>
                    <div className="hrms-row-actions">
                      <button
                        type="button"
                        className="hrms-icon-btn"
                        title="Profile"
                        onClick={() => navigate(`/employees/profile?empId=${encodeURIComponent(employee.emp_id)}`)}
                      >
                        <i className="bi bi-person-vcard" />
                      </button>
                      {canManage ? (
                        <>
                          <button
                            type="button"
                            className="hrms-icon-btn"
                            title="Edit"
                            onClick={() => openEditPanel(employee)}
                            disabled={!employee.is_active}
                          >
                            <i className="bi bi-pencil-square" />
                          </button>
                          <button
                            type="button"
                            className="hrms-icon-btn"
                            title="Exit"
                            onClick={() => openExitModal(employee)}
                            disabled={!employee.is_active}
                          >
                            <i className="bi bi-box-arrow-right" />
                          </button>
                          <button
                            type="button"
                            className="hrms-icon-btn danger"
                            title="Delete"
                            onClick={() => onDeleteClick(employee.emp_id)}
                          >
                            <i className="bi bi-trash3" />
                          </button>
                        </>
                      ) : null}
                    </div>
                  </article>
                ))
              ) : null}

              {!loadingEmployees && !filteredEmployees.length ? (
                <p className="hrms-empty">No employees found.</p>
              ) : null}
            </div>
          </section>
        </main>
      </div>

      <div
        className={`hrms-panel-overlay ${isPanelOpen && canManage ? 'show' : ''}`}
        onClick={() => {
          setIsPanelOpen(false)
          setActiveView('list')
        }}
      />
      <aside className={`hrms-panel ${isPanelOpen && canManage ? 'open' : ''}`} aria-hidden={!isPanelOpen}>
        <div className="hrms-panel-head">
          <h3>{editEmpId ? `Edit ${editEmpId}` : 'Add Employee'}</h3>
          <button
            type="button"
            className="hrms-icon-btn"
            onClick={() => {
              setIsPanelOpen(false)
              setActiveView('list')
            }}
          >
            <i className="bi bi-x-lg" />
          </button>
        </div>
        <form className="hrms-form" onSubmit={onSubmitForm}>
          <div className="hrms-field">
            <input
              id="emp_id"
              className="hrms-input"
              type="text"
              name="emp_id"
              placeholder=" "
              value={form.emp_id}
              onChange={onInputChange}
              disabled={Boolean(editEmpId) || submitting}
              required
            />
            <label htmlFor="emp_id">Employee ID</label>
          </div>
          <div className="hrms-field">
            <input
              id="name"
              className="hrms-input"
              type="text"
              name="name"
              placeholder=" "
              value={form.name}
              onChange={onInputChange}
              disabled={submitting}
              required
            />
            <label htmlFor="name">Name</label>
          </div>
          <div className="hrms-field">
            <input
              id="email"
              className="hrms-input"
              type="email"
              name="email"
              placeholder=" "
              value={form.email}
              onChange={onInputChange}
              disabled={submitting}
              required
            />
            <label htmlFor="email">Email</label>
          </div>
          <div className="hrms-field">
            <input
              id="phone"
              className="hrms-input"
              type="text"
              name="phone"
              placeholder=" "
              value={form.phone}
              onChange={onInputChange}
              disabled={submitting}
              maxLength={10}
              inputMode="numeric"
              pattern="[0-9]{0,10}"
            />
            <label htmlFor="phone">Phone</label>
          </div>
          <div className="hrms-field">
            <input
              id="department"
              className="hrms-input"
              type="text"
              name="department"
              placeholder=" "
              value={form.department}
              onChange={onInputChange}
              disabled={submitting}
              required
            />
            <label htmlFor="department">Department</label>
          </div>
          <div className="hrms-field">
            <input
              id="role"
              className="hrms-input"
              type="text"
              name="role"
              placeholder=" "
              value={form.role}
              onChange={onInputChange}
              disabled={submitting}
            />
            <label htmlFor="role">Role</label>
          </div>
          {!editEmpId ? (
            <>
              <div className="hrms-form-section">Bank Details (Optional)</div>
              <div className="hrms-field">
                <input
                  id="bank_name"
                  className="hrms-input"
                  type="text"
                  name="bank_name"
                  placeholder=" "
                  value={form.bank_name}
                  onChange={onInputChange}
                  disabled={submitting}
                />
                <label htmlFor="bank_name">Bank Name</label>
              </div>
              <div className="hrms-field">
                <input
                  id="account_number"
                  className="hrms-input"
                  type="text"
                  name="account_number"
                  placeholder=" "
                  value={form.account_number}
                  onChange={onInputChange}
                  disabled={submitting}
                />
                <label htmlFor="account_number">Account Number</label>
              </div>
              <div className="hrms-field">
                <input
                  id="ifsc"
                  className="hrms-input"
                  type="text"
                  name="ifsc"
                  placeholder=" "
                  value={form.ifsc}
                  onChange={onInputChange}
                  disabled={submitting}
                />
                <label htmlFor="ifsc">IFSC</label>
              </div>

              <div className="hrms-form-section">Compliance Details (Optional)</div>
              <div className="hrms-field">
                <input
                  id="pan"
                  className="hrms-input"
                  type="text"
                  name="pan"
                  placeholder=" "
                  value={form.pan}
                  onChange={onInputChange}
                  disabled={submitting}
                />
                <label htmlFor="pan">PAN</label>
              </div>
              <div className="hrms-field">
                <input
                  id="aadhar"
                  className="hrms-input"
                  type="text"
                  name="aadhar"
                  placeholder=" "
                  value={form.aadhar}
                  onChange={onInputChange}
                  disabled={submitting}
                />
                <label htmlFor="aadhar">Aadhar</label>
              </div>
              <div className="hrms-field">
                <input
                  id="pf"
                  className="hrms-input"
                  type="text"
                  name="pf"
                  placeholder=" "
                  value={form.pf}
                  onChange={onInputChange}
                  disabled={submitting}
                />
                <label htmlFor="pf">PF Number</label>
              </div>

              <div className="hrms-form-section">Initial CTC (Optional)</div>
              <div className="hrms-field">
                <input
                  id="ctc_amount"
                  className="hrms-input"
                  type="number"
                  name="ctc_amount"
                  placeholder=" "
                  value={form.ctc_amount}
                  onChange={onInputChange}
                  disabled={submitting}
                  min="0"
                  step="0.01"
                />
                <label htmlFor="ctc_amount">CTC Amount</label>
              </div>
              <div className="hrms-field">
                <input
                  id="ctc_effective_date"
                  className="hrms-input"
                  type="date"
                  name="ctc_effective_date"
                  value={form.ctc_effective_date}
                  onChange={onInputChange}
                  disabled={submitting}
                />
                <label htmlFor="ctc_effective_date">Effective Date</label>
              </div>
              <div className="hrms-field">
                <input
                  id="ctc_notes"
                  className="hrms-input"
                  type="text"
                  name="ctc_notes"
                  placeholder=" "
                  value={form.ctc_notes}
                  onChange={onInputChange}
                  disabled={submitting}
                />
                <label htmlFor="ctc_notes">CTC Notes</label>
              </div>
            </>
          ) : null}
          <div className="hrms-actions">
            <button className="hrms-btn hrms-btn-primary" type="submit" disabled={submitting}>
              {submitting ? 'Saving...' : editEmpId ? 'Update Employee' : 'Create Employee'}
            </button>
            <button
              className="hrms-btn hrms-btn-light"
              type="button"
              onClick={() => {
                setIsPanelOpen(false)
                setActiveView('list')
                resetForm()
              }}
            >
              Cancel
            </button>
          </div>
          {formError ? <p className="text-danger mb-0">{formError}</p> : null}
        </form>
      </aside>

      {isExitOpen && canManage ? (
        <div className="hrms-modal-wrap" role="dialog" aria-modal="true">
          <div className="hrms-modal">
            <div className="hrms-panel-head">
              <h3>Exit Employee {exitData.emp_id}</h3>
              <button type="button" className="hrms-icon-btn" onClick={() => setIsExitOpen(false)}>
                <i className="bi bi-x-lg" />
              </button>
            </div>
            <form className="hrms-form single-col" onSubmit={onSubmitExit}>
              <div className="hrms-field">
                <input
                  id="last_working_day"
                  className="hrms-input"
                  type="date"
                  value={exitData.last_working_day}
                  onChange={(e) => setExitData((prev) => ({ ...prev, last_working_day: e.target.value }))}
                  required
                />
                <label htmlFor="last_working_day">Last Working Day</label>
              </div>
              <div className="hrms-field">
                <textarea
                  id="exit_reason"
                  className="hrms-input hrms-textarea"
                  value={exitData.reason}
                  onChange={(e) => setExitData((prev) => ({ ...prev, reason: e.target.value }))}
                  rows={3}
                  placeholder=" "
                  required
                />
                <label htmlFor="exit_reason">Reason for Leaving</label>
              </div>
              <div className="hrms-actions">
                <button className="hrms-btn hrms-btn-primary" type="submit" disabled={exitSubmitting}>
                  {exitSubmitting ? 'Submitting...' : 'Confirm Exit'}
                </button>
                <button className="hrms-btn hrms-btn-light" type="button" onClick={() => setIsExitOpen(false)}>
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  )
}

export default HomePage
