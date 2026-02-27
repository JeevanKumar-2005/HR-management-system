from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('hackathon', '0003_employee_phone_role'),
    ]

    operations = [
        migrations.AddField(
            model_name='employee',
            name='exit_reason',
            field=models.CharField(blank=True, default='', max_length=255),
        ),
        migrations.AddField(
            model_name='employee',
            name='last_working_day',
            field=models.DateField(blank=True, null=True),
        ),
    ]
