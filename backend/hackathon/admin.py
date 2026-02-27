from django.contrib import admin
from .models import Employee

@admin.register(Employee)
class EmployeeAdmin(admin.ModelAdmin):
    list_display = (
        'emp_id',
        'name',
        'email',
        'phone',
        'department',
        'role',
        'is_active',
        'end_date',
        'created_at',
    )
    search_fields = ('emp_id', 'name', 'email', 'phone', 'department', 'role')
    list_filter = ('is_active', 'department', 'role')
