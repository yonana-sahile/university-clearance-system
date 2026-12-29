import random
from django.db import transaction
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework.response import Response

from .models import (
    ClearanceForm, FormStatus, Dispute, Appointment,
    WorkflowStep, ClearanceApproval, ChecklistItem, PropertyExitPass,
    Notification, StudentDocument
)
from .serializers import (
    ClearanceFormSerializer, DisputeSerializer, AppointmentSerializer,
    WorkflowStepSerializer, ChecklistItemSerializer, PropertyExitPassSerializer,
    NotificationSerializer, StudentDocumentSerializer
)
from accounts.models import SystemSetting, normalize_role


# ============================================================
# HELPER: Safely coerce a value to float (or None on failure)
# ============================================================
def _parse_float(value):
    try:
        if value is None or value == '':
            return None
        return float(value)
    except (TypeError, ValueError):
        return None


# ============================================================
# HELPER FUNCTION: DYNAMIC NEXT STEP
# ============================================================
def get_next_workflow_step(form):
    last_approval = form.approvals.filter(
        status='approved',
        step__isnull=False
    ).order_by('-step__order', '-step_id').first()

    if last_approval and last_approval.step:
        return WorkflowStep.objects.filter(
            is_active=True,
            order__gt=last_approval.step.order
        ).order_by('order', 'id').first()
    else:
        return WorkflowStep.objects.filter(is_active=True).order_by('order', 'id').first()


# ============================================================
# STUDENT ENDPOINTS
# ============================================================

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def student_dashboard(request):
    forms = ClearanceForm.objects.filter(
        id_number=request.user.id_number
    ).order_by('-id')

    workflow = WorkflowStep.objects.filter(is_active=True).order_by('order', 'id')

    return Response({
        'forms': ClearanceFormSerializer(forms, many=True).data,
        'workflow': WorkflowStepSerializer(workflow, many=True).data,
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def student_forms(request):
    forms = ClearanceForm.objects.filter(
        id_number=request.user.id_number
    ).order_by('-id')
    return Response(ClearanceFormSerializer(forms, many=True).data)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def submit_form(request):
    data = request.data
    user = request.user

    system_settings = SystemSetting.get_settings()
    if not system_settings.is_clearance_open:
        return Response(
            {
                'detail': system_settings.locked_message or
                          'The clearance portal is currently locked by the administration. Please check back later.'
            },
            status=403
        )

    first_step = WorkflowStep.objects.filter(is_active=True).order_by('order', 'id').first()

    form = ClearanceForm.objects.create(
        student=user,
        full_name=user.full_name() or user.username,
        id_number=user.id_number or '',
        student_email=user.email or '',
        college=user.college.name if getattr(user, 'college', None) else '',
        department_name=user.department.name if getattr(user, 'department', None) else '',
        program_level=user.program_level or 'Undergraduate (B.Sc.)',
        enrollment_type=user.enrollment_type or 'Regular',
        year=user.current_year or '4th Year',
        semester=data.get('semester', ''),
        reason=data.get('reason', ''),
        pre_clearance_checks=data.get('pre_clearance_checks', {}),
        overall_status=FormStatus.IN_PROGRESS,
        current_step=first_step
    )
    return Response({
        'message': 'Clearance form submitted successfully!',
        'form': ClearanceFormSerializer(form).data,
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def sign_cost_sharing(request, form_id):
    try:
        form = ClearanceForm.objects.get(
            id=form_id,
            id_number=request.user.id_number
        )
    except ClearanceForm.DoesNotExist:
        return Response({'detail': 'Form not found.'}, status=404)

    guarantor_name = request.data.get('guarantor_name', '')
    guarantor_phone = request.data.get('guarantor_phone', '')
    guarantor_woreda = request.data.get('guarantor_woreda', '')

    cost_sharing_step = WorkflowStep.objects.filter(role_required='cooperationsharing').first()

    ClearanceApproval.objects.create(
        form=form,
        step=cost_sharing_step,
        approved_by=request.user,
        note=f"Cost sharing obligation contract Form CS-04 signed by student. Guarantor: {guarantor_name} ({guarantor_phone}), Residence: {guarantor_woreda}.",
        status='student_signed'
    )

    return Response({
        'message': 'Cost Sharing Promissory Note signed successfully!',
        'form': ClearanceFormSerializer(form).data,
    })


# ============================================================
# DISPUTES & APPOINTMENTS
# ============================================================

@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def disputes(request):
    if request.method == 'GET':
        qs = Dispute.objects.filter(student=request.user)
        return Response(DisputeSerializer(qs, many=True).data)

    ref = f"APP-2026-{random.randint(100, 999)}"
    dispute = Dispute.objects.create(
        student=request.user,
        ref=ref,
        department=request.data.get('department', ''),
        category=request.data.get('category', ''),
        reason=request.data.get('reason', ''),
        evidence=request.data.get('evidence', ''),
        status='under_review',
        resolution_note='Assigned to Dean of Students & Department Audit Committee',
    )
    return Response({
        'message': 'Dispute appeal submitted successfully!',
        'dispute': DisputeSerializer(dispute).data,
    }, status=201)


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def appointments(request):
    if request.method == 'GET':
        qs = Appointment.objects.filter(student=request.user)
        return Response(AppointmentSerializer(qs, many=True).data)

    ref = f"APT-{random.randint(100, 999)}"
    office_name = request.data.get('office_name', '')
    token = f"{office_name[:3].upper()}-T{random.randint(10, 99)}"
    apt = Appointment.objects.create(
        student=request.user,
        ref=ref,
        office_name=office_name,
        location=request.data.get('location', ''),
        date=request.data.get('date'),
        time_slot=request.data.get('time_slot', ''),
        purpose=request.data.get('purpose', ''),
        token_number=token,
        status='confirmed',
    )
    return Response({
        'message': 'Appointment booked successfully!',
        'appointment': AppointmentSerializer(apt).data,
    }, status=201)


# ============================================================
# STAFF ENDPOINTS
# ============================================================

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def list_forms(request):
    role = normalize_role(request.user.role)

    if role == 'student':
        forms = ClearanceForm.objects.filter(
            id_number=request.user.id_number
        ).order_by('-id')
    elif role == 'admin':
        forms = ClearanceForm.objects.all().order_by('-id')
    else:
        forms = ClearanceForm.objects.filter(
            current_step__role_required__iexact=role,
            overall_status=FormStatus.IN_PROGRESS
        ).order_by('-id')

        if role == 'departmenthead':
            if not request.user.department:
                return Response([])
            forms = forms.filter(department_name__iexact=request.user.department.name)

        elif role == 'registrar':
            if getattr(request.user, 'college', None):
                forms = forms.filter(college__iexact=request.user.college.name)

    return Response(ClearanceFormSerializer(forms, many=True).data)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def staff_action(request, form_id):
    try:
        form = ClearanceForm.objects.get(id=form_id)
    except ClearanceForm.DoesNotExist:
        return Response({'detail': 'Form not found.'}, status=404)

    current_step = form.current_step

    if not current_step:
        current_step = get_next_workflow_step(form)
        form.current_step = current_step

    user_role = normalize_role(request.user.role)
    step_role = normalize_role(current_step.role_required) if current_step else ''

    if not current_step or (user_role != step_role and user_role != 'admin'):
        return Response({'detail': 'You are not authorized to approve this stage.'}, status=403)

    if user_role == 'departmenthead':
        if not request.user.department or form.department_name.lower() != request.user.department.name.lower():
            return Response({'detail': 'This form belongs to another department.'}, status=403)

    if user_role == 'registrar':
        if getattr(request.user, 'college', None) and form.college.lower() != request.user.college.name.lower():
            return Response({'detail': 'This form belongs to another college.'}, status=403)

    action = (request.data.get('action') or 'approve').lower()
    note = request.data.get('note', '')
    office_name = current_step.name if current_step else 'Clearance Office'
    student_user = form.student

    if action == 'reject':
        form.overall_status = FormStatus.REJECTED
        form.can_resubmit = True
        ClearanceApproval.objects.create(
            form=form,
            step=current_step,
            approved_by=request.user,
            note=note,
            status='rejected'
        )
        form.save()

        # ✅ Dynamic notification for rejection
        if student_user:
            Notification.objects.create(
                user=student_user,
                title=f"Clearance Rejected by {office_name} ❌",
                message=(
                    f"Your clearance was rejected by {office_name}. "
                    f"Reason: {note or 'Please check with the office and resubmit.'}"
                ),
                type='error'
            )

        return Response({'message': 'Rejected successfully.'})

    ClearanceApproval.objects.create(
        form=form,
        step=current_step,
        approved_by=request.user,
        note=note,
        status='approved'
    )

    next_step = get_next_workflow_step(form)

    if next_step:
        form.current_step = next_step
        form.save()

        # ✅ Dynamic notification for approval + next office
        if student_user:
            Notification.objects.create(
                user=student_user,
                title=f"Clearance Approved by {office_name} ✅",
                message=(
                    f"Your clearance was approved by {office_name}. "
                    f"Next office: {next_step.name}."
                ),
                type='success'
            )

        return Response({
            'message': f'Approved! Moved to {next_step.name}.',
            'status': form.overall_status,
            'note': note,
        })
    else:
        form.current_step = None
        form.overall_status = FormStatus.CLEARED_BY_REGISTRAR
        form.save()

        # ✅ Dynamic notification for final clearance
        if student_user:
            Notification.objects.create(
                user=student_user,
                title="University Clearance Completed 🎉",
                message=(
                    f"Final clearance granted by {office_name}. "
                    f"You can now download your Digital Certificate."
                ),
                type='success'
            )

        return Response({
            'message': 'Final clearance granted!',
            'status': form.overall_status,
            'note': note,
        })


# ============================================================
# ✅ STAFF DISPUTE QUEUE (DYNAMIC BY WORKFLOW ROLE)
# ============================================================

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def staff_disputes(request):
    """
    Staff view of dispute appeals.
    - admin / studentaffairs → see ALL disputes
    - other roles → see disputes whose `department` matches a workflow
      step name for their role (dynamic — works for any role in workflow)
    """
    role = normalize_role(request.user.role)
    if role == 'student':
        return Response({'detail': 'Students cannot view the disputes queue.'}, status=403)

    if role in ('admin', 'studentaffairs'):
        qs = Dispute.objects.all().order_by('-created_at')
    else:
        step_names = list(
            WorkflowStep.objects.filter(
                role_required__iexact=role,
                is_active=True
            ).values_list('name', flat=True)
        )
        if step_names:
            qs = Dispute.objects.filter(department__in=step_names).order_by('-created_at')
        else:
            qs = Dispute.objects.none()

    return Response(DisputeSerializer(qs, many=True).data)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def staff_dispute_action(request, pk):
    """
    Staff resolves a dispute.
    Body: { action: 'grant' | 'reject' | 'hearing' | 'review', note: '...' }
    """
    role = normalize_role(request.user.role)
    if role == 'student':
        return Response({'detail': 'Students cannot act on disputes.'}, status=403)

    dispute = Dispute.objects.filter(id=pk).first()
    if not dispute:
        return Response({'detail': 'Dispute not found.'}, status=404)

    # Permission check — admin/studentaffairs can act on any; others only
    # disputes targeting their workflow step names
    if role not in ('admin', 'studentaffairs'):
        step_names = list(
            WorkflowStep.objects.filter(
                role_required__iexact=role,
                is_active=True
            ).values_list('name', flat=True)
        )
        if dispute.department not in step_names:
            return Response({'detail': 'This dispute belongs to another office.'}, status=403)

    action = (request.data.get('action') or '').lower()
    action_map = {
        'grant': 'granted',
        'reject': 'rejected',
        'hearing': 'hearing',
        'review': 'under_review',
    }
    if action not in action_map:
        return Response(
            {'detail': "action must be one of: grant, reject, hearing, review"},
            status=400
        )

    dispute.status = action_map[action]
    dispute.resolution_note = request.data.get('note', '')
    dispute.reviewed_by = request.user.get_full_name() or request.user.username
    dispute.save()

    # Notify the student
    if dispute.student:
        status_label = dispute.status.replace('_', ' ').title()
        Notification.objects.create(
            user=dispute.student,
            title=f"Dispute {dispute.ref} — {status_label}",
            message=(
                f"Your dispute against {dispute.department} has been marked "
                f"as '{status_label}'. {dispute.resolution_note}"
            ).strip(),
            type=('success' if action == 'grant'
                  else 'warning' if action in ('reject', 'hearing')
                  else 'info'),
        )

    return Response(DisputeSerializer(dispute).data)


# ============================================================
# ADMIN WORKFLOW MANAGEMENT
# ============================================================

@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def admin_workflow_steps(request):
    if normalize_role(request.user.role) != 'admin':
        return Response({'detail': 'Only admin allowed.'}, status=403)

    if request.method == 'GET':
        steps = WorkflowStep.objects.all().order_by('order', 'id')
        return Response(WorkflowStepSerializer(steps, many=True).data)

    name = (request.data.get('name') or '').strip()
    role = normalize_role(request.data.get('role_required'))

    if not name or not role:
        return Response({'detail': 'Step name and role are required.'}, status=400)

    with transaction.atomic():
        steps = list(WorkflowStep.objects.select_for_update().order_by('order', 'id'))

        try:
            requested_order = int(request.data.get('order'))
            if requested_order < 1:
                requested_order = 1
        except (TypeError, ValueError):
            requested_order = len(steps) + 1

        new_step = WorkflowStep(
            name=name,
            role_required=role,
            order=0,
            building=(request.data.get('building') or '').strip(),
            officer=(request.data.get('officer') or '').strip(),
            phone=(request.data.get('phone') or '').strip(),
            email=(request.data.get('email') or '').strip(),
            hours=(request.data.get('hours') or 'Mon - Fri: 8:30 AM - 5:00 PM').strip(),
            requirements=(request.data.get('requirements') or '').strip(),
            lat=_parse_float(request.data.get('lat')),
            lng=_parse_float(request.data.get('lng')),
        )
        index = min(max(requested_order - 1, 0), len(steps))
        steps.insert(index, new_step)
        new_step.save()

        for idx, step in enumerate(steps, start=1):
            if step.order != idx:
                step.order = idx
                step.save(update_fields=['order'])

    return Response(WorkflowStepSerializer(new_step).data, status=201)


@api_view(['DELETE', 'PATCH'])
@permission_classes([IsAuthenticated])
def admin_workflow_step_detail(request, pk):
    if normalize_role(request.user.role) != 'admin':
        return Response({'detail': 'Only admin allowed.'}, status=403)

    step = WorkflowStep.objects.filter(id=pk).first()
    if not step:
        return Response({'detail': 'Not found'}, status=404)

    if request.method == 'DELETE':
        with transaction.atomic():
            step.delete()
            steps = list(WorkflowStep.objects.order_by('order', 'id'))
            for idx, s in enumerate(steps, start=1):
                if s.order != idx:
                    s.order = idx
                    s.save(update_fields=['order'])
        return Response(status=204)

    if request.method == 'PATCH':
        with transaction.atomic():
            if 'name' in request.data:
                step.name = (request.data.get('name') or '').strip() or step.name
            if 'role_required' in request.data:
                step.role_required = normalize_role(request.data.get('role_required')) or step.role_required
            if 'is_active' in request.data:
                step.is_active = bool(request.data.get('is_active'))

            if 'building' in request.data:
                step.building = (request.data.get('building') or '').strip()
            if 'officer' in request.data:
                step.officer = (request.data.get('officer') or '').strip()
            if 'phone' in request.data:
                step.phone = (request.data.get('phone') or '').strip()
            if 'email' in request.data:
                step.email = (request.data.get('email') or '').strip()
            if 'hours' in request.data:
                step.hours = (request.data.get('hours') or '').strip()
            if 'requirements' in request.data:
                step.requirements = (request.data.get('requirements') or '').strip()
            if 'lat' in request.data:
                step.lat = _parse_float(request.data.get('lat'))
            if 'lng' in request.data:
                step.lng = _parse_float(request.data.get('lng'))

            step.save()

            if 'order' in request.data:
                try:
                    new_order = int(request.data.get('order'))
                except (TypeError, ValueError):
                    new_order = step.order

                other_steps = list(WorkflowStep.objects.exclude(id=step.id).order_by('order', 'id'))
                new_order = max(1, min(new_order, len(other_steps) + 1))
                other_steps.insert(new_order - 1, step)

                for idx, s in enumerate(other_steps, start=1):
                    if s.order != idx:
                        s.order = idx
                        s.save(update_fields=['order'])

        return Response(WorkflowStepSerializer(step).data)


# ============================================================
# PUBLIC TRACKING ENDPOINT (supports ID number AND QR certificate ID)
# ============================================================

@api_view(['GET'])
@permission_classes([AllowAny])
def public_track(request):
    id_number = (request.query_params.get('id_number') or '').strip()
    cert_query = (
        request.query_params.get('id')
        or request.query_params.get('certificate_id')
        or ''
    ).strip()

    form = None

    candidate = cert_query or (id_number if id_number.upper().startswith('MAU-CLR-') else '')
    if candidate:
        parts = candidate.split('-')
        try:
            form_id = int(parts[-1])
            form = ClearanceForm.objects.filter(id=form_id).first()
        except (ValueError, IndexError):
            form = None

    if not form and id_number:
        form = ClearanceForm.objects.filter(
            id_number__iexact=id_number
        ).order_by('-created_at').first()

    if not form:
        return Response({'found': False}, status=404)

    cert_year = form.created_at.year if form.created_at else timezone.now().year
    certificate_id = f"MAU-CLR-{cert_year}-{str(form.id).zfill(5)}"

    return Response({
        'found': True,
        'certificate_id': certificate_id,
        'full_name': form.full_name,
        'id_number': form.id_number,
        'department_name': form.department_name,
        'college': form.college,
        'program_level': form.program_level,
        'enrollment_type': form.enrollment_type,
        'status': form.overall_status,
    })


# ============================================================
# ✅ PUBLIC OFFICE DIRECTORY (works without login)
# ============================================================

@api_view(['GET'])
@permission_classes([AllowAny])
def public_offices(request):
    """
    Public Office Directory — active workflow steps with office info.
    Used by Home page, Header, Footer (logged-out) and StudentDashboard.
    Returns the same WorkflowStepSerializer shape as student_dashboard.
    """
    steps = WorkflowStep.objects.filter(is_active=True).order_by('order', 'id')
    return Response(WorkflowStepSerializer(steps, many=True).data)


# ============================================================
# DYNAMIC PRE-CLEARANCE CHECKLIST ENDPOINTS
# ============================================================

@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def staff_checklist(request):
    role = normalize_role(request.user.role)

    if request.method == 'GET':
        items = ChecklistItem.objects.filter(role=role, is_active=True).order_by('order', 'id')
        return Response(ChecklistItemSerializer(items, many=True).data)

    if request.method == 'POST':
        if role == 'student':
            return Response({'detail': 'Students cannot manage checklists.'}, status=403)

        item = ChecklistItem.objects.create(
            role=role,
            label=request.data.get('label'),
            description=request.data.get('description', ''),
            order=request.data.get('order', 1)
        )
        return Response(ChecklistItemSerializer(item).data, status=201)


@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def staff_checklist_detail(request, pk):
    role = normalize_role(request.user.role)
    if role == 'student':
        return Response({'detail': 'Students cannot manage checklists.'}, status=403)

    item = ChecklistItem.objects.filter(id=pk, role=role).first()
    if not item:
        return Response({'detail': 'Not found'}, status=404)
    item.delete()
    return Response(status=204)


@api_view(['GET'])
@permission_classes([AllowAny])
def public_checklist(request):
    items = ChecklistItem.objects.filter(is_active=True).order_by('role', 'order')
    return Response(ChecklistItemSerializer(items, many=True).data)


# ============================================================
# ✅ DYNAMIC PROPERTY EXIT PASS ENDPOINTS (FIXED)
# ============================================================

@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def student_exit_pass(request):
    if normalize_role(request.user.role) != 'student':
        return Response({'detail': 'Only students can request exit passes.'}, status=403)

    # ✅ Do NOT auto-create with legacy 'dormitory'; fetch existing pass only
    exit_pass = PropertyExitPass.objects.filter(student=request.user).first()

    if request.method == 'GET':
        if not exit_pass:
            return Response({
                'status': 'draft',
                'items': [],
                'target_department': '',
            })
        return Response(PropertyExitPassSerializer(exit_pass).data)

    items = request.data.get('items', [])
    if not items:
        return Response({'detail': 'You must add at least one item.'}, status=400)

    target = normalize_role(request.data.get('target_department') or '')

    if not target:
        # ✅ Dynamic fallback: prefer active dormitory_* step, otherwise first active step
        steps = WorkflowStep.objects.filter(is_active=True).order_by('order', 'id')
        dorm_step = steps.filter(role_required__istartswith='dormitory').first()
        first_step = dorm_step or steps.first()
        target = normalize_role(first_step.role_required) if first_step else 'dormitory'

    if not exit_pass:
        exit_pass = PropertyExitPass(student=request.user)

    exit_pass.target_department = target
    exit_pass.items = items
    exit_pass.status = 'pending'
    exit_pass.dorm_note = ''
    exit_pass.save()

    return Response({
        'message': 'Exit pass submitted for department validation.',
        'pass': PropertyExitPassSerializer(exit_pass).data
    })


@api_view(['PATCH'])
@permission_classes([IsAuthenticated])
def student_exit_pass_detail(request, pk):
    if normalize_role(request.user.role) != 'student':
        return Response({'detail': 'Only students can request exit passes.'}, status=403)

    exit_pass = PropertyExitPass.objects.filter(id=pk, student=request.user).first()
    if not exit_pass:
        return Response({'detail': 'Exit pass not found.'}, status=404)

    items = request.data.get('items', [])
    if not items:
        return Response({'detail': 'You must add at least one item.'}, status=400)

    if request.data.get('target_department'):
        exit_pass.target_department = normalize_role(request.data.get('target_department'))

    exit_pass.items = items
    exit_pass.status = 'pending'
    exit_pass.dorm_note = ''
    exit_pass.save()

    return Response({
        'message': 'Property list resubmitted for review.',
        'pass': PropertyExitPassSerializer(exit_pass).data
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def dorm_exit_passes(request):
    from django.db.models import Q

    role = normalize_role(request.user.role)
    if role == 'student':
        return Response({'detail': 'Students cannot view the staff queue.'}, status=403)

    passes = PropertyExitPass.objects.filter(status='pending').order_by('-created_at')

    if role != 'admin':
        if role.startswith('dormitory'):
            # ✅ dormitory_main also sees legacy 'dormitory' / 'dormitory_proctor' passes
            passes = passes.filter(
                Q(target_department__iexact=role) |
                Q(target_department__iexact='dormitory') |
                Q(target_department__iexact='dormitory_proctor')
            )
        else:
            passes = passes.filter(target_department__iexact=role)

    return Response(PropertyExitPassSerializer(passes, many=True).data)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def dorm_validate_exit_pass(request, pk):
    role = normalize_role(request.user.role)
    if role == 'student':
        return Response({'detail': 'Students cannot validate exit passes.'}, status=403)

    exit_pass = PropertyExitPass.objects.filter(id=pk).first()
    if not exit_pass:
        return Response({'detail': 'Exit pass not found.'}, status=404)

    target_role = normalize_role(exit_pass.target_department or 'dormitory')

    # ✅ Allow dormitory_* staff to validate legacy 'dormitory' / 'dormitory_proctor' passes
    allowed = (
        role == 'admin'
        or role == target_role
        or (role.startswith('dormitory') and target_role in ('dormitory', 'dormitory_proctor'))
    )
    if not allowed:
        return Response({'detail': 'This exit pass belongs to another office.'}, status=403)

    action = request.data.get('action')
    note = request.data.get('note', '')
    office_label = (exit_pass.target_department or 'dormitory').replace('_', ' ').title()

    if action == 'approve':
        exit_pass.status = 'approved'
        exit_pass.approved_by = request.user
        exit_pass.dorm_note = note

        Notification.objects.create(
            user=exit_pass.student,
            title="Property Exit Pass Approved ✅",
            message=f"Your property list has been validated by {office_label}. You can now print your Exit Pass.",
            type="success"
        )
    else:
        exit_pass.status = 'rejected'
        exit_pass.dorm_note = note

        Notification.objects.create(
            user=exit_pass.student,
            title="Property Exit Pass Rejected ❌",
            message=f"The {office_label} rejected your property list. Reason: {note}",
            type="error"
        )

    exit_pass.save()

    success_msg = "approved" if action == "approve" else "rejected"
    return Response({
        'message': f'Exit pass {success_msg} successfully.',
        'pass': PropertyExitPassSerializer(exit_pass).data
    })


# ============================================================
# NOTIFICATIONS ENDPOINT
# ============================================================

@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def student_notifications(request):
    if request.method == 'GET':
        notifs = Notification.objects.filter(user=request.user)[:20]
        return Response(NotificationSerializer(notifs, many=True).data)

    if request.method == 'POST':
        Notification.objects.filter(user=request.user, is_read=False).update(is_read=True)
        return Response({"status": "marked as read"})


# ============================================================
# STUDENT DOCUMENT LOCKER
# ============================================================

@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def student_documents(request):
    if normalize_role(request.user.role) != 'student':
        return Response({'detail': 'Only students can manage their locker.'}, status=403)

    if request.method == 'GET':
        docs = StudentDocument.objects.filter(student=request.user)
        return Response(
            StudentDocumentSerializer(docs, many=True, context={'request': request}).data
        )

    title = (request.data.get('title') or '').strip()
    target_department = normalize_role(request.data.get('target_department'))
    file_obj = request.FILES.get('file')

    if not title or not target_department or not file_obj:
        return Response(
            {'detail': 'Title, target department, and file are required.'},
            status=400
        )

    doc = StudentDocument.objects.create(
        student=request.user,
        title=title,
        target_department=target_department,
        file=file_obj,
        status='pending'
    )
    return Response(
        StudentDocumentSerializer(doc, context={'request': request}).data,
        status=201
    )


@api_view(['DELETE'])
@permission_classes([IsAuthenticated])
def student_document_detail(request, pk):
    doc = StudentDocument.objects.filter(id=pk, student=request.user).first()
    if not doc:
        return Response({'detail': 'Document not found.'}, status=404)

    if doc.status == 'verified':
        return Response(
            {'detail': 'Verified documents cannot be deleted.'},
            status=403
        )

    doc.delete()
    return Response(status=204)


# ============================================================
# STAFF DOCUMENT VERIFICATION
# ============================================================

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def staff_documents(request):
    role = normalize_role(request.user.role)
    if role == 'student':
        return Response({'detail': 'Students cannot view the staff queue.'}, status=403)

    if role == 'admin':
        docs = StudentDocument.objects.all().order_by('-uploaded_at')
    else:
        docs = StudentDocument.objects.filter(
            target_department__iexact=role
        ).order_by('-uploaded_at')

    return Response(
        StudentDocumentSerializer(docs, many=True, context={'request': request}).data
    )


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def staff_document_action(request, pk):
    role = normalize_role(request.user.role)
    doc = StudentDocument.objects.filter(id=pk).first()
    if not doc:
        return Response({'detail': 'Document not found.'}, status=404)

    if role != 'admin' and normalize_role(doc.target_department) != role:
        return Response({'detail': 'This document is for another office.'}, status=403)

    action = (request.data.get('action') or '').lower()
    if action not in ('verify', 'reject'):
        return Response(
            {'detail': "action must be 'verify' or 'reject'."},
            status=400
        )

    doc.status = 'verified' if action == 'verify' else 'rejected'
    doc.note = request.data.get('note', '')
    doc.save()

    Notification.objects.create(
        user=doc.student,
        title=f"Document {doc.status.capitalize()}",
        message=(
            f"Your document '{doc.title}' has been {doc.status} by "
            f"{role.replace('_', ' ')}."
        ),
        type='success' if doc.status == 'verified' else 'warning'
    )

    return Response(
        StudentDocumentSerializer(doc, context={'request': request}).data
    )