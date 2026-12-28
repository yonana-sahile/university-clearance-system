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


def _frontend_base_url(request):
    """
    Resolve the frontend URL dynamically so Chapa redirects work on
    localhost AND Vercel/Render production without hardcoding.
    Priority:
      1. Origin header sent by browser (e.g. https://xxx.vercel.app)
      2. Referer header
      3. settings.FRONTEND_URL if defined
      4. http://localhost:5173 fallback
    """
    origin = request.headers.get('Origin') or request.headers.get('Referer')
    if origin:
        # Strip path from Referer if present
        return origin.split('/payment')[0].rstrip('/')
    return getattr(settings, 'FRONTEND_URL', 'http://localhost:5173').rstrip('/')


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

    # ✅ Normalize dynamic department role (e.g. "Sport Officer" -> "sport_officer")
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
        # ✅ Dynamic staff role: only see payments targeted to their department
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
        # ✅ Dynamic staff role: only see their department's verified/rejected payments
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
    """Staff approves or rejects a submitted payment manually."""
    role = normalize_role(request.user.role)

    if role == 'student':
        return Response({'detail': 'Students cannot verify payments.'}, status=403)

    try:
        record = PaymentRecord.objects.get(id=payment_id)
    except PaymentRecord.DoesNotExist:
        return Response({'detail': 'Payment not found.'}, status=404)

    # ✅ Dynamic role authorization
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
# ✅ CHAPA AUTOMATED PAYMENT ENDPOINTS (DYNAMIC)
# ============================================================

@api_view(['POST'])
@permission_classes([IsAuthenticated])
def initiate_chapa_payment(request):
    """Creates a checkout URL and redirects the user to Chapa."""
    amount = request.data.get('amount', 350)

    # ✅ Normalize dynamic department role
    department = normalize_role(request.data.get('department_type') or 'librarian')

    # Generate a unique transaction reference
    tx_ref = f"MAU-CLR-{request.user.id_number or request.user.id}-{int(timezone.now().timestamp())}"

    # ✅ Dynamic return URL (works on localhost AND Vercel)
    return_url = f"{_frontend_base_url(request)}/payment"

    headers = {
        "Authorization": f"Bearer {settings.CHAPA_SECRET_KEY}",
        "Content-Type": "application/json"
    }

    payload = {
        "amount": str(amount),
        "currency": "ETB",
        "email": request.user.email or "student@mau.edu.et",
        "first_name": request.user.first_name or "Student",
        "last_name": request.user.last_name or "User",
        "phone_number": request.user.phone or "0900000000",
        "tx_ref": tx_ref,
        "return_url": return_url,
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
        return Response({"error": "Payment gateway unreachable", "details": str(e)}, status=502)

    if response.status_code == 200:
        data = response.json()

        # Save a pending record in DB with normalized department
        PaymentRecord.objects.create(
            transaction_id=tx_ref,
            student=request.user,
            student_number=request.user.id_number or '',
            student_name=request.user.full_name(),
            department_type=department,
            amount=amount,
            payment_date=timezone.now().date(),
            status="pending",
            note="Automated Chapa Payment"
        )

        return Response({"checkout_url": data['data']['checkout_url']})
    else:
        return Response(
            {"error": "Failed to initialize payment", "details": response.text},
            status=400
        )


@csrf_exempt
def chapa_webhook(request):
    """Chapa calls this URL silently in the background when a payment succeeds."""
    if request.method == 'POST':
        try:
            webhook_data = json.loads(request.body)
            tx_ref = webhook_data.get('tx_ref')
            status = (webhook_data.get('status') or '').lower()

            try:
                payment = PaymentRecord.objects.get(transaction_id=tx_ref)
                if status == 'success':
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