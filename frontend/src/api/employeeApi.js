import { httpJson } from './http.js'

export function apiCreateEmployee({
  emp_id,
  name,
  email,
  phone,
  department,
  role,
  bank,
  compliance,
  ctc,
}) {
  return httpJson('/employees/create/', {
    method: 'POST',
    body: { emp_id, name, email, phone, department, role, bank, compliance, ctc },
  })
}

export function apiListEmployees() {
  return httpJson('/employees/list/', {
    method: 'GET',
  })
}

export function apiUpdateEmployee(empId, { name, email, phone, department, role }) {
  return httpJson(`/employees/update/${empId}/`, {
    method: 'PUT',
    body: { name, email, phone, department, role },
  })
}

export function apiExitEmployee(empId, { last_working_day, reason }) {
  return httpJson(`/employees/exit/${empId}/`, {
    method: 'PATCH',
    body: { last_working_day, reason },
  })
}

export function apiDeleteEmployee(empId) {
  return httpJson(`/employees/delete/${empId}/`, {
    method: 'DELETE',
  })
}

export function apiGetEmployeeProfile(empId) {
  return httpJson(`/employees/profile/${empId}/`, {
    method: 'GET',
  })
}

export function apiGetOnboarding(empId) {
  return httpJson(`/employees/onboarding-api/${empId}/`, {
    method: 'GET',
  })
}

export function apiSubmitOnboardingDocument(empId, { item_key, document_value, notes }) {
  return httpJson(`/employees/onboarding-api/${empId}/`, {
    method: 'POST',
    body: { item_key, document_value, notes },
  })
}
