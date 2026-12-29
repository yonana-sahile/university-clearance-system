import json
import requests
from django.conf import settings
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.http import HttpResponse
from django.db.models import Q
from django.db.models.functions import Replace
from django.db.models import Value
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework.response import Response

from .models import PaymentMethod, PaymentRecord, DueRecord
from .serializers import (
    PaymentMethodSerializer, PaymentRecordSerializer, DueRecordSerializer
)
from accounts.models import normalize_role


# ============================================================
# HELPERS
# ============================================================

def _clean_chapa_key():
    key = getattr(settings, 'CHAPA_SECRET_KEY', '') or ''
    return key.strip().strip('"').strip("'")


def _clean_et_phone_intl(phone):
    if not phone:
        return '+251900000000'
    p = str(phone).strip().replace(' ', '').replace('-', '')
    if p.startswith('+251'):
        p = p[4:]
    elif p.startswith('251'):
        p = p[3:]
    elif p.startswith('0'):
        p = p[1:]
    p = ''.join(ch for ch in p if ch.isdigit())
    if len(p) == 9 and p.startswith(('9', '7')):
        return f'+251{p}'
    return '+251900000000'


def _clean_email(email):
    if email and '@' in email and '.' in email.split('@')[-1]:
        return email.strip()
    return 'student@mau.edu.et'


def _frontend_base_url(request):
    origin = request.headers.get('Origin') or request.headers.get('Referer')
    if origin:
        return origin.split('/payment')[0].rstrip('/')
    return getattr(settings, 'FRONTEND_URL', 'http://localhost:5173').rstrip('/')


def _backend_base_url(request):
    proto = request.headers.get('X-Forwarded-Proto') or request.scheme or 'https'
    host = request.get_host()
    return f"{proto}://{host}".rstrip('/')


def _canonical_department(raw_value):
    """
    Map whatever the student sent (step name, underscore variant, role slug)
    to the canonical `role_required` slug from WorkflowStep (if it matches).

    Examples:
      "Main Library"        -> "librarian"
      "Department Head"     -> "departmenthead"
      "department_head"     -> "departmenthead"
      "Sport Officer"       -> "sport_officer"
      "unknown_office"      -> "unknown_office" (normalized)
    """
    from clearance_app.models import WorkflowStep

    raw = (raw_value or '').strip()
    if not raw:
        return 'librarian'

    # 1. Exact step name match
    step = WorkflowStep.objects.filter(name__iexact=raw, is_active=True).first()
    if step and step.role_required:
        return normalize_role(step.role_required)

    norm_raw = normalize_role(raw)

    # 2. Exact normalized role match
    step = WorkflowStep.objects.filter(
        role_required__iexact=norm_raw, is_active=True
    ).first()
    if step and step.role_required:
        return normalize_role(step.role_required)

    # 3. Squashed match (ignore underscores) against workflow roles
    squashed = norm_raw.replace('_', '')
    for req in WorkflowStep.objects.filter(is_active=True).values_list('role_required', flat=True):
        if req and normalize_role(req).replace('_', '') == squashed:
            return normalize_role(req)

    return norm_raw or 'librarian'


def _payment_q_for_role(role):
    """
    Build a Q object matching PaymentRecord rows that belong to `role`.
    Includes:
      - exact canonical slug
      - squashed slug (underscores removed)
      - any active WorkflowStep.name / role_required that squashed-matches
    """
    from clearance_app.models import WorkflowStep

    role_norm = normalize_role(role)
    role_squashed = role_norm.replace('_', '')

    q = Q(department_type__iexact=role_norm) | Q(department_type__iexact=role_squashed)

    for name, req in WorkflowStep.objects.filter(is_active=True).values_list('name', 'role_required'):
        req_squashed = normalize_role(req or '').replace('_', '')
        if req_squashed and req_squashed == role_squashed:
            if name:
                nm = normalize_role(name)
                q |= Q(department_type__iexact=nm)
                q |= Q(department_type__iexact=nm.replace('_', ''))
            if req:
                rq = normalize_role(req)
                q |= Q(department_type__iexact=rq)
                q |= Q(department_type__iexact=rq.replace('_', ''))

    return q


def _filter_payments_for_role(qs, role):
    """Apply robust role matching (including underscore-insensitive compare)."""
    role_squashed = normalize_role(role).replace('_', '')
    q = _payment_q_for_role(role)
    qs = qs.annotate(dept_squashed=Replace('department_type', Value('_'), Value('')))
    return qs.filter(q | Q(dept_squashed__iexact=role_squashed))


# ============================================================
# PAYMENT METHODS / MANUAL PAYMENTS
# ============================================================

@api_view(['GET'])
@permission_classes([AllowAny])
def payment_methods(request):
    return Response(PaymentMethodSerializer(
        PaymentMethod.objects.filter(is_active=True), many=True
    ).data)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def submit_payment(request):
    data = request.data
    method = PaymentMethod.objects.filter(id=data.get('payment_method_id')).first()

    department_type = _canonical_department(data.get('department_type') or 'librarian')

    record = PaymentRecord.objects.create(
        transaction_id=data.get('transaction_id') or f"PAY-{int(timezone.now().timestamp())}",
        student=request.user,
        student_number=data.get('student_id') or request.user.id_number or '',
        student_name=data.get('student_name') or request.user.full_name(),
        department_type=department_type,
        amount=data.get('amount', 0),
        payment_method=method,
        payment_date=data.get('payment_date') or timezone.now().date(),
        phone_number=data.get('phone_number', ''),
        account_last_digits=data.get('account_last_digits', ''),
        note=data.get('note', ''),
        clearance_form_id=data.get('clearance_form_id'),
        status='pending',
    )
    return Response({
        'message': 'Payment submitted successfully for department verification!',
        'data': PaymentRecordSerializer(record, context={'request': request}).data,
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def pending_payments(request):
    role = normalize_role(request.user.role)

    if role == 'student':
        qs = PaymentRecord.objects.filter(status='pending', student=request.user)
    elif role == 'admin':
        qs = PaymentRecord.objects.filter(status='pending')
    else:
        qs = _filter_payments_for_role(
            PaymentRecord.objects.filter(status='pending'), role
        )

    qs = qs.order_by('-id')
    return Response(
        PaymentRecordSerializer(qs, many=True, context={'request': request}).data
    )


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def verified_payments(request):
    role = normalize_role(request.user.role)

    if role == 'student':
        qs = PaymentRecord.objects.exclude(status='pending').filter(student=request.user)
    elif role == 'admin':
        qs = PaymentRecord.objects.exclude(status='pending')
    else:
        qs = _filter_payments_for_role(
            PaymentRecord.objects.exclude(status='pending'), role
        )

    qs = qs.order_by('-id')
    return Response(
        PaymentRecordSerializer(qs, many=True, context={'request': request}).data
    )


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def dues_list(request):
    role = normalize_role(request.user.role)
    qs = DueRecord.objects.all()
    if role == 'student':
        qs = qs.filter(student_id=request.user.id_number)
    return Response(DueRecordSerializer(qs, many=True).data)


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def verify_payment(request, payment_id):
    role = normalize_role(request.user.role)

    if role == 'student':
        return Response({'detail': 'Students cannot verify payments.'}, status=403)

    try:
        record = PaymentRecord.objects.get(id=payment_id)
    except PaymentRecord.DoesNotExist:
        return Response({'detail': 'Payment not found.'}, status=404)

    if role != 'admin':
        allowed = _filter_payments_for_role(
            PaymentRecord.objects.filter(id=payment_id), role
        ).exists()
        if not allowed:
            return Response(
                {'detail': 'This payment belongs to another department.'},
                status=403
            )

    action = (request.data.get('action') or 'approve').lower()
    reason = request.data.get('reason', '')

    if action == 'approve':
        record.status = 'verified'
        record.verified_by = request.user
        record.verified_at = timezone.now()
    else:
        record.status = 'rejected'
        record.rejection_reason = reason

    record.save()

    action_word = 'approved' if action == 'approve' else 'rejected'
    return Response({
        'message': f'Payment {action_word} successfully!',
        'status': record.status,
        'data': PaymentRecordSerializer(record, context={'request': request}).data,
    })


# ============================================================
# CHAPA API V2 HOSTED CHECKOUT
# ============================================================

@api_view(['POST'])
@permission_classes([IsAuthenticated])
def initiate_chapa_payment(request):
    try:
        amount_etb = float(request.data.get('amount') or 0)
    except (TypeError, ValueError):
        return Response({'detail': 'Invalid amount value.'}, status=400)

    if amount_etb <= 0:
        return Response({'detail': 'Amount must be greater than 0.'}, status=400)

    amount_cents = int(round(amount_etb * 100))
    department = _canonical_department(request.data.get('department_type') or 'librarian')

    secret_key = _clean_chapa_key()
    if not secret_key:
        return Response(
            {'detail': 'Chapa is not configured. Set CHAPA_SECRET_KEY in backend environment.'},
            status=400
        )

    if not secret_key.startswith(('CHAPA_TEST_', 'CHAPA_LIVE_')):
        return Response(
            {
                'detail': (
                    'CHAPA_SECRET_KEY is not a Chapa v2 key. '
                    'Use CHAPA_TEST_PRIV_... from dashboard.chapa.global.'
                )
            },
            status=400
        )

    ref_base = (request.user.id_number or str(request.user.id))[-8:]
    merchant_reference = f"MAU{ref_base}{int(timezone.now().timestamp())}"[:20]
    idempotency_key = f"idem-{merchant_reference}"

    return_url = f"{_frontend_base_url(request)}/payment"
    callback_url = f"{_backend_base_url(request)}/api/payment/webhook/chapa"

    headers = {
        "Authorization": f"Bearer {secret_key}",
        "Content-Type": "application/json",
        "Idempotency-Key": idempotency_key,
    }

    payload = {
        "amount": amount_cents,
        "currency": "ETB",
        "merchant_reference": merchant_reference,
        "customer": {
            "first_name": (request.user.first_name or "Student").strip()[:50],
            "last_name": (request.user.last_name or "User").strip()[:50],
            "email": _clean_email(request.user.email),
            "phone_number": _clean_et_phone_intl(request.user.phone),
        },
        "callback_url": callback_url,
        "return_url": return_url,
        "customization": {
            "title": "University Clearance Payment",
            "description": f"Payment for {department.replace('_', ' ')} dues",
        },
    }

    try:
        response = requests.post(
            "https://api.chapa.global/v2/payments/hosted",
            json=payload,
            headers=headers,
            timeout=30,
        )
    except requests.RequestException as e:
        return Response(
            {"detail": f"Payment gateway unreachable: {str(e)}"},
            status=502,
        )

    if response.status_code in (200, 201):
        data = response.json()
        checkout_url = (data.get('data') or {}).get('checkout_url')

        if not checkout_url:
            return Response(
                {"detail": "Chapa did not return a checkout URL.", "details": response.text},
                status=400,
            )

        PaymentRecord.objects.create(
            transaction_id=merchant_reference,
            student=request.user,
            student_number=request.user.id_number or '',
            student_name=request.user.full_name(),
            department_type=department,
            amount=amount_etb,
            payment_date=timezone.now().date(),
            status="pending",
            note="Automated Chapa v2 Payment",
        )

        return Response({"checkout_url": checkout_url})

    print("CHAPA V2 INIT ERROR:", response.status_code, response.text)

    chapa_message = response.text
    try:
        chapa_json = response.json()
        chapa_message = chapa_json.get('message') or chapa_message
    except Exception:
        pass

    return Response(
        {
            "detail": f"Chapa payment init failed: {chapa_message}",
            "details": response.text,
        },
        status=400,
    )


# ============================================================
# CHAPA V2 WEBHOOK
# ============================================================

@csrf_exempt
def chapa_webhook(request):
    if request.method != 'POST':
        return HttpResponse(status=405)

    try:
        webhook_data = json.loads(request.body)

        # ✅ Chapa v2 sometimes nests payload under "data"
        payload = webhook_data.get('data') if isinstance(webhook_data.get('data'), dict) else webhook_data

        merchant_ref = (
            payload.get('merchant_reference')
            or payload.get('tx_ref')
            or webhook_data.get('merchant_reference')
            or webhook_data.get('tx_ref')
            or ''
        )
        status_raw = (
            payload.get('status')
            or payload.get('event')
            or webhook_data.get('status')
            or webhook_data.get('event')
            or ''
        ).lower()

        if merchant_ref:
            try:
                payment = PaymentRecord.objects.get(transaction_id=merchant_ref)
                if 'success' in status_raw or 'paid' in status_raw:
                    payment.status = 'verified'
                    payment.verified_at = timezone.now()
                elif 'fail' in status_raw or 'cancel' in status_raw:
                    payment.status = 'rejected'
                payment.save()
            except PaymentRecord.DoesNotExist:
                pass

        return HttpResponse(status=200)

    except Exception as e:
        print("CHAPA WEBHOOK ERROR:", e)
        return HttpResponse(status=400)