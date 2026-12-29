from django.conf import settings
from google import genai
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from .models import ClearanceForm, WorkflowStep
from payments.models import DueRecord, PaymentRecord


@api_view(['POST'])
@permission_classes([AllowAny])
def ai_assistant_chat(request):
    question = (request.data.get('message') or '').strip()
    if not question:
        return Response({'detail': 'message is required.'}, status=400)

    api_key = getattr(settings, 'GEMINI_API_KEY', '') or ''
    if not api_key:
        return Response(
            {'reply': 'AI assistant is not configured. Contact the admin.'},
            status=200,
        )

    # ---------- 1. Build structured JSON context ----------
    workflow_steps = list(
        WorkflowStep.objects.filter(is_active=True)
        .order_by('order', 'id')
        .values(
            'name', 'role_required', 'building', 'officer',
            'phone', 'email', 'hours', 'requirements'
        )
    )

    context = {
        'workflow_offices': workflow_steps,
    }

    user = request.user
    if user and user.is_authenticated:
        form = (
            ClearanceForm.objects.filter(id_number=user.id_number)
            .order_by('-id')
            .first()
        )

        approvals = []
        current_step = None
        if form:
            if form.current_step:
                current_step = {
                    'name': form.current_step.name,
                    'role_required': form.current_step.role_required,
                    'order': form.current_step.order,
                }
            approvals = [
                {
                    'step': a.step.name if a.step else None,
                    'status': a.status,
                    'note': a.note,
                    'approved_by': a.approved_by.full_name() if a.approved_by else None,
                }
                for a in form.approvals.all()
            ]

        payments = list(
            PaymentRecord.objects.filter(student=user)
            .values('transaction_id', 'department_type', 'amount', 'status', 'note')
        )
        dues = list(
            DueRecord.objects.filter(student_id=user.id_number)
            .values('description', 'amount', 'status', 'department_type')
        )

        context['student'] = {
            'name': user.full_name(),
            'id_number': user.id_number,
            'department': user.department.name if getattr(user, 'department', None) else None,
            'college': user.college.name if getattr(user, 'college', None) else None,
        }
        context['clearance'] = {
            'overall_status': form.overall_status if form else 'not_submitted',
            'current_step': current_step,
            'approvals': approvals,
        } if form else None
        context['payments'] = payments
        context['dues'] = dues

    # ---------- 2. Build prompt ----------
    prompt = (
        "You are the Mekdela Amba University clearance assistant. "
        "Answer the student using ONLY the JSON data below. "
        "If the answer is not in the data, say you don't know and suggest "
        "contacting the relevant office. Be short (2-4 sentences). "
        "Do not invent rules, statuses, or amounts.\n\n"
        f"DATA (JSON):\n{context}\n\n"
        f"STUDENT QUESTION:\n{question}"
    )

    # ---------- 3. Call Gemini via google-genai SDK ----------
    model_name = getattr(settings, 'GEMINI_MODEL', 'gemini-3.5-flash')
    try:
        client = genai.Client(api_key=api_key)
        response = client.models.generate_content(
            model=model_name,
            contents=prompt,
        )
        reply = (getattr(response, 'text', None) or '').strip() or 'Sorry, I could not generate a response.'
    except Exception as e:
        reply = f"AI error: {str(e)}"

    return Response({'reply': reply, 'context_used': context})
