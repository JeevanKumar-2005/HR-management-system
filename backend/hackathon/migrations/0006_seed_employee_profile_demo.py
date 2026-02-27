from django.db import migrations
from decimal import Decimal
from datetime import date


def seed_profile(apps, schema_editor):
    Employee = apps.get_model('hackathon', 'Employee')
    EmployeeBankDetail = apps.get_model('hackathon', 'EmployeeBankDetail')
    EmployeeComplianceDetail = apps.get_model('hackathon', 'EmployeeComplianceDetail')
    EmployeeCTCHistory = apps.get_model('hackathon', 'EmployeeCTCHistory')

    employee = Employee.objects.order_by('created_at').first()
    if not employee:
        employee = Employee.objects.create(
            emp_id='EMP001',
            name='Aarav Jain',
            email='aarav.jain@example.com',
            phone='9876543210',
            department='Engineering',
            role='Senior Developer',
            is_active=True,
        )

    EmployeeBankDetail.objects.get_or_create(
        employee=employee,
        defaults={
            'bank_name': 'HDFC Bank',
            'account_number': '50200012345678',
            'ifsc_code': 'HDFC0001234',
        },
    )
    EmployeeComplianceDetail.objects.get_or_create(
        employee=employee,
        defaults={
            'pan': 'ABCDE1234F',
            'aadhar': '123412341234',
            'pf_number': 'PF-2026-0001',
        },
    )

    if not EmployeeCTCHistory.objects.filter(employee=employee).exists():
        EmployeeCTCHistory.objects.create(
            employee=employee,
            ctc_amount=Decimal('550000.00'),
            effective_date=date(2024, 4, 1),
            notes='Initial CTC',
        )
        EmployeeCTCHistory.objects.create(
            employee=employee,
            ctc_amount=Decimal('620000.00'),
            effective_date=date(2025, 4, 1),
            notes='Annual increment',
        )
        EmployeeCTCHistory.objects.create(
            employee=employee,
            ctc_amount=Decimal('700000.00'),
            effective_date=date(2026, 1, 1),
            notes='Role revision',
        )


def unseed_profile(apps, schema_editor):
    pass


class Migration(migrations.Migration):

    dependencies = [
        ('hackathon', '0005_employee_profile_tables'),
    ]

    operations = [
        migrations.RunPython(seed_profile, unseed_profile),
    ]
