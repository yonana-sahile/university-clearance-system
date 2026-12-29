import time
from django.conf import settings
from google import genai
from google.genai import types as genai_types
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from .models import ClearanceForm, WorkflowStep
from payments.models import DueRecord, PaymentRecord


# ============================================================
# CONFIG
# ============================================================
# Default replacement model for new API keys; falls back across supported candidates.
DEFAULT_MODEL = "gemini-3.5-flash-lite"
FALLBACK_MODELS = (
    "gemini-3.5-flash-lite",
    "gemini-2.5-flash",
    "gemini-2.5-flash-lite",
)
MAX_OUTPUT_TOKENS = 300              # short answers -> much faster
TEMPERATURE = 0.4
REQUEST_TIMEOUT = 20                 # seconds per attempt
MAX_RETRIES = 2                      # total attempts = 1 + retries
FALLBACK_REPLY = (
    "The AI assistant is busy right now. Please try again in a few seconds, "
    "or contact the relevant office from the Office Directory."
)


# ============================================================
# HELPER: trim context so prompt stays tiny & fast
# ============================================================
def _build_context(user):
    # Only essential workflow fields — no lat/lng/building/officer/etc.
    workflow_steps = list(
        WorkflowStep.objects.filter(is_active=True)
        .order_by('order', 'id')
        .values('name', 'role_required', 'hours', 'requirements')
    )

    context = {'workflow_offices': workflow_steps}

    if user and user.is_authenticated:
        form = (
            ClearanceForm.objects.filter(id_number=user.id_number)
            .order_by('-id')
            .first()
        )

        context['student'] = {
            'name': user.full_name(),
            'id_number': user.id_number,
            'department': user.department.name if getattr(user, 'department', None) else None,
            'college': user.college.name if getattr(user, 'college', None) else None,
        }

        if form:
            # Only last 6 approvals (not full history)
            approvals = [
                {
                    'step': a.step.name if a.step else None,
                    'status': a.status,
                    'note': a.note,
                }
                for a in form.approvals.order_by('-timestamp')[:6]
            ]

            current_step = None
            if form.current_step:
                current_step = {
                    'name': form.current_step.name,
                    'role_required': form.current_step.role_required,
                    'order': form.current_step.order,
                }

            context['clearance'] = {
                'overall_status': form.overall_status,
                'current_step': current_step,
                'recent_approvals': approvals,
            }
        else:
            context['clearance'] = {'overall_status': 'not_submitted'}

        # Only pending / recent payments (cap 5)
        payments = list(
            PaymentRecord.objects.filter(student=user)
            .order_by('-id')
            .values('transaction_id', 'department_type', 'amount', 'status')[:5]
        )
        context['payments'] = payments

        # Only unpaid dues
        dues = list(
            DueRecord.objects.filter(student_id=user.id_number)
            .exclude(status='paid')
            .values('description', 'amount', 'status', 'department_type')[:5]
        )
        context['dues'] = dues

    return context


# ============================================================
# HELPER: Gemini call with model fallback + retry
# ============================================================
def _call_gemini(api_key, preferred_model, prompt):
    client = genai.Client(api_key=api_key)

    models_to_try = []
    if preferred_model:
        models_to_try.append(preferred_model)
    for candidate in FALLBACK_MODELS:
        if candidate not in models_to_try:
            models_to_try.append(candidate)

    config = genai_types.GenerateContentConfig(
        max_output_tokens=MAX_OUTPUT_TOKENS,
        temperature=TEMPERATURE,
        thinking_config=genai_types.ThinkingConfig(thinking_budget=0),
    )

    last_error = None
    for model_name in models_to_try:
        for attempt in range(MAX_RETRIES + 1):
            try:
                response = client.models.generate_content(
                    model=model_name,
                    contents=prompt,
                    config=config,
                )
                text = (getattr(response, 'text', None) or '').strip()
                if text:
                    return text, None
                last_error = f"{model_name}: empty_response"
                break
            except Exception as e:
                err_msg = str(e)
                last_error = f"{model_name}: {err_msg}"
                lowered = err_msg.lower()

                # Deprecated / unavailable model -> try next model immediately
                if '404' in err_msg or 'not_found' in lowered:
                    break

                # Retry transient rate limits / server errors
                if any(k in lowered for k in ('429', 'quota', 'rate', '500', '503', 'timeout', 'deadline')):
                    if attempt < MAX_RETRIES:
                        time.sleep(1.5 * (attempt + 1))
                        continue
                    break

                # Non-retryable error (bad API key, permissions, etc.)
                return None, last_error

    return None, last_error


# ============================================================
# MAIN VIEW
# ============================================================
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

    context = _build_context(request.user)

    prompt = (
        "You are the Mekdela Amba University clearance assistant. "
        "Answer the student using ONLY the JSON data below. "
        "If the answer is not in the data, say you don't know and suggest "
        "contacting the relevant office. Be short (2-4 sentences max). "
        "Do not invent rules, statuses, or amounts.\n\n"
        f"DATA (JSON):\n{context}\n\n"
        f"STUDENT QUESTION:\n{question}"
    )

    # Prefer env override; else safe default
    model_name = (
        getattr(settings, 'GEMINI_MODEL', '') or DEFAULT_MODEL
    ).strip()

    reply, err = _call_gemini(api_key, model_name, prompt)

    if not reply:
        # Log for Render diagnostics (visible in Render logs)
        print("GEMINI AI ERROR:", model_name, "->", err)
        return Response(
            {'reply': FALLBACK_REPLY, 'fallback': True},
            status=200,
        )

    # Do NOT echo context back to the browser (keeps response small & fast)
    return Response({'reply': reply}, status=200)
