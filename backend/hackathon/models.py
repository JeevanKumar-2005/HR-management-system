from django.db import models

class Employee(models.Model):
    emp_id = models.CharField(max_length=20, unique=True)
    name = models.CharField(max_length=100)
    email = models.EmailField()
    phone = models.CharField(max_length=20, blank=True, default='')
    department = models.CharField(max_length=50)
    role = models.CharField(max_length=80, blank=True, default='')

    is_active = models.BooleanField(default=True)
    end_date = models.DateField(null=True, blank=True)
    last_working_day = models.DateField(null=True, blank=True)
    exit_reason = models.CharField(max_length=255, blank=True, default='')

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return self.emp_id


class EmployeeBankDetail(models.Model):
    employee = models.OneToOneField(Employee, on_delete=models.CASCADE, related_name='bank_detail')
    bank_name = models.CharField(max_length=100, blank=True, default='')
    account_number = models.CharField(max_length=40, blank=True, default='')
    ifsc_code = models.CharField(max_length=20, blank=True, default='')
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f'{self.employee.emp_id} bank'


class EmployeeComplianceDetail(models.Model):
    employee = models.OneToOneField(Employee, on_delete=models.CASCADE, related_name='compliance_detail')
    pan = models.CharField(max_length=20, blank=True, default='')
    aadhar = models.CharField(max_length=20, blank=True, default='')
    pf_number = models.CharField(max_length=30, blank=True, default='')
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f'{self.employee.emp_id} compliance'


class EmployeeCTCHistory(models.Model):
    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name='ctc_history')
    ctc_amount = models.DecimalField(max_digits=12, decimal_places=2)
    effective_date = models.DateField()
    notes = models.CharField(max_length=255, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['effective_date', 'created_at']

    def __str__(self):
        return f'{self.employee.emp_id} - {self.ctc_amount}'


class OnboardingChecklistStatus(models.Model):
    ITEM_ID_PROOF = 'id_proof'
    ITEM_BANK_PROOF = 'bank_proof'
    ITEM_ADDRESS_PROOF = 'address_proof'

    ITEM_CHOICES = [
        (ITEM_ID_PROOF, 'ID Proof'),
        (ITEM_BANK_PROOF, 'Bank Proof'),
        (ITEM_ADDRESS_PROOF, 'Address Proof'),
    ]

    # Keep emp_id as text so this works for both hackathon_employee and legacy emp_master mode.
    emp_id = models.CharField(max_length=20, db_index=True)
    item_key = models.CharField(max_length=30, choices=ITEM_CHOICES)
    is_completed = models.BooleanField(default=False)
    completed_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ('emp_id', 'item_key')
        ordering = ['item_key']

    def __str__(self):
        return f'{self.emp_id} - {self.item_key} - {self.is_completed}'


class OnboardingDocument(models.Model):
    emp_id = models.CharField(max_length=20, db_index=True)
    item_key = models.CharField(max_length=30, choices=OnboardingChecklistStatus.ITEM_CHOICES)
    # Beginner-friendly: store document details as text/reference string.
    document_value = models.CharField(max_length=255)
    notes = models.CharField(max_length=255, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.emp_id} - {self.item_key}'
