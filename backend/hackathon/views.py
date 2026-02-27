import json
import os
import re
from datetime import date
from decimal import Decimal, InvalidOperation

from django.http import HttpRequest, JsonResponse
from django.shortcuts import redirect, render
from django.views import View
from django.db import IntegrityError, connection, transaction
from django.utils import timezone
from django.contrib import messages

from .auth import (
    ExternalAuthError,
    create_signed_otp_challenge,
    create_signed_session,
    is_success_response,
    load_signed_otp_challenge,
    load_signed_session,
    post_form_json,
    require_env,
)

SYSTEM_NAME = 'isl'
REGISTER_ROLE = 'isl_user'
USE_EMP_MASTER = (os.getenv('USE_EMP_MASTER') or '').strip().lower() in {'1', 'true', 'yes'}


def _normalize_phone(raw: str) -> str:
    return re.sub(r'\D+', '', (raw or '').strip())


def _is_valid_phone(phone: str) -> bool:
    return len(phone or '') <= 10


def _friendly_integrity_error(exc: Exception) -> str:
    message = str(exc or '')
    lower = message.lower()
    if 'duplicate' in lower or 'unique' in lower:
        if 'pan' in lower:
            return 'PAN already exists.'
        if 'aadhaar' in lower or 'aadhar' in lower:
            return 'Aadhaar already exists.'
        if 'uan' in lower or 'pf' in lower:
            return 'PF already exists.'
        if 'email' in lower:
            return 'Email already exists.'
        if 'phone' in lower:
            return 'Phone number already exists.'
        if 'emp_id' in lower:
            return 'Employee ID already exists.'
        return 'Duplicate value found for a unique field. Please use different details.'
    return 'Unable to save employee due to a data integrity rule.'


def _split_name(full_name: str) -> tuple[str, str, str]:
    parts = [p for p in str(full_name or '').strip().split() if p]
    if not parts:
        return '', '', ''
    if len(parts) == 1:
        return parts[0], '', '-'
    if len(parts) == 2:
        return parts[0], '', parts[1]
    return parts[0], ' '.join(parts[1:-1]), parts[-1]


def _join_name(first_name: str, middle_name: str, last_name: str) -> str:
    return ' '.join([p for p in [first_name or '', middle_name or '', last_name or ''] if p]).strip()


def _resolve_employee_brief(emp_id: str):
    emp_id = str(emp_id or '').strip()
    if not emp_id:
        return None, 'Employee ID is required.'

    if USE_EMP_MASTER:
        if not emp_id.isdigit():
            return None, 'In emp_master mode, Employee ID must be numeric.'
        with connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT first_name, middle_name, last_name, end_date
                FROM emp_master
                WHERE emp_id = %s
                """,
                [int(emp_id)],
            )
            row = cursor.fetchone()
        if not row:
            return None, 'Employee not found.'
        first_name, middle_name, last_name, end_date = row
        return {
            'emp_id': emp_id,
            'name': _join_name(first_name, middle_name, last_name),
            'status': 'Completed' if end_date else 'Active',
        }, None

    try:
        employee = Employee.objects.get(emp_id=emp_id)
    except Employee.DoesNotExist:
        return None, 'Employee not found.'
    return {
        'emp_id': employee.emp_id,
        'name': employee.name,
        'status': 'Completed' if not employee.is_active else 'Active',
    }, None


def _ensure_onboarding_items(emp_id: str):
    for item_key, _ in OnboardingChecklistStatus.ITEM_CHOICES:
        OnboardingChecklistStatus.objects.get_or_create(
            emp_id=emp_id,
            item_key=item_key,
            defaults={'is_completed': False},
        )


def _get_unified_profile_payload(emp_id: str):
    if USE_EMP_MASTER:
        if not str(emp_id).isdigit():
            return None, JsonResponse({"error": "emp_id must be numeric in emp_master mode"}, status=400)

        with connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT
                  m.emp_id, m.first_name, m.middle_name, m.last_name, m.start_date, m.end_date,
                  he.email, he.phone, he.department, he.role
                FROM emp_master m
                LEFT JOIN hackathon_employee he ON he.emp_id = CAST(m.emp_id AS CHAR)
                WHERE m.emp_id = %s
                """,
                [int(emp_id)],
            )
            master = cursor.fetchone()
            if not master:
                return None, JsonResponse({"error": "Employee not found"}, status=404)

            cursor.execute(
                """
                SELECT bank_name, bank_acct_no, ifsc_code
                FROM emp_bank_info
                WHERE emp_id = %s
                LIMIT 1
                """,
                [int(emp_id)],
            )
            bank = cursor.fetchone()

            cursor.execute(
                """
                SELECT pan, aadhaar, uan_epf_acctno
                FROM emp_reg_info
                WHERE emp_id = %s
                LIMIT 1
                """,
                [int(emp_id)],
            )
            compliance = cursor.fetchone()

            cursor.execute(
                """
                SELECT ctc_amt, start_of_ctc, end_of_ctc, ext_title
                FROM emp_ctc_info
                WHERE emp_id = %s
                ORDER BY start_of_ctc ASC
                """,
                [int(emp_id)],
            )
            ctc_rows = cursor.fetchall()

        _, first_name, middle_name, last_name, _, end_date, email, phone, department, role = master
        ctc_timeline = [
            {
                "ctc_amount": str(row[0]),
                "effective_date": row[1].isoformat() if row[1] else None,
                "notes": row[3] or "",
                "end_date": row[2].isoformat() if row[2] else None,
            }
            for row in ctc_rows
        ]

        return {
            "emp_id": str(master[0]),
            "personal": {
                "name": _join_name(first_name, middle_name, last_name),
                "email": email,
                "department": department,
                "status": "Active" if end_date is None else "Exited",
                "phone": phone,
                "role": role,
            },
            "bank": {
                "bank_name": bank[0] if bank else None,
                "account_number": bank[1] if bank else None,
                "ifsc": bank[2] if bank else None,
            },
            "compliance": {
                "pan": compliance[0] if compliance else None,
                "aadhar": compliance[1] if compliance else None,
                "pf": compliance[2] if compliance else None,
            },
            "ctc_timeline": ctc_timeline,
        }, None

    try:
        employee = Employee.objects.get(emp_id=emp_id)
    except Employee.DoesNotExist:
        return None, JsonResponse({"error": "Employee not found"}, status=404)

    try:
        bank_detail = employee.bank_detail
    except EmployeeBankDetail.DoesNotExist:
        bank_detail = None

    try:
        compliance_detail = employee.compliance_detail
    except EmployeeComplianceDetail.DoesNotExist:
        compliance_detail = None

    ctc_timeline = [
        {
            "ctc_amount": str(ctc.ctc_amount),
            "effective_date": ctc.effective_date.isoformat() if ctc.effective_date else None,
            "notes": ctc.notes,
        }
        for ctc in employee.ctc_history.all().order_by("effective_date", "created_at")
    ]

    return {
        "emp_id": employee.emp_id,
        "personal": {
            "name": employee.name,
            "email": employee.email,
            "department": employee.department,
            "status": "Active" if employee.is_active else "Exited",
            "phone": employee.phone,
            "role": employee.role,
        },
        "bank": {
            "bank_name": bank_detail.bank_name if bank_detail else None,
            "account_number": bank_detail.account_number if bank_detail else None,
            "ifsc": bank_detail.ifsc_code if bank_detail else None,
        },
        "compliance": {
            "pan": compliance_detail.pan if compliance_detail else None,
            "aadhar": compliance_detail.aadhar if compliance_detail else None,
            "pf": compliance_detail.pf_number if compliance_detail else None,
        },
        "ctc_timeline": ctc_timeline,
    }, None


def _get_bearer_token(request: HttpRequest) -> str:
    auth_header = request.headers.get('Authorization')
    if not auth_header:
        return None

    prefix = 'Bearer '
    if not auth_header.startswith(prefix):
        return None

    token = auth_header[len(prefix) :].strip()
    return token 


def _get_session_payload(request: HttpRequest) -> dict:
    token = _get_bearer_token(request)
    if not token:
        return None
    try:
        return load_signed_session(token)
    except ExternalAuthError:
        return None


def _json_body(request: HttpRequest) -> dict:
    if not request.body:
        return {}
    try:
        return json.loads(request.body.decode('utf-8'))
    except json.JSONDecodeError:
        return {}


def _external_error_message(result: dict, default: str) -> str:
    return result.get('error') or result.get('message') or default


def _external_success_message(result: dict) -> str :
    message = (result.get('message') or result.get('status') or '').strip()
    return message or None


def _post_external_or_error(
    *,
    url_env: str,
    payload: dict[str, str],
    failure_status: int,
    failure_default_message: str,
) -> tuple[JsonResponse ]:
    try:
        url = require_env(url_env)
    except ExternalAuthError as exc:
        return None, JsonResponse({'error': str(exc)}, status=500)

    try:
        result = post_form_json(url=url, payload=payload)
    except ExternalAuthError as exc:
        return None, JsonResponse({'error': str(exc)}, status=502)

    if not is_success_response(result):
        message = _external_error_message(result, failure_default_message)
        return None, JsonResponse({'error': message}, status=failure_status)

    return result, None


class HealthView(View):
    def get(self, request: HttpRequest) -> JsonResponse:
        return JsonResponse({'status': 'ok'})


class ApiLoginView(View):
    def post(self, request: HttpRequest) -> JsonResponse:
        payload = _json_body(request)
        username_raw = (payload.get('username') or '').strip()
        password = (payload.get('password') or '').strip()

        if not username_raw or not password:
            return JsonResponse({'error': 'Please enter username and password.'}, status=400)

        result, error = _post_external_or_error(
            url_env='LOGIN_THROUGH_PASSWORD_URL',
            payload={
                'email': username_raw,
                'password': password,
                'system_name': SYSTEM_NAME,
            },
            failure_status=401,
            failure_default_message='Invalid username or password.',
        )
        if error:
            return error

        session_payload = {'email': username_raw}
        session_payload.update(result or {})
        raw_token, expires_at = create_signed_session(payload=session_payload)

        return JsonResponse(
            {
                'token': raw_token,
                'expires_at': expires_at.isoformat(),
                'user': {
                    'id': None,
                    'username': username_raw,
                },
            }
        )


class ApiForgotPasswordView(View):
    def post(self, request: HttpRequest) -> JsonResponse:
        payload = _json_body(request)
        email = (payload.get('email') or '').strip()
        password = (payload.get('password') or '').strip()

        if not email or not password:
            return JsonResponse({'error': 'Please enter email and password.'}, status=400)

        result, error = _post_external_or_error(
            url_env='FORGET_PASSWORD_URL',
            payload={
                'email': email,
                'password': password,
                'system_name': SYSTEM_NAME,
            },
            failure_status=400,
            failure_default_message='Unable to reset password.',
        )
        if error:
            return error

        return JsonResponse({'ok': True, 'message': _external_success_message(result or {})})


class ApiRegisterView(View):
    def post(self, request: HttpRequest) -> JsonResponse:
        payload = _json_body(request)
        display_name = (payload.get('display_name') or '').strip()
        email = (payload.get('email') or '').strip()
        phone_number = _normalize_phone(payload.get('phone_number') or '')
        password = (payload.get('password') or '').strip()

        if not display_name or not email or not phone_number or not password:
            return JsonResponse({'error': 'Please fill all required fields.'}, status=400)
        if not _is_valid_phone(phone_number):
            return JsonResponse({'error': 'Phone number cannot exceed 10 digits.'}, status=400)

        result, error = _post_external_or_error(
            url_env='REGISTER_URL',
            payload={
                'display_name': display_name,
                'email': email,
                'phone_number': phone_number,
                'password': password,
                'system_name': SYSTEM_NAME,
                'role': REGISTER_ROLE,
            },
            failure_status=400,
            failure_default_message='Unable to create account.',
        )
        if error:
            return error

        return JsonResponse({'ok': True, 'message': _external_success_message(result or {})})


class ApiMeView(View):
    def get(self, request: HttpRequest) -> JsonResponse:
        session_payload = _get_session_payload(request)
        if session_payload is None:
            return JsonResponse({'error': 'Unauthorized'}, status=401)

        email = (session_payload.get('email') or '').strip() or None

        return JsonResponse(
            {
                'user': {
                    'id': None,
                    'username': email,
                },
                'member': {
                    'id': None,
                    'name': session_payload.get('display_name'),
                    'email': email,
                    'phone': session_payload.get('phone_number'),
                },
            }
        )


class ApiLogoutView(View):
    def post(self, request: HttpRequest) -> JsonResponse:
        return JsonResponse({'ok': True})


class ApiOtpRequestView(View):
    def post(self, request: HttpRequest) -> JsonResponse:
        payload = _json_body(request)
        channel = (payload.get('channel') or '').strip().lower()
        phone = _normalize_phone(payload.get('phone') or payload.get('username') or '')
        email = (payload.get('email') or payload.get('username') or '').strip()

        if channel not in {'whatsapp', 'email'}:
            return JsonResponse({'error': 'Invalid OTP channel.'}, status=400)

        if channel == 'whatsapp' and not phone:
            return JsonResponse({'error': 'Please enter mobile number.'}, status=400)
        if channel == 'email' and not email:
            return JsonResponse({'error': 'Please enter email id.'}, status=400)

        identifier = email if channel == 'email' else phone
        result, error = _post_external_or_error(
            url_env='SEND_OTP_URL',
            payload={
                'email': identifier,
                'type': channel,
                'system_name': SYSTEM_NAME,
            },
            failure_status=400,
            failure_default_message='Unable to request key',
        )
        if error:
            return error

        challenge_id, expires_at = create_signed_otp_challenge(email=identifier, channel=channel)
        return JsonResponse({'challenge_id': challenge_id, 'expires_at': expires_at.isoformat()})


class ApiOtpVerifyView(View):
    def post(self, request: HttpRequest) -> JsonResponse:
        payload = _json_body(request)
        challenge_id = payload.get('challenge_id')
        otp = (payload.get('otp') or '').strip()

        if not challenge_id or not otp:
            return JsonResponse({'error': 'Please enter OTP.'}, status=400)

        try:
            otp_payload = load_signed_otp_challenge(str(challenge_id))
        except ExternalAuthError as exc:
            return JsonResponse({'error': str(exc)}, status=401)

        email = (otp_payload.get('email') or '').strip()
        result, error = _post_external_or_error(
            url_env='VERIFY_OTP_URL',
            payload={
                'email': email,
                'otp': otp,
                'system_name': SYSTEM_NAME,
            },
            failure_status=401,
            failure_default_message='Invalid or expired OTP.',
        )
        if error:
            return error

        session_payload = {'email': email}
        session_payload.update(result or {})
        raw_token, expires_at = create_signed_session(payload=session_payload)

        return JsonResponse(
            {
                'token': raw_token,
                'expires_at': expires_at.isoformat(),
                'user': {'id': None, 'username': email},
            }
        )
    
from django.http import JsonResponse, HttpRequest
from django.views import View
from .models import (
    Employee,
    EmployeeBankDetail,
    EmployeeComplianceDetail,
    EmployeeCTCHistory,
    OnboardingChecklistStatus,
    OnboardingDocument,
)

# =========================
# HEALTH CHECK
# =========================
class HealthView(View):
    def get(self, request: HttpRequest):
        return JsonResponse({"status": "ok"})


# =========================
# EMPLOYEE CRUD MANAGEMENT
# =========================

class EmployeeCreateView(View):
    def post(self, request: HttpRequest):
        data = _json_body(request)

        if USE_EMP_MASTER:
            emp_id_raw = str(data.get("emp_id") or "").strip()
            name = (data.get("name") or "").strip()
            email = (data.get("email") or "").strip()
            phone = _normalize_phone(data.get("phone") or "")
            department = (data.get("department") or "").strip()
            role = (data.get("role") or "").strip()

            # emp_master.emp_id is numeric, so validate early.
            if not emp_id_raw.isdigit() or not name:
                return JsonResponse(
                    {"error": "For emp_master mode, emp_id must be numeric and name is required"},
                    status=400,
                )
            if not _is_valid_phone(phone):
                return JsonResponse({"error": "Phone number cannot exceed 10 digits."}, status=400)

            emp_id = int(emp_id_raw)
            first_name, middle_name, last_name = _split_name(name)
            if not first_name or not last_name:
                return JsonResponse({"error": "Please enter full name (first and last name)"}, status=400)

            bank = data.get("bank") or {}
            compliance = data.get("compliance") or {}
            ctc = data.get("ctc") or {}
            pan = (compliance.get("pan") or "").strip()
            aadhar = (compliance.get("aadhar") or "").strip()
            pf = (compliance.get("pf") or "").strip()
            has_any_compliance = any([pan, aadhar, pf])
            if has_any_compliance and not all([pan, aadhar, pf]):
                return JsonResponse(
                    {"error": "PAN, Aadhar and PF are all required to save compliance."},
                    status=400,
                )

            try:
                with transaction.atomic():
                    with connection.cursor() as cursor:
                        cursor.execute("SELECT 1 FROM emp_master WHERE emp_id = %s", [emp_id])
                        if cursor.fetchone():
                            return JsonResponse({"error": "Employee ID already exists in emp_master"}, status=400)

                        cursor.execute(
                            """
                            INSERT INTO emp_master (emp_id, first_name, middle_name, last_name, start_date, end_date)
                            VALUES (%s, %s, %s, %s, %s, NULL)
                            """,
                            [emp_id, first_name, middle_name, last_name, date.today()],
                        )

                        # Save non-legacy fields used by current UI into hackathon_employee.
                        cursor.execute(
                            """
                            INSERT INTO hackathon_employee
                            (emp_id, name, email, phone, department, role, is_active, end_date, last_working_day, exit_reason, created_at, updated_at)
                            VALUES (%s, %s, %s, %s, %s, %s, 1, NULL, NULL, '', NOW(), NOW())
                            """,
                            [str(emp_id), name, email, phone, department, role],
                        )

                        if all([(bank.get("bank_name") or "").strip(), (bank.get("account_number") or "").strip(), (bank.get("ifsc") or "").strip()]):
                            cursor.execute("SELECT COALESCE(MAX(emp_bank_id), 0) + 1 FROM emp_bank_info")
                            next_bank_id = cursor.fetchone()[0]
                            cursor.execute(
                                """
                                INSERT INTO emp_bank_info (emp_bank_id, emp_id, bank_acct_no, ifsc_code, branch_name, bank_name)
                                VALUES (%s, %s, %s, %s, %s, %s)
                                """,
                                [
                                    next_bank_id,
                                    emp_id,
                                    (bank.get("account_number") or "").strip(),
                                    (bank.get("ifsc") or "").strip(),
                                    (bank.get("branch_name") or "Main Branch").strip(),
                                    (bank.get("bank_name") or "").strip(),
                                ],
                            )

                        if has_any_compliance:
                            cursor.execute("SELECT COALESCE(MAX(emp_reg_info_id), 0) + 1 FROM emp_reg_info")
                            next_reg_id = cursor.fetchone()[0]
                            cursor.execute(
                                """
                                INSERT INTO emp_reg_info (emp_reg_info_id, emp_id, pan, aadhaar, uan_epf_acctno, esi)
                                VALUES (%s, %s, %s, %s, %s, %s)
                                """,
                                [
                                    next_reg_id,
                                    emp_id,
                                    pan,
                                    aadhar,
                                    pf,
                                    (compliance.get("esi") or f"ESI-{emp_id}").strip(),
                                ],
                            )

                        if (ctc.get("amount") or "").strip():
                            try:
                                ctc_amount = int(Decimal(str(ctc.get("amount"))))
                            except (InvalidOperation, ValueError):
                                return JsonResponse({"error": "Invalid CTC amount"}, status=400)

                            start_of_ctc = (ctc.get("effective_date") or str(date.today())).strip()
                            cursor.execute("SELECT COALESCE(MAX(emp_ctc_id), 0) + 1 FROM emp_ctc_info")
                            next_ctc_id = cursor.fetchone()[0]
                            cursor.execute(
                                """
                                INSERT INTO emp_ctc_info (
                                  emp_ctc_id, emp_id, int_title, ext_title, main_level, sub_level, start_of_ctc, end_of_ctc, ctc_amt
                                )
                                VALUES (%s, %s, %s, %s, %s, %s, %s, NULL, %s)
                                """,
                                [
                                    next_ctc_id,
                                    emp_id,
                                    (ctc.get("int_title") or "Engineer").strip(),
                                    (ctc.get("notes") or "CTC Entry").strip(),
                                    int(ctc.get("main_level") or 1),
                                    (ctc.get("sub_level") or "A").strip()[:1],
                                    start_of_ctc,
                                    ctc_amount,
                                ],
                            )
            except IntegrityError as exc:
                return JsonResponse({"error": _friendly_integrity_error(exc)}, status=400)

            return JsonResponse({"message": "Employee created successfully in emp_master"})

        emp_id = data.get("emp_id")
        name = data.get("name")
        email = data.get("email")
        phone = _normalize_phone(data.get("phone") or "")
        department = data.get("department")
        role = data.get("role") or ""
        bank = data.get("bank") or {}
        compliance = data.get("compliance") or {}
        ctc = data.get("ctc") or {}

        if not emp_id or not name or not email or not department:
            return JsonResponse(
                {"error": "emp_id, name, email, department are required"},
                status=400
            )
        if not _is_valid_phone(phone):
            return JsonResponse({"error": "Phone number cannot exceed 10 digits."}, status=400)

        if Employee.objects.filter(emp_id=emp_id).exists():
            return JsonResponse(
                {"error": "Employee ID already exists"},
                status=400
            )

        ctc_amount = ctc.get("amount")
        ctc_effective_date = ctc.get("effective_date")
        ctc_notes = (ctc.get("notes") or "").strip()

        parsed_ctc_amount = None
        if ctc_amount not in (None, ""):
            try:
                parsed_ctc_amount = Decimal(str(ctc_amount))
            except (InvalidOperation, ValueError):
                return JsonResponse({"error": "Invalid CTC amount"}, status=400)

        parsed_ctc_effective_date = None
        if ctc_effective_date not in (None, ""):
            try:
                parsed_ctc_effective_date = date.fromisoformat(str(ctc_effective_date))
            except ValueError:
                return JsonResponse({"error": "Invalid CTC effective_date"}, status=400)

        if (parsed_ctc_amount is not None) ^ (parsed_ctc_effective_date is not None):
            return JsonResponse(
                {"error": "Provide both ctc.amount and ctc.effective_date"},
                status=400,
            )

        with transaction.atomic():
            employee = Employee.objects.create(
                emp_id=emp_id,
                name=name,
                email=email,
                phone=phone,
                department=department,
                role=role,
            )

            if any((bank.get("bank_name"), bank.get("account_number"), bank.get("ifsc"))):
                EmployeeBankDetail.objects.create(
                    employee=employee,
                    bank_name=(bank.get("bank_name") or "").strip(),
                    account_number=(bank.get("account_number") or "").strip(),
                    ifsc_code=(bank.get("ifsc") or "").strip(),
                )

            if any((compliance.get("pan"), compliance.get("aadhar"), compliance.get("pf"))):
                EmployeeComplianceDetail.objects.create(
                    employee=employee,
                    pan=(compliance.get("pan") or "").strip(),
                    aadhar=(compliance.get("aadhar") or "").strip(),
                    pf_number=(compliance.get("pf") or "").strip(),
                )

            if parsed_ctc_amount is not None and parsed_ctc_effective_date is not None:
                EmployeeCTCHistory.objects.create(
                    employee=employee,
                    ctc_amount=parsed_ctc_amount,
                    effective_date=parsed_ctc_effective_date,
                    notes=ctc_notes,
                )

        return JsonResponse({"message": "Employee created successfully"})


class EmployeeListView(View):
    def get(self, request: HttpRequest):
        if USE_EMP_MASTER:
            with connection.cursor() as cursor:
                cursor.execute(
                    """
                    SELECT
                      m.emp_id, m.first_name, m.middle_name, m.last_name, m.start_date, m.end_date,
                      he.email, he.phone, he.department, he.role
                    FROM emp_master m
                    LEFT JOIN hackathon_employee he ON he.emp_id = CAST(m.emp_id AS CHAR)
                    ORDER BY m.emp_id DESC
                    """
                )
                rows = cursor.fetchall()

            data = []
            for emp_id, first_name, middle_name, last_name, start_date, end_date, email, phone, department, role in rows:
                data.append(
                    {
                        "emp_id": str(emp_id),
                        "name": _join_name(first_name, middle_name, last_name),
                        "email": email,
                        "phone": phone,
                        "department": department,
                        "role": role,
                        "is_active": end_date is None,
                        "created_at": start_date.isoformat() if start_date else None,
                        "end_date": end_date.isoformat() if end_date else None,
                        "last_working_day": end_date.isoformat() if end_date else None,
                        "exit_reason": None,
                    }
                )

            return JsonResponse(data, safe=False)

        employees = Employee.objects.all()
        data = []

        for e in employees:
            data.append({
                "emp_id": e.emp_id,
                "name": e.name,
                "email": e.email,
                "phone": e.phone,
                "department": e.department,
                "role": e.role,
                "is_active": e.is_active,
                "created_at": e.created_at.isoformat() if e.created_at else None,
                "end_date": e.end_date,
                "last_working_day": e.last_working_day,
                "exit_reason": e.exit_reason,
            })

        return JsonResponse(data, safe=False)


class EmployeeUpdateView(View):
    def put(self, request: HttpRequest, emp_id: str):
        data = _json_body(request)

        if USE_EMP_MASTER:
            if not str(emp_id).isdigit():
                return JsonResponse({"error": "emp_id must be numeric in emp_master mode"}, status=400)

            name = (data.get("name") or "").strip()
            email = (data.get("email") or "").strip()
            phone = _normalize_phone(data.get("phone") or "")
            department = (data.get("department") or "").strip()
            role = (data.get("role") or "").strip()
            if not _is_valid_phone(phone):
                return JsonResponse({"error": "Phone number cannot exceed 10 digits."}, status=400)
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1 FROM emp_master WHERE emp_id = %s", [int(emp_id)])
                if not cursor.fetchone():
                    return JsonResponse({"error": "Employee not found"}, status=404)

                if name:
                    first_name, middle_name, last_name = _split_name(name)
                    if first_name and last_name:
                        cursor.execute(
                            """
                            UPDATE emp_master
                            SET first_name = %s, middle_name = %s, last_name = %s
                            WHERE emp_id = %s
                            """,
                            [first_name, middle_name, last_name, int(emp_id)],
                        )

                cursor.execute("SELECT id FROM hackathon_employee WHERE emp_id = %s LIMIT 1", [str(emp_id)])
                he_row = cursor.fetchone()
                if he_row:
                    cursor.execute(
                        """
                        UPDATE hackathon_employee
                        SET name = %s, email = %s, phone = %s, department = %s, role = %s, updated_at = NOW()
                        WHERE id = %s
                        """,
                        [name, email, phone, department, role, he_row[0]],
                    )
                else:
                    cursor.execute(
                        """
                        INSERT INTO hackathon_employee
                        (emp_id, name, email, phone, department, role, is_active, end_date, last_working_day, exit_reason, created_at, updated_at)
                        VALUES (%s, %s, %s, %s, %s, %s, 1, NULL, NULL, '', NOW(), NOW())
                        """,
                        [str(emp_id), name, email, phone, department, role],
                    )

                bank = data.get("bank")
                if isinstance(bank, dict) and any([(bank.get("bank_name") or "").strip(), (bank.get("account_number") or "").strip(), (bank.get("ifsc") or "").strip()]):
                    cursor.execute("SELECT emp_bank_id FROM emp_bank_info WHERE emp_id = %s LIMIT 1", [int(emp_id)])
                    row = cursor.fetchone()
                    if row:
                        cursor.execute(
                            """
                            UPDATE emp_bank_info
                            SET bank_acct_no = %s, ifsc_code = %s, bank_name = %s, branch_name = %s
                            WHERE emp_bank_id = %s
                            """,
                            [
                                (bank.get("account_number") or "").strip(),
                                (bank.get("ifsc") or "").strip(),
                                (bank.get("bank_name") or "").strip(),
                                (bank.get("branch_name") or "Main Branch").strip(),
                                row[0],
                            ],
                        )
                    else:
                        cursor.execute("SELECT COALESCE(MAX(emp_bank_id), 0) + 1 FROM emp_bank_info")
                        next_bank_id = cursor.fetchone()[0]
                        cursor.execute(
                            """
                            INSERT INTO emp_bank_info (emp_bank_id, emp_id, bank_acct_no, ifsc_code, branch_name, bank_name)
                            VALUES (%s, %s, %s, %s, %s, %s)
                            """,
                            [
                                next_bank_id,
                                int(emp_id),
                                (bank.get("account_number") or "").strip(),
                                (bank.get("ifsc") or "").strip(),
                                (bank.get("branch_name") or "Main Branch").strip(),
                                (bank.get("bank_name") or "").strip(),
                            ],
                        )

            return JsonResponse({"message": "Employee updated successfully in emp_master"})

        try:
            emp = Employee.objects.get(emp_id=emp_id)
        except Employee.DoesNotExist:
            return JsonResponse({"error": "Employee not found"}, status=404)

        emp.name = data.get("name", emp.name)
        emp.email = data.get("email", emp.email)
        if "phone" in data:
            normalized_phone = _normalize_phone(data.get("phone") or "")
            if not _is_valid_phone(normalized_phone):
                return JsonResponse({"error": "Phone number cannot exceed 10 digits."}, status=400)
            emp.phone = normalized_phone
        emp.department = data.get("department", emp.department)
        emp.role = data.get("role", emp.role)
        emp.save()

        bank = data.get("bank")
        if isinstance(bank, dict):
            bank_obj, _ = EmployeeBankDetail.objects.get_or_create(employee=emp)
            if "bank_name" in bank:
                bank_obj.bank_name = (bank.get("bank_name") or "").strip()
            if "account_number" in bank:
                bank_obj.account_number = (bank.get("account_number") or "").strip()
            if "ifsc" in bank:
                bank_obj.ifsc_code = (bank.get("ifsc") or "").strip()
            bank_obj.save()

        compliance = data.get("compliance")
        if isinstance(compliance, dict):
            compliance_obj, _ = EmployeeComplianceDetail.objects.get_or_create(employee=emp)
            if "pan" in compliance:
                compliance_obj.pan = (compliance.get("pan") or "").strip()
            if "aadhar" in compliance:
                compliance_obj.aadhar = (compliance.get("aadhar") or "").strip()
            if "pf" in compliance:
                compliance_obj.pf_number = (compliance.get("pf") or "").strip()
            compliance_obj.save()

        ctc = data.get("ctc")
        if isinstance(ctc, dict):
            ctc_amount = ctc.get("amount")
            ctc_effective_date = ctc.get("effective_date")
            if ctc_amount not in (None, "") or ctc_effective_date not in (None, ""):
                if ctc_amount in (None, "") or ctc_effective_date in (None, ""):
                    return JsonResponse(
                        {"error": "Provide both ctc.amount and ctc.effective_date"},
                        status=400,
                    )

                try:
                    parsed_ctc_amount = Decimal(str(ctc_amount))
                except (InvalidOperation, ValueError):
                    return JsonResponse({"error": "Invalid CTC amount"}, status=400)

                try:
                    parsed_ctc_effective_date = date.fromisoformat(str(ctc_effective_date))
                except ValueError:
                    return JsonResponse({"error": "Invalid CTC effective_date"}, status=400)

                EmployeeCTCHistory.objects.create(
                    employee=emp,
                    ctc_amount=parsed_ctc_amount,
                    effective_date=parsed_ctc_effective_date,
                    notes=(ctc.get("notes") or "").strip(),
                )

        return JsonResponse({"message": "Employee updated successfully"})


class EmployeeExitView(View):
    def _exit_employee(self, request: HttpRequest, emp_id: str):
        data = _json_body(request)

        if USE_EMP_MASTER:
            if not str(emp_id).isdigit():
                return JsonResponse({"error": "emp_id must be numeric in emp_master mode"}, status=400)

            last_working_day = data.get("last_working_day")
            if not last_working_day:
                last_working_day = str(date.today())

            with connection.cursor() as cursor:
                cursor.execute("SELECT 1 FROM emp_master WHERE emp_id = %s", [int(emp_id)])
                if not cursor.fetchone():
                    return JsonResponse({"error": "Employee not found"}, status=404)

                cursor.execute(
                    "UPDATE emp_master SET end_date = %s WHERE emp_id = %s",
                    [last_working_day, int(emp_id)],
                )

            return JsonResponse({"message": "Employee exited successfully in emp_master"})

        last_working_day = data.get("last_working_day")
        reason = (data.get("reason") or "").strip()

        if not last_working_day:
            return JsonResponse({"error": "last_working_day is required"}, status=400)
        if not reason:
            return JsonResponse({"error": "reason is required"}, status=400)

        try:
            emp = Employee.objects.get(emp_id=emp_id)
        except Employee.DoesNotExist:
            return JsonResponse({"error": "Employee not found"}, status=404)

        emp.is_active = False
        emp.last_working_day = last_working_day
        emp.end_date = last_working_day
        emp.exit_reason = reason
        emp.save()

        return JsonResponse({"message": "Employee exited successfully"})

    def patch(self, request: HttpRequest, emp_id: str):
        return self._exit_employee(request, emp_id)

    def put(self, request: HttpRequest, emp_id: str):
        return self._exit_employee(request, emp_id)


class EmployeeDeleteView(View):
    def delete(self, request: HttpRequest, emp_id: str):
        if USE_EMP_MASTER:
            if not str(emp_id).isdigit():
                return JsonResponse({"error": "emp_id must be numeric in emp_master mode"}, status=400)

            with connection.cursor() as cursor:
                cursor.execute("SELECT 1 FROM emp_master WHERE emp_id = %s", [int(emp_id)])
                if not cursor.fetchone():
                    return JsonResponse({"error": "Employee not found"}, status=404)

                cursor.execute("DELETE FROM emp_bank_info WHERE emp_id = %s", [int(emp_id)])
                cursor.execute("DELETE FROM emp_reg_info WHERE emp_id = %s", [int(emp_id)])
                cursor.execute("DELETE FROM emp_ctc_info WHERE emp_id = %s", [int(emp_id)])
                cursor.execute("DELETE FROM emp_master WHERE emp_id = %s", [int(emp_id)])

            return JsonResponse({"message": "Employee deleted successfully from emp_master"})

        try:
            emp = Employee.objects.get(emp_id=emp_id)
        except Employee.DoesNotExist:
            return JsonResponse({"error": "Employee not found"}, status=404)

        emp.delete()
        return JsonResponse({"message": "Employee deleted successfully"})


class EmployeeProfileView(View):
    def get(self, request: HttpRequest, emp_id: str):
        payload, error = _get_unified_profile_payload(emp_id)
        if error:
            return error
        return JsonResponse(payload)


class EmployeeProfilePageView(View):
    def get(self, request: HttpRequest, emp_id: str):
        payload, error = _get_unified_profile_payload(emp_id)
        if error:
            return error

        context = {
            "emp_id": payload.get("emp_id"),
            "personal": payload.get("personal") or {},
            "bank": payload.get("bank") or {},
            "compliance": payload.get("compliance") or {},
            "ctc_timeline": payload.get("ctc_timeline") or [],
        }
        return render(request, "employee_profile.html", context)


def _build_onboarding_payload(emp_id: str):
    employee_brief, error = _resolve_employee_brief(emp_id)
    if error:
        return None, JsonResponse({'error': error}, status=404)

    emp_id = str(employee_brief['emp_id'])
    _ensure_onboarding_items(emp_id)

    statuses = list(
        OnboardingChecklistStatus.objects.filter(emp_id=emp_id).order_by('item_key')
    )
    documents = list(
        OnboardingDocument.objects.filter(emp_id=emp_id).order_by('-created_at')
    )

    latest_doc_by_item = {}
    for doc in documents:
        if doc.item_key not in latest_doc_by_item:
            latest_doc_by_item[doc.item_key] = doc

    checklist_rows = []
    for status in statuses:
        latest_doc = latest_doc_by_item.get(status.item_key)
        checklist_rows.append(
            {
                'item_key': status.item_key,
                'item_label': dict(OnboardingChecklistStatus.ITEM_CHOICES).get(status.item_key, status.item_key),
                'is_completed': status.is_completed,
                'completed_at': status.completed_at,
                'latest_document': latest_doc,
                'latest_document_value': latest_doc.document_value if latest_doc else None,
                'latest_document_notes': latest_doc.notes if latest_doc else None,
            }
        )

    completed_count = len([row for row in checklist_rows if row['is_completed']])
    total_count = len(checklist_rows)
    progress_percent = int((completed_count / total_count) * 100) if total_count else 0

    return {
        'employee': employee_brief,
        'checklist_rows': checklist_rows,
        'completed_count': completed_count,
        'total_count': total_count,
        'progress_percent': progress_percent,
    }, None


class OnboardingChecklistView(View):
    def get(self, request: HttpRequest, emp_id: str):
        payload, error = _build_onboarding_payload(emp_id)
        if error:
            return error
        return render(request, 'onboarding_checklist.html', payload)

    def post(self, request: HttpRequest, emp_id: str):
        employee_brief, error = _resolve_employee_brief(emp_id)
        if error:
            return JsonResponse({'error': error}, status=404)

        emp_id = str(employee_brief['emp_id'])
        item_key = (request.POST.get('item_key') or '').strip()
        document_value = (request.POST.get('document_value') or '').strip()
        notes = (request.POST.get('notes') or '').strip()

        valid_items = {choice[0] for choice in OnboardingChecklistStatus.ITEM_CHOICES}
        if item_key not in valid_items:
            messages.error(request, 'Invalid checklist item selected.')
            return redirect(request.path)

        if not document_value:
            messages.error(request, 'Please enter document details before submitting.')
            return redirect(request.path)

        OnboardingDocument.objects.create(
            emp_id=emp_id,
            item_key=item_key,
            document_value=document_value,
            notes=notes,
        )

        status_obj, _ = OnboardingChecklistStatus.objects.get_or_create(
            emp_id=emp_id,
            item_key=item_key,
        )
        status_obj.is_completed = True
        status_obj.completed_at = timezone.now()
        status_obj.save(update_fields=['is_completed', 'completed_at', 'updated_at'])

        messages.success(request, 'Document submitted. Checklist status updated to Completed.')
        return redirect(request.path)


class OnboardingChecklistApiView(View):
    def get(self, request: HttpRequest, emp_id: str):
        payload, error = _build_onboarding_payload(emp_id)
        if error:
            return error

        checklist_rows = payload['checklist_rows']
        return JsonResponse(
            {
                'employee': payload['employee'],
                'completed_count': payload['completed_count'],
                'total_count': payload['total_count'],
                'progress_percent': payload['progress_percent'],
                'checklist_rows': [
                    {
                        'item_key': row['item_key'],
                        'item_label': row['item_label'],
                        'is_completed': row['is_completed'],
                        'completed_at': row['completed_at'].isoformat() if row['completed_at'] else None,
                        'latest_document_value': row['latest_document_value'],
                        'latest_document_notes': row['latest_document_notes'],
                    }
                    for row in checklist_rows
                ],
            }
        )

    def post(self, request: HttpRequest, emp_id: str):
        employee_brief, error = _resolve_employee_brief(emp_id)
        if error:
            return JsonResponse({'error': error}, status=404)

        payload = _json_body(request)
        emp_id = str(employee_brief['emp_id'])
        item_key = (payload.get('item_key') or '').strip()
        document_value = (payload.get('document_value') or '').strip()
        notes = (payload.get('notes') or '').strip()

        valid_items = {choice[0] for choice in OnboardingChecklistStatus.ITEM_CHOICES}
        if item_key not in valid_items:
            return JsonResponse({'error': 'Invalid checklist item selected.'}, status=400)
        if not document_value:
            return JsonResponse({'error': 'Please enter document details before submitting.'}, status=400)

        OnboardingDocument.objects.create(
            emp_id=emp_id,
            item_key=item_key,
            document_value=document_value,
            notes=notes,
        )
        status_obj, _ = OnboardingChecklistStatus.objects.get_or_create(
            emp_id=emp_id,
            item_key=item_key,
        )
        status_obj.is_completed = True
        status_obj.completed_at = timezone.now()
        status_obj.save(update_fields=['is_completed', 'completed_at', 'updated_at'])

        updated_payload, _ = _build_onboarding_payload(emp_id)
        return JsonResponse(
            {
                'message': 'Document submitted successfully.',
                'completed_count': updated_payload['completed_count'],
                'total_count': updated_payload['total_count'],
                'progress_percent': updated_payload['progress_percent'],
            }
        )


class EmployeeLiveView(View):
    def get(self, request: HttpRequest):
        employees = Employee.objects.all().order_by("-created_at")
        return render(request, "employee_live.html", {"employees": employees})
