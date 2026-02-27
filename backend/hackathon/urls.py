from django.urls import path
from .views import (
    HealthView,
    ApiLoginView,
    ApiRegisterView,
    ApiForgotPasswordView,
    ApiOtpRequestView,
    ApiOtpVerifyView,
    ApiMeView,
    ApiLogoutView,
    EmployeeCreateView,
    EmployeeListView,
    EmployeeUpdateView,
    EmployeeExitView,
    EmployeeDeleteView,
    EmployeeProfileView,
    EmployeeProfilePageView,
    OnboardingChecklistView,
    OnboardingChecklistApiView,
    EmployeeLiveView,
)

urlpatterns = [
    path("", HealthView.as_view(), name="health"),

    # Auth APIs
    path("api/login", ApiLoginView.as_view()),
    path("api/register", ApiRegisterView.as_view()),
    path("api/forgot-password", ApiForgotPasswordView.as_view()),
    path("api/otp/request", ApiOtpRequestView.as_view()),
    path("api/otp/verify", ApiOtpVerifyView.as_view()),
    path("api/home", ApiMeView.as_view()),
    path("api/logout", ApiLogoutView.as_view()),

    # Employee CRUD
    path("employees/create/", EmployeeCreateView.as_view()),
    path("employees/list/", EmployeeListView.as_view()),
    path("employees/live/", EmployeeLiveView.as_view()),
    path("employees/update/<str:emp_id>/", EmployeeUpdateView.as_view()),
    path("employees/exit/<str:emp_id>/", EmployeeExitView.as_view()),
    path("employees/delete/<str:emp_id>/", EmployeeDeleteView.as_view()),
    path("employees/profile/<str:emp_id>/", EmployeeProfileView.as_view()),
    path("employees/profile-view/<str:emp_id>/", EmployeeProfilePageView.as_view()),
    path("employees/onboarding/<str:emp_id>/", OnboardingChecklistView.as_view(), name="employee_onboarding"),
    path("employees/onboarding-api/<str:emp_id>/", OnboardingChecklistApiView.as_view()),
]
