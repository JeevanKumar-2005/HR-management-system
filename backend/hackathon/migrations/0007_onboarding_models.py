from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('hackathon', '0006_seed_employee_profile_demo'),
    ]

    operations = [
        migrations.CreateModel(
            name='OnboardingChecklistStatus',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('emp_id', models.CharField(db_index=True, max_length=20)),
                ('item_key', models.CharField(choices=[('id_proof', 'ID Proof'), ('bank_proof', 'Bank Proof'), ('address_proof', 'Address Proof')], max_length=30)),
                ('is_completed', models.BooleanField(default=False)),
                ('completed_at', models.DateTimeField(blank=True, null=True)),
                ('updated_at', models.DateTimeField(auto_now=True)),
            ],
            options={
                'ordering': ['item_key'],
                'unique_together': {('emp_id', 'item_key')},
            },
        ),
        migrations.CreateModel(
            name='OnboardingDocument',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('emp_id', models.CharField(db_index=True, max_length=20)),
                ('item_key', models.CharField(choices=[('id_proof', 'ID Proof'), ('bank_proof', 'Bank Proof'), ('address_proof', 'Address Proof')], max_length=30)),
                ('document_value', models.CharField(max_length=255)),
                ('notes', models.CharField(blank=True, default='', max_length=255)),
                ('created_at', models.DateTimeField(auto_now_add=True)),
            ],
            options={
                'ordering': ['-created_at'],
            },
        ),
    ]
