import requests
import json
from django.conf import settings
from django.views.decorators.csrf import csrf_exempt
from django.http import HttpResponse
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework.response import Response
from django.utils import timezone

from .models import PaymentMethod, PaymentRecord, DueRecord
from .serializers import (
    PaymentMethodSerializer, PaymentRecordSerializer, DueRecordSerializer
)
from accounts.models import normalize_role


# ============================================================
# HELPERS
# ============================================================

def _clean_et_phone(phone):
    """Return a valid Ethiopian local phone format: 09XXXXXXXX or 07XXXXXXXX"""
    if not phone:
        return '0900000000'

    p = str(phone).strip().replace(' ', '').replace('-', '')

    if p.startswith('+251'):
        p = '0' + p[4:]
    elif p.startswith('251'):
        p = '0' + p[3:]

    # keep digits only
    p = ''.join(ch for ch in p if ch.isdigit())

    # if user saved 9XXXXXXXX (missing leading 0)
    if len(p) == 9 and p.startswith(('9', '7')):
        p = '0' + p

    if len(p) == 10 and p.startswith(('09', '07')):
        return p

    return '0900000000'


def _clean_email(email):
    if email and '@' in email and '.' in email.split('@')[-1]:
        return email.strip()
    return 'student@mau.edu.et'


def _frontend_base_url(request):
    """
    Resolve the frontend URL so Chapa return_url works on localhost AND Vercel.
    """
    origin = request.headers.get('Origin') or request.headers.get('Referer')
    if origin:
        return origin.split('/payment')[0].rstrip('/')
    return getattr(settings, 'FRONTEND_URL', 'http://localhost:5173').rstrip('/')


def _backend_base_url(request):
    """Build backend https URL for Chapa callback/webhook."""
    proto = request.headers.get('X-Forwarded-Proto') or request.scheme or 'https'
    host = request.get_host()
    return f"{proto}://{host}".rstrip('/')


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

    department_type = normalize_role(data.get('department_type') or 'librarian')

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
        'data': PaymentRecordSerializer(record).data,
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
        qs = PaymentRecord.objects.filter(
            status='pending',
            department_type__iexact=role
        )

    qs = qs.order_by('-id')
    return Response(PaymentRecordSerializer(qs, many=True).data)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def verified_payments(request):
    role = normalize_role(request.user.role)

    if role == 'student':
        qs = PaymentRecord.objects.exclude(status='pending').filter(student=request.user)
    elif role == 'admin':
        qs = PaymentRecord.objects.exclude(status='pending')
    else:
        qs = PaymentRecord.objects.exclude(status='pending').filter(
            department_type__iexact=role
        )

    qs = qs.order_by('-id')
    return Response(PaymentRecordSerializer(qs, many=True).data)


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

    if role != 'admin' and normalize_role(record.department_type) != role:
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
        'data': PaymentRecordSerializer(record).data,
    })


# ============================================================
# CHAPA AUTOMATED PAYMENT (ROBUST)
# ============================================================

@api_view(['POST'])
@permission_classes([IsAuthenticated])
def initiate_chapa_payment(request):
    """Creates a Chapa checkout URL and redirects the student."""

    # 1. Validate amount
    try:
        amount_val = float(request.data.get('amount') or 0)
    except (TypeError, ValueError):
        return Response({'detail': 'Invalid amount value.'}, status=400)

    if amount_val <= 0:
        return Response({'detail': 'Amount must be greater than 0.'}, status=400)

    amount_str = f"{amount_val:.2f}"

    # 2. Normalize dynamic department
    department = normalize_role(request.data.get('department_type') or 'librarian')

    # 3. Validate Chapa secret key
    secret_key = getattr(settings, 'CHAPA_SECRET_KEY', '') or ''
    if not secret_key.strip():
        return Response(
            {'detail': 'Chapa is not configured. Set CHAPA_SECRET_KEY in backend environment.'},
            status=400
        )

    # 4. Unique tx_ref
    tx_ref = f"MAU-CLR-{request.user.id_number or request.user.id}-{int(timezone.now().timestamp())}"

    # 5. URLs
    return_url = f"{_frontend_base_url(request)}/payment"
    callback_url = f"{_backend_base_url(request)}/api/payment/webhook/chapa"

    headers = {
        "Authorization": f"Bearer {secret_key}",
        "Content-Type": "application/json"
    }

    payload = {
        "amount": amount_str,
        "currency": "ETB",
        "email": _clean_email(request.user.email),
        "first_name": (request.user.first_name or "Student").strip()[:50],
        "last_name": (request.user.last_name or "User").strip()[:50],
        "phone_number": _clean_et_phone(request.user.phone),
        "tx_ref": tx_ref,
        "return_url": return_url,
        "callback_url": callback_url,
        "customization": {
            "title": "University Clearance Payment",
            "description": f"Payment for {department.replace('_', ' ')} dues"
        }
    }

    try:
        response = requests.post(
            "https://api.chapa.co/v1/transaction/initialize",
            json=payload,
            headers=headers,
            timeout=30
        )
    except requests.RequestException as e:
        return Response(
            {"detail": f"Payment gateway unreachable: {str(e)}"},
            status=502
        )

    if response.status_code == 200:
        data = response.json()
        PaymentRecord.objects.create(
            transaction_id=tx_ref,
            student=request.user,
            student_number=request.user.id_number or '',
            student_name=request.user.full_name(),
            department_type=department,
            amount=amount_val,
            payment_date=timezone.now().date(),
            status="pending",
            note="Automated Chapa Payment"
        )
        return Response({"checkout_url": data['data']['checkout_url']})

    # ✅ Log Chapa's actual 400 body in Django terminal
    print("CHAPA INIT ERROR:", response.status_code, response.text)

    chapa_error = response.text
    try:
        chapa_json = response.json()
        chapa_error = chapa_json.get('message') or chapa_error
    except Exception:
        pass

    return Response(
        {
            "detail": f"Chapa payment init failed: {chapa_error}",
            "details": response.text
        },
        status=400
    )


@csrf_exempt
def chapa_webhook(request):
    """Chapa calls this URL silently when payment succeeds."""
    if request.method == 'POST':
        try:
            webhook_data = json.loads(request.body)
            tx_ref = webhook_data.get('tx_ref')
            status_raw = (
                webhook_data.get('status')
                or webhook_data.get('event')
                or ''
            ).lower()

            try:
                payment = PaymentRecord.objects.get(transaction_id=tx_ref)
                if 'success' in status_raw:
                    payment.status = 'verified'
                    payment.verified_at = timezone.now()
                else:
                    payment.status = 'rejected'
                payment.save()
            except PaymentRecord.DoesNotExist:
                pass

            return HttpResponse(status=200)
        except Exception:
            return HttpResponse(status=400)

    return HttpResponse(status=405)