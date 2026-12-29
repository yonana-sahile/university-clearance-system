from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from django.utils import timezone

from .models import ChatRoom, ChatMessage
from .serializers import ChatRoomSerializer, ChatMessageSerializer
from accounts.models import User, normalize_role


def _active_workflow_steps():
    """Return active WorkflowStep rows (dynamic — includes any admin-added office)."""
    from clearance_app.models import WorkflowStep
    return list(
        WorkflowStep.objects.filter(is_active=True)
        .order_by('order', 'id')
        .values('id', 'name', 'role_required')
    )


def _find_staff_user(role_key):
    """Find a staff user with this normalized role."""
    for u in User.objects.all():
        if normalize_role(u.role) == role_key:
            return u
    return None


def _ensure_student_rooms(student):
    """
    Create missing ChatRoom rows for every active workflow step for this student.
    Idempotent: skips steps that already have a room.
    """
    steps = _active_workflow_steps()
    existing_roles = set(
        normalize_role(r)
        for r in ChatRoom.objects.filter(student=student)
        .values_list('staff_role', flat=True)
    )

    for step in steps:
        role_key = normalize_role(step.get('role_required') or '')
        if not role_key or role_key in ('student', 'admin'):
            continue
        if role_key in existing_roles:
            continue

        staff_user = _find_staff_user(role_key)
        label = (step.get('name') or role_key.replace('_', ' ').title()).strip()

        ChatRoom.objects.create(
            name=f"{label} Support",
            student=student,
            student_number=student.id_number or '',
            student_name=student.full_name(),
            staff_role=role_key,
            staff_name=staff_user.full_name() if staff_user else label,
            staff_user=staff_user,
        )


def _can_access_room(user, room):
    role = normalize_role(getattr(user, 'role', '') or '')
    if role == 'admin':
        return True
    if room.student_id and room.student_id == user.id:
        return True
    if normalize_role(room.staff_role or '') == role:
        return True
    return False


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def rooms(request):
    role = normalize_role(request.user.role)

    if role == 'student':
        _ensure_student_rooms(request.user)
        qs = ChatRoom.objects.filter(student=request.user).order_by(
            '-last_message_time', '-id'
        )
    elif role == 'admin':
        qs = ChatRoom.objects.all().order_by('-last_message_time', '-id')
    else:
        qs = ChatRoom.objects.filter(
            staff_role__iexact=role
        ).order_by('-last_message_time', '-id')

    return Response(ChatRoomSerializer(qs, many=True).data)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def messages(request, room_id):
    room = ChatRoom.objects.filter(id=room_id).first()
    if not room:
        return Response({'detail': 'Room not found.'}, status=404)

    if not _can_access_room(request.user, room):
        return Response({'detail': 'Not authorized to view this room.'}, status=403)

    qs = ChatMessage.objects.filter(room_id=room.id)
    return Response({
        'messages': ChatMessageSerializer(
            qs, many=True, context={'request': request}
        ).data
    })


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def send_message(request):
    room_id = request.data.get('room_id')
    content = (request.data.get('content') or '').strip()

    if not room_id:
        return Response({'detail': 'room_id required'}, status=400)
    if not content:
        return Response({'detail': 'content required'}, status=400)

    room = ChatRoom.objects.filter(id=room_id).first()
    if not room:
        return Response({'detail': 'Room not found.'}, status=404)

    if not _can_access_room(request.user, room):
        return Response({'detail': 'Not authorized to message this room.'}, status=403)

    msg = ChatMessage.objects.create(room=room, sender=request.user, content=content)
    room.last_message = content
    room.last_message_time = timezone.now()
    room.unread_count = (room.unread_count or 0) + 1
    room.save()

    return Response(ChatMessageSerializer(msg, context={'request': request}).data)