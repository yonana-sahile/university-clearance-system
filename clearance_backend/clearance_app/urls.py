from django.urls import path
from . import views, ai_views

urlpatterns = [
    path('public/track', views.public_track),
    path('public/offices', views.public_offices),          # ✅ NEW: public Office Directory (dynamic, no auth)
    path('public/checklist', views.public_checklist),
    path('student/dashboard', views.student_dashboard),
    path('student/forms', views.student_forms),
    path('forms/submit', views.submit_form),
    path('forms/create', views.submit_form),  # Alias
    path('forms/<int:form_id>/sign-cost-sharing', views.sign_cost_sharing),
    path('forms', views.list_forms),
    path('disputes', views.disputes),
    path('appointments', views.appointments),
    path('staff/action/<int:form_id>', views.staff_action),
    path('staff/<int:form_id>/action', views.staff_action),
    path('admin/workflow', views.admin_workflow_steps),
    path('admin/workflow/<int:pk>', views.admin_workflow_step_detail),
    path('staff/checklist', views.staff_checklist),
    path('staff/checklist/<int:pk>', views.staff_checklist_detail),
    path('student/exit-pass', views.student_exit_pass),
    path('student/exit-pass/<int:pk>', views.student_exit_pass_detail),
    path('dorm/exit-passes', views.dorm_exit_passes),
    path('dorm/exit-passes/<int:pk>/validate', views.dorm_validate_exit_pass),
    path('student/notifications', views.student_notifications),

    # Document Locker
    path('student/documents', views.student_documents),
    path('student/documents/<int:pk>', views.student_document_detail),
    path('staff/documents', views.staff_documents),
    path('staff/documents/<int:pk>/action', views.staff_document_action),

    # ✅ Staff disputes queue (dynamic for any workflow role)
    path('staff/disputes', views.staff_disputes),
    path('staff/disputes/<int:pk>/action', views.staff_dispute_action),

    # ✅ AI Clearance Assistant
    path('ai/chat', ai_views.ai_assistant_chat),
]
